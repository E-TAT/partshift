'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { ApiError, apiFetch, isDemoMode, maskPhoneDisplay } from '@/lib/api';
import { ThemeToggle } from '@/components/ThemeToggle';
import { PublicFooter } from '@/components/PublicFooter';
import { OfflineBanner } from '@/components/PortalFeedback';
import { AlertTriangle, CheckCircle2, Phone, RefreshCw, ShieldAlert } from 'lucide-react';

export default function DeleteAccountPage() {
  const demoMode = isDemoMode();
  const [phone, setPhone] = useState('+91');
  const [otp, setOtp] = useState('');
  const [reason, setReason] = useState('');
  const [step, setStep] = useState<'PHONE' | 'OTP' | 'CONFIRM' | 'DONE'>('PHONE');
  const [channel, setChannel] = useState('SMS');
  const [maskedPhone, setMaskedPhone] = useState('');
  const [cooldown, setCooldown] = useState(0);
  const [confirmCheck, setConfirmCheck] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [blockedDetails, setBlockedDetails] = useState<string[]>([]);
  const [receipt, setReceipt] = useState<{
    referenceCode: string;
    status: string;
    scheduledFor?: string;
    message?: string;
  } | null>(null);

  useEffect(() => {
    if (cooldown <= 0) return;
    const t = setTimeout(() => setCooldown((c) => Math.max(0, c - 1)), 1000);
    return () => clearTimeout(t);
  }, [cooldown]);

  async function handleSendOtp(e?: React.FormEvent) {
    if (e) e.preventDefault();
    setError('');
    setBlockedDetails([]);
    setSubmitting(true);
    try {
      const res = await apiFetch<{
        ok: boolean;
        channel?: string;
        maskedDestination?: string;
        resendAfterSeconds?: number;
        devOtp?: string;
      }>('/public/account-deletion/otp', {
        method: 'POST',
        body: JSON.stringify({ phone: phone.trim() }),
      });
      setChannel(res.channel || 'SMS');
      setMaskedPhone(res.maskedDestination || maskPhoneDisplay(phone));
      setCooldown(res.resendAfterSeconds ?? 30);
      if (demoMode && res.devOtp) setOtp(res.devOtp);
      setStep('OTP');
    } catch (err: any) {
      if (err instanceof ApiError && err.status === 429 && err.data?.retryAfterSeconds) {
        setCooldown(Number(err.data.retryAfterSeconds));
      }
      setError(err.message || 'Unable to send verification OTP.');
    } finally {
      setSubmitting(false);
    }
  }

  async function handleSubmitDeletion(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    setBlockedDetails([]);
    setSubmitting(true);
    try {
      const res = await apiFetch<{
        referenceCode: string;
        status: string;
        scheduledFor?: string;
        message?: string;
      }>('/public/account-deletion/submit', {
        method: 'POST',
        body: JSON.stringify({
          phone: phone.trim(),
          otp: otp.trim(),
          reason: reason.trim() || undefined,
        }),
      });
      setReceipt(res);
      setStep('DONE');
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
      setError(err.message || 'Deletion request failed. Please verify your OTP or try again.');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="min-h-screen flex flex-col bg-light-background dark:bg-dark-background text-light-on-background dark:text-dark-on-background">
      <OfflineBanner />

      <header className="sticky top-0 z-20 bg-light-surface/85 dark:bg-dark-surface/85 liquid-glass-subtle border-b border-light-outline/80 dark:border-dark-outline/80 px-4 sm:px-6 lg:px-12 py-3.5">
        <div className="max-w-[960px] mx-auto flex items-center justify-between gap-3">
          <Link href="/" className="flex items-center gap-2.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-primary rounded-lg">
            <div className="w-8 h-8 rounded-[6px] bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary flex items-center justify-center font-extrabold text-sm">
              P
            </div>
            <span className="font-extrabold text-base tracking-[-0.02em]">PARTSHIFT</span>
          </Link>
          <div className="flex items-center gap-2">
            <ThemeToggle compact />
            <Link
              href="/support"
              className="min-h-[44px] px-4 rounded-full border border-light-outline dark:border-dark-outline text-xs sm:text-sm font-semibold inline-flex items-center justify-center focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-primary"
            >
              Support
            </Link>
          </div>
        </div>
      </header>

      <main className="flex-1 max-w-2xl w-full mx-auto px-4 sm:px-6 py-10 space-y-6">
        <div className="space-y-2">
          <h1 className="text-2xl sm:text-3xl font-extrabold tracking-[-0.02em]">
            Request Account &amp; Data Deletion
          </h1>
          <p className="text-sm text-light-on-surface-variant dark:text-dark-on-surface-variant leading-relaxed">
            Use this form to request permanent deletion of your PartShift Worker or Business account and associated personal data without opening the mobile app.
          </p>
        </div>

        <div className="rounded-2xl bg-light-surface dark:bg-dark-surface border border-light-outline dark:border-dark-outline p-5 text-xs space-y-2 text-light-on-surface-variant dark:text-dark-on-surface-variant">
          <h2 className="font-semibold text-sm text-light-on-surface dark:text-dark-on-surface">
            What happens when you delete your account
          </h2>
          <ul className="list-disc pl-5 space-y-1">
            <li>All active web and mobile sessions are signed out immediately.</li>
            <li>Personal profile details and encrypted KYC files are scheduled for permanent removal within 30 days.</li>
            <li>GST tax invoices and statutory payout ledger entries may be retained as required by Indian tax law.</li>
            <li>Accounts with in-progress shifts or pending UPI transfers cannot be deleted until settlement completes.</li>
          </ul>
        </div>

        <section className="rounded-2xl bg-light-surface dark:bg-dark-surface border border-light-outline dark:border-dark-outline p-6 space-y-5">
          {step === 'DONE' && receipt ? (
            <div className="space-y-4">
              <div className="flex items-center gap-2.5 text-light-primary dark:text-dark-primary">
                <CheckCircle2 className="w-6 h-6" aria-hidden="true" />
                <h2 className="text-lg font-bold">Deletion Request Submitted</h2>
              </div>
              <div className="p-4 rounded-xl bg-light-background dark:bg-dark-surface-elevated border border-light-outline dark:border-dark-outline text-sm space-y-2">
                <div className="flex justify-between gap-2">
                  <span className="text-light-on-surface-variant dark:text-dark-on-surface-variant">Reference ID</span>
                  <strong className="font-mono">{receipt.referenceCode}</strong>
                </div>
                <div className="flex justify-between gap-2">
                  <span className="text-light-on-surface-variant dark:text-dark-on-surface-variant">Status</span>
                  <strong>{receipt.status}</strong>
                </div>
                {receipt.scheduledFor && (
                  <div className="flex justify-between gap-2">
                    <span className="text-light-on-surface-variant dark:text-dark-on-surface-variant">Scheduled Removal</span>
                    <span>{new Date(receipt.scheduledFor).toLocaleDateString()}</span>
                  </div>
                )}
              </div>
              {receipt.message && (
                <p className="text-xs text-light-on-surface-variant dark:text-dark-on-surface-variant">
                  {receipt.message}
                </p>
              )}
              <Link
                href="/"
                className="min-h-[44px] px-5 rounded-full bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary text-sm font-semibold inline-flex items-center justify-center focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-primary"
              >
                Return to Home
              </Link>
            </div>
          ) : (
            <>
              {step === 'PHONE' && (
                <form onSubmit={handleSendOtp} className="space-y-4">
                  <div>
                    <label htmlFor="del-phone" className="block text-xs font-medium mb-1.5">
                      Registered Mobile Number
                    </label>
                    <div className="relative">
                      <Phone className="w-4 h-4 text-light-on-surface-variant absolute left-3.5 top-3.5" aria-hidden="true" />
                      <input
                        id="del-phone"
                        type="tel"
                        required
                        value={phone}
                        onChange={(e) => setPhone(e.target.value)}
                        aria-describedby={error ? 'del-error' : undefined}
                        placeholder="+919777700001"
                        className="w-full min-h-[44px] pl-10 pr-4 py-2.5 rounded-xl bg-light-background dark:bg-dark-background border border-light-outline dark:border-dark-outline text-sm font-mono focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-primary"
                      />
                    </div>
                  </div>
                  {error && (
                    <div id="del-error" role="alert" className="p-3 rounded-xl bg-light-error-container dark:bg-dark-error-container text-light-on-error-container dark:text-dark-on-error-container text-xs">
                      {error}
                    </div>
                  )}
                  <button
                    type="submit"
                    disabled={submitting}
                    className="w-full min-h-[44px] rounded-full bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary text-sm font-semibold disabled:opacity-60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-primary"
                  >
                    {submitting ? 'Sending OTP…' : 'Send Verification OTP'}
                  </button>
                </form>
              )}

              {(step === 'OTP' || step === 'CONFIRM') && (
                <form onSubmit={handleSubmitDeletion} className="space-y-4">
                  <div className="p-3 rounded-xl bg-light-background dark:bg-dark-surface-elevated border border-light-outline dark:border-dark-outline text-xs flex flex-wrap items-center justify-between gap-2">
                    <span>
                      OTP sent via <strong>{channel}</strong> to <span className="font-mono">{maskedPhone}</span>
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        setStep('PHONE');
                        setOtp('');
                        setError('');
                        setBlockedDetails([]);
                      }}
                      className="min-h-[44px] px-2 font-semibold text-light-primary dark:text-dark-primary underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-primary rounded"
                    >
                      Edit Number
                    </button>
                  </div>

                  <div>
                    <div className="flex items-center justify-between mb-1.5">
                      <label htmlFor="del-otp" className="block text-xs font-medium">
                        6-Digit Verification OTP
                      </label>
                      <button
                        type="button"
                        disabled={submitting || cooldown > 0}
                        onClick={() => handleSendOtp()}
                        className="min-h-[44px] px-2 text-xs font-semibold text-light-primary dark:text-dark-primary disabled:opacity-50 inline-flex items-center gap-1 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-primary rounded"
                      >
                        <RefreshCw className="w-3 h-3" aria-hidden="true" />
                        {cooldown > 0 ? `Resend in ${cooldown}s` : 'Resend OTP'}
                      </button>
                    </div>
                    <input
                      id="del-otp"
                      type="text"
                      inputMode="numeric"
                      maxLength={6}
                      required
                      value={otp}
                      onChange={(e) => setOtp(e.target.value)}
                      aria-describedby={error ? 'del-error' : undefined}
                      placeholder="Enter 6-digit OTP"
                      className="w-full min-h-[44px] px-4 py-2.5 rounded-xl bg-light-background dark:bg-dark-background border border-light-outline dark:border-dark-outline text-sm font-mono tracking-widest focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-primary"
                    />
                  </div>

                  <div>
                    <label htmlFor="del-reason" className="block text-xs font-medium mb-1.5">
                      Reason (optional)
                    </label>
                    <textarea
                      id="del-reason"
                      rows={2}
                      value={reason}
                      onChange={(e) => setReason(e.target.value)}
                      placeholder="Tell us why you are deleting your account"
                      className="w-full px-3 py-2 rounded-xl bg-light-background dark:bg-dark-background border border-light-outline dark:border-dark-outline text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-primary"
                    />
                  </div>

                  {step === 'OTP' ? (
                    <button
                      type="button"
                      disabled={otp.trim().length < 6}
                      onClick={() => setStep('CONFIRM')}
                      className="w-full min-h-[44px] rounded-full bg-light-error-container dark:bg-dark-error-container text-light-on-error-container dark:text-dark-on-error-container text-sm font-semibold disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-primary"
                    >
                      Continue to Final Confirmation
                    </button>
                  ) : (
                    <div className="p-4 rounded-xl border border-error/40 bg-light-error-container/30 dark:bg-dark-error-container/30 space-y-3">
                      <div className="flex items-start gap-2 text-xs">
                        <AlertTriangle className="w-4 h-4 text-error dark:text-error-dark shrink-0 mt-0.5" aria-hidden="true" />
                        <p>
                          This action revokes all active sessions and schedules permanent deletion of your PartShift profile and encrypted KYC documents.
                        </p>
                      </div>
                      <label className="flex items-center gap-2.5 text-xs font-medium min-h-[44px] cursor-pointer">
                        <input
                          type="checkbox"
                          checked={confirmCheck}
                          onChange={(e) => setConfirmCheck(e.target.checked)}
                          className="w-4 h-4 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-primary dark:focus-visible:ring-dark-primary rounded"
                        />
                        <span>I understand this action is permanent once processed.</span>
                      </label>

                      {error && (
                        <div id="del-error" role="alert" className="p-3 rounded-xl bg-light-error-container dark:bg-dark-error-container text-light-on-error-container dark:text-dark-on-error-container text-xs space-y-1">
                          <p className="font-semibold flex items-center gap-1.5">
                            <ShieldAlert className="w-4 h-4 shrink-0" aria-hidden="true" />
                            {error}
                          </p>
                          {blockedDetails.length > 0 && (
                            <ul className="list-disc pl-5">
                              {blockedDetails.map((item, i) => (
                                <li key={i}>{item}</li>
                              ))}
                            </ul>
                          )}
                        </div>
                      )}

                      <div className="flex flex-col sm:flex-row gap-2">
                        <button
                          type="submit"
                          disabled={submitting || !confirmCheck}
                          className="flex-1 min-h-[44px] rounded-full bg-error text-on-error text-sm font-semibold disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-primary"
                        >
                          {submitting ? 'Submitting…' : 'Confirm Account Deletion'}
                        </button>
                        <button
                          type="button"
                          disabled={submitting}
                          onClick={() => setStep('OTP')}
                          className="min-h-[44px] px-4 rounded-full border border-light-outline dark:border-dark-outline text-sm font-medium focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-primary"
                        >
                          Back
                        </button>
                      </div>
                    </div>
                  )}
                </form>
              )}
            </>
          )}
        </section>
      </main>

      <PublicFooter />
    </div>
  );
}
