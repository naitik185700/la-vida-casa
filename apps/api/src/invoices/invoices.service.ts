import { Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import * as fs from 'node:fs';
import * as path from 'node:path';
import PDFDocument from 'pdfkit';
import { AuditService } from '../audit/audit.service';
import { formatIstDate, formatIstTime } from '../common/date-range.util';
import { PrismaService } from '../prisma/prisma.service';

export function resolveLogoPath(): string | null {
  const candidates = [
    path.resolve(process.cwd(), 'assets/brand/logo-receipt.png'),
    path.resolve(process.cwd(), '../../assets/brand/logo-receipt.png'),
    path.resolve(__dirname, '../../../../assets/brand/logo-receipt.png'),
    path.resolve(__dirname, '../../../assets/brand/logo-receipt.png'),
  ];
  for (const p of candidates) {
    if (fs.existsSync(p)) return p;
  }
  return null;
}

@Injectable()
export class InvoicesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  async listInvoices(params: {
    search?: string;
    startDate?: Date;
    endDate?: Date;
    page?: number;
    limit?: number;
  }) {
    const page = Math.max(1, params.page ?? 1);
    const limit = Math.min(100, Math.max(1, params.limit ?? 25));

    const where: Prisma.InvoiceWhereInput = {};
    if (params.startDate || params.endDate) {
      where.issuedAt = {
        ...(params.startDate ? { gte: params.startDate } : {}),
        ...(params.endDate ? { lte: params.endDate } : {}),
      };
    }
    if (params.search?.trim()) {
      const q = params.search.trim();
      where.OR = [
        { invoiceNumber: { contains: q, mode: 'insensitive' } },
        { order: { orderNumber: { contains: q, mode: 'insensitive' } } },
        { order: { customer: { name: { contains: q, mode: 'insensitive' } } } },
        { order: { customer: { phone: { contains: q, mode: 'insensitive' } } } },
      ];
    }

    const [items, total] = await Promise.all([
      this.prisma.invoice.findMany({
        where,
        include: {
          order: {
            include: {
              items: true,
              payments: true,
              customer: true,
              cashier: { select: { id: true, name: true } },
            },
          },
        },
        orderBy: { issuedAt: 'desc' },
        skip: (page - 1) * limit,
        take: limit,
      }),
      this.prisma.invoice.count({ where }),
    ]);

    return {
      items: items.map((inv) => ({
        ...inv,
        order: {
          ...inv.order,
          subtotalAmount: Number(inv.order.subtotalAmount),
          discountAmount: Number(inv.order.discountAmount),
          taxRate: Number(inv.order.taxRate),
          taxableAmount: Number(inv.order.taxableAmount),
          cgstAmount: Number(inv.order.cgstAmount),
          sgstAmount: Number(inv.order.sgstAmount),
          taxAmount: Number(inv.order.taxAmount),
          totalAmount: Number(inv.order.totalAmount),
          paidAmount: Number(inv.order.paidAmount),
          refundedAmount: Number(inv.order.refundedAmount),
          items: inv.order.items.map((i) => ({
            ...i,
            unitPrice: Number(i.unitPrice),
            lineGross: Number(i.lineGross),
            allocatedDiscount: Number(i.allocatedDiscount),
            lineTotal: Number(i.lineTotal),
          })),
          payments: inv.order.payments.map((p) => ({
            ...p,
            amount: Number(p.amount),
          })),
        },
      })),
      total,
      page,
      limit,
      totalPages: Math.ceil(total / limit),
    };
  }

  async getInvoice(id: string) {
    const inv = await this.prisma.invoice.findUnique({
      where: { id },
      include: {
        order: {
          include: {
            items: true,
            payments: true,
            refunds: true,
            customer: true,
            cashier: { select: { id: true, name: true } },
          },
        },
      },
    });
    if (!inv) throw new NotFoundException('Invoice not found');

    const settings = await this.prisma.businessSettings.findUnique({ where: { id: 'default' } });

    return {
      ...inv,
      settings: settings
        ? {
            ...settings,
            gstRate: Number(settings.gstRate),
          }
        : null,
      order: {
        ...inv.order,
        subtotalAmount: Number(inv.order.subtotalAmount),
        discountAmount: Number(inv.order.discountAmount),
        taxRate: Number(inv.order.taxRate),
        taxableAmount: Number(inv.order.taxableAmount),
        cgstAmount: Number(inv.order.cgstAmount),
        sgstAmount: Number(inv.order.sgstAmount),
        taxAmount: Number(inv.order.taxAmount),
        totalAmount: Number(inv.order.totalAmount),
        paidAmount: Number(inv.order.paidAmount),
        refundedAmount: Number(inv.order.refundedAmount),
        items: inv.order.items.map((i) => ({
          ...i,
          unitPrice: Number(i.unitPrice),
          lineGross: Number(i.lineGross),
          allocatedDiscount: Number(i.allocatedDiscount),
          taxableAmount: Number(i.taxableAmount),
          taxAmount: Number(i.taxAmount),
          lineTotal: Number(i.lineTotal),
        })),
        payments: inv.order.payments.map((p) => ({
          ...p,
          amount: Number(p.amount),
        })),
      },
    };
  }

  async markReprinted(id: string, actorId: string) {
    const inv = await this.prisma.invoice.findUnique({ where: { id } });
    if (!inv) throw new NotFoundException('Invoice not found');

    const updated = await this.prisma.invoice.update({
      where: { id },
      data: {
        reprintCount: { increment: 1 },
        lastReprintedAt: new Date(),
      },
    });

    await this.audit.log({
      userId: actorId,
      action: 'INVOICE_REPRINTED',
      entityType: 'Invoice',
      entityId: id,
      details: { invoiceNumber: inv.invoiceNumber, reprintCount: updated.reprintCount },
    });

    return updated;
  }

  async generatePdfBuffer(id: string, format: 'a4' | '80mm' | '58mm' = 'a4'): Promise<{
    buffer: Buffer;
    filename: string;
  }> {
    const data = await this.getInvoice(id);
    const { order, settings } = data;

    const pageSize: [number, number] | 'A4' =
      format === '58mm' ? [164, 640] : format === '80mm' ? [226, 720] : 'A4';
    const margin = format === 'a4' ? 40 : 12;

    const doc = new PDFDocument({
      size: pageSize,
      margin,
      info: {
        Title: `Invoice ${data.invoiceNumber}`,
        Author: settings?.cafeName || 'LA VIDA CASA',
      },
    });

    const chunks: Buffer[] = [];
    doc.on('data', (chunk) => chunks.push(Buffer.from(chunk)));

    const logoPath = resolveLogoPath();
    const pageWidth =
      typeof pageSize === 'string' ? 595.28 : pageSize[0];
    const contentWidth = pageWidth - margin * 2;

    // Header Logo
    if (logoPath) {
      const logoSize = format === 'a4' ? 76 : 48;
      const x = (pageWidth - logoSize) / 2;
      doc.image(logoPath, x, doc.y, { width: logoSize, height: logoSize });
      doc.moveDown(format === 'a4' ? 4.5 : 3.2);
    }

    doc
      .fillColor('#8E1425')
      .font('Helvetica-Bold')
      .fontSize(format === 'a4' ? 18 : 11)
      .text(settings?.cafeName || 'LA VIDA CASA', { align: 'center' });

    doc
      .fillColor('#603C2D')
      .font('Helvetica')
      .fontSize(format === 'a4' ? 9 : 7)
      .text(settings?.tagline || 'ESTD. 2026', { align: 'center' });

    if (settings?.address) {
      doc.text(settings.address, { align: 'center' });
    }
    if (settings?.phone) {
      doc.text(`Tel: ${settings.phone}${settings.gstin ? `  |  GSTIN: ${settings.gstin}` : ''}`, {
        align: 'center',
      });
    }

    doc.moveDown(0.5);
    doc
      .strokeColor('#8E1425')
      .lineWidth(1)
      .moveTo(margin, doc.y)
      .lineTo(pageWidth - margin, doc.y)
      .stroke();
    doc.moveDown(0.5);

    const fontSizeBody = format === 'a4' ? 10 : 7.5;
    doc.fillColor('#2B1B16').fontSize(fontSizeBody);
    doc.text(`Invoice No: ${data.invoiceNumber}`);
    doc.text(`Order No: ${order.orderNumber}`);
    doc.text(
      `Date: ${formatIstDate(new Date(data.issuedAt))}   Time: ${formatIstTime(new Date(data.issuedAt))}`,
    );
    doc.text(`Order Type: ${order.orderType.replace('_', ' ')}${order.tableNumber ? ` (Table ${order.tableNumber})` : ''}`);
    if (order.cashier?.name) {
      doc.text(`Cashier: ${order.cashier.name}`);
    }
    if (order.customer?.name) {
      doc.text(`Customer: ${order.customer.name}${order.customer.phone ? ` (${order.customer.phone})` : ''}`);
    }

    doc.moveDown(0.5);
    doc
      .strokeColor('#D9C3B0')
      .lineWidth(0.75)
      .moveTo(margin, doc.y)
      .lineTo(pageWidth - margin, doc.y)
      .stroke();
    doc.moveDown(0.4);

    // Table header
    doc.font('Helvetica-Bold').fontSize(fontSizeBody).fillColor('#8E1425');
    const yHeader = doc.y;
    doc.text('Item', margin, yHeader, { width: contentWidth * 0.52 });
    doc.text('Qty', margin + contentWidth * 0.52, yHeader, {
      width: contentWidth * 0.14,
      align: 'right',
    });
    doc.text('Rate', margin + contentWidth * 0.66, yHeader, {
      width: contentWidth * 0.16,
      align: 'right',
    });
    doc.text('Amt', margin + contentWidth * 0.82, yHeader, {
      width: contentWidth * 0.18,
      align: 'right',
    });
    doc.moveDown(0.4);

    doc.font('Helvetica').fillColor('#2B1B16').fontSize(fontSizeBody);
    for (const item of order.items) {
      const label = item.variantName
        ? `${item.productName} (${item.variantName})`
        : item.productName;
      const yRow = doc.y;
      doc.text(label, margin, yRow, { width: contentWidth * 0.52 });
      const nextY = doc.y;
      doc.text(String(item.quantity), margin + contentWidth * 0.52, yRow, {
        width: contentWidth * 0.14,
        align: 'right',
      });
      doc.text(`INR ${item.unitPrice.toFixed(2)}`, margin + contentWidth * 0.66, yRow, {
        width: contentWidth * 0.16,
        align: 'right',
      });
      doc.text(`INR ${item.lineGross.toFixed(2)}`, margin + contentWidth * 0.82, yRow, {
        width: contentWidth * 0.18,
        align: 'right',
      });
      doc.y = Math.max(nextY, doc.y) + 2;
    }

    doc.moveDown(0.4);
    doc
      .strokeColor('#D9C3B0')
      .lineWidth(0.75)
      .moveTo(margin, doc.y)
      .lineTo(pageWidth - margin, doc.y)
      .stroke();
    doc.moveDown(0.5);

    const drawSummaryRow = (label: string, val: string, bold = false) => {
      const y = doc.y;
      doc.font(bold ? 'Helvetica-Bold' : 'Helvetica').fontSize(bold ? fontSizeBody + 1 : fontSizeBody);
      doc.text(label, margin, y, { width: contentWidth * 0.6 });
      doc.text(val, margin + contentWidth * 0.6, y, {
        width: contentWidth * 0.4,
        align: 'right',
      });
      doc.moveDown(0.25);
    };

    drawSummaryRow('Subtotal', `INR ${order.subtotalAmount.toFixed(2)}`);
    if (order.discountAmount > 0) {
      drawSummaryRow(
        `Discount${order.discountReason ? ` (${order.discountReason})` : ''}`,
        `-INR ${order.discountAmount.toFixed(2)}`,
      );
    }
    if (order.taxAmount > 0) {
      const taxLabelPrefix = order.taxMode === 'INCLUSIVE' ? 'Incl. ' : '';
      drawSummaryRow(
        `${taxLabelPrefix}CGST (${(order.taxRate / 2).toFixed(2)}%)`,
        `INR ${order.cgstAmount.toFixed(2)}`,
      );
      drawSummaryRow(
        `${taxLabelPrefix}SGST (${(order.taxRate / 2).toFixed(2)}%)`,
        `INR ${order.sgstAmount.toFixed(2)}`,
      );
    }
    drawSummaryRow('TOTAL PAYABLE', `INR ${order.totalAmount.toFixed(2)}`, true);

    if (order.payments && order.payments.length > 0) {
      doc.moveDown(0.3);
      doc.font('Helvetica-Bold').fontSize(fontSizeBody).fillColor('#603C2D').text('Payments:');
      doc.font('Helvetica').fillColor('#2B1B16');
      for (const p of order.payments) {
        drawSummaryRow(
          `${p.method}${p.reference ? ` (${p.reference})` : ''}`,
          `INR ${p.amount.toFixed(2)}`,
        );
      }
    }

    doc.moveDown(0.8);
    doc
      .fillColor('#8E1425')
      .font('Helvetica-Bold')
      .fontSize(format === 'a4' ? 9.5 : 7.5)
      .text(
        settings?.receiptFooter ||
          'Thank you for visiting La Vida Casa. Sip, relax & stay cozy!',
        { align: 'center' },
      );

    if (data.reprintCount > 0) {
      doc
        .moveDown(0.3)
        .fillColor('#603C2D')
        .font('Helvetica')
        .fontSize(7)
        .text(`Reprint #${data.reprintCount}`, { align: 'center' });
    }

    doc.end();

    const buffer = await new Promise<Buffer>((resolve) => {
      doc.on('end', () => resolve(Buffer.concat(chunks)));
    });

    return {
      buffer,
      filename: `${data.invoiceNumber.replace(/[\\/]/g, '-')}-${format}.pdf`,
    };
  }
}
