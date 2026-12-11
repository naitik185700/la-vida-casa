import { Injectable, NotFoundException } from '@nestjs/common';
import { OrderStatus, PaymentMethod } from '@prisma/client';
import {
  DatePreset,
  formatIstDate,
  istDayEnd,
  istDayStart,
  resolveDateRange,
} from '../common/date-range.util';
import { fromPaise, toPaise } from '../common/decimal.util';
import { PrismaService } from '../prisma/prisma.service';

export interface DateFilterParams {
  preset?: DatePreset;
  startDate?: string;
  endDate?: string;
  categoryId?: string;
  productId?: string;
  paymentMethod?: PaymentMethod;
}

@Injectable()
export class AnalyticsService {
  constructor(private readonly prisma: PrismaService) {}

  private getRange(params: DateFilterParams) {
    return resolveDateRange(params.preset ?? 'today', params.startDate, params.endDate);
  }

  private async computePeriodMetrics(start: Date, end: Date, filters?: DateFilterParams) {
    const orders = await this.prisma.order.findMany({
      where: {
        createdAt: { gte: start, lte: end },
        status: { not: OrderStatus.DRAFT },
        ...(filters?.paymentMethod
          ? { payments: { some: { method: filters.paymentMethod, status: 'CAPTURED' } } }
          : {}),
      },
      include: {
        items: {
          include: {
            product: { select: { id: true, categoryId: true, name: true, costPrice: true } },
            variant: { select: { id: true, name: true, costPrice: true } },
          },
        },
        payments: true,
        refunds: true,
      },
    });

    const expenses = await this.prisma.expense.findMany({
      where: {
        expenseDate: { gte: start, lte: end },
      },
    });

    let totalOrders = orders.length;
    let pendingOrders = 0;
    let completedOrders = 0;
    let cancelledOrders = 0;
    let refundedOrders = 0;

    let grossSalesPaise = 0;
    let discountsPaise = 0;
    let refundsPaise = 0;
    let exclusiveTaxPaise = 0;
    let inclusiveTaxPaise = 0;
    let totalItemsSold = 0;

    let cashPaise = 0;
    let upiPaise = 0;
    let cardPaise = 0;
    let onlinePaise = 0;

    let cogsPaise = 0;
    let totalUnitSlots = 0;
    let costConfiguredSlots = 0;

    const productAgg = new Map<
      string,
      {
        productId: string;
        productName: string;
        categoryName: string;
        quantitySold: number;
        grossRevenuePaise: number;
        discountsPaise: number;
        refundsPaise: number;
        netRevenuePaise: number;
        cogsPaise: number;
        variants: Map<
          string,
          { variantId: string | null; variantName: string; quantity: number; netRevenuePaise: number }
        >;
      }
    >();

    const categoryAgg = new Map<
      string,
      { categoryName: string; quantitySold: number; grossRevenuePaise: number; netRevenuePaise: number }
    >();

    const hourlyBuckets = Array.from({ length: 24 }, (_, hour) => ({
      hour,
      label: `${String(hour).padStart(2, '0')}:00`,
      orders: 0,
      sales: 0,
    }));

    const dailyBuckets = new Map<string, { date: string; orders: number; grossSales: number; netSales: number }>();

    for (const order of orders) {
      if (
        order.status === OrderStatus.NEW ||
        order.status === OrderStatus.CONFIRMED ||
        order.status === OrderStatus.PREPARING ||
        order.status === OrderStatus.READY
      ) {
        pendingOrders++;
      } else if (order.status === OrderStatus.COMPLETED) {
        completedOrders++;
      } else if (order.status === OrderStatus.CANCELLED) {
        cancelledOrders++;
      }

      if (order.status === OrderStatus.REFUNDED || toPaise(order.refundedAmount) > 0) {
        refundedOrders++;
      }

      const isRevenueOrder =
        order.status === OrderStatus.COMPLETED || order.status === OrderStatus.REFUNDED;

      if (!isRevenueOrder) {
        continue;
      }

      const orderGrossPaise = toPaise(order.subtotalAmount);
      const orderDiscountPaise = toPaise(order.discountAmount);
      const orderRefundPaise = toPaise(order.refundedAmount);
      const orderTaxPaise = toPaise(order.taxAmount);

      grossSalesPaise += orderGrossPaise;
      discountsPaise += orderDiscountPaise;
      refundsPaise += orderRefundPaise;

      if (order.taxMode === 'EXCLUSIVE') {
        exclusiveTaxPaise += orderTaxPaise;
      } else {
        inclusiveTaxPaise += orderTaxPaise;
      }

      const orderNetPaise = Math.max(
        0,
        orderGrossPaise - orderDiscountPaise - orderRefundPaise + (order.taxMode === 'EXCLUSIVE' ? orderTaxPaise : 0),
      );

      // Hourly & daily distribution (IST)
      const istTime = new Date(order.createdAt.getTime() + 5.5 * 60 * 60 * 1000);
      const hr = istTime.getUTCHours();
      hourlyBuckets[hr].orders += 1;
      hourlyBuckets[hr].sales = Number((hourlyBuckets[hr].sales + fromPaise(orderNetPaise)).toFixed(2));

      const dayKey = formatIstDate(order.createdAt);
      const existingDay = dailyBuckets.get(dayKey) || {
        date: dayKey,
        orders: 0,
        grossSales: 0,
        netSales: 0,
      };
      existingDay.orders += 1;
      existingDay.grossSales = Number((existingDay.grossSales + fromPaise(orderGrossPaise)).toFixed(2));
      existingDay.netSales = Number((existingDay.netSales + fromPaise(orderNetPaise)).toFixed(2));
      dailyBuckets.set(dayKey, existingDay);

      // Payment net collections (captured minus refunds by method)
      for (const p of order.payments) {
        if (p.status !== 'CAPTURED') continue;
        const amt = toPaise(p.amount);
        if (p.method === PaymentMethod.CASH) cashPaise += amt;
        else if (p.method === PaymentMethod.UPI) upiPaise += amt;
        else if (p.method === PaymentMethod.CARD) cardPaise += amt;
        else if (p.method === PaymentMethod.ONLINE) onlinePaise += amt;
      }
      for (const r of order.refunds) {
        const amt = toPaise(r.amount);
        if (r.method === PaymentMethod.CASH) cashPaise -= amt;
        else if (r.method === PaymentMethod.UPI) upiPaise -= amt;
        else if (r.method === PaymentMethod.CARD) cardPaise -= amt;
        else if (r.method === PaymentMethod.ONLINE) onlinePaise -= amt;
      }

      // Line item aggregations
      for (const item of order.items) {
        if (filters?.categoryId && item.product.categoryId !== filters.categoryId) continue;
        if (filters?.productId && item.productId !== filters.productId) continue;

        const netQty = Math.max(0, item.quantity - item.refundedQuantity);
        const lineGrossPaise = toPaise(item.lineGross);
        const lineDiscountPaise = toPaise(item.allocatedDiscount);
        const lineRefundPaise = toPaise(item.refundedAmount);
        const lineNetPaise = Math.max(0, toPaise(item.lineTotal) - lineRefundPaise);

        totalItemsSold += netQty;
        totalUnitSlots += netQty;

        const unitCostVal =
          item.unitCost !== null
            ? Number(item.unitCost)
            : item.variant?.costPrice !== null && item.variant?.costPrice !== undefined
              ? Number(item.variant.costPrice)
              : item.product.costPrice !== null
                ? Number(item.product.costPrice)
                : null;

        let lineCogsPaise = 0;
        if (unitCostVal !== null && netQty > 0) {
          costConfiguredSlots += netQty;
          lineCogsPaise = toPaise(unitCostVal) * netQty;
          cogsPaise += lineCogsPaise;
        }

        const agg = productAgg.get(item.productId) || {
          productId: item.productId,
          productName: item.productName,
          categoryName: item.categoryName,
          quantitySold: 0,
          grossRevenuePaise: 0,
          discountsPaise: 0,
          refundsPaise: 0,
          netRevenuePaise: 0,
          cogsPaise: 0,
          variants: new Map(),
        };

        agg.quantitySold += netQty;
        agg.grossRevenuePaise += lineGrossPaise;
        agg.discountsPaise += lineDiscountPaise;
        agg.refundsPaise += lineRefundPaise;
        agg.netRevenuePaise += lineNetPaise;
        agg.cogsPaise += lineCogsPaise;

        const varKey = item.variantId || 'STANDARD';
        const varEntry = agg.variants.get(varKey) || {
          variantId: item.variantId,
          variantName: item.variantName || 'Standard',
          quantity: 0,
          netRevenuePaise: 0,
        };
        varEntry.quantity += netQty;
        varEntry.netRevenuePaise += lineNetPaise;
        agg.variants.set(varKey, varEntry);
        productAgg.set(item.productId, agg);

        const catEntry = categoryAgg.get(item.categoryName) || {
          categoryName: item.categoryName,
          quantitySold: 0,
          grossRevenuePaise: 0,
          netRevenuePaise: 0,
        };
        catEntry.quantitySold += netQty;
        catEntry.grossRevenuePaise += lineGrossPaise;
        catEntry.netRevenuePaise += lineNetPaise;
        categoryAgg.set(item.categoryName, catEntry);
      }
    }

    const netSalesPaise = Math.max(0, grossSalesPaise - discountsPaise - refundsPaise);
    const totalBilledPaise = netSalesPaise + exclusiveTaxPaise;
    const totalExpensesPaise = expenses.reduce((sum, e) => sum + toPaise(e.amount), 0);

    const cogsCoveragePercent =
      totalUnitSlots > 0 ? Number(((costConfiguredSlots / totalUnitSlots) * 100).toFixed(1)) : 0;
    const costsConfigured = totalUnitSlots > 0 && costConfiguredSlots === totalUnitSlots;
    const expensesConfigured = expenses.length > 0;
    const profitReliable = costsConfigured && expensesConfigured;

    const estimatedGrossProfitPaise = netSalesPaise - cogsPaise;
    const estimatedOperatingProfitPaise = estimatedGrossProfitPaise - totalExpensesPaise;

    const avgOrderValuePaise =
      completedOrders > 0 ? Math.round(totalBilledPaise / completedOrders) : 0;

    const itemRows = Array.from(productAgg.values()).map((p) => {
      const avgSellingPrice =
        p.quantitySold > 0 ? fromPaise(Math.round(p.netRevenuePaise / p.quantitySold)) : 0;
      const revenueContribution =
        totalBilledPaise > 0
          ? Number(((p.netRevenuePaise / totalBilledPaise) * 100).toFixed(2))
          : 0;
      return {
        productId: p.productId,
        productName: p.productName,
        categoryName: p.categoryName,
        quantitySold: p.quantitySold,
        grossRevenue: fromPaise(p.grossRevenuePaise),
        discounts: fromPaise(p.discountsPaise),
        refunds: fromPaise(p.refundsPaise),
        netRevenue: fromPaise(p.netRevenuePaise),
        averageSellingPrice: avgSellingPrice,
        revenueContribution,
        cogs: fromPaise(p.cogsPaise),
        variants: Array.from(p.variants.values()).map((v) => ({
          variantId: v.variantId,
          variantName: v.variantName,
          quantitySold: v.quantity,
          netRevenue: fromPaise(v.netRevenuePaise),
        })),
      };
    });

    const sortedByQtyDesc = [...itemRows].sort((a, b) => b.quantitySold - a.quantitySold || b.netRevenue - a.netRevenue);
    const sortedByQtyAsc = [...itemRows].filter((i) => i.quantitySold > 0).sort((a, b) => a.quantitySold - b.quantitySold || a.netRevenue - b.netRevenue);

    return {
      summary: {
        totalOrders,
        pendingOrders,
        completedOrders,
        cancelledOrders,
        refundedOrders,
        totalItemsSold,
        grossSales: fromPaise(grossSalesPaise),
        discounts: fromPaise(discountsPaise),
        refunds: fromPaise(refundsPaise),
        netSales: fromPaise(netSalesPaise),
        exclusiveTax: fromPaise(exclusiveTaxPaise),
        inclusiveTax: fromPaise(inclusiveTaxPaise),
        totalSales: fromPaise(totalBilledPaise),
        averageOrderValue: fromPaise(avgOrderValuePaise),
        cashCollection: fromPaise(Math.max(0, cashPaise)),
        upiCollection: fromPaise(Math.max(0, upiPaise)),
        cardCollection: fromPaise(Math.max(0, cardPaise)),
        otherCollection: fromPaise(Math.max(0, onlinePaise)),
        totalExpenses: fromPaise(totalExpensesPaise),
        cogs: fromPaise(cogsPaise),
        estimatedGrossProfit: fromPaise(estimatedGrossProfitPaise),
        estimatedOperatingProfit: fromPaise(estimatedOperatingProfitPaise),
        cogsCoveragePercent,
        costsConfigured,
        expensesConfigured,
        profitReliable,
        profitStatusNote: profitReliable
          ? 'Estimated profit includes configured product/recipe COGS and recorded operating expenses.'
          : 'Configure product/recipe costs and record expenses for reliable profit estimates.',
        bestSellingProduct: sortedByQtyDesc[0] ?? null,
        lowestSellingProduct: sortedByQtyAsc[0] ?? null,
      },
      itemSales: itemRows,
      top10ByQuantity: sortedByQtyDesc.slice(0, 10),
      top10ByRevenue: [...itemRows].sort((a, b) => b.netRevenue - a.netRevenue).slice(0, 10),
      categoryRevenue: Array.from(categoryAgg.values())
        .map((c) => ({
          categoryName: c.categoryName,
          quantitySold: c.quantitySold,
          grossRevenue: fromPaise(c.grossRevenuePaise),
          netRevenue: fromPaise(c.netRevenuePaise),
        }))
        .sort((a, b) => b.netRevenue - a.netRevenue),
      paymentBreakdown: [
        { method: 'CASH', amount: fromPaise(Math.max(0, cashPaise)) },
        { method: 'UPI', amount: fromPaise(Math.max(0, upiPaise)) },
        { method: 'CARD', amount: fromPaise(Math.max(0, cardPaise)) },
        { method: 'ONLINE', amount: fromPaise(Math.max(0, onlinePaise)) },
      ],
      hourlyDistribution: hourlyBuckets,
      dailySeries: Array.from(dailyBuckets.values()).sort((a, b) => a.date.localeCompare(b.date)),
    };
  }

