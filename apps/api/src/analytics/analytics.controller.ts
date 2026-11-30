import { Controller, Get, Param, Query, UseGuards } from '@nestjs/common';
import { PaymentMethod } from '@prisma/client';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { RequirePermissions } from '../auth/permissions.decorator';
import { PermissionsGuard } from '../auth/permissions.guard';
import { DatePreset } from '../common/date-range.util';
import { AnalyticsService } from './analytics.service';

@Controller('analytics')
@UseGuards(JwtAuthGuard, PermissionsGuard)
export class AnalyticsController {
  constructor(private readonly analyticsService: AnalyticsService) {}

  @Get('dashboard')
  @RequirePermissions('dashboard.view')
  async getDashboard(
    @Query('preset') preset?: DatePreset,
    @Query('startDate') startDate?: string,
    @Query('endDate') endDate?: string,
  ) {
    return this.analyticsService.getDashboard({ preset, startDate, endDate });
  }

  @Get('item-sales')
  @RequirePermissions('analytics.view')
  async getItemSales(
    @Query('preset') preset?: DatePreset,
    @Query('startDate') startDate?: string,
    @Query('endDate') endDate?: string,
    @Query('categoryId') categoryId?: string,
    @Query('paymentMethod') paymentMethod?: PaymentMethod,
    @Query('sortBy') sortBy?: 'qty_desc' | 'qty_asc' | 'rev_desc' | 'rev_asc' | 'alpha',
  ) {
    return this.analyticsService.getItemWiseSales({
      preset,
      startDate,
      endDate,
      categoryId,
      paymentMethod,
      sortBy,
    });
  }

  @Get('item-sales/:productId')
  @RequirePermissions('analytics.view')
  async getProductDrilldown(
    @Param('productId') productId: string,
    @Query('preset') preset?: DatePreset,
    @Query('startDate') startDate?: string,
    @Query('endDate') endDate?: string,
  ) {
    return this.analyticsService.getProductDrilldown(productId, { preset, startDate, endDate });
  }

  @Get('daily-report')
  @RequirePermissions('analytics.view')
  async getDailyReport(@Query('date') date?: string) {
    return this.analyticsService.getDailyReport(date);
  }

  @Get('monthly-report')
  @RequirePermissions('analytics.view')
  async getMonthlyReport(@Query('year') year?: string, @Query('month') month?: string) {
    return this.analyticsService.getMonthlyReport(
      year ? Number(year) : undefined,
      month ? Number(month) : undefined,
    );
  }

  @Get('yearly-report')
  @RequirePermissions('analytics.view')
  async getYearlyReport(@Query('year') year?: string) {
    return this.analyticsService.getYearlyReport(year ? Number(year) : undefined);
  }
}
