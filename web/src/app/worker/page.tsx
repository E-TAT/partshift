'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { apiFetch, logout } from '@/lib/api';
import { BadgeCheck, MapPin, Wallet, QrCode, LogOut, Star, ShieldAlert, Upload } from 'lucide-react';

export default function WorkerWebPortal() {
  const router = useRouter();
  const [profile, setProfile] = useState<any>(null);
  const [feed, setFeed] = useState<any[]>([]);
  const [wallet, setWallet] = useState<any>(null);
  const [tab, setTab] = useState<'feed' | 'wallet' | 'profile'>('feed');
  const [otpInput, setOtpInput] = useState('');
  const [msg, setMsg] = useState('');

  // Smart Filters
  const [radiusKm, setRadiusKm] = useState('30');
  const [minPay, setMinPay] = useState('0');
  const [instantOnly, setInstantOnly] = useState(false);

  // Profile & KYC
  const [workStatus, setWorkStatus] = useState('STUDENT');
  const [skillsText, setSkillsText] = useState('');
  const [bio, setBio] = useState('');
  const [upiVpa, setUpiVpa] = useState('');
  const [docType, setDocType] = useState<'AADHAAR' | 'PAN'>('AADHAAR');
  const [docNumber, setDocNumber] = useState('');
  const [dob, setDob] = useState('2001-06-15');
  const [frontFileUrl, setFrontFileUrl] = useState('');
  const [selfieFileUrl, setSelfieFileUrl] = useState('');

  // Receipt & Review Modals
  const [receipt, setReceipt] = useState<any>(null);
  const [reviewAppId, setReviewAppId] = useState('');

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
    setReviewAppId('');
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
    <div className="min-h-screen bg-slate-50">
      <nav className="bg-white border-b px-6 py-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="font-bold text-lg">{profile?.fullName || 'Worker Portal'}</div>
          {profile?.verifiedBadge && (
            <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-emerald-100 text-emerald-700 text-xs font-semibold">
              <BadgeCheck className="w-3.5 h-3.5" /> Verified ({profile?.tier})
            </span>
          )}
        </div>
        <div className="flex items-center gap-3 text-sm">
          {(['feed', 'wallet', 'profile'] as const).map((t) => (
            <button
              key={t}
              onClick={() => setTab(t)}
              className={`px-3 py-1.5 rounded-lg capitalize font-medium ${
                tab === t ? 'bg-indigo-50 text-indigo-700' : 'text-slate-600'
              }`}
            >
              {t}
            </button>
          ))}
          <span className="font-semibold text-indigo-700 flex items-center gap-1">
            <Wallet className="w-4 h-4" /> ₹{wallet?.balance ?? 0}
          </span>
          <button
            onClick={async () => {
              await logout();
              router.push('/');
            }}
            className="p-2 text-slate-500 hover:bg-slate-100 rounded-lg"
          >
            <LogOut className="w-4 h-4" />
          </button>
        </div>
      </nav>

      <main className="max-w-6xl mx-auto p-6 space-y-6">
        {msg && <div className="p-3 rounded-xl bg-indigo-50 text-indigo-800 text-sm font-medium">{msg}</div>}

        {tab === 'feed' && (
          <div className="grid md:grid-cols-2 gap-6">
            <div className="space-y-3">
              <div className="bg-white p-3 rounded-2xl border flex flex-wrap items-center gap-2 text-xs">
                <select value={radiusKm} onChange={(e) => setRadiusKm(e.target.value)} className="px-2 py-1 border rounded-lg">
                  <option value="10">Within 10 km</option>
                  <option value="25">Within 25 km</option>
                  <option value="50">Within 50 km</option>
                </select>
                <select value={minPay} onChange={(e) => setMinPay(e.target.value)} className="px-2 py-1 border rounded-lg">
                  <option value="0">Any Pay</option>
                  <option value="180">₹180+/hr</option>
                  <option value="220">₹220+/hr</option>
                </select>
                <label className="flex items-center gap-1.5 ml-auto">
                  <input type="checkbox" checked={instantOnly} onChange={(e) => setInstantOnly(e.target.checked)} />
                  Instant Book Only
                </label>
              </div>

              <h2 className="font-bold text-lg">Nearby AI-Matched Shifts</h2>
              {feed.map((s) => (
                <div key={s.id} className="bg-white p-4 rounded-2xl border space-y-2">
                  <div className="flex justify-between items-start">
                    <div>
                      <div className="font-bold">{s.title}</div>
                      <div className="text-xs text-slate-500 flex items-center gap-1 mt-0.5">
                        <MapPin className="w-3.5 h-3.5" /> {s.venue?.name} • {s.distanceKm} km • {s.durationHours}h
                      </div>
                    </div>
                    <span className="font-bold text-emerald-700">₹{s.payRate}/hr</span>
                  </div>
                  <div className="flex items-center justify-between pt-2">
                    <span className="text-xs px-2 py-0.5 rounded-full bg-indigo-50 text-indigo-700 font-semibold">
                      AI Match {s.matchScore}%
                    </span>
                    {s.myApplication ? (
                      <span className="text-xs font-semibold text-slate-700">Status: {s.myApplication.status}</span>
                    ) : (
                      <button
                        onClick={() => apply(s.id)}
                        className="px-4 py-1.5 rounded-xl bg-indigo-600 text-white text-xs font-semibold"
                      >
                        {s.instantBook ? 'Instant Book' : '1-Tap Apply'}
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>

            <div className="space-y-3">
              <h2 className="font-bold text-lg">My Shifts & Geofenced Check-In</h2>
              {profile?.applications?.map((app: any) => (
                <div key={app.id} className="bg-white p-4 rounded-2xl border space-y-3">
                  <div className="flex justify-between">
                    <div className="font-semibold">{app.shift?.title}</div>
                    <span className="text-xs font-bold text-indigo-700">{app.status}</span>
                  </div>
                  {(app.status === 'SHORTLISTED' || app.status === 'CONFIRMED') && (
                    <div className="flex gap-2">
                      {!app.lockInConfirmedAt && (
                        <button
                          onClick={() => confirmLockIn(app.shiftId, false)}
                          className="px-3 py-1 rounded-lg bg-indigo-100 text-indigo-700 text-xs font-semibold"
                        >
                          Confirm Lock-In
                        </button>
                      )}
                      <button
                        onClick={() => confirmLockIn(app.shiftId, true)}
                        className="px-3 py-1 rounded-lg bg-amber-100 text-amber-800 text-xs font-semibold"
                      >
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
                        className="flex-1 px-3 py-1.5 border rounded-xl text-sm"
                      />
                      {app.status === 'CHECKED_IN' ? (
                        <button
                          onClick={() => checkOut(app.shiftId)}
                          className="px-3.5 py-1.5 rounded-xl bg-slate-900 text-white text-xs font-semibold"
                        >
                          Check Out
                        </button>
                      ) : (
                        <button
                          onClick={() => checkIn(app.shiftId)}
                          className="px-3.5 py-1.5 rounded-xl bg-emerald-600 text-white text-xs font-semibold flex items-center gap-1"
                        >
                          <QrCode className="w-3.5 h-3.5" /> Check In
                        </button>
                      )}
                    </div>
                  )}
                  {app.status === 'SETTLED' && (
                    <div className="flex gap-2">
                      <button onClick={() => viewReceipt(app.id)} className="px-3 py-1 rounded-lg border text-xs font-medium">
                        Payout Receipt
                      </button>
                      <button onClick={() => rateBusiness(app.id)} className="px-3 py-1 rounded-lg bg-amber-50 text-amber-800 text-xs font-medium flex items-center gap-1">
                        <Star className="w-3 h-3" /> Rate 5★
                      </button>
                      <button onClick={() => raiseDispute(app.id)} className="px-3 py-1 rounded-lg bg-rose-50 text-rose-700 text-xs font-medium flex items-center gap-1">
                        <ShieldAlert className="w-3 h-3" /> Dispute
                      </button>
                    </div>
                  )}
                </div>
              ))}
            </div>
          </div>
        )}

        {tab === 'wallet' && (
          <div className="grid md:grid-cols-2 gap-6">
            <form onSubmit={handleSaveUpi} className="bg-white p-6 rounded-2xl border space-y-3">
              <h2 className="font-bold text-lg">Wallet Balance: ₹{wallet?.balance ?? 0}</h2>
              <p className="text-xs text-slate-500">Reliability Score: {profile?.reliabilityScore}/100 ({profile?.tier})</p>
              <input value={upiVpa} onChange={(e) => setUpiVpa(e.target.value)} placeholder="UPI ID (e.g. aarav@okaxis)" className="w-full px-3 py-2 border rounded-xl text-sm" required />
              <button className="px-4 py-2 rounded-xl bg-indigo-600 text-white text-sm font-semibold">Save & Verify UPI</button>
            </form>
            <div className="bg-white p-6 rounded-2xl border space-y-2">
              <h3 className="font-bold">Recent Ledger Transactions</h3>
              {wallet?.transactions?.map((tx: any) => (
                <div key={tx.id} className="p-2.5 border rounded-xl text-xs flex justify-between">
                  <span>{tx.description}</span>
                  <strong className="text-emerald-700">+₹{tx.amount}</strong>
                </div>
              ))}
            </div>
          </div>
        )}

        {tab === 'profile' && (
          <div className="grid md:grid-cols-2 gap-6">
            <form onSubmit={handleSaveProfile} className="bg-white p-6 rounded-2xl border space-y-3">
              <h2 className="font-bold text-lg">Worker Profile & Skills</h2>
              <select value={workStatus} onChange={(e) => setWorkStatus(e.target.value)} className="w-full px-3 py-2 border rounded-xl text-sm">
                <option value="STUDENT">Student</option>
                <option value="JOB_SEEKER">Active Job Seeker</option>
                <option value="GIG_FREELANCER">Freelancer / Gig Worker</option>
              </select>
              <input value={skillsText} onChange={(e) => setSkillsText(e.target.value)} placeholder="Skills (comma-separated)" className="w-full px-3 py-2 border rounded-xl text-sm" />
              <textarea value={bio} onChange={(e) => setBio(e.target.value)} rows={3} placeholder="Short bio" className="w-full px-3 py-2 border rounded-xl text-sm" />
              <button className="px-4 py-2 rounded-xl bg-indigo-600 text-white text-sm font-semibold">Save Profile</button>
            </form>

            <form onSubmit={handleSubmitKyc} className="bg-white p-6 rounded-2xl border space-y-3">
              <h2 className="font-bold text-lg flex items-center gap-2">
                <Upload className="w-5 h-5 text-indigo-600" /> Universal 18+ e-KYC Upload
              </h2>
              <div className="grid grid-cols-2 gap-2">
                <select value={docType} onChange={(e) => setDocType(e.target.value as any)} className="px-3 py-2 border rounded-xl text-sm">
                  <option value="AADHAAR">Aadhaar</option>
                  <option value="PAN">PAN</option>
                </select>
                <input type="date" value={dob} onChange={(e) => setDob(e.target.value)} className="px-3 py-2 border rounded-xl text-sm" />
              </div>
              <input value={docNumber} onChange={(e) => setDocNumber(e.target.value)} placeholder="Document Number" className="w-full px-3 py-2 border rounded-xl text-sm" required />
              <div className="grid grid-cols-2 gap-2 text-xs">
                <label className="p-2 border rounded-xl cursor-pointer text-center">
                  Upload ID Front {frontFileUrl && '✓'}
                  <input type="file" accept="image/*" className="hidden" onChange={(e) => handleUploadFile(e.target.files?.[0], 'front')} />
                </label>
                <label className="p-2 border rounded-xl cursor-pointer text-center">
                  Upload Selfie {selfieFileUrl && '✓'}
                  <input type="file" accept="image/*" className="hidden" onChange={(e) => handleUploadFile(e.target.files?.[0], 'selfie')} />
                </label>
              </div>
              <button className="px-4 py-2 rounded-xl bg-emerald-600 text-white text-sm font-semibold">Submit KYC</button>
            </form>
          </div>
        )}

        {receipt && (
          <div className="fixed inset-0 bg-black/50 flex items-center justify-center p-4 z-50">
            <div className="bg-white rounded-2xl max-w-md w-full p-6 space-y-3 text-sm">
              <h3 className="font-bold text-lg">Payout Receipt ({receipt.receiptId})</h3>
              <div className="space-y-1 border-y py-3">
                <div className="flex justify-between"><span>Shift</span><strong>{receipt.shiftTitle}</strong></div>
                <div className="flex justify-between"><span>Approved Hours</span><span>{receipt.approvedHours}h (OT: {receipt.overtimeMinutes}m)</span></div>
                <div className="flex justify-between"><span>UPI Destination</span><span>{receipt.upiVpa}</span></div>
                <div className="flex justify-between font-bold text-base pt-2"><span>Net Paid</span><span>₹{receipt.netWageInr}</span></div>
              </div>
              <button onClick={() => setReceipt(null)} className="w-full py-2 rounded-xl bg-indigo-600 text-white font-semibold">
                Close
              </button>
            </div>
          </div>
        )}
      </main>
    </div>
  );
}
