import { BadRequestException, Injectable } from '@nestjs/common';
import { PaymentMethod } from '@prisma/client';
import ExcelJS from 'exceljs';
import * as fs from 'node:fs';
import PDFDocument from 'pdfkit';
import { AnalyticsService } from '../analytics/analytics.service';
import { DatePreset, formatIstDate, formatIstTime, resolveDateRange } from '../common/date-range.util';
import { ExpensesService } from '../expenses/expenses.service';
import { InventoryService } from '../inventory/inventory.service';
import { resolveLogoPath } from '../invoices/invoices.service';
import { OrdersService } from '../orders/orders.service';
import { PrismaService } from '../prisma/prisma.service';
import { SettingsService } from '../settings/settings.service';

export type ExportReportType =
  | 'daily_sales'
  | 'weekly_sales'
  | 'monthly_sales'
  | 'item_sales'
  | 'category_sales'
  | 'orders'
  | 'payments'
  | 'expenses'
  | 'inventory'
  | 'profit';

export type ExportFormat = 'xlsx' | 'csv' | 'pdf';

export interface ExportRequestParams {
  reportType: ExportReportType;
  format: ExportFormat;
  preset?: DatePreset;
  startDate?: string;
  endDate?: string;
  categoryId?: string;
  productId?: string;
  paymentMethod?: PaymentMethod;
}

interface TableColumn {
  key: string;
  header: string;
  width: number;
  isCurrency?: boolean;
  isNumeric?: boolean;
}

interface ReportDataset {
  title: string;
  subtitle: string;
  columns: TableColumn[];
  rows: Array<Record<string, string | number>>;
  totalsRow?: Record<string, string | number>;
  summaryCards: Array<{ label: string; value: string }>;
}

function formatInr(val: number): string {
  return `₹${val.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

function escapeCsvCell(value: string | number | null | undefined): string {
  const s = value === null || value === undefined ? '' : String(value);
  if (s.includes(',') || s.includes('"') || s.includes('\n')) {
    return `"${s.replace(/"/g, '""')}"`;
  }
  return s;
}

@Injectable()
export class ExportsService {
  constructor(
    private readonly analytics: AnalyticsService,
    private readonly orders: OrdersService,
    private readonly expenses: ExpensesService,
    private readonly inventory: InventoryService,
    private readonly settings: SettingsService,
    private readonly prisma: PrismaService,
  ) {}

