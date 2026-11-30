'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { Download, Printer } from 'lucide-react';
import { toast } from 'sonner';
import { AppShell } from '@/components/layout/AppShell';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Input, Label } from '@/components/ui/input';
import { apiDownload, apiFetch } from '@/lib/api';
import { formatINRExact } from '@/lib/utils';

function getTodayIstString() {
  return new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' });
}

export default function DailyReportPage() {
  const [date, setDate] = useState(getTodayIstString);
  const [report, setReport] = useState<any>(null);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await apiFetch(`/analytics/daily-report?date=${date}`);
      setReport(res);
    } catch (err: any) {
      toast.error(err.message);
    } finally {
      setLoading(false);
    }
  }, [date]);

  useEffect(() => {
    load();
  }, [load]);

  const s = report?.summary;

  return (
    <AppShell
      requiredPermission="analytics.view"
      title="Daily Sales Report"
      subtitle="Select any calendar date (IST) for complete end-of-day sales & collection audit"
      headerActions={
        <div className="flex flex-wrap gap-2">
          <Button
            size="sm"
            variant="secondary"
            onClick={() =>
              apiDownload(
                `/exports?reportType=daily_sales&format=xlsx&preset=custom&startDate=${date}&endDate=${date}`,
                `LaVidaCasa-daily-${date}.xlsx`,
              )
            }
          >
            <Download className="h-3.5 w-3.5" />
            Excel
          </Button>
          <Button
            size="sm"
            variant="outline"
            onClick={() =>
              apiDownload(
                `/exports?reportType=daily_sales&format=pdf&preset=custom&startDate=${date}&endDate=${date}`,
                `LaVidaCasa-daily-${date}.pdf`,
              )
            }
          >
            <Download className="h-3.5 w-3.5" />
            PDF
          </Button>
          <Button size="sm" onClick={() => window.print()}>
            <Printer className="h-3.5 w-3.5" />
            Print
          </Button>
        </div>
      }
    >
      <Card className="no-print mb-5 flex flex-wrap items-center gap-4 p-4">
        <div className="flex items-center gap-2">
          <Label htmlFor="daily-date">Report Date:</Label>
          <Input
            id="daily-date"
            type="date"
            value={date}
            onChange={(e) => setDate(e.target.value)}
            className="w-44"
          />
        </div>
      </Card>

      {loading || !s ? (
        <div className="h-64 animate-pulse rounded-2xl bg-[#F5E7D4]" />
      ) : (
        <div className="space-y-6">
          <div className="grid grid-cols-2 gap-4 md:grid-cols-4 xl:grid-cols-5">
            <SummaryBox label="Total Orders" value={String(s.totalOrders)} />
            <SummaryBox label="Completed Orders" value={String(s.completedOrders)} />
            <SummaryBox label="Cancelled Orders" value={String(s.cancelledOrders)} />
            <SummaryBox label="Refunded Orders" value={String(s.refundedOrders)} />
            <SummaryBox label="Total Items Sold" value={String(s.totalItemsSold)} />
            <SummaryBox label="Gross Sales" value={formatINRExact(s.grossSales)} />
            <SummaryBox label="Discounts" value={formatINRExact(s.discounts)} />
            <SummaryBox label="Refunds" value={formatINRExact(s.refunds)} />
            <SummaryBox label="Net Sales" value={formatINRExact(s.netSales)} highlight />
            <SummaryBox label="Expenses" value={formatINRExact(s.totalExpenses)} />
            <SummaryBox label="Cash Payments" value={formatINRExact(s.cashCollection)} />
            <SummaryBox label="UPI Payments" value={formatINRExact(s.upiCollection)} />
            <SummaryBox label="Card Payments" value={formatINRExact(s.cardCollection)} />
            <SummaryBox label="Online Payments" value={formatINRExact(s.otherCollection)} />
            <SummaryBox
              label="Estimated Profit"
              value={s.costsConfigured ? formatINRExact(s.estimatedOperatingProfit) : 'Pending Costs'}
            />
          </div>

          <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
            <Card>
              <CardHeader>
                <CardTitle>Top-Selling Products ({date})</CardTitle>
              </CardHeader>
              <CardContent>
                {report.topSellingProducts.length === 0 ? (
                  <p className="text-sm text-[#603C2D]">No products sold on this date.</p>
                ) : (
                  <table className="w-full text-left text-sm">
                    <thead className="border-b border-[#EAD7C3] text-xs uppercase text-[#8E1425]">
                      <tr>
                        <th className="py-2">Product</th>
                        <th className="py-2 text-right">Qty</th>
                        <th className="py-2 text-right">Net Revenue</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#F5E7D4]">
                      {report.topSellingProducts.map((p: any) => (
                        <tr key={p.productId}>
                          <td className="py-2 font-semibold">{p.productName}</td>
                          <td className="py-2 text-right tabular-nums">{p.quantitySold}</td>
                          <td className="py-2 text-right font-bold text-[#8E1425] tabular-nums">
                            {formatINRExact(p.netRevenue)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                )}
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <CardTitle>Category-wise Sales ({date})</CardTitle>
              </CardHeader>
              <CardContent>
                {report.categorySales.length === 0 ? (
                  <p className="text-sm text-[#603C2D]">No category sales on this date.</p>
                ) : (
                  <table className="w-full text-left text-sm">
                    <thead className="border-b border-[#EAD7C3] text-xs uppercase text-[#8E1425]">
                      <tr>
                        <th className="py-2">Category</th>
                        <th className="py-2 text-right">Units</th>
                        <th className="py-2 text-right">Net Revenue</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#F5E7D4]">
                      {report.categorySales.map((c: any) => (
                        <tr key={c.categoryName}>
                          <td className="py-2 font-semibold">{c.categoryName}</td>
                          <td className="py-2 text-right tabular-nums">{c.quantitySold}</td>
                          <td className="py-2 text-right font-bold text-[#8E1425] tabular-nums">
                            {formatINRExact(c.netRevenue)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                )}
              </CardContent>
            </Card>
          </div>
        </div>
      )}
    </AppShell>
  );
}

function SummaryBox({
  label,
  value,
  highlight = false,
}: {
  label: string;
  value: string;
  highlight?: boolean;
}) {
  return (
    <Card className={highlight ? 'bg-[#8E1425] p-4 text-white' : 'p-4'}>
      <p className={`text-xs font-semibold ${highlight ? 'text-[#E9A0A0]' : 'text-[#603C2D]'}`}>
        {label}
      </p>
      <p className={`mt-1 font-display text-xl font-bold tabular-nums ${highlight ? 'text-white' : 'text-[#8E1425]'}`}>
        {value}
      </p>
    </Card>
  );
}
