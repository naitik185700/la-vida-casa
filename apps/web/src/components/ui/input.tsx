import * as React from 'react';
import { cn } from '@/lib/utils';

export const Input = React.forwardRef<
  HTMLInputElement,
  React.InputHTMLAttributes<HTMLInputElement>
>(({ className, type, ...props }, ref) => {
  return (
    <input
      type={type}
      className={cn(
        'flex h-10 w-full rounded-xl border border-[#DFC9B4] bg-white px-3 py-2 text-sm text-[#3E2419] placeholder:text-[#603C2D]/45 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#8E1425] disabled:cursor-not-allowed disabled:opacity-50',
        className,
      )}
      ref={ref}
      {...props}
    />
  );
});
Input.displayName = 'Input';

export function Label({
  className,
  ...props
}: React.LabelHTMLAttributes<HTMLLabelElement>) {
  return (
    <label
      className={cn('text-xs font-semibold uppercase tracking-wide text-[#603C2D]', className)}
      {...props}
    />
  );
}

export function Badge({
  className,
  variant = 'default',
  ...props
}: React.HTMLAttributes<HTMLSpanElement> & {
  variant?: 'default' | 'beige' | 'pink' | 'success' | 'warning' | 'danger';
}) {
  const styles: Record<string, string> = {
    default: 'bg-[#8E1425]/10 text-[#8E1425] border-[#8E1425]/25',
    beige: 'bg-[#F5E7D4] text-[#603C2D] border-[#DFC9B4]',
    pink: 'bg-[#E9A0A0]/30 text-[#68101D] border-[#E9A0A0]',
    success: 'bg-emerald-50 text-emerald-700 border-emerald-200',
    warning: 'bg-amber-50 text-amber-800 border-amber-200',
    danger: 'bg-red-50 text-red-700 border-red-200',
  };
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-xs font-semibold',
        styles[variant],
        className,
      )}
      {...props}
    />
  );
}
