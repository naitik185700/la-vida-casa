'use client';

import React, { useCallback, useEffect, useState } from 'react';
import {
  Ban,
  Eye,
  Printer,
  RefreshCw,
  RotateCcw,
  Search,
  Wallet,
} from 'lucide-react';
import { toast } from 'sonner';
import { AppShell } from '@/components/layout/AppShell';
import { ReceiptModal } from '@/components/receipt/ReceiptModal';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Badge, Input, Label } from '@/components/ui/input';
import { apiFetch } from '@/lib/api';
import { useAuth } from '@/lib/auth-context';
import { formatINRExact, formatISTDateTime } from '@/lib/utils';

const STATUS_VARIANT: Record<string, any> = {
  NEW: 'warning',
  CONFIRMED: 'pink',
  PREPARING: 'warning',
  READY: 'default',
  COMPLETED: 'success',
  CANCELLED: 'danger',
  REFUNDED: 'danger',
};

export default function OrdersPage() {
  const { hasPermission } = useAuth();
  const [orders, setOrders] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [methodFilter, setMethodFilter] = useState('');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');

  const [selectedOrder, setSelectedOrder] = useState<any>(null);
  const [receiptInvoiceId, setReceiptInvoiceId] = useState<string | null>(null);

  // Payment / Cancel / Refund dialogs
  const [payOrder, setPayOrder] = useState<any>(null);
  const [payMethod, setPayMethod] = useState<'CASH' | 'UPI' | 'CARD' | 'ONLINE'>('UPI');
  const [payAmount, setPayAmount] = useState('');
  const [cancelTarget, setCancelTarget] = useState<any>(null);
  const [cancelReason, setCancelReason] = useState('');
  const [refundTarget, setRefundTarget] = useState<any>(null);
  const [refundAmount, setRefundAmount] = useState('');
  const [refundMethod, setRefundMethod] = useState<'CASH' | 'UPI' | 'CARD' | 'ONLINE'>('UPI');
  const [refundReason, setRefundReason] = useState('');

  const loadOrders = useCallback(async () => {
    setLoading(true);
    try {
      const qs = new URLSearchParams();
      if (search.trim()) qs.set('search', search.trim());
      if (statusFilter) qs.set('status', statusFilter);
      if (methodFilter) qs.set('paymentMethod', methodFilter);
      if (startDate) qs.set('startDate', startDate);
      if (endDate) qs.set('endDate', endDate);
      qs.set('limit', '50');
      const res = await apiFetch(`/orders?${qs.toString()}`);
      setOrders(res.items || []);
    } catch (err: any) {
      toast.error(err.message || 'Failed to load orders');
    } finally {
      setLoading(false);
    }
  }, [search, statusFilter, methodFilter, startDate, endDate]);

  useEffect(() => {
    loadOrders();
  }, [loadOrders]);

  const handleStatusChange = async (orderId: string, status: string) => {
    try {
      await apiFetch(`/orders/${orderId}/status`, {
        method: 'PATCH',
        body: JSON.stringify({ status }),
      });
      toast.success(`Order updated to ${status}`);
      loadOrders();
      if (selectedOrder?.id === orderId) {
        const fresh = await apiFetch(`/orders/${orderId}`);
        setSelectedOrder(fresh);
      }
    } catch (err: any) {
      toast.error(err.message);
    }
  };

  const handleCollectPayment = async () => {
    if (!payOrder) return;
    try {
      const res = await apiFetch(`/orders/${payOrder.id}/payments`, {
        method: 'POST',
        body: JSON.stringify({
          payments: [
            {
              method: payMethod,
              amount: Number(payAmount),
              idempotencyKey: `ord-pay-${payOrder.id}-${Date.now()}`,
            },
          ],
          completeImmediately: true,
        }),
      });
      toast.success('Payment recorded and invoice generated');
      setPayOrder(null);
      loadOrders();
      if (res.invoice?.id) setReceiptInvoiceId(res.invoice.id);
    } catch (err: any) {
      toast.error(err.message);
    }
  };

  const handleCancelOrder = async () => {
    if (!cancelTarget) return;
    try {
      await apiFetch(`/orders/${cancelTarget.id}/cancel`, {
        method: 'POST',
        body: JSON.stringify({ reason: cancelReason }),
      });
      toast.success('Order cancelled cleanly');
      setCancelTarget(null);
      setCancelReason('');
      loadOrders();
    } catch (err: any) {
      toast.error(err.message);
    }
  };

  const handleRefundOrder = async () => {
    if (!refundTarget) return;
    try {
      const maxRemaining = Number(refundTarget.paidAmount) - Number(refundTarget.refundedAmount);
      const amt = Number(refundAmount);
      await apiFetch(`/orders/${refundTarget.id}/refund`, {
        method: 'POST',
        body: JSON.stringify({
          amount: amt,
          method: refundMethod,
          reason: refundReason,
          isFullRefund: amt >= maxRemaining,
        }),
      });
      toast.success('Refund recorded successfully');
      setRefundTarget(null);
      setRefundReason('');
      loadOrders();
    } catch (err: any) {
      toast.error(err.message);
    }
  };

  return (
    <AppShell
      requiredPermission="orders.view"
      title="Orders Management"
      subtitle="Search, inspect, print invoices, collect balances, cancel or refund transactions"
      headerActions={
        <Button size="sm" variant="outline" onClick={loadOrders}>
          <RefreshCw className="h-3.5 w-3.5" />
          Refresh
        </Button>
      }
    >
      {/* Filters */}
      <Card className="mb-5 p-4">
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-5">
          <div className="relative">
            <Search className="absolute left-3 top-3 h-4 w-4 text-[#603C2D]/60" />
            <Input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search order #, invoice #, item..."
              className="pl-9"
            />
          </div>
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="h-10 rounded-xl border border-[#DFC9B4] bg-white px-3 text-sm text-[#3E2419]"
          >
            <option value="">All Statuses</option>
            <option value="NEW">New</option>
            <option value="CONFIRMED">Confirmed</option>
            <option value="PREPARING">Preparing</option>
            <option value="READY">Ready</option>
            <option value="COMPLETED">Completed</option>
            <option value="CANCELLED">Cancelled</option>
            <option value="REFUNDED">Refunded</option>
          </select>
          <select
            value={methodFilter}
            onChange={(e) => setMethodFilter(e.target.value)}
            className="h-10 rounded-xl border border-[#DFC9B4] bg-white px-3 text-sm text-[#3E2419]"
          >
            <option value="">All Payment Methods</option>
            <option value="CASH">Cash</option>
            <option value="UPI">UPI</option>
            <option value="CARD">Card</option>
            <option value="ONLINE">Online</option>
          </select>
          <Input type="date" value={startDate} onChange={(e) => setStartDate(e.target.value)} />
          <Input type="date" value={endDate} onChange={(e) => setEndDate(e.target.value)} />
        </div>
      </Card>

      {/* Orders Table */}
      <Card className="overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-[#EAD7C3] bg-[#F5E7D4]/75 text-xs uppercase text-[#8E1425]">
              <tr>
                <th className="px-4 py-3">Order &amp; Invoice</th>
                <th className="px-4 py-3">Date &amp; Time</th>
                <th className="px-4 py-3">Items</th>
                <th className="px-4 py-3">Type</th>
                <th className="px-4 py-3 text-right">Total</th>
                <th className="px-4 py-3">Payment</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3">Cashier</th>
                <th className="px-4 py-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#F5E7D4]">
              {loading ? (
                <tr>
                  <td colSpan={9} className="px-4 py-10 text-center text-[#603C2D]">
                    Loading orders...
                  </td>
                </tr>
              ) : orders.length === 0 ? (
                <tr>
                  <td colSpan={9} className="px-4 py-10 text-center text-[#603C2D]">
                    No orders found for the current filters.
                  </td>
                </tr>
              ) : (
                orders.map((ord) => {
                  const qtySum = (ord.items || []).reduce((s: number, i: any) => s + i.quantity, 0);
                  const methods = (ord.payments || []).map((p: any) => p.method).join(' + ') || 'Unpaid';
                  return (
                    <tr key={ord.id} className="hover:bg-[#FFF4E4]/60">
                      <td className="px-4 py-3">
                        <div className="font-bold text-[#8E1425]">{ord.orderNumber}</div>
                        <div className="text-xs text-[#603C2D]/75">
                          {ord.invoice?.invoiceNumber || 'Pending Bill'}
                        </div>
                      </td>
                      <td className="px-4 py-3 text-xs text-[#603C2D]">
                        {formatISTDateTime(ord.createdAt)}
                      </td>
                      <td className="px-4 py-3 text-xs">
                        <div className="font-semibold">
                          {ord.items?.[0]?.productName}
                          {ord.items?.length > 1 ? ` +${ord.items.length - 1} more` : ''}
                        </div>
                        <div className="text-[#603C2D]/75">{qtySum} unit(s)</div>
                      </td>
                      <td className="px-4 py-3 text-xs font-medium">
                        {ord.orderType.replace('_', ' ')}
                      </td>
                      <td className="px-4 py-3 text-right font-bold text-[#8E1425] tabular-nums">
                        {formatINRExact(ord.totalAmount)}
                      </td>
                      <td className="px-4 py-3 text-xs">
                        <div className="font-semibold">{methods}</div>
                        <div className="text-[11px] text-[#603C2D]/75">{ord.paymentStatus}</div>
                      </td>
                      <td className="px-4 py-3">
                        <Badge variant={STATUS_VARIANT[ord.status] || 'default'}>
                          {ord.status}
                        </Badge>
                      </td>
                      <td className="px-4 py-3 text-xs text-[#603C2D]">{ord.cashier?.name}</td>
                      <td className="px-4 py-3">
                        <div className="flex justify-end gap-1.5">
                          <Button
                            size="sm"
                            variant="outline"
                            onClick={() => setSelectedOrder(ord)}
                            title="View Details"
                          >
                            <Eye className="h-3.5 w-3.5" />
                          </Button>
                          {ord.invoice?.id && (
                            <Button
                              size="sm"
                              variant="secondary"
                              onClick={() => setReceiptInvoiceId(ord.invoice.id)}
                              title="Receipt / Print"
                            >
                              <Printer className="h-3.5 w-3.5" />
                            </Button>
                          )}
                          {ord.paymentStatus !== 'PAID' &&
                            ord.status !== 'CANCELLED' &&
                            ord.status !== 'REFUNDED' && (
                              <Button
                                size="sm"
                                onClick={() => {
                                  setPayOrder(ord);
                                  setPayAmount(String(Number(ord.totalAmount) - Number(ord.paidAmount)));
                                }}
                                title="Collect Payment"
                              >
                                <Wallet className="h-3.5 w-3.5" />
                              </Button>
                            )}
                          {hasPermission('orders.cancel') &&
                            ord.paidAmount === 0 &&
                            ord.status !== 'CANCELLED' &&
                            ord.status !== 'REFUNDED' && (
                              <Button
                                size="sm"
                                variant="destructive"
                                onClick={() => setCancelTarget(ord)}
                                title="Cancel Order"
                              >
                                <Ban className="h-3.5 w-3.5" />
                              </Button>
                            )}
                          {hasPermission('orders.refund') &&
                            ord.paidAmount - ord.refundedAmount > 0 && (
                              <Button
                                size="sm"
                                variant="pink"
                                onClick={() => {
                                  setRefundTarget(ord);
                                  setRefundAmount(String(ord.paidAmount - ord.refundedAmount));
                                }}
                                title="Refund"
                              >
                                <RotateCcw className="h-3.5 w-3.5" />
                              </Button>
                            )}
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

      {/* Order Detail Modal */}
      <Dialog open={Boolean(selectedOrder)} onOpenChange={(o) => !o && setSelectedOrder(null)}>
        <DialogContent className="max-w-2xl">
          <DialogHeader>
            <DialogTitle>{selectedOrder?.orderNumber}</DialogTitle>
            <p className="text-xs text-[#603C2D]">
              Invoice: {selectedOrder?.invoice?.invoiceNumber || 'Not yet generated'} •{' '}
              {formatISTDateTime(selectedOrder?.createdAt)}
            </p>
          </DialogHeader>
          {selectedOrder && (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl bg-white p-3">
                <div className="flex items-center gap-2">
                  <Badge variant={STATUS_VARIANT[selectedOrder.status]}>
                    {selectedOrder.status}
                  </Badge>
                  <Badge variant="beige">{selectedOrder.paymentStatus}</Badge>
                </div>
                {selectedOrder.status !== 'COMPLETED' &&
                  selectedOrder.status !== 'CANCELLED' &&
                  selectedOrder.status !== 'REFUNDED' && (
                    <div className="flex flex-wrap gap-1.5">
                      {(['CONFIRMED', 'PREPARING', 'READY', 'COMPLETED'] as const).map((s) => (
                        <Button
                          key={s}
                          size="sm"
                          variant={selectedOrder.status === s ? 'default' : 'outline'}
                          onClick={() => handleStatusChange(selectedOrder.id, s)}
                        >
                          {s}
                        </Button>
                      ))}
                    </div>
                  )}
              </div>

              <div className="rounded-2xl border border-[#DFC9B4] bg-white p-4">
                <h4 className="mb-2 text-xs font-bold uppercase text-[#8E1425]">Order Items</h4>
                <div className="divide-y divide-[#F5E7D4] text-sm">
                  {selectedOrder.items.map((item: any) => (
                    <div key={item.id} className="flex justify-between py-2">
                      <div>
                        <p className="font-semibold">
                          {item.productName} {item.variantName ? `(${item.variantName})` : ''} ×{' '}
                          {item.quantity}
                        </p>
                        {item.instructions && (
                          <p className="text-xs text-[#603C2D]/75">Note: {item.instructions}</p>
                        )}
                      </div>
                      <p className="font-bold tabular-nums">{formatINRExact(item.lineTotal)}</p>
                    </div>
                  ))}
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3 rounded-2xl bg-white p-4 text-sm">
                <div>Subtotal: {formatINRExact(selectedOrder.subtotalAmount)}</div>
                <div>Discount: -{formatINRExact(selectedOrder.discountAmount)}</div>
                <div>GST ({selectedOrder.taxMode}): {formatINRExact(selectedOrder.taxAmount)}</div>
                <div className="font-bold text-[#8E1425]">
                  Total: {formatINRExact(selectedOrder.totalAmount)}
                </div>
              </div>
            </div>
          )}
        </DialogContent>
      </Dialog>

      {/* Collect Payment Dialog */}
      <Dialog open={Boolean(payOrder)} onOpenChange={(o) => !o && setPayOrder(null)}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Collect Payment — {payOrder?.orderNumber}</DialogTitle>
          </DialogHeader>
          <div className="space-y-3">
            <div>
              <Label>Method</Label>
              <select
                value={payMethod}
                onChange={(e) => setPayMethod(e.target.value as any)}
                className="mt-1 h-10 w-full rounded-xl border border-[#DFC9B4] bg-white px-3 text-sm"
              >
                <option value="UPI">UPI</option>
                <option value="CASH">Cash</option>
                <option value="CARD">Card</option>
                <option value="ONLINE">Online</option>
              </select>
            </div>
            <div>
              <Label>Amount (INR ₹)</Label>
              <Input
                type="number"
                value={payAmount}
                onChange={(e) => setPayAmount(e.target.value)}
                className="mt-1"
              />
            </div>
            <Button className="w-full" onClick={handleCollectPayment}>
              Confirm Payment &amp; Complete
            </Button>
          </div>
        </DialogContent>
      </Dialog>

      {/* Cancel Order Dialog */}
      <Dialog open={Boolean(cancelTarget)} onOpenChange={(o) => !o && setCancelTarget(null)}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Cancel Order {cancelTarget?.orderNumber}</DialogTitle>
          </DialogHeader>
          <div className="space-y-3">
            <Label>Cancellation Reason</Label>
            <Input
              value={cancelReason}
              onChange={(e) => setCancelReason(e.target.value)}
              placeholder="e.g., Customer walked out before preparation"
            />
            <Button variant="destructive" className="w-full" onClick={handleCancelOrder}>
              Confirm Cancellation
            </Button>
          </div>
        </DialogContent>
      </Dialog>

      {/* Refund Dialog */}
      <Dialog open={Boolean(refundTarget)} onOpenChange={(o) => !o && setRefundTarget(null)}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Process Refund — {refundTarget?.orderNumber}</DialogTitle>
          </DialogHeader>
          <div className="space-y-3">
            <div>
              <Label>Refund Amount (INR ₹)</Label>
              <Input
                type="number"
                value={refundAmount}
                onChange={(e) => setRefundAmount(e.target.value)}
                className="mt-1"
              />
            </div>
            <div>
              <Label>Refund Method</Label>
              <select
                value={refundMethod}
                onChange={(e) => setRefundMethod(e.target.value as any)}
                className="mt-1 h-10 w-full rounded-xl border border-[#DFC9B4] bg-white px-3 text-sm"
              >
                <option value="UPI">UPI</option>
                <option value="CASH">Cash</option>
                <option value="CARD">Card</option>
                <option value="ONLINE">Online</option>
              </select>
            </div>
            <div>
              <Label>Reason</Label>
              <Input
                value={refundReason}
                onChange={(e) => setRefundReason(e.target.value)}
                placeholder="Reason for refund"
                className="mt-1"
              />
            </div>
            <Button className="w-full" onClick={handleRefundOrder}>
              Confirm Refund
            </Button>
          </div>
        </DialogContent>
      </Dialog>

      <ReceiptModal
        invoiceId={receiptInvoiceId}
        open={Boolean(receiptInvoiceId)}
        onClose={() => setReceiptInvoiceId(null)}
      />
    </AppShell>
  );
}
