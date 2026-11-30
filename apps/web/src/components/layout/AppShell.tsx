'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import {
  BarChart3,
  Boxes,
  CalendarDays,
  CalendarRange,
  ChefHat,
  Coffee,
  Download,
  FileSpreadsheet,
  LayoutDashboard,
  LogOut,
  Menu,
  PackageSearch,
  Receipt,
  ScrollText,
  Settings,
  ShoppingBag,
  TrendingUp,
  UserCheck,
  Users,
  Wallet,
  Wifi,
  WifiOff,
  X,
} from 'lucide-react';
import { useAuth } from '@/lib/auth-context';
import { cn } from '@/lib/utils';
import { BrandLogo } from '../brand/BrandLogo';
import { CozyCatDoodle } from '../brand/CozyDecorations';
import { LoadingScreen } from '../brand/LoadingScreen';
import { Badge } from '../ui/input';

interface NavItem {
  label: string;
  href: string;
  icon: React.ComponentType<{ className?: string }>;
  permission?: string;
}

const NAV_ITEMS: NavItem[] = [
  { label: 'Dashboard', href: '/dashboard', icon: LayoutDashboard, permission: 'dashboard.view' },
  { label: 'POS / New Order', href: '/pos', icon: Coffee, permission: 'pos.use' },
  { label: 'Orders', href: '/orders', icon: ShoppingBag, permission: 'orders.view' },
  { label: 'Kitchen Display', href: '/kitchen', icon: ChefHat, permission: 'kitchen.manage' },
  { label: 'Billing & Invoices', href: '/invoices', icon: Receipt, permission: 'orders.view' },
  { label: 'Menu Management', href: '/menu', icon: PackageSearch, permission: 'menu.manage' },
  { label: 'Item-wise Sales', href: '/item-sales', icon: TrendingUp, permission: 'analytics.view' },
  { label: 'Sales Analytics', href: '/analytics', icon: BarChart3, permission: 'analytics.view' },
  { label: 'Daily Reports', href: '/reports/daily', icon: CalendarDays, permission: 'analytics.view' },
  { label: 'Monthly Reports', href: '/reports/monthly', icon: CalendarRange, permission: 'analytics.view' },
  { label: 'Inventory', href: '/inventory', icon: Boxes, permission: 'inventory.manage' },
  { label: 'Expenses', href: '/expenses', icon: Wallet, permission: 'expenses.manage' },
  { label: 'Customers', href: '/customers', icon: Users, permission: 'customers.manage' },
  { label: 'Staff Management', href: '/staff', icon: UserCheck, permission: 'staff.manage' },
  { label: 'Export Centre', href: '/exports', icon: FileSpreadsheet, permission: 'exports.run' },
  { label: 'Settings', href: '/settings', icon: Settings, permission: 'settings.manage' },
  { label: 'Audit Logs', href: '/audit-logs', icon: ScrollText, permission: 'audit.view' },
];

