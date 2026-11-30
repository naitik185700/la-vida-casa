import { BadRequestException, Controller, Get, Post, Patch, Body, Param, UseGuards } from '@nestjs/common';
import { DiscountType } from '@prisma/client';
import { IsBoolean, IsEnum, IsNumber, IsOptional, IsString, Min, MinLength } from 'class-validator';
import { AuditService } from '../audit/audit.service';
import { AuthenticatedUser, CurrentUser } from '../auth/current-user.decorator';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { RequirePermissions } from '../auth/permissions.decorator';
import { PermissionsGuard } from '../auth/permissions.guard';
import { PrismaService } from '../prisma/prisma.service';

class CreateDiscountDto {
  @IsString() @MinLength(2) code!: string;
  @IsString() @MinLength(2) name!: string;
  @IsOptional() @IsString() description?: string;
  @IsEnum(DiscountType) type!: DiscountType;
  @IsNumber() @Min(0) value!: number;
  @IsOptional() @IsNumber() @Min(0) minOrder?: number | null;
  @IsOptional() @IsNumber() @Min(0) maxDiscount?: number | null;
}

class ToggleDiscountDto {
  @IsBoolean() isActive!: boolean;
}

@Controller('discounts')
@UseGuards(JwtAuthGuard, PermissionsGuard)
export class DiscountsController {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  @Get()
  @RequirePermissions('pos.use')
  async listActive() {
    const rows = await this.prisma.discount.findMany({
      orderBy: { createdAt: 'desc' },
    });
    return rows.map((d) => ({
      ...d,
      value: Number(d.value),
      minOrder: d.minOrder !== null ? Number(d.minOrder) : null,
      maxDiscount: d.maxDiscount !== null ? Number(d.maxDiscount) : null,
    }));
  }

  @Post()
  @RequirePermissions('settings.manage')
  async create(@Body() dto: CreateDiscountDto, @CurrentUser() user: AuthenticatedUser) {
    const code = dto.code.trim().toUpperCase();
    const exists = await this.prisma.discount.findUnique({ where: { code } });
    if (exists) throw new BadRequestException(`Discount code ${code} already exists`);
    const created = await this.prisma.discount.create({
      data: {
        code,
        name: dto.name.trim(),
        description: dto.description?.trim() || null,
        type: dto.type,
        value: dto.value.toFixed(2),
        minOrder: dto.minOrder !== undefined && dto.minOrder !== null ? dto.minOrder.toFixed(2) : null,
        maxDiscount: dto.maxDiscount !== undefined && dto.maxDiscount !== null ? dto.maxDiscount.toFixed(2) : null,
      },
    });
    await this.audit.log({
      userId: user.id,
      action: 'DISCOUNT_CREATED',
      entityType: 'Discount',
      entityId: created.id,
      details: { code },
    });
    return { ...created, value: Number(created.value) };
  }

  @Patch(':id')
  @RequirePermissions('settings.manage')
  async toggle(@Param('id') id: string, @Body() dto: ToggleDiscountDto) {
    return this.prisma.discount.update({
      where: { id },
      data: { isActive: dto.isActive },
    });
  }
}
