'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { apiFetch } from '@/lib/api';
import { Bell, CheckCheck, Info, X } from 'lucide-react';

interface NotificationItem {
  id: string;
  title: string;
  body: string;
  channel?: string;
  readAt?: string | null;
  createdAt: string;
}

export function NotificationCenter({
  onStatusMessage,
}: {
  onStatusMessage?: (msg: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const [items, setItems] = useState<NotificationItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [permissionState, setPermissionState] = useState<string>('default');

  const triggerBtnRef = useRef<HTMLButtonElement | null>(null);
  const closeBtnRef = useRef<HTMLButtonElement | null>(null);

  const closeDrawer = useCallback(() => {
    setOpen(false);
    setTimeout(() => triggerBtnRef.current?.focus(), 0);
  }, []);

  async function loadNotifications() {
    setLoading(true);
    setError('');
    try {
      const res = await apiFetch<NotificationItem[] | { notifications: NotificationItem[] }>('/notifications');
      const list = Array.isArray(res) ? res : res?.notifications || [];
      setItems(list);
    } catch (err: any) {
      setError(err.message || 'Could not load notifications.');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    if (typeof window !== 'undefined' && 'Notification' in window) {
      setPermissionState(Notification.permission);
    }
    loadNotifications();
  }, []);

  useEffect(() => {
    if (!open) return;
    const t = setTimeout(() => closeBtnRef.current?.focus(), 0);
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        closeDrawer();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      clearTimeout(t);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [open, closeDrawer]);

  async function handleMarkRead(id: string) {
    try {
      await apiFetch(`/notifications/${id}/read`, { method: 'PATCH' });
      setItems((prev) =>
        prev.map((n) => (n.id === id ? { ...n, readAt: n.readAt || new Date().toISOString() } : n)),
      );
    } catch (err: any) {
      setError(err.message || 'Could not update notification.');
    }
  }

  async function handleEnableWebPush() {
    if (typeof window === 'undefined' || !('Notification' in window)) {
      onStatusMessage?.('Browser notifications are not supported on this device.');
      return;
    }
    try {
      const perm = await Notification.requestPermission();
      setPermissionState(perm);
      if (perm === 'granted') {
        const token = `webpush-${navigator.userAgent.slice(0, 24)}-${Date.now()}`;
        try {
          await apiFetch('/users/me/push-token', {
            method: 'POST',
            body: JSON.stringify({ token, platform: 'WEB_PUSH' }),
          });
        } catch {
          await apiFetch('/workers/me/push-token', {
            method: 'POST',
            body: JSON.stringify({ token, platform: 'WEB_PUSH' }),
          });
        }
        onStatusMessage?.('Browser notifications enabled for live shift updates.');
      } else {
        onStatusMessage?.('Browser notification permission was not granted. In-app & WhatsApp alerts remain active.');
      }
    } catch (err: any) {
      onStatusMessage?.(err.message || 'Unable to enable browser notifications.');
    }
  }

  const unreadCount = items.filter((n) => !n.readAt).length;

  return (
    <>
      <button
        ref={triggerBtnRef}
        type="button"
        onClick={() => {
          setOpen(true);
          loadNotifications();
        }}
        aria-label={`Notifications (${unreadCount} unread)`}
        className="relative min-h-[44px] min-w-[44px] px-3 rounded-full bg-light-background dark:bg-dark-surface-elevated border border-light-outline dark:border-dark-outline inline-flex items-center justify-center gap-1.5 text-xs font-semibold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-primary"
      >
        <Bell className="w-4 h-4" aria-hidden="true" />
        <span className="hidden sm:inline">Alerts</span>
        {unreadCount > 0 && (
          <span className="px-1.5 py-0.5 rounded-full bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary text-[11px] font-bold tabular-nums">
            {unreadCount}
          </span>
        )}
      </button>

      {open && (
        <div
          className="fixed inset-0 z-50 bg-black/50 flex justify-end"
          role="dialog"
          aria-modal="true"
          aria-labelledby="notifications-drawer-title"
        >
          <div className="w-full max-w-md h-full bg-light-surface dark:bg-dark-surface border-l border-light-outline dark:border-dark-outline flex flex-col">
            <div className="p-5 border-b border-light-outline dark:border-dark-outline flex items-center justify-between gap-3">
              <div>
                <h2 id="notifications-drawer-title" className="text-base font-bold">
                  Notification Center
                </h2>
                <p className="text-xs text-light-on-surface-variant dark:text-dark-on-surface-variant">
                  Where updates appear: In-App + Push + WhatsApp
                </p>
              </div>
              <button
                ref={closeBtnRef}
                type="button"
                onClick={closeDrawer}
                aria-label="Close notifications"
                className="min-h-[44px] min-w-[44px] rounded-full border border-light-outline dark:border-dark-outline flex items-center justify-center focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-primary"
              >
                <X className="w-4 h-4" aria-hidden="true" />
              </button>
            </div>

            <div className="p-4 border-b border-light-outline dark:border-dark-outline bg-light-background dark:bg-dark-surface-elevated space-y-2">
              <div className="flex items-start gap-2 text-xs text-light-on-surface-variant dark:text-dark-on-surface-variant">
                <Info className="w-4 h-4 text-light-primary dark:text-dark-primary shrink-0 mt-0.5" aria-hidden="true" />
                <span>
                  Critical shift confirmations, OTP alerts, and payout UTR notices are sent across In-App, Browser/Mobile Push, and WhatsApp.
                </span>
              </div>
              {permissionState !== 'granted' && (
                <button
                  type="button"
                  onClick={handleEnableWebPush}
                  className="w-full min-h-[44px] px-4 rounded-full bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary text-xs font-semibold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-primary"
                >
                  Enable Browser Push Alerts
                </button>
              )}
            </div>

            <div className="flex-1 overflow-y-auto p-4 space-y-3">
              {loading && (
                <p className="text-xs text-light-on-surface-variant dark:text-dark-on-surface-variant">
                  Loading alerts…
                </p>
              )}
              {error && (
                <div role="alert" className="p-3 rounded-xl bg-light-error-container dark:bg-dark-error-container text-light-on-error-container dark:text-dark-on-error-container text-xs flex items-center justify-between gap-2">
                  <span>{error}</span>
                  <button
                    type="button"
                    onClick={loadNotifications}
                    className="min-h-[44px] px-2 underline font-semibold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-primary rounded"
                  >
                    Retry
                  </button>
                </div>
              )}
              {!loading && !error && items.length === 0 && (
                <div className="text-xs text-light-on-surface-variant dark:text-dark-on-surface-variant py-8 text-center border border-dashed border-light-outline dark:border-dark-outline rounded-xl">
                  No notifications yet. Shift updates and payout receipts will appear here.
                </div>
              )}
              {items.map((item) => (
                <article
                  key={item.id}
                  className={`p-3.5 rounded-xl border ${
                    item.readAt
                      ? 'border-light-outline dark:border-dark-outline bg-light-background/50 dark:bg-dark-background/50'
                      : 'border-light-primary/50 dark:border-dark-primary/50 bg-light-primary-container/20 dark:bg-dark-primary-container/20'
                  } space-y-1.5`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <h3 className="text-xs font-semibold">{item.title}</h3>
                    {!item.readAt && (
                      <button
                        type="button"
                        onClick={() => handleMarkRead(item.id)}
                        className="min-h-[44px] px-3 rounded-full border border-light-outline dark:border-dark-outline text-[11px] font-medium inline-flex items-center gap-1 shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-primary"
                      >
                        <CheckCheck className="w-3 h-3" aria-hidden="true" /> Mark read
                      </button>
                    )}
                  </div>
                  <p className="text-xs text-light-on-surface-variant dark:text-dark-on-surface-variant">
                    {item.body}
                  </p>
                  <div className="text-[11px] text-light-on-surface-variant dark:text-dark-on-surface-variant flex justify-between">
                    <span>{item.channel || 'IN_APP'}</span>
                    <span>{new Date(item.createdAt).toLocaleString()}</span>
                  </div>
                </article>
              ))}
            </div>
          </div>
        </div>
      )}
    </>
  );
}