  async getDashboard(params: DateFilterParams) {
    const range = this.getRange(params);
    const [current, previous] = await Promise.all([
      this.computePeriodMetrics(range.start, range.end, params),
      this.computePeriodMetrics(range.previousStart, range.previousEnd, params),
    ]);

    const prevSales = previous.summary.totalSales;
    const currSales = current.summary.totalSales;
    const salesChangePercent =
      prevSales > 0 ? Number((((currSales - prevSales) / prevSales) * 100).toFixed(1)) : null;

    // Weekly and Monthly trailing trend charts for dashboard
    const now = new Date();
    const weeklyRange = resolveDateRange('last7days', undefined, undefined, now);
    const monthlyRange = resolveDateRange('last30days', undefined, undefined, now);
    const [weeklyTrend, monthlyTrend] = await Promise.all([
      this.computePeriodMetrics(weeklyRange.start, weeklyRange.end),
      this.computePeriodMetrics(monthlyRange.start, monthlyRange.end),
    ]);

    return {
      range: {
        start: range.start.toISOString(),
        end: range.end.toISOString(),
        label: range.label,
      },
      summary: current.summary,
      comparison: {
        previousSales: prevSales,
        previousOrders: previous.summary.completedOrders,
        salesChangePercent,
      },
      charts: {
        dailySeries: current.dailySeries,
        weeklySeries: weeklyTrend.dailySeries,
        monthlySeries: monthlyTrend.dailySeries,
        categoryRevenue: current.categoryRevenue,
        top10Products: current.top10ByQuantity,
        paymentBreakdown: current.paymentBreakdown,
        hourlyDistribution: current.hourlyDistribution,
      },
    };
  }

