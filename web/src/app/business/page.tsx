'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { io } from 'socket.io-client';
import { QRCodeSVG } from 'qrcode.react';
import { apiFetch, API_URL, logout, WS_URL } from '@/lib/api';
import {
  Building2,
  Plus,
  Copy,
  QrCode,
  AlertTriangle,
  CheckCircle2,
  CreditCard,
  BarChart3,
  MapPin,
  LogOut,
  Users,
  FileText,
  Star,
} from 'lucide-react';

export default function BusinessDashboard() {
  const router = useRouter();
  const [business, setBusiness] = useState<any>(null);
  const [shifts, setShifts] = useState<any[]>([]);
  const [templates, setTemplates] = useState<any[]>([]);
  const [analytics, setAnalytics] = useState<any>(null);
  const [catalog, setCatalog] = useState<{ cities: any[]; categories: any[] }>({ cities: [], categories: [] });
  const [selectedShiftId, setSelectedShiftId] = useState<string>('');
  const [tokenInfo, setTokenInfo] = useState<any>(null);
  const [invoiceModal, setInvoiceModal] = useState<any>(null);
  const [tab, setTab] = useState<'shifts' | 'venues' | 'analytics'>('shifts');
  const [statusMsg, setStatusMsg] = useState('');

  // Shift form state
  const [title, setTitle] = useState('Sunday Wedding Catering Crew (10 Staff)');
  const [roleName, setRoleName] = useState('Catering Service');
  const [description, setDescription] = useState('Table service, buffet refilling, and guest hospitality.');
  const [venueId, setVenueId] = useState('');
  const [categoryId, setCategoryId] = useState('');
  const [headcount, setHeadcount] = useState(5);
  const [payRate, setPayRate] = useState(210);
  const [instantBook, setInstantBook] = useState(true);
  const [isSurge, setIsSurge] = useState(false);
  const [templateName, setTemplateName] = useState('');

  // Overtime approval state keyed by appId
  const [overtimeMap, setOvertimeMap] = useState<Record<string, { minutes: string; reason: string }>>({});
  // Two-way rating modal
  const [ratingApp, setRatingApp] = useState<any>(null);
  const [ratingStars, setRatingStars] = useState(5);
  const [ratingComment, setRatingComment] = useState('Punctual and professional.');

  // Venue & GST KYC state
  const [vName, setVName] = useState('');
  const [vAddr, setVAddr] = useState('');
  const [vLat, setVLat] = useState('12.9352');
  const [vLng, setVLng] = useState('77.6245');
  const [vRadius, setVRadius] = useState('100');
  const [gstinInput, setGstinInput] = useState('');

  async function loadAll() {
    try {
      const [biz, sh, tpls, an, cat] = await Promise.all([
        apiFetch('/businesses/me'),
        apiFetch('/shifts'),
        apiFetch('/shifts/templates'),
        apiFetch('/businesses/me/analytics'),
        apiFetch('/shifts/catalog'),
      ]);
      setBusiness(biz);
      setShifts(sh);
      setTemplates(tpls);
      setAnalytics(an);
      setCatalog(cat);
      if (!gstinInput && biz.gstin) setGstinInput(biz.gstin);
      if (!venueId && biz.venues?.length > 0) setVenueId(biz.venues[0].id);
      if (!categoryId && cat.categories?.length > 0) setCategoryId(cat.categories[0].id);
      if (!selectedShiftId && sh.length > 0) setSelectedShiftId(sh[0].id);
    } catch {
      router.push('/');
    }
  }

  useEffect(() => {
    loadAll();
  }, []);

  useEffect(() => {
    if (!selectedShiftId) return;
    const socket = io(WS_URL, { withCredentials: true });
    socket.emit('join_room', { room: `shift:${selectedShiftId}` });
    socket.on('roster_changed', loadAll);
    socket.on('worker_checked_in', loadAll);
    socket.on('worker_checked_out', loadAll);
    socket.on('shift_settled', loadAll);
    socket.on('no_show_alert', loadAll);
    return () => {
      socket.disconnect();
    };
  }, [selectedShiftId]);

  function applyTemplate(tplId: string) {
    const t = templates.find((item) => item.id === tplId);
    if (!t) return;
    setTitle(t.title);
    setRoleName(t.roleName);
    setDescription(t.description);
    setHeadcount(t.requiredHeadcount);
    setPayRate(t.payRate);
    setInstantBook(t.instantBook);
    setIsSurge(t.isSurge);
    if (t.venueId) setVenueId(t.venueId);
    if (t.categoryId) setCategoryId(t.categoryId);
    setStatusMsg(`Loaded template "${t.templateName}"`);
  }

  async function handleCreateShift(e: React.FormEvent) {
    e.preventDefault();
    setStatusMsg('');
    try {
      const start = new Date(Date.now() + 3 * 3600 * 1000).toISOString();
      const end = new Date(Date.now() + 9 * 3600 * 1000).toISOString();
      await apiFetch('/shifts', {
        method: 'POST',
        body: JSON.stringify({
          venueId,
          categoryId,
          title,
          roleName,
          description,
          requiredHeadcount: Number(headcount),
          startAt: start,
          endAt: end,
          payType: 'HOURLY',
          payRate: Number(payRate),
          instantBook,
          isSurge,
          ...(templateName.trim() ? { templateName: templateName.trim() } : {}),
        }),
      });
      setTemplateName('');
      setStatusMsg('Shift published & passed AI Trust screening!');
      await loadAll();
    } catch (err: any) {
      setStatusMsg(`Blocked: ${err.message}`);
    }
  }

  async function handleClone(id: string) {
    await apiFetch(`/shifts/${id}/clone`, { method: 'POST', body: JSON.stringify({ offsetDays: 7 }) });
    setStatusMsg('Shift cloned for next weekend!');
    await loadAll();
  }

  async function handleDecision(shiftId: string, appId: string, decision: string) {
    await apiFetch(`/shifts/${shiftId}/applications/${appId}/decision`, {
      method: 'POST',
      body: JSON.stringify({ decision }),
    });
    await loadAll();
  }

  async function handleRequestBackup(shiftId: string) {
    const res = await apiFetch(`/shifts/${shiftId}/request-backup`, { method: 'POST' });
    setStatusMsg(`Backup alert sent via WhatsApp/Push to ${res.alertedWorkersCount} nearby verified workers!`);
    await loadAll();
  }

  async function handleFetchToken(shiftId: string) {
    const tok = await apiFetch(`/attendance/shifts/${shiftId}/token`);
    setTokenInfo(tok);
  }

  async function handleApproveHours(app: any) {
    const ot = overtimeMap[app.id] || { minutes: '0', reason: '' };
    const otMins = Math.max(0, Number(ot.minutes || 0));
    const baseMins = app.attendance?.approvedMinutes || 360;
    await apiFetch(`/attendance/${app.id}/approve`, {
      method: 'POST',
      body: JSON.stringify({
        overtimeMinutes: otMins,
        approvedMinutes: baseMins + otMins,
        overtimeReason: ot.reason || undefined,
      }),
    });
    setStatusMsg(`Approved hours (+${otMins}m overtime)!`);
    await loadAll();
  }

  async function handleSettle(shiftId: string) {
    try {
      const res = await apiFetch(`/payments/shifts/${shiftId}/settle`, { method: 'POST' });
      setInvoiceModal(res);
      await loadAll();
    } catch (err: any) {
      setStatusMsg(err.message);
    }
  }

  async function handlePrintInvoice(paymentId: string) {
    const res = await apiFetch<{ html: string }>(`/payments/invoices/${paymentId}/html`);
    const win = window.open('', '_blank', 'width=800,height=680');
    if (win) {
      win.document.write(res.html);
      win.document.close();
      win.print();
    }
  }

  async function handleSubmitRating(e: React.FormEvent) {
    e.preventDefault();
    if (!ratingApp) return;
    await apiFetch(`/payments/applications/${ratingApp.id}/review`, {
      method: 'POST',
      body: JSON.stringify({ rating: ratingStars, comment: ratingComment, tags: ['Punctual'] }),
    });
    setRatingApp(null);
    setStatusMsg('Worker rating submitted & Reliability Score updated!');
    await loadAll();
  }

  async function handleCreateVenue(e: React.FormEvent) {
    e.preventDefault();
    await apiFetch('/businesses/me/venues', {
      method: 'POST',
      body: JSON.stringify({
        name: vName,
        address: vAddr,
        cityId: catalog.cities[0]?.id,
        lat: Number(vLat),
        lng: Number(vLng),
        geofenceRadiusM: Number(vRadius),
      }),
    });
    setVName('');
    setVAddr('');
    setStatusMsg('Venue added with GPS geofence!');
    await loadAll();
  }

  async function handleSubmitGstKyc(e: React.FormEvent) {
    e.preventDefault();
    try {
      await apiFetch('/businesses/me/kyc', {
        method: 'POST',
        body: JSON.stringify({ gstin: gstinInput }),
      });
      setStatusMsg('Business GST KYC submitted to Admin verification queue!');
      await loadAll();
    } catch (err: any) {
      setStatusMsg(err.message);
    }
  }

  const activeShift = shifts.find((s) => s.id === selectedShiftId) || shifts[0];

  return (
    <div className="min-h-screen bg-slate-50">
      <nav className="bg-white border-b border-slate-200 px-6 py-4 flex items-center justify-between">
        <div className="flex items-center gap-3">
          <div className="w-9 h-9 rounded-xl bg-indigo-600 text-white flex items-center justify-center font-bold">
            P
          </div>
          <div>
            <div className="font-bold text-slate-900 flex items-center gap-2">
              {business?.companyName || 'Business Dashboard'}
              {business?.proTier && (
                <span className="text-[11px] px-2 py-0.5 rounded-full bg-amber-100 text-amber-800 font-semibold">
                  PRO TIER
                </span>
              )}
            </div>
            <div className="text-xs text-slate-500">
              GSTIN: {business?.gstin || 'Pending'} • KYC: {business?.kycStatus}
            </div>
          </div>
        </div>

        <div className="flex items-center gap-2">
          {(['shifts', 'venues', 'analytics'] as const).map((t) => (
            <button
              key={t}
              onClick={() => setTab(t)}
              className={`px-4 py-2 rounded-lg text-sm font-medium capitalize ${
                tab === t ? 'bg-indigo-50 text-indigo-700' : 'text-slate-600 hover:bg-slate-100'
              }`}
            >
              {t}
            </button>
          ))}
          <button
            onClick={async () => {
              await logout();
              router.push('/');
            }}
            className="ml-2 p-2 rounded-lg text-slate-500 hover:bg-slate-100"
            title="Logout"
          >
            <LogOut className="w-4 h-4" />
          </button>
        </div>
      </nav>

      <main className="max-w-7xl mx-auto p-6 space-y-6">
        {statusMsg && (
          <div className="p-3.5 rounded-xl bg-indigo-50 border border-indigo-200 text-indigo-800 text-sm font-medium">
            {statusMsg}
          </div>
        )}

        {tab === 'shifts' && (
          <div className="grid lg:grid-cols-12 gap-6">
            <div className="lg:col-span-4 space-y-6">
              <form
                onSubmit={handleCreateShift}
                className="bg-white rounded-2xl border border-slate-200 p-5 space-y-3.5 shadow-sm"
              >
                <div className="flex items-center justify-between">
                  <h2 className="font-bold text-lg flex items-center gap-2">
                    <Plus className="w-5 h-5 text-indigo-600" /> Fast Shift Post
                  </h2>
                  <span className="text-xs text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded-full font-semibold">
                    Free Posting
                  </span>
                </div>

                {templates.length > 0 && (
                  <select
                    onChange={(e) => applyTemplate(e.target.value)}
                    defaultValue=""
                    className="w-full px-3 py-2 border rounded-xl text-xs bg-slate-50"
                  >
                    <option value="" disabled>
                      Load Saved Template...
                    </option>
                    {templates.map((t) => (
                      <option key={t.id} value={t.id}>
                        {t.templateName} ({t.requiredHeadcount} staff • ₹{t.payRate}/hr)
                      </option>
                    ))}
                  </select>
                )}

                <div>
                  <label className="text-xs font-semibold text-slate-500">Shift Title</label>
                  <input
                    value={title}
                    onChange={(e) => setTitle(e.target.value)}
                    className="w-full mt-1 px-3 py-2 border rounded-xl text-sm"
                    required
                  />
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="text-xs font-semibold text-slate-500">Venue</label>
                    <select
                      value={venueId}
                      onChange={(e) => setVenueId(e.target.value)}
                      className="w-full mt-1 px-3 py-2 border rounded-xl text-sm"
                    >
                      {business?.venues?.map((v: any) => (
                        <option key={v.id} value={v.id}>
                          {v.name}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="text-xs font-semibold text-slate-500">Category</label>
                    <select
                      value={categoryId}
                      onChange={(e) => setCategoryId(e.target.value)}
                      className="w-full mt-1 px-3 py-2 border rounded-xl text-sm"
                    >
                      {catalog.categories.map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.name}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="text-xs font-semibold text-slate-500">Headcount</label>
                    <input
                      type="number"
                      min={1}
                      value={headcount}
                      onChange={(e) => setHeadcount(Number(e.target.value))}
                      className="w-full mt-1 px-3 py-2 border rounded-xl text-sm"
                    />
                  </div>
                  <div>
                    <label className="text-xs font-semibold text-slate-500">Pay (₹/hr)</label>
                    <input
                      type="number"
                      min={100}
                      value={payRate}
                      onChange={(e) => setPayRate(Number(e.target.value))}
                      className="w-full mt-1 px-3 py-2 border rounded-xl text-sm"
                    />
                  </div>
                </div>
                <div>
                  <label className="text-xs font-semibold text-slate-500">Role & Duties</label>
                  <textarea
                    rows={2}
                    value={description}
                    onChange={(e) => setDescription(e.target.value)}
                    className="w-full mt-1 px-3 py-2 border rounded-xl text-sm"
                  />
                </div>
                <input
                  value={templateName}
                  onChange={(e) => setTemplateName(e.target.value)}
                  placeholder="Optional: Save as template name"
                  className="w-full px-3 py-1.5 border rounded-xl text-xs"
                />
                <div className="flex items-center justify-between text-sm">
                  <label className="flex items-center gap-2">
                    <input type="checkbox" checked={instantBook} onChange={(e) => setInstantBook(e.target.checked)} />
                    Instant Book
                  </label>
                  <label className="flex items-center gap-2">
                    <input type="checkbox" checked={isSurge} onChange={(e) => setIsSurge(e.target.checked)} />
                    Weekend Surge
                  </label>
                </div>
                <button className="w-full py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white font-semibold text-sm">
                  Publish Shift
                </button>
              </form>

              <div className="bg-white rounded-2xl border border-slate-200 p-4 space-y-2">
                <h3 className="font-semibold text-sm text-slate-700">Your Posted Shifts</h3>
                {shifts.map((s) => (
                  <div
                    key={s.id}
                    onClick={() => setSelectedShiftId(s.id)}
                    className={`p-3 rounded-xl border cursor-pointer transition ${
                      activeShift?.id === s.id
                        ? 'border-indigo-500 bg-indigo-50/50'
                        : 'border-slate-200 hover:bg-slate-50'
                    }`}
                  >
                    <div className="flex items-center justify-between">
                      <span className="font-semibold text-sm">{s.title}</span>
                      <span className="text-xs px-2 py-0.5 rounded-full bg-slate-100 font-medium">{s.status}</span>
                    </div>
                    <div className="text-xs text-slate-500 mt-1 flex justify-between">
                      <span>
                        {s.filledHeadcount}/{s.requiredHeadcount} filled • ₹{s.payRate}/hr
                      </span>
                      <button
                        onClick={(e) => {
                          e.stopPropagation();
                          handleClone(s.id);
                        }}
                        className="text-indigo-600 hover:underline inline-flex items-center gap-1"
                      >
                        <Copy className="w-3 h-3" /> Clone
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>

            <div className="lg:col-span-8 space-y-6">
              {activeShift && (
                <div className="bg-white rounded-2xl border border-slate-200 p-6 space-y-5 shadow-sm">
                  <div className="flex flex-wrap items-start justify-between gap-4 border-b pb-4">
                    <div>
                      <h2 className="text-xl font-bold">{activeShift.title}</h2>
                      <p className="text-sm text-slate-500 mt-0.5">
                        {activeShift.venue?.name} • Geofence {activeShift.venue?.geofenceRadiusM}m • Dress:{' '}
                        {activeShift.dressCode}
                      </p>
                    </div>
                    <div className="flex flex-wrap gap-2">
                      <button
                        onClick={() => handleFetchToken(activeShift.id)}
                        className="px-3.5 py-2 rounded-xl bg-slate-900 text-white text-xs font-semibold flex items-center gap-1.5"
                      >
                        <QrCode className="w-4 h-4" /> Manager QR / OTP
                      </button>
                      <button
                        onClick={() => handleRequestBackup(activeShift.id)}
                        className="px-3.5 py-2 rounded-xl bg-amber-500 text-white text-xs font-semibold flex items-center gap-1.5"
                      >
                        <AlertTriangle className="w-4 h-4" /> Request Backup
                      </button>
                      <button
                        onClick={() => handleSettle(activeShift.id)}
                        className="px-3.5 py-2 rounded-xl bg-emerald-600 text-white text-xs font-semibold flex items-center gap-1.5"
                      >
                        <CreditCard className="w-4 h-4" /> Settle Split Payout
                      </button>
                      {activeShift.payments?.[0] && (
                        <button
                          onClick={() => handlePrintInvoice(activeShift.payments[0].id)}
                          className="px-3.5 py-2 rounded-xl border border-slate-300 text-xs font-semibold flex items-center gap-1.5"
                        >
                          <FileText className="w-4 h-4" /> GST Invoice
                        </button>
                      )}
                    </div>
                  </div>

                  {tokenInfo && tokenInfo.shiftId === activeShift.id && (
                    <div className="p-4 rounded-2xl bg-slate-900 text-white flex flex-wrap items-center justify-between gap-6">
                      <div className="space-y-1">
                        <div className="text-xs uppercase tracking-wider text-indigo-300 font-semibold">
                          On-Site Attendance Kiosk (Rotates every 60s)
                        </div>
                        <div className="text-3xl font-mono font-bold tracking-widest">OTP: {tokenInfo.otp}</div>
                        <div className="text-xs text-slate-400">
                          Valid for {tokenInfo.expiresInSeconds}s • Requires GPS within {tokenInfo.geofenceRadiusM}m
                        </div>
                      </div>
                      <div className="bg-white p-2.5 rounded-xl">
                        <QRCodeSVG value={tokenInfo.qrPayload} size={110} />
                      </div>
                    </div>
                  )}

                  <div>
                    <h3 className="font-semibold text-sm text-slate-700 mb-3 flex items-center gap-2">
                      <Users className="w-4 h-4 text-indigo-600" />
                      Applicants & Live Roster ({activeShift.applications?.length || 0})
                    </h3>
                    <div className="space-y-2.5">
                      {activeShift.applications?.map((app: any) => (
                        <div
                          key={app.id}
                          className="p-3.5 rounded-xl border border-slate-200 flex flex-wrap items-center justify-between gap-3"
                        >
                          <div>
                            <div className="font-semibold text-sm flex items-center gap-2">
                              {app.worker?.fullName}
                              {app.worker?.verifiedBadge && (
                                <span className="text-[11px] px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-700">
                                  Verified Worker
                                </span>
                              )}
                              <span className="text-xs px-2 py-0.5 rounded-full bg-indigo-50 text-indigo-700">
                                Match {app.matchScore}%
                              </span>
                            </div>
                            <div className="text-xs text-slate-500 mt-0.5">
                              Reliability {app.worker?.reliabilityScore} • {app.worker?.completedShifts} shifts • ★{' '}
                              {app.worker?.avgRating} • Status: <strong>{app.status}</strong>
                            </div>
                          </div>

                          <div className="flex flex-wrap items-center gap-1.5">
                            {app.status === 'APPLIED' && (
                              <>
                                <button
                                  onClick={() => handleDecision(activeShift.id, app.id, 'CONFIRMED')}
                                  className="px-3 py-1.5 rounded-lg bg-emerald-600 text-white text-xs font-medium"
                                >
                                  Accept
                                </button>
                                <button
                                  onClick={() => handleDecision(activeShift.id, app.id, 'STANDBY')}
                                  className="px-3 py-1.5 rounded-lg bg-amber-100 text-amber-800 text-xs font-medium"
                                >
                                  Standby
                                </button>
                                <button
                                  onClick={() => handleDecision(activeShift.id, app.id, 'REJECTED')}
                                  className="px-3 py-1.5 rounded-lg bg-slate-100 text-slate-700 text-xs font-medium"
                                >
                                  Reject
                                </button>
                              </>
                            )}
                            {app.status === 'CHECKED_OUT' && (
                              <div className="flex items-center gap-1.5">
                                <input
                                  type="number"
                                  min={0}
                                  placeholder="OT min"
                                  value={overtimeMap[app.id]?.minutes || ''}
                                  onChange={(e) =>
                                    setOvertimeMap({
                                      ...overtimeMap,
                                      [app.id]: { minutes: e.target.value, reason: overtimeMap[app.id]?.reason || '' },
                                    })
                                  }
                                  className="w-20 px-2 py-1 border rounded-lg text-xs"
                                />
                                <input
                                  placeholder="OT reason"
                                  value={overtimeMap[app.id]?.reason || ''}
                                  onChange={(e) =>
                                    setOvertimeMap({
                                      ...overtimeMap,
                                      [app.id]: { minutes: overtimeMap[app.id]?.minutes || '0', reason: e.target.value },
                                    })
                                  }
                                  className="w-28 px-2 py-1 border rounded-lg text-xs"
                                />
                                <button
                                  onClick={() => handleApproveHours(app)}
                                  className="px-3 py-1.5 rounded-lg bg-indigo-600 text-white text-xs font-medium flex items-center gap-1"
                                >
                                  <CheckCircle2 className="w-3.5 h-3.5" /> Approve
                                </button>
                              </div>
                            )}
                            {app.status === 'SETTLED' && (
                              <button
                                onClick={() => setRatingApp(app)}
                                className="px-3 py-1.5 rounded-lg bg-amber-50 border border-amber-200 text-amber-800 text-xs font-medium flex items-center gap-1"
                              >
                                <Star className="w-3.5 h-3.5" /> Rate Worker
                              </button>
                            )}
                          </div>
                        </div>
                      ))}
                      {(!activeShift.applications || activeShift.applications.length === 0) && (
                        <div className="text-sm text-slate-500 py-6 text-center border border-dashed rounded-xl">
                          Waiting for verified workers nearby to apply.
                        </div>
                      )}
                    </div>
                  </div>
                </div>
              )}
            </div>
          </div>
        )}

        {tab === 'venues' && (
          <div className="grid md:grid-cols-2 gap-6">
            <form onSubmit={handleCreateVenue} className="bg-white rounded-2xl border p-6 space-y-4">
              <h2 className="font-bold text-lg flex items-center gap-2">
                <MapPin className="w-5 h-5 text-indigo-600" /> Add Branch / Venue Geofence
              </h2>
              <input
                placeholder="Venue Name"
                value={vName}
                onChange={(e) => setVName(e.target.value)}
                className="w-full px-3 py-2 border rounded-xl text-sm"
                required
              />
              <input
                placeholder="Street Address"
                value={vAddr}
                onChange={(e) => setVAddr(e.target.value)}
                className="w-full px-3 py-2 border rounded-xl text-sm"
                required
              />
              <div className="grid grid-cols-3 gap-2">
                <input value={vLat} onChange={(e) => setVLat(e.target.value)} className="px-3 py-2 border rounded-xl text-sm" />
                <input value={vLng} onChange={(e) => setVLng(e.target.value)} className="px-3 py-2 border rounded-xl text-sm" />
                <input value={vRadius} onChange={(e) => setVRadius(e.target.value)} className="px-3 py-2 border rounded-xl text-sm" />
              </div>
              <button className="px-5 py-2.5 rounded-xl bg-indigo-600 text-white text-sm font-semibold">
                Save Venue
              </button>
            </form>

            <div className="space-y-6">
              <form onSubmit={handleSubmitGstKyc} className="bg-white rounded-2xl border p-6 space-y-3">
                <h2 className="font-bold text-lg">GSTIN & Business Verification</h2>
                <input
                  value={gstinInput}
                  onChange={(e) => setGstinInput(e.target.value)}
                  placeholder="15-character GSTIN (e.g. 29AABCR1234F1Z5)"
                  className="w-full px-3 py-2 border rounded-xl text-sm uppercase"
                  required
                />
                <button className="px-4 py-2 rounded-xl bg-emerald-600 text-white text-xs font-semibold">
                  Submit GST for Verification
                </button>
              </form>

              <div className="bg-white rounded-2xl border p-6 space-y-3">
                <h2 className="font-bold text-lg flex items-center gap-2">
                  <Building2 className="w-5 h-5 text-indigo-600" /> Active Venues ({business?.venues?.length || 0})
                </h2>
                {business?.venues?.map((v: any) => (
                  <div key={v.id} className="p-3.5 rounded-xl border bg-slate-50">
                    <div className="font-semibold text-sm">{v.name}</div>
                    <div className="text-xs text-slate-500 mt-0.5">{v.address}</div>
                    <div className="text-xs text-indigo-600 mt-1">
                      GPS ({v.lat}, {v.lng}) • Geofence {v.geofenceRadiusM}m
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}

        {tab === 'analytics' && analytics && (
          <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="bg-white p-5 rounded-2xl border">
              <div className="text-xs text-slate-500 flex items-center gap-1">
                <BarChart3 className="w-3.5 h-3.5" /> Shift Fill Rate
              </div>
              <div className="text-3xl font-bold mt-2">{analytics.fillRatePct}%</div>
            </div>
            <div className="bg-white p-5 rounded-2xl border">
              <div className="text-xs text-slate-500">Avg Time-to-Hire</div>
              <div className="text-3xl font-bold mt-2">{analytics.avgTimeToHireMinutes}m</div>
            </div>
            <div className="bg-white p-5 rounded-2xl border">
              <div className="text-xs text-slate-500">Total Staffing Spend</div>
              <div className="text-3xl font-bold mt-2">₹{analytics.totalSpendInr}</div>
            </div>
            <div className="bg-white p-5 rounded-2xl border">
              <div className="text-xs text-slate-500">Repeat Worker Retention</div>
              <div className="text-3xl font-bold mt-2">{analytics.repeatWorkerRetentionPct}%</div>
            </div>
          </div>
        )}

        {invoiceModal && (
          <div className="fixed inset-0 bg-black/50 flex items-center justify-center p-4 z-50">
            <div className="bg-white rounded-2xl max-w-lg w-full p-6 space-y-4">
              <h3 className="text-lg font-bold">GST Split Settlement Receipt</h3>
              <div className="text-sm space-y-1.5 border-y py-3">
                <div className="flex justify-between">
                  <span>Invoice #</span>
                  <strong>{invoiceModal.payment.invoiceNumber}</strong>
                </div>
                <div className="flex justify-between">
                  <span>Gross Worker Wages</span>
                  <span>₹{invoiceModal.payment.grossWageAmount}</span>
                </div>
                <div className="flex justify-between">
                  <span>Platform Fee ({invoiceModal.feePercentApplied}%)</span>
                  <span>₹{invoiceModal.payment.platformFeeAmount}</span>
                </div>
                <div className="flex justify-between">
                  <span>GST (18% on fee)</span>
                  <span>₹{invoiceModal.payment.gstOnFeeAmount}</span>
                </div>
                <div className="flex justify-between font-bold text-base pt-2 border-t">
                  <span>Total Settled</span>
                  <span>₹{invoiceModal.payment.totalPaidAmount}</span>
                </div>
              </div>
              <div className="flex gap-2">
                <button
                  onClick={() => handlePrintInvoice(invoiceModal.payment.id)}
                  className="flex-1 py-2.5 rounded-xl border border-indigo-600 text-indigo-700 font-semibold text-sm"
                >
                  Print / Save PDF Invoice
                </button>
                <button
                  onClick={() => setInvoiceModal(null)}
                  className="flex-1 py-2.5 rounded-xl bg-indigo-600 text-white font-semibold text-sm"
                >
                  Close
                </button>
              </div>
            </div>
          </div>
        )}

        {ratingApp && (
          <div className="fixed inset-0 bg-black/50 flex items-center justify-center p-4 z-50">
            <form onSubmit={handleSubmitRating} className="bg-white rounded-2xl max-w-md w-full p-6 space-y-4">
              <h3 className="text-lg font-bold">Rate {ratingApp.worker?.fullName}</h3>
              <select
                value={ratingStars}
                onChange={(e) => setRatingStars(Number(e.target.value))}
                className="w-full px-3 py-2 border rounded-xl text-sm"
              >
                {[5, 4, 3, 2, 1].map((n) => (
                  <option key={n} value={n}>
                    {n} Stars
                  </option>
                ))}
              </select>
              <textarea
                value={ratingComment}
                onChange={(e) => setRatingComment(e.target.value)}
                rows={3}
                className="w-full px-3 py-2 border rounded-xl text-sm"
              />
              <div className="flex gap-2">
                <button className="flex-1 py-2 rounded-xl bg-indigo-600 text-white text-sm font-semibold">
                  Submit Review
                </button>
                <button
                  type="button"
                  onClick={() => setRatingApp(null)}
                  className="px-4 py-2 rounded-xl border text-sm"
                >
                  Cancel
                </button>
              </div>
            </form>
          </div>
        )}
      </main>
    </div>
  );
}