  private async buildDataset(params: ExportRequestParams): Promise<ReportDataset> {
    const preset: DatePreset =
      params.preset ??
      (params.reportType === 'daily_sales'
        ? 'today'
        : params.reportType === 'weekly_sales'
          ? 'last7days'
          : params.reportType === 'monthly_sales'
            ? 'thisMonth'
            : 'thisMonth');

    const range = resolveDateRange(preset, params.startDate, params.endDate);
    const rangeLabel = `${formatIstDate(range.start)} to ${formatIstDate(range.end)}`;

    switch (params.reportType) {
      case 'daily_sales':
      case 'weekly_sales':
      case 'monthly_sales': {
        const dashboard = await this.analytics.getDashboard({
          preset,
          startDate: params.startDate,
          endDate: params.endDate,
          categoryId: params.categoryId,
          productId: params.productId,
          paymentMethod: params.paymentMethod,
        });
        const itemSales = await this.analytics.getItemWiseSales({
          preset,
          startDate: params.startDate,
          endDate: params.endDate,
          categoryId: params.categoryId,
          productId: params.productId,
          paymentMethod: params.paymentMethod,
        });
        const s = dashboard.summary;
        const rows = itemSales.items
          .filter((i) => i.quantitySold > 0)
          .map((i) => ({
            productName: i.productName,
            categoryName: i.categoryName,
            quantitySold: i.quantitySold,
            grossRevenue: i.grossRevenue,
            discounts: i.discounts,
            refunds: i.refunds,
            netRevenue: i.netRevenue,
            avgPrice: i.averageSellingPrice,
          }));

        const titleMap: Record<string, string> = {
          daily_sales: 'Daily Sales Report',
          weekly_sales: 'Weekly Sales Report',
          monthly_sales: 'Monthly Sales Report',
        };

        return {
          title: titleMap[params.reportType],
          subtitle: `Period: ${rangeLabel}`,
          columns: [
            { key: 'productName', header: 'Product Name', width: 28 },
            { key: 'categoryName', header: 'Category', width: 24 },
            { key: 'quantitySold', header: 'Qty Sold', width: 12, isNumeric: true },
            { key: 'grossRevenue', header: 'Gross Revenue (INR)', width: 20, isCurrency: true },
            { key: 'discounts', header: 'Discounts (INR)', width: 16, isCurrency: true },
            { key: 'refunds', header: 'Refunds (INR)', width: 16, isCurrency: true },
            { key: 'netRevenue', header: 'Net Revenue (INR)', width: 20, isCurrency: true },
            { key: 'avgPrice', header: 'Avg Price (INR)', width: 16, isCurrency: true },
          ],
          rows,
          totalsRow: {
            productName: 'TOTAL',
            categoryName: `${s.completedOrders} Completed Orders`,
            quantitySold: s.totalItemsSold,
            grossRevenue: s.grossSales,
            discounts: s.discounts,
            refunds: s.refunds,
            netRevenue: s.totalSales,
            avgPrice: s.averageOrderValue,
          },
          summaryCards: [
            { label: 'Completed Orders', value: String(s.completedOrders) },
            { label: 'Cancelled Orders', value: String(s.cancelledOrders) },
            { label: 'Gross Sales', value: formatInr(s.grossSales) },
            { label: 'Net Sales', value: formatInr(s.totalSales) },
            { label: 'Cash', value: formatInr(s.cashCollection) },
            { label: 'UPI', value: formatInr(s.upiCollection) },
            { label: 'Card', value: formatInr(s.cardCollection) },
            { label: 'Expenses', value: formatInr(s.totalExpenses) },
          ],
        };
      }

      case 'item_sales': {
        const data = await this.analytics.getItemWiseSales({
          preset,
          startDate: params.startDate,
          endDate: params.endDate,
          categoryId: params.categoryId,
          productId: params.productId,
          paymentMethod: params.paymentMethod,
        });
        return {
          title: 'Item-wise Sales Report',
          subtitle: `Period: ${rangeLabel}`,
          columns: [
            { key: 'productName', header: 'Product Name', width: 28 },
            { key: 'categoryName', header: 'Category', width: 24 },
            { key: 'quantitySold', header: 'Quantity Sold', width: 14, isNumeric: true },
            { key: 'grossRevenue', header: 'Gross Revenue (INR)', width: 20, isCurrency: true },
            { key: 'discounts', header: 'Discounts (INR)', width: 16, isCurrency: true },
            { key: 'refunds', header: 'Refunds (INR)', width: 16, isCurrency: true },
            { key: 'netRevenue', header: 'Net Revenue (INR)', width: 20, isCurrency: true },
            { key: 'averageSellingPrice', header: 'Avg Selling Price', width: 18, isCurrency: true },
            { key: 'revenueContribution', header: 'Share (%)', width: 12, isNumeric: true },
          ],
          rows: data.items.map((i) => ({
            productName: i.productName,
            categoryName: i.categoryName,
            quantitySold: i.quantitySold,
            grossRevenue: i.grossRevenue,
            discounts: i.discounts,
            refunds: i.refunds,
            netRevenue: i.netRevenue,
            averageSellingPrice: i.averageSellingPrice,
            revenueContribution: i.revenueContribution,
          })),
          totalsRow: {
            productName: 'TOTAL',
            categoryName: '',
            quantitySold: data.totals.totalUnitsSold,
            grossRevenue: data.totals.grossSales,
            discounts: data.totals.discounts,
            refunds: data.totals.refunds,
            netRevenue: data.totals.netRevenue,
            averageSellingPrice: '',
            revenueContribution: 100,
          },
          summaryCards: [
            { label: 'Total Units Sold', value: String(data.totals.totalUnitsSold) },
            { label: 'Gross Sales', value: formatInr(data.totals.grossSales) },
            { label: 'Net Revenue', value: formatInr(data.totals.netRevenue) },
          ],
        };
      }

      case 'category_sales': {
        const dash = await this.analytics.getDashboard({
          preset,
          startDate: params.startDate,
          endDate: params.endDate,
          paymentMethod: params.paymentMethod,
        });
        const totalNet = dash.charts.categoryRevenue.reduce((s, c) => s + c.netRevenue, 0);
        const totalQty = dash.charts.categoryRevenue.reduce((s, c) => s + c.quantitySold, 0);
        const totalGross = dash.charts.categoryRevenue.reduce((s, c) => s + c.grossRevenue, 0);
        return {
          title: 'Category-wise Sales Report',
          subtitle: `Period: ${rangeLabel}`,
          columns: [
            { key: 'categoryName', header: 'Category', width: 32 },
            { key: 'quantitySold', header: 'Units Sold', width: 14, isNumeric: true },
            { key: 'grossRevenue', header: 'Gross Revenue (INR)', width: 22, isCurrency: true },
            { key: 'netRevenue', header: 'Net Revenue (INR)', width: 22, isCurrency: true },
            { key: 'share', header: 'Share (%)', width: 14, isNumeric: true },
          ],
          rows: dash.charts.categoryRevenue.map((c) => ({
            categoryName: c.categoryName,
            quantitySold: c.quantitySold,
            grossRevenue: c.grossRevenue,
            netRevenue: c.netRevenue,
            share: totalNet > 0 ? Number(((c.netRevenue / totalNet) * 100).toFixed(2)) : 0,
          })),
          totalsRow: {
            categoryName: 'TOTAL',
            quantitySold: totalQty,
            grossRevenue: totalGross,
            netRevenue: totalNet,
            share: 100,
          },
          summaryCards: [
            { label: 'Categories Active', value: String(dash.charts.categoryRevenue.length) },
            { label: 'Units Sold', value: String(totalQty) },
            { label: 'Net Category Revenue', value: formatInr(totalNet) },
          ],
        };
      }

      case 'orders': {
        const list = await this.orders.listOrders({
          startDate: range.start,
          endDate: range.end,
          paymentMethod: params.paymentMethod,
          excludeDrafts: true,
          limit: 100,
          page: 1,
        });
        const rows = list.items.map((o: any) => ({
          orderNumber: o.orderNumber,
          invoiceNumber: o.invoice?.invoiceNumber ?? 'N/A',
          dateTime: `${formatIstDate(new Date(o.createdAt))} ${formatIstTime(new Date(o.createdAt))}`,
          orderType: o.orderType,
          status: o.status,
          paymentStatus: o.paymentStatus,
          methods: (o.payments || []).map((p: any) => `${p.method}(${p.amount})`).join(' + ') || 'N/A',
          subtotal: o.subtotalAmount,
          discount: o.discountAmount,
          tax: o.taxAmount,
          total: o.totalAmount,
          cashier: o.cashier?.name ?? '',
        }));
        const sumSubtotal = rows.reduce((s: number, r: any) => s + r.subtotal, 0);
        const sumTotal = rows.reduce((s: number, r: any) => s + r.total, 0);
        return {
          title: 'Complete Order History',
          subtitle: `Period: ${rangeLabel}`,
          columns: [
            { key: 'orderNumber', header: 'Order No', width: 22 },
            { key: 'invoiceNumber', header: 'Invoice No', width: 22 },
            { key: 'dateTime', header: 'Date & Time (IST)', width: 20 },
            { key: 'orderType', header: 'Type', width: 12 },
            { key: 'status', header: 'Order Status', width: 14 },
            { key: 'paymentStatus', header: 'Pay Status', width: 14 },
            { key: 'methods', header: 'Payment Methods', width: 22 },
            { key: 'subtotal', header: 'Subtotal (INR)', width: 16, isCurrency: true },
            { key: 'discount', header: 'Discount (INR)', width: 16, isCurrency: true },
            { key: 'tax', header: 'GST (INR)', width: 14, isCurrency: true },
            { key: 'total', header: 'Total (INR)', width: 16, isCurrency: true },
            { key: 'cashier', header: 'Cashier', width: 18 },
          ],
          rows,
          totalsRow: {
            orderNumber: 'TOTAL',
            invoiceNumber: `${rows.length} Orders`,
            dateTime: '',
            orderType: '',
            status: '',
            paymentStatus: '',
            methods: '',
            subtotal: sumSubtotal,
            discount: rows.reduce((s: number, r: any) => s + r.discount, 0),
            tax: rows.reduce((s: number, r: any) => s + r.tax, 0),
            total: sumTotal,
            cashier: '',
          },
          summaryCards: [
            { label: 'Total Orders', value: String(rows.length) },
            { label: 'Total Billed', value: formatInr(sumTotal) },
          ],
        };
      }

      case 'payments': {
        const payments = await this.prisma.payment.findMany({
          where: {
            paidAt: { gte: range.start, lte: range.end },
            ...(params.paymentMethod ? { method: params.paymentMethod } : {}),
            status: 'CAPTURED',
          },
          include: {
            order: { select: { orderNumber: true, status: true, invoice: { select: { invoiceNumber: true } } } },
            recordedBy: { select: { name: true } },
          },
          orderBy: { paidAt: 'desc' },
        });
        const rows = payments.map((p) => ({
          paidAt: `${formatIstDate(p.paidAt)} ${formatIstTime(p.paidAt)}`,
          orderNumber: p.order.orderNumber,
          invoiceNumber: p.order.invoice?.invoiceNumber ?? 'N/A',
          method: p.method,
          amount: Number(p.amount),
          reference: p.reference ?? '',
          cashier: p.recordedBy.name,
        }));
        const total = rows.reduce((s, r) => s + r.amount, 0);
        return {
          title: 'Payment Collection Report',
          subtitle: `Period: ${rangeLabel}`,
          columns: [
            { key: 'paidAt', header: 'Paid At (IST)', width: 20 },
            { key: 'orderNumber', header: 'Order No', width: 22 },
            { key: 'invoiceNumber', header: 'Invoice No', width: 22 },
            { key: 'method', header: 'Method', width: 12 },
            { key: 'amount', header: 'Amount (INR)', width: 16, isCurrency: true },
            { key: 'reference', header: 'Reference', width: 20 },
            { key: 'cashier', header: 'Recorded By', width: 20 },
          ],
          rows,
          totalsRow: {
            paidAt: 'TOTAL',
            orderNumber: `${rows.length} Transactions`,
            invoiceNumber: '',
            method: '',
            amount: total,
            reference: '',
            cashier: '',
          },
          summaryCards: [
            { label: 'Payments Count', value: String(rows.length) },
            { label: 'Total Collected', value: formatInr(total) },
          ],
        };
      }

      case 'expenses': {
        const exp = await this.expenses.listExpenses({
          preset,
          startDate: params.startDate,
          endDate: params.endDate,
        });
        const rows = exp.items.map((e: any) => ({
          date: formatIstDate(new Date(e.expenseDate)),
          category: e.category,
          title: e.title,
          description: e.description ?? '',
          method: e.paymentMethod,
          amount: e.amount,
          recordedBy: e.recordedBy?.name ?? '',
        }));
        return {
          title: 'Expense Report',
          subtitle: `Period: ${rangeLabel}`,
          columns: [
            { key: 'date', header: 'Date', width: 14 },
            { key: 'category', header: 'Category', width: 20 },
            { key: 'title', header: 'Title', width: 24 },
            { key: 'description', header: 'Description', width: 28 },
            { key: 'method', header: 'Payment Method', width: 16 },
            { key: 'amount', header: 'Amount (INR)', width: 16, isCurrency: true },
            { key: 'recordedBy', header: 'Recorded By', width: 18 },
          ],
          rows,
          totalsRow: {
            date: 'TOTAL',
            category: `${rows.length} Entries`,
            title: '',
            description: '',
            method: '',
            amount: exp.totalExpenses,
            recordedBy: '',
          },
          summaryCards: [
            { label: 'Expense Entries', value: String(rows.length) },
            { label: 'Total Expenses', value: formatInr(exp.totalExpenses) },
          ],
        };
      }

      case 'inventory': {
        const items = await this.inventory.listInventory();
        const rows = items.map((i) => ({
          sku: i.sku,
          name: i.name,
          unit: i.unit,
          currentStock: i.currentStock,
          minStockLevel: i.minStockLevel,
          costPerUnit: i.costPerUnit,
          stockValue: Number((i.currentStock * i.costPerUnit).toFixed(2)),
          status: i.isLowStock ? 'LOW STOCK' : 'OK',
        }));
        const totalValue = rows.reduce((s, r) => s + r.stockValue, 0);
        return {
          title: 'Inventory Stock Report',
          subtitle: `Snapshot as of ${formatIstDate(new Date())} ${formatIstTime(new Date())} IST`,
          columns: [
            { key: 'sku', header: 'SKU', width: 14 },
            { key: 'name', header: 'Ingredient', width: 24 },
            { key: 'unit', header: 'Unit', width: 10 },
            { key: 'currentStock', header: 'Available Qty', width: 14, isNumeric: true },
            { key: 'minStockLevel', header: 'Min Level', width: 14, isNumeric: true },
            { key: 'costPerUnit', header: 'Cost/Unit (INR)', width: 16, isCurrency: true },
            { key: 'stockValue', header: 'Stock Value (INR)', width: 18, isCurrency: true },
            { key: 'status', header: 'Status', width: 12 },
          ],
          rows,
          totalsRow: {
            sku: 'TOTAL',
            name: `${rows.length} Ingredients`,
            unit: '',
            currentStock: '',
            minStockLevel: '',
            costPerUnit: '',
            stockValue: totalValue,
            status: `${rows.filter((r) => r.status === 'LOW STOCK').length} Low`,
          },
          summaryCards: [
            { label: 'Ingredients Tracked', value: String(rows.length) },
            { label: 'Low Stock Alerts', value: String(rows.filter((r) => r.status === 'LOW STOCK').length) },
            { label: 'Total Stock Value', value: formatInr(totalValue) },
          ],
        };
      }

      case 'profit': {
        const dash = await this.analytics.getDashboard({
          preset,
          startDate: params.startDate,
          endDate: params.endDate,
        });
        const s = dash.summary;
        const rows = [
          { metric: 'Gross Sales', amount: s.grossSales, note: `${s.completedOrders} completed orders` },
          { metric: 'Discounts Deducted', amount: -s.discounts, note: 'Allocated order discounts' },
          { metric: 'Refunds Deducted', amount: -s.refunds, note: `${s.refundedOrders} refunded orders` },
          { metric: 'Net Sales', amount: s.netSales, note: 'Gross Sales - Discounts - Refunds' },
          { metric: 'Cost of Goods Sold (COGS)', amount: -s.cogs, note: `Configured cost coverage: ${s.cogsCoveragePercent}%` },
          { metric: 'Estimated Gross Profit', amount: s.estimatedGrossProfit, note: 'Net Sales - COGS' },
          { metric: 'Operating Expenses', amount: -s.totalExpenses, note: s.expensesConfigured ? 'Recorded cafe expenses' : 'No expenses recorded in period' },
          { metric: 'Estimated Operating Profit', amount: s.estimatedOperatingProfit, note: s.profitStatusNote },
        ];
        return {
          title: 'Estimated Profit & Loss Report',
          subtitle: `Period: ${rangeLabel} | Reliability: ${s.profitReliable ? 'Reliable' : 'Partial (Configure all product costs & expenses)'}`,
          columns: [
            { key: 'metric', header: 'Financial Line Item', width: 32 },
            { key: 'amount', header: 'Amount (INR)', width: 20, isCurrency: true },
            { key: 'note', header: 'Notes / Calculation Basis', width: 48 },
          ],
          rows,
          summaryCards: [
            { label: 'Net Sales', value: formatInr(s.netSales) },
            { label: 'Estimated COGS', value: formatInr(s.cogs) },
            { label: 'Operating Expenses', value: formatInr(s.totalExpenses) },
            { label: 'Est. Operating Profit', value: formatInr(s.estimatedOperatingProfit) },
          ],
        };
      }

      default:
        throw new BadRequestException(`Unsupported report type: ${params.reportType}`);
    }
  }

