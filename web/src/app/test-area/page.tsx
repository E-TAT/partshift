'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { apiFetch, getPortalHome, UserRole } from '@/lib/api';
import { ThemeToggle } from '@/components/ThemeToggle';
import { PublicFooter } from '@/components/PublicFooter';
import {
  ArrowLeft,
  ArrowRight,
  Briefcase,
  Building2,
  FlaskConical,
  Lock,
  Shield,
  Shuffle,
} from 'lucide-react';

export default function TestAreaPage() {
  const router = useRouter();
  const [authConfig, setAuthConfig] = useState<{
    testing: boolean;
    otpMode: string;
    otpProvider: string;
  } | null>(null);
  const [role, setRole] = useState<UserRole>('WORKER');
  const [phone, setPhone] = useState('+919777700001');
  const [testCode, setTestCode] = useState('123456');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    apiFetch<{ testing: boolean; otpMode: string; otpProvider: string }>('/public/auth-config', {}, false)
      .then((cfg) => setAuthConfig(cfg))
      .catch(() => setAuthConfig({ testing: false, otpMode: 'live', otpProvider: 'unknown' }));
  }, []);

  function generateRandomCode() {
    setTestCode(String(Math.floor(100000 + Math.random() * 900000)));
  }

  async function enterTestAccount(targetPhone: string, targetRole: UserRole, otpCode?: string) {
    setError('');
    setLoading(true);
    try {
      const res = await apiFetch<{ user: { role: UserRole } }>('/auth/test-area/login', {
        method: 'POST',
        body: JSON.stringify({
          phone: targetPhone.trim(),
          role: targetRole,
          ...(otpCode?.trim() ? { otp: otpCode.trim() } : {}),
        }),
      });
      router.push(getPortalHome(res.user.role));
    } catch (err: any) {
      setError(err.message || 'Test area login failed.');
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="min-h-screen flex flex-col bg-light-background dark:bg-dark-background text-light-on-background dark:text-dark-on-background">
      <header className="sticky top-0 z-20 bg-light-surface/85 dark:bg-dark-surface/85 liquid-glass-subtle border-b border-light-outline/80 dark:border-dark-outline/80 px-4 sm:px-6 lg:px-12 py-3.5 flex items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <Link
            href="/"
            className="min-h-[44px] inline-flex items-center gap-1.5 text-xs font-semibold text-light-on-surface-variant dark:text-dark-on-surface-variant hover:text-light-primary dark:hover:text-dark-primary"
          >
            <ArrowLeft className="w-4 h-4" aria-hidden="true" />
            Back to Sign-In
          </Link>
        </div>
        <div className="flex items-center gap-2.5">
          <div className="w-7 h-7 rounded-[6px] bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary flex items-center justify-center font-extrabold text-xs">
            P
          </div>
          <span className="font-extrabold text-sm tracking-[-0.02em]">PARTSHIFT</span>
          <ThemeToggle />
        </div>
      </header>

      <main className="flex-1 max-w-[920px] w-full mx-auto px-4 sm:px-6 py-10 space-y-8">
        <div className="space-y-2.5">
          <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-light-surface dark:bg-dark-surface border border-light-outline dark:border-dark-outline text-xs font-medium text-light-primary dark:text-dark-primary">
            <FlaskConical className="w-3.5 h-3.5" aria-hidden="true" />
            Config Switch: <code className="font-mono font-bold">testing = {authConfig ? String(authConfig.testing) : '...'}</code>
          </span>
          <h1 className="text-3xl font-extrabold tracking-[-0.025em]">PARTSHIFT Test Area</h1>
          <p className="text-sm text-light-on-surface-variant dark:text-dark-on-surface-variant max-w-2xl leading-relaxed">
            Controlled by <code className="font-mono">config/partshift.config.json</code> (<code className="font-mono">testing</code>) or{' '}
            <code className="font-mono">TESTING=true|false</code>. When <code className="font-mono">true</code>, you can enter with a fixed code,
            random 6-digit number, or 1-click access without waiting for SMS/WhatsApp OTP. When <code className="font-mono">false</code> or in
            production, all bypasses are locked and real OTP verification is mandatory.
          </p>
        </div>

        {authConfig === null ? (
          <div className="rounded-2xl bg-light-surface dark:bg-dark-surface border border-light-outline dark:border-dark-outline p-6 text-sm text-light-on-surface-variant">
            Checking test area configuration…
          </div>
        ) : !authConfig.testing ? (
          <section className="rounded-2xl bg-light-surface dark:bg-dark-surface border border-light-outline dark:border-dark-outline p-6 sm:p-8 space-y-4">
            <div className="flex items-center gap-2.5 text-error">
              <Lock className="w-5 h-5" aria-hidden="true" />
              <h2 className="text-lg font-bold">Test Area Disabled (testing = false)</h2>
            </div>
            <p className="text-sm text-light-on-surface-variant dark:text-dark-on-surface-variant leading-relaxed">
              Live OTP security mode is active (<code className="font-mono">otpMode={authConfig.otpMode}</code>,{' '}
              <code className="font-mono">otpProvider={authConfig.otpProvider}</code>). Entering with fixed or random OTPs is blocked.
            </p>
            <Link
              href="/"
              className="inline-flex items-center gap-2 min-h-[44px] px-5 rounded-full bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary text-sm font-semibold"
            >
              Sign In With Real OTP <ArrowRight className="w-4 h-4" aria-hidden="true" />
            </Link>
          </section>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-12 gap-6">
            <section className="md:col-span-5 rounded-2xl bg-light-surface dark:bg-dark-surface border border-light-outline dark:border-dark-outline p-6 space-y-4">
              <div>
                <h2 className="text-lg font-bold">1-Click Instant Entry</h2>
                <p className="text-xs text-light-on-surface-variant dark:text-dark-on-surface-variant mt-1">
                  Enter any portal directly with no OTP step.
                </p>
              </div>
              <div className="space-y-2.5">
                <button
                  type="button"
                  disabled={loading}
                  onClick={() => enterTestAccount('+919777700001', 'WORKER')}
                  className="w-full min-h-[48px] px-4 rounded-xl bg-light-background dark:bg-dark-surface-elevated border border-light-outline dark:border-dark-outline hover:border-light-primary flex items-center justify-between text-left transition"
                >
                  <span className="flex items-center gap-2.5">
                    <Briefcase className="w-4 h-4 text-light-primary dark:text-dark-primary" aria-hidden="true" />
                    <span>
                      <span className="block text-sm font-semibold">Worker / Student</span>
                      <span className="block text-[11px] font-mono text-light-on-surface-variant">+919777700001</span>
                    </span>
                  </span>
                  <ArrowRight className="w-4 h-4 text-light-primary dark:text-dark-primary" aria-hidden="true" />
                </button>

                <button
                  type="button"
                  disabled={loading}
                  onClick={() => enterTestAccount('+919888800001', 'BUSINESS')}
                  className="w-full min-h-[48px] px-4 rounded-xl bg-light-background dark:bg-dark-surface-elevated border border-light-outline dark:border-dark-outline hover:border-light-primary flex items-center justify-between text-left transition"
                >
                  <span className="flex items-center gap-2.5">
                    <Building2 className="w-4 h-4 text-light-primary dark:text-dark-primary" aria-hidden="true" />
                    <span>
                      <span className="block text-sm font-semibold">Employer / Business</span>
                      <span className="block text-[11px] font-mono text-light-on-surface-variant">+919888800001</span>
                    </span>
                  </span>
                  <ArrowRight className="w-4 h-4 text-light-primary dark:text-dark-primary" aria-hidden="true" />
                </button>

                <button
                  type="button"
                  disabled={loading}
                  onClick={() => enterTestAccount('+919000000001', 'ADMIN')}
                  className="w-full min-h-[48px] px-4 rounded-xl bg-light-background dark:bg-dark-surface-elevated border border-light-outline dark:border-dark-outline hover:border-light-primary flex items-center justify-between text-left transition"
                >
                  <span className="flex items-center gap-2.5">
                    <Shield className="w-4 h-4 text-light-primary dark:text-dark-primary" aria-hidden="true" />
                    <span>
                      <span className="block text-sm font-semibold">Admin Ops Console</span>
                      <span className="block text-[11px] font-mono text-light-on-surface-variant">+919000000001</span>
                    </span>
                  </span>
                  <ArrowRight className="w-4 h-4 text-light-primary dark:text-dark-primary" aria-hidden="true" />
                </button>
              </div>
            </section>

            <section className="md:col-span-7 rounded-2xl bg-light-surface dark:bg-dark-surface border border-light-outline dark:border-dark-outline p-6 space-y-4">
              <div>
                <h2 className="text-lg font-bold">Custom Test Account (Fixed or Random OTP)</h2>
                <p className="text-xs text-light-on-surface-variant dark:text-dark-on-surface-variant mt-1">
                  Use fixed <code className="font-mono">123456</code>, click Random, or leave blank.
                </p>
              </div>

              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  enterTestAccount(phone, role, testCode);
                }}
                className="space-y-4"
              >
                <div className="grid grid-cols-3 gap-1.5 p-1 rounded-xl bg-light-background dark:bg-dark-surface-elevated border border-light-outline dark:border-dark-outline text-xs font-medium">
                  {(['WORKER', 'BUSINESS', 'ADMIN'] as const).map((r) => (
                    <button
                      key={r}
                      type="button"
                      onClick={() => {
                        setRole(r);
                        setPhone(
                          r === 'BUSINESS'
                            ? '+919888800001'
                            : r === 'ADMIN'
                              ? '+919000000001'
                              : '+919777700001',
                        );
                      }}
                      className={`min-h-[40px] rounded-lg transition ${
                        role === r
                          ? 'bg-light-surface dark:bg-dark-surface font-semibold text-light-primary dark:text-dark-primary shadow-sm'
                          : 'text-light-on-surface-variant dark:text-dark-on-surface-variant'
                      }`}
                    >
                      {r === 'WORKER' ? 'Worker' : r === 'BUSINESS' ? 'Business' : 'Admin'}
                    </button>
                  ))}
                </div>

                <div>
                  <label htmlFor="test-area-phone" className="block text-xs font-medium mb-1.5">
                    Phone Number
                  </label>
                  <input
                    id="test-area-phone"
                    type="tel"
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    className="w-full min-h-[44px] px-3.5 rounded-xl bg-light-background dark:bg-dark-background border border-light-outline dark:border-dark-outline text-sm font-mono"
                    required
                  />
                </div>

                <div>
                  <div className="flex items-center justify-between mb-1.5">
                    <label htmlFor="test-area-otp" className="block text-xs font-medium">
                      Fixed or Random Test OTP (Optional)
                    </label>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => setTestCode('123456')}
                        className="text-xs font-semibold text-light-primary dark:text-dark-primary hover:underline"
                      >
                        Fixed 123456
                      </button>
                      <button
                        type="button"
                        onClick={generateRandomCode}
                        className="inline-flex items-center gap-1 text-xs font-semibold text-light-primary dark:text-dark-primary hover:underline"
                      >
                        <Shuffle className="w-3 h-3" aria-hidden="true" />
                        Random
                      </button>
                    </div>
                  </div>
                  <input
                    id="test-area-otp"
                    type="text"
                    inputMode="numeric"
                    maxLength={6}
                    value={testCode}
                    onChange={(e) => setTestCode(e.target.value)}
                    placeholder="123456 or any 6-digit number"
                    className="w-full min-h-[44px] px-3.5 rounded-xl bg-light-background dark:bg-dark-background border border-light-outline dark:border-dark-outline text-sm font-mono tracking-widest"
                  />
                </div>

                {error && (
                  <div role="alert" className="p-3 rounded-xl bg-light-error-container dark:bg-dark-error-container text-light-on-error-container dark:text-dark-on-error-container text-xs font-semibold">
                    {error}
                  </div>
                )}

                <button
                  type="submit"
                  disabled={loading}
                  className="w-full min-h-[44px] rounded-full bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary font-semibold text-sm flex items-center justify-center gap-2 hover:opacity-90 disabled:opacity-60 transition"
                >
                  {loading ? 'Signing in…' : 'Enter Site (Test Area)'}
                  <ArrowRight className="w-4 h-4" aria-hidden="true" />
                </button>
              </form>
            </section>
          </div>
        )}
      </main>

      <PublicFooter />
    </div>
  );
}
