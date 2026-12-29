'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  ApiError,
  apiFetch,
  getPortalHome,
  isDemoMode,
  isSafeNextPath,
  maskPhoneDisplay,
  UserRole,
} from '@/lib/api';
import { ArrowRight, HelpCircle, MessageSquare, Phone, RefreshCw } from 'lucide-react';
import { BrandLogo } from '@/components/BrandMark';
import { FieldFeedback, StepProgressBar } from '@/components/MotionPrimitives';

interface OtpAuthFlowProps {
  mode: 'PUBLIC' | 'ADMIN';
  initialRole?: 'WORKER' | 'BUSINESS';
  nextPath?: string | null;
  expired?: boolean;
  onRoleChange?: (role: 'WORKER' | 'BUSINESS') => void;
}

export function OtpAuthFlow({
  mode,
  initialRole = 'BUSINESS',
  nextPath,
  expired = false,
  onRoleChange,
}: OtpAuthFlowProps) {
  const router = useRouter();
  const demoMode = isDemoMode();
  const [backendTesting, setBackendTesting] = useState(false);
  const testAccessEnabled = demoMode || backendTesting;

  const [role, setRole] = useState<'WORKER' | 'BUSINESS' | 'ADMIN'>(
    mode === 'ADMIN' ? 'ADMIN' : initialRole,
  );
  const [phone, setPhone] = useState(
    demoMode
      ? mode === 'ADMIN'
        ? '+919000000001'
        : initialRole === 'WORKER'
          ? '+919777700001'
          : '+919888800001'
      : '+91',
  );
  const [otp, setOtp] = useState('');
  const [otpSent, setOtpSent] = useState(false);
  const [channel, setChannel] = useState<string>('SMS');
  const [maskedDestination, setMaskedDestination] = useState<string>('');
  const [resendCooldown, setResendCooldown] = useState(0);
  const [expiresIn, setExpiresIn] = useState(0);
  const [remainingAttempts, setRemainingAttempts] = useState<number | null>(null);
  const [providerUnavailable, setProviderUnavailable] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [phoneError, setPhoneError] = useState('');
  const [otpError, setOtpError] = useState('');
  const [statusNote, setStatusNote] = useState('');

  useEffect(() => {
    apiFetch<{ testing?: boolean }>('/public/auth-config', {}, false)
      .then((cfg) => {
        if (cfg?.testing) {
          setBackendTesting(true);
        }
      })
      .catch(() => undefined);
  }, []);

  useEffect(() => {
    if (mode !== 'ADMIN' && initialRole) {
      setRole(initialRole);
      if (testAccessEnabled && !otpSent) {
        setPhone(initialRole === 'WORKER' ? '+919777700001' : '+919888800001');
      }
    }
  }, [initialRole, mode, testAccessEnabled, otpSent]);

  useEffect(() => {
    if (resendCooldown <= 0) return;
    const t = setTimeout(() => setResendCooldown((c) => Math.max(0, c - 1)), 1000);
    return () => clearTimeout(t);
  }, [resendCooldown]);

  useEffect(() => {
    if (expiresIn <= 0) return;
    const t = setTimeout(() => setExpiresIn((c) => Math.max(0, c - 1)), 1000);
    return () => clearTimeout(t);
  }, [expiresIn]);

  function selectRole(nextRole: 'WORKER' | 'BUSINESS') {
    setRole(nextRole);
    onRoleChange?.(nextRole);
    setError('');
    setProviderUnavailable(false);
    setOtpSent(false);
    setOtp('');
    if (testAccessEnabled) {
      setPhone(nextRole === 'BUSINESS' ? '+919888800001' : '+919777700001');
    }
  }

  async function handleTestAreaLogin(targetPhone: string, targetRole: UserRole) {
    setError('');
    setProviderUnavailable(false);
    setLoading(true);
    try {
      const res = await apiFetch<{ user: { role: UserRole } }>('/auth/test-area/login', {
        method: 'POST',
        body: JSON.stringify({ phone: targetPhone, role: targetRole }),
      });
      const safeTarget = isSafeNextPath(nextPath, res.user.role) || getPortalHome(res.user.role);
      router.push(safeTarget);
    } catch (err: any) {
      setError(err.message || 'Test area login failed.');
    } finally {
      setLoading(false);
    }
  }

  async function handleSendOtp() {
    setError('');
    setPhoneError('');
    setOtpError('');
    setStatusNote('');
    setProviderUnavailable(false);
    setRemainingAttempts(null);
    const cleaned = phone.trim();
    if (cleaned.length < 10 || !/^\+?\d{10,15}$/.test(cleaned)) {
      setPhoneError('Enter a valid 10–15 digit phone number including country code (e.g. +919888800001).');
      return;
    }
    setLoading(true);
    try {
      const res = await apiFetch<{
        ok: boolean;
        phone: string;
        maskedDestination?: string;
        channel?: string;
        expiresInSeconds?: number;
        resendAfterSeconds?: number;
        devOtp?: string;
      }>('/auth/otp/send', {
        method: 'POST',
        body: JSON.stringify({ phone: phone.trim(), role }),
      });
      setChannel(res.channel || 'SMS');
      setMaskedDestination(res.maskedDestination || maskPhoneDisplay(phone));
      setResendCooldown(res.resendAfterSeconds ?? 30);
      setExpiresIn(res.expiresInSeconds ?? 600);
      if (testAccessEnabled && res.devOtp) {
        setOtp(res.devOtp);
      } else {
        setOtp('');
      }
      setOtpSent(true);
      setStatusNote(res.channel === 'LOCAL_DEMO' ? 'Enter your six-digit demo code. No message was sent.' : res.channel === 'LOCAL_OWNER' ? 'Enter the code shown in your private backend terminal.' : `Verification code sent via ${res.channel || 'SMS'} to ${res.maskedDestination || maskPhoneDisplay(phone)}.`);
    } catch (err: any) {
      if (err instanceof ApiError) {
        if (err.status === 503 || err.code === 'OTP_PROVIDER_UNAVAILABLE') {
          setProviderUnavailable(true);
        }
        if (err.status === 429 && err.data?.retryAfterSeconds) {
          setResendCooldown(Number(err.data.retryAfterSeconds));
        }
      }
      setError(err.message || 'Could not send verification code.');
    } finally {
      setLoading(false);
    }
  }

  async function handleVerify(customPhone?: string, customRole?: UserRole) {
    setError('');
    setOtpError('');
    setProviderUnavailable(false);
    const targetPhone = customPhone || phone.trim();
    const targetRole = customRole || role;
    const targetOtp = customPhone ? '123456' : otp.trim();
    if (!customPhone && !/^\d{4,6}$/.test(targetOtp)) {
      setOtpError('Enter the 6-digit verification code.');
      return;
    }
    setLoading(true);
    try {
      const res = await apiFetch<{ user: { role: UserRole } }>('/auth/otp/verify', {
        method: 'POST',
        body: JSON.stringify({ phone: targetPhone, otp: targetOtp, role: targetRole }),
      });
      const safeTarget = isSafeNextPath(nextPath, res.user.role) || getPortalHome(res.user.role);
      router.push(safeTarget);
    } catch (err: any) {
      if (err instanceof ApiError && typeof err.data?.remainingAttempts === 'number') {
        setRemainingAttempts(err.data.remainingAttempts);
      }
      setError(err.message || 'Verification failed. Please check the code and try again.');
    } finally {
      setLoading(false);
    }
  }

  const inputIdPrefix = mode === 'ADMIN' ? 'admin-auth' : 'public-auth';

  return (
    <div className="rounded-2xl bg-light-surface dark:bg-dark-surface border border-light-outline dark:border-dark-outline p-6 sm:p-7 space-y-5 shadow-sm">
      <div className="flex items-start justify-between gap-3">
        <div className="space-y-1.5">
          <BrandLogo variant="symbol" size="sm" />
          <h2 className="text-xl font-bold tracking-[-0.02em]">
            {mode === 'ADMIN' ? 'Operations Admin Sign-In' : 'Sign in to PARTSHIFT'}
          </h2>
          <p className="text-xs font-normal text-light-on-surface-variant dark:text-dark-on-surface-variant mt-1 leading-relaxed">
            {mode === 'ADMIN'
              ? 'Restricted to provisioned PartShift Trust & Operations accounts.'
              : 'Passwordless OTP via WhatsApp or SMS · Same account across Web, iOS & Android'}
          </p>
        </div>
        <Link
          href="/support#signin"
          aria-label="Sign-in help"
          className="min-h-[44px] min-w-[44px] inline-flex items-center justify-center rounded-full border border-light-outline dark:border-dark-outline text-light-on-surface-variant dark:text-dark-on-surface-variant hover:text-light-primary dark:hover:text-dark-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-primary"
        >
          <HelpCircle className="w-4 h-4" aria-hidden="true" />
        </Link>
      </div>

      <StepProgressBar
        currentStep={otpSent ? 2 : 1}
        totalSteps={2}
        label={otpSent ? 'Enter Verification Code' : 'Verify Mobile Number'}
        indeterminate={loading}
      />

      {expired && (
        <div
          role="alert"
          className="p-3 rounded-xl bg-light-warning-container dark:bg-dark-warning-container text-light-on-warning-container dark:text-dark-on-warning-container text-xs font-medium"
        >
          Your previous session expired. Sign in again to return to your requested page.
        </div>
      )}

      {mode === 'PUBLIC' && (
        <div
          role="tablist"
          aria-label="Account role"
          className="grid grid-cols-2 gap-1.5 p-1 rounded-xl bg-light-background dark:bg-dark-surface-elevated border border-light-outline dark:border-dark-outline text-xs font-medium"
        >
          {(['WORKER', 'BUSINESS'] as const).map((r) => (
            <button
              key={r}
              type="button"
              role="tab"
              aria-selected={role === r}
              onClick={() => selectRole(r)}
              className={`min-h-[44px] py-2 rounded-lg transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-primary ${
                role === r
                  ? 'bg-light-surface dark:bg-dark-surface font-semibold text-light-primary dark:text-dark-primary shadow-sm'
                  : 'font-medium text-light-on-surface-variant dark:text-dark-on-surface-variant'
              }`}
            >
              {r === 'BUSINESS' ? 'Employer / Business' : 'Worker / Student'}
            </button>
          ))}
        </div>
      )}

      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (!otpSent) handleSendOtp();
          else handleVerify();
        }}
        className="space-y-4"
      >
        <div>
          <div className="flex items-center justify-between mb-1.5">
            <label
              htmlFor={`${inputIdPrefix}-phone`}
              className="block text-xs font-medium text-light-on-surface-variant dark:text-dark-on-surface-variant"
            >
              Mobile Number (with country code)
            </label>
            {otpSent && (
              <button
                type="button"
                onClick={() => {
                  setOtpSent(false);
                  setOtp('');
                  setError('');
                  setRemainingAttempts(null);
                }}
                className="min-h-[44px] px-2 text-xs font-semibold text-light-primary dark:text-dark-primary hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-primary rounded"
              >
                Edit Number
              </button>
            )}
          </div>
          <div className="relative">
            <Phone className="w-4 h-4 text-light-on-surface-variant absolute left-3.5 top-3.5" aria-hidden="true" />
            <input
              id={`${inputIdPrefix}-phone`}
              type="tel"
              autoComplete="tel"
              maxLength={20}
              disabled={otpSent}
              value={phone}
              onChange={(e) => {
                setPhone(e.target.value);
                if (phoneError) setPhoneError('');
              }}
              aria-invalid={Boolean(phoneError)}
              aria-describedby={phoneError ? `${inputIdPrefix}-phone-err` : error ? `${inputIdPrefix}-error` : undefined}
              className={`w-full min-h-[44px] pl-10 pr-4 py-2.5 rounded-xl bg-light-background dark:bg-dark-background border text-sm font-mono disabled:opacity-70 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-primary dark:focus-visible:ring-dark-primary ${
                phoneError
                  ? 'border-error dark:border-error-dark'
                  : /^\+?\d{10,15}$/.test(phone.trim())
                    ? 'border-light-primary/60 dark:border-dark-primary/60'
                    : 'border-light-outline dark:border-dark-outline'
              }`}
              placeholder="+919888800001"
              required
            />
          </div>
          <FieldFeedback
            id={`${inputIdPrefix}-phone-err`}
            error={phoneError}
            hint={!phoneError && !otpSent ? 'Include country code (e.g. +91 for India).' : undefined}
          />
        </div>

        {otpSent && (
          <div className="space-y-2.5">
            <div className="p-3 rounded-xl bg-light-background dark:bg-dark-surface-elevated border border-light-outline dark:border-dark-outline text-xs flex flex-wrap items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1.5 font-medium">
                <MessageSquare className="w-3.5 h-3.5 text-light-primary dark:text-dark-primary" aria-hidden="true" />
                Channel: <strong>{channel === 'LOCAL_OWNER' ? 'Private terminal' : channel === 'LOCAL_DEMO' ? 'Local demo' : channel}</strong>
              </span>
              <span className="font-mono text-light-on-surface-variant dark:text-dark-on-surface-variant">
                {maskedDestination || maskPhoneDisplay(phone)}
              </span>
            </div>

            <div>
              <div className="flex items-center justify-between mb-1.5">
                <label
                  htmlFor={`${inputIdPrefix}-otp`}
                  className="block text-xs font-medium text-light-on-surface-variant dark:text-dark-on-surface-variant"
                >
                  6-Digit Verification Code {testAccessEnabled ? '(Test Area: 123456)' : ''}
                </label>
                {expiresIn > 0 && (
                  <span className="text-[11px] font-mono tabular-nums text-light-on-surface-variant dark:text-dark-on-surface-variant">
                    Expires in {Math.floor(expiresIn / 60)}:{String(expiresIn % 60).padStart(2, '0')}
                  </span>
                )}
              </div>
              <input
                id={`${inputIdPrefix}-otp`}
                type="text"
                inputMode="numeric"
                autoComplete="one-time-code"
                maxLength={6}
                value={otp}
                onChange={(e) => {
                  setOtp(e.target.value);
                  if (otpError) setOtpError('');
                }}
                aria-invalid={Boolean(otpError)}
                aria-describedby={otpError ? `${inputIdPrefix}-otp-err` : error ? `${inputIdPrefix}-error` : undefined}
                placeholder="Enter 6-digit OTP"
                className={`w-full min-h-[44px] px-4 py-2.5 rounded-xl bg-light-background dark:bg-dark-background border text-sm font-mono tracking-widest transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-primary dark:focus-visible:ring-dark-primary ${
                  otpError
                    ? 'border-error dark:border-error-dark'
                    : /^\d{6}$/.test(otp.trim())
                      ? 'border-light-primary/60 dark:border-dark-primary/60'
                      : 'border-light-outline dark:border-dark-outline'
                }`}
                required
              />
              <FieldFeedback
                id={`${inputIdPrefix}-otp-err`}
                error={otpError}
                success={!otpError && /^\d{6}$/.test(otp.trim()) ? '6-digit code ready to verify' : undefined}
              />
            </div>

            <div className="flex items-center justify-between text-xs">
              <span className="text-light-on-surface-variant dark:text-dark-on-surface-variant">
                {remainingAttempts !== null ? `${remainingAttempts} attempts remaining` : 'Single-use OTP'}
              </span>
              <button
                type="button"
                disabled={loading || resendCooldown > 0}
                onClick={handleSendOtp}
                className="min-h-[44px] px-2.5 font-semibold text-light-primary dark:text-dark-primary disabled:opacity-50 inline-flex items-center gap-1 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-primary rounded"
              >
                <RefreshCw className="w-3 h-3" aria-hidden="true" />
                {resendCooldown > 0 ? `Resend in ${resendCooldown}s` : 'Resend OTP'}
              </button>
            </div>
          </div>
        )}

        {statusNote && !error && (
          <div role="status" aria-live="polite" className="text-xs text-light-primary dark:text-dark-primary font-medium">
            {statusNote}
          </div>
        )}

        {error && (
          <div
            id={`${inputIdPrefix}-error`}
            role="alert"
            className="text-xs bg-light-error-container dark:bg-dark-error-container text-light-on-error-container dark:text-dark-on-error-container rounded-xl p-3 space-y-1.5"
          >
            <p className="font-semibold">{error}</p>
            {providerUnavailable && (
              <p className="opacity-90">
                Our WhatsApp/SMS verification partner is temporarily unavailable. Please wait a moment and retry, or contact{' '}
                <Link href="/support#signin" className="underline font-semibold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-primary rounded">
                  support
                </Link>
                .
              </p>
            )}
          </div>
        )}

        <button
          type="submit"
          disabled={loading}
          className="w-full min-h-[44px] rounded-full bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary font-semibold text-sm flex items-center justify-center gap-2 hover:opacity-90 disabled:opacity-60 transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-primary"
        >
          {loading
            ? otpSent
              ? 'Verifying…'
              : 'Sending Code…'
            : otpSent
              ? 'Verify & Continue'
              : 'Send Verification Code'}
          <ArrowRight className="w-4 h-4" aria-hidden="true" />
        </button>

        {testAccessEnabled && (
          <div className="pt-3 border-t border-light-outline dark:border-dark-outline flex flex-wrap items-center gap-2 text-xs text-light-on-surface-variant dark:text-dark-on-surface-variant">
            <span>Test Area (<code className="font-mono">testing = true</code>):</span>
            {mode === 'ADMIN' ? (
              <button
                type="button"
                disabled={loading}
                onClick={() => handleTestAreaLogin('+919000000001', 'ADMIN')}
                className="min-h-[44px] px-2.5 text-light-primary dark:text-dark-primary font-semibold hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-primary rounded"
              >
                Enter Admin Ops
              </button>
            ) : (
              <>
                <button
                  type="button"
                  disabled={loading}
                  onClick={() => handleTestAreaLogin('+919888800001', 'BUSINESS')}
                  className="min-h-[44px] px-2.5 text-light-primary dark:text-dark-primary font-semibold hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-primary rounded"
                >
                  Enter Business
                </button>
                <span aria-hidden="true">•</span>
                <button
                  type="button"
                  disabled={loading}
                  onClick={() => handleTestAreaLogin('+919777700001', 'WORKER')}
                  className="min-h-[44px] px-2.5 text-light-primary dark:text-dark-primary font-semibold hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-primary rounded"
                >
                  Enter Worker
                </button>
                {(demoMode || process.env.NODE_ENV !== 'production') && (
                  <>
                    <span aria-hidden="true">•</span>
                    <Link
                      href="/test-area"
                      prefetch={false}
                      className="min-h-[44px] inline-flex items-center px-2 text-light-primary dark:text-dark-primary font-semibold hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-primary rounded"
                    >
                      Open Test Area
                    </Link>
                  </>
                )}
              </>
            )}
          </div>
        )}
      </form>
    </div>
  );
}
