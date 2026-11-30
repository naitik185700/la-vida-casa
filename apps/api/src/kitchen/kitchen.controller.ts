import { Body, Controller, Get, Param, Patch, Query, UseGuards } from '@nestjs/common';
import { KitchenStatus } from '@prisma/client';
import { IsEnum } from 'class-validator';
import { AuthenticatedUser, CurrentUser } from '../auth/current-user.decorator';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { RequirePermissions } from '../auth/permissions.decorator';
import { PermissionsGuard } from '../auth/permissions.guard';
import { KitchenService } from './kitchen.service';

class UpdateTicketDto {
  @IsEnum(KitchenStatus) status!: KitchenStatus;
}

@Controller('kitchen')
@UseGuards(JwtAuthGuard, PermissionsGuard)
export class KitchenController {
  constructor(private readonly kitchenService: KitchenService) {}

  @Get('tickets')
  @RequirePermissions('kitchen.manage')
  async list(@Query('includeCompleted') includeCompleted?: string) {
    return this.kitchenService.listTickets(includeCompleted === 'true');
  }

  @Patch('tickets/:id/status')
  @RequirePermissions('kitchen.manage')
  async updateStatus(
    @Param('id') id: string,
    @Body() dto: UpdateTicketDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.kitchenService.updateTicketStatus(id, dto.status, user.id);
  }
}
