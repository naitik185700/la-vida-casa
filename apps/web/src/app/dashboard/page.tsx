'use client';

import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertCircle,
  ArrowUpRight,
  Award,
  Clock,
  Coffee,
  CreditCard,
  IndianRupee,
  RefreshCw,
  ShoppingBag,
  Smartphone,
  TrendingDown,
  TrendingUp,
  Wallet,
} from 'lucide-react';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { toast } from 'sonner';
import { DatePresetBar, PresetValue } from '@/components/analytics/DatePresetBar';
import { BrandLogo } from '@/components/brand/BrandLogo';
import { CozyCatDoodle } from '@/components/brand/CozyDecorations';
import { AppShell } from '@/components/layout/AppShell';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/input';
import { apiFetch } from '@/lib/api';
import { formatINR, formatINRExact } from '@/lib/utils';

const PIE_COLORS = ['#8E1425', '#603C2D', '#E9A0A0', '#B85D68'];

export default function DashboardPage() {
  const [preset, setPreset] = useState<PresetValue>('today');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [trendMode, setTrendMode] = useState<'daily' | 'weekly' | 'monthly'>('weekly');
  const [data, setData] = useState<any>(null);
  const [loading, setLoading] = useState(true);

  const loadDashboard = useCallback(async () => {
    if (preset === 'custom' && (!startDate || !endDate)) return;
    setLoading(true);
    try {
      const qs = new URLSearchParams({ preset });
      if (preset === 'custom') {
        qs.set('startDate', startDate);
        qs.set('endDate', endDate);
      }
      const res = await apiFetch(`/analytics/dashboard?${qs.toString()}`);
      setData(res);
    } catch (err: any) {
      toast.error(err.message || 'Failed to load dashboard');
    } finally {
      setLoading(false);
    }
  }, [preset, startDate, endDate]);

  useEffect(() => {
    loadDashboard();
  }, [loadDashboard]);

  const s = data?.summary;
  const charts = data?.charts;
  const trendData =
    trendMode === 'daily'
      ? charts?.dailySeries || []
      : trendMode === 'weekly'
        ? charts?.weeklySeries || []
        : charts?.monthlySeries || [];

  return (
    <AppShell
      requiredPermission="dashboard.view"
      title="Owner Dashboard"
      subtitle="Live PostgreSQL sales, collections, product performance & cozy operations overview"
      headerActions={
        <Button size="sm" variant="outline" onClick={loadDashboard}>
          <RefreshCw className="h-3.5 w-3.5" />
          Refresh
        </Button>
      }
    >
      {/* Top Banner & Date Filter */}
      <Card className="mb-5 border-[#EAD7C3] bg-gradient-to-r from-white via-[#FFF4E4] to-[#F5E7D4] p-4">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex items-center gap-3">
            <BrandLogo size={54} />
            <div>
              <div className="flex items-center gap-2">
                <h3 className="font-display text-lg font-bold text-[#8E1425]">
                  LA VIDA CASA LIVE ANALYTICS
                </h3>
                {data?.comparison?.salesChangePercent !== null &&
                  data?.comparison?.salesChangePercent !== undefined && (
                    <Badge
                      variant={
                        data.comparison.salesChangePercent >= 0 ? 'success' : 'warning'
                      }
                    >
                      <ArrowUpRight className="h-3 w-3" />
                      {data.comparison.salesChangePercent >= 0 ? '+' : ''}
                      {data.comparison.salesChangePercent}% vs prev period
                    </Badge>
                  )}
              </div>
              <p className="text-xs text-[#603C2D]">
                Period: <span className="font-semibold">{data?.range?.label || 'Today'}</span> •
                All calculations derived directly from PostgreSQL orders &amp; ledger
              </p>
            </div>
          </div>
          <CozyCatDoodle className="hidden h-12 w-12 xl:block" />
        </div>

        <div className="mt-3 border-t border-[#EAD7C3] pt-3">
          <DatePresetBar
            preset={preset}
            onPresetChange={setPreset}
            startDate={startDate}
            endDate={endDate}
            onStartDateChange={setStartDate}
            onEndDateChange={setEndDate}
          />
        </div>
      </Card>

      {loading || !s ? (
        <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
          {Array.from({ length: 8 }).map((_, i) => (
            <div key={i} className="h-28 animate-pulse rounded-2xl bg-[#F5E7D4]" />
          ))}
        </div>
      ) : (
        <div className="space-y-6">
          {/* Primary KPI Grid (14 required metrics) */}
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <StatCard
              title="Total Sales (Net)"
              value={formatINRExact(s.totalSales)}
              hint={`Gross: ${formatINR(s.grossSales)} • Disc: ${formatINR(s.discounts)}`}
              icon={IndianRupee}
              accent
            />
            <StatCard
              title="Total Orders"
              value={String(s.totalOrders)}
              hint={`Completed: ${s.completedOrders} • Pending: ${s.pendingOrders}`}
              icon={ShoppingBag}
            />
            <StatCard
              title="Total Items Sold"
              value={String(s.totalItemsSold)}
              hint={`Cancelled: ${s.cancelledOrders} • Refunded: ${s.refundedOrders}`}
              icon={Coffee}
            />
            <StatCard
              title="Average Order Value"
              value={formatINRExact(s.averageOrderValue)}
              hint={`Prev period orders: ${data?.comparison?.previousOrders ?? 0}`}
              icon={TrendingUp}
            />
          </div>

          {/* Payment Collections + Expenses + Profit */}
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6">
            <MiniMetric label="Cash Collection" value={formatINRExact(s.cashCollection)} icon={Wallet} />
            <MiniMetric label="UPI Collection" value={formatINRExact(s.upiCollection)} icon={Smartphone} />
            <MiniMetric label="Card Collection" value={formatINRExact(s.cardCollection)} icon={CreditCard} />
            <MiniMetric label="Other / Online" value={formatINRExact(s.otherCollection)} icon={IndianRupee} />
            <MiniMetric label="Total Expenses" value={formatINRExact(s.totalExpenses)} icon={TrendingDown} />
            <Card className="p-4">
              <div className="flex items-center justify-between">
                <p className="text-xs font-semibold text-[#603C2D]">Estimated Profit</p>
                {!s.profitReliable && (
                  <span title={s.profitStatusNote}>
                    <AlertCircle className="h-4 w-4 text-amber-600" />
                  </span>
                )}
              </div>
              <p className="mt-1.5 font-display text-xl font-bold text-[#8E1425] tabular-nums">
                {s.costsConfigured ? formatINRExact(s.estimatedOperatingProfit) : 'Pending Costs'}
              </p>
              <p className="mt-1 text-[11px] text-[#603C2D]/75">
                {s.profitReliable
                  ? 'Reliable estimate (COGS + Expenses)'
                  : `Cost coverage: ${s.cogsCoveragePercent}%`}
              </p>
            </Card>
          </div>

          {/* Best & Lowest Selling + Pending / Completed */}
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-4">
            <Card className="p-4">
              <div className="flex items-center gap-2 text-xs font-bold uppercase text-[#8E1425]">
                <Award className="h-4 w-4" />
                Best-Selling Product
              </div>
              <p className="mt-2 font-display text-lg font-bold text-[#3E2419]">
                {s.bestSellingProduct?.productName || 'No sales yet'}
              </p>
              <p className="text-xs text-[#603C2D]">
                {s.bestSellingProduct
                  ? `${s.bestSellingProduct.quantitySold} sold • ${formatINR(s.bestSellingProduct.netRevenue)}`
                  : 'Complete an order to track'}
              </p>
            </Card>

            <Card className="p-4">
              <div className="flex items-center gap-2 text-xs font-bold uppercase text-[#603C2D]">
                <TrendingDown className="h-4 w-4" />
                Lowest-Selling Product
              </div>
              <p className="mt-2 font-display text-lg font-bold text-[#3E2419]">
                {s.lowestSellingProduct?.productName || 'No sales yet'}
              </p>
              <p className="text-xs text-[#603C2D]">
                {s.lowestSellingProduct
                  ? `${s.lowestSellingProduct.quantitySold} sold • ${formatINR(s.lowestSellingProduct.netRevenue)}`
                  : 'Complete an order to track'}
              </p>
            </Card>

            <Card className="p-4">
              <div className="flex items-center gap-2 text-xs font-bold uppercase text-amber-700">
                <Clock className="h-4 w-4" />
                Pending Orders
              </div>
              <p className="mt-2 font-display text-2xl font-bold text-amber-700 tabular-nums">
                {s.pendingOrders}
              </p>
              <p className="text-xs text-[#603C2D]">Active in counter / kitchen queue</p>
            </Card>

            <Card className="p-4">
              <div className="flex items-center gap-2 text-xs font-bold uppercase text-emerald-700">
                <ShoppingBag className="h-4 w-4" />
                Completed Orders
              </div>
              <p className="mt-2 font-display text-2xl font-bold text-emerald-700 tabular-nums">
                {s.completedOrders}
              </p>
              <p className="text-xs text-[#603C2D]">Closed &amp; accounted in revenue</p>
            </Card>
          </div>

          {/* Charts Row 1: Sales Trend (Daily/Weekly/Monthly) & Category Revenue */}
          <div className="grid grid-cols-1 gap-5 xl:grid-cols-12">
            <Card className="xl:col-span-7">
              <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-2">
                <div>
                  <CardTitle>Sales Trend</CardTitle>
                  <CardDescription>Daily, weekly &amp; monthly revenue trajectory</CardDescription>
                </div>
                <div className="flex gap-1">
                  {(['daily', 'weekly', 'monthly'] as const).map((m) => (
                    <button
                      key={m}
                      type="button"
                      onClick={() => setTrendMode(m)}
                      className={`rounded-lg px-2.5 py-1 text-xs font-semibold capitalize ${
                        trendMode === m
                          ? 'bg-[#8E1425] text-white'
                          : 'bg-[#F5E7D4] text-[#603C2D]'
                      }`}
                    >
                      {m}
                    </button>
                  ))}
                </div>
              </CardHeader>
              <CardContent className="h-72">
                {trendData.length === 0 ? (
                  <EmptyChart label="No completed sales in this window yet" />
                ) : (
                  <ResponsiveContainer width="100%" height="100%">
                    <AreaChart data={trendData}>
                      <CartesianGrid strokeDasharray="3 3" stroke="#EAD7C3" />
                      <XAxis dataKey="date" tick={{ fontSize: 11, fill: '#603C2D' }} />
                      <YAxis tick={{ fontSize: 11, fill: '#603C2D' }} />
                      <Tooltip formatter={(v: any) => formatINRExact(v)} />
                      <Area
                        type="monotone"
                        dataKey="netSales"
                        name="Net Sales"
                        stroke="#8E1425"
                        fill="#E9A0A0"
                        fillOpacity={0.45}
                        strokeWidth={2.5}
                      />
                    </AreaChart>
                  </ResponsiveContainer>
                )}
              </CardContent>
            </Card>

            <Card className="xl:col-span-5">
              <CardHeader>
                <CardTitle>Payment Method Distribution</CardTitle>
                <CardDescription>Cash, UPI, Card &amp; Online net collection</CardDescription>
              </CardHeader>
              <CardContent className="h-72">
                {(charts?.paymentBreakdown || []).every((p: any) => p.amount === 0) ? (
                  <EmptyChart label="No payments recorded in selected period" />
                ) : (
                  <ResponsiveContainer width="100%" height="100%">
                    <PieChart>
                      <Pie
                        data={(charts?.paymentBreakdown || []).filter((p: any) => p.amount > 0)}
                        dataKey="amount"
                        nameKey="method"
                        cx="50%"
                        cy="50%"
                        innerRadius={55}
                        outerRadius={90}
                        paddingAngle={4}
                        label={(entry: any) => `${entry.method}: ${formatINR(entry.amount)}`}
                      >
                        {(charts?.paymentBreakdown || []).map((_: any, index: number) => (
                          <Cell
                            key={index}
                            fill={PIE_COLORS[index % PIE_COLORS.length]}
                          />
                        ))}
                      </Pie>
                      <Tooltip formatter={(v: any) => formatINRExact(v)} />
                    </PieChart>
                  </ResponsiveContainer>
                )}
              </CardContent>
            </Card>
          </div>

          {/* Charts Row 2: Top 10 Products, Category Revenue & Hourly Orders */}
          <div className="grid grid-cols-1 gap-5 xl:grid-cols-2">
            <Card>
              <CardHeader>
                <CardTitle>Top 10 Selling Products</CardTitle>
                <CardDescription>Units sold across your menu</CardDescription>
              </CardHeader>
              <CardContent className="h-80">
                {(charts?.top10Products || []).length === 0 ? (
                  <EmptyChart label="No product sales yet" />
                ) : (
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart
                      data={charts.top10Products}
                      layout="vertical"
                      margin={{ left: 20, right: 20 }}
                    >
                      <CartesianGrid strokeDasharray="3 3" stroke="#EAD7C3" />
                      <XAxis type="number" tick={{ fontSize: 11, fill: '#603C2D' }} />
                      <YAxis
                        type="category"
                        dataKey="productName"
                        width={130}
                        tick={{ fontSize: 11, fill: '#3E2419' }}
                      />
                      <Tooltip />
                      <Bar dataKey="quantitySold" name="Qty Sold" fill="#8E1425" radius={[0, 8, 8, 0]} />
                    </BarChart>
                  </ResponsiveContainer>
                )}
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <CardTitle>Category-wise Revenue</CardTitle>
                <CardDescription>Revenue across La Vida Casa categories</CardDescription>
              </CardHeader>
              <CardContent className="h-80">
                {(charts?.categoryRevenue || []).length === 0 ? (
                  <EmptyChart label="No category sales yet" />
                ) : (
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={charts.categoryRevenue}>
                      <CartesianGrid strokeDasharray="3 3" stroke="#EAD7C3" />
                      <XAxis dataKey="categoryName" tick={{ fontSize: 10, fill: '#603C2D' }} />
                      <YAxis tick={{ fontSize: 11, fill: '#603C2D' }} />
                      <Tooltip formatter={(v: any) => formatINRExact(v)} />
                      <Bar dataKey="netRevenue" name="Net Revenue" fill="#603C2D" radius={[8, 8, 0, 0]} />
                    </BarChart>
                  </ResponsiveContainer>
                )}
              </CardContent>
            </Card>
          </div>

          <Card>
            <CardHeader>
              <CardTitle>Hourly Order Distribution (IST)</CardTitle>
              <CardDescription>Peak cafe rush hours across 24-hour clock</CardDescription>
            </CardHeader>
            <CardContent className="h-64">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={charts?.hourlyDistribution || []}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#EAD7C3" />
                  <XAxis dataKey="label" tick={{ fontSize: 10, fill: '#603C2D' }} />
                  <YAxis allowDecimals={false} tick={{ fontSize: 11, fill: '#603C2D' }} />
                  <Tooltip />
                  <Bar dataKey="orders" name="Orders" fill="#E9A0A0" radius={[6, 6, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </CardContent>
          </Card>
        </div>
      )}
    </AppShell>
  );
}

function StatCard({
  title,
  value,
  hint,
  icon: Icon,
  accent = false,
}: {
  title: string;
  value: string;
  hint: string;
  icon: React.ComponentType<{ className?: string }>;
  accent?: boolean;
}) {
  return (
    <Card
      className={
        accent
          ? 'border-[#8E1425]/30 bg-gradient-to-br from-[#8E1425] to-[#68101D] p-5 text-white'
          : 'p-5'
      }
    >
      <div className="flex items-center justify-between">
        <p className={`text-xs font-semibold uppercase tracking-wide ${accent ? 'text-[#E9A0A0]' : 'text-[#603C2D]'}`}>
          {title}
        </p>
        <Icon className={`h-5 w-5 ${accent ? 'text-[#E9A0A0]' : 'text-[#8E1425]'}`} />
      </div>
      <p className={`mt-2 font-display text-2xl font-bold tabular-nums ${accent ? 'text-white' : 'text-[#8E1425]'}`}>
        {value}
      </p>
      <p className={`mt-1 text-xs ${accent ? 'text-[#FFF4E4]/85' : 'text-[#603C2D]/75'}`}>
        {hint}
      </p>
    </Card>
  );
}

function MiniMetric({
  label,
  value,
  icon: Icon,
}: {
  label: string;
  value: string;
  icon: React.ComponentType<{ className?: string }>;
}) {
  return (
    <Card className="p-4">
      <div className="flex items-center justify-between">
        <p className="text-xs font-semibold text-[#603C2D]">{label}</p>
        <Icon className="h-4 w-4 text-[#8E1425]" />
      </div>
      <p className="mt-1.5 font-display text-xl font-bold text-[#8E1425] tabular-nums">{value}</p>
    </Card>
  );
}

function EmptyChart({ label }: { label: string }) {
  return (
    <div className="flex h-full items-center justify-center rounded-2xl border border-dashed border-[#EAD7C3] bg-[#FFF4E4]/50 text-xs font-medium text-[#603C2D]">
      {label}
    </div>
  );
}
