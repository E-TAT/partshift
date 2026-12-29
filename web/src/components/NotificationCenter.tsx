'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { apiFetch } from '@/lib/api';
import { Bell, CheckCheck, Info, ListChecks, X } from 'lucide-react';
import { BrandLogo } from '@/components/BrandMark';
import { EmptyStatePanel, ShiftCardSkeleton } from '@/components/PortalFeedback';
import {
  FloatingToolbar,
  SelectionStackSummary,
  SwipeActionRow,
} from '@/components/MotionPrimitives';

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

  // 08 / 10 · Multi-selection stacking + floating toolbar for batch mark-read
  const [selectionMode, setSelectionMode] = useState(false);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [batchBusy, setBatchBusy] = useState(false);
  const [undoBanner, setUndoBanner] = useState<{ id: string; title: string } | null>(null);

  const triggerBtnRef = useRef<HTMLButtonElement | null>(null);
  const dialogRef = useRef<HTMLDialogElement | null>(null);
  const closeBtnRef = useRef<HTMLButtonElement | null>(null);

  const closeDrawer = useCallback(() => {
    setOpen(false);
    setSelectionMode(false);
    setSelectedIds([]);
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
    const dialog = dialogRef.current;
    if (!dialog) return;
    const previousOverflow = document.body.style.overflow;
    dialog.showModal();
    document.body.style.overflow = 'hidden';
    closeBtnRef.current?.focus();
    return () => {
      dialog.close();
      document.body.style.overflow = previousOverflow;
    };
  }, [open]);

  async function handleMarkRead(id: string) {
    const target = items.find((n) => n.id === id);
    try {
      await apiFetch(`/notifications/${id}/read`, { method: 'PATCH' });
      setItems((prev) =>
        prev.map((n) => (n.id === id ? { ...n, readAt: n.readAt || new Date().toISOString() } : n)),
      );
      setSelectedIds((prev) => prev.filter((x) => x !== id));
      if (target && !target.readAt) {
        setUndoBanner({ id, title: target.title });
      }
    } catch (err: any) {
      setError(err.message || 'Could not update notification.');
    }
  }

  async function handleBatchMarkRead() {
    if (selectedIds.length === 0 || batchBusy) return;
    setBatchBusy(true);
    setError('');
    const results = await Promise.allSettled(
      selectedIds.map((id) => apiFetch(`/notifications/${id}/read`, { method: 'PATCH' })),
    );
    const succeeded = selectedIds.filter((_, i) => results[i].status === 'fulfilled');
    const failedCount = selectedIds.length - succeeded.length;

    if (succeeded.length > 0) {
      const nowIso = new Date().toISOString();
      setItems((prev) =>
        prev.map((n) => (succeeded.includes(n.id) ? { ...n, readAt: n.readAt || nowIso } : n)),
      );
      onStatusMessage?.(`Marked ${succeeded.length} notification${succeeded.length === 1 ? '' : 's'} as read.`);
    }
    if (failedCount > 0) {
      setError(`${failedCount} notification(s) could not be updated. Please retry.`);
    }
    setSelectedIds([]);
    setSelectionMode(false);
    setBatchBusy(false);
  }

  function toggleSelect(id: string) {
    setSelectedIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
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

  const unreadItems = items.filter((n) => !n.readAt);
  const unreadCount = unreadItems.length;
  const selectedTitles = items.filter((n) => selectedIds.includes(n.id)).map((n) => n.title);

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

      {open && createPortal(
        <dialog
          ref={dialogRef}
          aria-labelledby="notifications-drawer-title"
          onCancel={closeDrawer}
          onClick={(event) => {
            if (event.target === event.currentTarget) closeDrawer();
          }}
          className="fixed inset-0 m-0 h-dvh max-h-none w-full max-w-none overflow-hidden border-0 bg-transparent p-0 text-light-on-background dark:text-dark-on-background backdrop:bg-black/50"
        >
          <div className="ml-auto flex h-full w-full max-w-md flex-col bg-light-surface dark:bg-dark-surface border-l border-light-outline dark:border-dark-outline shadow-xl">
            <div className="shrink-0 px-4 py-3 border-b border-light-outline dark:border-dark-outline flex items-center justify-between gap-2">
              <div className="flex min-w-0 items-center gap-2">
                <span className="hidden sm:block"><BrandLogo variant="symbol" size="sm" /></span>
                <h2 id="notifications-drawer-title" className="text-base font-bold leading-tight">
                  Notification Center
                </h2>
              </div>
              <div className="flex shrink-0 items-center gap-1.5">
                {unreadItems.length > 0 && (
                  <button
                    type="button"
                    onClick={() => {
                      setSelectionMode((prev) => !prev);
                      setSelectedIds([]);
                    }}
                    aria-pressed={selectionMode}
                    className={`min-h-[44px] px-3 rounded-full border text-xs font-semibold inline-flex items-center gap-1 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-primary ${
                      selectionMode
                        ? 'bg-light-primary-container dark:bg-dark-primary-container border-light-primary text-light-on-primary-container dark:text-dark-on-primary-container'
                        : 'border-light-outline dark:border-dark-outline'
                    }`}
                  >
                    <ListChecks className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>{selectionMode ? 'Done' : 'Select'}</span>
                  </button>
                )}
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
            </div>

            <div className="min-h-0 flex-1 overflow-y-auto ps-drawer-scroll [overflow-wrap:anywhere]">
              <div className="p-4 border-b border-light-outline dark:border-dark-outline bg-light-background dark:bg-dark-surface-elevated space-y-2">
                <div className="flex items-start gap-2 text-xs text-light-on-surface-variant dark:text-dark-on-surface-variant">
                  <Info className="w-4 h-4 text-light-primary dark:text-dark-primary shrink-0 mt-0.5" aria-hidden="true" />
                  <span>
                    Swipe left on an unread alert or tap Mark Read.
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

              <div className="p-4 space-y-3">
                {undoBanner && (
                  <div
                    role="status"
                    aria-live="polite"
                    className="p-3 rounded-xl bg-light-surface-elevated dark:bg-dark-surface-elevated border border-light-outline dark:border-dark-outline text-xs flex items-center justify-between gap-2 ps-fade-up motion-reduce:animate-none"
                  >
                    <span className="truncate">Marked &ldquo;{undoBanner.title}&rdquo; as read.</span>
                    <button
                      type="button"
                      onClick={() => setUndoBanner(null)}
                      className="min-h-[36px] px-2.5 text-light-primary dark:text-dark-primary font-semibold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-primary rounded"
                    >
                      Dismiss
                    </button>
                  </div>
                )}

                <SelectionStackSummary
                  count={selectedIds.length}
                  previewTitles={selectedTitles}
                  onClear={() => setSelectedIds([])}
                />

                {/* 03 · Skeleton transition preserving existing alerts during background refresh */}
                {loading && items.length === 0 && <ShiftCardSkeleton count={3} />}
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
                  <EmptyStatePanel
                    kind="cleared"
                    title="No notifications yet"
                    description="You're caught up. Shift invites, KYC review updates, and UPI payout UTR notices will appear here."
                    actionLabel="Refresh Alerts"
                    onAction={loadNotifications}
                  />
                )}

                {items.map((item) => {
                  const isSelected = selectedIds.includes(item.id);
                  const rowContent = (
                    <article
                      className={`p-3.5 rounded-xl border transition-colors ${
                        item.readAt
                          ? 'bg-light-background dark:bg-dark-background border-light-outline dark:border-dark-outline opacity-80'
                          : isSelected
                            ? 'bg-light-primary-container/25 dark:bg-dark-primary-container/25 border-light-primary dark:border-dark-primary'
                            : 'bg-light-surface dark:bg-dark-surface border-light-primary/40 dark:border-dark-primary/40'
                      }`}
                    >
                      <div className="flex items-start justify-between gap-2.5">
                        {!item.readAt && (
                          <label className="pt-0.5 inline-flex items-center min-h-[24px] cursor-pointer">
                            <input
                              type="checkbox"
                              checked={isSelected}
                              onChange={() => {
                                setSelectionMode(true);
                                toggleSelect(item.id);
                              }}
                              aria-label={`Select notification ${item.title}`}
                              className="w-4 h-4 accent-[#16804D] rounded"
                            />
                          </label>
                        )}
                        <div className="space-y-1 flex-1 min-w-0">
                          <div className="flex flex-wrap items-center gap-2">
                            <h3 className="text-xs font-bold">{item.title}</h3>
                            {item.channel && (
                              <span className="text-[11px] px-2 py-0.5 rounded-full bg-light-surface-elevated dark:bg-dark-surface-elevated font-medium">
                                {item.channel}
                              </span>
                            )}
                          </div>
                          <p className="text-xs text-light-on-surface-variant dark:text-dark-on-surface-variant leading-relaxed">
                            {item.body}
                          </p>
                          <p className="text-[11px] text-light-on-surface-variant dark:text-dark-on-surface-variant">
                            {new Date(item.createdAt).toLocaleString()}
                          </p>
                        </div>
                        {!item.readAt && (
                          <button
                            type="button"
                            onClick={() => handleMarkRead(item.id)}
                            aria-label={`Mark ${item.title} as read`}
                            className="min-h-[44px] min-w-[44px] px-2.5 rounded-full border border-light-outline dark:border-dark-outline text-[11px] font-semibold inline-flex items-center justify-center gap-1 shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-primary"
                          >
                            <CheckCheck className="w-3.5 h-3.5" aria-hidden="true" />
                            <span>Mark Read</span>
                          </button>
                        )}
                      </div>
                    </article>
                  );

                  return item.readAt ? (
                    <div key={item.id}>{rowContent}</div>
                  ) : (
                    <SwipeActionRow
                      key={item.id}
                      actionLabel="Mark Read"
                      onAction={() => handleMarkRead(item.id)}
                    >
                      {rowContent}
                    </SwipeActionRow>
                  );
                })}
              </div>
            </div>

            <FloatingToolbar
              count={selectedIds.length}
              selectedLabel="unread selected"
              primaryLabel="Mark Selected Read"
              onPrimary={handleBatchMarkRead}
              onClear={() => setSelectedIds([])}
              busy={batchBusy}
            />
          </div>
        </dialog>,
        document.body,
      )}
    </>
  );
}
