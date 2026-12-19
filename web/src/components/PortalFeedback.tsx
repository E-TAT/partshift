'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { getPortalHome, logout } from '@/lib/api';
import { AlertTriangle, Lock, RefreshCw, ShieldAlert, Wifi, WifiOff } from 'lucide-react';

export function useOnlineStatus(): boolean {
  const [online, setOnline] = useState(true);

  useEffect(() => {
    setOnline(typeof navigator !== 'undefined' ? navigator.onLine : true);
    const goOnline = () => setOnline(true);
    const goOffline = () => setOnline(false);
    window.addEventListener('online', goOnline);
    window.addEventListener('offline', goOffline);
    return () => {
      window.removeEventListener('online', goOnline);
      window.removeEventListener('offline', goOffline);
    };
  }, []);

  return online;
}

export function OfflineBanner({ onRetry }: { onRetry?: () => void }) {
  const online = useOnlineStatus();
  if (online) return null;

  return (
    <div
      role="alert"
      className="bg-light-warning-container dark:bg-dark-warning-container text-light-on-warning-container dark:text-dark-on-warning-container px-4 py-3 text-xs font-medium flex flex-wrap items-center justify-between gap-3 border-b border-warning/40"
    >
      <div className="flex items-center gap-2">
        <WifiOff className="w-4 h-4 shrink-0" aria-hidden="true" />
        <span>
          You appear to be offline. Changes and live updates will resume once your internet connection is restored.
        </span>
      </div>
      {onRetry && (
        <button
          type="button"
          onClick={onRetry}
          className="min-h-[44px] px-3.5 rounded-full bg-light-surface dark:bg-dark-surface border border-light-outline dark:border-dark-outline text-xs font-semibold inline-flex items-center gap-1.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-primary"
        >
          <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" /> Retry
        </button>
      )}
    </div>
  );
}

export function RealtimeStatusBadge({
  status,
  onReconnect,
}: {
  status: 'connected' | 'reconnecting' | 'disconnected';
  onReconnect?: () => void;
}) {
  const label =
    status === 'connected'
      ? 'Live updates connected'
      : status === 'reconnecting'
        ? 'Reconnecting live updates…'
        : 'Live updates paused';
  const dotClass =
    status === 'connected'
      ? 'bg-success'
      : status === 'reconnecting'
        ? 'bg-warning'
        : 'bg-error';

  if (status === 'disconnected' && onReconnect) {
    return (
      <button
        type="button"
        onClick={onReconnect}
        aria-live="polite"
        className="min-h-[44px] inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-light-warning-container dark:bg-dark-warning-container text-light-on-warning-container dark:text-dark-on-warning-container border border-warning/40 text-xs font-semibold hover:opacity-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-primary"
      >
        <span className={`w-2 h-2 rounded-full ${dotClass}`} aria-hidden="true" />
        <RefreshCw className="w-3 h-3" aria-hidden="true" />
        <span>Live updates paused — Reconnect</span>
      </button>
    );
  }

  return (
    <span
      role="status"
      aria-live="polite"
      className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-light-background dark:bg-dark-surface-elevated border border-light-outline dark:border-dark-outline text-[11px] font-medium text-light-on-surface-variant dark:text-dark-on-surface-variant"
    >
      <span className={`w-2 h-2 rounded-full ${dotClass}`} aria-hidden="true" />
      {status === 'connected' ? <Wifi className="w-3 h-3" aria-hidden="true" /> : null}
      <span>{label}</span>
    </span>
  );
}