export function AppShell({
  children,
  requiredPermission,
  title,
  subtitle,
  headerActions,
}: {
  children: React.ReactNode;
  requiredPermission?: string;
  title?: string;
  subtitle?: string;
  headerActions?: React.ReactNode;
}) {
  const { user, loading, logout, hasPermission } = useAuth();
  const pathname = usePathname();
  const router = useRouter();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [isOnline, setIsOnline] = useState(true);

  useEffect(() => {
    setIsOnline(typeof navigator !== 'undefined' ? navigator.onLine : true);
    const onOnline = () => setIsOnline(true);
    const onOffline = () => setIsOnline(false);
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
    };
  }, []);

  useEffect(() => {
    if (!loading && !user) {
      router.replace('/login');
    } else if (!loading && user && requiredPermission && !hasPermission(requiredPermission)) {
      router.replace(hasPermission('dashboard.view') ? '/dashboard' : '/pos');
    }
  }, [loading, user, requiredPermission, hasPermission, router]);

  if (loading || !user) {
    return <LoadingScreen />;
  }

  if (requiredPermission && !hasPermission(requiredPermission)) {
    return <LoadingScreen message="Redirecting to your workspace..." />;
  }

  const visibleNav = NAV_ITEMS.filter(
    (item) => !item.permission || hasPermission(item.permission),
  );

  const SidebarBody = () => (
    <div className="flex h-full flex-col bg-[#FFF4E4] border-r border-[#EAD7C3]">
      <div className="flex items-center gap-3 border-b border-[#EAD7C3] bg-gradient-to-br from-[#FFF4E4] to-[#F5E7D4] px-4 py-4">
        <BrandLogo size={52} />
        <div className="min-w-0">
          <h1 className="font-display text-lg font-bold leading-tight text-[#8E1425]">
            LA VIDA CASA
          </h1>
          <p className="text-[10px] font-semibold tracking-[0.2em] text-[#603C2D]">
            ESTD. 2026
          </p>
        </div>
      </div>

      <nav className="flex-1 space-y-1 overflow-y-auto px-3 py-3">
        {visibleNav.map((item) => {
          const active =
            pathname === item.href ||
            (item.href !== '/' && pathname.startsWith(`${item.href}/`));
          const Icon = item.icon;
          return (
            <Link
              key={item.href}
              href={item.href}
              onClick={() => setMobileOpen(false)}
              className={cn(
                'flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium transition-all',
                active
                  ? 'bg-[#8E1425] text-white shadow-card'
                  : 'text-[#603C2D] hover:bg-[#F5E7D4] hover:text-[#8E1425]',
              )}
            >
              <Icon className="h-4 w-4 shrink-0" />
              <span className="truncate">{item.label}</span>
            </Link>
          );
        })}
      </nav>

      <div className="border-t border-[#EAD7C3] bg-[#F5E7D4]/60 p-3">
        <div className="mb-2 flex items-center justify-between gap-2 rounded-xl bg-white/80 px-3 py-2">
          <div className="min-w-0">
            <p className="truncate text-xs font-bold text-[#8E1425]">{user.name}</p>
            <p className="truncate text-[11px] text-[#603C2D]">{user.roleDisplayName}</p>
          </div>
          <CozyCatDoodle className="h-9 w-9 shrink-0" />
        </div>
        <button
          type="button"
          onClick={logout}
          className="flex w-full items-center justify-center gap-2 rounded-xl border border-[#DFC9B4] bg-white px-3 py-2 text-xs font-semibold text-[#8E1425] transition hover:bg-[#8E1425] hover:text-white"
        >
          <LogOut className="h-3.5 w-3.5" />
          Sign Out
        </button>
      </div>
    </div>
  );

  return (
    <div className="flex min-h-screen bg-[#FFF4E4] text-[#3E2419]">
      {/* Desktop Sidebar */}
      <aside className="no-print hidden w-64 shrink-0 lg:block">
        <div className="sticky top-0 h-screen">
          <SidebarBody />
        </div>
      </aside>

      {/* Mobile/Tablet Drawer */}
      {mobileOpen && (
        <div className="no-print fixed inset-0 z-50 flex lg:hidden">
          <div
            className="fixed inset-0 bg-[#3E2419]/40 backdrop-blur-sm"
            onClick={() => setMobileOpen(false)}
          />
          <div className="relative z-10 w-72 max-w-[85vw]">
            <button
              type="button"
              onClick={() => setMobileOpen(false)}
              className="absolute right-3 top-4 z-20 rounded-full bg-white p-1.5 text-[#8E1425] shadow"
              aria-label="Close navigation"
            >
              <X className="h-4 w-4" />
            </button>
            <SidebarBody />
          </div>
        </div>
      )}

      {/* Main Content */}
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="no-print sticky top-0 z-30 flex flex-wrap items-center justify-between gap-3 border-b border-[#EAD7C3] bg-[#FFF4E4]/95 px-4 py-3 backdrop-blur-md lg:px-6">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => setMobileOpen(true)}
              className="rounded-xl border border-[#DFC9B4] bg-white p-2 text-[#8E1425] lg:hidden"
              aria-label="Open menu"
            >
              <Menu className="h-5 w-5" />
            </button>
            <div>
              {title && (
                <h2 className="font-display text-xl font-bold text-[#8E1425] sm:text-2xl">
                  {title}
                </h2>
              )}
              {subtitle && <p className="text-xs text-[#603C2D]/80">{subtitle}</p>}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <Badge variant={isOnline ? 'success' : 'warning'}>
              {isOnline ? <Wifi className="h-3 w-3" /> : <WifiOff className="h-3 w-3" />}
              {isOnline ? 'Online' : 'Offline Queue'}
            </Badge>
            {headerActions}
            {pathname !== '/pos' && hasPermission('pos.use') && (
              <Link
                href="/pos"
                className="inline-flex items-center gap-1.5 rounded-xl bg-[#8E1425] px-3.5 py-2 text-xs font-semibold text-white shadow-card hover:bg-[#68101D]"
              >
                <Coffee className="h-3.5 w-3.5" />
                POS Billing
              </Link>
            )}
          </div>
        </header>

        <main className="flex-1 p-4 lg:p-6">{children}</main>
      </div>
    </div>
  );
}
