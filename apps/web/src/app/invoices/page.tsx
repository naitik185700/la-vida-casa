'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { Download, Printer, Receipt, Search } from 'lucide-react';
import { toast } from 'sonner';
import { AppShell } from '@/components/layout/AppShell';
import { ReceiptModal } from '@/components/receipt/ReceiptModal';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Badge, Input } from '@/components/ui/input';
import { apiDownload, apiFetch } from '@/lib/api';
import { formatINRExact, formatISTDateTime } from '@/lib/utils';

export default function InvoicesPage() {
  const [invoices, setInvoices] = useState<any[]>([]);
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);
  const [activeInvoiceId, setActiveInvoiceId] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const qs = new URLSearchParams({ limit: '50' });
      if (search.trim()) qs.set('search', search.trim());
      const res = await apiFetch(`/invoices?${qs.toString()}`);
      setInvoices(res.items || []);
    } catch (err: any) {
      toast.error(err.message);
    } finally {
      setLoading(false);
    }
  }, [search]);

  useEffect(() => {
    load();
  }, [load]);

  return (
    <AppShell
      requiredPermission="orders.view"
      title="Billing & Invoices"
      subtitle="Sequential GST-ready invoices, thermal reprinting & PDF downloads"
    >
      <Card className="mb-5 p-4">
        <div className="relative max-w-md">
          <Search className="absolute left-3 top-3 h-4 w-4 text-[#603C2D]/60" />
          <Input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search invoice #, order #, customer..."
            className="pl-9"
          />
        </div>
      </Card>

      <Card className="overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-[#EAD7C3] bg-[#F5E7D4]/75 text-xs uppercase text-[#8E1425]">
              <tr>
                <th className="px-4 py-3">Invoice No</th>
                <th className="px-4 py-3">Order No</th>
                <th className="px-4 py-3">Customer</th>
                <th className="px-4 py-3">Issued At</th>
                <th className="px-4 py-3">Payment</th>
                <th className="px-4 py-3 text-right">Amount</th>
                <th className="px-4 py-3 text-center">Reprints</th>
                <th className="px-4 py-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#F5E7D4]">
              {loading ? (
                <tr>
                  <td colSpan={8} className="px-4 py-10 text-center text-[#603C2D]">
                    Loading invoices...
                  </td>
                </tr>
              ) : invoices.length === 0 ? (
                <tr>
                  <td colSpan={8} className="px-4 py-10 text-center text-[#603C2D]">
                    <Receipt className="mx-auto mb-2 h-8 w-8 text-[#8E1425]/40" />
                    No invoices issued yet.
                  </td>
                </tr>
              ) : (
                invoices.map((inv) => {
                  const custName = inv.order?.customerName || inv.order?.customer?.name;
                  const custPhone = inv.order?.customerPhone || inv.order?.customer?.phone;
                  return (
                  <tr key={inv.id} className="hover:bg-[#FFF4E4]/60">
                    <td className="px-4 py-3 font-bold text-[#8E1425]">{inv.invoiceNumber}</td>
                    <td className="px-4 py-3 text-xs font-semibold text-[#603C2D]">
                      {inv.order.orderNumber}
                    </td>
                    <td className="px-4 py-3 text-xs">
                      <div className="font-semibold text-[#2B1B16]">
                        {custName || 'Walk-in Guest'}
                      </div>
                      {custPhone && (
                        <div className="text-[11px] text-[#603C2D]/75 tabular-nums">
                          {custPhone}
                        </div>
                      )}
                    </td>
                    <td className="px-4 py-3 text-xs">{formatISTDateTime(inv.issuedAt)}</td>
                    <td className="px-4 py-3 text-xs">
                      {(inv.order.payments || []).map((p: any) => p.method).join(' + ')}
                    </td>
                    <td className="px-4 py-3 text-right font-bold tabular-nums">
                      {formatINRExact(inv.order.totalAmount)}
                    </td>
                    <td className="px-4 py-3 text-center">
                      <Badge variant="beige">{inv.reprintCount}</Badge>
                    </td>
                    <td className="px-4 py-3">
                      <div className="flex justify-end gap-1.5">
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => setActiveInvoiceId(inv.id)}
                        >
                          <Printer className="h-3.5 w-3.5" />
                          View / Print
                        </Button>
                        <Button
                          size="sm"
                          variant="secondary"
                          onClick={() =>
                            apiDownload(
                              `/invoices/${inv.id}/pdf?format=a4`,
                              `${inv.invoiceNumber.replace(/[\\/]/g, '-')}.pdf`,
                            )
                          }
                        >
                          <Download className="h-3.5 w-3.5" />
                          A4 PDF
                        </Button>
                      </div>
                    </td>
                  </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </Card>

      <ReceiptModal
        invoiceId={activeInvoiceId}
        open={Boolean(activeInvoiceId)}
        onClose={() => {
          setActiveInvoiceId(null);
          load();
        }}
      />
    </AppShell>
  );
}
