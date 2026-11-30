'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { Plus, Search, Users } from 'lucide-react';
import { toast } from 'sonner';
import { AppShell } from '@/components/layout/AppShell';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Badge, Input, Label } from '@/components/ui/input';
import { apiFetch } from '@/lib/api';
import { formatINRExact, formatISTDate } from '@/lib/utils';

export default function CustomersPage() {
  const [customers, setCustomers] = useState<any[]>([]);
  const [search, setSearch] = useState('');
  const [modalOpen, setModalOpen] = useState(false);
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState('');
  const [detail, setDetail] = useState<any>(null);

  const load = useCallback(async () => {
    try {
      const qs = search.trim() ? `?search=${encodeURIComponent(search.trim())}` : '';
      const res = await apiFetch(`/customers${qs}`);
      setCustomers(res || []);
    } catch (err: any) {
      toast.error(err.message);
    }
  }, [search]);

  useEffect(() => {
    load();
  }, [load]);

  const handleCreate = async () => {
    try {
      await apiFetch('/customers', {
        method: 'POST',
        body: JSON.stringify({ name, phone, email: email || undefined }),
      });
      toast.success('Customer saved');
      setModalOpen(false);
      setName('');
      setPhone('');
      setEmail('');
      load();
    } catch (err: any) {
      toast.error(err.message);
    }
  };

  return (
    <AppShell
      requiredPermission="customers.manage"
      title="Customers"
      subtitle="Optional guest profiles, visit frequency, total spend & order history"
      headerActions={
        <Button size="sm" onClick={() => setModalOpen(true)}>
          <Plus className="h-4 w-4" />
          Add Customer
        </Button>
      }
    >
      <Card className="mb-5 p-4">
        <div className="relative max-w-md">
          <Search className="absolute left-3 top-3 h-4 w-4 text-[#603C2D]/60" />
          <Input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search customer name or phone..."
            className="pl-9"
          />
        </div>
      </Card>

      <Card className="overflow-hidden">
        <table className="w-full text-left text-sm">
          <thead className="border-b border-[#EAD7C3] bg-[#F5E7D4]/75 text-xs uppercase text-[#8E1425]">
            <tr>
              <th className="px-4 py-3">Name</th>
              <th className="px-4 py-3">Mobile</th>
              <th className="px-4 py-3">Email</th>
              <th className="px-4 py-3 text-right">Visits</th>
              <th className="px-4 py-3 text-right">Total Spending</th>
              <th className="px-4 py-3">Last Order</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#F5E7D4]">
            {customers.length === 0 ? (
              <tr>
                <td colSpan={6} className="px-4 py-10 text-center text-[#603C2D]">
                  <Users className="mx-auto mb-2 h-8 w-8 text-[#8E1425]/40" />
                  No registered customers yet (walk-in orders work without registration).
                </td>
              </tr>
            ) : (
              customers.map((c) => (
                <tr
                  key={c.id}
                  onClick={async () => setDetail(await apiFetch(`/customers/${c.id}`))}
                  className="cursor-pointer hover:bg-[#FFF4E4]/60"
                >
                  <td className="px-4 py-3 font-bold text-[#8E1425]">{c.name}</td>
                  <td className="px-4 py-3">{c.phone}</td>
                  <td className="px-4 py-3 text-xs text-[#603C2D]">{c.email || '-'}</td>
                  <td className="px-4 py-3 text-right">
                    <Badge variant="beige">{c.visitsCount}</Badge>
                  </td>
                  <td className="px-4 py-3 text-right font-bold tabular-nums">
                    {formatINRExact(c.totalSpending)}
                  </td>
                  <td className="px-4 py-3 text-xs">{formatISTDate(c.lastOrderDate)}</td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </Card>

      <Dialog open={modalOpen} onOpenChange={setModalOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Register Customer</DialogTitle>
          </DialogHeader>
          <div className="space-y-3">
            <Label>Name</Label>
            <Input value={name} onChange={(e) => setName(e.target.value)} />
            <Label>Mobile Number</Label>
            <Input value={phone} onChange={(e) => setPhone(e.target.value)} />
            <Label>Email (Optional)</Label>
            <Input value={email} onChange={(e) => setEmail(e.target.value)} />
            <Button className="w-full" onClick={handleCreate}>Save Customer</Button>
          </div>
        </DialogContent>
      </Dialog>

      <Dialog open={Boolean(detail)} onOpenChange={(o) => !o && setDetail(null)}>
        <DialogContent className="max-w-xl">
          <DialogHeader>
            <DialogTitle>{detail?.name}</DialogTitle>
            <p className="text-xs text-[#603C2D]">{detail?.phone} • {detail?.visitsCount} visits</p>
          </DialogHeader>
          <div className="max-h-72 space-y-2 overflow-y-auto">
            {(detail?.orders || []).map((o: any) => (
              <div key={o.id} className="flex justify-between rounded-xl bg-white p-3 text-sm">
                <div>
                  <p className="font-bold text-[#8E1425]">{o.orderNumber}</p>
                  <p className="text-xs text-[#603C2D]">{formatISTDate(o.createdAt)}</p>
                </div>
                <div className="text-right font-bold tabular-nums">
                  {formatINRExact(o.totalAmount)}
                </div>
              </div>
            ))}
          </div>
        </DialogContent>
      </Dialog>
    </AppShell>
  );
}