  async getItemWiseSales(
    params: DateFilterParams & {
      sortBy?: 'qty_desc' | 'qty_asc' | 'rev_desc' | 'rev_asc' | 'alpha';
    },
  ) {
    const range = this.getRange(params);
    const metrics = await this.computePeriodMetrics(range.start, range.end, params);

    const allProducts = await this.prisma.product.findMany({
      where: {
        isArchived: false,
        ...(params.categoryId ? { categoryId: params.categoryId } : {}),
        ...(params.productId ? { id: params.productId } : {}),
      },
      include: { category: true, variants: { where: { isArchived: false } } },
    });

    const soldMap = new Map(metrics.itemSales.map((i) => [i.productId, i]));
    const fullItems = allProducts.map((prod) => {
      const sold = soldMap.get(prod.id);
      if (sold) return sold;
      return {
        productId: prod.id,
        productName: prod.name,
        categoryName: prod.category.name,
        quantitySold: 0,
        grossRevenue: 0,
        discounts: 0,
        refunds: 0,
        netRevenue: 0,
        averageSellingPrice: 0,
        revenueContribution: 0,
        cogs: 0,
        variants: prod.variants.map((v) => ({
          variantId: v.id,
          variantName: v.name,
          quantitySold: 0,
          netRevenue: 0,
        })),
      };
    });

    const sortBy = params.sortBy || 'qty_desc';
    const sorted = [...fullItems].sort((a, b) => {
      if (sortBy === 'qty_asc') return a.quantitySold - b.quantitySold || a.productName.localeCompare(b.productName);
      if (sortBy === 'rev_desc') return b.netRevenue - a.netRevenue || b.quantitySold - a.quantitySold;
      if (sortBy === 'rev_asc') return a.netRevenue - b.netRevenue || a.productName.localeCompare(b.productName);
      if (sortBy === 'alpha') return a.productName.localeCompare(b.productName);
      return b.quantitySold - a.quantitySold || b.netRevenue - a.netRevenue;
    });

    const soldOnly = sorted.filter((i) => i.quantitySold > 0);
    const zeroSales = sorted.filter((i) => i.quantitySold === 0);
    const slowMoving = [...soldOnly].sort((a, b) => a.quantitySold - b.quantitySold).slice(0, 10);

    return {
      range: { start: range.start.toISOString(), end: range.end.toISOString(), label: range.label },
      totals: {
        totalUnitsSold: metrics.summary.totalItemsSold,
        grossSales: metrics.summary.grossSales,
        discounts: metrics.summary.discounts,
        refunds: metrics.summary.refunds,
        netRevenue: metrics.summary.totalSales,
      },
      items: sorted,
      top10ByQuantity: [...soldOnly].sort((a, b) => b.quantitySold - a.quantitySold).slice(0, 10),
      top10ByRevenue: [...soldOnly].sort((a, b) => b.netRevenue - a.netRevenue).slice(0, 10),
      slowMoving,
      zeroSales,
    };
  }

