'use client';

import React, { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { zodResolver } from '@hookform/resolvers/zod';
import { Coffee, Lock, Mail } from 'lucide-react';
import { useForm } from 'react-hook-form';
import { toast } from 'sonner';
import { z } from 'zod';
import { BrandLogo } from '@/components/brand/BrandLogo';
import { CozyCatDoodle, FloralCornerAccent } from '@/components/brand/CozyDecorations';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Input, Label } from '@/components/ui/input';
import { useAuth } from '@/lib/auth-context';

const loginSchema = z.object({
  email: z.string().email('Enter a valid email address'),
  password: z.string().min(4, 'Password must be at least 4 characters'),
});

type LoginFormValues = z.infer<typeof loginSchema>;

export default function LoginPage() {
  const { user, login } = useAuth();
  const router = useRouter();
  const [submitting, setSubmitting] = useState(false);

  const form = useForm<LoginFormValues>({
    resolver: zodResolver(loginSchema),
    defaultValues: { email: '', password: '' },
  });

  useEffect(() => {
    if (user) {
      router.replace(user.permissions.includes('dashboard.view') ? '/dashboard' : '/pos');
    }
  }, [user, router]);

  const onSubmit = async (values: LoginFormValues) => {
    setSubmitting(true);
    try {
      const loggedIn = await login(values.email, values.password);
      toast.success(`Welcome back, ${loggedIn.name}!`);
      router.replace(
        loggedIn.permissions.includes('dashboard.view') ? '/dashboard' : '/pos',
      );
    } catch (err: any) {
      toast.error(err.message || 'Login failed');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="relative flex min-h-screen items-center justify-center overflow-hidden bg-gradient-to-br from-[#FFF4E4] via-[#F5E7D4] to-[#E9A0A0]/30 p-4">
      {/* Subtle decorative corner flourishes */}
      <FloralCornerAccent className="pointer-events-none absolute right-6 top-6 h-28 w-28 opacity-75" />
      <FloralCornerAccent className="pointer-events-none absolute bottom-6 left-6 h-28 w-28 rotate-180 opacity-60" />

      <Card className="relative w-full max-w-md overflow-hidden border-[#EAD7C3] bg-white/95 shadow-2xl">
        <div className="bg-gradient-to-b from-[#8E1425] to-[#68101D] px-6 py-8 text-center text-white">
          <div className="mx-auto inline-flex rounded-full bg-[#FFF4E4] p-1.5 shadow-lg">
            <BrandLogo size={104} />
          </div>
          <h1 className="mt-4 font-display text-3xl font-bold tracking-wide text-[#FFF4E4]">
            LA VIDA CASA
          </h1>
          <p className="mt-1 text-xs font-semibold tracking-[0.24em] text-[#E9A0A0]">
            ESTD. 2026 • CAFE POS &amp; SALES
          </p>
        </div>

        <CardContent className="p-6 pt-6">
          <div className="mb-5 flex items-center justify-between rounded-2xl bg-[#FFF4E4] px-4 py-3">
            <div>
              <p className="text-sm font-bold text-[#8E1425]">Sign In to Counter</p>
              <p className="text-xs text-[#603C2D]/80">Owner &amp; Cashier portal</p>
            </div>
            <CozyCatDoodle className="h-11 w-11" />
          </div>

          <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-4">
            <div className="space-y-1.5">
              <Label htmlFor="email">Email Address</Label>
              <div className="relative">
                <Mail className="absolute left-3 top-3 h-4 w-4 text-[#603C2D]/60" />
                <Input
                  id="email"
                  type="email"
                  placeholder="yashveerog@lavidacasa.in"
                  className="pl-9"
                  {...form.register('email')}
                />
              </div>
              {form.formState.errors.email && (
                <p className="text-xs text-red-600">{form.formState.errors.email.message}</p>
              )}
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="password">Password</Label>
              <div className="relative">
                <Lock className="absolute left-3 top-3 h-4 w-4 text-[#603C2D]/60" />
                <Input
                  id="password"
                  type="password"
                  placeholder="Enter your password"
                  className="pl-9"
                  {...form.register('password')}
                />
              </div>
              {form.formState.errors.password && (
                <p className="text-xs text-red-600">{form.formState.errors.password.message}</p>
              )}
            </div>

            <Button type="submit" size="lg" className="w-full" disabled={submitting}>
              <Coffee className="h-4 w-4" />
              {submitting ? 'Brewing session...' : 'Sign In'}
            </Button>
          </form>

          <p className="mt-5 text-center text-xs text-[#603C2D]/75">
            Single-location Cafe POS &amp; Analytics • La Vida Casa 2026
          </p>
        </CardContent>
      </Card>
    </div>
  );
}
