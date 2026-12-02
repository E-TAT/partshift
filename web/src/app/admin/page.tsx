'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { apiFetch, API_URL, logout } from '@/lib/api';
import {
  ShieldAlert,
  CheckCircle,
  XCircle,
  Map,
  Sliders,
  TrendingUp,
  LogOut,
  Eye,
  Users,
  Clock,
  SunMoon,
  Shield,
  Verified,
} from 'lucide-react';

export default function AdminConsole() {
  const router = useRouter();
  const [data, setData] = useState<any>(null);
  const [tab, setTab] = useState<'kyc' | 'disputes' | 'moderation' | 'pricing' | 'cities' | 'users' | 'surge'>('kyc');
  const [msg, setMsg] = useState('');
  const [inspectKyc, setInspectKyc] = useState<any>(null);

  const [ruleName, setRuleName] = useState('Festival Surge Fee');
  const [feePct, setFeePct] = useState('12');
  const [minWage, setMinWage] = useState('150');

  const [cityName, setCityName] = useState('');
  const [cityState, setCityState] = useState('');
  const [catSlug, setCatSlug] = useState('');
  const [catName, setCatName] = useState('');
  const [catWage, setCatWage] = useState('140');

  async function loadOverview() {
    try {
      const res = await apiFetch('/admin/overview?city=Bengaluru');
      setData(res);
    } catch {
      router.push('/');
    }
  }

  useEffect(() => {
    loadOverview();
  }, []);

  async function handleKyc(id: string, decision: 'VERIFIED' | 'REJECTED') {
    await apiFetch(`/admin/kyc/${id}/decision`, {
      method: 'POST',
      body: JSON.stringify({ decision, note: decision === 'VERIFIED' ? 'OCR & Selfie verified' : 'Blurry document' }),
    });
    setInspectKyc(null);
    setMsg(`KYC submission marked ${decision}`);
    await loadOverview();
  }

  async function handleResolveDispute(id: string, issueStrike: boolean) {
    await apiFetch(`/admin/disputes/${id}/resolve`, {
      method: 'POST',
      body: JSON.stringify({
        resolutionNote: issueStrike ? 'Strike issued per attendance log' : 'Resolved amicably',
        issueStrike,
      }),
    });
    setMsg('Dispute resolved');
    await loadOverview();
  }

  async function handleModerateShift(id: string, decision: 'OPEN' | 'BLOCKED') {
    await apiFetch(`/admin/shifts/${id}/moderate`, {
      method: 'POST',
      body: JSON.stringify({ decision, reason: decision === 'BLOCKED' ? 'Policy violation' : 'Approved by Ops' }),
    });
    setMsg(`Shift marked ${decision}`);
    await loadOverview();
  }

  async function handleAddRule(e: React.FormEvent) {
    e.preventDefault();
    await apiFetch('/admin/pricing-rules', {
      method: 'POST',
      body: JSON.stringify({
        name: ruleName,
        feePercent: Number(feePct),
        minWageFloor: Number(minWage),
        isSurge: true,
      }),
    });
    setMsg('Pricing rule saved!');
    await loadOverview();
  }

  async function handleAddCity(e: React.FormEvent) {
    e.preventDefault();
    await apiFetch('/admin/cities', {
      method: 'POST',
      body: JSON.stringify({ name: cityName, state: cityState, lat: 18.5204, lng: 73.8567, isActive: true }),
    });
    setCityName('');
    setCityState('');
    setMsg('City added to rollout!');
    await loadOverview();
  }

  async function handleAddCategory(e: React.FormEvent) {
    e.preventDefault();
    await apiFetch('/admin/categories', {
      method: 'POST',
      body: JSON.stringify({
        slug: catSlug.toLowerCase().replace(/\s+/g, '-'),
        name: catName,
        minHourlyWage: Number(catWage),
        defaultDress: 'Smart Casual Workwear',
        isActive: true,
      }),
    });
    setCatSlug('');
    setCatName('');
    setMsg('Category saved!');
    await loadOverview();
  }

  async function handleUserStatus(userId: string, status: 'ACTIVE' | 'SUSPENDED') {
    await apiFetch(`/admin/users/${userId}/status`, {
      method: 'PATCH',
      body: JSON.stringify({ status }),
    });
    setMsg(`User status updated to ${status}`);
    await loadOverview();
  }

  async function handleRunScheduler() {
    const res = await apiFetch('/admin/scheduler/run', { method: 'POST' });
    setMsg(`Scheduler ran: ${res.remindersSent} reminder(s), ${res.noShowsFlagged} no-show(s) flagged.`);
    await loadOverview();
  }

  function resolveMediaUrl(url?: string) {
    if (!url) return '';
    if (url.startsWith('/api/v1')) {
      return `${API_URL.replace(/\/api\/v1$/, '')}${url}`;
    }
    return url;
  }

  const pendingKycCount = data?.kycQueue?.filter((k: any) => k.status === 'PENDING_REVIEW')?.length || 0;
  const openDisputesCount = data?.disputes?.filter((d: any) => d.status !== 'RESOLVED')?.length || 0;
  const flaggedCount = data?.flaggedShifts?.length || 0;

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
            <span className="text-xs font-medium text-light-on-surface-variant dark:text-dark-on-surface-variant">Ops</span>
          </div>

          <nav className="flex flex-col gap-1 text-sm font-medium">
            {[
              { id: 'kyc', label: 'KYC Queue', badge: pendingKycCount, icon: Verified },
              { id: 'disputes', label: 'Disputes', badge: openDisputesCount, icon: ShieldAlert },
              { id: 'moderation', label: 'AI Trust Flags', badge: flaggedCount, icon: Shield },
              { id: 'pricing', label: 'Pricing Engine', icon: Sliders },
              { id: 'cities', label: 'Cities & Categories', icon: Map },
              { id: 'users', label: 'Users & Strikes', icon: Users },
              { id: 'surge', label: '7-Day Surge', icon: TrendingUp },
            ].map((item) => {
              const Icon = item.icon;
              return (
                <button
                  key={item.id}
                  onClick={() => setTab(item.id as any)}
                  className={`flex items-center justify-between px-3 py-2.5 rounded-xl transition ${
                    tab === item.id
                      ? 'bg-light-surface-elevated dark:bg-dark-surface-elevated border border-light-outline/60 dark:border-dark-outline/60'
                      : 'text-light-on-surface-variant dark:text-dark-on-surface-variant hover:bg-light-background dark:hover:bg-dark-surface-elevated'
                  }`}
                >
                  <span className="flex items-center gap-2.5">
                    <Icon className="w-4 h-4 text-light-primary dark:text-dark-primary" />
                    <span>{item.label}</span>
                  </span>
                  {item.badge !== undefined && <span className="text-xs font-mono tabular-nums">{item.badge}</span>}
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
            <h1 className="text-xl font-bold tracking-[-0.02em]">Operations &amp; Trust Console</h1>
            <p className="text-xs font-normal text-light-on-surface-variant dark:text-dark-on-surface-variant mt-0.5">
              KYC verification, AI spam moderation, disputes &amp; surge pricing
            </p>
          </div>
          <div className="flex items-center gap-2 flex-wrap">
            <button
              onClick={handleRunScheduler}
              className="px-4 py-2 rounded-full bg-light-warning-container dark:bg-dark-warning-container text-light-on-warning-container dark:text-dark-on-warning-container text-xs font-semibold flex items-center gap-1.5"
            >
              <Clock className="w-3.5 h-3.5" /> Run Scheduler
            </button>
            <div className="flex lg:hidden flex-wrap gap-1">
              {(['kyc', 'disputes', 'moderation', 'pricing', 'cities', 'users', 'surge'] as const).map((t) => (
                <button
                  key={t}
                  onClick={() => setTab(t)}
                  className={`px-2.5 py-1 rounded-full text-xs font-medium capitalize ${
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
          {msg && (
            <div className="p-3.5 rounded-xl bg-light-primary-container dark:bg-dark-primary-container text-light-on-primary-container dark:text-dark-on-primary-container text-xs font-semibold">
              {msg}
            </div>
          )}

          {/* 4-Column Operations KPIs */}
          <section className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <article className="rounded-2xl bg-light-surface dark:bg-dark-surface border border-light-outline dark:border-dark-outline p-5 space-y-2">
              <span className="text-xs font-medium text-light-on-surface-variant dark:text-dark-on-surface-variant">Pending KYC</span>
              <p className="text-2xl font-bold tracking-[-0.02em] tabular-nums">{pendingKycCount}</p>
            </article>
            <article className="rounded-2xl bg-light-surface dark:bg-dark-surface border border-light-outline dark:border-dark-outline p-5 space-y-2">
              <span className="text-xs font-medium text-light-on-surface-variant dark:text-dark-on-surface-variant">Open Disputes</span>
              <p className="text-2xl font-bold tracking-[-0.02em] tabular-nums">{openDisputesCount}</p>
            </article>
            <article className="rounded-2xl bg-light-surface dark:bg-dark-surface border border-light-outline dark:border-dark-outline p-5 space-y-2">
              <span className="text-xs font-medium text-light-on-surface-variant dark:text-dark-on-surface-variant">AI-Flagged Shifts</span>
              <p className="text-2xl font-bold tracking-[-0.02em] tabular-nums">{flaggedCount}</p>
            </article>
            <article className="rounded-2xl bg-light-surface dark:bg-dark-surface border border-light-outline dark:border-dark-outline p-5 space-y-2">
              <span className="text-xs font-medium text-light-on-surface-variant dark:text-dark-on-surface-variant">Active Cities</span>
              <p className="text-2xl font-bold tracking-[-0.02em] tabular-nums">{data?.cities?.length || 0}</p>
            </article>
          </section>

          {tab === 'kyc' && (
            <div className="rounded-2xl bg-light-surface dark:bg-dark-surface border border-light-outline dark:border-dark-outline p-6 space-y-4">
              <h2 className="font-bold text-base">KYC Verification Queue (OCR + Liveness Assisted)</h2>
              <div className="space-y-3">
                {data?.kycQueue?.map((k: any) => (
                  <div key={k.id} className="p-4 rounded-xl border border-light-outline dark:border-dark-outline flex flex-wrap items-center justify-between gap-4">
                    <div>
                      <div className="font-semibold text-sm">
                        {k.user?.workerProfile?.fullName || k.user?.businessProfile?.companyName || k.user?.phone} ·{' '}
                        <span className="font-mono">{k.docType} ({k.maskedNumber})</span>
                      </div>
                      <div className="text-xs text-light-on-surface-variant dark:text-dark-on-surface-variant mt-1 tabular-nums">
                        Liveness {Math.round(k.livenessScore * 100)}% · Face Match {Math.round(k.faceMatchScore * 100)}% ·{' '}
                        <strong>{k.status}</strong>
                      </div>
                    </div>
                    <div className="flex gap-2">
                      <button onClick={() => setInspectKyc(k)} className="px-3.5 py-1.5 rounded-full border border-light-outline dark:border-dark-outline text-xs font-semibold flex items-center gap-1">
                        <Eye className="w-3.5 h-3.5" /> Inspect Docs
                      </button>
                      {k.status === 'PENDING_REVIEW' && (
                        <>
                          <button onClick={() => handleKyc(k.id, 'VERIFIED')} className="px-3.5 py-1.5 rounded-full bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary text-xs font-semibold flex items-center gap-1">
                            <CheckCircle className="w-3.5 h-3.5" /> Approve
                          </button>
                          <button onClick={() => handleKyc(k.id, 'REJECTED')} className="px-3.5 py-1.5 rounded-full bg-light-error-container dark:bg-dark-error-container text-light-on-error-container dark:text-dark-on-error-container text-xs font-semibold flex items-center gap-1">
                            <XCircle className="w-3.5 h-3.5" /> Reject
                          </button>
                        </>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {tab === 'disputes' && (
            <div className="rounded-2xl bg-light-surface dark:bg-dark-surface border border-light-outline dark:border-dark-outline p-6 space-y-4">
              <h2 className="font-bold text-base">Dispute &amp; No-Show Resolution</h2>
              {data?.disputes?.length === 0 && <div className="text-sm text-light-on-surface-variant py-6">No active disputes.</div>}
              {data?.disputes?.map((d: any) => (
                <div key={d.id} className="p-4 rounded-xl border border-light-outline dark:border-dark-outline flex justify-between items-center">
                  <div>
                    <div className="font-semibold text-sm">{d.category} ({d.status})</div>
                    <div className="text-xs text-light-on-surface-variant">{d.description}</div>
                  </div>
                  {d.status !== 'RESOLVED' && (
                    <div className="flex gap-2">
                      <button onClick={() => handleResolveDispute(d.id, false)} className="px-3.5 py-1.5 rounded-full border border-light-outline text-xs font-medium">Close Without Strike</button>
                      <button onClick={() => handleResolveDispute(d.id, true)} className="px-3.5 py-1.5 rounded-full bg-error text-white text-xs font-semibold">Issue Strike</button>
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}

          {tab === 'moderation' && (
            <div className="rounded-2xl bg-light-surface dark:bg-dark-surface border border-light-outline dark:border-dark-outline p-6 space-y-4">
              <h2 className="font-bold text-base">AI-Flagged Shift Moderation Queue</h2>
              {data?.flaggedShifts?.length === 0 && <div className="text-sm text-light-on-surface-variant py-6">No flagged shifts pending moderation.</div>}
              {data?.flaggedShifts?.map((s: any) => (
                <div key={s.id} className="p-4 rounded-xl border border-light-outline dark:border-dark-outline flex justify-between items-center">
                  <div>
                    <div className="font-semibold text-sm">{s.title} — ₹{s.payRate}/hr</div>
                    <div className="text-xs text-error">{s.moderationReason}</div>
                  </div>
                  <div className="flex gap-2">
                    <button onClick={() => handleModerateShift(s.id, 'OPEN')} className="px-3.5 py-1.5 rounded-full bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary text-xs font-semibold">Approve</button>
                    <button onClick={() => handleModerateShift(s.id, 'BLOCKED')} className="px-3.5 py-1.5 rounded-full bg-error text-white text-xs font-semibold">Block</button>
                  </div>
                </div>
              ))}
            </div>
          )}

          {tab === 'pricing' && (
            <div className="grid md:grid-cols-2 gap-6">
              <form onSubmit={handleAddRule} className="rounded-2xl bg-light-surface dark:bg-dark-surface border border-light-outline dark:border-dark-outline p-6 space-y-3">
                <h2 className="font-bold text-base">Commission &amp; Pricing Engine</h2>
                <input value={ruleName} onChange={(e) => setRuleName(e.target.value)} className="w-full px-3 py-2 border border-light-outline dark:border-dark-outline bg-light-background dark:bg-dark-background rounded-xl text-sm" />
                <div className="grid grid-cols-2 gap-3">
                  <input value={feePct} onChange={(e) => setFeePct(e.target.value)} className="px-3 py-2 border border-light-outline dark:border-dark-outline bg-light-background dark:bg-dark-background rounded-xl text-sm font-mono" />
                  <input value={minWage} onChange={(e) => setMinWage(e.target.value)} className="px-3 py-2 border border-light-outline dark:border-dark-outline bg-light-background dark:bg-dark-background rounded-xl text-sm font-mono" />
                </div>
                <button className="px-5 py-2 rounded-full bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary text-sm font-semibold">Save Rule</button>
              </form>
              <div className="rounded-2xl bg-light-surface dark:bg-dark-surface border border-light-outline dark:border-dark-outline p-6 space-y-2">
                <h3 className="font-bold text-sm">Active Commission Rules</h3>
                {data?.pricingRules?.map((r: any) => (
                  <div key={r.id} className="p-3 rounded-xl border border-light-outline dark:border-dark-outline text-sm flex justify-between">
                    <span>{r.name}</span>
                    <strong className="font-bold tabular-nums">{r.feePercent}% · Floor ₹{r.minWageFloor}/hr</strong>
                  </div>
                ))}
              </div>
            </div>
          )}

          {tab === 'cities' && (
            <div className="grid md:grid-cols-2 gap-6">
              <div className="space-y-5">
                <form onSubmit={handleAddCity} className="rounded-2xl bg-light-surface dark:bg-dark-surface border border-light-outline dark:border-dark-outline p-6 space-y-3">
                  <h2 className="font-bold text-base">Launch Cities</h2>
                  <input value={cityName} onChange={(e) => setCityName(e.target.value)} placeholder="City Name (e.g. Pune)" className="w-full px-3 py-2 border border-light-outline dark:border-dark-outline bg-light-background dark:bg-dark-background rounded-xl text-sm" required />
                  <input value={cityState} onChange={(e) => setCityState(e.target.value)} placeholder="State" className="w-full px-3 py-2 border border-light-outline dark:border-dark-outline bg-light-background dark:bg-dark-background rounded-xl text-sm" required />
                  <button className="px-5 py-2 rounded-full bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary text-sm font-semibold">Add City</button>
                </form>

                <form onSubmit={handleAddCategory} className="rounded-2xl bg-light-surface dark:bg-dark-surface border border-light-outline dark:border-dark-outline p-6 space-y-3">
                  <h2 className="font-bold text-base">Job Categories</h2>
                  <input value={catName} onChange={(e) => setCatName(e.target.value)} placeholder="Category Name" className="w-full px-3 py-2 border border-light-outline dark:border-dark-outline bg-light-background dark:bg-dark-background rounded-xl text-sm" required />
                  <div className="grid grid-cols-2 gap-2">
                    <input value={catSlug} onChange={(e) => setCatSlug(e.target.value)} placeholder="slug" className="px-3 py-2 border border-light-outline dark:border-dark-outline bg-light-background dark:bg-dark-background rounded-xl text-sm" required />
                    <input value={catWage} onChange={(e) => setCatWage(e.target.value)} placeholder="Min ₹/hr" className="px-3 py-2 border border-light-outline dark:border-dark-outline bg-light-background dark:bg-dark-background rounded-xl text-sm font-mono" required />
                  </div>
                  <button className="px-5 py-2 rounded-full bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary text-sm font-semibold">Save Category</button>
                </form>
              </div>
              <div className="rounded-2xl bg-light-surface dark:bg-dark-surface border border-light-outline dark:border-dark-outline p-6 space-y-3">
                <h3 className="font-bold text-base">Enabled Cities &amp; Categories</h3>
                <div className="flex flex-wrap gap-2">
                  {data?.cities?.map((c: any) => (
                    <span key={c.id} className="px-3 py-1 rounded-full bg-light-surface-elevated dark:bg-dark-surface-elevated border border-light-outline dark:border-dark-outline text-xs font-semibold">
                      {c.name}, {c.state}
                    </span>
                  ))}
                </div>
                <div className="flex flex-wrap gap-2 pt-3">
                  {data?.categories?.map((cat: any) => (
                    <span key={cat.id} className="px-3 py-1 rounded-full bg-light-primary-container dark:bg-dark-primary-container text-light-on-primary-container dark:text-dark-on-primary-container text-xs font-semibold">
                      {cat.name} (Min ₹{cat.minHourlyWage}/hr)
                    </span>
                  ))}
                </div>
              </div>
            </div>
          )}

          {tab === 'users' && (
            <div className="rounded-2xl bg-light-surface dark:bg-dark-surface border border-light-outline dark:border-dark-outline p-6 space-y-3">
              <h2 className="font-bold text-base">User Accounts &amp; Strikes</h2>
              {data?.users?.map((u: any) => (
                <div key={u.id} className="p-3.5 rounded-xl border border-light-outline dark:border-dark-outline flex items-center justify-between text-sm">
                  <div>
                    <strong>{u.workerProfile?.fullName || u.businessProfile?.companyName || u.phone}</strong> ({u.role}) ·{' '}
                    <span className="font-mono text-xs text-light-on-surface-variant">{u.phone}</span> · <strong>{u.status}</strong>
                  </div>
                  {u.role !== 'ADMIN' && (
                    <button
                      onClick={() => handleUserStatus(u.id, u.status === 'ACTIVE' ? 'SUSPENDED' : 'ACTIVE')}
                      className={`px-3.5 py-1.5 rounded-full text-xs font-semibold ${
                        u.status === 'ACTIVE'
                          ? 'bg-light-error-container dark:bg-dark-error-container text-light-on-error-container dark:text-dark-on-error-container'
                          : 'bg-light-primary-container dark:bg-dark-primary-container text-light-on-primary-container dark:text-dark-on-primary-container'
                      }`}
                    >
                      {u.status === 'ACTIVE' ? 'Suspend' : 'Restore'}
                    </button>
                  )}
                </div>
              ))}
            </div>
          )}

          {tab === 'surge' && (
            <div className="rounded-2xl bg-light-surface dark:bg-dark-surface border border-light-outline dark:border-dark-outline p-6 space-y-4">
              <h2 className="font-bold text-base">AI Demand Surge Prediction (Next 7 Days)</h2>
              <div className="grid sm:grid-cols-4 lg:grid-cols-7 gap-3">
                {data?.surgeForecast?.forecasts?.map((f: any, idx: number) => (
                  <div
                    key={idx}
                    className={`p-4 rounded-xl border ${
                      f.surgeExpected
                        ? 'bg-light-warning-container/40 dark:bg-dark-warning-container/40 border-warning'
                        : 'bg-light-background dark:bg-dark-surface-elevated border-light-outline dark:border-dark-outline'
                    }`}
                  >
                    <div className="font-semibold text-xs">{f.day}</div>
                    <div className="text-2xl font-bold tracking-[-0.02em] tabular-nums mt-1">{f.demandIndex}x</div>
                    <div className="text-[11px] text-light-on-surface-variant dark:text-dark-on-surface-variant mt-1">
                      +{f.recommendedStandbyBufferPct}% standby
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {inspectKyc && (
            <div className="fixed inset-0 bg-black/50 flex items-center justify-center p-4 z-50">
              <div className="rounded-2xl bg-light-surface dark:bg-dark-surface border border-light-outline dark:border-dark-outline max-w-xl w-full p-6 space-y-4">
                <h3 className="text-lg font-bold">
                  Inspect KYC — {inspectKyc.docType} ({inspectKyc.maskedNumber})
                </h3>
                <div className="grid grid-cols-2 gap-3 text-xs">
                  <div className="border border-light-outline dark:border-dark-outline rounded-xl p-2 space-y-1">
                    <div className="font-semibold">ID Front</div>
                    {inspectKyc.frontImageUrl?.startsWith('/api/') ? (
                      <img src={resolveMediaUrl(inspectKyc.frontImageUrl)} alt="ID Front" className="w-full h-40 object-cover rounded-lg" />
                    ) : (
                      <div className="h-24 flex items-center justify-center bg-light-background dark:bg-dark-surface-elevated">Sandbox Doc Preview</div>
                    )}
                  </div>
                  <div className="border border-light-outline dark:border-dark-outline rounded-xl p-2 space-y-1">
                    <div className="font-semibold">Live Selfie</div>
                    {inspectKyc.selfieImageUrl?.startsWith('/api/') ? (
                      <img src={resolveMediaUrl(inspectKyc.selfieImageUrl)} alt="Selfie" className="w-full h-40 object-cover rounded-lg" />
                    ) : (
                      <div className="h-24 flex items-center justify-center bg-light-background dark:bg-dark-surface-elevated">Sandbox Selfie Preview</div>
                    )}
                  </div>
                </div>
                <div className="flex gap-2">
                  {inspectKyc.status === 'PENDING_REVIEW' && (
                    <>
                      <button onClick={() => handleKyc(inspectKyc.id, 'VERIFIED')} className="flex-1 py-2.5 rounded-full bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary text-sm font-semibold">
                        Approve &amp; Verify
                      </button>
                      <button onClick={() => handleKyc(inspectKyc.id, 'REJECTED')} className="flex-1 py-2.5 rounded-full bg-error text-white text-sm font-semibold">
                        Reject
                      </button>
                    </>
                  )}
                  <button onClick={() => setInspectKyc(null)} className="px-4 py-2.5 rounded-full border border-light-outline text-sm">Close</button>
                </div>
              </div>
            </div>
          )}
        </main>
      </div>
    </div>
  );
}
