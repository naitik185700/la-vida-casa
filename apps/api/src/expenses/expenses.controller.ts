import { Body, Controller, Delete, Get, Param, Patch, Post, Query, UseGuards } from '@nestjs/common';
import { ExpenseCategory, PaymentMethod } from '@prisma/client';
import { IsEnum, IsNumber, IsOptional, IsString, Min, MinLength } from 'class-validator';
import { AnalyticsService } from '../analytics/analytics.service';
import { AuthenticatedUser, CurrentUser } from '../auth/current-user.decorator';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { RequirePermissions } from '../auth/permissions.decorator';
import { PermissionsGuard } from '../auth/permissions.guard';
import { DatePreset } from '../common/date-range.util';
import { ExpensesService } from './expenses.service';

class CreateExpenseDto {
  @IsEnum(ExpenseCategory) category!: ExpenseCategory;
  @IsString() @MinLength(2) title!: string;
  @IsOptional() @IsString() description?: string;
  @IsNumber() @Min(0.01) amount!: number;
  @IsOptional() @IsString() expenseDate?: string;
  @IsOptional() @IsEnum(PaymentMethod) paymentMethod?: PaymentMethod;
  @IsOptional() @IsString() receiptUrl?: string;
}

class UpdateExpenseDto {
  @IsOptional() @IsEnum(ExpenseCategory) category?: ExpenseCategory;
  @IsOptional() @IsString() @MinLength(2) title?: string;
  @IsOptional() @IsString() description?: string | null;
  @IsOptional() @IsNumber() @Min(0.01) amount?: number;
  @IsOptional() @IsString() expenseDate?: string;
  @IsOptional() @IsEnum(PaymentMethod) paymentMethod?: PaymentMethod;
  @IsOptional() @IsString() receiptUrl?: string | null;
}

@Controller('expenses')
@UseGuards(JwtAuthGuard, PermissionsGuard)
export class ExpensesController {
  constructor(
    private readonly expensesService: ExpensesService,
    private readonly analyticsService: AnalyticsService,
  ) {}

  @Get()
  @RequirePermissions('expenses.manage')
  list(
    @Query('preset') preset?: DatePreset,
    @Query('startDate') startDate?: string,
    @Query('endDate') endDate?: string,
    @Query('category') category?: ExpenseCategory,
  ) {
    return this.expensesService.listExpenses({ preset, startDate, endDate, category });
  }

  @Get('profit-report')
  @RequirePermissions('reports.profit')
  async profitReport(
    @Query('preset') preset?: DatePreset,
    @Query('startDate') startDate?: string,
    @Query('endDate') endDate?: string,
  ) {
    const dashboard = await this.analyticsService.getDashboard({ preset: preset ?? 'thisMonth', startDate, endDate });
    const exp = await this.expensesService.listExpenses({ preset: preset ?? 'thisMonth', startDate, endDate });
    return {
      range: dashboard.range,
      summary: dashboard.summary,
      expenseBreakdown: exp.categoryBreakdown,
    };
  }

  @Post()
  @RequirePermissions('expenses.manage')
  create(@Body() dto: CreateExpenseDto, @CurrentUser() user: AuthenticatedUser) {
    return this.expensesService.createExpense(dto, user.id);
  }

  @Patch(':id')
  @RequirePermissions('expenses.manage')
  update(
    @Param('id') id: string,
    @Body() dto: UpdateExpenseDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.expensesService.updateExpense(id, dto, user.id);
  }

  @Delete(':id')
  @RequirePermissions('expenses.manage')
  remove(@Param('id') id: string, @CurrentUser() user: AuthenticatedUser) {
    return this.expensesService.deleteExpense(id, user.id);
  }
}
