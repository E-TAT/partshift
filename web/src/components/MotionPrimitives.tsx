'use client';

import React, { useEffect, useRef, useState } from 'react';
import { AlertCircle, CheckCircle2, Layers, Sparkles, X } from 'lucide-react';

export function usePrefersReducedMotion(): boolean {
  const [reduced, setReduced] = useState(false);

  useEffect(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return;
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    setReduced(mq.matches);
    const onChange = (e: MediaQueryListEvent) => setReduced(e.matches);
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, []);

  return reduced;
}

/**
 * 02 · Progress indicators: determinate step progress when count is known,
 * or animated indeterminate state when background work has unknown duration.
 */
export function StepProgressBar({
  currentStep,
  totalSteps,
  label,
  helperText,
  indeterminate = false,
}: {
  currentStep: number;
  totalSteps: number;
  label: string;
  helperText?: string;
  indeterminate?: boolean;
}) {
  const pct = indeterminate
    ? undefined
    : Math.min(100, Math.max(0, Math.round((currentStep / Math.max(1, totalSteps)) * 100)));

  return (
    <div className="space-y-1.5">
      <div className="flex items-center justify-between gap-2 text-[11px] font-semibold">
        <span className="text-light-on-surface dark:text-dark-on-surface">{label}</span>
        <span className="tabular-nums text-light-primary dark:text-dark-primary">
          {indeterminate ? 'Working…' : `Step ${currentStep} of ${totalSteps}`}
        </span>
      </div>
      <div
        role="progressbar"
        aria-label={label}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={pct}
        className="w-full h-1.5 rounded-full bg-light-surface-elevated dark:bg-dark-surface-elevated overflow-hidden"
      >
        {indeterminate ? (
          <div className="h-full w-2/5 rounded-full bg-light-primary dark:bg-dark-primary animate-pulse motion-reduce:animate-none" />
        ) : (
          <div
            className="h-full rounded-full bg-light-primary dark:bg-dark-primary transition-[width] duration-300 ease-out motion-reduce:transition-none"
            style={{ width: `${pct}%` }}
          />
        )}
      </div>
      {helperText && (
        <p className="text-[11px] text-light-on-surface-variant dark:text-dark-on-surface-variant">
          {helperText}
        </p>
      )}
    </div>
  );
}

/**
 * 04 · Input feedback: non-colour-dependent validation & helper feedback.
 */
export function FieldFeedback({
  id,
  error,
  success,
  hint,
}: {
  id?: string;
  error?: string;
  success?: string;
  hint?: string;
}) {
  if (error) {
    return (
      <p
        id={id}
        role="alert"
        className="mt-1.5 flex items-start gap-1.5 text-xs font-medium text-error dark:text-error-dark ps-shake motion-reduce:animate-none"
      >
        <AlertCircle className="w-3.5 h-3.5 shrink-0 mt-0.5" aria-hidden="true" />
        <span>{error}</span>
      </p>
    );
  }
  if (success) {
    return (
      <p
        id={id}
        className="mt-1.5 flex items-start gap-1.5 text-xs font-medium text-light-primary dark:text-dark-primary"
      >
        <CheckCircle2 className="w-3.5 h-3.5 shrink-0 mt-0.5" aria-hidden="true" />
        <span>{success}</span>
      </p>
    );
  }
  if (hint) {
    return (
      <p id={id} className="mt-1.5 text-[11px] text-light-on-surface-variant dark:text-dark-on-surface-variant">
        {hint}
      </p>
    );
  }
  return null;
}

/**
 * 06 · Swipe actions: touch-friendly horizontal swipe reveal with touch-pan-y
 * preservation and an always-visible accessible button fallback.
 */
