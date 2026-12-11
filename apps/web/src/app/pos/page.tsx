'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  CheckCircle2,
  CreditCard,
  FileEdit,
  FolderOpen,
  Minus,
  Plus,
  Receipt,
  RefreshCw,
  Save,
  Search,
  ShoppingCart,
  Smartphone,
  Split,
  Trash2,
  UserPlus,
  Wallet,
} from 'lucide-react';
import { toast } from 'sonner';
import { BrandLogo } from '@/components/brand/BrandLogo';
import { AppShell } from '@/components/layout/AppShell';
import { ReceiptModal } from '@/components/receipt/ReceiptModal';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Badge, Input, Label } from '@/components/ui/input';
import { apiFetch } from '@/lib/api';
import { cn, formatINR, formatINRExact } from '@/lib/utils';

interface Variant {
  id: string;
  name: string;
  price: number;
  isDefault: boolean;
  isAvailable: boolean;
}

interface Product {
  id: string;
  name: string;
  description: string | null;
  imageUrl: string | null;
  basePrice: number;
  hasVariants: boolean;
  isAvailable: boolean;
  variants: Variant[];
}

interface Category {
  id: string;
  name: string;
  description: string | null;
  products: Product[];
}

interface CartLine {
  key: string;
  productId: string;
  productName: string;
  variantId: string | null;
  variantName: string | null;
  unitPrice: number;
  quantity: number;
  instructions: string;
}

interface PaymentSplit {
  method: 'CASH' | 'UPI' | 'CARD' | 'ONLINE';
  amount: string;
  reference: string;
}

const OFFLINE_QUEUE_KEY = 'lvc_offline_orders_queue';

