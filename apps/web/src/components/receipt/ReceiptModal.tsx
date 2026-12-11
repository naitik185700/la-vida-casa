'use client';

import React, { useEffect, useState } from 'react';
import { Download, Printer, RotateCw } from 'lucide-react';
import { toast } from 'sonner';
import { apiDownload, apiFetch } from '@/lib/api';
import { formatINRExact, formatISTDateTime } from '@/lib/utils';
import { BrandLogo } from '../brand/BrandLogo';
import { Button } from '../ui/button';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '../ui/dialog';

export function ReceiptModal({
  invoiceId,
  open,
  onClose,
}: {
  invoiceId: string | null;
  open: boolean;
  onClose: () => void;
}) {
  const [data, setData] = useState<any>(null);
  const [loading, setLoading] = useState(false);
  const [format, setFormat] = useState<'80mm' | '58mm' | 'a4'>('80mm');

  useEffect(() => {
    if (!open || !invoiceId) return;
    setLoading(true);
    apiFetch(`/invoices/${invoiceId}`)
      .then((res) => setData(res))
      .catch((err) => toast.error(err.message || 'Failed to load invoice'))
      .finally(() => setLoading(false));
  }, [open, invoiceId]);

  const handlePrint = async () => {
    if (!data) return;
    try {
      await apiFetch(`/invoices/${data.id}/reprint`, { method: 'POST' });
    } catch {
      // non-fatal
    }
    window.print();
  };

  const handleDownloadPdf = async (pdfFormat: '58mm' | '80mm' | 'a4') => {
    if (!data) return;
    try {
      await apiDownload(
        `/invoices/${data.id}/pdf?format=${pdfFormat}`,
        `${data.invoiceNumber.replace(/[\\/]/g, '-')}-${pdfFormat}.pdf`,
      );
      toast.success(`Downloaded ${pdfFormat.toUpperCase()} PDF receipt`);
    } catch (err: any) {
      toast.error(err.message || 'Failed to download PDF');
    }
  };

  const order = data?.order;
  const settings = data?.settings;
  const snapshot = data?.snapshotJson as Record<string, any> | undefined;
  const billAddress =
    settings?.address?.trim() ||
    snapshot?.address?.trim() ||
    '167, Pocket C, Sector 14, Hisar 125001';
  const billCustomerName =
    order?.customerName?.trim() ||
    order?.customer?.name?.trim() ||
    snapshot?.customerName?.trim() ||
    '';
  const billCustomerPhone =
    order?.customerPhone?.trim() ||
    order?.customer?.phone?.trim() ||
    snapshot?.customerPhone?.trim() ||
    '';
  const widthClass =
    format === '58mm' ? 'max-w-[240px]' : format === '80mm' ? 'max-w-[330px]' : 'max-w-xl';

  return (
    <Dialog open={open} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="print-receipt-dialog max-w-2xl bg-[#FFF4E4]">
        <DialogHeader className="no-print">
          <DialogTitle>La Vida Casa Receipt & Invoice</DialogTitle>
          <div className="flex flex-wrap items-center gap-2 pt-2">
            {(['58mm', '80mm', 'a4'] as const).map((f) => (
              <Button
                key={f}
                size="sm"
                variant={format === f ? 'default' : 'outline'}
                onClick={() => setFormat(f)}
              >
                {f.toUpperCase()}
              </Button>
            ))}
            <div className="ml-auto flex flex-wrap gap-2">
              <Button size="sm" variant="secondary" onClick={() => handleDownloadPdf(format)}>
                <Download className="h-3.5 w-3.5" />
                PDF ({format.toUpperCase()})
              </Button>
              <Button size="sm" onClick={handlePrint}>
                <Printer className="h-3.5 w-3.5" />
                Print Receipt
              </Button>
            </div>
          </div>
        </DialogHeader>

        {loading || !data ? (
          <div className="flex items-center justify-center py-12 text-sm text-[#603C2D]">
            <RotateCw className="mr-2 h-4 w-4 animate-spin" />
            Loading invoice...
          </div>
        ) : (
          <div
            className={`print-receipt-root mx-auto w-full rounded-2xl border border-[#DFC9B4] bg-white p-5 text-[#2B1B16] shadow-sm ${widthClass}`}
          >
            <div className="flex flex-col items-center text-center">
              <BrandLogo size={format === 'a4' ? 76 : 56} />
              <h3 className="mt-2 font-display text-lg font-bold text-[#8E1425]">
                {settings?.cafeName || 'LA VIDA CASA'}
              </h3>
              <p className="text-[10px] font-semibold tracking-[0.2em] text-[#603C2D]">
                {settings?.tagline || 'ESTD. 2026'}
              </p>
              <p className="mt-1 text-[11px] font-semibold leading-snug text-[#2B1B16]">
                {billAddress}
              </p>
              {settings?.phone && (
                <p className="mt-0.5 text-[11px] text-[#603C2D]/85">
                  Tel: {settings.phone}
                  {settings.gstin ? ` | GSTIN: ${settings.gstin}` : ''}
                </p>
              )}
            </div>

            <div className="my-3 border-t border-dashed border-[#C79A8B]" />

            <div className="space-y-1 text-xs">
              <div className="flex justify-between">
                <span className="text-[#603C2D]">Invoice No:</span>
                <span className="font-bold">{data.invoiceNumber}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-[#603C2D]">Order No:</span>
                <span className="font-semibold">{order.orderNumber}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-[#603C2D]">Date:</span>
                <span>{formatISTDateTime(data.issuedAt)}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-[#603C2D]">Type:</span>
                <span>
                  {order.orderType.replace('_', ' ')}
                  {order.tableNumber ? ` (Table ${order.tableNumber})` : ''}
                </span>
              </div>
              {order.cashier?.name && (
                <div className="flex justify-between">
                  <span className="text-[#603C2D]">Cashier:</span>
                  <span>{order.cashier.name}</span>
                </div>
              )}
            </div>

            <div className="my-2.5 rounded-xl border border-[#EAD7C3] bg-[#FFF4E4]/65 px-3 py-2 text-xs">
              <p className="mb-1 text-[10px] font-bold uppercase tracking-wider text-[#8E1425]">
                Customer Details
              </p>
              <div className="flex justify-between gap-2">
                <span className="text-[#603C2D]">Customer Name:</span>
                <span className="text-right font-semibold text-[#2B1B16]">
                  {billCustomerName || 'Walk-in Guest'}
                </span>
              </div>
              <div className="mt-0.5 flex justify-between gap-2">
                <span className="text-[#603C2D]">Mobile No:</span>
                <span className="text-right font-semibold tabular-nums text-[#2B1B16]">
                  {billCustomerPhone || '—'}
                </span>
              </div>
            </div>

            <div className="my-3 border-t border-dashed border-[#C79A8B]" />

            <table className="w-full text-xs">
              <thead>
                <tr className="border-b border-[#EAD7C3] text-left text-[#8E1425]">
                  <th className="pb-1.5 font-semibold">Item</th>
                  <th className="pb-1.5 text-right font-semibold">Qty</th>
                  <th className="pb-1.5 text-right font-semibold">Rate</th>
                  <th className="pb-1.5 text-right font-semibold">Amt</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#F5E7D4]">
                {order.items.map((item: any) => (
                  <tr key={item.id}>
                    <td className="py-1.5 pr-1">
                      <div className="font-medium">{item.productName}</div>
                      {item.variantName && (
                        <div className="text-[10px] text-[#603C2D]/75">{item.variantName}</div>
                      )}
                    </td>
                    <td className="py-1.5 text-right tabular-nums">{item.quantity}</td>
                    <td className="py-1.5 text-right tabular-nums">
                      {formatINRExact(item.unitPrice)}
                    </td>
                    <td className="py-1.5 text-right font-medium tabular-nums">
                      {formatINRExact(item.lineGross)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>

            <div className="my-3 border-t border-dashed border-[#C79A8B]" />

            <div className="space-y-1 text-xs">
              <div className="flex justify-between">
                <span>Subtotal</span>
                <span className="tabular-nums">{formatINRExact(order.subtotalAmount)}</span>
              </div>
              {order.discountAmount > 0 && (
                <div className="flex justify-between text-emerald-700">
                  <span>Discount {order.discountReason ? `(${order.discountReason})` : ''}</span>
                  <span className="tabular-nums">-{formatINRExact(order.discountAmount)}</span>
                </div>
              )}
              {order.taxAmount > 0 && (
                <>
                  <div className="flex justify-between text-[#603C2D]/85">
                    <span>
                      {order.taxMode === 'INCLUSIVE' ? 'Incl. ' : ''}CGST ({(order.taxRate / 2).toFixed(2)}%)
                    </span>
                    <span className="tabular-nums">{formatINRExact(order.cgstAmount)}</span>
                  </div>
                  <div className="flex justify-between text-[#603C2D]/85">
                    <span>
                      {order.taxMode === 'INCLUSIVE' ? 'Incl. ' : ''}SGST ({(order.taxRate / 2).toFixed(2)}%)
                    </span>
                    <span className="tabular-nums">{formatINRExact(order.sgstAmount)}</span>
                  </div>
                </>
              )}
              <div className="flex justify-between border-t border-[#EAD7C3] pt-2 text-sm font-bold text-[#8E1425]">
                <span>TOTAL PAYABLE</span>
                <span className="tabular-nums">{formatINRExact(order.totalAmount)}</span>
              </div>
            </div>

            {order.payments && order.payments.length > 0 && (
              <div className="mt-3 rounded-xl bg-[#FFF4E4] p-2.5 text-xs">
                <p className="mb-1 font-semibold text-[#603C2D]">Payments Recorded</p>
                {order.payments.map((p: any) => (
                  <div key={p.id} className="flex justify-between">
                    <span>
                      {p.method}
                      {p.reference ? ` (${p.reference})` : ''}
                    </span>
                    <span className="font-semibold tabular-nums">{formatINRExact(p.amount)}</span>
                  </div>
                ))}
              </div>
            )}

            <p className="mt-4 text-center text-[11px] font-semibold text-[#8E1425]">
              {settings?.receiptFooter ||
                'Thank you for visiting La Vida Casa. Sip, relax & stay cozy!'}
            </p>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
