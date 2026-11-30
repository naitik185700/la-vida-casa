import { Controller, Get, Query, UseGuards } from '@nestjs/common';
import { AuditService } from './audit.service';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { PermissionsGuard } from '../auth/permissions.guard';
import { RequirePermissions } from '../auth/permissions.decorator';
import { istDayEnd, istDayStart, parseIstDateString } from '../common/date-range.util';

@Controller('audit-logs')
@UseGuards(JwtAuthGuard, PermissionsGuard)
export class AuditController {
  constructor(private readonly auditService: AuditService) {}

  @Get()
  @RequirePermissions('audit.view')
  async list(
    @Query('page') page?: string,
    @Query('limit') limit?: string,
    @Query('action') action?: string,
    @Query('entityType') entityType?: string,
    @Query('userId') userId?: string,
    @Query('startDate') startDate?: string,
    @Query('endDate') endDate?: string,
  ) {
    let parsedStart: Date | undefined;
    let parsedEnd: Date | undefined;
    if (startDate) {
      const s = parseIstDateString(startDate);
      parsedStart = istDayStart(s.year, s.month, s.day);
    }
    if (endDate) {
      const e = parseIstDateString(endDate);
      parsedEnd = istDayEnd(e.year, e.month, e.day);
    }

    return this.auditService.findAll({
      page: page ? Number(page) : 1,
      limit: limit ? Number(limit) : 30,
      action,
      entityType,
      userId,
      startDate: parsedStart,
      endDate: parsedEnd,
    });
  }
}