export default function PosPage() {
  const [categories, setCategories] = useState<Category[]>([]);
  const [settings, setSettings] = useState<any>(null);
  const [loadingMenu, setLoadingMenu] = useState(true);
  const [selectedCategoryId, setSelectedCategoryId] = useState<string>('ALL');
  const [search, setSearch] = useState('');

  // Order cart state
  const [cart, setCart] = useState<CartLine[]>([]);
  const [orderType, setOrderType] = useState<'DINE_IN' | 'TAKEAWAY' | 'DELIVERY'>('DINE_IN');
  const [tableNumber, setTableNumber] = useState('');
  const [customerName, setCustomerName] = useState('');
  const [customerPhone, setCustomerPhone] = useState('');
  const [orderNotes, setOrderNotes] = useState('');
  const [discountType, setDiscountType] = useState<'NONE' | 'FIXED' | 'PERCENTAGE'>('NONE');
  const [discountValue, setDiscountValue] = useState('');
  const [discountReason, setDiscountReason] = useState('');

  // Variant selection modal
  const [variantModalProduct, setVariantModalProduct] = useState<Product | null>(null);

  // Payment modal
  const [payModalOpen, setPayModalOpen] = useState(false);
  const [paymentMode, setPaymentMode] = useState<'SINGLE' | 'SPLIT'>('SINGLE');
  const [singleMethod, setSingleMethod] = useState<'CASH' | 'UPI' | 'CARD' | 'ONLINE'>('UPI');
  const [singleReference, setSingleReference] = useState('');
  const [splits, setSplits] = useState<PaymentSplit[]>([
    { method: 'CASH', amount: '', reference: '' },
    { method: 'UPI', amount: '', reference: '' },
  ]);
  const [completeImmediately, setCompleteImmediately] = useState(true);
  const [submittingOrder, setSubmittingOrder] = useState(false);
  const [checkoutKey, setCheckoutKey] = useState('');

  // Receipt display
  const [receiptInvoiceId, setReceiptInvoiceId] = useState<string | null>(null);
  const [receiptOpen, setReceiptOpen] = useState(false);

  // Offline queue count
  const [offlineCount, setOfflineCount] = useState(0);

  // Draft Orders state
  const [activeDraftId, setActiveDraftId] = useState<string | null>(null);
  const [activeDraftNumber, setActiveDraftNumber] = useState<string | null>(null);
  const [drafts, setDrafts] = useState<any[]>([]);
  const [draftsOpen, setDraftsOpen] = useState(false);
  const [loadingDrafts, setLoadingDrafts] = useState(false);
  const [draftSearch, setDraftSearch] = useState('');

  const loadData = useCallback(async () => {
    setLoadingMenu(true);
    try {
      const [menuRes, settingsRes] = await Promise.all([
        apiFetch<Category[]>('/menu?includeUnavailable=true'),
        apiFetch('/settings/public'),
      ]);
      setCategories(menuRes);
      setSettings(settingsRes);
    } catch (err: any) {
      toast.error(err.message || 'Unable to load menu');
    } finally {
      setLoadingMenu(false);
    }
  }, []);

  const loadDrafts = useCallback(async () => {
    setLoadingDrafts(true);
    try {
      const res = await apiFetch('/orders?status=DRAFT&limit=50');
      setDrafts(res.items || []);
    } catch {
      // ignore if offline
    } finally {
      setLoadingDrafts(false);
    }
  }, []);

  const populateCartFromDraft = useCallback((draft: any) => {
    setActiveDraftId(draft.id);
    setActiveDraftNumber(draft.orderNumber);
    setOrderType(draft.orderType || 'DINE_IN');
    setTableNumber(draft.tableNumber || '');
    setCustomerName(draft.customerName || draft.customer?.name || '');
    setCustomerPhone(draft.customerPhone || draft.customer?.phone || '');
    setOrderNotes(draft.notes || '');
    setDiscountType(draft.discountType || 'NONE');
    setDiscountValue(
      draft.discountValue !== null && draft.discountValue !== undefined
        ? String(draft.discountValue)
        : '',
    );
    setDiscountReason(draft.discountReason || '');
    setCart(
      (draft.items || []).map((item: any) => ({
        key: `${item.productId}__${item.variantId || 'BASE'}`,
        productId: item.productId,
        productName: item.productName,
        variantId: item.variantId || null,
        variantName: item.variantName || null,
        unitPrice: Number(item.unitPrice),
        quantity: item.quantity,
        instructions: item.instructions || '',
      })),
    );
    setDraftsOpen(false);
    toast.success(`Resumed draft ${draft.orderNumber}`);
  }, []);

  useEffect(() => {
    loadData();
    loadDrafts();
    if (typeof window !== 'undefined') {
      const q = JSON.parse(window.localStorage.getItem(OFFLINE_QUEUE_KEY) || '[]');
      setOfflineCount(q.length);

      const draftIdParam = new URLSearchParams(window.location.search).get('draftId');
      if (draftIdParam) {
        apiFetch(`/orders/${draftIdParam}`)
          .then((ord) => {
            if (ord && ord.status === 'DRAFT') {
              populateCartFromDraft(ord);
            } else if (ord) {
              toast.info(`Order ${ord.orderNumber} is already ${ord.status}`);
            }
          })
          .catch((err) => toast.error(err.message || 'Could not load draft'));
      }
    }
  }, [loadData, loadDrafts, populateCartFromDraft]);

  const syncOfflineOrders = useCallback(async () => {
    if (typeof window === 'undefined' || !navigator.onLine) return;
    const raw = window.localStorage.getItem(OFFLINE_QUEUE_KEY);
    if (!raw) return;
    const queue: any[] = JSON.parse(raw);
    if (queue.length === 0) return;

    const remaining: any[] = [];
    let synced = 0;
    for (const payload of queue) {
      try {
        await apiFetch('/orders', { method: 'POST', body: JSON.stringify(payload) });
        synced++;
      } catch {
        remaining.push(payload);
      }
    }
    window.localStorage.setItem(OFFLINE_QUEUE_KEY, JSON.stringify(remaining));
    setOfflineCount(remaining.length);
    if (synced > 0) {
      toast.success(`Synced ${synced} queued offline order(s) safely`);
    }
  }, []);

  useEffect(() => {
    const handler = () => syncOfflineOrders();
    window.addEventListener('online', handler);
    return () => window.removeEventListener('online', handler);
  }, [syncOfflineOrders]);

  const visibleCategories = useMemo(() => {
    const q = search.trim().toLowerCase();
    return categories
      .filter((c) => selectedCategoryId === 'ALL' || c.id === selectedCategoryId)
      .map((c) => ({
        ...c,
        products: c.products.filter((p) => !q || p.name.toLowerCase().includes(q)),
      }))
      .filter((c) => c.products.length > 0);
  }, [categories, selectedCategoryId, search]);

  const addToCart = (product: Product, variant: Variant | null = null) => {
    if (!product.isAvailable) {
      toast.error(`${product.name} is currently marked unavailable`);
      return;
    }
    if (product.hasVariants && !variant) {
      const activeVariants = product.variants.filter((v) => v.isAvailable);
      if (activeVariants.length === 0) {
        toast.error(`No variants available for ${product.name}`);
        return;
      }
      setVariantModalProduct(product);
      return;
    }

    const chosenPrice = variant ? variant.price : product.basePrice;
    const key = `${product.id}__${variant?.id || 'BASE'}`;
    setCart((prev) => {
      const existing = prev.find((l) => l.key === key);
      if (existing) {
        return prev.map((l) => (l.key === key ? { ...l, quantity: l.quantity + 1 } : l));
      }
      return [
        ...prev,
        {
          key,
          productId: product.id,
          productName: product.name,
          variantId: variant?.id || null,
          variantName: variant?.name || null,
          unitPrice: chosenPrice,
          quantity: 1,
          instructions: '',
        },
      ];
    });
  };

  const updateQty = (key: string, delta: number) => {
    setCart((prev) =>
      prev
        .map((l) => (l.key === key ? { ...l, quantity: l.quantity + delta } : l))
        .filter((l) => l.quantity > 0),
    );
  };

  const updateInstructions = (key: string, instructions: string) => {
    setCart((prev) => prev.map((l) => (l.key === key ? { ...l, instructions } : l)));
  };

  const resetCart = () => {
    setCart([]);
    setTableNumber('');
    setCustomerName('');
    setCustomerPhone('');
    setOrderNotes('');
    setDiscountType('NONE');
    setDiscountValue('');
    setDiscountReason('');
    setSingleReference('');
    setActiveDraftId(null);
    setActiveDraftNumber(null);
    if (typeof window !== 'undefined' && window.location.search.includes('draftId=')) {
      window.history.replaceState({}, '', '/pos');
    }
  };

  // Live financial preview (matches backend decimal.util exactly!)
  const totals = useMemo(() => {
    const subtotalPaise = cart.reduce(
      (sum, item) => sum + Math.round(item.unitPrice * 100) * item.quantity,
      0,
    );
    let discountPaise = 0;
    const dVal = Number(discountValue || 0);
    if (discountType === 'FIXED' && dVal > 0) {
      discountPaise = Math.min(subtotalPaise, Math.round(dVal * 100));
    } else if (discountType === 'PERCENTAGE' && dVal > 0) {
      const pct = Math.min(100, dVal);
      discountPaise = Math.min(subtotalPaise, Math.round((subtotalPaise * pct) / 100));
    }

    const netAfterDiscountPaise = subtotalPaise - discountPaise;
    const gstEnabled = Boolean(settings?.gstEnabled);
    const gstRate = gstEnabled ? Number(settings?.gstRate || 0) : 0;
    const taxMode = settings?.taxMode || 'INCLUSIVE';

    let taxPaise = 0;
    let totalPaise = netAfterDiscountPaise;

    if (gstRate > 0) {
      if (taxMode === 'INCLUSIVE') {
        const taxable = Math.round((netAfterDiscountPaise * 100) / (100 + gstRate));
        taxPaise = netAfterDiscountPaise - taxable;
        totalPaise = netAfterDiscountPaise;
      } else {
        taxPaise = Math.round((netAfterDiscountPaise * gstRate) / 100);
        totalPaise = netAfterDiscountPaise + taxPaise;
      }
    }

    return {
      subtotal: subtotalPaise / 100,
      discount: discountPaise / 100,
      tax: taxPaise / 100,
      gstRate,
      taxMode,
      total: totalPaise / 100,
    };
  }, [cart, discountType, discountValue, settings]);

  const openPaymentModal = () => {
    if (cart.length === 0) {
      toast.error('Add items to the cart before billing');
      return;
    }
    const idempKey = `lvc-pos-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
    setCheckoutKey(idempKey);
    setPaymentMode('SINGLE');
    setSplits([
      { method: 'CASH', amount: String(totals.total), reference: '' },
      { method: 'UPI', amount: '0', reference: '' },
    ]);
    setPayModalOpen(true);
  };

  const buildOrderPayload = (includePayment: boolean) => {
    const dVal = Number(discountValue || 0);
    const payments = !includePayment
      ? undefined
      : paymentMode === 'SINGLE'
        ? [
            {
              method: singleMethod,
              amount: totals.total,
              reference: singleReference || null,
              idempotencyKey: `${checkoutKey}-pay-0`,
            },
          ]
        : splits
            .filter((s) => Number(s.amount) > 0)
            .map((s, idx) => ({
              method: s.method,
              amount: Number(s.amount),
              reference: s.reference || null,
              idempotencyKey: `${checkoutKey}-split-${idx}`,
            }));

    return {
      orderType,
      tableNumber: tableNumber || null,
      customerName: customerName || null,
      customerPhone: customerPhone || null,
      notes: orderNotes || null,
      discountType: discountType === 'NONE' || dVal <= 0 ? null : discountType,
      discountValue: discountType === 'NONE' || dVal <= 0 ? null : dVal,
      discountReason: discountReason || null,
      idempotencyKey: checkoutKey || `lvc-pos-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
      completeImmediately: includePayment ? completeImmediately : false,
      items: cart.map((c) => ({
        productId: c.productId,
        variantId: c.variantId,
        quantity: c.quantity,
        instructions: c.instructions || null,
      })),
      ...(payments ? { payments } : {}),
    };
  };

  const canSaveDraft =
    cart.length > 0 ||
    Boolean(customerName.trim()) ||
    Boolean(customerPhone.trim()) ||
    Boolean(orderNotes.trim()) ||
    Boolean(tableNumber.trim());

  const handleSaveDraft = async () => {
    if (!canSaveDraft || submittingOrder) {
      toast.error('Add items, customer info, or notes before saving a draft');
      return;
    }
    setSubmittingOrder(true);
    try {
      const dVal = Number(discountValue || 0);
      const draftBody = {
        orderType,
        tableNumber: tableNumber || null,
        customerName: customerName || null,
        customerPhone: customerPhone || null,
        notes: orderNotes || null,
        discountType: discountType === 'NONE' || dVal <= 0 ? null : discountType,
        discountValue: discountType === 'NONE' || dVal <= 0 ? null : dVal,
        discountReason: discountReason || null,
        items: cart.map((c) => ({
          productId: c.productId,
          variantId: c.variantId,
          quantity: c.quantity,
          instructions: c.instructions || null,
        })),
      };

      const saved = activeDraftId
        ? await apiFetch(`/orders/${activeDraftId}/draft`, {
            method: 'PATCH',
            body: JSON.stringify(draftBody),
          })
        : await apiFetch('/orders', {
            method: 'POST',
            body: JSON.stringify({
              ...draftBody,
              isDraft: true,
              idempotencyKey: `lvc-draft-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
            }),
          });

      toast.success(
        activeDraftId
          ? `Draft ${saved.orderNumber} updated`
          : `Order saved as Draft (${saved.orderNumber})`,
      );
      resetCart();
      loadDrafts();
    } catch (err: any) {
      toast.error(err.message || 'Failed to save draft');
    } finally {
      setSubmittingOrder(false);
    }
  };

  const handleDiscardDraft = async (draftId: string, orderNumber?: string) => {
    try {
      await apiFetch(`/orders/${draftId}/draft`, { method: 'DELETE' });
      toast.success(`Discarded draft ${orderNumber || ''}`.trim());
      if (activeDraftId === draftId) {
        resetCart();
      }
      loadDrafts();
    } catch (err: any) {
      toast.error(err.message || 'Failed to discard draft');
    }
  };

  const handleCheckout = async (payNow: boolean) => {
    if (cart.length === 0 || submittingOrder) return;

    if (payNow && paymentMode === 'SPLIT') {
      const splitSumPaise = splits.reduce(
        (sum, s) => sum + Math.round((Number(s.amount) || 0) * 100),
        0,
      );
      const targetPaise = Math.round(totals.total * 100);
      if (splitSumPaise !== targetPaise) {
        toast.error(
          `Split payments (${formatINRExact(splitSumPaise / 100)}) must equal total (${formatINRExact(totals.total)})`,
        );
        return;
      }
    }

    const payload = buildOrderPayload(payNow);
    setSubmittingOrder(true);
    try {
      if (typeof navigator !== 'undefined' && !navigator.onLine && !activeDraftId) {
        const existing = JSON.parse(window.localStorage.getItem(OFFLINE_QUEUE_KEY) || '[]');
        existing.push(payload);
        window.localStorage.setItem(OFFLINE_QUEUE_KEY, JSON.stringify(existing));
        setOfflineCount(existing.length);
        toast.warning('Offline mode: order queued safely with duplicate protection');
        setPayModalOpen(false);
        resetCart();
        return;
      }

      const order = activeDraftId
        ? await apiFetch(`/orders/${activeDraftId}/finalize`, {
            method: 'POST',
            body: JSON.stringify({
              orderType: payload.orderType,
              tableNumber: payload.tableNumber,
              customerName: payload.customerName,
              customerPhone: payload.customerPhone,
              notes: payload.notes,
              discountType: payload.discountType,
              discountValue: payload.discountValue,
              discountReason: payload.discountReason,
              items: payload.items,
              payments: payload.payments,
              completeImmediately: payload.completeImmediately,
            }),
          })
        : await apiFetch('/orders', {
            method: 'POST',
            body: JSON.stringify(payload),
          });

      toast.success(
        payNow
          ? `Bill ${order.invoice?.invoiceNumber || order.orderNumber} saved (${formatINR(order.totalAmount)})`
          : `Order ${order.orderNumber} sent to kitchen`,
      );
      setPayModalOpen(false);
      resetCart();
      loadDrafts();
      if (order.invoice?.id) {
        setReceiptInvoiceId(order.invoice.id);
        setReceiptOpen(true);
      }
    } catch (err: any) {
      toast.error(err.message || 'Failed to submit order');
    } finally {
      setSubmittingOrder(false);
    }
  };

  return (
    <AppShell
      requiredPermission="pos.use"
      title="POS Billing Counter"
      subtitle="Fast touch-friendly ordering, billing, split payments & thermal receipts"
      headerActions={
        <div className="flex flex-wrap items-center gap-2">
          {offlineCount > 0 && (
            <Button size="sm" variant="pink" onClick={syncOfflineOrders}>
              <RefreshCw className="h-3.5 w-3.5" />
              Sync {offlineCount} Queued
            </Button>
          )}
          <Button
            size="sm"
            variant="pink"
            onClick={() => {
              loadDrafts();
              setDraftsOpen(true);
            }}
          >
            <FolderOpen className="h-3.5 w-3.5" />
            Saved Drafts ({drafts.length})
          </Button>
          <Button size="sm" variant="outline" onClick={resetCart}>
            New Order
          </Button>
        </div>
      }
    >
      <div className="grid grid-cols-1 gap-5 xl:grid-cols-12">
        {/* LEFT SIDE: Menu Search, Categories & Product Cards */}
        <div className="space-y-4 xl:col-span-7 2xl:col-span-8">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
            <div className="relative flex-1">
              <Search className="absolute left-3.5 top-3 h-4 w-4 text-[#603C2D]/60" />
              <Input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search Cappuccino, Matcha, Classic Aloo, Fries, Cold Brew..."
                className="h-11 rounded-2xl bg-white pl-10 shadow-sm"
              />
            </div>
            <div className="flex items-center gap-2 rounded-2xl border border-[#EAD7C3] bg-white px-3 py-2 text-xs font-semibold text-[#603C2D]">
              <BrandLogo size={26} />
              <span>12 Categories • 59 Items</span>
            </div>
          </div>

          {/* Category Pills */}
          <div className="flex gap-2 overflow-x-auto pb-1">
            <button
              type="button"
              onClick={() => setSelectedCategoryId('ALL')}
              className={cn(
                'shrink-0 rounded-full border px-4 py-2 text-xs font-bold transition',
                selectedCategoryId === 'ALL'
                  ? 'border-[#8E1425] bg-[#8E1425] text-white shadow-card'
                  : 'border-[#DFC9B4] bg-white text-[#603C2D] hover:bg-[#F5E7D4]',
              )}
            >
              All Menu
            </button>
            {categories.map((cat) => (
              <button
                key={cat.id}
                type="button"
                onClick={() => setSelectedCategoryId(cat.id)}
                className={cn(
                  'shrink-0 rounded-full border px-4 py-2 text-xs font-bold transition',
                  selectedCategoryId === cat.id
                    ? 'border-[#8E1425] bg-[#8E1425] text-white shadow-card'
                    : 'border-[#DFC9B4] bg-white text-[#603C2D] hover:bg-[#F5E7D4]',
                )}
              >
                {cat.name}
              </button>
            ))}
          </div>

          {/* Menu Grid */}
          {loadingMenu ? (
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
              {Array.from({ length: 6 }).map((_, i) => (
                <div key={i} className="h-28 animate-pulse rounded-2xl bg-[#F5E7D4]" />
              ))}
            </div>
          ) : visibleCategories.length === 0 ? (
            <Card className="p-10 text-center text-sm text-[#603C2D]">
              No menu items match &ldquo;{search}&rdquo;.
            </Card>
          ) : (
            <div className="space-y-6">
              {visibleCategories.map((cat) => (
                <div key={cat.id} className="space-y-2.5">
                  <div className="flex flex-wrap items-baseline justify-between gap-2 border-b border-[#EAD7C3] pb-1.5">
                    <h3 className="font-display text-lg font-bold text-[#8E1425]">
                      {cat.name}
                    </h3>
                    {cat.description && (
                      <span className="rounded-full bg-[#E9A0A0]/30 px-3 py-0.5 text-xs font-medium text-[#68101D]">
                        {cat.description}
                      </span>
                    )}
                  </div>

                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 md:grid-cols-3">
                    {cat.products.map((prod) => (
                      <div
                        key={prod.id}
                        className={cn(
                          'group relative flex flex-col justify-between rounded-2xl border p-3.5 transition-all',
                          prod.isAvailable
                            ? 'border-[#EAD7C3] bg-white shadow-sm hover:-translate-y-0.5 hover:border-[#8E1425]/50 hover:shadow-cozy'
                            : 'border-[#EAD7C3]/70 bg-[#F5E7D4]/50 opacity-65',
                        )}
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <p className="font-semibold text-[#3E2419] leading-snug">
                              {prod.name}
                            </p>
                            {!prod.isAvailable && (
                              <Badge variant="danger" className="mt-1 text-[10px]">
                                Out of stock
                              </Badge>
                            )}
                          </div>
                          {!prod.hasVariants && (
                            <span className="shrink-0 rounded-xl bg-[#FFF4E4] px-2.5 py-1 text-sm font-bold text-[#8E1425] tabular-nums">
                              {formatINR(prod.basePrice)}
                            </span>
                          )}
                        </div>

                        {prod.hasVariants ? (
                          <div className="mt-3 grid grid-cols-2 gap-1.5">
                            {prod.variants.map((v) => (
                              <button
                                key={v.id}
                                type="button"
                                disabled={!prod.isAvailable || !v.isAvailable}
                                onClick={() => addToCart(prod, v)}
                                className="rounded-xl border border-[#DFC9B4] bg-[#FFF4E4] px-2 py-2 text-left text-xs transition hover:border-[#8E1425] hover:bg-[#8E1425] hover:text-white disabled:cursor-not-allowed disabled:opacity-50"
                              >
                                <span className="block truncate font-semibold">{v.name}</span>
                                <span className="font-bold tabular-nums">{formatINR(v.price)}</span>
                              </button>
                            ))}
                          </div>
                        ) : (
                          <button
                            type="button"
                            disabled={!prod.isAvailable}
                            onClick={() => addToCart(prod, null)}
                            className="mt-3 flex w-full items-center justify-center gap-1.5 rounded-xl bg-[#F5E7D4] py-2 text-xs font-bold text-[#8E1425] transition hover:bg-[#8E1425] hover:text-white disabled:cursor-not-allowed"
                          >
                            <Plus className="h-3.5 w-3.5" />
                            Add to Order
                          </button>
                        )}
                      </div>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* RIGHT SIDE: Current Order Cart & Billing */}
        <div className="xl:col-span-5 2xl:col-span-4">
          <Card className="sticky top-20 flex flex-col overflow-hidden border-[#DFC9B4] bg-white">
            <div className="flex items-center justify-between border-b border-[#EAD7C3] bg-gradient-to-r from-[#8E1425] to-[#68101D] px-5 py-3.5 text-white">
              <div className="flex items-center gap-2.5">
                <ShoppingCart className="h-5 w-5 text-[#E9A0A0]" />
                <div>
                  <h3 className="font-display text-base font-bold">Current Order Cart</h3>
                  <p className="text-[11px] text-[#FFF4E4]/80">
                    {cart.reduce((s, c) => s + c.quantity, 0)} item(s)
                  </p>
                </div>
              </div>
              {cart.length > 0 && (
                <button
                  type="button"
                  onClick={resetCart}
                  className="rounded-lg bg-white/15 px-2.5 py-1 text-xs font-semibold text-white hover:bg-white/25"
                >
                  Clear
                </button>
              )}
            </div>

            <div className="space-y-4 p-4">
              {activeDraftId && (
                <div className="flex items-center justify-between gap-2 rounded-2xl border border-[#E9A0A0] bg-[#E9A0A0]/20 px-3 py-2 text-xs">
                  <div className="flex items-center gap-2">
                    <Badge variant="pink">Draft</Badge>
                    <span className="font-bold text-[#68101D]">
                      Editing {activeDraftNumber}
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={resetCart}
                    className="font-semibold text-[#8E1425] underline"
                  >
                    Exit Draft
                  </button>
                </div>
              )}

              {/* Order Type & Table */}
              <div className="grid grid-cols-3 gap-2">
                {(
                  [
                    { id: 'DINE_IN', label: 'Dine-in' },
                    { id: 'TAKEAWAY', label: 'Takeaway' },
                    { id: 'DELIVERY', label: 'Delivery' },
                  ] as const
                ).map((t) => (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => setOrderType(t.id)}
                    className={cn(
                      'rounded-xl border py-2 text-xs font-bold transition',
                      orderType === t.id
                        ? 'border-[#8E1425] bg-[#8E1425] text-white'
                        : 'border-[#DFC9B4] bg-[#FFF4E4] text-[#603C2D]',
                    )}
                  >
                    {t.label}
                  </button>
                ))}
              </div>

              <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                {orderType === 'DINE_IN' && (
                  <div>
                    <Label className="text-[10px]">Table #</Label>
                    <Input
                      value={tableNumber}
                      onChange={(e) => setTableNumber(e.target.value)}
                      placeholder="Table #"
                      className="mt-0.5 h-9 text-xs"
                    />
                  </div>
                )}
                <div className={orderType !== 'DINE_IN' ? 'sm:col-span-2' : ''}>
                  <Label className="text-[10px]">Customer Name</Label>
                  <Input
                    value={customerName}
                    onChange={(e) => setCustomerName(e.target.value)}
                    placeholder="Customer name"
                    className="mt-0.5 h-9 text-xs"
                  />
                </div>
                <div>
                  <Label className="text-[10px]">Mobile No</Label>
                  <Input
                    type="tel"
                    inputMode="tel"
                    value={customerPhone}
                    onChange={(e) => setCustomerPhone(e.target.value)}
                    placeholder="Mobile number"
                    className="mt-0.5 h-9 text-xs"
                  />
                </div>
              </div>

              <Input
                value={orderNotes}
                onChange={(e) => setOrderNotes(e.target.value)}
                placeholder="Order notes (e.g., packing request, allergy, table instruction)"
                className="h-9 text-xs"
              />

              {/* Cart Items */}
              <div className="max-h-[300px] space-y-2.5 overflow-y-auto pr-1">
                {cart.length === 0 ? (
                  <div className="rounded-2xl border border-dashed border-[#DFC9B4] bg-[#FFF4E4]/60 py-10 text-center">
                    <UserPlus className="mx-auto mb-2 h-6 w-6 text-[#603C2D]/40" />
                    <p className="text-sm font-semibold text-[#603C2D]">Cart is empty</p>
                    <p className="text-xs text-[#603C2D]/70">
                      Tap menu items on the left to start billing
                    </p>
                  </div>
                ) : (
                  cart.map((line) => (
                    <div
                      key={line.key}
                      className="rounded-2xl border border-[#EAD7C3] bg-[#FFF4E4]/55 p-3"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <p className="text-sm font-bold text-[#3E2419]">{line.productName}</p>
                          <p className="text-xs text-[#603C2D]">
                            {line.variantName ? `${line.variantName} • ` : ''}
                            {formatINR(line.unitPrice)} each
                          </p>
                        </div>
                        <p className="text-sm font-bold text-[#8E1425] tabular-nums">
                          {formatINR(line.unitPrice * line.quantity)}
                        </p>
                      </div>

                      <div className="mt-2 flex items-center justify-between gap-2">
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => updateQty(line.key, -1)}
                            className="flex h-7 w-7 items-center justify-center rounded-lg border border-[#DFC9B4] bg-white text-[#8E1425] hover:bg-[#8E1425] hover:text-white"
                            aria-label="Decrease quantity"
                          >
                            {line.quantity === 1 ? (
                              <Trash2 className="h-3.5 w-3.5" />
                            ) : (
                              <Minus className="h-3.5 w-3.5" />
                            )}
                          </button>
                          <span className="w-7 text-center text-sm font-bold tabular-nums">
                            {line.quantity}
                          </span>
                          <button
                            type="button"
                            onClick={() => updateQty(line.key, 1)}
                            className="flex h-7 w-7 items-center justify-center rounded-lg border border-[#DFC9B4] bg-white text-[#8E1425] hover:bg-[#8E1425] hover:text-white"
                            aria-label="Increase quantity"
                          >
                            <Plus className="h-3.5 w-3.5" />
                          </button>
                        </div>
                        <Input
                          value={line.instructions}
                          onChange={(e) => updateInstructions(line.key, e.target.value)}
                          placeholder="Notes (less sugar, extra hot...)"
                          className="h-7 flex-1 bg-white text-[11px]"
                        />
                      </div>
                    </div>
                  ))
                )}
              </div>

              {/* Discount Controls */}
              {cart.length > 0 && (
                <div className="rounded-2xl border border-[#EAD7C3] bg-[#F5E7D4]/55 p-3 space-y-2">
                  <div className="flex items-center justify-between">
                    <Label className="text-[11px]">Discount</Label>
                    <div className="flex gap-1">
                      {(['NONE', 'FIXED', 'PERCENTAGE'] as const).map((dt) => (
                        <button
                          key={dt}
                          type="button"
                          onClick={() => {
                            setDiscountType(dt);
                            if (dt === 'NONE') setDiscountValue('');
                          }}
                          className={cn(
                            'rounded-lg px-2 py-0.5 text-[11px] font-semibold',
                            discountType === dt
                              ? 'bg-[#8E1425] text-white'
                              : 'bg-white text-[#603C2D]',
                          )}
                        >
                          {dt === 'NONE' ? 'None' : dt === 'FIXED' ? '₹ Flat' : '% Off'}
                        </button>
                      ))}
                    </div>
                  </div>
                  {discountType !== 'NONE' && (
                    <div className="grid grid-cols-2 gap-2">
                      <Input
                        type="number"
                        min="0"
                        value={discountValue}
                        onChange={(e) => setDiscountValue(e.target.value)}
                        placeholder={discountType === 'FIXED' ? 'Amount ₹' : 'Percent %'}
                        className="h-8 bg-white text-xs"
                      />
                      <Input
                        value={discountReason}
                        onChange={(e) => setDiscountReason(e.target.value)}
                        placeholder="Reason (staff/promo)"
                        className="h-8 bg-white text-xs"
                      />
                    </div>
                  )}
                </div>
              )}

              {/* Totals Summary */}
              <div className="space-y-1.5 rounded-2xl bg-[#FFF4E4] p-4 text-sm">
                <div className="flex justify-between text-[#603C2D]">
                  <span>Subtotal</span>
                  <span className="font-semibold tabular-nums">{formatINRExact(totals.subtotal)}</span>
                </div>
                {totals.discount > 0 && (
                  <div className="flex justify-between text-emerald-700">
                    <span>Discount</span>
                    <span className="font-semibold tabular-nums">
                      -{formatINRExact(totals.discount)}
                    </span>
                  </div>
                )}
                {totals.gstRate > 0 && (
                  <div className="flex justify-between text-xs text-[#603C2D]/85">
                    <span>
                      {totals.taxMode === 'INCLUSIVE'
                        ? `Included GST (${totals.gstRate}%)`
                        : `GST (${totals.gstRate}%)`}
                    </span>
                    <span className="tabular-nums">{formatINRExact(totals.tax)}</span>
                  </div>
                )}
                <div className="flex justify-between border-t border-[#DFC9B4] pt-2 text-lg font-extrabold text-[#8E1425]">
                  <span>Payable Total</span>
                  <span className="tabular-nums">{formatINRExact(totals.total)}</span>
                </div>
              </div>

              {/* Action Buttons */}
              <div className="space-y-2">
                <div className="grid grid-cols-2 gap-2">
                  <Button
                    variant="pink"
                    disabled={!canSaveDraft || submittingOrder}
                    onClick={handleSaveDraft}
                  >
                    <Save className="h-4 w-4" />
                    {activeDraftId ? 'Update Draft' : 'Save as Draft'}
                  </Button>
                  <Button
                    variant="outline"
                    disabled={cart.length === 0 || submittingOrder}
                    onClick={() => {
                      setCheckoutKey(`lvc-kot-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`);
                      handleCheckout(false);
                    }}
                  >
                    Save to Kitchen
                  </Button>
                </div>
                <Button
                  size="lg"
                  disabled={cart.length === 0 || submittingOrder}
                  onClick={openPaymentModal}
                  className="w-full"
                >
                  <Receipt className="h-4 w-4" />
                  Bill &amp; Complete Order {cart.length > 0 ? formatINR(totals.total) : ''}
                </Button>
              </div>
            </div>
          </Card>
        </div>
      </div>

      {/* Variant Selector Dialog */}
      <Dialog
        open={Boolean(variantModalProduct)}
        onOpenChange={(o) => !o && setVariantModalProduct(null)}
      >
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>{variantModalProduct?.name}</DialogTitle>
            <p className="text-xs text-[#603C2D]">Select serving option</p>
          </DialogHeader>
          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
            {variantModalProduct?.variants.map((v) => (
              <button
                key={v.id}
                type="button"
                disabled={!v.isAvailable}
                onClick={() => {
                  addToCart(variantModalProduct, v);
                  setVariantModalProduct(null);
                }}
                className="flex flex-col items-start rounded-2xl border border-[#DFC9B4] bg-white p-4 text-left transition hover:border-[#8E1425] hover:shadow-card"
              >
                <span className="text-sm font-bold text-[#603C2D]">{v.name}</span>
                <span className="mt-1 text-lg font-extrabold text-[#8E1425] tabular-nums">
                  {formatINR(v.price)}
                </span>
              </button>
            ))}
          </div>
        </DialogContent>
      </Dialog>

      {/* Payment & Split Payment Dialog */}
      <Dialog open={payModalOpen} onOpenChange={setPayModalOpen}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle>Record Payment &amp; Generate Bill</DialogTitle>
            <p className="text-xs text-[#603C2D]">
              Payable Amount:{' '}
              <span className="font-bold text-[#8E1425]">{formatINRExact(totals.total)}</span>
            </p>
          </DialogHeader>

          <div className="space-y-4">
            <div className="rounded-2xl border border-[#EAD7C3] bg-white p-3 space-y-2">
              <p className="text-[11px] font-bold uppercase tracking-wider text-[#8E1425]">
                Customer Details on Bill (Optional)
              </p>
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                <div>
                  <Label className="text-[11px]">Customer Name</Label>
                  <Input
                    value={customerName}
                    onChange={(e) => setCustomerName(e.target.value)}
                    placeholder="Customer name"
                    className="mt-1 h-9 text-xs"
                  />
                </div>
                <div>
                  <Label className="text-[11px]">Mobile Number</Label>
                  <Input
                    type="tel"
                    inputMode="tel"
                    value={customerPhone}
                    onChange={(e) => setCustomerPhone(e.target.value)}
                    placeholder="Mobile number"
                    className="mt-1 h-9 text-xs"
                  />
                </div>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => setPaymentMode('SINGLE')}
                className={cn(
                  'rounded-xl border py-2.5 text-xs font-bold transition',
                  paymentMode === 'SINGLE'
                    ? 'border-[#8E1425] bg-[#8E1425] text-white'
                    : 'border-[#DFC9B4] bg-white text-[#603C2D]',
                )}
              >
                Single Payment
              </button>
              <button
                type="button"
                onClick={() => setPaymentMode('SPLIT')}
                className={cn(
                  'flex items-center justify-center gap-1.5 rounded-xl border py-2.5 text-xs font-bold transition',
                  paymentMode === 'SPLIT'
                    ? 'border-[#8E1425] bg-[#8E1425] text-white'
                    : 'border-[#DFC9B4] bg-white text-[#603C2D]',
                )}
              >
                <Split className="h-3.5 w-3.5" />
                Split Payment
              </button>
            </div>

            {paymentMode === 'SINGLE' ? (
              <div className="space-y-3">
                <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                  {(
                    [
                      { id: 'UPI', label: 'UPI', icon: Smartphone },
                      { id: 'CASH', label: 'Cash', icon: Wallet },
                      { id: 'CARD', label: 'Card', icon: CreditCard },
                      { id: 'ONLINE', label: 'Online', icon: CheckCircle2 },
                    ] as const
                  ).map((m) => {
                    const Icon = m.icon;
                    return (
                      <button
                        key={m.id}
                        type="button"
                        onClick={() => setSingleMethod(m.id)}
                        className={cn(
                          'flex flex-col items-center gap-1 rounded-2xl border p-3 text-xs font-bold transition',
                          singleMethod === m.id
                            ? 'border-[#8E1425] bg-[#8E1425] text-white shadow-card'
                            : 'border-[#DFC9B4] bg-white text-[#603C2D]',
                        )}
                      >
                        <Icon className="h-4 w-4" />
                        {m.label}
                      </button>
                    );
                  })}
                </div>
                <Input
                  value={singleReference}
                  onChange={(e) => setSingleReference(e.target.value)}
                  placeholder="Optional UTR / Card / Ref ID"
                />
              </div>
            ) : (
              <div className="space-y-2.5">
                {splits.map((split, idx) => (
                  <div
                    key={idx}
                    className="grid grid-cols-12 items-center gap-2 rounded-2xl border border-[#DFC9B4] bg-white p-2.5"
                  >
                    <select
                      value={split.method}
                      onChange={(e) =>
                        setSplits((prev) =>
                          prev.map((s, i) =>
                            i === idx ? { ...s, method: e.target.value as any } : s,
                          ),
                        )
                      }
                      className="col-span-4 h-9 rounded-xl border border-[#DFC9B4] bg-[#FFF4E4] px-2 text-xs font-bold text-[#603C2D]"
                    >
                      <option value="CASH">Cash</option>
                      <option value="UPI">UPI</option>
                      <option value="CARD">Card</option>
                      <option value="ONLINE">Online</option>
                    </select>
                    <Input
                      type="number"
                      min="0"
                      step="0.01"
                      value={split.amount}
                      onChange={(e) =>
                        setSplits((prev) =>
                          prev.map((s, i) => (i === idx ? { ...s, amount: e.target.value } : s)),
                        )
                      }
                      placeholder="Amount ₹"
                      className="col-span-4 h-9 text-xs"
                    />
                    <Input
                      value={split.reference}
                      onChange={(e) =>
                        setSplits((prev) =>
                          prev.map((s, i) => (i === idx ? { ...s, reference: e.target.value } : s)),
                        )
                      }
                      placeholder="Ref #"
                      className="col-span-4 h-9 text-xs"
                    />
                  </div>
                ))}
                <div className="flex items-center justify-between text-xs">
                  <button
                    type="button"
                    onClick={() =>
                      setSplits((prev) => [...prev, { method: 'CARD', amount: '0', reference: '' }])
                    }
                    className="font-semibold text-[#8E1425] underline"
                  >
                    + Add another split line
                  </button>
                  <span className="font-semibold text-[#603C2D] tabular-nums">
                    Entered:{' '}
                    {formatINRExact(
                      splits.reduce((sum, s) => sum + (Number(s.amount) || 0), 0),
                    )}
                  </span>
                </div>
              </div>
            )}

            <label className="flex items-center gap-2 rounded-xl border border-[#DFC9B4] bg-white p-3 text-xs font-medium text-[#603C2D]">
              <input
                type="checkbox"
                checked={completeImmediately}
                onChange={(e) => setCompleteImmediately(e.target.checked)}
                className="h-4 w-4 accent-[#8E1425]"
              />
              Mark order as Completed immediately (uncheck to leave in Kitchen queue)
            </label>

            <Button
              size="lg"
              className="w-full"
              disabled={submittingOrder}
              onClick={() => handleCheckout(true)}
            >
              <CheckCircle2 className="h-4 w-4" />
              {submittingOrder
                ? 'Processing & Generating Invoice...'
                : `Confirm Payment (${formatINRExact(totals.total)})`}
            </Button>
          </div>
        </DialogContent>
      </Dialog>

      {/* Saved Drafts Dialog */}
      <Dialog open={draftsOpen} onOpenChange={setDraftsOpen}>
        <DialogContent className="max-w-2xl">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <FileEdit className="h-5 w-5" />
              Saved Draft Orders ({drafts.length})
            </DialogTitle>
            <p className="text-xs text-[#603C2D]">
              Resume a draft to edit items, update notes, or complete billing. Drafts do not affect sales reports or kitchen tickets.
            </p>
          </DialogHeader>

          <div className="space-y-3">
            <div className="relative">
              <Search className="absolute left-3 top-2.5 h-4 w-4 text-[#603C2D]/60" />
              <Input
                value={draftSearch}
                onChange={(e) => setDraftSearch(e.target.value)}
                placeholder="Search draft by order #, customer name, phone, table, or item..."
                className="bg-white pl-9 text-xs"
              />
            </div>

            {loadingDrafts ? (
              <p className="py-8 text-center text-sm text-[#603C2D]">Loading drafts...</p>
            ) : drafts.length === 0 ? (
              <div className="rounded-2xl border border-dashed border-[#DFC9B4] bg-white py-10 text-center">
                <p className="text-sm font-semibold text-[#603C2D]">No saved drafts</p>
                <p className="mt-1 text-xs text-[#603C2D]/70">
                  Use &ldquo;Save as Draft&rdquo; in the POS cart whenever an order is not yet ready to complete.
                </p>
              </div>
            ) : (
              <div className="max-h-[55vh] space-y-2.5 overflow-y-auto pr-1">
                {drafts
                  .filter((d) => {
                    const q = draftSearch.trim().toLowerCase();
                    if (!q) return true;
                    const guest = `${d.customerName || ''} ${d.customerPhone || ''} ${d.customer?.name || ''} ${d.tableNumber || ''} ${d.notes || ''}`.toLowerCase();
                    const itemsStr = (d.items || []).map((i: any) => i.productName).join(' ').toLowerCase();
                    return (
                      d.orderNumber.toLowerCase().includes(q) ||
                      guest.includes(q) ||
                      itemsStr.includes(q)
                    );
                  })
                  .map((d) => {
                    const guestName = d.customerName || d.customer?.name;
                    const guestPhone = d.customerPhone || d.customer?.phone;
                    const qtyCount = (d.items || []).reduce((s: number, i: any) => s + i.quantity, 0);
                    return (
                      <div
                        key={d.id}
                        className="flex flex-col justify-between gap-3 rounded-2xl border border-[#EAD7C3] bg-white p-4 sm:flex-row sm:items-center"
                      >
                        <div className="min-w-0 space-y-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <Badge variant="pink">Draft</Badge>
                            <span className="font-bold text-[#8E1425]">{d.orderNumber}</span>
                            <span className="text-xs text-[#603C2D]">
                              {d.orderType.replace('_', ' ')}
                              {d.tableNumber ? ` • Table ${d.tableNumber}` : ''}
                            </span>
                          </div>
                          {(guestName || guestPhone) && (
                            <p className="text-xs font-semibold text-[#3E2419]">
                              Customer: {guestName || 'Guest'}
                              {guestPhone ? ` (${guestPhone})` : ''}
                            </p>
                          )}
                          <p className="truncate text-xs text-[#603C2D]/85">
                            {qtyCount > 0
                              ? (d.items || [])
                                  .map((i: any) => `${i.quantity}× ${i.productName}`)
                                  .join(', ')
                              : 'No items yet'}
                          </p>
                          {d.notes && (
                            <p className="text-[11px] italic text-[#603C2D]/75">Note: {d.notes}</p>
                          )}
                        </div>

                        <div className="flex shrink-0 items-center gap-2">
                          <span className="mr-1 font-display text-base font-bold text-[#8E1425] tabular-nums">
                            {formatINRExact(d.totalAmount)}
                          </span>
                          <Button size="sm" onClick={() => populateCartFromDraft(d)}>
                            Resume
                          </Button>
                          <Button
                            size="sm"
                            variant="ghost"
                            onClick={() => handleDiscardDraft(d.id, d.orderNumber)}
                            title="Discard Draft"
                          >
                            <Trash2 className="h-4 w-4 text-red-600" />
                          </Button>
                        </div>
                      </div>
                    );
                  })}
              </div>
            )}
          </div>
        </DialogContent>
      </Dialog>

      <ReceiptModal
        invoiceId={receiptInvoiceId}
        open={receiptOpen}
        onClose={() => setReceiptOpen(false)}
      />
    </AppShell>
  );
}
