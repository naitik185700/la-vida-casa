'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { RefreshCw } from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { toast } from 'sonner';
import { DatePresetBar, PresetValue } from '@/components/analytics/DatePresetBar';
import { AppShell } from '@/components/layout/AppShell';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { apiFetch } from '@/lib/api';
import { formatINR, formatINRExact } from '@/lib/utils';

const COLORS = ['#8E1425', '#603C2D', '#E9A0A0', '#A92234', '#C79A8B'];

export default function SalesAnalyticsPage() {
  const [preset, setPreset] = useState<PresetValue>('last30days');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [data, setData] = useState<any>(null);

  const load = useCallback(async () => {
    if (preset === 'custom' && (!startDate || !endDate)) return;
    try {
      const qs = new URLSearchParams({ preset });
      if (preset === 'custom') {
        qs.set('startDate', startDate);
        qs.set('endDate', endDate);
      }
      const res = await apiFetch(`/analytics/dashboard?${qs.toString()}`);
      setData(res);
    } catch (err: any) {
      toast.error(err.message);
    }
  }, [preset, startDate, endDate]);

  useEffect(() => {
    load();
  }, [load]);

  const s = data?.summary;
  const charts = data?.charts;

  return (
    <AppShell
      requiredPermission="analytics.view"
      title="Sales Analytics"
      subtitle="Deep category performance, payment mix, hourly rush patterns & period comparisons"
      headerActions={
        <Button size="sm" variant="outline" onClick={load}>
          <RefreshCw className="h-3.5 w-3.5" />
          Refresh
        </Button>
      }
    >
      <Card className="mb-5 p-4">
        <DatePresetBar
          preset={preset}
          onPresetChange={setPreset}
          startDate={startDate}
          endDate={endDate}
          onStartDateChange={setStartDate}
          onEndDateChange={setEndDate}
        />
      </Card>

      {s && (
        <div className="space-y-6">
          <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
            <Card className="p-4">
              <p className="text-xs text-[#603C2D]">Gross Sales</p>
              <p className="mt-1 font-display text-2xl font-bold text-[#8E1425] tabular-nums">
                {formatINRExact(s.grossSales)}
              </p>
            </Card>
            <Card className="p-4">
              <p className="text-xs text-[#603C2D]">Net Revenue</p>
              <p className="mt-1 font-display text-2xl font-bold text-[#8E1425] tabular-nums">
                {formatINRExact(s.totalSales)}
              </p>
            </Card>
            <Card className="p-4">
              <p className="text-xs text-[#603C2D]">Avg Order Value</p>
              <p className="mt-1 font-display text-2xl font-bold text-[#603C2D] tabular-nums">
                {formatINRExact(s.averageOrderValue)}
              </p>
            </Card>
            <Card className="p-4">
              <p className="text-xs text-[#603C2D]">Previous Period Sales</p>
              <p className="mt-1 font-display text-2xl font-bold text-[#603C2D] tabular-nums">
                {formatINRExact(data.comparison?.previousSales || 0)}
              </p>
            </Card>
          </div>

          <div className="grid grid-cols-1 gap-5 xl:grid-cols-2">
            <Card>
              <CardHeader>
                <CardTitle>Category Revenue &amp; Quantity</CardTitle>
                <CardDescription>Which cafe categories drive your revenue</CardDescription>
              </CardHeader>
              <CardContent className="h-80">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={charts?.categoryRevenue || []}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#EAD7C3" />
                    <XAxis dataKey="categoryName" tick={{ fontSize: 10 }} />
                    <YAxis tick={{ fontSize: 11 }} />
                    <Tooltip formatter={(v: any) => formatINRExact(v)} />
                    <Legend />
                    <Bar dataKey="netRevenue" name="Net Revenue (₹)" fill="#8E1425" radius={[8, 8, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <CardTitle>Payment Method Mix</CardTitle>
                <CardDescription>Net collection share across Cash, UPI, Card &amp; Online</CardDescription>
              </CardHeader>
              <CardContent className="h-80">
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie
                      data={(charts?.paymentBreakdown || []).filter((p: any) => p.amount > 0)}
                      dataKey="amount"
                      nameKey="method"
                      cx="50%"
                      cy="50%"
                      outerRadius={100}
                      label={(e: any) => `${e.method}: ${formatINR(e.amount)}`}
                    >
                      {(charts?.paymentBreakdown || []).map((_: any, i: number) => (
                        <Cell key={i} fill={COLORS[i % COLORS.length]} />
                      ))}
                    </Pie>
                    <Tooltip formatter={(v: any) => formatINRExact(v)} />
                  </PieChart>
                </ResponsiveContainer>
              </CardContent>
            </Card>
          </div>

          <Card>
            <CardHeader>
              <CardTitle>Hourly Order &amp; Revenue Distribution</CardTitle>
            </CardHeader>
            <CardContent className="h-72">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={charts?.hourlyDistribution || []}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#EAD7C3" />
                  <XAxis dataKey="label" tick={{ fontSize: 10 }} />
                  <YAxis tick={{ fontSize: 11 }} />
                  <Tooltip />
                  <Legend />
                  <Bar dataKey="orders" name="Orders" fill="#603C2D" radius={[6, 6, 0, 0]} />
                  <Bar dataKey="sales" name="Sales (₹)" fill="#E9A0A0" radius={[6, 6, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </CardContent>
          </Card>
        </div>
      )}
    </AppShell>
  );
}
