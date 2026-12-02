'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { apiFetch, clearSession } from '@/lib/api';
import { BadgeCheck, MapPin, Wallet, QrCode, LogOut } from 'lucide-react';

export default function WorkerWebPortal() {
  const router = useRouter();
  const [profile, setProfile] = useState<any>(null);
  const [feed, setFeed] = useState<any[]>([]);
  const [wallet, setWallet] = useState<any>(null);
  const [otpInput, setOtpInput] = useState('');
  const [msg, setMsg] = useState('');

  async function loadAll() {
    try {
      const [me, shifts, wal] = await Promise.all([
        apiFetch('/workers/me'),
        apiFetch('/shifts/feed?lat=12.9352&lng=77.6245&radiusKm=30'),
        apiFetch('/workers/me/wallet'),
      ]);
      setProfile(me);
      setFeed(shifts);
      setWallet(wal);
    } catch {
      router.push('/');
    }
  }

  useEffect(() => {
    loadAll();
  }, []);

  async function apply(shiftId: string) {
    try {
      const res = await apiFetch(`/shifts/${shiftId}/apply`, { method: 'POST' });
      setMsg(`Application status: ${res.status}`);
      await loadAll();
    } catch (e: any) {
      setMsg(e.message);
    }
  }

  async function checkIn(shiftId: string) {
    try {
      const res = await apiFetch('/attendance/check-in', {
        method: 'POST',
        body: JSON.stringify({
          shiftId,
          lat: 12.9352,
          lng: 77.6245,
          method: 'OTP',
          proof: otpInput,
        }),
      });
      setMsg(`Checked in at ${res.distanceM}m from venue!`);
      await loadAll();
    } catch (e: any) {
      setMsg(e.message);
    }
  }

  return (
    <div className="min-h-screen bg-slate-50">
      <nav className="bg-white border-b px-6 py-4 flex items-center justify-between">
        <div className="flex items-center gap-3">
          <div className="font-bold text-lg">{profile?.fullName || 'Worker Portal'}</div>
          {profile?.verifiedBadge && (
            <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-emerald-100 text-emerald-700 text-xs font-semibold">
              <BadgeCheck className="w-3.5 h-3.5" /> Verified Worker ({profile?.tier})
            </span>
          )}
        </div>
        <div className="flex items-center gap-4 text-sm">
          <span className="font-semibold text-indigo-700 flex items-center gap-1">
            <Wallet className="w-4 h-4" /> ₹{wallet?.balance ?? 0}
          </span>
          <span>Reliability: {profile?.reliabilityScore}/100</span>
          <button
            onClick={() => {
              clearSession();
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

        <div className="grid md:grid-cols-2 gap-6">
          <div className="space-y-3">
            <h2 className="font-bold text-lg">Nearby AI-Matched Shifts</h2>
            {feed.map((s) => (
              <div key={s.id} className="bg-white p-4 rounded-2xl border space-y-2">
                <div className="flex justify-between items-start">
                  <div>
                    <div className="font-bold">{s.title}</div>
                    <div className="text-xs text-slate-500 flex items-center gap-1 mt-0.5">
                      <MapPin className="w-3.5 h-3.5" /> {s.venue?.name} • {s.distanceKm} km away
                    </div>
                  </div>
                  <span className="font-bold text-emerald-700">₹{s.payRate}/hr</span>
                </div>
                <div className="flex items-center justify-between pt-2">
                  <span className="text-xs px-2 py-0.5 rounded-full bg-indigo-50 text-indigo-700 font-semibold">
                    AI Match {s.matchScore}%
                  </span>
                  {s.myApplication ? (
                    <span className="text-xs font-semibold text-slate-700">
                      Status: {s.myApplication.status}
                    </span>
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
                {app.status === 'CONFIRMED' && (
                  <div className="flex gap-2">
                    <input
                      placeholder="Enter 4-digit Manager OTP"
                      value={otpInput}
                      onChange={(e) => setOtpInput(e.target.value)}
                      className="flex-1 px-3 py-1.5 border rounded-xl text-sm"
                    />
                    <button
                      onClick={() => checkIn(app.shiftId)}
                      className="px-3.5 py-1.5 rounded-xl bg-emerald-600 text-white text-xs font-semibold flex items-center gap-1"
                    >
                      <QrCode className="w-3.5 h-3.5" /> Check In
                    </button>
                  </div>
                )}
              </div>
            ))}
          </div>
        </div>
      </main>
    </div>
  );
}
