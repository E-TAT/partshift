'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { ApiError, apiFetch, logout } from '@/lib/api';
import { AlertTriangle, CheckCircle2, ShieldAlert, Trash2 } from 'lucide-react';

export function AccountDeletionSection({
  roleLabel,
  onDeleted,
}: {
  roleLabel: 'Worker' | 'Business';
  onDeleted: () => void;
}) {
  const [modalOpen, setModalOpen] = useState(false);
  const [step, setStep] = useState<1 | 2>(1);
  const [reason, setReason] = useState('');
  const [confirmText, setConfirmText] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [blockedDetails, setBlockedDetails] = useState<string[]>([]);
  const [receipt, setReceipt] = useState<{
    referenceCode: string;
    status: string;
    scheduledFor?: string;
    message?: string;
  } | null>(null);

  const triggerBtnRef = useRef<HTMLButtonElement | null>(null);
  const dialogRef = useRef<HTMLDivElement | null>(null);

  const closeModal = useCallback(() => {
    setModalOpen(false);
    setTimeout(() => triggerBtnRef.current?.focus(), 0);
  }, []);

  useEffect(() => {
    if (!modalOpen) return;
    const t = setTimeout(() => dialogRef.current?.focus(), 0);
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        closeModal();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      clearTimeout(t);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [modalOpen, closeModal]);

  async function handleRequestDeletion() {
    setError('');
    setBlockedDetails([]);
    setSubmitting(true);
    try {
      const res = await apiFetch('/auth/account-deletion', {
        method: 'POST',
        body: JSON.stringify({
          reason: reason.trim() || `${roleLabel} requested account deletion from web portal`,
        }),
      });
      setReceipt(res);
    } catch (err: any) {
      const rawBlockers =
        err instanceof ApiError
          ? Array.isArray(err.data?.blockers)
            ? err.data.blockers
            : Array.isArray(err.data?.pendingItems)
              ? err.data.pendingItems
              : []
          : [];
      if (rawBlockers.length > 0) {
        setBlockedDetails(
          rawBlockers.map((b: any) =>
            typeof b === 'string' ? b : b?.detail || b?.title || b?.type || 'Pending item',
          ),
        );
      }
      setError(err.message || 'Unable to submit deletion request. Please try again.');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <section className="rounded-2xl bg-light-surface dark:bg-dark-surface border border-light-outline dark:border-dark-outline p-6 space-y-3">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="space-y-1">
          <h2 className="font-bold text-base flex items-center gap-2">
            <Trash2 className="w-4 h-4 text-error dark:text-error-dark" aria-hidden="true" />
            Account &amp; Data Deletion
          </h2>
          <p className="text-xs text-light-on-surface-variant dark:text-dark-on-surface-variant leading-relaxed">
            Permanently schedule deletion of your {roleLabel} account and encrypted KYC records. Active shifts or pending payouts must be settled first.
          </p>
        </div>
        <div className="flex items-center gap-3">
          <Link
            href="/delete-account"
            className="min-h-[44px] inline-flex items-center px-2 text-xs font-medium text-light-primary dark:text-dark-primary underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-primary rounded"
          >
            Public Deletion Info
          </Link>
          <button
            ref={triggerBtnRef}
            type="button"
            onClick={() => {
              setModalOpen(true);
              setStep(1);
              setConfirmText('');
              setError('');
              setBlockedDetails([]);
              setReceipt(null);
            }}
            className="min-h-[44px] px-4 rounded-full bg-light-error-container dark:bg-dark-error-container text-light-on-error-container dark:text-dark-on-error-container text-xs font-semibold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-primary"
          >
            Delete My Account
          </button>
        </div>
      </div>

      {modalOpen && (
        <div
          className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="delete-account-modal-title"
        >
          <div
            ref={dialogRef}
            tabIndex={-1}
            className="rounded-2xl bg-light-surface dark:bg-dark-surface border border-light-outline dark:border-dark-outline max-w-md w-full p-6 space-y-4 focus:outline-none"
          >
            {receipt ? (
              <div className="space-y-4">
                <div className="flex items-center gap-2 text-light-primary dark:text-dark-primary">
                  <CheckCircle2 className="w-5 h-5" aria-hidden="true" />
                  <h3 id="delete-account-modal-title" className="text-lg font-bold">
                    Deletion Request Recorded
                  </h3>
                </div>
                <div className="p-4 rounded-xl bg-light-background dark:bg-dark-surface-elevated border border-light-outline dark:border-dark-outline text-xs space-y-1.5">
                  <div>
                    Reference Code: <strong className="font-mono">{receipt.referenceCode}</strong>
                  </div>
                  <div>
                    Status: <strong>{receipt.status}</strong>
                  </div>
                  {receipt.scheduledFor && (
                    <div>Scheduled For: {new Date(receipt.scheduledFor).toLocaleDateString()}</div>
                  )}
                  {receipt.message && <p className="pt-1 text-light-on-surface-variant dark:text-dark-on-surface-variant">{receipt.message}</p>}
                </div>
                <button
                  type="button"
                  onClick={async () => {
                    setModalOpen(false);
                    await logout();
                    onDeleted();
                  }}
                  className="w-full min-h-[44px] rounded-full bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary text-sm font-semibold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-primary"
                >
                  Done &amp; Sign Out
                </button>
              </div>
            ) : (
              <>
                <div className="flex items-start gap-3">
                  <AlertTriangle className="w-5 h-5 text-error dark:text-error-dark shrink-0 mt-0.5" aria-hidden="true" />
                  <div>
                    <h3 id="delete-account-modal-title" className="text-lg font-bold">
                      {step === 1 ? 'Request Account Deletion' : 'Final Confirmation'}
                    </h3>
                    <p className="text-xs text-light-on-surface-variant dark:text-dark-on-surface-variant mt-1">
                      {step === 1
                        ? 'Your active sessions will be signed out immediately. If you have active shifts or pending payouts, deletion will be blocked until settled.'
                        : 'Type DELETE below to confirm permanent account deletion.'}
                    </p>
                  </div>
                </div>

                {step === 1 ? (
                  <div className="space-y-3">
                    <div>
                      <label htmlFor="portal-delete-reason" className="block text-xs font-medium mb-1">
                        Reason for leaving (optional)
                      </label>
                      <textarea
                        id="portal-delete-reason"
                        rows={3}
                        value={reason}
                        onChange={(e) => setReason(e.target.value)}
                        placeholder="Optional feedback"
                        className="w-full px-3 py-2 rounded-xl bg-light-background dark:bg-dark-background border border-light-outline dark:border-dark-outline text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-primary"
                      />
                    </div>
                    <div className="flex gap-2">
                      <button
                        type="button"
                        onClick={() => setStep(2)}
                        className="flex-1 min-h-[44px] rounded-full bg-light-error-container dark:bg-dark-error-container text-light-on-error-container dark:text-dark-on-error-container text-sm font-semibold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-primary"
                      >
                        Continue
                      </button>
                      <button
                        type="button"
                        onClick={closeModal}
                        className="min-h-[44px] px-4 rounded-full border border-light-outline dark:border-dark-outline text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-primary"
                      >
                        Cancel
                      </button>
                    </div>
                  </div>
                ) : (
                  <div className="space-y-3">
                    <div>
                      <label htmlFor="portal-delete-confirm" className="block text-xs font-medium mb-1">
                        Type DELETE to confirm
                      </label>
                      <input
                        id="portal-delete-confirm"
                        value={confirmText}
                        onChange={(e) => setConfirmText(e.target.value)}
                        placeholder="DELETE"
                        className="w-full min-h-[44px] px-3 py-2 rounded-xl bg-light-background dark:bg-dark-background border border-light-outline dark:border-dark-outline text-sm font-mono focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-primary"
                      />
                    </div>
                    {error && (
                      <div role="alert" className="p-3 rounded-xl bg-light-error-container dark:bg-dark-error-container text-light-on-error-container dark:text-dark-on-error-container text-xs space-y-1.5">
                        <p className="font-semibold flex items-center gap-1.5">
                          <ShieldAlert className="w-4 h-4 shrink-0" aria-hidden="true" />
                          <span>{error}</span>
                        </p>
                        {blockedDetails.length > 0 && (
                          <ul className="list-disc pl-5 space-y-0.5">
                            {blockedDetails.map((item, idx) => (
                              <li key={idx}>{item}</li>
                            ))}
                          </ul>
                        )}
                      </div>
                    )}
                    <div className="flex gap-2">
                      <button
                        type="button"
                        disabled={submitting || confirmText.trim().toUpperCase() !== 'DELETE'}
                        onClick={handleRequestDeletion}
                        className="flex-1 min-h-[44px] rounded-full bg-error text-on-error text-sm font-semibold disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-primary"
                      >
                        {submitting ? 'Submitting…' : 'Confirm Deletion'}
                      </button>
                      <button
                        type="button"
                        disabled={submitting}
                        onClick={() => setStep(1)}
                        className="min-h-[44px] px-4 rounded-full border border-light-outline dark:border-dark-outline text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-primary"
                      >
                        Back
                      </button>
                    </div>
                  </div>
                )}
              </>
            )}
          </div>
        </div>
      )}
    </section>
  );
}
