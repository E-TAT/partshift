'use client';

import { useEffect, useState } from 'react';
import { Monitor, Moon, Sun } from 'lucide-react';

export type ThemeMode = 'light' | 'dark' | 'system';

const STORAGE_KEY = 'partshift-theme';

function applyTheme(mode: ThemeMode) {
  if (typeof window === 'undefined') return;
  const prefersDark = window.matchMedia('(prefers-color-scheme: dark)').matches;
  const isDark = mode === 'dark' || (mode === 'system' && prefersDark);
  document.documentElement.classList.toggle('dark', isDark);
  document.documentElement.dataset.themeMode = mode;
}

export function ThemeToggle({ compact = false }: { compact?: boolean }) {
  const [mode, setMode] = useState<ThemeMode>('system');

  useEffect(() => {
    try {
      const saved = (localStorage.getItem(STORAGE_KEY) as ThemeMode) || 'system';
      setMode(saved);
      applyTheme(saved);
    } catch {
      // Ignore storage failures
    }

    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    const onChange = () => {
      try {
        const current = (localStorage.getItem(STORAGE_KEY) as ThemeMode) || 'system';
        if (current === 'system') applyTheme('system');
      } catch {
        // ignore
      }
    };
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, []);

  function cycleTheme() {
    const order: ThemeMode[] = ['light', 'dark', 'system'];
    const next = order[(order.indexOf(mode) + 1) % order.length];
    setMode(next);
    try {
      localStorage.setItem(STORAGE_KEY, next);
    } catch {
      // ignore
    }
    applyTheme(next);
  }

  const label =
    mode === 'light'
      ? 'Theme: Light (switch to Dark)'
      : mode === 'dark'
        ? 'Theme: Dark (switch to System)'
        : 'Theme: System (switch to Light)';

  return (
    <button
      type="button"
      onClick={cycleTheme}
      aria-label={label}
      title={label}
      className="min-h-[44px] min-w-[44px] px-3 rounded-full bg-light-background dark:bg-dark-surface-elevated border border-light-outline dark:border-dark-outline inline-flex items-center justify-center gap-1.5 text-xs font-medium text-light-on-surface dark:text-dark-on-surface focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-primary dark:focus-visible:ring-dark-primary"
    >
      {mode === 'light' && <Sun className="w-4 h-4" aria-hidden="true" />}
      {mode === 'dark' && <Moon className="w-4 h-4" aria-hidden="true" />}
      {mode === 'system' && <Monitor className="w-4 h-4" aria-hidden="true" />}
      {!compact && <span className="capitalize">{mode}</span>}
    </button>
  );
}
