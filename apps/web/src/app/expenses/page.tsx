'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { AlertCircle, Download, Plus, Trash2 } from 'lucide-react';
import { toast } from 'sonner';
import { DatePresetBar, PresetValue } from '@/components/analytics/DatePresetBar';
import { AppShell } from '@/components/layout/AppShell';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Badge, Input, Label } from '@/components/ui/input';
import { apiDownload, apiFetch } from '@/lib/api';
import { formatINRExact, formatISTDate } from '@/lib/utils';

const EXPENSE_CATEGORIES = [
  'RAW_MATERIALS',
  'ELECTRICITY',
  'RENT',
  'STAFF_SALARIES',
  'PACKAGING',
  'MAINTENANCE',
  'MARKETING',
  'TRANSPORTATION',
  'MISCELLANEOUS',
] as const;

export default function ExpensesAndProfitPage() {
  const [preset, setPreset] = useState<PresetValue>('thisMonth');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [expensesData, setExpensesData] = useState<any>(null);
  const [profitData, setProfitData] = useState<any>(null);

  const [modalOpen, setModalOpen] = useState(false);
  const [category, setCategory] = useState<(typeof EXPENSE_CATEGORIES)[number]>('RAW_MATERIALS');
  const [title, setTitle] = useState('');
  const [amount, setAmount] = useState('');
  const [description, setDescription] = useState('');
  const [expenseDate, setExpenseDate] = useState(
    new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' }),
  );
  const [paymentMethod, setPaymentMethod] = useState<'CASH' | 'UPI' | 'CARD' | 'ONLINE'>('CASH');
  const [receiptUrl, setReceiptUrl] = useState('');

  const load = useCallback(async () => {
    if (preset === 'custom' && (!startDate || !endDate)) return;
    try {
      const qs = new URLSearchParams({ preset });
      if (preset === 'custom') {
        qs.set('startDate', startDate);
        qs.set('endDate', endDate);
      }
      const [expRes, profRes] = await Promise.all([
        apiFetch(`/expenses?${qs.toString()}`),
        apiFetch(`/expenses/profit-report?${qs.toString()}`),
      ]);
      setExpensesData(expRes);
      setProfitData(profRes);
    } catch (err: any) {
      toast.error(err.message);
    }
  }, [preset, startDate, endDate]);

  useEffect(() => {
    load();
  }, [load]);

  const handleSaveExpense = async () => {
    try {
      await apiFetch('/expenses', {
        method: 'POST',
        body: JSON.stringify({
          category,
          title,
          amount: Number(amount),
          description,
          expenseDate,
          paymentMethod,
          receiptUrl: receiptUrl || undefined,
        }),
      });
      toast.success('Expense recorded');
      setModalOpen(false);
      setTitle('');
      setAmount('');
      setDescription('');
      setReceiptUrl('');
      load();
    } catch (err: any) {
      toast.error(err.message);
    }
  };

  const pSum = profitData?.summary;

  return (
    <AppShell
      requiredPermission="expenses.manage"
      title="Expenses & Profit Reports"
      subtitle="Track operating expenses, COGS and estimated operating profit with strict reliability checks"
      headerActions={
        <div className="flex gap-2">
          <Button
            size="sm"
            variant="secondary"
            onClick={() =>
              apiDownload(
                `/exports?reportType=expenses&format=xlsx&preset=${preset}`,
                'LaVidaCasa-expenses.xlsx',
              )
            }
          >
            <Download className="h-3.5 w-3.5" />
            Export Expenses
          </Button>
          <Button size="sm" onClick={() => setModalOpen(true)}>
            <Plus className="h-3.5 w-3.5" />
            Add Expense
          </Button>
        </div>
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

      {pSum && (
        <div className="mb-6 space-y-4">
          {!pSum.profitReliable && (
            <div className="flex items-start gap-3 rounded-2xl border border-amber-300 bg-amber-50 p-4 text-xs text-amber-900">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
              <div>
                <p className="font-bold">Estimated Profit Guardrail Active</p>
                <p>{pSum.profitStatusNote} (Product/Recipe cost coverage: {pSum.cogsCoveragePercent}%)</p>
              </div>
            </div>
          )}
          <div className="grid grid-cols-2 gap-4 md:grid-cols-5">
            <Card className="p-4">
              <p className="text-xs text-[#603C2D]">Net Sales</p>
              <p className="mt-1 font-display text-xl font-bold text-[#8E1425] tabular-nums">
                {formatINRExact(pSum.netSales)}
              </p>
            </Card>
            <Card className="p-4">
              <p className="text-xs text-[#603C2D]">Cost of Goods Sold</p>
              <p className="mt-1 font-display text-xl font-bold text-[#603C2D] tabular-nums">
                {formatINRExact(pSum.cogs)}
              </p>
            </Card>
            <Card className="p-4">
              <p className="text-xs text-[#603C2D]">Est. Gross Profit</p>
              <p className="mt-1 font-display text-xl font-bold text-[#8E1425] tabular-nums">
                {pSum.costsConfigured ? formatINRExact(pSum.estimatedGrossProfit) : 'Pending Costs'}
              </p>
            </Card>
            <Card className="p-4">
              <p className="text-xs text-[#603C2D]">Operating Expenses</p>
              <p className="mt-1 font-display text-xl font-bold text-red-700 tabular-nums">
                {formatINRExact(pSum.totalExpenses)}
              </p>
            </Card>
            <Card className="bg-[#8E1425] p-4 text-white">
              <p className="text-xs text-[#E9A0A0]">Est. Operating Profit</p>
              <p className="mt-1 font-display text-xl font-bold tabular-nums">
                {pSum.costsConfigured ? formatINRExact(pSum.estimatedOperatingProfit) : 'Pending Costs'}
              </p>
            </Card>
          </div>
        </div>
      )}

      <Card className="overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-[#EAD7C3] bg-[#F5E7D4]/75 text-xs uppercase text-[#8E1425]">
              <tr>
                <th className="px-4 py-3">Date</th>
                <th className="px-4 py-3">Category</th>
                <th className="px-4 py-3">Title &amp; Notes</th>
                <th className="px-4 py-3">Payment</th>
                <th className="px-4 py-3 text-right">Amount</th>
                <th className="px-4 py-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#F5E7D4]">
              {(expensesData?.items || []).length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-4 py-10 text-center text-[#603C2D]">
                    No expenses recorded for this period.
                  </td>
                </tr>
              ) : (
                expensesData.items.map((exp: any) => (
                  <tr key={exp.id} className="hover:bg-[#FFF4E4]/50">
                    <td className="px-4 py-3 text-xs">{formatISTDate(exp.expenseDate)}</td>
                    <td className="px-4 py-3">
                      <Badge variant="beige">{exp.category.replace('_', ' ')}</Badge>
                    </td>
                    <td className="px-4 py-3">
                      <div className="font-semibold">{exp.title}</div>
                      {exp.description && (
                        <div className="text-xs text-[#603C2D]/75">{exp.description}</div>
                      )}
                    </td>
                    <td className="px-4 py-3 text-xs">{exp.paymentMethod}</td>
                    <td className="px-4 py-3 text-right font-bold text-[#8E1425] tabular-nums">
                      {formatINRExact(exp.amount)}
                    </td>
                    <td className="px-4 py-3 text-right">
                      <Button
                        size="sm"
                        variant="ghost"
                        onClick={async () => {
                          await apiFetch(`/expenses/${exp.id}`, { method: 'DELETE' });
                          toast.success('Expense deleted');
                          load();
                        }}
                      >
                        <Trash2 className="h-4 w-4 text-red-600" />
                      </Button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </Card>

      <Dialog open={modalOpen} onOpenChange={setModalOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Record Cafe Expense</DialogTitle>
          </DialogHeader>
          <div className="space-y-3">
            <div>
              <Label>Expense Category</Label>
              <select
                value={category}
                onChange={(e) => setCategory(e.target.value as any)}
                className="mt-1 h-10 w-full rounded-xl border border-[#DFC9B4] bg-white px-3 text-sm"
              >
                {EXPENSE_CATEGORIES.map((c) => (
                  <option key={c} value={c}>{c.replace('_', ' ')}</option>
                ))}
              </select>
            </div>
            <div>
              <Label>Title</Label>
              <Input value={title} onChange={(e) => setTitle(e.target.value)} className="mt-1" />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <Label>Amount (INR ₹)</Label>
                <Input type="number" value={amount} onChange={(e) => setAmount(e.target.value)} className="mt-1" />
              </div>
              <div>
                <Label>Date</Label>
                <Input type="date" value={expenseDate} onChange={(e) => setExpenseDate(e.target.value)} className="mt-1" />
              </div>
            </div>
            <div>
              <Label>Payment Method</Label>
              <select
                value={paymentMethod}
                onChange={(e) => setPaymentMethod(e.target.value as any)}
                className="mt-1 h-10 w-full rounded-xl border border-[#DFC9B4] bg-white px-3 text-sm"
              >
                <option value="CASH">Cash</option>
                <option value="UPI">UPI</option>
                <option value="CARD">Card</option>
                <option value="ONLINE">Online</option>
              </select>
            </div>
            <div>
              <Label>Description / Bill Reference</Label>
              <Input value={description} onChange={(e) => setDescription(e.target.value)} className="mt-1" />
            </div>
            <div>
              <Label>Bill Photo / Reference URL (Optional)</Label>
              <Input value={receiptUrl} onChange={(e) => setReceiptUrl(e.target.value)} className="mt-1" />
            </div>
            <Button className="w-full" onClick={handleSaveExpense}>Save Expense</Button>
          </div>
        </DialogContent>
      </Dialog>
    </AppShell>
  );
}
