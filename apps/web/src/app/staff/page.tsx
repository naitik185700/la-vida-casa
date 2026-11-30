'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { KeyRound, Plus, ShieldCheck } from 'lucide-react';
import { toast } from 'sonner';
import { AppShell } from '@/components/layout/AppShell';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Badge, Input, Label } from '@/components/ui/input';
import { apiFetch } from '@/lib/api';
import { formatINRExact, formatISTDateTime } from '@/lib/utils';

export default function StaffManagementPage() {
  const [staff, setStaff] = useState<any[]>([]);
  const [modalOpen, setModalOpen] = useState(false);
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [password, setPassword] = useState('');
  const [role, setRole] = useState<'CASHIER' | 'OWNER'>('CASHIER');

  const [resetTarget, setResetTarget] = useState<any>(null);
  const [newPassword, setNewPassword] = useState('');

  const load = useCallback(async () => {
    try {
      const res = await apiFetch('/staff');
      setStaff(res || []);
    } catch (err: any) {
      toast.error(err.message);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const handleCreate = async () => {
    try {
      await apiFetch('/staff', {
        method: 'POST',
        body: JSON.stringify({ name, email, phone: phone || undefined, password, role }),
      });
      toast.success('Staff account created');
      setModalOpen(false);
      setName('');
      setEmail('');
      setPhone('');
      setPassword('');
      load();
    } catch (err: any) {
      toast.error(err.message);
    }
  };

  const toggleActive = async (u: any) => {
    try {
      await apiFetch(`/staff/${u.id}/status`, {
        method: 'PATCH',
        body: JSON.stringify({ isActive: !u.isActive }),
      });
      toast.success(`Account ${!u.isActive ? 'enabled' : 'disabled'}`);
      load();
    } catch (err: any) {
      toast.error(err.message);
    }
  };

  const handleResetPassword = async () => {
    if (!resetTarget) return;
    try {
      await apiFetch(`/staff/${resetTarget.id}/reset-password`, {
        method: 'POST',
        body: JSON.stringify({ newPassword }),
      });
      toast.success('Password reset successfully');
      setResetTarget(null);
      setNewPassword('');
    } catch (err: any) {
      toast.error(err.message);
    }
  };

  return (
    <AppShell
      requiredPermission="staff.manage"
      title="Staff Management"
      subtitle="Create cashier accounts, disable access, reset passwords & inspect cashier sales"
      headerActions={
        <Button size="sm" onClick={() => setModalOpen(true)}>
          <Plus className="h-4 w-4" />
          Add Staff Account
        </Button>
      }
    >
      <Card className="overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-[#EAD7C3] bg-[#F5E7D4]/75 text-xs uppercase text-[#8E1425]">
              <tr>
                <th className="px-4 py-3">Staff Member</th>
                <th className="px-4 py-3">Role</th>
                <th className="px-4 py-3 text-right">Orders Billed</th>
                <th className="px-4 py-3 text-right">Total Sales</th>
                <th className="px-4 py-3">Last Login</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#F5E7D4]">
              {staff.map((u) => (
                <tr key={u.id} className="hover:bg-[#FFF4E4]/50">
                  <td className="px-4 py-3">
                    <div className="font-bold text-[#8E1425]">{u.name}</div>
                    <div className="text-xs text-[#603C2D]">{u.email}</div>
                  </td>
                  <td className="px-4 py-3">
                    <Badge variant={u.role === 'OWNER' ? 'default' : 'beige'}>
                      <ShieldCheck className="h-3 w-3" />
                      {u.roleDisplayName}
                    </Badge>
                  </td>
                  <td className="px-4 py-3 text-right font-semibold tabular-nums">
                    {u.completedOrderCount}
                  </td>
                  <td className="px-4 py-3 text-right font-bold text-[#8E1425] tabular-nums">
                    {formatINRExact(u.totalSalesAmount)}
                  </td>
                  <td className="px-4 py-3 text-xs">{formatISTDateTime(u.lastLoginAt)}</td>
                  <td className="px-4 py-3">
                    <button type="button" onClick={() => toggleActive(u)}>
                      <Badge variant={u.isActive ? 'success' : 'danger'}>
                        {u.isActive ? 'Active' : 'Disabled'}
                      </Badge>
                    </button>
                  </td>
                  <td className="px-4 py-3 text-right">
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => setResetTarget(u)}
                    >
                      <KeyRound className="h-3.5 w-3.5" />
                      Reset Password
                    </Button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>

      <Dialog open={modalOpen} onOpenChange={setModalOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Create Staff Account</DialogTitle>
          </DialogHeader>
          <div className="space-y-3">
            <Label>Full Name</Label>
            <Input value={name} onChange={(e) => setName(e.target.value)} />
            <Label>Email</Label>
            <Input type="email" value={email} onChange={(e) => setEmail(e.target.value)} />
            <Label>Phone (Optional)</Label>
            <Input value={phone} onChange={(e) => setPhone(e.target.value)} />
            <Label>Role</Label>
            <select
              value={role}
              onChange={(e) => setRole(e.target.value as any)}
              className="h-10 w-full rounded-xl border border-[#DFC9B4] bg-white px-3 text-sm"
            >
              <option value="CASHIER">Cashier / Staff</option>
              <option value="OWNER">Owner / Admin</option>
            </select>
            <Label>Temporary Password (min 6 chars)</Label>
            <Input type="password" value={password} onChange={(e) => setPassword(e.target.value)} />
            <Button className="w-full" onClick={handleCreate}>Create Account</Button>
          </div>
        </DialogContent>
      </Dialog>

      <Dialog open={Boolean(resetTarget)} onOpenChange={(o) => !o && setResetTarget(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Reset Password — {resetTarget?.name}</DialogTitle>
          </DialogHeader>
          <div className="space-y-3">
            <Label>New Password (min 6 chars)</Label>
            <Input
              type="password"
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
            />
            <Button className="w-full" onClick={handleResetPassword}>Update Password</Button>
          </div>
        </DialogContent>
      </Dialog>
    </AppShell>
  );
}
