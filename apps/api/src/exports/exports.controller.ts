import { Controller, Get, Query, Res, UseGuards } from '@nestjs/common';
import { PaymentMethod } from '@prisma/client';
import { Response } from 'express';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { RequirePermissions } from '../auth/permissions.decorator';
import { PermissionsGuard } from '../auth/permissions.guard';
import { DatePreset } from '../common/date-range.util';
import { ExportFormat, ExportReportType, ExportsService } from './exports.service';

@Controller('exports')
@UseGuards(JwtAuthGuard, PermissionsGuard)
@RequirePermissions('exports.run')
export class ExportsController {
  constructor(private readonly exportsService: ExportsService) {}

  @Get()
  async download(
    @Query('reportType') reportType: ExportReportType = 'daily_sales',
    @Query('format') format: ExportFormat = 'xlsx',
    @Query('preset') preset?: DatePreset,
    @Query('startDate') startDate?: string,
    @Query('endDate') endDate?: string,
    @Query('categoryId') categoryId?: string,
    @Query('productId') productId?: string,
    @Query('paymentMethod') paymentMethod?: PaymentMethod,
    @Res() res?: Response,
  ) {
    const result = await this.exportsService.generateExport({
      reportType,
      format,
      preset,
      startDate,
      endDate,
      categoryId,
      productId,
      paymentMethod,
    });

    res!.set({
      'Content-Type': result.contentType,
      'Content-Disposition': `attachment; filename="${result.filename}"`,
      'Content-Length': result.buffer.length,
    });
    res!.send(result.buffer);
  }
}
