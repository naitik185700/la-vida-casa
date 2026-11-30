'use client';

import React, { useEffect, useState } from 'react';
import { Database, Save } from 'lucide-react';
import { toast } from 'sonner';
import { AppShell } from '@/components/layout/AppShell';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input, Label } from '@/components/ui/input';
import { apiFetch } from '@/lib/api';

export default function SettingsPage() {
  const [cafeName, setCafeName] = useState('');
  const [tagline, setTagline] = useState('');
  const [address, setAddress] = useState('');
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState('');
  const [gstin, setGstin] = useState('');
  const [gstEnabled, setGstEnabled] = useState(true);
  const [gstRate, setGstRate] = useState('5');
  const [taxMode, setTaxMode] = useState<'INCLUSIVE' | 'EXCLUSIVE'>('INCLUSIVE');
  const [invoicePrefix, setInvoicePrefix] = useState('LVC');
  const [receiptFooter, setReceiptFooter] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    apiFetch('/settings')
      .then((s) => {
        setCafeName(s.cafeName || 'LA VIDA CASA');
        setTagline(s.tagline || 'ESTD. 2026');
        setAddress(s.address || '');
        setPhone(s.phone || '');
        setEmail(s.email || '');
        setGstin(s.gstin || '');
        setGstEnabled(Boolean(s.gstEnabled));
        setGstRate(String(s.gstRate ?? 5));
        setTaxMode(s.taxMode || 'INCLUSIVE');
        setInvoicePrefix(s.invoicePrefix || 'LVC');
        setReceiptFooter(s.receiptFooter || '');
      })
      .catch((err) => toast.error(err.message));
  }, []);

  const handleSave = async () => {
    setSaving(true);
    try {
      await apiFetch('/settings', {
        method: 'PATCH',
        body: JSON.stringify({
          cafeName,
          tagline,
          address,
          phone,
          email,
          gstin: gstin || null,
          gstEnabled,
          gstRate: Number(gstRate),
          taxMode,
          invoicePrefix,
          receiptFooter,
        }),
      });
      toast.success('Cafe settings updated successfully');
    } catch (err: any) {
      toast.error(err.message);
    } finally {
      setSaving(false);
    }
  };

  return (
    <AppShell
      requiredPermission="settings.manage"
      title="Cafe Settings & GST"
      subtitle="Configure La Vida Casa receipt header, GST inclusive/exclusive rules, invoice numbering & backups"
    >
      <div className="grid grid-cols-1 gap-6 xl:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>Cafe Identity &amp; Receipt Details</CardTitle>
            <CardDescription>Printed on every 58mm/80mm thermal bill and A4 PDF invoice</CardDescription>
          </CardHeader>
          <CardContent className="space-y-3">
            <div>
              <Label>Cafe Name</Label>
              <Input value={cafeName} onChange={(e) => setCafeName(e.target.value)} className="mt-1" />
            </div>
            <div>
              <Label>Tagline</Label>
              <Input value={tagline} onChange={(e) => setTagline(e.target.value)} className="mt-1" />
            </div>
            <div>
              <Label>Address</Label>
              <Input value={address} onChange={(e) => setAddress(e.target.value)} className="mt-1" />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <Label>Phone</Label>
                <Input value={phone} onChange={(e) => setPhone(e.target.value)} className="mt-1" />
              </div>
              <div>
                <Label>Email</Label>
                <Input value={email} onChange={(e) => setEmail(e.target.value)} className="mt-1" />
              </div>
            </div>
            <div>
              <Label>Receipt Footer Message</Label>
              <Input value={receiptFooter} onChange={(e) => setReceiptFooter(e.target.value)} className="mt-1" />
            </div>
          </CardContent>
        </Card>

        <div className="space-y-6">
          <Card>
            <CardHeader>
              <CardTitle>Tax &amp; Invoice Configuration</CardTitle>
              <CardDescription>
                Control GST rate and whether menu prices include GST (Inclusive) or add GST at checkout (Exclusive)
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <div>
                <Label>GSTIN (Optional)</Label>
                <Input
                  value={gstin}
                  onChange={(e) => setGstin(e.target.value)}
                  placeholder="e.g., 27AABCU9603R1ZM"
                  className="mt-1"
                />
              </div>

              <label className="flex items-center gap-2 text-sm font-semibold text-[#603C2D]">
                <input
                  type="checkbox"
                  checked={gstEnabled}
                  onChange={(e) => setGstEnabled(e.target.checked)}
                  className="h-4 w-4 accent-[#8E1425]"
                />
                Enable GST calculation &amp; breakdown on bills
              </label>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <Label>Total GST Rate (%)</Label>
                  <Input
                    type="number"
                    min="0"
                    max="28"
                    step="0.5"
                    value={gstRate}
                    onChange={(e) => setGstRate(e.target.value)}
                    className="mt-1"
                  />
                </div>
                <div>
                  <Label>Pricing Tax Mode</Label>
                  <select
                    value={taxMode}
                    onChange={(e) => setTaxMode(e.target.value as any)}
                    className="mt-1 h-10 w-full rounded-xl border border-[#DFC9B4] bg-white px-3 text-sm"
                  >
                    <option value="INCLUSIVE">GST Included in Menu Prices</option>
                    <option value="EXCLUSIVE">Add GST on Top of Menu Prices</option>
                  </select>
                </div>
              </div>

              <div>
                <Label>Invoice Prefix</Label>
                <Input
                  value={invoicePrefix}
                  onChange={(e) => setInvoicePrefix(e.target.value)}
                  className="mt-1"
                />
              </div>

              <Button size="lg" className="w-full" disabled={saving} onClick={handleSave}>
                <Save className="h-4 w-4" />
                {saving ? 'Saving...' : 'Save Business Settings'}
              </Button>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2 text-base">
                <Database className="h-4 w-4" />
                PostgreSQL Database Backups
              </CardTitle>
              <CardDescription>
                Run regular local SQL snapshots into the <code>backups/</code> folder using{' '}
                <code>npm run db:backup</code>
              </CardDescription>
            </CardHeader>
          </Card>
        </div>
      </div>
    </AppShell>
  );
}