  async getProductDrilldown(productId: string, params: DateFilterParams) {
    const product = await this.prisma.product.findUnique({
      where: { id: productId },
      include: { category: true, variants: true },
    });
    if (!product) throw new NotFoundException('Product not found');

    const range = this.getRange({ ...params, preset: params.preset ?? 'last30days' });
    const orderItems = await this.prisma.orderItem.findMany({
      where: {
        productId,
        order: {
          createdAt: { gte: range.start, lte: range.end },
          status: { in: [OrderStatus.COMPLETED, OrderStatus.REFUNDED] },
        },
      },
      include: {
        order: {
          include: {
            invoice: { select: { invoiceNumber: true } },
            payments: { select: { method: true, amount: true } },
          },
        },
      },
      orderBy: { createdAt: 'desc' },
    });

    let totalUnits = 0;
    let totalRevenuePaise = 0;
    const byDay = new Map<string, { date: string; quantity: number; revenue: number }>();
    const byWeek = new Map<string, { week: string; quantity: number; revenue: number }>();
    const byMonth = new Map<string, { month: string; quantity: number; revenue: number }>();
    const byVariant = new Map<string, { variantName: string; quantity: number; revenue: number }>();

    for (const item of orderItems) {
      const qty = Math.max(0, item.quantity - item.refundedQuantity);
      const revPaise = Math.max(0, toPaise(item.lineTotal) - toPaise(item.refundedAmount));
      totalUnits += qty;
      totalRevenuePaise += revPaise;

      const dayStr = formatIstDate(item.order.createdAt);
      const dEntry = byDay.get(dayStr) || { date: dayStr, quantity: 0, revenue: 0 };
      dEntry.quantity += qty;
      dEntry.revenue = Number((dEntry.revenue + fromPaise(revPaise)).toFixed(2));
      byDay.set(dayStr, dEntry);

      const monthStr = dayStr.slice(0, 7);
      const mEntry = byMonth.get(monthStr) || { month: monthStr, quantity: 0, revenue: 0 };
      mEntry.quantity += qty;
      mEntry.revenue = Number((mEntry.revenue + fromPaise(revPaise)).toFixed(2));
      byMonth.set(monthStr, mEntry);

      // ISO week bucket
      const dt = new Date(dayStr + 'T00:00:00Z');
      const dayNum = dt.getUTCDay() || 7;
      dt.setUTCDate(dt.getUTCDate() + 4 - dayNum);
      const yearStart = new Date(Date.UTC(dt.getUTCFullYear(), 0, 1));
      const weekNo = Math.ceil((((dt.getTime() - yearStart.getTime()) / 86400000) + 1) / 7);
      const weekKey = `${dt.getUTCFullYear()}-W${String(weekNo).padStart(2, '0')}`;
      const wEntry = byWeek.get(weekKey) || { week: weekKey, quantity: 0, revenue: 0 };
      wEntry.quantity += qty;
      wEntry.revenue = Number((wEntry.revenue + fromPaise(revPaise)).toFixed(2));
      byWeek.set(weekKey, wEntry);

      const vName = item.variantName || 'Standard';
      const vEntry = byVariant.get(vName) || { variantName: vName, quantity: 0, revenue: 0 };
      vEntry.quantity += qty;
      vEntry.revenue = Number((vEntry.revenue + fromPaise(revPaise)).toFixed(2));
      byVariant.set(vName, vEntry);
    }

    const numDays = Math.max(
      1,
      Math.ceil((range.end.getTime() - range.start.getTime()) / (24 * 60 * 60 * 1000)),
    );

    return {
      product: {
        id: product.id,
        name: product.name,
        categoryName: product.category.name,
        basePrice: Number(product.basePrice),
        variants: product.variants.map((v) => ({ id: v.id, name: v.name, price: Number(v.price) })),
      },
      range: { start: range.start.toISOString(), end: range.end.toISOString(), label: range.label },
      totalUnitsSold: totalUnits,
      totalRevenue: fromPaise(totalRevenuePaise),
      averageDailySales: Number((totalUnits / numDays).toFixed(2)),
      salesByDay: Array.from(byDay.values()).sort((a, b) => a.date.localeCompare(b.date)),
      salesByWeek: Array.from(byWeek.values()).sort((a, b) => a.week.localeCompare(b.week)),
      salesByMonth: Array.from(byMonth.values()).sort((a, b) => a.month.localeCompare(b.month)),
      variantWiseSales: Array.from(byVariant.values()),
      orderHistory: orderItems.map((item) => ({
        orderId: item.orderId,
        orderNumber: item.order.orderNumber,
        invoiceNumber: item.order.invoice?.invoiceNumber ?? null,
        createdAt: item.order.createdAt,
        variantName: item.variantName,
        quantity: item.quantity,
        refundedQuantity: item.refundedQuantity,
        unitPrice: Number(item.unitPrice),
        lineTotal: Number(item.lineTotal),
      })),
    };
  }

