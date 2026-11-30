'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { CheckCircle2, ChefHat, Clock, Flame, RefreshCw } from 'lucide-react';
import { toast } from 'sonner';
import { AppShell } from '@/components/layout/AppShell';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/input';
import { apiFetch } from '@/lib/api';
import { formatISTDateTime } from '@/lib/utils';

export default function KitchenPage() {
  const [tickets, setTickets] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [showCompleted, setShowCompleted] = useState(false);

  const loadTickets = useCallback(async () => {
    try {
      const res = await apiFetch(`/kitchen/tickets?includeCompleted=${showCompleted}`);
      setTickets(res || []);
    } catch (err: any) {
      toast.error(err.message || 'Failed to load kitchen display');
    } finally {
      setLoading(false);
    }
  }, [showCompleted]);

  useEffect(() => {
    loadTickets();
    const timer = setInterval(loadTickets, 5000);
    return () => clearInterval(timer);
  }, [loadTickets]);

  const updateTicket = async (ticketId: string, status: string) => {
    try {
      await apiFetch(`/kitchen/tickets/${ticketId}/status`, {
        method: 'PATCH',
        body: JSON.stringify({ status }),
      });
      toast.success(`Ticket moved to ${status}`);
      loadTickets();
    } catch (err: any) {
      toast.error(err.message);
    }
  };

  return (
    <AppShell
      requiredPermission="kitchen.manage"
      title="Kitchen Display System (KDS)"
      subtitle="Live preparation queue • Auto-refreshes every 5 seconds"
      headerActions={
        <div className="flex items-center gap-2">
          <Button
            size="sm"
            variant={showCompleted ? 'default' : 'outline'}
            onClick={() => setShowCompleted((v) => !v)}
          >
            {showCompleted ? 'Showing Completed' : 'Show Completed'}
          </Button>
          <Button size="sm" variant="outline" onClick={loadTickets}>
            <RefreshCw className="h-3.5 w-3.5" />
            Refresh
          </Button>
        </div>
      }
    >
      {loading ? (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
          {Array.from({ length: 3 }).map((_, i) => (
            <div key={i} className="h-56 animate-pulse rounded-2xl bg-[#F5E7D4]" />
          ))}
        </div>
      ) : tickets.length === 0 ? (
        <Card className="p-12 text-center">
          <ChefHat className="mx-auto mb-3 h-10 w-10 text-[#8E1425]/45" />
          <p className="font-display text-xl font-bold text-[#8E1425]">
            Kitchen queue is clear
          </p>
          <p className="mt-1 text-sm text-[#603C2D]">
            New orders from POS will appear here automatically.
          </p>
        </Card>
      ) : (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
          {tickets.map((t) => {
            const ord = t.order;
            return (
              <Card
                key={t.id}
                className="flex flex-col justify-between border-2 border-[#EAD7C3] bg-white"
              >
                <div>
                  <CardHeader className="border-b border-[#F5E7D4] bg-[#FFF4E4]/65 pb-3">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <CardTitle className="text-base">{ord.orderNumber}</CardTitle>
                        <p className="text-xs font-semibold text-[#603C2D]">
                          {t.ticketNumber} • {ord.orderType.replace('_', ' ')}
                          {ord.tableNumber ? ` (Table ${ord.tableNumber})` : ''}
                        </p>
                      </div>
                      <Badge
                        variant={
                          t.status === 'READY'
                            ? 'success'
                            : t.status === 'PREPARING'
                              ? 'warning'
                              : 'pink'
                        }
                      >
                        {t.status}
                      </Badge>
                    </div>
                    <div className="flex items-center gap-1 pt-1 text-[11px] text-[#603C2D]/75">
                      <Clock className="h-3 w-3" />
                      {formatISTDateTime(ord.createdAt)}
                    </div>
                  </CardHeader>

                  <CardContent className="space-y-3 pt-4">
                    <div className="space-y-2">
                      {ord.items.map((item: any) => (
                        <div
                          key={item.id}
                          className="rounded-xl border border-[#F5E7D4] bg-[#FFF4E4]/40 px-3 py-2"
                        >
                          <div className="flex items-center justify-between">
                            <span className="font-bold text-[#3E2419]">
                              {item.quantity}× {item.productName}
                            </span>
                            {item.variantName && (
                              <Badge variant="beige" className="text-[10px]">
                                {item.variantName}
                              </Badge>
                            )}
                          </div>
                          {item.instructions && (
                            <p className="mt-1 text-xs font-medium text-[#8E1425]">
                              Note: {item.instructions}
                            </p>
                          )}
                        </div>
                      ))}
                    </div>

                    {ord.notes && (
                      <div className="rounded-xl bg-[#E9A0A0]/25 px-3 py-2 text-xs font-semibold text-[#68101D]">
                        Order Instructions: {ord.notes}
                      </div>
                    )}
                  </CardContent>
                </div>

                <div className="border-t border-[#F5E7D4] p-4 pt-3">
                  <div className="grid grid-cols-2 gap-2">
                    {t.status === 'NEW' && (
                      <Button
                        size="sm"
                        className="col-span-2"
                        onClick={() => updateTicket(t.id, 'ACCEPTED')}
                      >
                        Accept Order
                      </Button>
                    )}
                    {(t.status === 'NEW' || t.status === 'ACCEPTED') && (
                      <Button
                        size="sm"
                        variant="pink"
                        className="col-span-2"
                        onClick={() => updateTicket(t.id, 'PREPARING')}
                      >
                        <Flame className="h-3.5 w-3.5" />
                        Start Preparing
                      </Button>
                    )}
                    {t.status === 'PREPARING' && (
                      <Button
                        size="sm"
                        className="col-span-2 bg-amber-600 hover:bg-amber-700"
                        onClick={() => updateTicket(t.id, 'READY')}
                      >
                        Mark Ready
                      </Button>
                    )}
                    {t.status !== 'COMPLETED' && (
                      <Button
                        size="sm"
                        variant="secondary"
                        className="col-span-2"
                        onClick={() => updateTicket(t.id, 'COMPLETED')}
                      >
                        <CheckCircle2 className="h-3.5 w-3.5" />
                        Complete Order
                      </Button>
                    )}
                  </div>
                </div>
              </Card>
            );
          })}
        </div>
      )}
    </AppShell>
  );
}
