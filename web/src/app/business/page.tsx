'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { io } from 'socket.io-client';
import { QRCodeSVG } from 'qrcode.react';
import { apiFetch, logout, getWsUrl } from '@/lib/api';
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
  SunMoon,
  LayoutDashboard,
  Search,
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
  const [checkoutModal, setCheckoutModal] = useState<any>(null);
  const [invoiceModal, setInvoiceModal] = useState<any>(null);
  const [tab, setTab] = useState<'shifts' | 'venues' | 'analytics'>('shifts');
  const [statusMsg, setStatusMsg] = useState('');
  const [searchQuery, setSearchQuery] = useState('');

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

  const [overtimeMap, setOvertimeMap] = useState<Record<string, { minutes: string; reason: string }>>({});
  const [ratingApp, setRatingApp] = useState<any>(null);
  const [ratingStars, setRatingStars] = useState(5);
  const [ratingComment, setRatingComment] = useState('Punctual and professional.');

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
    const socket = io(getWsUrl(), { withCredentials: true });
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

  async function handleOpenCheckout(shiftId: string) {
    try {
      const orderRes = await apiFetch(`/payments/shifts/${shiftId}/checkout-order`, {
        method: 'POST',
        headers: { 'Idempotency-Key': `web-order-${shiftId}` },
      });
      setCheckoutModal({ shiftId, ...orderRes });
    } catch (err: any) {
      setStatusMsg(err.message);
    }
  }

  async function handleConfirmGatewayCheckout() {
    if (!checkoutModal) return;
    try {
      const orderId = checkoutModal.order?.gatewayOrderId;
      const res = await apiFetch(`/payments/shifts/${checkoutModal.shiftId}/verify-checkout`, {
        method: 'POST',
        headers: { 'Idempotency-Key': `web-verify-${orderId}` },
        body: JSON.stringify({
          razorpay_order_id: orderId,
          sandboxAutoSign: true,
        }),
      });
      setCheckoutModal(null);
      setInvoiceModal(res);
      setStatusMsg('Razorpay Route split payout settled & UTRs issued!');
      await loadAll();
    } catch (err: any) {
      setStatusMsg(err.message);
    }
  }

  async function handleSettle(shiftId: string) {
    try {
      const res = await apiFetch(`/payments/shifts/${shiftId}/settle`, {
        method: 'POST',
        headers: { 'Idempotency-Key': `web-settle-${shiftId}` },
      });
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

  const filteredShifts = shifts.filter(
    (s) =>
      !searchQuery ||
      s.title.toLowerCase().includes(searchQuery.toLowerCase()) ||
      s.venue?.name?.toLowerCase().includes(searchQuery.toLowerCase()),
  );
  const activeShift = filteredShifts.find((s) => s.id === selectedShiftId) || filteredShifts[0] || shifts[0];

  return (
    <div className="min-h-screen flex bg-light-background dark:bg-dark-background text-light-on-background dark:text-dark-on-background">
      {/* Stitch Persistent 240px Sidebar */}
      <aside className="hidden lg:flex w-[240px] shrink-0 bg-light-surface/85 dark:bg-dark-surface/85 liquid-glass-subtle border-r border-light-outline/80 dark:border-dark-outline/80 flex-col justify-between p-5">
        <div className="flex flex-col gap-6">
          <div className="flex items-center justify-between px-1">
            <div className="flex items-center gap-2">
              <div className="w-7 h-7 rounded-[6px] bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary flex items-center justify-center font-extrabold text-xs">
                P
              </div>
              <span className="font-extrabold text-sm tracking-[-0.02em]">PARTSHIFT</span>
            </div>
            {business?.proTier && (
              <span className="text-xs font-medium text-light-primary dark:text-dark-primary">Pro</span>
            )}
          </div>

          <div className="p-2.5 rounded-xl bg-light-background dark:bg-dark-background border border-light-outline dark:border-dark-outline">
            <p className="text-xs font-semibold truncate">{business?.companyName || 'Loading...'}</p>
            <p className="text-[11px] text-light-on-surface-variant dark:text-dark-on-surface-variant truncate mt-0.5">
              GSTIN: {business?.gstin || 'Pending'} · {business?.kycStatus}
            </p>
          </div>

          <nav className="flex flex-col gap-1 text-sm font-medium">
            <button
              onClick={() => setTab('shifts')}
              className={`flex items-center gap-2.5 px-3 py-2.5 rounded-xl text-left transition ${
                tab === 'shifts'
                  ? 'bg-light-surface-elevated dark:bg-dark-surface-elevated border border-light-outline/60 dark:border-dark-outline/60 text-light-on-surface dark:text-dark-on-surface'
                  : 'text-light-on-surface-variant dark:text-dark-on-surface-variant hover:bg-light-background dark:hover:bg-dark-surface-elevated'
              }`}
            >
              <LayoutDashboard className="w-4 h-4 text-light-primary dark:text-dark-primary" />
              <span>Operations &amp; Shifts</span>
            </button>
            <button
              onClick={() => setTab('venues')}
              className={`flex items-center gap-2.5 px-3 py-2.5 rounded-xl text-left transition ${
                tab === 'venues'
                  ? 'bg-light-surface-elevated dark:bg-dark-surface-elevated border border-light-outline/60 dark:border-dark-outline/60 text-light-on-surface dark:text-dark-on-surface'
                  : 'text-light-on-surface-variant dark:text-dark-on-surface-variant hover:bg-light-background dark:hover:bg-dark-surface-elevated'
              }`}
            >
              <MapPin className="w-4 h-4 text-light-primary dark:text-dark-primary" />
              <span>Venues &amp; GST</span>
            </button>
            <button
              onClick={() => setTab('analytics')}
              className={`flex items-center gap-2.5 px-3 py-2.5 rounded-xl text-left transition ${
                tab === 'analytics'
                  ? 'bg-light-surface-elevated dark:bg-dark-surface-elevated border border-light-outline/60 dark:border-dark-outline/60 text-light-on-surface dark:text-dark-on-surface'
                  : 'text-light-on-surface-variant dark:text-dark-on-surface-variant hover:bg-light-background dark:hover:bg-dark-surface-elevated'
              }`}
            >
              <BarChart3 className="w-4 h-4 text-light-primary dark:text-dark-primary" />
              <span>Pro Analytics</span>
            </button>
          </nav>
        </div>

        <div className="pt-4 border-t border-light-outline dark:border-dark-outline flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={() => document.documentElement.classList.toggle('dark')}
            className="w-9 h-9 rounded-full bg-light-background dark:bg-dark-surface-elevated border border-light-outline dark:border-dark-outline flex items-center justify-center"
            title="Toggle theme"
          >
            <SunMoon className="w-4 h-4" />
          </button>
          <button
            onClick={async () => {
              await logout();
              router.push('/');
            }}
            className="flex-1 py-2 px-3 rounded-full border border-light-outline dark:border-dark-outline text-xs font-semibold flex items-center justify-center gap-1.5 hover:bg-light-surface-elevated dark:hover:bg-dark-surface-elevated"
          >
            <LogOut className="w-3.5 h-3.5" /> Logout
          </button>
        </div>
      </aside>

      {/* Main Workspace */}
      <div className="flex-1 flex flex-col min-w-0">
        <header className="sticky top-0 z-20 bg-light-surface/85 dark:bg-dark-surface/85 liquid-glass-subtle border-b border-light-outline/80 dark:border-dark-outline/80 px-6 lg:px-8 py-4 flex flex-wrap items-center justify-between gap-4">
          <div>
            <h1 className="text-xl font-bold tracking-[-0.02em]">Operations Overview</h1>
            <p className="text-xs font-normal text-light-on-surface-variant dark:text-dark-on-surface-variant mt-0.5">
              Live staffing, 100m geofence kiosk &amp; split UPI settlement
            </p>
          </div>
          <div className="flex items-center gap-2.5 flex-wrap">
            <div className="relative">
              <Search className="w-4 h-4 text-light-on-surface-variant absolute left-3.5 top-2.5" />
              <input
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search shifts or venues"
                className="min-h-[38px] pl-9 pr-4 rounded-full bg-light-background dark:bg-dark-background border border-light-outline dark:border-dark-outline text-xs focus:outline-none focus:ring-2 focus:ring-light-primary dark:focus:ring-dark-primary"
              />
            </div>
            <div className="flex lg:hidden gap-1.5">
              {(['shifts', 'venues', 'analytics'] as const).map((t) => (
                <button
                  key={t}
                  onClick={() => setTab(t)}
                  className={`px-3 py-1.5 rounded-full text-xs font-medium capitalize ${
                    tab === t ? 'bg-light-primary text-light-on-primary' : 'border border-light-outline'
                  }`}
                >
                  {t}
                </button>
              ))}
            </div>
          </div>
        </header>

        <main className="p-6 lg:p-8 max-w-[1280px] space-y-6">
          {statusMsg && (
            <div className="p-3.5 rounded-xl bg-light-primary-container dark:bg-dark-primary-container text-light-on-primary-container dark:text-dark-on-primary-container text-xs font-semibold">
              {statusMsg}
            </div>
          )}

          {/* 4-Column Pro KPI Row */}
          {analytics && (
            <section className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
              <article className="rounded-2xl bg-light-surface dark:bg-dark-surface border border-light-outline dark:border-dark-outline p-5 space-y-2">
                <div className="flex items-center justify-between text-xs font-medium text-light-on-surface-variant dark:text-dark-on-surface-variant">
                  <span>Posted Shifts</span>
                  <span className="w-2 h-2 rounded-full bg-success" />
                </div>
                <p className="text-2xl font-bold tracking-[-0.02em] tabular-nums">{analytics.totalShiftsPosted}</p>
                <p className="text-xs font-normal text-light-on-surface-variant dark:text-dark-on-surface-variant">
                  {analytics.uniqueWorkersHired} unique workers hired
                </p>
              </article>
              <article className="rounded-2xl bg-light-surface dark:bg-dark-surface border border-light-outline dark:border-dark-outline p-5 space-y-2">
                <span className="text-xs font-medium text-light-on-surface-variant dark:text-dark-on-surface-variant">
                  Shift Fill Rate (Pro)
                </span>
                <p className="text-2xl font-bold tracking-[-0.02em] tabular-nums">{analytics.fillRatePct}%</p>
                <p className="text-xs font-medium text-light-primary dark:text-dark-primary">
                  {analytics.repeatWorkerRetentionPct}% repeat retention
                </p>
              </article>
              <article className="rounded-2xl bg-light-surface dark:bg-dark-surface border border-light-outline dark:border-dark-outline p-5 space-y-2">
                <span className="text-xs font-medium text-light-on-surface-variant dark:text-dark-on-surface-variant">
                  Avg Time-to-Hire
                </span>
                <p className="text-2xl font-bold tracking-[-0.02em] tabular-nums">{analytics.avgTimeToHireMinutes}m</p>
                <p className="text-xs font-normal text-light-on-surface-variant dark:text-dark-on-surface-variant">
                  AI-ranked candidate feed
                </p>
              </article>
              <article className="rounded-2xl bg-light-surface dark:bg-dark-surface border border-light-outline dark:border-dark-outline p-5 space-y-2">
                <span className="text-xs font-medium text-light-on-surface-variant dark:text-dark-on-surface-variant">
                  Total Staffing Spend
                </span>
                <p className="text-2xl font-bold tracking-[-0.02em] tabular-nums">₹{analytics.totalSpendInr}</p>
                <p className="text-xs font-normal text-light-on-surface-variant dark:text-dark-on-surface-variant">
                  Automated split GST ledger
                </p>
              </article>
            </section>
          )}

          {tab === 'shifts' && (
            <div className="grid lg:grid-cols-12 gap-6 items-start">
              {/* Left 4 cols: Fast Shift Poster + Shift List */}
              <div className="lg:col-span-4 space-y-5">
                <form
                  onSubmit={handleCreateShift}
                  className="rounded-2xl bg-light-surface dark:bg-dark-surface border border-light-outline dark:border-dark-outline p-5 space-y-3"
                >
                  <div className="flex items-center justify-between">
                    <h2 className="font-semibold text-base flex items-center gap-1.5">
                      <Plus className="w-4 h-4 text-light-primary dark:text-dark-primary" /> Fast Shift Post
                    </h2>
                    <span className="text-[11px] px-2.5 py-0.5 rounded-full bg-light-primary-container dark:bg-dark-primary-container text-light-on-primary-container dark:text-dark-on-primary-container font-semibold">
                      Free Posting
                    </span>
                  </div>

                  {templates.length > 0 && (
                    <select
                      onChange={(e) => applyTemplate(e.target.value)}
                      defaultValue=""
                      className="w-full px-3 py-2 border border-light-outline dark:border-dark-outline bg-light-background dark:bg-dark-background rounded-xl text-xs"
                    >
                      <option value="" disabled>
                        Load Saved Template...
                      </option>
                      {templates.map((t) => (
                        <option key={t.id} value={t.id}>
                          {t.templateName} ({t.requiredHeadcount} staff · ₹{t.payRate}/hr)
                        </option>
                      ))}
                    </select>
                  )}

                  <input
                    value={title}
                    onChange={(e) => setTitle(e.target.value)}
                    placeholder="Shift Title"
                    className="w-full px-3 py-2 border border-light-outline dark:border-dark-outline bg-light-background dark:bg-dark-background rounded-xl text-sm"
                    required
                  />
                  <div className="grid grid-cols-2 gap-2.5">
                    <select
                      value={venueId}
                      onChange={(e) => setVenueId(e.target.value)}
                      className="px-3 py-2 border border-light-outline dark:border-dark-outline bg-light-background dark:bg-dark-background rounded-xl text-xs"
                    >
                      {business?.venues?.map((v: any) => (
                        <option key={v.id} value={v.id}>
                          {v.name}
                        </option>
                      ))}
                    </select>
                    <select
                      value={categoryId}
                      onChange={(e) => setCategoryId(e.target.value)}
                      className="px-3 py-2 border border-light-outline dark:border-dark-outline bg-light-background dark:bg-dark-background rounded-xl text-xs"
                    >
                      {catalog.categories.map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.name}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="grid grid-cols-2 gap-2.5">
                    <input
                      type="number"
                      min={1}
                      value={headcount}
                      onChange={(e) => setHeadcount(Number(e.target.value))}
                      className="px-3 py-2 border border-light-outline dark:border-dark-outline bg-light-background dark:bg-dark-background rounded-xl text-sm font-mono"
                    />
                    <input
                      type="number"
                      min={100}
                      value={payRate}
                      onChange={(e) => setPayRate(Number(e.target.value))}
                      className="px-3 py-2 border border-light-outline dark:border-dark-outline bg-light-background dark:bg-dark-background rounded-xl text-sm font-mono"
                    />
                  </div>
                  <textarea
                    rows={2}
                    value={description}
                    onChange={(e) => setDescription(e.target.value)}
                    className="w-full px-3 py-2 border border-light-outline dark:border-dark-outline bg-light-background dark:bg-dark-background rounded-xl text-xs"
                  />
                  <input
                    value={templateName}
                    onChange={(e) => setTemplateName(e.target.value)}
                    placeholder="Optional: Save as template name"
                    className="w-full px-3 py-1.5 border border-light-outline dark:border-dark-outline bg-light-background dark:bg-dark-background rounded-xl text-xs"
                  />
                  <div className="flex items-center justify-between text-xs">
                    <label className="flex items-center gap-1.5">
                      <input type="checkbox" checked={instantBook} onChange={(e) => setInstantBook(e.target.checked)} />
                      Instant Book
                    </label>
                    <label className="flex items-center gap-1.5">
                      <input type="checkbox" checked={isSurge} onChange={(e) => setIsSurge(e.target.checked)} />
                      Weekend Surge
                    </label>
                  </div>
                  <button className="w-full min-h-[42px] rounded-full bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary font-semibold text-sm hover:opacity-90">
                    Publish Shift
                  </button>
                </form>

                <div className="rounded-2xl bg-light-surface dark:bg-dark-surface border border-light-outline dark:border-dark-outline p-4 space-y-2">
                  <h3 className="font-semibold text-xs uppercase tracking-wider text-light-on-surface-variant dark:text-dark-on-surface-variant">
                    Posted Shifts ({filteredShifts.length})
                  </h3>
                  {filteredShifts.map((s) => (
                    <div
                      key={s.id}
                      onClick={() => setSelectedShiftId(s.id)}
                      className={`p-3 rounded-xl border cursor-pointer transition ${
                        activeShift?.id === s.id
                          ? 'border-light-primary dark:border-dark-primary bg-light-surface-elevated dark:bg-dark-surface-elevated'
                          : 'border-light-outline dark:border-dark-outline hover:bg-light-background dark:hover:bg-dark-surface-elevated'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-semibold text-xs truncate">{s.title}</span>
                        <span className="text-[11px] px-2 py-0.5 rounded-full bg-light-background dark:bg-dark-background border border-light-outline dark:border-dark-outline font-medium">
                          {s.status}
                        </span>
                      </div>
                      <div className="text-[11px] font-medium text-light-on-surface-variant dark:text-dark-on-surface-variant mt-1 flex justify-between tabular-nums">
                        <span>
                          {s.filledHeadcount}/{s.requiredHeadcount} filled · <strong className="font-bold text-light-on-surface dark:text-dark-on-surface">₹{s.payRate}/hr</strong>
                        </span>
                        <button
                          onClick={(e) => {
                            e.stopPropagation();
                            handleClone(s.id);
                          }}
                          className="text-light-primary dark:text-dark-primary font-semibold hover:underline inline-flex items-center gap-1"
                        >
                          <Copy className="w-3 h-3" /> Clone
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              {/* Right 8 cols: Live Roster + Kiosk + Split Settlement */}
              <div className="lg:col-span-8 space-y-5">
                {activeShift && (
                  <div className="rounded-2xl bg-light-surface dark:bg-dark-surface border border-light-outline dark:border-dark-outline p-6 space-y-5">
                    <div className="flex flex-wrap items-start justify-between gap-4 border-b border-light-outline dark:border-dark-outline pb-4">
                      <div>
                        <h2 className="text-lg font-bold">{activeShift.title}</h2>
                        <p className="text-xs text-light-on-surface-variant dark:text-dark-on-surface-variant mt-0.5">
                          {activeShift.venue?.name} · Geofence {activeShift.venue?.geofenceRadiusM}m · Dress:{' '}
                          {activeShift.dressCode}
                        </p>
                      </div>
                      <div className="flex flex-wrap gap-2">
                        <button
                          onClick={() => handleFetchToken(activeShift.id)}
                          className="px-3.5 py-2 rounded-full bg-light-surface-elevated dark:bg-dark-surface-elevated border border-light-outline dark:border-dark-outline text-xs font-semibold flex items-center gap-1.5"
                        >
                          <QrCode className="w-3.5 h-3.5 text-light-primary dark:text-dark-primary" /> On-Site Kiosk
                        </button>
                        <button
                          onClick={() => handleRequestBackup(activeShift.id)}
                          className="px-3.5 py-2 rounded-full bg-light-warning-container dark:bg-dark-warning-container text-light-on-warning-container dark:text-dark-on-warning-container text-xs font-semibold flex items-center gap-1.5"
                        >
                          <AlertTriangle className="w-3.5 h-3.5" /> Request Backup
                        </button>
                        <button
                          onClick={() => handleOpenCheckout(activeShift.id)}
                          className="px-4 py-2 rounded-full bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary text-xs font-semibold flex items-center gap-1.5"
                        >
                          <CreditCard className="w-3.5 h-3.5" /> Gateway Checkout
                        </button>
                        <button
                          onClick={() => handleSettle(activeShift.id)}
                          className="px-3.5 py-2 rounded-full border border-light-outline dark:border-dark-outline text-xs font-semibold flex items-center gap-1.5"
                        >
                          Quick Settle
                        </button>
                        {activeShift.payments?.[0] && (
                          <button
                            onClick={() => handlePrintInvoice(activeShift.payments[0].id)}
                            className="px-3.5 py-2 rounded-full border border-light-outline dark:border-dark-outline text-xs font-semibold flex items-center gap-1.5"
                          >
                            <FileText className="w-3.5 h-3.5" /> GST Invoice
                          </button>
                        )}
                      </div>
                    </div>

                    {tokenInfo && tokenInfo.shiftId === activeShift.id && (
                      <div className="p-4 rounded-xl bg-light-background dark:bg-dark-surface-elevated border border-light-outline dark:border-dark-outline flex flex-wrap items-center justify-between gap-6">
                        <div className="space-y-1">
                          <div className="text-xs font-semibold text-light-primary dark:text-dark-primary">
                            On-Site Kiosk · Rotates in {tokenInfo.expiresInSeconds}s
                          </div>
                          <div className="text-3xl font-mono font-bold tracking-widest tabular-nums">
                            {tokenInfo.otp}
                          </div>
                          <div className="text-xs text-light-on-surface-variant dark:text-dark-on-surface-variant">
                            {tokenInfo.geofenceRadiusM}m GPS geofence enforced
                          </div>
                        </div>
                        <div className="bg-white p-2 rounded-lg border border-light-outline">
                          <QRCodeSVG value={tokenInfo.qrPayload} size={104} />
                        </div>
                      </div>
                    )}

                    <div>
                      <h3 className="font-semibold text-xs uppercase tracking-wider text-light-on-surface-variant dark:text-dark-on-surface-variant mb-3 flex items-center gap-1.5">
                        <Users className="w-4 h-4 text-light-primary dark:text-dark-primary" />
                        Applicants &amp; Live Roster ({activeShift.applications?.length || 0})
                      </h3>
                      <div className="space-y-2.5">
                        {activeShift.applications?.map((app: any) => (
                          <div
                            key={app.id}
                            className="p-3.5 rounded-xl border border-light-outline dark:border-dark-outline flex flex-wrap items-center justify-between gap-3"
                          >
                            <div>
                              <div className="font-semibold text-sm flex items-center gap-2">
                                {app.worker?.fullName}
                                {app.worker?.verifiedBadge && (
                                  <span className="text-[11px] px-2 py-0.5 rounded-full bg-light-primary-container dark:bg-dark-primary-container text-light-on-primary-container dark:text-dark-on-primary-container">
                                    Verified
                                  </span>
                                )}
                                <span className="text-[11px] font-mono text-light-primary dark:text-dark-primary tabular-nums">
                                  {app.matchScore}% match
                                </span>
                              </div>
                              <div className="text-xs text-light-on-surface-variant dark:text-dark-on-surface-variant mt-0.5 tabular-nums">
                                Reliability {app.worker?.reliabilityScore} · {app.worker?.completedShifts} shifts · ★{' '}
                                {app.worker?.avgRating} · <strong>{app.status}</strong>
                              </div>
                            </div>

                            <div className="flex flex-wrap items-center gap-1.5">
                              {app.status === 'APPLIED' && (
                                <>
                                  <button
                                    onClick={() => handleDecision(activeShift.id, app.id, 'CONFIRMED')}
                                    className="px-3.5 py-1.5 rounded-full bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary text-xs font-semibold"
                                  >
                                    Accept
                                  </button>
                                  <button
                                    onClick={() => handleDecision(activeShift.id, app.id, 'STANDBY')}
                                    className="px-3 py-1.5 rounded-full bg-light-warning-container dark:bg-dark-warning-container text-light-on-warning-container dark:text-dark-on-warning-container text-xs font-semibold"
                                  >
                                    Standby
                                  </button>
                                  <button
                                    onClick={() => handleDecision(activeShift.id, app.id, 'REJECTED')}
                                    className="px-3 py-1.5 rounded-full border border-light-outline dark:border-dark-outline text-xs font-medium"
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
                                    className="w-20 px-2.5 py-1 border border-light-outline dark:border-dark-outline bg-light-background dark:bg-dark-background rounded-lg text-xs font-mono"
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
                                    className="w-28 px-2.5 py-1 border border-light-outline dark:border-dark-outline bg-light-background dark:bg-dark-background rounded-lg text-xs"
                                  />
                                  <button
                                    onClick={() => handleApproveHours(app)}
                                    className="px-3.5 py-1.5 rounded-full bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary text-xs font-semibold flex items-center gap-1"
                                  >
                                    <CheckCircle2 className="w-3.5 h-3.5" /> Approve
                                  </button>
                                </div>
                              )}
                              {app.status === 'SETTLED' && (
                                <button
                                  onClick={() => setRatingApp(app)}
                                  className="px-3.5 py-1.5 rounded-full border border-light-outline dark:border-dark-outline text-xs font-semibold flex items-center gap-1"
                                >
                                  <Star className="w-3.5 h-3.5 text-warning" /> Rate Worker
                                </button>
                              )}
                            </div>
                          </div>
                        ))}
                        {(!activeShift.applications || activeShift.applications.length === 0) && (
                          <div className="text-xs text-light-on-surface-variant py-6 text-center border border-dashed border-light-outline dark:border-dark-outline rounded-xl">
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
              <form onSubmit={handleCreateVenue} className="rounded-2xl bg-light-surface dark:bg-dark-surface border border-light-outline dark:border-dark-outline p-6 space-y-4">
                <h2 className="font-bold text-base flex items-center gap-2">
                  <MapPin className="w-5 h-5 text-light-primary dark:text-dark-primary" /> Add Branch / Venue Geofence
                </h2>
                <input placeholder="Venue Name" value={vName} onChange={(e) => setVName(e.target.value)} className="w-full px-3 py-2 border border-light-outline dark:border-dark-outline bg-light-background dark:bg-dark-background rounded-xl text-sm" required />
                <input placeholder="Street Address" value={vAddr} onChange={(e) => setVAddr(e.target.value)} className="w-full px-3 py-2 border border-light-outline dark:border-dark-outline bg-light-background dark:bg-dark-background rounded-xl text-sm" required />
                <div className="grid grid-cols-3 gap-2">
                  <input value={vLat} onChange={(e) => setVLat(e.target.value)} className="px-3 py-2 border border-light-outline dark:border-dark-outline bg-light-background dark:bg-dark-background rounded-xl text-sm font-mono" />
                  <input value={vLng} onChange={(e) => setVLng(e.target.value)} className="px-3 py-2 border border-light-outline dark:border-dark-outline bg-light-background dark:bg-dark-background rounded-xl text-sm font-mono" />
                  <input value={vRadius} onChange={(e) => setVRadius(e.target.value)} className="px-3 py-2 border border-light-outline dark:border-dark-outline bg-light-background dark:bg-dark-background rounded-xl text-sm font-mono" />
                </div>
                <button className="px-5 py-2.5 rounded-full bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary text-sm font-semibold">
                  Save Venue
                </button>
              </form>

              <div className="space-y-6">
                <form onSubmit={handleSubmitGstKyc} className="rounded-2xl bg-light-surface dark:bg-dark-surface border border-light-outline dark:border-dark-outline p-6 space-y-3">
                  <h2 className="font-bold text-base">GSTIN &amp; Business Verification</h2>
                  <input value={gstinInput} onChange={(e) => setGstinInput(e.target.value)} placeholder="15-character GSTIN" className="w-full px-3 py-2 border border-light-outline dark:border-dark-outline bg-light-background dark:bg-dark-background rounded-xl text-sm font-mono uppercase" required />
                  <button className="px-5 py-2 rounded-full bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary text-xs font-semibold">
                    Submit GST for Verification
                  </button>
                </form>

                <div className="rounded-2xl bg-light-surface dark:bg-dark-surface border border-light-outline dark:border-dark-outline p-6 space-y-3">
                  <h2 className="font-bold text-base flex items-center gap-2">
                    <Building2 className="w-5 h-5 text-light-primary dark:text-dark-primary" /> Active Venues ({business?.venues?.length || 0})
                  </h2>
                  {business?.venues?.map((v: any) => (
                    <div key={v.id} className="p-3.5 rounded-xl border border-light-outline dark:border-dark-outline bg-light-background dark:bg-dark-surface-elevated">
                      <div className="font-semibold text-sm">{v.name}</div>
                      <div className="text-xs text-light-on-surface-variant dark:text-dark-on-surface-variant mt-0.5">{v.address}</div>
                      <div className="text-xs text-light-primary dark:text-dark-primary mt-1 font-mono tabular-nums">
                        ({v.lat}, {v.lng}) · Geofence {v.geofenceRadiusM}m
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}

          {checkoutModal && (
            <div className="fixed inset-0 bg-black/50 flex items-center justify-center p-4 z-50">
              <div className="rounded-2xl bg-light-surface dark:bg-dark-surface border border-light-outline dark:border-dark-outline max-w-lg w-full p-6 space-y-4">
                <div>
                  <span className="text-[11px] font-medium px-2.5 py-0.5 rounded-full bg-light-primary-container dark:bg-dark-primary-container text-light-on-primary-container dark:text-dark-on-primary-container">
                    Razorpay Route · {checkoutModal.order?.mode === 'live' ? 'Live' : 'HMAC Sandbox'}
                  </span>
                  <h3 className="text-lg font-bold tracking-[-0.015em] mt-2">Confirm Gateway Split Settlement</h3>
                </div>
                <div className="text-sm space-y-2.5 border-y border-light-outline dark:border-dark-outline py-3.5 tabular-nums">
                  <div className="flex justify-between">
                    <span>Gateway Order</span>
                    <strong className="font-mono text-xs font-semibold">{checkoutModal.order?.gatewayOrderId}</strong>
                  </div>
                  <div className="flex justify-between">
                    <span>Gross Worker Wages ({checkoutModal.breakdown?.workersCount} workers)</span>
                    <span className="font-bold">₹{checkoutModal.breakdown?.grossWageAmount}</span>
                  </div>
                  <div className="flex justify-between">
                    <span>Platform Fee ({checkoutModal.breakdown?.feePercentApplied}%)</span>
                    <span className="font-bold">₹{checkoutModal.breakdown?.platformFeeAmount}</span>
                  </div>
                  <div className="flex justify-between">
                    <span>GST (18% on fee)</span>
                    <span className="font-bold">₹{checkoutModal.breakdown?.gstOnFeeAmount}</span>
                  </div>
                  <div className="flex justify-between font-bold text-base pt-2.5 border-t border-light-outline dark:border-dark-outline">
                    <span>Total Payable</span>
                    <span className="font-bold text-light-primary dark:text-dark-primary">₹{checkoutModal.breakdown?.totalPaidAmount}</span>
                  </div>
                </div>
                <div className="flex gap-2">
                  <button
                    onClick={handleConfirmGatewayCheckout}
                    className="flex-1 py-2.5 rounded-full bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary font-semibold text-sm"
                  >
                    Authorize &amp; Route Split Payout
                  </button>
                  <button
                    onClick={() => setCheckoutModal(null)}
                    className="px-4 py-2.5 rounded-full border border-light-outline dark:border-dark-outline text-sm font-medium"
                  >
                    Cancel
                  </button>
                </div>
              </div>
            </div>
          )}

          {invoiceModal && (
            <div className="fixed inset-0 bg-black/50 flex items-center justify-center p-4 z-50">
              <div className="rounded-2xl bg-light-surface dark:bg-dark-surface border border-light-outline dark:border-dark-outline max-w-lg w-full p-6 space-y-4">
                <h3 className="text-lg font-bold tracking-[-0.015em]">GST Split Settlement Receipt</h3>
                <div className="text-sm space-y-2.5 border-y border-light-outline dark:border-dark-outline py-3.5 tabular-nums">
                  <div className="flex justify-between"><span>Invoice #</span><strong className="font-mono font-semibold">{invoiceModal.payment.invoiceNumber}</strong></div>
                  <div className="flex justify-between"><span>Gateway Order</span><span className="font-mono text-xs">{invoiceModal.payment.gatewayOrderId}</span></div>
                  <div className="flex justify-between"><span>Gross Worker Wages</span><span className="font-bold">₹{invoiceModal.payment.grossWageAmount}</span></div>
                  <div className="flex justify-between"><span>Platform Fee ({invoiceModal.feePercentApplied ?? 10}%)</span><span className="font-bold">₹{invoiceModal.payment.platformFeeAmount}</span></div>
                  <div className="flex justify-between"><span>GST (18% on fee)</span><span className="font-bold">₹{invoiceModal.payment.gstOnFeeAmount}</span></div>
                  <div className="flex justify-between font-bold text-base pt-2.5 border-t border-light-outline dark:border-dark-outline">
                    <span>Total Settled</span><span className="font-bold">₹{invoiceModal.payment.totalPaidAmount}</span>
                  </div>
                </div>
                {invoiceModal.workerPayouts?.length > 0 && (
                  <div className="space-y-1.5 text-xs">
                    <div className="font-semibold text-light-on-surface-variant dark:text-dark-on-surface-variant">Worker Split Transfers</div>
                    {invoiceModal.workerPayouts.map((w: any, idx: number) => (
                      <div key={idx} className="flex justify-between items-center p-2 rounded-lg bg-light-background dark:bg-dark-surface-elevated">
                        <span>{w.workerName || w.upiVpa || 'Worker'} · <span className="font-mono">{w.utr || 'SETTLED'}</span></span>
                        <strong className="font-bold tabular-nums">₹{w.netWage}</strong>
                      </div>
                    ))}
                  </div>
                )}
                <div className="flex gap-2">
                  <button onClick={() => handlePrintInvoice(invoiceModal.payment.id)} className="flex-1 py-2.5 rounded-full border border-light-primary dark:border-dark-primary text-light-primary dark:text-dark-primary font-semibold text-sm">
                    Print / Save PDF Invoice
                  </button>
                  <button onClick={() => setInvoiceModal(null)} className="flex-1 py-2.5 rounded-full bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary font-semibold text-sm">
                    Close
                  </button>
                </div>
              </div>
            </div>
          )}

          {ratingApp && (
            <div className="fixed inset-0 bg-black/50 flex items-center justify-center p-4 z-50">
              <form onSubmit={handleSubmitRating} className="rounded-2xl bg-light-surface dark:bg-dark-surface border border-light-outline dark:border-dark-outline max-w-md w-full p-6 space-y-4">
                <h3 className="text-lg font-bold">Rate {ratingApp.worker?.fullName}</h3>
                <select value={ratingStars} onChange={(e) => setRatingStars(Number(e.target.value))} className="w-full px-3 py-2 border border-light-outline dark:border-dark-outline bg-light-background dark:bg-dark-background rounded-xl text-sm">
                  {[5, 4, 3, 2, 1].map((n) => (
                    <option key={n} value={n}>{n} Stars</option>
                  ))}
                </select>
                <textarea value={ratingComment} onChange={(e) => setRatingComment(e.target.value)} rows={3} className="w-full px-3 py-2 border border-light-outline dark:border-dark-outline bg-light-background dark:bg-dark-background rounded-xl text-sm" />
                <div className="flex gap-2">
                  <button className="flex-1 py-2.5 rounded-full bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary text-sm font-semibold">Submit Review</button>
                  <button type="button" onClick={() => setRatingApp(null)} className="px-4 py-2.5 rounded-full border border-light-outline dark:border-dark-outline text-sm">Cancel</button>
                </div>
              </form>
            </div>
          )}
        </main>
      </div>
    </div>
  );
}
