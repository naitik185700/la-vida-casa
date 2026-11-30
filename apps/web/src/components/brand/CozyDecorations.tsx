import React from 'react';

export function CozyCatDoodle({ className = 'w-16 h-16' }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 120 120"
      fill="none"
      className={className}
      aria-hidden="true"
    >
      {/* Cute black-and-white sleeping cat illustration */}
      <path
        d="M28 72C28 50 45 38 64 38C83 38 96 52 96 72C96 86 85 95 62 95C39 95 28 86 28 72Z"
        fill="#FFFFFF"
        stroke="#2B1B16"
        strokeWidth="3"
      />
      <path
        d="M39 46L33 24L52 38M83 46L89 24L70 38"
        fill="#FFFFFF"
        stroke="#2B1B16"
        strokeWidth="3"
        strokeLinejoin="round"
      />
      <path d="M47 62C50 65 55 65 57 62" stroke="#2B1B16" strokeWidth="2.8" strokeLinecap="round" />
      <path d="M68 62C71 65 76 65 78 62" stroke="#2B1B16" strokeWidth="2.8" strokeLinecap="round" />
      <circle cx="62.5" cy="69" r="2.2" fill="#2B1B16" />
      <path d="M58 74C60 76 65 76 67 74" stroke="#2B1B16" strokeWidth="2.4" strokeLinecap="round" />
      {/* Whiskers */}
      <path d="M22 65H37M21 72H37M87 65H102M87 72H103" stroke="#2B1B16" strokeWidth="2" strokeLinecap="round" />
      {/* Blush pink cheeks */}
      <circle cx="44" cy="70" r="4" fill="#E9A0A0" opacity="0.6" />
      <circle cx="81" cy="70" r="4" fill="#E9A0A0" opacity="0.6" />
      {/* Curled tail */}
      <path
        d="M95 78C107 78 110 64 102 58"
        stroke="#2B1B16"
        strokeWidth="3"
        strokeLinecap="round"
      />
    </svg>
  );
}

export function FloralCornerAccent({ className = 'w-20 h-20' }: { className?: string }) {
  return (
    <svg viewBox="0 0 100 100" fill="none" className={className} aria-hidden="true">
      <circle cx="72" cy="28" r="7" fill="#E9A0A0" opacity="0.55" />
      <circle cx="84" cy="36" r="6" fill="#E9A0A0" opacity="0.45" />
      <circle cx="62" cy="36" r="6" fill="#E9A0A0" opacity="0.45" />
      <circle cx="73" cy="44" r="6" fill="#E9A0A0" opacity="0.45" />
      <circle cx="73" cy="35" r="4" fill="#8E1425" opacity="0.7" />
      <path d="M44 16C54 24 62 30 68 34" stroke="#603C2D" strokeWidth="1.8" strokeLinecap="round" opacity="0.35" />
      <ellipse cx="48" cy="24" rx="6" ry="3" transform="rotate(-20 48 24)" fill="#603C2D" opacity="0.2" />
      <ellipse cx="86" cy="56" rx="5" ry="2.5" transform="rotate(35 86 56)" fill="#603C2D" opacity="0.2" />
    </svg>
  );
}
