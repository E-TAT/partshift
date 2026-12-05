'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { apiFetch, logout } from '@/lib/api';
import {
  BadgeCheck,
  MapPin,
  Wallet,
  QrCode,
  LogOut,
  Star,
  ShieldAlert,
  Upload,
  Briefcase,
  Calendar,
  User,
  SunMoon,
} from 'lucide-react';

export default function WorkerWebPortal() {
  const router = useRouter();
  const [profile, setProfile] = useState<any>(null);
  const [feed, setFeed] = useState<any[]>([]);
  const [wallet, setWallet] = useState<any>(null);
  const [tab, setTab] = useState<'feed' | 'schedule' | 'wallet' | 'profile'>('feed');
  const [otpInput, setOtpInput] = useState('');
  const [msg, setMsg] = useState('');

  const [radiusKm, setRadiusKm] = useState('30');
  const [minPay, setMinPay] = useState('0');
  const [instantOnly, setInstantOnly] = useState(false);

  const [workStatus, setWorkStatus] = useState('STUDENT');
  const [skillsText, setSkillsText] = useState('');
  const [bio, setBio] = useState('');
  const [upiVpa, setUpiVpa] = useState('');
  const [docType, setDocType] = useState<'AADHAAR' | 'PAN'>('AADHAAR');
  const [docNumber, setDocNumber] = useState('');
  const [dob, setDob] = useState('2001-06-15');
  const [frontFileUrl, setFrontFileUrl] = useState('');
  const [selfieFileUrl, setSelfieFileUrl] = useState('');
  const [receipt, setReceipt] = useState<any>(null);

  async function loadAll() {
    try {
      const q = new URLSearchParams({
        lat: '12.9352',
        lng: '77.6245',
        radiusKm,
        minPay,
        ...(instantOnly ? { instantBook: 'true' } : {}),
      });
      const [me, shifts, wal] = await Promise.all([
        apiFetch('/workers/me'),
        apiFetch(`/shifts/feed?${q.toString()}`),
        apiFetch('/workers/me/wallet'),
      ]);
      setProfile(me);
      setFeed(shifts);
      setWallet(wal);
      setWorkStatus(me.workStatus || 'STUDENT');
      setSkillsText((me.skills || []).join(', '));
      setBio(me.bio || '');
      setUpiVpa(wal.upiVpa || '');
    } catch {
      router.push('/');
    }
  }

  useEffect(() => {
    loadAll();
  }, [radiusKm, minPay, instantOnly]);

  async function apply(shiftId: string) {
    try {
      const res = await apiFetch(`/shifts/${shiftId}/apply`, { method: 'POST' });
      setMsg(`Application status: ${res.status}`);
      await loadAll();
    } catch (e: any) {
      setMsg(e.message);
    }
  }

  async function confirmLockIn(shiftId: string, enRoute = false) {
    await apiFetch(`/shifts/${shiftId}/confirm-lockin`, {
      method: 'POST',
      body: JSON.stringify({ enRoute }),
    });
    setMsg(enRoute ? 'Marked En Route!' : 'Attendance Lock-In confirmed!');
    await loadAll();
  }

  async function checkIn(shiftId: string) {
    try {
      const res = await apiFetch('/attendance/check-in', {
        method: 'POST',
        body: JSON.stringify({ shiftId, lat: 12.9352, lng: 77.6245, method: 'OTP', proof: otpInput }),
      });
      setMsg(`Checked in at ${res.distanceM}m from venue!`);
      await loadAll();
    } catch (e: any) {
      setMsg(e.message);
    }
  }

  async function checkOut(shiftId: string) {
    try {
      const res = await apiFetch('/attendance/check-out', {
        method: 'POST',
        body: JSON.stringify({ shiftId, lat: 12.9352, lng: 77.6245, method: 'OTP', proof: otpInput }),
      });
      setMsg(`Checked out (${res.workedMin} mins logged)!`);
      await loadAll();
    } catch (e: any) {
      setMsg(e.message);
    }
  }

  async function handleUploadFile(file: File | undefined, side: 'front' | 'selfie') {
    if (!file) return;
    const reader = new FileReader();
    reader.onload = async () => {
      const res = await apiFetch('/storage/kyc-upload', {
        method: 'POST',
        body: JSON.stringify({ side, base64Data: reader.result as string, mimeType: file.type }),
      });
      if (side === 'front') setFrontFileUrl(res.fileUrl);
      else setSelfieFileUrl(res.fileUrl);
      setMsg(`Uploaded ${side} image securely!`);
    };
    reader.readAsDataURL(file);
  }

  async function handleSubmitKyc(e: React.FormEvent) {
    e.preventDefault();
    try {
      await apiFetch('/workers/me/kyc', {
        method: 'POST',
        body: JSON.stringify({
          docType,
          docNumber,
          dob,
          ...(frontFileUrl ? { frontImageUrl: frontFileUrl } : {}),
          ...(selfieFileUrl ? { selfieImageUrl: selfieFileUrl } : {}),
        }),
      });
      setMsg('KYC & Selfie submitted for Admin verification!');
      await loadAll();
    } catch (e: any) {
      setMsg(e.message);
    }
  }

  async function handleSaveProfile(e: React.FormEvent) {
    e.preventDefault();
    await apiFetch('/workers/me', {
      method: 'PATCH',
      body: JSON.stringify({
        workStatus,
        skills: skillsText.split(',').map((s) => s.trim()).filter(Boolean),
        bio,
      }),
    });
    setMsg('Worker profile updated!');
    await loadAll();
  }

  async function handleSaveUpi(e: React.FormEvent) {
    e.preventDefault();
    try {
      await apiFetch('/workers/me/payout-method', {
        method: 'POST',
        body: JSON.stringify({ upiVpa }),
      });
      setMsg('UPI payout method verified!');
      await loadAll();
    } catch (e: any) {
      setMsg(e.message);
    }
  }

  async function viewReceipt(appId: string) {
    const res = await apiFetch(`/payments/receipts/${appId}`);
    setReceipt(res);
  }

  async function rateBusiness(appId: string) {
    await apiFetch(`/payments/applications/${appId}/review`, {
      method: 'POST',
      body: JSON.stringify({ rating: 5, comment: 'Clear shift instructions and instant payout!' }),
    });
    setMsg('Business rated 5 stars!');
  }

  async function raiseDispute(appId: string) {
    await apiFetch('/admin/disputes', {
      method: 'POST',
      body: JSON.stringify({
        applicationId: appId,
        category: 'ATTENDANCE_MISMATCH',
        description: 'Requesting Ops review for logged shift hours.',
      }),
    });
    setMsg('Dispute ticket submitted to Admin Ops!');
  }

  return (
    <div className="min-h-screen flex bg-light-background dark:bg-dark-background text-light-on-background dark:text-dark-on-background">
      {/* Stitch 240px Sidebar */}
      <aside className="hidden lg:flex w-[240px] shrink-0 bg-light-surface/85 dark:bg-dark-surface/85 liquid-glass-subtle border-r border-light-outline/80 dark:border-dark-outline/80 flex-col justify-between p-5">
        <div className="flex flex-col gap-6">
          <div className="flex items-center justify-between px-1">
            <div className="flex items-center gap-2">
              <div className="w-7 h-7 rounded-[6px] bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary flex items-center justify-center font-extrabold text-xs">
                P
              </div>
              <span className="font-extrabold text-sm tracking-[-0.02em]">PARTSHIFT</span>
            </div>
            <span className="text-xs font-medium text-light-primary dark:text-dark-primary tabular-nums">
              {Math.round(profile?.reliabilityScore ?? 85)} {profile?.tier || 'STD'}
            </span>
          </div>

          <div className="p-2.5 rounded-xl bg-light-background dark:bg-dark-background border border-light-outline dark:border-dark-outline">
            <p className="text-xs font-semibold truncate flex items-center gap-1">
              {profile?.fullName || 'Worker'}
              {profile?.verifiedBadge && <BadgeCheck className="w-3.5 h-3.5 text-light-primary dark:text-dark-primary" />}
            </p>
            <p className="text-[11px] font-medium text-light-on-surface-variant dark:text-dark-on-surface-variant tabular-nums mt-0.5">
              Wallet: <strong className="font-bold text-light-on-surface dark:text-dark-on-surface">₹{wallet?.balance ?? 0}</strong>
            </p>
          </div>

          <nav className="flex flex-col gap-1 text-sm font-medium">
            {[
              { id: 'feed', label: 'Discover Shifts', icon: Briefcase },
              { id: 'schedule', label: 'Schedule & Check-In', icon: Calendar },
              { id: 'wallet', label: 'Wallet & UPI', icon: Wallet },
              { id: 'profile', label: 'Profile & KYC', icon: User },
            ].map((item) => {
              const Icon = item.icon;
              return (
                <button
                  key={item.id}
                  onClick={() => setTab(item.id as any)}
                  className={`flex items-center gap-2.5 px-3 py-2.5 rounded-xl text-left transition ${
                    tab === item.id
                      ? 'bg-light-surface-elevated dark:bg-dark-surface-elevated border border-light-outline/60 dark:border-dark-outline/60'
                      : 'text-light-on-surface-variant dark:text-dark-on-surface-variant hover:bg-light-background dark:hover:bg-dark-surface-elevated'
                  }`}
                >
                  <Icon className="w-4 h-4 text-light-primary dark:text-dark-primary" />
                  <span>{item.label}</span>
                </button>
              );
            })}
          </nav>
        </div>

        <div className="pt-4 border-t border-light-outline dark:border-dark-outline flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={() => document.documentElement.classList.toggle('dark')}
            className="w-9 h-9 rounded-full bg-light-background dark:bg-dark-surface-elevated border border-light-outline dark:border-dark-outline flex items-center justify-center"
          >
            <SunMoon className="w-4 h-4" />
          </button>
          <button
            onClick={async () => {
              await logout();
              router.push('/');
            }}
            className="flex-1 py-2 px-3 rounded-full border border-light-outline dark:border-dark-outline text-xs font-semibold flex items-center justify-center gap-1.5"
          >
            <LogOut className="w-3.5 h-3.5" /> Logout
          </button>
        </div>
      </aside>

      <div className="flex-1 flex flex-col min-w-0">
        <header className="sticky top-0 z-20 bg-light-surface/85 dark:bg-dark-surface/85 liquid-glass-subtle border-b border-light-outline/80 dark:border-dark-outline/80 px-6 lg:px-8 py-4 flex flex-wrap items-center justify-between gap-4">
          <div>
            <h1 className="text-xl font-bold tracking-[-0.02em]">Nearby Shifts · Bengaluru</h1>
            <p className="text-xs font-normal text-light-on-surface-variant dark:text-dark-on-surface-variant tabular-nums mt-0.5">
              {feed.length} verified shifts within {radiusKm} km · 0% worker fee
            </p>
          </div>
          <div className="flex items-center gap-2 flex-wrap text-xs">
            <select value={radiusKm} onChange={(e) => setRadiusKm(e.target.value)} className="px-3 py-1.5 rounded-full bg-light-background dark:bg-dark-background border border-light-outline dark:border-dark-outline">
              <option value="10">Within 10 km</option>
              <option value="30">Within 30 km</option>
              <option value="50">Within 50 km</option>
            </select>
            <select value={minPay} onChange={(e) => setMinPay(e.target.value)} className="px-3 py-1.5 rounded-full bg-light-background dark:bg-dark-background border border-light-outline dark:border-dark-outline">
              <option value="0">Any Pay</option>
              <option value="180">₹180+/hr</option>
              <option value="220">₹220+/hr</option>
            </select>
            <label className="flex items-center gap-1.5 px-3 py-1.5 rounded-full border border-light-outline dark:border-dark-outline">
              <input type="checkbox" checked={instantOnly} onChange={(e) => setInstantOnly(e.target.checked)} />
              Instant Book
            </label>
          </div>
        </header>

        <main className="p-6 lg:p-8 max-w-[1280px] space-y-6">
          {msg && (
            <div className="p-3.5 rounded-xl bg-light-primary-container dark:bg-dark-primary-container text-light-on-primary-container dark:text-dark-on-primary-container text-xs font-semibold">
              {msg}
            </div>
          )}

          {tab === 'feed' && (
            <div className="grid lg:grid-cols-5 gap-6 items-start">
              <section className="lg:col-span-3 space-y-3">
                {feed.map((s) => (
                  <article key={s.id} className="rounded-2xl bg-light-surface dark:bg-dark-surface border border-light-outline dark:border-dark-outline p-5 flex items-center justify-between gap-4">
                    <div className="min-w-0 space-y-1">
                      <h2 className="font-semibold text-base truncate">{s.title}</h2>
                      <p className="text-xs font-normal text-light-on-surface-variant dark:text-dark-on-surface-variant flex items-center gap-1">
                        <MapPin className="w-3.5 h-3.5" /> {s.venue?.name} · {s.distanceKm} km · {s.durationHours}h
                      </p>
                      <span className="text-xs font-medium text-light-primary dark:text-dark-primary tabular-nums">
                        {s.instantBook ? 'Instant Book · ' : ''}{s.matchScore}% AI match
                      </span>
                    </div>
                    <div className="flex flex-col items-end gap-2 shrink-0">
                      <p className="font-bold text-base tabular-nums">₹{s.payRate}/hr</p>
                      {s.myApplication ? (
                        <span className="text-xs px-3 py-1 rounded-full bg-light-surface-elevated dark:bg-dark-surface-elevated font-semibold">
                          {s.myApplication.status}
                        </span>
                      ) : (
                        <button
                          onClick={() => apply(s.id)}
                          className="min-h-[38px] px-5 rounded-full bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary text-xs font-semibold"
                        >
                          {s.instantBook ? 'Book Now' : 'Apply'}
                        </button>
                      )}
                    </div>
                  </article>
                ))}
              </section>

              {/* Right Interactive Map Pin Summary Pane */}
              <aside className="lg:col-span-2 rounded-2xl bg-light-surface dark:bg-dark-surface border border-light-outline dark:border-dark-outline p-5 space-y-4">
                <div className="flex items-center justify-between">
                  <h2 className="font-semibold text-sm">Interactive Shift Map</h2>
                  <span className="text-xs font-semibold text-light-primary dark:text-dark-primary tabular-nums">
                    {feed.length} pins
                  </span>
                </div>
                <div className="h-[360px] rounded-xl bg-light-surface-elevated dark:bg-dark-surface-elevated border border-light-outline dark:border-dark-outline relative p-4 flex flex-col justify-between">
                  <div className="flex flex-wrap gap-2">
                    {feed.slice(0, 6).map((s) => (
                      <span key={s.id} className="px-3 py-1.5 rounded-full bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary text-xs font-bold tabular-nums">
                        ₹{s.payRate}/hr · {s.venue?.name?.split(' ')[0]}
                      </span>
                    ))}
                  </div>
                  <div className="self-center w-20 h-20 rounded-full border-2 border-light-primary dark:border-dark-primary flex items-center justify-center">
                    <span className="w-3.5 h-3.5 rounded-full bg-light-primary dark:bg-dark-primary" />
                  </div>
                  <p className="text-[11px] text-center text-light-on-surface-variant dark:text-dark-on-surface-variant">
                    100m geofence verified on check-in
                  </p>
                </div>
              </aside>
            </div>
          )}

          {tab === 'schedule' && (
            <div className="space-y-3">
              <h2 className="font-bold text-base">My Shifts &amp; Geofenced Check-In</h2>
              {profile?.applications?.map((app: any) => (
                <div key={app.id} className="rounded-2xl bg-light-surface dark:bg-dark-surface border border-light-outline dark:border-dark-outline p-5 space-y-3">
                  <div className="flex justify-between items-center">
                    <div className="font-semibold text-sm">{app.shift?.title}</div>
                    <span className="text-xs font-bold text-light-primary dark:text-dark-primary">{app.status}</span>
                  </div>
                  {(app.status === 'SHORTLISTED' || app.status === 'CONFIRMED') && (
                    <div className="flex gap-2">
                      {!app.lockInConfirmedAt && (
                        <button onClick={() => confirmLockIn(app.shiftId, false)} className="px-3.5 py-1.5 rounded-full bg-light-primary-container dark:bg-dark-primary-container text-light-on-primary-container dark:text-dark-on-primary-container text-xs font-semibold">
                          Confirm Lock-In
                        </button>
                      )}
                      <button onClick={() => confirmLockIn(app.shiftId, true)} className="px-3.5 py-1.5 rounded-full bg-light-warning-container dark:bg-dark-warning-container text-light-on-warning-container dark:text-dark-on-warning-container text-xs font-semibold">
                        I&apos;m En Route
                      </button>
                    </div>
                  )}
                  {(app.status === 'CONFIRMED' || app.status === 'EN_ROUTE' || app.status === 'CHECKED_IN') && (
                    <div className="flex gap-2">
                      <input
                        placeholder="4-digit Manager OTP"
                        value={otpInput}
                        onChange={(e) => setOtpInput(e.target.value)}
                        className="flex-1 px-3 py-2 border border-light-outline dark:border-dark-outline bg-light-background dark:bg-dark-background rounded-xl text-sm font-mono"
                      />
                      {app.status === 'CHECKED_IN' ? (
                        <button onClick={() => checkOut(app.shiftId)} className="px-4 py-2 rounded-full bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary text-xs font-semibold">
                          Check Out
                        </button>
                      ) : (
                        <button onClick={() => checkIn(app.shiftId)} className="px-4 py-2 rounded-full bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary text-xs font-semibold flex items-center gap-1">
                          <QrCode className="w-3.5 h-3.5" /> Check In
                        </button>
                      )}
                    </div>
                  )}
                  {app.status === 'SETTLED' && (
                    <div className="flex gap-2">
                      <button onClick={() => viewReceipt(app.id)} className="px-3.5 py-1.5 rounded-full border border-light-outline text-xs font-medium">Payout Receipt</button>
                      <button onClick={() => rateBusiness(app.id)} className="px-3.5 py-1.5 rounded-full border border-light-outline text-xs font-medium flex items-center gap-1"><Star className="w-3 h-3 text-warning" /> Rate 5★</button>
                      <button onClick={() => raiseDispute(app.id)} className="px-3.5 py-1.5 rounded-full bg-light-error-container dark:bg-dark-error-container text-light-on-error-container dark:text-dark-on-error-container text-xs font-medium flex items-center gap-1"><ShieldAlert className="w-3 h-3" /> Dispute</button>
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}

          {tab === 'wallet' && (
            <div className="grid md:grid-cols-2 gap-6">
              <form onSubmit={handleSaveUpi} className="rounded-2xl bg-light-surface dark:bg-dark-surface border border-light-outline dark:border-dark-outline p-6 space-y-3">
                <h2 className="font-bold text-lg tracking-[-0.015em] tabular-nums">Wallet Balance: ₹{wallet?.balance ?? 0}</h2>
                <p className="text-xs font-normal text-light-on-surface-variant">Reliability Score: {profile?.reliabilityScore}/100 ({profile?.tier})</p>
                <input value={upiVpa} onChange={(e) => setUpiVpa(e.target.value)} placeholder="UPI ID (e.g. aarav@okaxis)" className="w-full px-3 py-2 border border-light-outline dark:border-dark-outline bg-light-background dark:bg-dark-background rounded-xl text-sm" required />
                <button className="px-5 py-2 rounded-full bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary text-sm font-semibold">Save &amp; Verify UPI</button>
              </form>
              <div className="rounded-2xl bg-light-surface dark:bg-dark-surface border border-light-outline dark:border-dark-outline p-6 space-y-3">
                <h3 className="font-bold text-sm">Split Payout Transfers &amp; Ledger</h3>
                {wallet?.payoutTransfers?.map((trf: any) => (
                  <div key={trf.id} className="p-2.5 border border-light-outline dark:border-dark-outline rounded-xl text-xs flex justify-between items-center gap-2">
                    <div>
                      <div className="font-semibold">{trf.upiVpa || 'PartShift Wallet'} · {trf.status}</div>
                      <div className="font-mono text-[11px] text-light-on-surface-variant dark:text-dark-on-surface-variant">
                        UTR: {trf.utr || 'Processing'}
                      </div>
                    </div>
                    <strong className="font-bold text-light-primary dark:text-dark-primary tabular-nums">+₹{trf.amountInr}</strong>
                  </div>
                ))}
                {wallet?.transactions?.map((tx: any) => (
                  <div key={tx.id} className="p-2.5 border border-light-outline dark:border-dark-outline rounded-xl text-xs flex justify-between">
                    <span>{tx.description}</span>
                    <strong className="font-bold text-light-primary dark:text-dark-primary tabular-nums">+₹{tx.amount}</strong>
                  </div>
                ))}
              </div>
            </div>
          )}

          {tab === 'profile' && (
            <div className="grid md:grid-cols-2 gap-6">
              <form onSubmit={handleSaveProfile} className="rounded-2xl bg-light-surface dark:bg-dark-surface border border-light-outline dark:border-dark-outline p-6 space-y-3">
                <h2 className="font-bold text-base">Worker Profile &amp; Skills</h2>
                <select value={workStatus} onChange={(e) => setWorkStatus(e.target.value)} className="w-full px-3 py-2 border border-light-outline dark:border-dark-outline bg-light-background dark:bg-dark-background rounded-xl text-sm">
                  <option value="STUDENT">Student</option>
                  <option value="JOB_SEEKER">Active Job Seeker</option>
                  <option value="GIG_FREELANCER">Freelancer / Gig Worker</option>
                </select>
                <input value={skillsText} onChange={(e) => setSkillsText(e.target.value)} placeholder="Skills (comma-separated)" className="w-full px-3 py-2 border border-light-outline dark:border-dark-outline bg-light-background dark:bg-dark-background rounded-xl text-sm" />
                <textarea value={bio} onChange={(e) => setBio(e.target.value)} rows={3} placeholder="Short bio" className="w-full px-3 py-2 border border-light-outline dark:border-dark-outline bg-light-background dark:bg-dark-background rounded-xl text-sm" />
                <button className="px-5 py-2 rounded-full bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary text-sm font-semibold">Save Profile</button>
              </form>

              <form onSubmit={handleSubmitKyc} className="rounded-2xl bg-light-surface dark:bg-dark-surface border border-light-outline dark:border-dark-outline p-6 space-y-3">
                <h2 className="font-bold text-base flex items-center gap-2">
                  <Upload className="w-4 h-4 text-light-primary dark:text-dark-primary" /> Universal 18+ e-KYC Upload
                </h2>
                <div className="grid grid-cols-2 gap-2">
                  <select value={docType} onChange={(e) => setDocType(e.target.value as any)} className="px-3 py-2 border border-light-outline dark:border-dark-outline bg-light-background dark:bg-dark-background rounded-xl text-sm">
                    <option value="AADHAAR">Aadhaar</option>
                    <option value="PAN">PAN</option>
                  </select>
                  <input type="date" value={dob} onChange={(e) => setDob(e.target.value)} className="px-3 py-2 border border-light-outline dark:border-dark-outline bg-light-background dark:bg-dark-background rounded-xl text-sm" />
                </div>
                <input value={docNumber} onChange={(e) => setDocNumber(e.target.value)} placeholder="Document Number" className="w-full px-3 py-2 border border-light-outline dark:border-dark-outline bg-light-background dark:bg-dark-background rounded-xl text-sm font-mono" required />
                <div className="grid grid-cols-2 gap-2 text-xs">
                  <label className="p-2.5 border border-light-outline dark:border-dark-outline rounded-xl cursor-pointer text-center">
                    Upload ID Front {frontFileUrl && '✓'}
                    <input type="file" accept="image/*" className="hidden" onChange={(e) => handleUploadFile(e.target.files?.[0], 'front')} />
                  </label>
                  <label className="p-2.5 border border-light-outline dark:border-dark-outline rounded-xl cursor-pointer text-center">
                    Upload Selfie {selfieFileUrl && '✓'}
                    <input type="file" accept="image/*" className="hidden" onChange={(e) => handleUploadFile(e.target.files?.[0], 'selfie')} />
                  </label>
                </div>
                <button className="px-5 py-2 rounded-full bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary text-sm font-semibold">Submit KYC</button>
              </form>
            </div>
          )}

          {receipt && (
            <div className="fixed inset-0 bg-black/50 flex items-center justify-center p-4 z-50">
              <div className="rounded-2xl bg-light-surface dark:bg-dark-surface border border-light-outline dark:border-dark-outline max-w-md w-full p-6 space-y-3 text-sm">
                <h3 className="font-bold text-lg">Payout Receipt ({receipt.receiptId})</h3>
                <div className="space-y-1 border-y border-light-outline dark:border-dark-outline py-3 tabular-nums">
                  <div className="flex justify-between"><span>Shift</span><strong>{receipt.shiftTitle}</strong></div>
                  <div className="flex justify-between"><span>Approved Hours</span><span className="font-mono">{receipt.approvedHours}h (OT: {receipt.overtimeMinutes}m)</span></div>
                  <div className="flex justify-between"><span>UPI Destination</span><span>{receipt.upiVpa}</span></div>
                  {receipt.utr && <div className="flex justify-between"><span>UTR Reference</span><span className="font-mono">{receipt.utr} ({receipt.transferStatus})</span></div>}
                  <div className="flex justify-between font-bold text-base pt-2"><span>Net Paid</span><span className="font-bold tabular-nums">₹{receipt.netWageInr}</span></div>
                </div>
                <button onClick={() => setReceipt(null)} className="w-full py-2.5 rounded-full bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary font-semibold">Close</button>
              </div>
            </div>
          )}
        </main>
      </div>
    </div>
  );
}
