'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { apiFetch } from '@/lib/api';
import { ShieldCheck, QrCode, Wallet, ArrowRight, Phone, SunMoon } from 'lucide-react';

export default function HomePage() {
  const router = useRouter();
  const [phone, setPhone] = useState('+919888800001');
  const [role, setRole] = useState<'BUSINESS' | 'ADMIN' | 'WORKER'>('BUSINESS');
  const [otp, setOtp] = useState('123456');
  const [otpSent, setOtpSent] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    apiFetch('/auth/me', {}, false)
      .then((user) => {
        if (user?.role === 'ADMIN') router.replace('/admin');
        else if (user?.role === 'BUSINESS') router.replace('/business');
        else if (user?.role === 'WORKER') router.replace('/worker');
      })
      .catch(() => undefined);
  }, [router]);

  async function handleSendOtp() {
    setError('');
    setLoading(true);
    try {
      const res = await apiFetch('/auth/otp/send', {
        method: 'POST',
        body: JSON.stringify({ phone, role }),
      });
      if (res.devOtp) setOtp(res.devOtp);
      setOtpSent(true);
    } catch (e: any) {
      setError(e.message);
    } finally {
      setLoading(false);
    }
  }

  async function handleVerify(customPhone?: string, customRole?: 'BUSINESS' | 'ADMIN' | 'WORKER') {
    setError('');
    setLoading(true);
    const targetPhone = customPhone || phone;
    const targetRole = customRole || role;
    const targetOtp = customPhone ? '123456' : otp;
    try {
      const res = await apiFetch('/auth/otp/verify', {
        method: 'POST',
        body: JSON.stringify({ phone: targetPhone, otp: targetOtp, role: targetRole }),
      });
      if (res.user.role === 'ADMIN') router.push('/admin');
      else if (res.user.role === 'BUSINESS') router.push('/business');
      else router.push('/worker');
    } catch (e: any) {
      setError(e.message);
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="min-h-screen flex flex-col bg-light-background dark:bg-dark-background text-light-on-background dark:text-dark-on-background">
      {/* Stitch Public Liquid Glass Header */}
      <header className="sticky top-0 z-20 bg-light-surface/85 dark:bg-dark-surface/85 liquid-glass-subtle border-b border-light-outline/80 dark:border-dark-outline/80 px-6 lg:px-12 py-4 flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-2.5">
          <div className="w-8 h-8 rounded-[6px] bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary flex items-center justify-center font-extrabold text-sm">
            P
          </div>
          <span className="font-extrabold text-base tracking-[-0.02em]">PARTSHIFT</span>
        </div>

        <div className="flex items-center gap-2.5">
          <button
            type="button"
            onClick={() => document.documentElement.classList.toggle('dark')}
            aria-label="Toggle theme"
            className="w-9 h-9 rounded-full bg-light-background dark:bg-dark-surface-elevated border border-light-outline dark:border-dark-outline flex items-center justify-center"
          >
            <SunMoon className="w-4 h-4" />
          </button>
          <button
            onClick={() => handleVerify('+919777700001', 'WORKER')}
            className="min-h-[40px] px-4 rounded-full border border-light-outline dark:border-dark-outline text-sm font-semibold hover:bg-light-surface-elevated dark:hover:bg-dark-surface-elevated transition"
          >
            Find Shifts
          </button>
          <button
            onClick={() => handleVerify('+919888800001', 'BUSINESS')}
            className="min-h-[40px] px-4 rounded-full bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary text-sm font-semibold hover:opacity-90 transition"
          >
            Hire Staff
          </button>
        </div>
      </header>

      <main className="flex-1 max-w-[1200px] w-full mx-auto px-6 lg:px-12 py-12 flex flex-col gap-12">
        <section className="grid grid-cols-1 lg:grid-cols-12 gap-10 items-start">
          <div className="lg:col-span-7 flex flex-col gap-6 pt-2">
            <span className="self-start px-3.5 py-1 rounded-full bg-light-surface dark:bg-dark-surface border border-light-outline dark:border-dark-outline text-xs font-medium tracking-[0.01em] text-light-primary dark:text-dark-primary">
              Hyperlocal On-Demand Shift Staffing
            </span>
            <h1 className="text-4xl lg:text-[42px] font-extrabold tracking-[-0.03em] leading-[1.14]">
              Verified shift staffing, settled in real time.
            </h1>
            <p className="text-[15px] font-normal leading-[1.65] text-light-on-surface-variant dark:text-dark-on-surface-variant max-w-xl">
              PARTSHIFT connects 18+ KYC-verified workers with local hospitality, catering, events,
              retail, and warehouse businesses—with 100m geofenced check-in and direct UPI payouts.
            </p>

            {/* Live Shift Marketplace Preview Card */}
            <div className="rounded-2xl bg-light-surface dark:bg-dark-surface border border-light-outline dark:border-dark-outline p-6 flex flex-col gap-3.5">
              <div className="flex items-center justify-between border-b border-light-outline dark:border-dark-outline pb-3.5">
                <span className="font-semibold text-[15px] tracking-[-0.01em]">Live Shift Marketplace</span>
                <span className="text-xs font-medium text-light-primary dark:text-dark-primary tabular-nums">
                  94.2% Fill Rate
                </span>
              </div>
              <div className="flex items-center justify-between p-4 rounded-xl bg-light-background dark:bg-dark-surface-elevated border border-light-outline dark:border-dark-outline">
                <div className="space-y-0.5">
                  <p className="font-semibold text-sm">Wedding Banquet Steward · Koramangala Hall</p>
                  <p className="text-xs font-normal text-light-on-surface-variant dark:text-dark-on-surface-variant">
                    1.8 km · Instant Book · 18+ Verified
                  </p>
                </div>
                <span className="font-bold text-base text-light-primary dark:text-dark-primary tabular-nums">
                  ₹220/hr
                </span>
              </div>
              <div className="flex items-center justify-between p-4 rounded-xl bg-light-background dark:bg-dark-surface-elevated border border-light-outline dark:border-dark-outline">
                <div className="space-y-0.5">
                  <p className="font-semibold text-sm">Tech Summit Setup Crew · Indiranagar</p>
                  <p className="text-xs font-normal text-light-on-surface-variant dark:text-dark-on-surface-variant">
                    2.4 km · 8 spots left
                  </p>
                </div>
                <span className="font-bold text-base tabular-nums">₹200/hr</span>
              </div>
            </div>
          </div>

          {/* Auth Card */}
          <div className="lg:col-span-5">
            <div className="rounded-2xl bg-light-surface dark:bg-dark-surface border border-light-outline dark:border-dark-outline p-7 space-y-5 shadow-sm">
              <div>
                <h2 className="text-xl font-bold tracking-[-0.02em]">Sign in to PARTSHIFT</h2>
                <p className="text-xs font-normal text-light-on-surface-variant dark:text-dark-on-surface-variant mt-1.5 leading-relaxed">
                  HttpOnly cookie sessions · Same backend across Web, iOS &amp; Android
                </p>
              </div>

              <div className="grid grid-cols-3 gap-1.5 p-1 rounded-xl bg-light-background dark:bg-dark-surface-elevated border border-light-outline dark:border-dark-outline text-xs font-medium">
                {(['BUSINESS', 'ADMIN', 'WORKER'] as const).map((r) => (
                  <button
                    key={r}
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
                    className={`py-2 rounded-lg transition ${
                      role === r
                        ? 'bg-light-surface dark:bg-dark-surface font-semibold text-light-primary dark:text-dark-primary shadow-sm'
                        : 'font-medium text-light-on-surface-variant dark:text-dark-on-surface-variant'
                    }`}
                  >
                    {r === 'BUSINESS' ? 'Business' : r === 'ADMIN' ? 'Admin Ops' : 'Worker Web'}
                  </button>
                ))}
              </div>

              <div className="space-y-4">
                <div>
                  <label className="block text-xs font-medium text-light-on-surface-variant dark:text-dark-on-surface-variant mb-1.5">
                    Mobile Number
                  </label>
                  <div className="relative">
                    <Phone className="w-4 h-4 text-light-on-surface-variant absolute left-3.5 top-3" />
                    <input
                      value={phone}
                      onChange={(e) => setPhone(e.target.value)}
                      className="w-full pl-10 pr-4 py-2.5 rounded-xl bg-light-background dark:bg-dark-background border border-light-outline dark:border-dark-outline text-sm font-mono focus:outline-none focus:ring-2 focus:ring-light-primary dark:focus:ring-dark-primary"
                      placeholder="+919888800001"
                    />
                  </div>
                </div>

                {otpSent && (
                  <div>
                    <label className="block text-xs font-medium text-light-on-surface-variant dark:text-dark-on-surface-variant mb-1.5">
                      6-Digit OTP (Sandbox: 123456)
                    </label>
                    <input
                      value={otp}
                      onChange={(e) => setOtp(e.target.value)}
                      className="w-full px-4 py-2.5 rounded-xl bg-light-background dark:bg-dark-background border border-light-outline dark:border-dark-outline text-sm font-mono tracking-widest focus:outline-none focus:ring-2 focus:ring-light-primary dark:focus:ring-dark-primary"
                    />
                  </div>
                )}

                {error && (
                  <div className="text-xs text-error bg-light-error-container dark:bg-dark-error-container text-light-on-error-container dark:text-dark-on-error-container rounded-xl p-3">
                    {error}
                  </div>
                )}

                {!otpSent ? (
                  <button
                    disabled={loading}
                    onClick={handleSendOtp}
                    className="w-full min-h-[44px] rounded-full bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary font-semibold text-sm flex items-center justify-center gap-2 hover:opacity-90 transition"
                  >
                    Send OTP <ArrowRight className="w-4 h-4" />
                  </button>
                ) : (
                  <button
                    disabled={loading}
                    onClick={() => handleVerify()}
                    className="w-full min-h-[44px] rounded-full bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary font-semibold text-sm flex items-center justify-center gap-2 hover:opacity-90 transition"
                  >
                    Verify &amp; Enter Dashboard <ArrowRight className="w-4 h-4" />
                  </button>
                )}

                <div className="pt-3 border-t border-light-outline dark:border-dark-outline flex flex-wrap gap-2 text-xs text-light-on-surface-variant dark:text-dark-on-surface-variant">
                  <span>Quick Demo:</span>
                  <button onClick={() => handleVerify('+919888800001', 'BUSINESS')} className="text-light-primary dark:text-dark-primary font-medium hover:underline">
                    Business
                  </button>
                  <span>•</span>
                  <button onClick={() => handleVerify('+919777700001', 'WORKER')} className="text-light-primary dark:text-dark-primary font-medium hover:underline">
                    Gold Worker
                  </button>
                  <span>•</span>
                  <button onClick={() => handleVerify('+919000000001', 'ADMIN')} className="text-light-primary dark:text-dark-primary font-medium hover:underline">
                    Admin Ops
                  </button>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* 3 Core Pillars */}
        <section className="grid grid-cols-1 md:grid-cols-3 gap-6">
          <article className="rounded-2xl bg-light-surface dark:bg-dark-surface border border-light-outline dark:border-dark-outline p-6 space-y-2.5">
            <ShieldCheck className="w-6 h-6 text-light-primary dark:text-dark-primary" />
            <h2 className="font-semibold text-base tracking-[-0.01em]">Universal 18+ KYC</h2>
            <p className="text-[13px] font-normal leading-relaxed text-light-on-surface-variant dark:text-dark-on-surface-variant">
              Aadhaar or PAN verification with live selfie liveness check—no college ID required.
            </p>
          </article>
          <article className="rounded-2xl bg-light-surface dark:bg-dark-surface border border-light-outline dark:border-dark-outline p-6 space-y-2.5">
            <QrCode className="w-6 h-6 text-light-primary dark:text-dark-primary" />
            <h2 className="font-semibold text-base tracking-[-0.01em]">Anti-Proxy Attendance</h2>
            <p className="text-[13px] font-normal leading-relaxed text-light-on-surface-variant dark:text-dark-on-surface-variant">
              100m GPS geofence paired with a rotating 60-second QR code and 4-digit manager OTP.
            </p>
          </article>
          <article className="rounded-2xl bg-light-surface dark:bg-dark-surface border border-light-outline dark:border-dark-outline p-6 space-y-2.5">
            <Wallet className="w-6 h-6 text-light-primary dark:text-dark-primary" />
            <h2 className="font-semibold text-base tracking-[-0.01em]">Automated Split UPI</h2>
            <p className="text-[13px] font-normal leading-relaxed text-light-on-surface-variant dark:text-dark-on-surface-variant">
              Businesses pay one GST invoice; worker wages route directly to verified UPI IDs.
            </p>
          </article>
        </section>
      </main>
    </div>
  );
}