export function SessionVerifyErrorCard({
  message,
  onRetry,
  retrying = false,
}: {
  message?: string;
  onRetry: () => void;
  retrying?: boolean;
}) {
  return (
    <main className="min-h-screen flex items-center justify-center p-6 bg-light-background dark:bg-dark-background text-light-on-background dark:text-dark-on-background">
      <div
        role="alert"
        className="max-w-md w-full rounded-2xl bg-light-surface dark:bg-dark-surface border border-light-outline dark:border-dark-outline p-7 space-y-5 shadow-sm"
      >
        <div className="w-12 h-12 rounded-2xl bg-light-warning-container dark:bg-dark-warning-container text-light-on-warning-container dark:text-dark-on-warning-container flex items-center justify-center">
          <AlertTriangle className="w-6 h-6" aria-hidden="true" />
        </div>
        <div className="space-y-2">
          <h1 className="text-xl font-bold tracking-[-0.02em]">
            Unable to verify your session right now
          </h1>
          <p className="text-sm text-light-on-surface-variant dark:text-dark-on-surface-variant leading-relaxed">
            {message ||
              'PartShift servers could not be reached or returned a temporary error. Your session has not been cleared.'}
          </p>
        </div>
        <button
          type="button"
          disabled={retrying}
          onClick={onRetry}
          className="w-full min-h-[44px] px-5 rounded-full bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary text-sm font-semibold inline-flex items-center justify-center gap-2 disabled:opacity-60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-primary"
        >
          <RefreshCw className="w-4 h-4" aria-hidden="true" />
          {retrying ? 'Retrying…' : 'Retry'}
        </button>
      </div>
    </main>
  );
}

export function AccessDeniedScreen({
  expectedRole,
  actualRole,
  onSignedOut,
}: {
  expectedRole: 'WORKER' | 'BUSINESS' | 'ADMIN';
  actualRole?: string;
  onSignedOut: () => void;
}) {
  const portalHref = getPortalHome(actualRole);
  const portalLabel =
    actualRole === 'ADMIN'
      ? 'Open Admin Ops Console'
      : actualRole === 'BUSINESS'
        ? 'Open Business Dashboard'
        : 'Open Worker Portal';

  return (
    <main className="min-h-screen flex items-center justify-center p-6 bg-light-background dark:bg-dark-background text-light-on-background dark:text-dark-on-background">
      <div className="max-w-md w-full rounded-2xl bg-light-surface dark:bg-dark-surface border border-light-outline dark:border-dark-outline p-7 space-y-5 shadow-sm">
        <div className="w-12 h-12 rounded-2xl bg-light-error-container dark:bg-dark-error-container text-light-on-error-container dark:text-dark-on-error-container flex items-center justify-center">
          <ShieldAlert className="w-6 h-6" aria-hidden="true" />
        </div>
        <div className="space-y-2">
          <h1 className="text-xl font-bold tracking-[-0.02em]">Access Denied</h1>
          <p className="text-sm text-light-on-surface-variant dark:text-dark-on-surface-variant leading-relaxed">
            This area requires a <strong>{expectedRole}</strong> account. You are currently signed in as{' '}
            <strong>{actualRole || 'another role'}</strong>.
          </p>
        </div>
        <div className="flex flex-col sm:flex-row gap-2.5">
          {actualRole && (
            <Link
              href={portalHref}
              className="flex-1 min-h-[44px] px-4 rounded-full bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary text-sm font-semibold inline-flex items-center justify-center focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-primary"
            >
              {portalLabel}
            </Link>
          )}
          <button
            type="button"
            onClick={async () => {
              await logout();
              onSignedOut();
            }}
            className="min-h-[44px] px-4 rounded-full border border-light-outline dark:border-dark-outline text-sm font-semibold hover:bg-light-surface-elevated dark:hover:bg-dark-surface-elevated focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-primary"
          >
            Sign Out &amp; Switch Account
          </button>
        </div>
      </div>
    </main>
  );
}

export function SessionExpiredBanner({
  role,
  nextPath,
}: {
  role: 'WORKER' | 'BUSINESS' | 'ADMIN';
  nextPath: string;
}) {
  const loginHref =
    role === 'ADMIN'
      ? `/admin-login?expired=1&next=${encodeURIComponent(nextPath)}`
      : `/?role=${role}&expired=1&next=${encodeURIComponent(nextPath)}`;

  return (
    <div
      role="alert"
      className="rounded-2xl bg-light-error-container dark:bg-dark-error-container text-light-on-error-container dark:text-dark-on-error-container border border-error/30 p-5 flex flex-wrap items-center justify-between gap-4"
    >
      <div className="flex items-start gap-3">
        <Lock className="w-5 h-5 mt-0.5 shrink-0" aria-hidden="true" />
        <div className="space-y-1">
          <h2 className="font-bold text-sm">Your session has expired</h2>
          <p className="text-xs opacity-90">
            For your security, please sign in again. You will return directly to this screen after verifying your OTP.
          </p>
        </div>
      </div>
      <Link
        href={loginHref}
        className="min-h-[44px] px-5 rounded-full bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary text-xs font-semibold inline-flex items-center justify-center focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-primary"
      >
        Sign In Again
      </Link>
    </div>
  );
}