export function SwipeActionRow({
  children,
  actionLabel,
  onAction,
  actionTone = 'primary',
  disabled = false,
}: {
  children: React.ReactNode;
  actionLabel: string;
  onAction: () => void;
  actionTone?: 'primary' | 'danger';
  disabled?: boolean;
}) {
  const startXRef = useRef<number | null>(null);
  const [offsetX, setOffsetX] = useState(0);
  const [swiping, setSwiping] = useState(false);

  const REVEAL_WIDTH = 96;
  const TRIGGER_THRESHOLD = 64;

  function onPointerDown(e: React.PointerEvent<HTMLDivElement>) {
    if (disabled || e.pointerType === 'mouse') return;
    startXRef.current = e.clientX;
    setSwiping(true);
  }

  function onPointerMove(e: React.PointerEvent<HTMLDivElement>) {
    if (!swiping || startXRef.current === null) return;
    const dx = e.clientX - startXRef.current;
    if (dx < 0) {
      setOffsetX(Math.max(-REVEAL_WIDTH, dx));
    } else {
      setOffsetX(Math.min(16, dx * 0.25));
    }
  }

  function onPointerEnd() {
    if (!swiping) return;
    setSwiping(false);
    startXRef.current = null;
    if (offsetX <= -TRIGGER_THRESHOLD && !disabled) {
      setOffsetX(0);
      onAction();
    } else {
      setOffsetX(0);
    }
  }

  const toneClasses =
    actionTone === 'danger'
      ? 'bg-light-error-container dark:bg-dark-error-container text-light-on-error-container dark:text-dark-on-error-container'
      : 'bg-light-primary-container dark:bg-dark-primary-container text-light-on-primary-container dark:text-dark-on-primary-container';

  return (
    <div className="relative overflow-hidden rounded-xl">
      <div
        aria-hidden="true"
        className={`absolute inset-y-0 right-0 flex items-center justify-end px-4 text-xs font-bold ${toneClasses}`}
        style={{ width: REVEAL_WIDTH }}
      >
        {actionLabel}
      </div>
      <div
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerEnd}
        onPointerCancel={onPointerEnd}
        style={{ transform: offsetX !== 0 ? `translateX(${offsetX}px)` : undefined }}
        className="relative touch-pan-y transition-transform duration-150 ease-out motion-reduce:transition-none"
      >
        {children}
      </div>
    </div>
  );
}

/**
 * 07 · Hold to confirm: press-and-hold gesture with progress bar & early-release cancel,
 * plus standard confirmation dialog when clicked/activated via keyboard or screen reader.
 */
