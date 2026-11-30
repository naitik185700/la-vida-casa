import React from 'react';
import { BrandLogo } from './BrandLogo';

export function LoadingScreen({ message = 'Brewing something cozy at La Vida Casa...' }: { message?: string }) {
  return (
    <div className="flex min-h-screen flex-col items-center justify-center bg-[#FFF4E4] px-4">
      <div className="relative flex flex-col items-center rounded-3xl border border-[#EAD7C3] bg-white/85 px-10 py-10 shadow-cozy">
        <div className="animate-pulse">
          <BrandLogo size={108} />
        </div>
        <h2 className="mt-5 font-display text-2xl font-bold text-[#8E1425]">LA VIDA CASA</h2>
        <p className="mt-1 text-xs font-semibold tracking-[0.22em] text-[#603C2D]">ESTD. 2026</p>
        <p className="mt-4 text-sm text-[#603C2D]/80">{message}</p>
      </div>
    </div>
  );
}