export function SectionErrorCard({
  title,
  message,
  onRetry,
}: {
  title: string;
  message: string;
  onRetry: () => void;
}) {
  return (
    <div
      role="alert"
      className="rounded-2xl bg-light-surface dark:bg-dark-surface border border-error/40 p-5 flex flex-wrap items-center justify-between gap-4"
    >
      <div className="flex items-start gap-3">
        <AlertTriangle className="w-5 h-5 text-error dark:text-error-dark shrink-0 mt-0.5" aria-hidden="true" />
        <div className="space-y-1">
          <h3 className="font-semibold text-sm">{title}</h3>
          <p className="text-xs text-error dark:text-error-dark">{message}</p>
        </div>
      </div>
      <button
        type="button"
        onClick={onRetry}
        className="min-h-[44px] px-4 rounded-full border border-light-outline dark:border-dark-outline text-xs font-semibold inline-flex items-center gap-1.5 hover:bg-light-surface-elevated dark:hover:bg-dark-surface-elevated focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-primary"
      >
        <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" /> Retry
      </button>
    </div>
  );
}

export function ShiftCardSkeleton({ count = 3 }: { count?: number }) {
  return (
    <div className="space-y-3 ps-fade-up motion-reduce:animate-none" aria-busy="true" aria-label="Loading content">
      {Array.from({ length: count }).map((_, idx) => (
        <div
          key={idx}
          className="h-[104px] rounded-2xl bg-light-surface dark:bg-dark-surface border border-light-outline dark:border-dark-outline p-5 flex items-center justify-between gap-4 animate-pulse motion-reduce:animate-none"
        >
          <div className="space-y-2.5 flex-1">
            <div className="h-4 w-2/3 rounded bg-light-surface-elevated dark:bg-dark-surface-elevated" />
            <div className="h-3 w-1/2 rounded bg-light-surface-elevated dark:bg-dark-surface-elevated" />
          </div>
          <div className="h-9 w-24 rounded-full bg-light-surface-elevated dark:bg-dark-surface-elevated shrink-0" />
        </div>
      ))}
    </div>
  );
}

/**
 * 11 · Empty-state transition: clearly distinguishes first-use, filtered zero results,
 * and cleared lists with specific copy and one actionable next step.
 */
export function EmptyStatePanel({
  title,
  description,
  actionLabel,
  onAction,
  kind = 'first-use',
}: {
  title: string;
  description: string;
  actionLabel?: string;
  onAction?: () => void;
  kind?: 'first-use' | 'no-results' | 'cleared';
}) {
  return (
    <div
      role="status"
      aria-live="polite"
      className="rounded-2xl bg-light-surface dark:bg-dark-surface border border-dashed border-light-outline dark:border-dark-outline p-8 text-center space-y-3 ps-fade-up motion-reduce:animate-none"
    >
      <p className="text-[11px] font-bold uppercase tracking-wider text-light-primary dark:text-dark-primary">
        {kind === 'no-results'
          ? 'No Matching Results'
          : kind === 'cleared'
            ? 'All Caught Up'
            : 'Ready to Start'}
      </p>
      <p className="text-sm font-semibold text-light-on-surface dark:text-dark-on-surface">{title}</p>
      <p className="text-xs text-light-on-surface-variant dark:text-dark-on-surface-variant max-w-md mx-auto">
        {description}
      </p>
      {actionLabel && onAction && (
        <button
          type="button"
          onClick={onAction}
          className="min-h-[44px] px-5 rounded-full bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary text-xs font-semibold hover:opacity-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-primary"
        >
          {actionLabel}
        </button>
      )}
    </div>
  );
}
