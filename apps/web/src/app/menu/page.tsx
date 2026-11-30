'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { Archive, Edit2, Plus, Search, SlidersHorizontal } from 'lucide-react';
import { toast } from 'sonner';
import { AppShell } from '@/components/layout/AppShell';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Badge, Input, Label } from '@/components/ui/input';
import { apiFetch } from '@/lib/api';
import { formatINR } from '@/lib/utils';

export default function MenuManagementPage() {
  const [categories, setCategories] = useState<any[]>([]);
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);

  // Add / Edit Product dialog
  const [productModalOpen, setProductModalOpen] = useState(false);
  const [editingProduct, setEditingProduct] = useState<any>(null);
  const [formCategoryId, setFormCategoryId] = useState('');
  const [formName, setFormName] = useState('');
  const [formPrice, setFormPrice] = useState('');
  const [formCostPrice, setFormCostPrice] = useState('');
  const [formDesc, setFormDesc] = useState('');
  const [formImageUrl, setFormImageUrl] = useState('');
  const [formAvailable, setFormAvailable] = useState(true);

  // Variant editor modal
  const [variantProduct, setVariantProduct] = useState<any>(null);
  const [newVarName, setNewVarName] = useState('');
  const [newVarPrice, setNewVarPrice] = useState('');

  const loadMenu = useCallback(async () => {
    setLoading(true);
    try {
      const res = await apiFetch('/menu?includeUnavailable=true&includeArchived=false');
      setCategories(res || []);
      if (res?.[0]?.id && !formCategoryId) setFormCategoryId(res[0].id);
    } catch (err: any) {
      toast.error(err.message || 'Failed to load menu');
    } finally {
      setLoading(false);
    }
  }, [formCategoryId]);

  useEffect(() => {
    loadMenu();
  }, [loadMenu]);

  const openCreateModal = () => {
    setEditingProduct(null);
    setFormName('');
    setFormPrice('');
    setFormCostPrice('');
    setFormDesc('');
    setFormImageUrl('');
    setFormAvailable(true);
    if (categories[0]?.id) setFormCategoryId(categories[0].id);
    setProductModalOpen(true);
  };

  const openEditModal = (catId: string, prod: any) => {
    setEditingProduct(prod);
    setFormCategoryId(catId);
    setFormName(prod.name);
    setFormPrice(String(prod.basePrice));
    setFormCostPrice(prod.costPrice !== null ? String(prod.costPrice) : '');
    setFormDesc(prod.description || '');
    setFormImageUrl(prod.imageUrl || '');
    setFormAvailable(prod.isAvailable);
    setProductModalOpen(true);
  };

  const handleSaveProduct = async () => {
    try {
      const payload = {
        categoryId: formCategoryId,
        name: formName,
        basePrice: Number(formPrice),
        costPrice: formCostPrice ? Number(formCostPrice) : null,
        description: formDesc || undefined,
        imageUrl: formImageUrl || undefined,
        isAvailable: formAvailable,
      };
      if (editingProduct) {
        await apiFetch(`/menu/products/${editingProduct.id}`, {
          method: 'PATCH',
          body: JSON.stringify(payload),
        });
        toast.success('Menu item updated (historical invoices preserved)');
      } else {
        await apiFetch('/menu/products', {
          method: 'POST',
          body: JSON.stringify(payload),
        });
        toast.success('New product added to menu');
      }
      setProductModalOpen(false);
      loadMenu();
    } catch (err: any) {
      toast.error(err.message);
    }
  };

  const toggleAvailability = async (prod: any) => {
    try {
      await apiFetch(`/menu/products/${prod.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ isAvailable: !prod.isAvailable }),
      });
      toast.success(`${prod.name} marked ${!prod.isAvailable ? 'available' : 'unavailable'}`);
      loadMenu();
    } catch (err: any) {
      toast.error(err.message);
    }
  };

  const archiveOrDelete = async (prod: any) => {
    try {
      const res = await apiFetch(`/menu/products/${prod.id}`, { method: 'DELETE' });
      toast.success(res.message || 'Product removed');
      loadMenu();
    } catch (err: any) {
      toast.error(err.message);
    }
  };

  const handleRenameVariant = async (variantId: string, name: string, price: number) => {
    try {
      await apiFetch(`/menu/variants/${variantId}`, {
        method: 'PATCH',
        body: JSON.stringify({ name, price }),
      });
      toast.success('Variant updated');
      const updatedMenu = await apiFetch('/menu?includeUnavailable=true');
      setCategories(updatedMenu);
      for (const c of updatedMenu) {
        const found = c.products.find((p: any) => p.id === variantProduct?.id);
        if (found) setVariantProduct(found);
      }
    } catch (err: any) {
      toast.error(err.message);
    }
  };

  const handleAddVariant = async () => {
    if (!variantProduct || !newVarName || !newVarPrice) return;
    try {
      await apiFetch(`/menu/products/${variantProduct.id}/variants`, {
        method: 'POST',
        body: JSON.stringify({ name: newVarName, price: Number(newVarPrice) }),
      });
      toast.success('Variant added');
      setNewVarName('');
      setNewVarPrice('');
      const updatedMenu = await apiFetch('/menu?includeUnavailable=true');
      setCategories(updatedMenu);
      for (const c of updatedMenu) {
        const found = c.products.find((p: any) => p.id === variantProduct.id);
        if (found) setVariantProduct(found);
      }
    } catch (err: any) {
      toast.error(err.message);
    }
  };

  const q = search.trim().toLowerCase();

  return (
    <AppShell
      requiredPermission="menu.manage"
      title="Menu Management"
      subtitle="Manage all 12 categories, prices, variants (Option 1/Option 2), availability & COGS"
      headerActions={
        <Button size="sm" onClick={openCreateModal}>
          <Plus className="h-4 w-4" />
          Add Menu Item
        </Button>
      }
    >
      <Card className="mb-5 p-4">
        <div className="relative max-w-md">
          <Search className="absolute left-3 top-3 h-4 w-4 text-[#603C2D]/60" />
          <Input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Filter menu products..."
            className="pl-9"
          />
        </div>
      </Card>

      {loading ? (
        <div className="space-y-4">
          {Array.from({ length: 4 }).map((_, i) => (
            <div key={i} className="h-36 animate-pulse rounded-2xl bg-[#F5E7D4]" />
          ))}
        </div>
      ) : (
        <div className="space-y-6">
          {categories.map((cat) => {
            const prods = cat.products.filter(
              (p: any) => !q || p.name.toLowerCase().includes(q),
            );
            if (prods.length === 0) return null;
            return (
              <Card key={cat.id} className="overflow-hidden">
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#EAD7C3] bg-[#F5E7D4]/75 px-5 py-3">
                  <div>
                    <h3 className="font-display text-lg font-bold text-[#8E1425]">
                      {cat.name}
                    </h3>
                    {cat.description && (
                      <p className="text-xs text-[#603C2D]">{cat.description}</p>
                    )}
                  </div>
                  <Badge variant="beige">{prods.length} items</Badge>
                </div>

                <div className="overflow-x-auto">
                  <table className="w-full text-left text-sm">
                    <thead className="border-b border-[#F5E7D4] text-xs uppercase text-[#603C2D]">
                      <tr>
                        <th className="px-5 py-2.5">Product Name</th>
                        <th className="px-4 py-2.5">Pricing / Variants</th>
                        <th className="px-4 py-2.5">Unit Cost (COGS)</th>
                        <th className="px-4 py-2.5">Availability</th>
                        <th className="px-5 py-2.5 text-right">Actions</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#F5E7D4]">
                      {prods.map((p: any) => (
                        <tr key={p.id} className="hover:bg-[#FFF4E4]/50">
                          <td className="px-5 py-3">
                            <div className="font-semibold text-[#3E2419]">{p.name}</div>
                            {p.description && (
                              <div className="text-xs text-[#603C2D]/75">{p.description}</div>
                            )}
                          </td>
                          <td className="px-4 py-3">
                            {p.hasVariants ? (
                              <div className="flex flex-wrap gap-1.5">
                                {p.variants.map((v: any) => (
                                  <Badge key={v.id} variant="beige">
                                    {v.name}: {formatINR(v.price)}
                                  </Badge>
                                ))}
                              </div>
                            ) : (
                              <span className="font-bold text-[#8E1425] tabular-nums">
                                {formatINR(p.basePrice)}
                              </span>
                            )}
                          </td>
                          <td className="px-4 py-3 text-xs text-[#603C2D]">
                            {p.costPrice !== null ? formatINR(p.costPrice) : 'Not configured'}
                          </td>
                          <td className="px-4 py-3">
                            <button
                              type="button"
                              onClick={() => toggleAvailability(p)}
                              className="cursor-pointer"
                            >
                              <Badge variant={p.isAvailable ? 'success' : 'danger'}>
                                {p.isAvailable ? 'Available' : 'Disabled'}
                              </Badge>
                            </button>
                          </td>
                          <td className="px-5 py-3">
                            <div className="flex justify-end gap-1.5">
                              <Button
                                size="sm"
                                variant="outline"
                                onClick={() => setVariantProduct(p)}
                                title="Edit / Rename Variants"
                              >
                                <SlidersHorizontal className="h-3.5 w-3.5" />
                                Variants
                              </Button>
                              <Button
                                size="sm"
                                variant="secondary"
                                onClick={() => openEditModal(cat.id, p)}
                              >
                                <Edit2 className="h-3.5 w-3.5" />
                              </Button>
                              <Button
                                size="sm"
                                variant="ghost"
                                onClick={() => archiveOrDelete(p)}
                                title="Archive or Delete"
                              >
                                <Archive className="h-3.5 w-3.5 text-red-600" />
                              </Button>
                            </div>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </Card>
            );
          })}
        </div>
      )}

      {/* Add / Edit Product Dialog */}
      <Dialog open={productModalOpen} onOpenChange={setProductModalOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{editingProduct ? 'Edit Menu Product' : 'Add New Menu Product'}</DialogTitle>
          </DialogHeader>
          <div className="space-y-3">
            <div>
              <Label>Category</Label>
              <select
                value={formCategoryId}
                onChange={(e) => setFormCategoryId(e.target.value)}
                className="mt-1 h-10 w-full rounded-xl border border-[#DFC9B4] bg-white px-3 text-sm"
              >
                {categories.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <Label>Product Name</Label>
              <Input
                value={formName}
                onChange={(e) => setFormName(e.target.value)}
                className="mt-1"
              />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <Label>Selling Price (INR ₹)</Label>
                <Input
                  type="number"
                  value={formPrice}
                  onChange={(e) => setFormPrice(e.target.value)}
                  className="mt-1"
                />
              </div>
              <div>
                <Label>Unit Cost / COGS (Optional ₹)</Label>
                <Input
                  type="number"
                  value={formCostPrice}
                  onChange={(e) => setFormCostPrice(e.target.value)}
                  placeholder="For profit calc"
                  className="mt-1"
                />
              </div>
            </div>
            <div>
              <Label>Description</Label>
              <Input
                value={formDesc}
                onChange={(e) => setFormDesc(e.target.value)}
                className="mt-1"
              />
            </div>
            <div>
              <Label>Product Image URL (Optional)</Label>
              <Input
                value={formImageUrl}
                onChange={(e) => setFormImageUrl(e.target.value)}
                className="mt-1"
              />
            </div>
            <label className="flex items-center gap-2 text-xs font-semibold text-[#603C2D]">
              <input
                type="checkbox"
                checked={formAvailable}
                onChange={(e) => setFormAvailable(e.target.checked)}
                className="h-4 w-4 accent-[#8E1425]"
              />
              Available for POS ordering
            </label>
            <Button className="w-full" onClick={handleSaveProduct}>
              {editingProduct ? 'Save Changes' : 'Create Product'}
            </Button>
          </div>
        </DialogContent>
      </Dialog>

      {/* Variant Editor Dialog */}
      <Dialog
        open={Boolean(variantProduct)}
        onOpenChange={(o) => !o && setVariantProduct(null)}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Variants — {variantProduct?.name}</DialogTitle>
            <p className="text-xs text-[#603C2D]">
              Rename Option 1 / Option 2 (e.g., Small / Large) or adjust prices
            </p>
          </DialogHeader>
          <div className="space-y-3">
            {(variantProduct?.variants || []).map((v: any) => (
              <VariantEditorRow key={v.id} variant={v} onSave={handleRenameVariant} />
            ))}
            <div className="rounded-2xl border border-dashed border-[#DFC9B4] bg-white p-3">
              <p className="mb-2 text-xs font-bold text-[#8E1425]">Add Variant</p>
              <div className="grid grid-cols-12 gap-2">
                <Input
                  value={newVarName}
                  onChange={(e) => setNewVarName(e.target.value)}
                  placeholder="Variant name (e.g. Large)"
                  className="col-span-6 h-9 text-xs"
                />
                <Input
                  type="number"
                  value={newVarPrice}
                  onChange={(e) => setNewVarPrice(e.target.value)}
                  placeholder="Price ₹"
                  className="col-span-3 h-9 text-xs"
                />
                <Button size="sm" className="col-span-3" onClick={handleAddVariant}>
                  Add
                </Button>
              </div>
            </div>
          </div>
        </DialogContent>
      </Dialog>
    </AppShell>
  );
}

function VariantEditorRow({
  variant,
  onSave,
}: {
  variant: any;
  onSave: (id: string, name: string, price: number) => void;
}) {
  const [name, setName] = useState(variant.name);
  const [price, setPrice] = useState(String(variant.price));
  return (
    <div className="grid grid-cols-12 items-center gap-2 rounded-2xl border border-[#EAD7C3] bg-white p-2.5">
      <Input
        value={name}
        onChange={(e) => setName(e.target.value)}
        className="col-span-6 h-9 text-xs"
      />
      <Input
        type="number"
        value={price}
        onChange={(e) => setPrice(e.target.value)}
        className="col-span-3 h-9 text-xs"
      />
      <Button
        size="sm"
        className="col-span-3"
        onClick={() => onSave(variant.id, name, Number(price))}
      >
        Save
      </Button>
    </div>
  );
}
