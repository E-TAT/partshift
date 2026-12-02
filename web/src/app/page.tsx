'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { apiFetch } from '@/lib/api';
import { ShieldCheck, Briefcase, Users, Sparkles, ArrowRight, Phone } from 'lucide-react';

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
    <div className="min-h-screen bg-gradient-to-br from-slate-950 via-indigo-950 to-slate-900 text-white">
      <header className="max-w-7xl mx-auto px-6 py-6 flex items-center justify-between">
        <div className="flex items-center gap-2.5">
          <div className="w-9 h-9 rounded-xl bg-indigo-500 flex items-center justify-center font-bold text-lg">
            P
          </div>
          <span className="text-xl font-bold tracking-tight">PartShift</span>
          <span className="text-xs px-2 py-0.5 rounded-full bg-indigo-500/20 border border-indigo-400/30 text-indigo-200">
            Unified Web + iOS + Android
          </span>
        </div>
        <div className="flex gap-3 text-sm">
          <button
            onClick={() => handleVerify('+919888800001', 'BUSINESS')}
            className="px-4 py-2 rounded-lg bg-white/10 hover:bg-white/20 transition"
          >
            Demo Business
          </button>
          <button
            onClick={() => handleVerify('+919000000001', 'ADMIN')}
            className="px-4 py-2 rounded-lg bg-indigo-500 hover:bg-indigo-400 transition font-medium"
          >
            Demo Admin Ops
          </button>
        </div>
      </header>

      <main className="max-w-7xl mx-auto px-6 py-12 grid lg:grid-cols-12 gap-12 items-center">
        <div className="lg:col-span-7 space-y-6">
          <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-emerald-500/15 border border-emerald-400/30 text-emerald-300 text-xs font-medium">
            <Sparkles className="w-3.5 h-3.5" />
            AI-Matched Shift Staffing • Geofence + Rotating QR • Instant UPI Split Payouts
          </div>
          <h1 className="text-4xl sm:text-5xl font-extrabold leading-tight tracking-tight">
            Reliable 18+ Shift Workers On Demand. Zero Posting Fees.
          </h1>
          <p className="text-slate-300 text-lg max-w-2xl">
            Post hospitality, catering, event, retail, and logistics shifts in under 2 minutes.
            Verified Aadhaar/PAN workers check in via 100m GPS geofence + dynamic manager QR/OTP,
            and get paid automatically via split UPI settlement.
          </p>

          <div className="grid sm:grid-cols-3 gap-4 pt-4">
            <div className="p-4 rounded-2xl bg-white/5 border border-white/10">
              <Briefcase className="w-6 h-6 text-indigo-400 mb-2" />
              <div className="font-semibold">Business Dashboard</div>
              <p className="text-xs text-slate-400 mt-1">
                Multi-venue setup, live roster, Standby Request Backup, and GST invoices.
              </p>
            </div>
            <div className="p-4 rounded-2xl bg-white/5 border border-white/10">
              <Users className="w-6 h-6 text-emerald-400 mb-2" />
              <div className="font-semibold">Verified 18+ Workers</div>
              <p className="text-xs text-slate-400 mt-1">
                Universal KYC, Reliability Score tiers, and instant UPI wallet payouts.
              </p>
            </div>
            <div className="p-4 rounded-2xl bg-white/5 border border-white/10">
              <ShieldCheck className="w-6 h-6 text-amber-400 mb-2" />
              <div className="font-semibold">AI & Trust Layer</div>
              <p className="text-xs text-slate-400 mt-1">
                Spam/scam blocker, surge forecasting, and predictive no-show scoring.
              </p>
            </div>
          </div>
        </div>

        <div className="lg:col-span-5">
          <div className="bg-white text-slate-900 rounded-3xl p-8 shadow-2xl space-y-6">
            <div>
              <h2 className="text-2xl font-bold">Sign in to PartShift</h2>
              <p className="text-sm text-slate-500 mt-1">
                Same unified backend serving iOS, Android & Web
              </p>
            </div>

            <div className="grid grid-cols-3 gap-2 p-1 bg-slate-100 rounded-xl text-sm font-medium">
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
                    role === r ? 'bg-white shadow text-indigo-600' : 'text-slate-600'
                  }`}
                >
                  {r === 'BUSINESS' ? 'Business' : r === 'ADMIN' ? 'Admin Ops' : 'Worker Web'}
                </button>
              ))}
            </div>

            <div className="space-y-4">
              <div>
                <label className="block text-xs font-semibold uppercase text-slate-500 mb-1">
                  Mobile Number
                </label>
                <div className="relative">
                  <Phone className="w-4 h-4 text-slate-400 absolute left-3.5 top-3.5" />
                  <input
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    className="w-full pl-10 pr-4 py-2.5 rounded-xl border border-slate-200 focus:outline-none focus:ring-2 focus:ring-indigo-500"
                    placeholder="+919888800001"
                  />
                </div>
              </div>

              {otpSent && (
                <div>
                  <label className="block text-xs font-semibold uppercase text-slate-500 mb-1">
                    6-Digit OTP (Sandbox: 123456)
                  </label>
                  <input
                    value={otp}
                    onChange={(e) => setOtp(e.target.value)}
                    className="w-full px-4 py-2.5 rounded-xl border border-slate-200 focus:outline-none focus:ring-2 focus:ring-indigo-500"
                  />
                </div>
              )}

              {error && (
                <div className="text-sm text-rose-600 bg-rose-50 border border-rose-200 rounded-xl p-3">
                  {error}
                </div>
              )}

              {!otpSent ? (
                <button
                  disabled={loading}
                  onClick={handleSendOtp}
                  className="w-full py-3 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white font-semibold flex items-center justify-center gap-2 transition"
                >
                  Send OTP <ArrowRight className="w-4 h-4" />
                </button>
              ) : (
                <button
                  disabled={loading}
                  onClick={() => handleVerify()}
                  className="w-full py-3 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-semibold flex items-center justify-center gap-2 transition"
                >
                  Verify & Enter Dashboard <ArrowRight className="w-4 h-4" />
                </button>
              )}

              <div className="pt-2 border-t border-slate-100 flex flex-wrap gap-2 text-xs text-slate-500">
                <span>Quick Sandbox Login:</span>
                <button
                  onClick={() => handleVerify('+919888800001', 'BUSINESS')}
                  className="text-indigo-600 font-medium hover:underline"
                >
                  Royal Orchid Catering
                </button>
                <span>•</span>
                <button
                  onClick={() => handleVerify('+919777700001', 'WORKER')}
                  className="text-indigo-600 font-medium hover:underline"
                >
                  Aarav (Gold Worker)
                </button>
                <span>•</span>
                <button
                  onClick={() => handleVerify('+919000000001', 'ADMIN')}
                  className="text-indigo-600 font-medium hover:underline"
                >
                  Ops Admin
                </button>
              </div>
            </div>
          </div>
        </div>
      </main>
    </div>
  );
}