  async getDailyReport(dateStr?: string) {
    const targetDate = dateStr || formatIstDate(new Date());
    const range = resolveDateRange('custom', targetDate, targetDate);
    const metrics = await this.computePeriodMetrics(range.start, range.end);

    return {
      date: targetDate,
      summary: metrics.summary,
      topSellingProducts: metrics.top10ByQuantity,
      categorySales: metrics.categoryRevenue,
      paymentBreakdown: metrics.paymentBreakdown,
      hourlyDistribution: metrics.hourlyDistribution,
      itemSales: metrics.itemSales,
    };
  }

  async getMonthlyReport(year?: number, month?: number) {
    const nowIst = formatIstDate(new Date());
    const y = year || Number(nowIst.slice(0, 4));
    const m = month || Number(nowIst.slice(5, 7)); // 1..12

    const lastDay = new Date(Date.UTC(y, m, 0)).getUTCDate();
    const start = istDayStart(y, m - 1, 1);
    const end = istDayEnd(y, m - 1, lastDay);

    const prevMonthDate = new Date(Date.UTC(y, m - 2, 1));
    const py = prevMonthDate.getUTCFullYear();
    const pm = prevMonthDate.getUTCMonth();
    const prevLastDay = new Date(Date.UTC(py, pm + 1, 0)).getUTCDate();
    const prevStart = istDayStart(py, pm, 1);
    const prevEnd = istDayEnd(py, pm, prevLastDay);

    const [current, previous] = await Promise.all([
      this.computePeriodMetrics(start, end),
      this.computePeriodMetrics(prevStart, prevEnd),
    ]);

    const sortedDays = [...current.dailySeries].sort((a, b) => b.netSales - a.netSales);
    const highestSalesDay = sortedDays[0] ?? null;
    const lowestSalesDay = sortedDays[sortedDays.length - 1] ?? null;

    const prevRevenue = previous.summary.totalSales;
    const growthPercent =
      prevRevenue > 0
        ? Number((((current.summary.totalSales - prevRevenue) / prevRevenue) * 100).toFixed(1))
        : null;

    return {
      year: y,
      month: m,
      daysInMonth: lastDay,
      summary: {
        ...current.summary,
        averageDailyRevenue: Number((current.summary.totalSales / lastDay).toFixed(2)),
      },
      highestSalesDay,
      lowestSalesDay,
      previousMonthComparison: {
        year: py,
        month: pm + 1,
        previousRevenue: prevRevenue,
        previousOrders: previous.summary.completedOrders,
        growthPercent,
      },
      categorySales: current.categoryRevenue,
      itemSales: current.itemSales,
      paymentBreakdown: current.paymentBreakdown,
      dailySeries: current.dailySeries,
    };
  }