  async generateExport(params: ExportRequestParams): Promise<{
    buffer: Buffer;
    contentType: string;
    filename: string;
  }> {
    const dataset = await this.buildDataset(params);
    const settings = await this.settings.getSettings();
    const stamp = formatIstDate(new Date());
    const baseName = `LaVidaCasa-${params.reportType}-${stamp}`;

    if (params.format === 'csv') {
      const lines: string[] = [];
      lines.push(escapeCsvCell(`${settings.cafeName} - ${dataset.title}`));
      lines.push(escapeCsvCell(dataset.subtitle));
      lines.push(escapeCsvCell(`Exported at: ${formatIstDate(new Date())} ${formatIstTime(new Date())} IST`));
      lines.push('');
      lines.push(dataset.columns.map((c) => escapeCsvCell(c.header)).join(','));
      for (const row of dataset.rows) {
        lines.push(dataset.columns.map((c) => escapeCsvCell(row[c.key])).join(','));
      }
      if (dataset.totalsRow) {
        lines.push(dataset.columns.map((c) => escapeCsvCell(dataset.totalsRow![c.key])).join(','));
      }
      const csvBuffer = Buffer.from('\uFEFF' + lines.join('\r\n'), 'utf8');
      return {
        buffer: csvBuffer,
        contentType: 'text/csv; charset=utf-8',
        filename: `${baseName}.csv`,
      };
    }

    if (params.format === 'xlsx') {
      const workbook = new ExcelJS.Workbook();
      workbook.creator = settings.cafeName;
      workbook.created = new Date();

      const sheet = workbook.addWorksheet(dataset.title.slice(0, 31));
      const colCount = dataset.columns.length;

      // Brand header rows
      sheet.mergeCells(1, 1, 1, colCount);
      const titleCell = sheet.getCell(1, 1);
      titleCell.value = `${settings.cafeName} (${settings.tagline}) — ${dataset.title}`;
      titleCell.font = { bold: true, size: 14, color: { argb: 'FFFFFFFF' } };
      titleCell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF8E1425' } };
      titleCell.alignment = { vertical: 'middle', horizontal: 'left', indent: 1 };
      sheet.getRow(1).height = 28;

      sheet.mergeCells(2, 1, 2, colCount);
      const subCell = sheet.getCell(2, 1);
      subCell.value = `${dataset.subtitle}  |  Generated: ${formatIstDate(new Date())} ${formatIstTime(new Date())} IST`;
      subCell.font = { size: 10, italic: true, color: { argb: 'FF603C2D' } };
      subCell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFFFF4E4' } };
      sheet.getRow(2).height = 20;

      // Embed cafe logo in header if available
      const logoPath = resolveLogoPath();
      if (logoPath) {
        try {
          const imageId = workbook.addImage({
            buffer: fs.readFileSync(logoPath) as any,
            extension: 'png',
          });
          sheet.addImage(imageId, {
            tl: { col: Math.max(0, colCount - 1), row: 0 },
            ext: { width: 42, height: 42 },
          });
        } catch {
          // Non-fatal if image embedding fails
        }
      }

      const headerRowIdx = 4;
      const headerRow = sheet.getRow(headerRowIdx);
      dataset.columns.forEach((col, i) => {
        const cell = headerRow.getCell(i + 1);
        cell.value = col.header;
        cell.font = { bold: true, color: { argb: 'FFFFFFFF' } };
        cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF68101D' } };
        cell.alignment = {
          vertical: 'middle',
          horizontal: col.isCurrency || col.isNumeric ? 'right' : 'left',
        };
        sheet.getColumn(i + 1).width = col.width;
      });
      headerRow.height = 22;

      dataset.rows.forEach((rowData, rIdx) => {
        const row = sheet.getRow(headerRowIdx + 1 + rIdx);
        dataset.columns.forEach((col, cIdx) => {
          const cell = row.getCell(cIdx + 1);
          const val = rowData[col.key];
          cell.value = val ?? '';
          if (col.isCurrency && typeof val === 'number') {
            cell.numFmt = '₹#,##0.00';
          }
          if (rIdx % 2 === 1) {
            cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFF5E7D4' } };
          }
        });
      });

      const lastDataRowIdx = headerRowIdx + dataset.rows.length;
      if (dataset.rows.length > 0) {
        sheet.autoFilter = {
          from: { row: headerRowIdx, column: 1 },
          to: { row: lastDataRowIdx, column: colCount },
        };
      }

      if (dataset.totalsRow) {
        const totRow = sheet.getRow(lastDataRowIdx + 1);
        dataset.columns.forEach((col, cIdx) => {
          const cell = totRow.getCell(cIdx + 1);
          const val = dataset.totalsRow![col.key];
          cell.value = val ?? '';
          cell.font = { bold: true, color: { argb: 'FF8E1425' } };
          cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFFFF4E4' } };
          cell.border = {
            top: { style: 'thin', color: { argb: 'FF8E1425' } },
            bottom: { style: 'double', color: { argb: 'FF8E1425' } },
          };
          if (col.isCurrency && typeof val === 'number') {
            cell.numFmt = '₹#,##0.00';
          }
        });
        totRow.height = 22;
      }

      // Summary Sheet
      const summarySheet = workbook.addWorksheet('Summary');
      summarySheet.getColumn(1).width = 30;
      summarySheet.getColumn(2).width = 28;
      summarySheet.getCell('A1').value = `${settings.cafeName} — ${dataset.title}`;
      summarySheet.getCell('A1').font = { bold: true, size: 13, color: { argb: 'FF8E1425' } };
      summarySheet.getCell('A2').value = dataset.subtitle;
      dataset.summaryCards.forEach((card, idx) => {
        const r = summarySheet.getRow(idx + 4);
        r.getCell(1).value = card.label;
        r.getCell(1).font = { bold: true };
        r.getCell(2).value = card.value;
      });

      const arrayBuf = await workbook.xlsx.writeBuffer();
      return {
        buffer: Buffer.from(arrayBuf),
        contentType:
          'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
        filename: `${baseName}.xlsx`,
      };
    }

    // PDF export
    const doc = new PDFDocument({
      size: 'A4',
      layout: dataset.columns.length > 7 ? 'landscape' : 'portrait',
      margin: 36,
    });
    const chunks: Buffer[] = [];
    doc.on('data', (c) => chunks.push(Buffer.from(c)));

    const pageWidth = doc.page.width;
    const margin = 36;
    const contentWidth = pageWidth - margin * 2;
    const logoPath = resolveLogoPath();

    if (logoPath) {
      doc.image(logoPath, margin, 30, { width: 52, height: 52 });
    }

    doc
      .fillColor('#8E1425')
      .font('Helvetica-Bold')
      .fontSize(16)
      .text(settings.cafeName, margin + 62, 34);
    doc
      .fillColor('#603C2D')
      .font('Helvetica')
      .fontSize(10)
      .text(`${dataset.title}  |  ${dataset.subtitle}`, margin + 62, 54);
    doc
      .fontSize(8.5)
      .text(`Generated: ${formatIstDate(new Date())} ${formatIstTime(new Date())} IST`, margin + 62, 68);

    doc.y = 95;
    doc
      .strokeColor('#8E1425')
      .lineWidth(1.2)
      .moveTo(margin, doc.y)
      .lineTo(pageWidth - margin, doc.y)
      .stroke();
    doc.moveDown(0.6);

    // Summary boxes
    if (dataset.summaryCards.length > 0) {
      doc.font('Helvetica-Bold').fontSize(9.5).fillColor('#8E1425').text('Summary:');
      doc.font('Helvetica').fontSize(9).fillColor('#2B1B16');
      doc.text(
        dataset.summaryCards.map((c) => `${c.label}: ${c.value}`).join('   |   '),
      );
      doc.moveDown(0.7);
    }

    const colWidth = contentWidth / dataset.columns.length;
    const drawRow = (values: string[], isHeader = false, isTotal = false) => {
      if (doc.y > doc.page.height - 60) {
        doc.addPage();
      }
      const startY = doc.y;
      if (isHeader) {
        doc.rect(margin, startY - 3, contentWidth, 18).fill('#8E1425');
        doc.fillColor('#FFFFFF').font('Helvetica-Bold').fontSize(8);
      } else if (isTotal) {
        doc.rect(margin, startY - 3, contentWidth, 18).fill('#F5E7D4');
        doc.fillColor('#8E1425').font('Helvetica-Bold').fontSize(8);
      } else {
        doc.fillColor('#2B1B16').font('Helvetica').fontSize(8);
      }
      values.forEach((val, idx) => {
        const col = dataset.columns[idx];
        doc.text(val, margin + idx * colWidth + 2, startY, {
          width: colWidth - 4,
          align: col.isCurrency || col.isNumeric ? 'right' : 'left',
          lineBreak: false,
          ellipsis: true,
        });
      });
      doc.y = startY + 18;
    };

    drawRow(dataset.columns.map((c) => c.header), true, false);
    for (const row of dataset.rows) {
      drawRow(
        dataset.columns.map((c) => {
          const val = row[c.key];
          if (c.isCurrency && typeof val === 'number') return `INR ${val.toFixed(2)}`;
          return val !== undefined && val !== null ? String(val) : '';
        }),
      );
    }
    if (dataset.totalsRow) {
      drawRow(
        dataset.columns.map((c) => {
          const val = dataset.totalsRow![c.key];
          if (c.isCurrency && typeof val === 'number') return `INR ${val.toFixed(2)}`;
          return val !== undefined && val !== null ? String(val) : '';
        }),
        false,
        true,
      );
    }

    doc.end();
    const pdfBuf = await new Promise<Buffer>((resolve) => {
      doc.on('end', () => resolve(Buffer.concat(chunks)));
    });

    return {
      buffer: pdfBuf,
      contentType: 'application/pdf',
      filename: `${baseName}.pdf`,
    };
  }
}
