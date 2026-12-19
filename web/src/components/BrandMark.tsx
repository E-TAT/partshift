'use client';

import React from 'react';

interface BrandLogoProps {
  variant?: 'symbol' | 'lockup';
  size?: 'sm' | 'md' | 'lg';
  badge?: boolean;
  suffix?: string;
  className?: string;
}

const ICON_SIZES = {
  sm: 28,
  md: 32,
  lg: 40,
};

export function BrandLogo({
  variant = 'lockup',
  size = 'md',
  badge = false,
  suffix,
  className = '',
}: BrandLogoProps) {
  const px = ICON_SIZES[size];
  const src = badge ? '/brand/partshift-mark-dark.png' : '/brand/partshift-mark.png';

  const symbolEl = (
    <span
      className={`inline-flex items-center justify-center shrink-0 overflow-hidden ${
        badge
          ? 'rounded-lg bg-[#292C30] ring-1 ring-black/10 dark:ring-white/10'
          : 'rounded-lg'
      }`}
      style={{ width: px, height: px }}
    >
      <img
        src={src}
        alt={variant === 'symbol' ? 'PARTSHIFT' : ''}
        aria-hidden={variant === 'lockup'}
        width={px}
        height={px}
        className="w-full h-full object-contain select-none"
      />
    </span>
  );

  if (variant === 'symbol') {
    return <span className={`inline-flex items-center ${className}`}>{symbolEl}</span>;
  }

  const textSize =
    size === 'lg' ? 'text-lg' : size === 'sm' ? 'text-sm' : 'text-base';

  return (
    <span className={`inline-flex items-center gap-2.5 shrink-0 ${className}`}>
      {symbolEl}
      <span className={`font-extrabold tracking-[-0.02em] text-light-on-surface dark:text-dark-on-surface ${textSize}`}>
        PARTSHIFT{suffix ? <span className="font-semibold text-light-primary dark:text-dark-primary ml-1">{suffix}</span> : null}
      </span>
    </span>
  );
}

export function BrandLoadingScreen({ label = 'Loading your workspace…' }: { label?: string }) {
  return (
    <div
      role="status"
      aria-live="polite"
      className="min-h-screen flex flex-col items-center justify-center gap-4 p-6 bg-light-background dark:bg-dark-background text-light-on-background dark:text-dark-on-background"
    >
      <div className="w-14 h-14 rounded-2xl bg-[#292C30] border border-light-outline/40 dark:border-dark-outline flex items-center justify-center shadow-sm">
        <img
          src="/brand/partshift-mark.png"
          alt="PARTSHIFT"
          width={38}
          height={38}
          className="w-9 h-9 object-contain"
        />
      </div>
      <div className="text-center space-y-1.5">
        <p className="text-sm font-extrabold tracking-[-0.02em]">PARTSHIFT</p>
        <p className="text-xs font-medium text-light-on-surface-variant dark:text-dark-on-surface-variant">
          {label}
        </p>
      </div>
      <div className="w-36 h-1.5 rounded-full bg-light-surface-elevated dark:bg-dark-surface-elevated overflow-hidden">
        <div className="h-full w-1/2 rounded-full bg-light-primary dark:bg-dark-primary animate-pulse motion-reduce:animate-none" />
      </div>
    </div>
  );
}
