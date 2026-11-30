'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { Download } from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { toast } from 'sonner';
import { AppShell } from '@/components/layout/AppShell';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Label } from '@/components/ui/input';
import { apiDownload, apiFetch } from '@/lib/api';
import { formatINRExact } from '@/lib/utils';

const MONTHS = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December',
];

export default function MonthlyReportPage() {
  const nowIst = new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' });
  const [year, setYear] = useState(Number(nowIst.slice(0, 4)));
  const [month, setMonth] = useState(Number(nowIst.slice(5, 7)));
  const [monthly, setMonthly] = useState<any>(null);
  const [yearly, setYearly] = useState<any>(null);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [mRes, yRes] = await Promise.all([
        apiFetch(`/analytics/monthly-report?year=${year}&month=${month}`),
        apiFetch(`/analytics/yearly-report?year=${year}`),
      ]);
      setMonthly(mRes);
      setYearly(yRes);
    } catch (err: any) {
      toast.error(err.message);
    } finally {
      setLoading(false);
    }
  }, [year, month]);

  useEffect(() => {
    load();
  }, [load]);

  const s = monthly?.summary;
  const monthStart = `${year}-${String(month).padStart(2, '0')}-01`;
  const lastDay = new Date(Date.UTC(year, month, 0)).getUTCDate();
  const monthEnd = `${year}-${String(month).padStart(2, '0')}-${String(lastDay).padStart(2, '0')}`;

  return (
    <AppShell
      requiredPermission="analytics.view"
      title="Monthly & Yearly Reports"
      subtitle="Monthly revenue, daily averages, peak/low days, growth vs previous month & yearly rollups"
      headerActions={
        <div className="flex gap-2">
          <Button
            size="sm"
            variant="secondary"
            onClick={() =>
              apiDownload(
                `/exports?reportType=monthly_sales&format=xlsx&preset=custom&startDate=${monthStart}&endDate=${monthEnd}`,
                `LaVidaCasa-monthly-${year}-${month}.xlsx`,
              )
            }
          >
            <Download className="h-3.5 w-3.5" />
            Export Excel
          </Button>
          <Button
            size="sm"
            variant="outline"
            onClick={() =>
              apiDownload(
                `/exports?reportType=monthly_sales&format=pdf&preset=custom&startDate=${monthStart}&endDate=${monthEnd}`,
                `LaVidaCasa-monthly-${year}-${month}.pdf`,
              )
            }
          >
            <Download className="h-3.5 w-3.5" />
            Export PDF
          </Button>
        </div>
      }
    >
      <Card className="mb-5 flex flex-wrap items-center gap-4 p-4">
        <div className="flex items-center gap-2">
          <Label>Month:</Label>
          <select
            value={month}
            onChange={(e) => setMonth(Number(e.target.value))}
            className="h-10 rounded-xl border border-[#DFC9B4] bg-white px-3 text-sm"
          >
            {MONTHS.map((mName, idx) => (
              <option key={mName} value={idx + 1}>
                {mName}
              </option>
            ))}
          </select>
        </div>
        <div className="flex items-center gap-2">
          <Label>Year:</Label>
          <select
            value={year}
            onChange={(e) => setYear(Number(e.target.value))}
            className="h-10 rounded-xl border border-[#DFC9B4] bg-white px-3 text-sm"
          >
            {[2025, 2026, 2027, 2028].map((y) => (
              <option key={y} value={y}>
                {y}
              </option>
            ))}
          </select>
        </div>
      </Card>

      {loading || !s ? (
        <div className="h-72 animate-pulse rounded-2xl bg-[#F5E7D4]" />
      ) : (
        <div className="space-y-6">
          <div className="grid grid-cols-2 gap-4 md:grid-cols-4">
            <Card className="bg-[#8E1425] p-4 text-white">
              <p className="text-xs text-[#E9A0A0]">Total Monthly Revenue</p>
              <p className="mt-1 font-display text-2xl font-bold tabular-nums">
                {formatINRExact(s.totalSales)}
              </p>
              <p className="mt-1 text-xs text-[#FFF4E4]/85">
                {monthly.previousMonthComparison.growthPercent !== null
                  ? `${monthly.previousMonthComparison.growthPercent >= 0 ? '+' : ''}${monthly.previousMonthComparison.growthPercent}% vs prev month`
                  : `Prev month: ${formatINRExact(monthly.previousMonthComparison.previousRevenue)}`}
              </p>
            </Card>
            <Card className="p-4">
              <p className="text-xs text-[#603C2D]">Total Orders &amp; Units</p>
              <p className="mt-1 font-display text-2xl font-bold text-[#8E1425] tabular-nums">
                {s.completedOrders} / {s.totalItemsSold}
              </p>
              <p className="mt-1 text-xs text-[#603C2D]/75">
                AOV: {formatINRExact(s.averageOrderValue)}
              </p>
            </Card>
            <Card className="p-4">
              <p className="text-xs text-[#603C2D]">Avg Daily Revenue</p>
              <p className="mt-1 font-display text-2xl font-bold text-[#8E1425] tabular-nums">
                {formatINRExact(s.averageDailyRevenue)}
              </p>
              <p className="mt-1 text-xs text-[#603C2D]/75">
                Best: {s.bestSellingProduct?.productName || '-'}
              </p>
            </Card>
            <Card className="p-4">
              <p className="text-xs text-[#603C2D]">Expenses &amp; Est. Profit</p>
              <p className="mt-1 font-display text-2xl font-bold text-[#603C2D] tabular-nums">
                {formatINRExact(s.totalExpenses)}
              </p>
              <p className="mt-1 text-xs text-[#603C2D]/75">
                Est. Profit:{' '}
                {s.costsConfigured ? formatINRExact(s.estimatedOperatingProfit) : 'Pending Costs'}
              </p>
            </Card>
          </div>

          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            <Card className="p-4">
              <p className="text-xs font-bold uppercase text-emerald-700">Highest Sales Day</p>
              <p className="mt-1 font-display text-lg font-bold text-[#3E2419]">
                {monthly.highestSalesDay
                  ? `${monthly.highestSalesDay.date} — ${formatINRExact(monthly.highestSalesDay.netSales)} (${monthly.highestSalesDay.orders} orders)`
                  : 'No sales recorded this month'}
              </p>
            </Card>
            <Card className="p-4">
              <p className="text-xs font-bold uppercase text-[#603C2D]">Lowest Sales Day</p>
              <p className="mt-1 font-display text-lg font-bold text-[#3E2419]">
                {monthly.lowestSalesDay
                  ? `${monthly.lowestSalesDay.date} — ${formatINRExact(monthly.lowestSalesDay.netSales)} (${monthly.lowestSalesDay.orders} orders)`
                  : 'No sales recorded this month'}
              </p>
            </Card>
          </div>

          <Card>
            <CardHeader>
              <CardTitle>Yearly Sales Summary ({year})</CardTitle>
            </CardHeader>
            <CardContent className="h-72">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={yearly?.monthlyBreakdown || []}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#EAD7C3" />
                  <XAxis dataKey="label" tick={{ fontSize: 11 }} />
                  <YAxis tick={{ fontSize: 11 }} />
                  <Tooltip formatter={(v: any) => formatINRExact(v)} />
                  <Bar dataKey="totalSales" name="Sales (₹)" fill="#8E1425" radius={[6, 6, 0, 0]} />
                  <Bar dataKey="expenses" name="Expenses (₹)" fill="#E9A0A0" radius={[6, 6, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </CardContent>
          </Card>
        </div>
      )}
    </AppShell>
  );
}
