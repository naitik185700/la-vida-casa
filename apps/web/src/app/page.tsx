'use client';

import { useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { LoadingScreen } from '@/components/brand/LoadingScreen';
import { useAuth } from '@/lib/auth-context';

export default function HomePage() {
  const { user, loading, hasPermission } = useAuth();
  const router = useRouter();

  useEffect(() => {
    if (loading) return;
    if (!user) {
      router.replace('/login');
    } else if (hasPermission('dashboard.view')) {
      router.replace('/dashboard');
    } else {
      router.replace('/pos');
    }
  }, [user, loading, hasPermission, router]);

  return <LoadingScreen />;
}
