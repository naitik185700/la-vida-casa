import React from 'react';
import { cn } from '@/lib/utils';

export function BrandLogo({
  size = 48,
  className,
}: {
  size?: number;
  className?: string;
}) {
  return (
    <img
      src="/brand/logo-circle.png"
      alt="La Vida Casa Logo"
      width={size}
      height={size}
      style={{ width: size, height: size }}
      className={cn(
        'aspect-square shrink-0 rounded-full object-contain shadow-sm ring-1 ring-[#8E1425]/15',
        className,
      )}
    />
  );
}
