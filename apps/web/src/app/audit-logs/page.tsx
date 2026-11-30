'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { RefreshCw, ScrollText } from 'lucide-react';
import { toast } from 'sonner';
import { AppShell } from '@/components/layout/AppShell';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Badge, Input } from '@/components/ui/input';
import { apiFetch } from '@/lib/api';
import { formatISTDateTime } from '@/lib/utils';

export default function AuditLogsPage() {
  const [logs, setLogs] = useState<any[]>([]);
  const [action, setAction] = useState('');
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const qs = new URLSearchParams({ limit: '50' });
      if (action.trim()) qs.set('action', action.trim());
      const res = await apiFetch(`/audit-logs?${qs.toString()}`);
      setLogs(res.items || []);
    } catch (err: any) {
      toast.error(err.message);
    } finally {
      setLoading(false);
    }
  }, [action]);

  useEffect(() => {
    load();
  }, [load]);

  return (
    <AppShell
      requiredPermission="audit.view"
      title="Audit Logs"
      subtitle="Immutable trail of logins, orders, payments, cancellations, refunds, menu edits & settings"
      headerActions={
        <Button size="sm" variant="outline" onClick={load}>
          <RefreshCw className="h-3.5 w-3.5" />
          Refresh
        </Button>
      }
    >
      <Card className="mb-5 p-4">
        <Input
          value={action}
          onChange={(e) => setAction(e.target.value)}
          placeholder="Filter by action (e.g., ORDER_CREATED, AUTH_LOGIN, MENU_PRODUCT)..."
          className="max-w-md"
        />
      </Card>

      <Card className="overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-[#EAD7C3] bg-[#F5E7D4]/75 text-xs uppercase text-[#8E1425]">
              <tr>
                <th className="px-4 py-3">Timestamp (IST)</th>
                <th className="px-4 py-3">User</th>
                <th className="px-4 py-3">Action</th>
                <th className="px-4 py-3">Entity</th>
                <th className="px-4 py-3">Details</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#F5E7D4]">
              {loading ? (
                <tr>
                  <td colSpan={5} className="px-4 py-10 text-center text-[#603C2D]">
                    Loading audit logs...
                  </td>
                </tr>
              ) : logs.length === 0 ? (
                <tr>
                  <td colSpan={5} className="px-4 py-10 text-center text-[#603C2D]">
                    <ScrollText className="mx-auto mb-2 h-8 w-8 text-[#8E1425]/40" />
                    No audit entries found.
                  </td>
                </tr>
              ) : (
                logs.map((l) => (
                  <tr key={l.id} className="hover:bg-[#FFF4E4]/50">
                    <td className="px-4 py-3 text-xs">{formatISTDateTime(l.createdAt)}</td>
                    <td className="px-4 py-3 text-xs font-semibold">
                      {l.user?.name || 'System'}
                    </td>
                    <td className="px-4 py-3">
                      <Badge variant="beige">{l.action}</Badge>
                    </td>
                    <td className="px-4 py-3 text-xs">
                      {l.entityType} {l.entityId ? `(${l.entityId.slice(0, 8)}...)` : ''}
                    </td>
                    <td className="max-w-md truncate px-4 py-3 font-mono text-[11px] text-[#603C2D]">
                      {l.details ? JSON.stringify(l.details) : '-'}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </Card>
    </AppShell>
  );
}
