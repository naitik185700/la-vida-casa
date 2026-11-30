'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { BarChart3, Download, RefreshCw, TrendingUp } from 'lucide-react';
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
import { DatePresetBar, PresetValue } from '@/components/analytics/DatePresetBar';
import { AppShell } from '@/components/layout/AppShell';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Badge } from '@/components/ui/input';
import { apiDownload, apiFetch } from '@/lib/api';
import { formatINR, formatINRExact, formatISTDateTime } from '@/lib/utils';

export default function ItemWiseSalesPage() {
  const [preset, setPreset] = useState<PresetValue>('today');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [sortBy, setSortBy] = useState<'qty_desc' | 'qty_asc' | 'rev_desc' | 'rev_asc' | 'alpha'>('qty_desc');
  const [tab, setTab] = useState<'all' | 'top_qty' | 'top_rev' | 'slow' | 'zero'>('all');
  const [data, setData] = useState<any>(null);
  const [loading, setLoading] = useState(true);

  // Drilldown modal
  const [drilldown, setDrilldown] = useState<any>(null);
  const [loadingDrilldown, setLoadingDrilldown] = useState(false);

  const loadItemSales = useCallback(async () => {
    if (preset === 'custom' && (!startDate || !endDate)) return;
    setLoading(true);
    try {
      const qs = new URLSearchParams({ preset, sortBy });
      if (preset === 'custom') {
        qs.set('startDate', startDate);
        qs.set('endDate', endDate);
      }
      const res = await apiFetch(`/analytics/item-sales?${qs.toString()}`);
      setData(res);
    } catch (err: any) {
      toast.error(err.message || 'Failed to load item-wise sales');
    } finally {
      setLoading(false);
    }
  }, [preset, startDate, endDate, sortBy]);

  useEffect(() => {
    loadItemSales();
  }, [loadItemSales]);

  const openDrilldown = async (productId: string) => {
    setLoadingDrilldown(true);
    try {
      const qs = new URLSearchParams({ preset });
      if (preset === 'custom') {
        qs.set('startDate', startDate);
        qs.set('endDate', endDate);
      }
      const res = await apiFetch(`/analytics/item-sales/${productId}?${qs.toString()}`);
      setDrilldown(res);
    } catch (err: any) {
      toast.error(err.message || 'Unable to load product breakdown');
    } finally {
      setLoadingDrilldown(false);
    }
  };

  const displayRows: any[] = !data
    ? []
    : tab === 'top_qty'
      ? data.top10ByQuantity
      : tab === 'top_rev'
        ? data.top10ByRevenue
        : tab === 'slow'
          ? data.slowMoving
          : tab === 'zero'
            ? data.zeroSales
            : data.items;

  return (
    <AppShell
      requiredPermission="analytics.view"
      title="Item-wise Sales"
      subtitle="Exact units sold, gross/net revenue, variant splits (₹119 vs ₹159) & product drilldowns"
      headerActions={
        <div className="flex gap-2">
          <Button
            size="sm"
            variant="secondary"
            onClick={() =>
              apiDownload(
                `/exports?reportType=item_sales&format=xlsx&preset=${preset}${
                  preset === 'custom' ? `&startDate=${startDate}&endDate=${endDate}` : ''
                }`,
                'LaVidaCasa-item-sales.xlsx',
              )
            }
          >
            <Download className="h-3.5 w-3.5" />
            Excel
          </Button>
          <Button size="sm" variant="outline" onClick={loadItemSales}>
            <RefreshCw className="h-3.5 w-3.5" />
          </Button>
        </div>
      }
    >
      <Card className="mb-5 space-y-3 p-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <DatePresetBar
            preset={preset}
            onPresetChange={setPreset}
            startDate={startDate}
            endDate={endDate}
            onStartDateChange={setStartDate}
            onEndDateChange={setEndDate}
          />
          <select
            value={sortBy}
            onChange={(e) => setSortBy(e.target.value as any)}
            className="h-9 rounded-xl border border-[#DFC9B4] bg-white px-3 text-xs font-semibold text-[#603C2D]"
          >
            <option value="qty_desc">Highest Quantity Sold</option>
            <option value="qty_asc">Lowest Quantity Sold</option>
            <option value="rev_desc">Highest Revenue</option>
            <option value="rev_asc">Lowest Revenue</option>
            <option value="alpha">Alphabetical</option>
          </select>
        </div>

        <div className="flex flex-wrap gap-2 border-t border-[#EAD7C3] pt-3">
          {(
            [
              { id: 'all', label: 'All Menu Items' },
              { id: 'top_qty', label: 'Top 10 by Quantity' },
              { id: 'top_rev', label: 'Top 10 by Revenue' },
              { id: 'slow', label: 'Slow-Moving' },
              { id: 'zero', label: 'Zero-Sales in Period' },
            ] as const
          ).map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setTab(t.id)}
              className={`rounded-xl px-3 py-1.5 text-xs font-semibold ${
                tab === t.id
                  ? 'bg-[#8E1425] text-white'
                  : 'bg-[#F5E7D4] text-[#603C2D] hover:bg-[#ead6bc]'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>
      </Card>

      {data && (
        <div className="mb-5 grid grid-cols-2 gap-4 md:grid-cols-5">
          <Card className="p-4">
            <p className="text-xs font-semibold text-[#603C2D]">Total Units Sold</p>
            <p className="mt-1 font-display text-2xl font-bold text-[#8E1425] tabular-nums">
              {data.totals.totalUnitsSold}
            </p>
          </Card>
          <Card className="p-4">
            <p className="text-xs font-semibold text-[#603C2D]">Gross Revenue</p>
            <p className="mt-1 font-display text-2xl font-bold text-[#8E1425] tabular-nums">
              {formatINRExact(data.totals.grossSales)}
            </p>
          </Card>
          <Card className="p-4">
            <p className="text-xs font-semibold text-[#603C2D]">Discounts</p>
            <p className="mt-1 font-display text-2xl font-bold text-[#603C2D] tabular-nums">
              {formatINRExact(data.totals.discounts)}
            </p>
          </Card>
          <Card className="p-4">
            <p className="text-xs font-semibold text-[#603C2D]">Refunds</p>
            <p className="mt-1 font-display text-2xl font-bold text-red-700 tabular-nums">
              {formatINRExact(data.totals.refunds)}
            </p>
          </Card>
          <Card className="bg-[#8E1425] p-4 text-white">
            <p className="text-xs font-semibold text-[#E9A0A0]">Net Revenue</p>
            <p className="mt-1 font-display text-2xl font-bold tabular-nums">
              {formatINRExact(data.totals.netRevenue)}
            </p>
          </Card>
        </div>
      )}

      <Card className="overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-[#EAD7C3] bg-[#F5E7D4]/80 text-xs uppercase text-[#8E1425]">
              <tr>
                <th className="px-4 py-3">Product Name</th>
                <th className="px-4 py-3">Category</th>
                <th className="px-4 py-3 text-right">Quantity Sold</th>
                <th className="px-4 py-3 text-right">Gross Revenue</th>
                <th className="px-4 py-3 text-right">Discounts</th>
                <th className="px-4 py-3 text-right">Refunds</th>
                <th className="px-4 py-3 text-right">Net Revenue</th>
                <th className="px-4 py-3 text-right">Avg Selling Price</th>
                <th className="px-4 py-3 text-right">Contribution</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#F5E7D4]">
              {loading ? (
                <tr>
                  <td colSpan={9} className="px-4 py-10 text-center text-[#603C2D]">
                    Calculating item-wise revenue...
                  </td>
                </tr>
              ) : displayRows.length === 0 ? (
                <tr>
                  <td colSpan={9} className="px-4 py-10 text-center text-[#603C2D]">
                    No products match this view.
                  </td>
                </tr>
              ) : (
                displayRows.map((item) => (
                  <tr
                    key={item.productId}
                    onClick={() => openDrilldown(item.productId)}
                    className="cursor-pointer transition hover:bg-[#FFF4E4]"
                  >
                    <td className="px-4 py-3">
                      <div className="font-bold text-[#8E1425] underline-offset-2 hover:underline">
                        {item.productName}
                      </div>
                      {item.variants?.length > 1 && (
                        <div className="mt-0.5 flex flex-wrap gap-1">
                          {item.variants.map((v: any) => (
                            <span
                              key={v.variantName}
                              className="rounded bg-[#F5E7D4] px-1.5 py-0.5 text-[10px] text-[#603C2D]"
                            >
                              {v.variantName}: {v.quantitySold} ({formatINR(v.netRevenue)})
                            </span>
                          ))}
                        </div>
                      )}
                    </td>
                    <td className="px-4 py-3 text-xs text-[#603C2D]">{item.categoryName}</td>
                    <td className="px-4 py-3 text-right font-bold tabular-nums">
                      {item.quantitySold}
                    </td>
                    <td className="px-4 py-3 text-right tabular-nums">
                      {formatINRExact(item.grossRevenue)}
                    </td>
                    <td className="px-4 py-3 text-right text-xs text-emerald-700 tabular-nums">
                      {formatINRExact(item.discounts)}
                    </td>
                    <td className="px-4 py-3 text-right text-xs text-red-700 tabular-nums">
                      {formatINRExact(item.refunds)}
                    </td>
                    <td className="px-4 py-3 text-right font-bold text-[#8E1425] tabular-nums">
                      {formatINRExact(item.netRevenue)}
                    </td>
                    <td className="px-4 py-3 text-right tabular-nums">
                      {formatINRExact(item.averageSellingPrice)}
                    </td>
                    <td className="px-4 py-3 text-right">
                      <Badge variant="beige">{item.revenueContribution}%</Badge>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </Card>

      {/* Product Detail Drilldown Modal */}
      <Dialog
        open={Boolean(drilldown) || loadingDrilldown}
        onOpenChange={(o) => !o && setDrilldown(null)}
      >
        <DialogContent className="max-w-3xl">
          <DialogHeader>
            <DialogTitle>
              <span className="flex items-center gap-2">
                <TrendingUp className="h-5 w-5" />
                {drilldown?.product?.name || 'Loading product analytics...'}
              </span>
            </DialogTitle>
            {drilldown && (
              <p className="text-xs text-[#603C2D]">
                {drilldown.product.categoryName} • {drilldown.range.label}
              </p>
            )}
          </DialogHeader>

          {loadingDrilldown || !drilldown ? (
            <div className="py-10 text-center text-sm text-[#603C2D]">Loading details...</div>
          ) : (
            <div className="space-y-4">
              <div className="grid grid-cols-3 gap-3">
                <Card className="p-3">
                  <p className="text-xs text-[#603C2D]">Total Units Sold</p>
                  <p className="font-display text-xl font-bold text-[#8E1425] tabular-nums">
                    {drilldown.totalUnitsSold}
                  </p>
                </Card>
                <Card className="p-3">
                  <p className="text-xs text-[#603C2D]">Total Revenue</p>
                  <p className="font-display text-xl font-bold text-[#8E1425] tabular-nums">
                    {formatINRExact(drilldown.totalRevenue)}
                  </p>
                </Card>
                <Card className="p-3">
                  <p className="text-xs text-[#603C2D]">Avg Daily Sales</p>
                  <p className="font-display text-xl font-bold text-[#603C2D] tabular-nums">
                    {drilldown.averageDailySales} / day
                  </p>
                </Card>
              </div>

              {drilldown.variantWiseSales?.length > 0 && (
                <Card className="p-4">
                  <h4 className="mb-2 text-xs font-bold uppercase text-[#8E1425]">
                    Variant-wise Breakdown
                  </h4>
                  <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                    {drilldown.variantWiseSales.map((v: any) => (
                      <div
                        key={v.variantName}
                        className="flex items-center justify-between rounded-xl bg-[#FFF4E4] px-3 py-2 text-sm"
                      >
                        <span className="font-semibold">{v.variantName}</span>
                        <span className="font-bold text-[#8E1425] tabular-nums">
                          {v.quantity} sold • {formatINRExact(v.revenue)}
                        </span>
                      </div>
                    ))}
                  </div>
                </Card>
              )}

              {drilldown.salesByDay?.length > 0 && (
                <Card>
                  <CardHeader>
                    <CardTitle className="flex items-center gap-2 text-sm">
                      <BarChart3 className="h-4 w-4" />
                      Daily Sales Trend
                    </CardTitle>
                  </CardHeader>
                  <CardContent className="h-52">
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart data={drilldown.salesByDay}>
                        <CartesianGrid strokeDasharray="3 3" stroke="#EAD7C3" />
                        <XAxis dataKey="date" tick={{ fontSize: 10 }} />
                        <YAxis tick={{ fontSize: 10 }} />
                        <Tooltip formatter={(v: any) => formatINRExact(v)} />
                        <Bar dataKey="revenue" name="Revenue" fill="#8E1425" radius={[6, 6, 0, 0]} />
                      </BarChart>
                    </ResponsiveContainer>
                  </CardContent>
                </Card>
              )}

              <Card className="p-4">
                <h4 className="mb-2 text-xs font-bold uppercase text-[#8E1425]">
                  Individual Order History
                </h4>
                {drilldown.orderHistory.length === 0 ? (
                  <p className="text-xs text-[#603C2D]">No orders for this product in range.</p>
                ) : (
                  <div className="max-h-48 overflow-y-auto">
                    <table className="w-full text-left text-xs">
                      <thead>
                        <tr className="border-b border-[#EAD7C3] text-[#603C2D]">
                          <th className="py-1.5">Order / Invoice</th>
                          <th className="py-1.5">Date</th>
                          <th className="py-1.5">Variant</th>
                          <th className="py-1.5 text-right">Qty</th>
                          <th className="py-1.5 text-right">Line Total</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#F5E7D4]">
                        {drilldown.orderHistory.map((h: any, idx: number) => (
                          <tr key={idx}>
                            <td className="py-1.5 font-semibold text-[#8E1425]">
                              {h.orderNumber}
                            </td>
                            <td className="py-1.5">{formatISTDateTime(h.createdAt)}</td>
                            <td className="py-1.5">{h.variantName || 'Standard'}</td>
                            <td className="py-1.5 text-right">{h.quantity}</td>
                            <td className="py-1.5 text-right font-bold tabular-nums">
                              {formatINRExact(h.lineTotal)}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </Card>
            </div>
          )}
        </DialogContent>
      </Dialog>
    </AppShell>
  );
}
