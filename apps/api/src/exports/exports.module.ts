import { Module } from '@nestjs/common';
import { AnalyticsModule } from '../analytics/analytics.module';
import { ExpensesModule } from '../expenses/expenses.module';
import { InventoryModule } from '../inventory/inventory.module';
import { OrdersModule } from '../orders/orders.module';
import { ExportsController } from './exports.controller';
import { ExportsService } from './exports.service';

@Module({
  imports: [AnalyticsModule, OrdersModule, ExpensesModule, InventoryModule],
  controllers: [ExportsController],
  providers: [ExportsService],
})
export class ExportsModule {}