export function HoldToConfirmButton({
  label,
  holdingLabel = 'Keep holding…',
  dialogTitle,
  dialogDescription,
  confirmLabel = 'Confirm',
  onConfirm,
  disabled = false,
  className = '',
}: {
  label: string;
  holdingLabel?: string;
  dialogTitle: string;
  dialogDescription: string;
  confirmLabel?: string;
  onConfirm: () => Promise<void> | void;
  disabled?: boolean;
  className?: string;
}) {
  const [progress, setProgress] = useState(0);
  const [holding, setHolding] = useState(false);
  const [statusNote, setStatusNote] = useState('');
  const [dialogOpen, setDialogOpen] = useState(false);

  const timerRef = useRef<number | null>(null);
  const startedAtRef = useRef<number>(0);
  const completedHoldRef = useRef(false);
  const suppressNextClickRef = useRef(false);
  const cancelBtnRef = useRef<HTMLButtonElement | null>(null);
  const triggerRef = useRef<HTMLButtonElement | null>(null);

  const HOLD_MS = 1000;

  function clearTimer() {
    if (timerRef.current !== null) {
      window.clearInterval(timerRef.current);
      timerRef.current = null;
    }
  }

  useEffect(() => {
    return () => clearTimer();
  }, []);

  useEffect(() => {
    if (!dialogOpen) return;
    const focusTimer = setTimeout(() => cancelBtnRef.current?.focus(), 0);
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        setDialogOpen(false);
        setTimeout(() => triggerRef.current?.focus(), 0);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => {
      clearTimeout(focusTimer);
      window.removeEventListener('keydown', onKey);
    };
  }, [dialogOpen]);

  function startHold(e: React.PointerEvent<HTMLButtonElement>) {
    if (disabled || e.button !== 0) return;
    clearTimer();
    completedHoldRef.current = false;
    startedAtRef.current = Date.now();
    setHolding(true);
    setStatusNote('');
    setProgress(5);

    timerRef.current = window.setInterval(() => {
      const elapsed = Date.now() - startedAtRef.current;
      const pct = Math.min(100, Math.round((elapsed / HOLD_MS) * 100));
      setProgress(pct);
      if (pct >= 100) {
        clearTimer();
        completedHoldRef.current = true;
        suppressNextClickRef.current = true;
        setHolding(false);
        setProgress(0);
        void onConfirm();
      }
    }, 32);
  }

  function releaseHold() {
    if (!holding) return;
    const elapsed = Date.now() - startedAtRef.current;
    clearTimer();
    setHolding(false);
    setProgress(0);
    if (!completedHoldRef.current) {
      if (elapsed >= 180) {
        suppressNextClickRef.current = true;
        setStatusNote('Released early — action cancelled.');
      }
    }
  }

  return (
    <>
      <div className="inline-flex flex-col items-start gap-1">
        <button
          ref={triggerRef}
          type="button"
          disabled={disabled}
          onPointerDown={startHold}
          onPointerUp={releaseHold}
          onPointerLeave={releaseHold}
          onPointerCancel={releaseHold}
          onClick={() => {
            if (suppressNextClickRef.current) {
              suppressNextClickRef.current = false;
              return;
            }
            if (!disabled) {
              setDialogOpen(true);
            }
          }}
          aria-label={`${label}. Hold for 1 second or press Enter for confirmation dialog.`}
          className={`relative overflow-hidden select-none min-h-[44px] px-4 rounded-full border border-error/40 text-error dark:text-error-dark text-xs font-semibold hover:bg-light-error-container/50 dark:hover:bg-dark-error-container/50 disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-primary ${className}`}
        >
          {progress > 0 && (
            <span
              aria-hidden="true"
              className="absolute inset-y-0 left-0 bg-error/20 dark:bg-error-dark/25 transition-[width] duration-75 motion-reduce:transition-none"
              style={{ width: `${progress}%` }}
            />
          )}
          <span className="relative z-10">{holding ? holdingLabel : label}</span>
        </button>
        {statusNote && (
          <span role="status" aria-live="polite" className="text-[11px] text-light-on-surface-variant dark:text-dark-on-surface-variant">
            {statusNote}
          </span>
        )}
      </div>

      {dialogOpen && (
        <div
          className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4"
          role="alertdialog"
          aria-modal="true"
          aria-labelledby="hold-confirm-dialog-title"
          aria-describedby="hold-confirm-dialog-desc"
        >
          <div className="max-w-md w-full rounded-2xl bg-light-surface dark:bg-dark-surface border border-light-outline dark:border-dark-outline p-6 space-y-4 shadow-xl ps-fade-up motion-reduce:animate-none">
            <h3 id="hold-confirm-dialog-title" className="text-base font-bold tracking-[-0.015em]">
              {dialogTitle}
            </h3>
            <p
              id="hold-confirm-dialog-desc"
              className="text-xs text-light-on-surface-variant dark:text-dark-on-surface-variant leading-relaxed"
            >
              {dialogDescription}
            </p>
            <div className="flex flex-wrap justify-end gap-2 pt-1">
              <button
                ref={cancelBtnRef}
                type="button"
                onClick={() => {
                  setDialogOpen(false);
                  setTimeout(() => triggerRef.current?.focus(), 0);
                }}
                className="min-h-[44px] px-4 rounded-full border border-light-outline dark:border-dark-outline text-xs font-semibold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-primary"
              >
                Keep Application
              </button>
              <button
                type="button"
                onClick={() => {
                  setDialogOpen(false);
                  void onConfirm();
                }}
                className="min-h-[44px] px-5 rounded-full bg-error text-on-error text-xs font-semibold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-primary"
              >
                {confirmLabel}
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}

/**
 * 08 · Floating toolbar: compact safe-area contextual toolbar for multi-selection actions.
 */
export function FloatingToolbar({
  count,
  selectedLabel = 'selected',
  primaryLabel,
  onPrimary,
  onClear,
  busy = false,
}: {
  count: number;
  selectedLabel?: string;
  primaryLabel: string;
  onPrimary: () => void;
  onClear: () => void;
  busy?: boolean;
}) {
  if (count <= 0) return null;

  return (
    <div
      role="region"
      aria-label="Bulk selection actions"
      className="sticky bottom-3 z-30 mx-auto w-full max-w-md px-3 pb-[env(safe-area-inset-bottom)] ps-fade-up motion-reduce:animate-none"
    >
      <div className="rounded-full bg-[#18181B] dark:bg-dark-surface-elevated text-white border border-white/15 shadow-lg px-4 py-2 flex items-center justify-between gap-3">
        <span className="text-xs font-bold tabular-nums pl-1">
          {count} {selectedLabel}
        </span>
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            disabled={busy}
            onClick={onPrimary}
            className="min-h-[44px] px-4 rounded-full bg-[#35B87F] text-[#101112] text-xs font-bold hover:opacity-90 disabled:opacity-60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white"
          >
            {busy ? 'Applying…' : primaryLabel}
          </button>
          <button
            type="button"
            onClick={onClear}
            aria-label="Clear selection"
            className="min-h-[44px] min-w-[44px] rounded-full hover:bg-white/10 flex items-center justify-center focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white"
          >
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>
      </div>
    </div>
  );
}

/**
 * 10 · Multi-selection stacking: visual stacked cards + live count + clear control.
 */
export function SelectionStackSummary({
  count,
  previewTitles,
  onClear,
}: {
  count: number;
  previewTitles: string[];
  onClear: () => void;
}) {
  if (count <= 0) return null;

  return (
    <div
      role="status"
      aria-live="polite"
      className="rounded-2xl bg-light-surface-elevated dark:bg-dark-surface-elevated border border-light-outline dark:border-dark-outline p-3.5 space-y-2.5 ps-fade-up motion-reduce:animate-none"
    >
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <div className="relative flex items-center" aria-hidden="true">
            {Array.from({ length: Math.min(3, count) }).map((_, i) => (
              <span
                key={i}
                style={{ marginLeft: i === 0 ? 0 : -10, zIndex: 3 - i }}
                className="w-6 h-6 rounded-lg bg-light-surface dark:bg-dark-surface border border-light-primary/60 dark:border-dark-primary/60 shadow-sm flex items-center justify-center"
              >
                <Layers className="w-3 h-3 text-light-primary dark:text-dark-primary" />
              </span>
            ))}
          </div>
          <div>
            <p className="text-xs font-bold tabular-nums">{count} item{count === 1 ? '' : 's'} stacked</p>
            <p className="text-[11px] text-light-on-surface-variant dark:text-dark-on-surface-variant truncate max-w-[200px]">
              {previewTitles.slice(0, 2).join(', ')}
              {count > 2 ? ` +${count - 2} more` : ''}
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={onClear}
          className="min-h-[44px] px-3 rounded-full border border-light-outline dark:border-dark-outline text-xs font-semibold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-primary"
        >
          Clear
        </button>
      </div>
    </div>
  );
}

const PARTICLE_ANGLES = [0, 36, 72, 108, 144, 180, 216, 252, 288, 324];

/**
 * 09 · Particle feedback: restrained accent milestone celebration paired with confirmation copy,
 * automatically suppressed under prefers-reduced-motion.
 */
export function MilestoneBurst({
  milestone,
  onDismiss,
}: {
  milestone: { id: string; title: string; detail: string } | null;
  onDismiss: () => void;
}) {
  const reducedMotion = usePrefersReducedMotion();
  if (!milestone) return null;

  return (
    <div
      key={milestone.id}
      role="status"
      aria-live="polite"
      className="relative overflow-hidden rounded-2xl bg-light-primary-container dark:bg-dark-primary-container text-light-on-primary-container dark:text-dark-on-primary-container border border-light-primary/30 p-4 flex items-center justify-between gap-3 ps-fade-up motion-reduce:animate-none"
    >
      {!reducedMotion && (
        <div className="pointer-events-none absolute left-7 top-1/2 -translate-y-1/2" aria-hidden="true">
          {PARTICLE_ANGLES.map((deg, idx) => (
            <span
              key={deg}
              className="ps-particle-dot"
              style={
                {
                  '--ps-angle': `${deg}deg`,
                  '--ps-dist': `${idx % 2 === 0 ? 34 : 24}px`,
                } as React.CSSProperties
              }
            />
          ))}
        </div>
      )}
      <div className="flex items-center gap-3 relative z-10">
        <div className="w-9 h-9 rounded-full bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary flex items-center justify-center shrink-0">
          <Sparkles className="w-4 h-4" aria-hidden="true" />
        </div>
        <div>
          <p className="text-xs font-bold">{milestone.title}</p>
          <p className="text-[11px] opacity-90">{milestone.detail}</p>
        </div>
      </div>
      <button
        type="button"
        onClick={onDismiss}
        aria-label="Dismiss milestone notice"
        className="relative z-10 min-h-[44px] px-3 rounded-full text-xs font-semibold hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-primary"
      >
        Done
      </button>
    </div>
  );
}

export function triggerMilestoneOnce(key: string): boolean {
  if (typeof window === 'undefined') return false;
  try {
    const storageKey = `ps_milestone_${key}`;
    if (localStorage.getItem(storageKey)) return false;
    localStorage.setItem(storageKey, String(Date.now()));
    return true;
  } catch {
    return false;
  }
}