  async getYearlyReport(year?: number) {
    const nowIst = formatIstDate(new Date());
    const y = year || Number(nowIst.slice(0, 4));
    const start = istDayStart(y, 0, 1);
    const end = istDayEnd(y, 11, 31);

    const overall = await this.computePeriodMetrics(start, end);
    const monthlyBreakdown: Array<{
      month: number;
      label: string;
      orders: number;
      totalSales: number;
      expenses: number;
    }> = [];

    const monthNames = [
      'Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun',
      'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec',
    ];

    for (let m = 0; m < 12; m++) {
      const lastDay = new Date(Date.UTC(y, m + 1, 0)).getUTCDate();
      const mStart = istDayStart(y, m, 1);
      const mEnd = istDayEnd(y, m, lastDay);
      const mData = await this.computePeriodMetrics(mStart, mEnd);
      monthlyBreakdown.push({
        month: m + 1,
        label: monthNames[m],
        orders: mData.summary.completedOrders,
        totalSales: mData.summary.totalSales,
        expenses: mData.summary.totalExpenses,
      });
    }

    return {
      year: y,
      summary: overall.summary,
      monthlyBreakdown,
      categorySales: overall.categoryRevenue,
      itemSales: overall.itemSales,
      paymentBreakdown: overall.paymentBreakdown,
    };
  }
}
