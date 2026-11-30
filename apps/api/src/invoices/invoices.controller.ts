import { Controller, Get, Param, Post, Query, Res, UseGuards } from '@nestjs/common';
import { Response } from 'express';
import { AuthenticatedUser, CurrentUser } from '../auth/current-user.decorator';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { RequirePermissions } from '../auth/permissions.decorator';
import { PermissionsGuard } from '../auth/permissions.guard';
import { istDayEnd, istDayStart, parseIstDateString } from '../common/date-range.util';
import { InvoicesService } from './invoices.service';

@Controller('invoices')
@UseGuards(JwtAuthGuard, PermissionsGuard)
export class InvoicesController {
  constructor(private readonly invoicesService: InvoicesService) {}

  @Get()
  @RequirePermissions('orders.view')
  async list(
    @Query('search') search?: string,
    @Query('startDate') startDate?: string,
    @Query('endDate') endDate?: string,
    @Query('page') page?: string,
    @Query('limit') limit?: string,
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

    return this.invoicesService.listInvoices({
      search,
      startDate: parsedStart,
      endDate: parsedEnd,
      page: page ? Number(page) : 1,
      limit: limit ? Number(limit) : 25,
    });
  }

  @Get(':id')
  @RequirePermissions('orders.view')
  async getOne(@Param('id') id: string) {
    return this.invoicesService.getInvoice(id);
  }

  @Post(':id/reprint')
  @RequirePermissions('orders.view')
  async reprint(@Param('id') id: string, @CurrentUser() user: AuthenticatedUser) {
    return this.invoicesService.markReprinted(id, user.id);
  }

  @Get(':id/pdf')
  @RequirePermissions('orders.view')
  async downloadPdf(
    @Param('id') id: string,
    @Query('format') format: 'a4' | '80mm' | '58mm' = 'a4',
    @Res() res: Response,
  ) {
    const safeFormat = ['a4', '80mm', '58mm'].includes(format) ? format : 'a4';
    const { buffer, filename } = await this.invoicesService.generatePdfBuffer(id, safeFormat);
    res.set({
      'Content-Type': 'application/pdf',
      'Content-Disposition': `attachment; filename="${filename}"`,
      'Content-Length': buffer.length,
    });
    res.send(buffer);
  }
}
