'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { AlertTriangle, Boxes, Plus, ShoppingBasket, Trash2, Utensils } from 'lucide-react';
import { toast } from 'sonner';
import { AppShell } from '@/components/layout/AppShell';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Badge, Input, Label } from '@/components/ui/input';
import { apiFetch } from '@/lib/api';
import { formatINRExact, formatISTDateTime } from '@/lib/utils';

export default function InventoryPage() {
  const [tab, setTab] = useState<'stock' | 'recipes' | 'purchases' | 'movements'>('stock');
  const [ingredients, setIngredients] = useState<any[]>([]);
  const [suppliers, setSuppliers] = useState<any[]>([]);
  const [purchases, setPurchases] = useState<any[]>([]);
  const [movements, setMovements] = useState<any[]>([]);
  const [recipes, setRecipes] = useState<any[]>([]);
  const [products, setProducts] = useState<any[]>([]);

  // Modals
  const [ingModal, setIngModal] = useState(false);
  const [ingName, setIngName] = useState('');
  const [ingUnit, setIngUnit] = useState('g');
  const [ingCost, setIngCost] = useState('0');
  const [ingMin, setIngMin] = useState('500');
  const [ingInitial, setIngInitial] = useState('0');

  const [adjustTarget, setAdjustTarget] = useState<any>(null);
  const [adjustType, setAdjustType] = useState<'ADJUSTMENT' | 'WASTAGE'>('ADJUSTMENT');
  const [adjustQty, setAdjustQty] = useState('');
  const [adjustNotes, setAdjustNotes] = useState('');

  const [purchaseModal, setPurchaseModal] = useState(false);
  const [purSupplierId, setPurSupplierId] = useState('');
  const [purIngId, setPurIngId] = useState('');
  const [purQty, setPurQty] = useState('');
  const [purUnitCost, setPurUnitCost] = useState('');

  const [supplierModal, setSupplierModal] = useState(false);
  const [supName, setSupName] = useState('');
  const [supPhone, setSupPhone] = useState('');

  const [recipeModal, setRecipeModal] = useState(false);
  const [recProductId, setRecProductId] = useState('');
  const [recVariantId, setRecVariantId] = useState('');
  const [recItems, setRecItems] = useState<Array<{ ingredientId: string; quantity: string }>>([
    { ingredientId: '', quantity: '' },
  ]);

  const loadAll = useCallback(async () => {
    try {
      const [inv, sup, pur, mov, rec, menu] = await Promise.all([
        apiFetch('/inventory'),
        apiFetch('/inventory/suppliers'),
        apiFetch('/inventory/purchases'),
        apiFetch('/inventory/movements'),
        apiFetch('/inventory/recipes'),
        apiFetch('/menu?includeUnavailable=true'),
      ]);
      setIngredients(inv);
      setSuppliers(sup);
      setPurchases(pur);
      setMovements(mov);
      setRecipes(rec);
      const flatProds = (menu || []).flatMap((c: any) =>
        c.products.map((p: any) => ({ ...p, categoryName: c.name })),
      );
      setProducts(flatProds);
      if (inv[0]?.id && !purIngId) setPurIngId(inv[0].id);
      if (flatProds[0]?.id && !recProductId) setRecProductId(flatProds[0].id);
    } catch (err: any) {
      toast.error(err.message);
    }
  }, [purIngId, recProductId]);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  const handleCreateIngredient = async () => {
    try {
      await apiFetch('/inventory/ingredients', {
        method: 'POST',
        body: JSON.stringify({
          name: ingName,
          unit: ingUnit,
          costPerUnit: Number(ingCost || 0),
          minStockLevel: Number(ingMin || 0),
          initialStock: Number(ingInitial || 0),
        }),
      });
      toast.success('Ingredient added');
      setIngModal(false);
      setIngName('');
      loadAll();
    } catch (err: any) {
      toast.error(err.message);
    }
  };

  const handleAdjust = async () => {
    if (!adjustTarget) return;
    try {
      await apiFetch(`/inventory/ingredients/${adjustTarget.id}/adjust`, {
        method: 'POST',
        body: JSON.stringify({
          type: adjustType,
          quantity: Number(adjustQty),
          notes: adjustNotes,
        }),
      });
      toast.success('Stock updated');
      setAdjustTarget(null);
      setAdjustQty('');
      setAdjustNotes('');
      loadAll();
    } catch (err: any) {
      toast.error(err.message);
    }
  };

  const handleRecordPurchase = async () => {
    try {
      await apiFetch('/inventory/purchases', {
        method: 'POST',
        body: JSON.stringify({
          supplierId: purSupplierId || null,
          items: [
            {
              ingredientId: purIngId,
              quantity: Number(purQty),
              unitCost: Number(purUnitCost),
            },
          ],
        }),
      });
      toast.success('Stock purchase recorded');
      setPurchaseModal(false);
      setPurQty('');
      setPurUnitCost('');
      loadAll();
    } catch (err: any) {
      toast.error(err.message);
    }
  };

  const handleCreateSupplier = async () => {
    try {
      await apiFetch('/inventory/suppliers', {
        method: 'POST',
        body: JSON.stringify({ name: supName, phone: supPhone }),
      });
      toast.success('Supplier created');
      setSupplierModal(false);
      setSupName('');
      setSupPhone('');
      loadAll();
    } catch (err: any) {
      toast.error(err.message);
    }
  };

  const handleSaveRecipe = async () => {
    try {
      await apiFetch('/inventory/recipes', {
        method: 'POST',
        body: JSON.stringify({
          productId: recProductId,
          variantId: recVariantId || null,
          items: recItems
            .filter((i) => i.ingredientId && Number(i.quantity) > 0)
            .map((i) => ({ ingredientId: i.ingredientId, quantity: Number(i.quantity) })),
        }),
      });
      toast.success('Recipe saved & linked to automatic order deduction');
      setRecipeModal(false);
      loadAll();
    } catch (err: any) {
      toast.error(err.message);
    }
  };

  const selectedProductObj = products.find((p) => p.id === recProductId);
  const lowStockCount = ingredients.filter((i) => i.isLowStock).length;

  return (
    <AppShell
      requiredPermission="inventory.manage"
      title="Inventory & Recipe Management"
      subtitle="Track raw ingredients, low-stock alerts, purchases, wastage & owner-configured recipes"
      headerActions={
        <div className="flex flex-wrap gap-2">
          <Button size="sm" variant="outline" onClick={() => setSupplierModal(true)}>
            + Supplier
          </Button>
          <Button size="sm" variant="secondary" onClick={() => setPurchaseModal(true)}>
            <ShoppingBasket className="h-3.5 w-3.5" />
            Record Purchase
          </Button>
          <Button size="sm" onClick={() => setIngModal(true)}>
            <Plus className="h-3.5 w-3.5" />
            Add Ingredient
          </Button>
        </div>
      }
    >
      <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap gap-2">
          {(
            [
              { id: 'stock', label: `Stock Levels (${ingredients.length})` },
              { id: 'recipes', label: `Product Recipes (${recipes.length})` },
              { id: 'purchases', label: `Purchases (${purchases.length})` },
              { id: 'movements', label: 'Stock Movements' },
            ] as const
          ).map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setTab(t.id)}
              className={`rounded-xl px-4 py-2 text-xs font-bold ${
                tab === t.id
                  ? 'bg-[#8E1425] text-white'
                  : 'border border-[#DFC9B4] bg-white text-[#603C2D]'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>
        {lowStockCount > 0 && (
          <Badge variant="warning">
            <AlertTriangle className="h-3.5 w-3.5" />
            {lowStockCount} ingredient(s) at or below minimum stock
          </Badge>
        )}
      </div>

      {tab === 'stock' && (
        <Card className="overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-[#EAD7C3] bg-[#F5E7D4]/75 text-xs uppercase text-[#8E1425]">
                <tr>
                  <th className="px-4 py-3">SKU</th>
                  <th className="px-4 py-3">Ingredient</th>
                  <th className="px-4 py-3 text-right">Available</th>
                  <th className="px-4 py-3 text-right">Min Level</th>
                  <th className="px-4 py-3 text-right">Cost / Unit</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#F5E7D4]">
                {ingredients.map((ing) => (
                  <tr key={ing.id} className="hover:bg-[#FFF4E4]/60">
                    <td className="px-4 py-3 text-xs font-mono text-[#603C2D]">{ing.sku}</td>
                    <td className="px-4 py-3 font-semibold">{ing.name}</td>
                    <td className="px-4 py-3 text-right font-bold tabular-nums">
                      {ing.currentStock} {ing.unit}
                    </td>
                    <td className="px-4 py-3 text-right text-xs tabular-nums">
                      {ing.minStockLevel} {ing.unit}
                    </td>
                    <td className="px-4 py-3 text-right tabular-nums">
                      {formatINRExact(ing.costPerUnit)}
                    </td>
                    <td className="px-4 py-3">
                      <Badge variant={ing.isLowStock ? 'danger' : 'success'}>
                        {ing.isLowStock ? 'Low Stock' : 'Healthy'}
                      </Badge>
                    </td>
                    <td className="px-4 py-3 text-right">
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => {
                          setAdjustTarget(ing);
                          setAdjustType('ADJUSTMENT');
                        }}
                      >
                        Adjust / Wastage
                      </Button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      )}

      {tab === 'recipes' && (
        <div className="space-y-4">
          <div className="flex items-center justify-between">
            <p className="text-xs text-[#603C2D]">
              Only owner-configured recipes auto-deduct stock upon order completion. Products without recipes are never auto-deducted.
            </p>
            <Button
              size="sm"
              onClick={() => {
                setRecItems([{ ingredientId: ingredients[0]?.id || '', quantity: '' }]);
                setRecipeModal(true);
              }}
            >
              <Utensils className="h-3.5 w-3.5" />
              Configure Recipe
            </Button>
          </div>
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            {recipes.length === 0 ? (
              <Card className="col-span-2 p-8 text-center text-sm text-[#603C2D]">
                No recipes configured yet. Click &ldquo;Configure Recipe&rdquo; to map exact ingredient quantities.
              </Card>
            ) : (
              recipes.map((r) => (
                <Card key={r.id} className="p-4">
                  <div className="flex items-start justify-between">
                    <div>
                      <h4 className="font-display text-base font-bold text-[#8E1425]">
                        {r.product.name}
                        {r.variant ? ` (${r.variant.name})` : ''}
                      </h4>
                      <p className="text-xs text-[#603C2D]">
                        Est. Ingredient Cost: {formatINRExact(r.estimatedCost)}
                      </p>
                    </div>
                    <Button
                      size="sm"
                      variant="ghost"
                      onClick={async () => {
                        await apiFetch(`/inventory/recipes/${r.id}`, { method: 'DELETE' });
                        toast.success('Recipe removed');
                        loadAll();
                      }}
                    >
                      <Trash2 className="h-4 w-4 text-red-600" />
                    </Button>
                  </div>
                  <div className="mt-3 space-y-1 text-xs">
                    {r.items.map((ri: any) => (
                      <div key={ri.id} className="flex justify-between rounded bg-[#FFF4E4] px-2.5 py-1.5">
                        <span>{ri.ingredient.name}</span>
                        <span className="font-bold">
                          {ri.quantity} {ri.ingredient.unit}
                        </span>
                      </div>
                    ))}
                  </div>
                </Card>
              ))
            )}
          </div>
        </div>
      )}

      {tab === 'purchases' && (
        <Card className="overflow-hidden">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-[#EAD7C3] bg-[#F5E7D4]/75 text-xs uppercase text-[#8E1425]">
              <tr>
                <th className="px-4 py-3">Purchase #</th>
                <th className="px-4 py-3">Date</th>
                <th className="px-4 py-3">Supplier</th>
                <th className="px-4 py-3">Items</th>
                <th className="px-4 py-3 text-right">Total</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#F5E7D4]">
              {purchases.map((p) => (
                <tr key={p.id}>
                  <td className="px-4 py-3 font-bold text-[#8E1425]">{p.purchaseNumber}</td>
                  <td className="px-4 py-3 text-xs">{formatISTDateTime(p.purchaseDate)}</td>
                  <td className="px-4 py-3 text-xs">{p.supplier?.name || 'Direct Purchase'}</td>
                  <td className="px-4 py-3 text-xs">
                    {p.items.map((i: any) => `${i.ingredient.name} (${i.quantity} ${i.ingredient.unit})`).join(', ')}
                  </td>
                  <td className="px-4 py-3 text-right font-bold tabular-nums">
                    {formatINRExact(p.totalAmount)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </Card>
      )}

      {tab === 'movements' && (
        <Card className="overflow-hidden">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-[#EAD7C3] bg-[#F5E7D4]/75 text-xs uppercase text-[#8E1425]">
              <tr>
                <th className="px-4 py-3">Date</th>
                <th className="px-4 py-3">Ingredient</th>
                <th className="px-4 py-3">Type</th>
                <th className="px-4 py-3 text-right">Change</th>
                <th className="px-4 py-3 text-right">Balance After</th>
                <th className="px-4 py-3">Notes</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#F5E7D4]">
              {movements.map((m) => (
                <tr key={m.id}>
                  <td className="px-4 py-3 text-xs">{formatISTDateTime(m.createdAt)}</td>
                  <td className="px-4 py-3 font-semibold">{m.ingredient.name}</td>
                  <td className="px-4 py-3">
                    <Badge variant="beige">{m.type}</Badge>
                  </td>
                  <td className="px-4 py-3 text-right font-bold tabular-nums">
                    {m.quantity > 0 ? `+${m.quantity}` : m.quantity} {m.ingredient.unit}
                  </td>
                  <td className="px-4 py-3 text-right tabular-nums">
                    {m.balanceAfter} {m.ingredient.unit}
                  </td>
                  <td className="px-4 py-3 text-xs text-[#603C2D]">{m.notes}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </Card>
      )}

      {/* Modals */}
      <Dialog open={ingModal} onOpenChange={setIngModal}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Add Ingredient</DialogTitle>
          </DialogHeader>
          <div className="space-y-3">
            <div>
              <Label>Name</Label>
              <Input value={ingName} onChange={(e) => setIngName(e.target.value)} className="mt-1" />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <Label>Unit (g, ml, pcs, kg)</Label>
                <Input value={ingUnit} onChange={(e) => setIngUnit(e.target.value)} className="mt-1" />
              </div>
              <div>
                <Label>Cost Per Unit (₹)</Label>
                <Input type="number" value={ingCost} onChange={(e) => setIngCost(e.target.value)} className="mt-1" />
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <Label>Initial Stock</Label>
                <Input type="number" value={ingInitial} onChange={(e) => setIngInitial(e.target.value)} className="mt-1" />
              </div>
              <div>
                <Label>Min Alert Level</Label>
                <Input type="number" value={ingMin} onChange={(e) => setIngMin(e.target.value)} className="mt-1" />
              </div>
            </div>
            <Button className="w-full" onClick={handleCreateIngredient}>Save Ingredient</Button>
          </div>
        </DialogContent>
      </Dialog>

      <Dialog open={Boolean(adjustTarget)} onOpenChange={(o) => !o && setAdjustTarget(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Adjust Stock — {adjustTarget?.name}</DialogTitle>
          </DialogHeader>
          <div className="space-y-3">
            <div>
              <Label>Adjustment Type</Label>
              <select
                value={adjustType}
                onChange={(e) => setAdjustType(e.target.value as any)}
                className="mt-1 h-10 w-full rounded-xl border border-[#DFC9B4] bg-white px-3 text-sm"
              >
                <option value="ADJUSTMENT">Manual Stock Adjustment (+/-)</option>
                <option value="WASTAGE">Record Wastage (Deducts stock)</option>
              </select>
            </div>
            <div>
              <Label>Quantity ({adjustTarget?.unit})</Label>
              <Input type="number" value={adjustQty} onChange={(e) => setAdjustQty(e.target.value)} className="mt-1" />
            </div>
            <div>
              <Label>Notes</Label>
              <Input value={adjustNotes} onChange={(e) => setAdjustNotes(e.target.value)} className="mt-1" />
            </div>
            <Button className="w-full" onClick={handleAdjust}>Update Stock</Button>
          </div>
        </DialogContent>
      </Dialog>

      <Dialog open={purchaseModal} onOpenChange={setPurchaseModal}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Record Stock Purchase</DialogTitle>
          </DialogHeader>
          <div className="space-y-3">
            <div>
              <Label>Supplier (Optional)</Label>
              <select
                value={purSupplierId}
                onChange={(e) => setPurSupplierId(e.target.value)}
                className="mt-1 h-10 w-full rounded-xl border border-[#DFC9B4] bg-white px-3 text-sm"
              >
                <option value="">Direct Market Purchase</option>
                {suppliers.map((s) => (
                  <option key={s.id} value={s.id}>{s.name}</option>
                ))}
              </select>
            </div>
            <div>
              <Label>Ingredient</Label>
              <select
                value={purIngId}
                onChange={(e) => setPurIngId(e.target.value)}
                className="mt-1 h-10 w-full rounded-xl border border-[#DFC9B4] bg-white px-3 text-sm"
              >
                {ingredients.map((i) => (
                  <option key={i.id} value={i.id}>{i.name} ({i.unit})</option>
                ))}
              </select>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <Label>Quantity Purchased</Label>
                <Input type="number" value={purQty} onChange={(e) => setPurQty(e.target.value)} className="mt-1" />
              </div>
              <div>
                <Label>Unit Cost (₹)</Label>
                <Input type="number" value={purUnitCost} onChange={(e) => setPurUnitCost(e.target.value)} className="mt-1" />
              </div>
            </div>
            <Button className="w-full" onClick={handleRecordPurchase}>Record Purchase</Button>
          </div>
        </DialogContent>
      </Dialog>

      <Dialog open={supplierModal} onOpenChange={setSupplierModal}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Add Supplier</DialogTitle>
          </DialogHeader>
          <div className="space-y-3">
            <Label>Supplier Name</Label>
            <Input value={supName} onChange={(e) => setSupName(e.target.value)} />
            <Label>Phone</Label>
            <Input value={supPhone} onChange={(e) => setSupPhone(e.target.value)} />
            <Button className="w-full" onClick={handleCreateSupplier}>Save Supplier</Button>
          </div>
        </DialogContent>
      </Dialog>

      <Dialog open={recipeModal} onOpenChange={setRecipeModal}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle>Configure Product Recipe</DialogTitle>
          </DialogHeader>
          <div className="space-y-3">
            <div>
              <Label>Menu Product</Label>
              <select
                value={recProductId}
                onChange={(e) => {
                  setRecProductId(e.target.value);
                  setRecVariantId('');
                }}
                className="mt-1 h-10 w-full rounded-xl border border-[#DFC9B4] bg-white px-3 text-sm"
              >
                {products.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.categoryName} — {p.name}
                  </option>
                ))}
              </select>
            </div>
            {selectedProductObj?.variants?.length > 0 && (
              <div>
                <Label>Variant (Optional)</Label>
                <select
                  value={recVariantId}
                  onChange={(e) => setRecVariantId(e.target.value)}
                  className="mt-1 h-10 w-full rounded-xl border border-[#DFC9B4] bg-white px-3 text-sm"
                >
                  <option value="">Default (All variants)</option>
                  {selectedProductObj.variants.map((v: any) => (
                    <option key={v.id} value={v.id}>{v.name}</option>
                  ))}
                </select>
              </div>
            )}
            <div className="space-y-2">
              <Label>Ingredients Required per Unit</Label>
              {recItems.map((ri, idx) => (
                <div key={idx} className="grid grid-cols-12 gap-2">
                  <select
                    value={ri.ingredientId}
                    onChange={(e) =>
                      setRecItems((prev) =>
                        prev.map((x, i) => (i === idx ? { ...x, ingredientId: e.target.value } : x)),
                      )
                    }
                    className="col-span-7 h-9 rounded-xl border border-[#DFC9B4] bg-white px-2 text-xs"
                  >
                    {ingredients.map((ing) => (
                      <option key={ing.id} value={ing.id}>
                        {ing.name} ({ing.unit})
                      </option>
                    ))}
                  </select>
                  <Input
                    type="number"
                    placeholder="Qty"
                    value={ri.quantity}
                    onChange={(e) =>
                      setRecItems((prev) =>
                        prev.map((x, i) => (i === idx ? { ...x, quantity: e.target.value } : x)),
                      )
                    }
                    className="col-span-5 h-9 text-xs"
                  />
                </div>
              ))}
              <button
                type="button"
                onClick={() =>
                  setRecItems((prev) => [...prev, { ingredientId: ingredients[0]?.id || '', quantity: '' }])
                }
                className="text-xs font-semibold text-[#8E1425] underline"
              >
                + Add ingredient row
              </button>
            </div>
            <Button className="w-full" onClick={handleSaveRecipe}>
              Save Recipe
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </AppShell>
  );
}
