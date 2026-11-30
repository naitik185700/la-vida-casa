'use client';

import React, { useEffect, useState } from 'react';
import { Download, FileSpreadsheet, FileText } from 'lucide-react';
import { toast } from 'sonner';
import { DatePresetBar, PresetValue } from '@/components/analytics/DatePresetBar';
import { AppShell } from '@/components/layout/AppShell';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Label } from '@/components/ui/input';
import { apiDownload, apiFetch } from '@/lib/api';

const REPORT_TYPES = [
  { id: 'daily_sales', label: 'Daily Sales Report', desc: 'Daily item breakdown, sales totals & collections' },
  { id: 'weekly_sales', label: 'Weekly Sales Report', desc: '7-day sales & product performance rollup' },
  { id: 'monthly_sales', label: 'Monthly Sales Report', desc: 'Monthly item totals, discounts, refunds & net sales' },
  { id: 'item_sales', label: 'Item-wise Sales Report', desc: 'Every menu item quantity, gross/net revenue & share %' },
  { id: 'category_sales', label: 'Category-wise Sales Report', desc: 'Units and revenue across all 12 categories' },
  { id: 'orders', label: 'Complete Order History', desc: 'Full order ledger with invoice & payment details' },
  { id: 'payments', label: 'Payment Collection Report', desc: 'Transaction-level Cash, UPI, Card & Online breakdown' },
  { id: 'expenses', label: 'Expense Report', desc: 'Categorized operating expenses & totals' },
  { id: 'inventory', label: 'Inventory Report', desc: 'Current ingredient stock levels, values & low-stock flags' },
  { id: 'profit', label: 'Profit Report', desc: 'Net sales, COGS, operating expenses & estimated profit' },
] as const;

export default function ExportCentrePage() {
  const [preset, setPreset] = useState<PresetValue>('today');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [categoryId, setCategoryId] = useState('');
  const [productId, setProductId] = useState('');
  const [paymentMethod, setPaymentMethod] = useState('');
  const [categories, setCategories] = useState<any[]>([]);
  const [downloading, setDownloading] = useState<string | null>(null);

  useEffect(() => {
    apiFetch('/menu?includeUnavailable=true')
      .then((res) => setCategories(res || []))
      .catch(() => undefined);
  }, []);

  const products = categories.flatMap((c) =>
    !categoryId || c.id === categoryId ? c.products : [],
  );

  const handleExport = async (reportType: string, format: 'xlsx' | 'csv' | 'pdf') => {
    if (preset === 'custom' && (!startDate || !endDate)) {
      toast.error('Please select both start and end dates for custom range');
      return;
    }
    const key = `${reportType}-${format}`;
    setDownloading(key);
    try {
      const qs = new URLSearchParams({ reportType, format, preset });
      if (preset === 'custom') {
        qs.set('startDate', startDate);
        qs.set('endDate', endDate);
      }
      if (categoryId) qs.set('categoryId', categoryId);
      if (productId) qs.set('productId', productId);
      if (paymentMethod) qs.set('paymentMethod', paymentMethod);

      await apiDownload(`/exports?${qs.toString()}`, `LaVidaCasa-${reportType}.${format}`);
      toast.success(`Exported ${reportType.replace('_', ' ')} (${format.toUpperCase()})`);
    } catch (err: any) {
      toast.error(err.message || 'Export failed');
    } finally {
      setDownloading(null);
    }
  };

  return (
    <AppShell
      requiredPermission="exports.run"
      title="Export Centre"
      subtitle="Download branded Excel (.xlsx), CSV (.csv), and PDF (.pdf) business reports with exact totals"
    >
      <Card className="mb-6 space-y-4 p-5">
        <div>
          <Label className="mb-2 block">Date Window</Label>
          <DatePresetBar
            preset={preset}
            onPresetChange={setPreset}
            startDate={startDate}
            endDate={endDate}
            onStartDateChange={setStartDate}
            onEndDateChange={setEndDate}
          />
        </div>

        <div className="grid grid-cols-1 gap-3 border-t border-[#EAD7C3] pt-4 sm:grid-cols-3">
          <div>
            <Label>Filter by Category (Optional)</Label>
            <select
              value={categoryId}
              onChange={(e) => {
                setCategoryId(e.target.value);
                setProductId('');
              }}
              className="mt-1 h-10 w-full rounded-xl border border-[#DFC9B4] bg-white px-3 text-sm"
            >
              <option value="">All 12 Categories</option>
              {categories.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          </div>
          <div>
            <Label>Filter by Product (Optional)</Label>
            <select
              value={productId}
              onChange={(e) => setProductId(e.target.value)}
              className="mt-1 h-10 w-full rounded-xl border border-[#DFC9B4] bg-white px-3 text-sm"
            >
              <option value="">All Products</option>
              {products.map((p: any) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>
          </div>
          <div>
            <Label>Filter by Payment Method (Optional)</Label>
            <select
              value={paymentMethod}
              onChange={(e) => setPaymentMethod(e.target.value)}
              className="mt-1 h-10 w-full rounded-xl border border-[#DFC9B4] bg-white px-3 text-sm"
            >
              <option value="">All Payment Methods</option>
              <option value="CASH">Cash</option>
              <option value="UPI">UPI</option>
              <option value="CARD">Card</option>
              <option value="ONLINE">Online</option>
            </select>
          </div>
        </div>
      </Card>

      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
        {REPORT_TYPES.map((rep) => (
          <Card key={rep.id}>
            <CardHeader>
              <CardTitle className="text-base">{rep.label}</CardTitle>
              <CardDescription>{rep.desc}</CardDescription>
            </CardHeader>
            <CardContent className="flex flex-wrap gap-2">
              <Button
                size="sm"
                disabled={downloading === `${rep.id}-xlsx`}
                onClick={() => handleExport(rep.id, 'xlsx')}
              >
                <FileSpreadsheet className="h-3.5 w-3.5" />
                Excel (.xlsx)
              </Button>
              <Button
                size="sm"
                variant="secondary"
                disabled={downloading === `${rep.id}-csv`}
                onClick={() => handleExport(rep.id, 'csv')}
              >
                <Download className="h-3.5 w-3.5" />
                CSV (.csv)
              </Button>
              <Button
                size="sm"
                variant="outline"
                disabled={downloading === `${rep.id}-pdf`}
                onClick={() => handleExport(rep.id, 'pdf')}
              >
                <FileText className="h-3.5 w-3.5" />
                PDF (.pdf)
              </Button>
            </CardContent>
          </Card>
        ))}
      </div>
    </AppShell>
  );
}
