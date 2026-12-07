'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { ApiError, apiFetch, fetchProtectedMediaBlobUrl, logout } from '@/lib/api';
import { ThemeToggle } from '@/components/ThemeToggle';
import { NotificationCenter } from '@/components/NotificationCenter';
import {
  AccessDeniedScreen,
  OfflineBanner,
  SectionErrorCard,
  SessionExpiredBanner,
  SessionVerifyErrorCard,
  ShiftCardSkeleton,
} from '@/components/PortalFeedback';
import {
  CheckCircle,
  Clock,
  Eye,
  Flag,
  History,
  LogOut,
  Map,
  Shield,
  ShieldAlert,
  Sliders,
  TrendingUp,
  Users,
  Verified,
  X,
  XCircle,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';

type AdminTab = 'kyc' | 'moderation' | 'reports' | 'disputes' | 'pricing' | 'cities' | 'users' | 'surge';

const PRESET_REJECTION_REASONS = [
  { code: 'BLURRY_ID', label: 'Blurry or unreadable ID' },
  { code: 'SELFIE_MISMATCH', label: 'Selfie mismatch / poor lighting' },
  { code: 'UNDERAGE', label: 'Underage (<18)' },
  { code: 'GSTIN_MISMATCH', label: 'GSTIN / business document mismatch' },
];

export default function AdminConsole() {
  const router = useRouter();

  const [authState, setAuthState] = useState<'loading' | 'ok' | 'expired' | 'denied' | 'error'>('loading');
  const [authErrMsg, setAuthErrMsg] = useState('');
  const [retryingAuth, setRetryingAuth] = useState(false);
  const [authUser, setAuthUser] = useState<any>(null);

  const [data, setData] = useState<any>(null);
  const [reports, setReports] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadErr, setLoadErr] = useState('');

  const [tab, setTab] = useState<AdminTab>('kyc');
  const [msg, setMsg] = useState('');
  const [errMsg, setErrMsg] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);

  // Evidence Viewer Modal state (PS-15)
  const [inspectKyc, setInspectKyc] = useState<any>(null);
  const [zoomPct, setZoomPct] = useState<number>(100);
  const [frontBlob, setFrontBlob] = useState<{ url: string | null; loading: boolean; error?: string }>({
    url: null,
    loading: false,
  });
  const [selfieBlob, setSelfieBlob] = useState<{ url: string | null; loading: boolean; error?: string }>({
    url: null,
    loading: false,
  });
  const [rejectPreset, setRejectPreset] = useState(PRESET_REJECTION_REASONS[0].label);
  const [rejectNote, setRejectNote] = useState('');
  const [showRejectBox, setShowRejectBox] = useState(false);

  const modalCloseBtnRef = useRef<HTMLButtonElement | null>(null);
  const evidenceModalRef = useRef<HTMLDivElement | null>(null);
  const lastTriggerRef = useRef<HTMLElement | null>(null);

  // Reports resolution note map
  const [reportNoteMap, setReportNoteMap] = useState<Record<string, string>>({});

  // Pricing / Cities / Categories / Surge city
  const [ruleName, setRuleName] = useState('Festival Surge Fee');
  const [feePct, setFeePct] = useState('12');
  const [minWage, setMinWage] = useState('150');
  const [cityName, setCityName] = useState('');
  const [cityState, setCityState] = useState('');
  const [catSlug, setCatSlug] = useState('');
  const [catName, setCatName] = useState('');
  const [catWage, setCatWage] = useState('140');
  const [surgeCity, setSurgeCity] = useState('Bengaluru');
  const [surgeData, setSurgeData] = useState<any>(null);
  const [surgeErr, setSurgeErr] = useState('');

  const loadOverview = useCallback(async () => {
    setLoading(true);
    setLoadErr('');
    const [ovRes, repRes] = await Promise.allSettled([
      apiFetch<any>(`/admin/overview?city=${encodeURIComponent(surgeCity)}`),
      apiFetch<any[]>('/admin/reports'),
    ]);

    if (ovRes.status === 'rejected' && ovRes.reason instanceof ApiError && ovRes.reason.status === 401) {
      setAuthState('expired');
      return;
    }

    if (ovRes.status === 'fulfilled') {
      setData(ovRes.value);
      setSurgeData(ovRes.value?.surgeForecast || null);
      if (Array.isArray(ovRes.value?.shiftReports)) {
        setReports(ovRes.value.shiftReports);
      }
    } else {
      setLoadErr(ovRes.reason?.message || 'Unable to load Operations overview.');
    }

    if (repRes.status === 'fulfilled' && Array.isArray(repRes.value)) {
      setReports(repRes.value);
    }
    setLoading(false);
  }, [surgeCity]);

  const verifySession = useCallback(async () => {
    setRetryingAuth(true);
    setAuthErrMsg('');
    try {
      const user = await apiFetch<any>('/auth/me');
      if (!user?.role) {
        setAuthState('expired');
        return;
      }
      if (user.role !== 'ADMIN') {
        setAuthUser(user);
        setAuthState('denied');
        return;
      }
      setAuthUser(user);
      setAuthState('ok');
      await loadOverview();
    } catch (err: any) {
      if (err instanceof ApiError) {
        if (err.status === 403) setAuthState('denied');
        else if (err.status === 401) setAuthState('expired');
        else {
          setAuthErrMsg(err.message || 'Unable to verify your session right now.');
          setAuthState('error');
        }
      } else {
        setAuthErrMsg(err?.message || 'Unable to verify your session right now.');
        setAuthState('error');
      }
    } finally {
      setRetryingAuth(false);
    }
  }, [loadOverview]);

  useEffect(() => {
    verifySession();
  }, [verifySession]);

  const loadSurgeForecast = useCallback(async (city: string) => {
    setSurgeErr('');
    try {
      const res = await apiFetch<any>(`/admin/surge-forecast?city=${encodeURIComponent(city)}`);
      setSurgeData(res);
    } catch (err: any) {
      if (err instanceof ApiError && err.status === 401) {
        setAuthState('expired');
        return;
      }
      setSurgeErr(err?.message || `Unable to load demand surge forecast for ${city}.`);
    }
  }, []);

  useEffect(() => {
    if (authState === 'ok') {
      loadSurgeForecast(surgeCity);
    }
  }, [surgeCity, authState, loadSurgeForecast]);

  // Fetch protected KYC images as ObjectURLs when inspectKyc opens
  useEffect(() => {
    if (!inspectKyc) return;
    let active = true;
    let frontObj: string | null = null;
    let selfieObj: string | null = null;

    setZoomPct(100);
    setFrontBlob({ url: null, loading: true });
    setSelfieBlob({ url: null, loading: true });

    setTimeout(() => modalCloseBtnRef.current?.focus(), 0);

    fetchProtectedMediaBlobUrl(inspectKyc.frontImageUrl).then((res) => {
      if (!active) {
        if (res.objectUrl) URL.revokeObjectURL(res.objectUrl);
        return;
      }
      frontObj = res.objectUrl;
      setFrontBlob({ url: res.objectUrl, loading: false, error: res.error });
    });

    if (inspectKyc.selfieImageUrl) {
      fetchProtectedMediaBlobUrl(inspectKyc.selfieImageUrl).then((res) => {
        if (!active) {
          if (res.objectUrl) URL.revokeObjectURL(res.objectUrl);
          return;
        }
        selfieObj = res.objectUrl;
        setSelfieBlob({ url: res.objectUrl, loading: false, error: res.error });
      });
    } else {
      setSelfieBlob({ url: null, loading: false, error: 'No selfie image attached (e.g. business GST submission).' });
    }

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        setInspectKyc(null);
        lastTriggerRef.current?.focus();
        return;
      }
      if (e.key === 'Tab' && evidenceModalRef.current) {
        const focusables = evidenceModalRef.current.querySelectorAll<HTMLElement>(
          'a[href], button:not([disabled]), textarea:not([disabled]), input:not([disabled]), select:not([disabled]), [tabindex]:not([tabindex="-1"])',
        );
        if (focusables.length === 0) return;
        const first = focusables[0];
        const last = focusables[focusables.length - 1];
        if (e.shiftKey && document.activeElement === first) {
          e.preventDefault();
          last.focus();
        } else if (!e.shiftKey && document.activeElement === last) {
          e.preventDefault();
          first.focus();
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);

    return () => {
      active = false;
      window.removeEventListener('keydown', onKeyDown);
      if (frontObj) URL.revokeObjectURL(frontObj);
      if (selfieObj) URL.revokeObjectURL(selfieObj);
    };
  }, [inspectKyc]);

  function closeEvidenceModal() {
    setInspectKyc(null);
    lastTriggerRef.current?.focus();
  }

  async function handleKyc(id: string, decision: 'VERIFIED' | 'REJECTED', customNote?: string) {
    if (isSubmitting) return;
    setErrMsg('');
    setMsg('');
    const finalNote =
      decision === 'VERIFIED'
        ? 'ID & selfie verified by Operations.'
        : (customNote || '').trim();
    if (decision === 'REJECTED' && !finalNote) {
      setErrMsg('Please select or enter a clear rejection reason before rejecting.');
      return;
    }
    setIsSubmitting(true);
    try {
      await apiFetch(`/admin/kyc/${id}/decision`, {
        method: 'POST',
        body: JSON.stringify({ decision, note: finalNote }),
      });
      setInspectKyc(null);
      lastTriggerRef.current?.focus();
      setMsg(`KYC submission marked ${decision}.`);
      await loadOverview();
    } catch (err: any) {
      setErrMsg(err.message || 'Unable to save KYC decision.');
    } finally {
      setIsSubmitting(false);
    }
  }

  async function handleResolveReport(id: string, status: 'REVIEWED' | 'DISMISSED' | 'ACTIONED') {
    if (isSubmitting) return;
    setErrMsg('');
    setIsSubmitting(true);
    try {
      await apiFetch(`/admin/reports/${id}/resolve`, {
        method: 'POST',
        body: JSON.stringify({
          status,
          resolutionNote: reportNoteMap[id]?.trim() || `Marked ${status} by Operations`,
        }),
      });
      setMsg(`Listing report marked ${status}.`);
      await loadOverview();
    } catch (err: any) {
      setErrMsg(err.message || 'Unable to resolve listing report.');
    } finally {
      setIsSubmitting(false);
    }
  }

  async function handleResolveDispute(id: string, issueStrike: boolean) {
    if (isSubmitting) return;
    setErrMsg('');
    setIsSubmitting(true);
    try {
      await apiFetch(`/admin/disputes/${id}/resolve`, {
        method: 'POST',
        body: JSON.stringify({
          resolutionNote: issueStrike ? 'Strike issued per attendance log' : 'Resolved amicably',
          issueStrike,
        }),
      });
      setMsg('Dispute resolved.');
      await loadOverview();
    } catch (err: any) {
      setErrMsg(err.message || 'Unable to resolve dispute.');
    } finally {
      setIsSubmitting(false);
    }
  }

  async function handleModerateShift(id: string, decision: 'OPEN' | 'BLOCKED') {
    if (isSubmitting) return;
    setErrMsg('');
    setIsSubmitting(true);
    try {
      await apiFetch(`/admin/shifts/${id}/moderate`, {
        method: 'POST',
        body: JSON.stringify({ decision, reason: decision === 'BLOCKED' ? 'Policy violation' : 'Approved by Ops' }),
      });
      setMsg(`Shift marked ${decision}.`);
      await loadOverview();
    } catch (err: any) {
      setErrMsg(err.message || 'Unable to moderate shift.');
    } finally {
      setIsSubmitting(false);
    }
  }

  async function handleAddRule(e: React.FormEvent) {
    e.preventDefault();
    if (isSubmitting) return;
    setErrMsg('');
    setIsSubmitting(true);
    try {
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
    } catch (err: any) {
      setErrMsg(err.message || 'Could not save pricing rule.');
    } finally {
      setIsSubmitting(false);
    }
  }

  async function handleAddCity(e: React.FormEvent) {
    e.preventDefault();
    if (isSubmitting) return;
    setErrMsg('');
    setIsSubmitting(true);
    try {
      await apiFetch('/admin/cities', {
        method: 'POST',
        body: JSON.stringify({ name: cityName, state: cityState, lat: 18.5204, lng: 73.8567, isActive: true }),
      });
      setCityName('');
      setCityState('');
      setMsg('City added to rollout!');
      await loadOverview();
    } catch (err: any) {
      setErrMsg(err.message || 'Could not add city.');
    } finally {
      setIsSubmitting(false);
    }
  }

  async function handleAddCategory(e: React.FormEvent) {
    e.preventDefault();
    if (isSubmitting) return;
    setErrMsg('');
    setIsSubmitting(true);
    try {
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
    } catch (err: any) {
      setErrMsg(err.message || 'Could not save category.');
    } finally {
      setIsSubmitting(false);
    }
  }

  async function handleUserStatus(userId: string, status: 'ACTIVE' | 'SUSPENDED') {
    if (isSubmitting) return;
    setErrMsg('');
    setIsSubmitting(true);
    try {
      await apiFetch(`/admin/users/${userId}/status`, {
        method: 'PATCH',
        body: JSON.stringify({ status }),
      });
      setMsg(`User status updated to ${status}.`);
      await loadOverview();
    } catch (err: any) {
      setErrMsg(err.message || 'Could not update user status.');
    } finally {
      setIsSubmitting(false);
    }
  }

  async function handleRunScheduler() {
    if (isSubmitting) return;
    setErrMsg('');
    setIsSubmitting(true);
    try {
      const res = await apiFetch<{ remindersSent: number; noShowsFlagged: number }>('/admin/scheduler/run', {
        method: 'POST',
      });
      setMsg(`Scheduler ran: ${res.remindersSent} reminder(s), ${res.noShowsFlagged} no-show(s) flagged.`);
      await loadOverview();
    } catch (err: any) {
      setErrMsg(err.message || 'Scheduler trigger failed.');
    } finally {
      setIsSubmitting(false);
    }
  }

  if (authState === 'denied') {
    return (
      <AccessDeniedScreen
        expectedRole="ADMIN"
        actualRole={authUser?.role}
        onSignedOut={() => router.replace('/admin-login')}
      />
    );
  }

  if (authState === 'error') {
    return (
      <SessionVerifyErrorCard
        message={authErrMsg}
        onRetry={verifySession}
        retrying={retryingAuth}
      />
    );
  }

  if (authState === 'expired') {
    return (
      <div className="min-h-screen bg-light-background dark:bg-dark-background p-6 flex items-center justify-center">
        <div className="max-w-xl w-full">
          <SessionExpiredBanner role="ADMIN" nextPath="/admin" />
        </div>
      </div>
    );
  }

  const pendingKycCount = data?.kycQueue?.filter((k: any) => k.status === 'PENDING_REVIEW')?.length || 0;
  const openDisputesCount = data?.disputes?.filter((d: any) => d.status !== 'RESOLVED')?.length || 0;
  const flaggedCount = data?.flaggedShifts?.length || 0;
  const openReportsCount = reports.filter((r) => r.status === 'OPEN').length;

  const navItems: { id: AdminTab; label: string; badge?: number; icon: any }[] = [
    { id: 'kyc', label: 'KYC Queue', badge: pendingKycCount, icon: Verified },
    { id: 'moderation', label: 'Flagged Shifts', badge: flaggedCount, icon: Shield },
    { id: 'reports', label: 'Listing Reports', badge: openReportsCount, icon: Flag },
    { id: 'disputes', label: 'Disputes', badge: openDisputesCount, icon: ShieldAlert },
    { id: 'pricing', label: 'Pricing Engine', icon: Sliders },
    { id: 'cities', label: 'Cities & Categories', icon: Map },
    { id: 'users', label: 'Users & Strikes', icon: Users },
    { id: 'surge', label: '7-Day Surge', icon: TrendingUp },
  ];

  return (
    <div className="min-h-screen flex bg-light-background dark:bg-dark-background text-light-on-background dark:text-dark-on-background overflow-x-hidden">
      <aside className="hidden lg:flex w-[248px] shrink-0 bg-light-surface/85 dark:bg-dark-surface/85 liquid-glass-subtle border-r border-light-outline/80 dark:border-dark-outline/80 flex-col justify-between p-5">
        <div className="flex flex-col gap-6">
          <div className="flex items-center justify-between px-1">
            <Link href="/" className="flex items-center gap-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-primary dark:focus-visible:ring-dark-primary rounded-lg">
              <div className="w-7 h-7 rounded-[6px] bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary flex items-center justify-center font-extrabold text-xs">
                P
              </div>
              <span className="font-extrabold text-sm tracking-[-0.02em]">PARTSHIFT</span>
            </Link>
            <span className="text-xs font-medium text-light-on-surface-variant dark:text-dark-on-surface-variant">Ops</span>
          </div>

          <nav aria-label="Admin console navigation" className="flex flex-col gap-1 text-sm font-medium">
            {navItems.map((item) => {
              const Icon = item.icon;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setTab(item.id)}
                  className={`min-h-[44px] flex items-center justify-between px-3 py-2.5 rounded-xl transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-primary ${
                    tab === item.id
                      ? 'bg-light-surface-elevated dark:bg-dark-surface-elevated border border-light-outline/60 dark:border-dark-outline/60 font-semibold'
                      : 'text-light-on-surface-variant dark:text-dark-on-surface-variant hover:bg-light-background dark:hover:bg-dark-surface-elevated'
                  }`}
                >
                  <span className="flex items-center gap-2.5">
                    <Icon className="w-4 h-4 text-light-primary dark:text-dark-primary" aria-hidden="true" />
                    <span>{item.label}</span>
                  </span>
                  {item.badge !== undefined && <span className="text-xs font-mono tabular-nums">{item.badge}</span>}
                </button>
              );
            })}
          </nav>
        </div>

        <div className="pt-4 border-t border-light-outline dark:border-dark-outline flex items-center justify-between gap-2">
          <ThemeToggle compact />
          <button
            type="button"
            onClick={async () => {
              await logout();
              router.push('/admin-login');
            }}
            className="flex-1 min-h-[44px] py-2 px-3 rounded-full border border-light-outline dark:border-dark-outline text-xs font-semibold flex items-center justify-center gap-1.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-primary"
          >
            <LogOut className="w-3.5 h-3.5" aria-hidden="true" /> Logout
          </button>
        </div>
      </aside>

      <div className="flex-1 flex flex-col min-w-0">
        <OfflineBanner onRetry={loadOverview} />

        <header className="sticky top-0 z-20 bg-light-surface/85 dark:bg-dark-surface/85 liquid-glass-subtle border-b border-light-outline/80 dark:border-dark-outline/80 px-4 sm:px-6 lg:px-8 py-3.5 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="text-lg sm:text-xl font-bold tracking-[-0.02em]">Operations &amp; Trust Console</h1>
            <p className="text-xs text-light-on-surface-variant dark:text-dark-on-surface-variant mt-0.5">
              KYC verification, AI moderation, listing reports, disputes &amp; city forecasts
            </p>
          </div>
          <div className="flex items-center gap-2 flex-wrap">
            <NotificationCenter onStatusMessage={setMsg} />
            <button
              type="button"
              disabled={isSubmitting}
              onClick={handleRunScheduler}
              className="min-h-[44px] px-4 rounded-full bg-light-warning-container dark:bg-dark-warning-container text-light-on-warning-container dark:text-dark-on-warning-container text-xs font-semibold inline-flex items-center gap-1.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-primary"
            >
              <Clock className="w-3.5 h-3.5" aria-hidden="true" /> Run Scheduler
            </button>
            <div className="lg:hidden">
              <ThemeToggle compact />
            </div>
          </div>

          <nav aria-label="Admin mobile tabs" className="w-full flex lg:hidden flex-wrap gap-1.5">
            {navItems.map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => setTab(item.id)}
                className={`min-h-[44px] px-3 py-1.5 rounded-full text-xs font-semibold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-primary ${
                  tab === item.id
                    ? 'bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary'
                    : 'border border-light-outline dark:border-dark-outline'
                }`}
              >
                {item.label}
                {item.badge !== undefined ? ` (${item.badge})` : ''}
              </button>
            ))}
          </nav>
        </header>

        <main className="p-4 sm:p-6 lg:p-8 max-w-[1280px] w-full space-y-6">
          <div aria-live="polite" className="space-y-2">
            {msg && (
              <div className="p-3.5 rounded-xl bg-light-primary-container dark:bg-dark-primary-container text-light-on-primary-container dark:text-dark-on-primary-container text-xs font-semibold flex items-center justify-between">
                <span>{msg}</span>
                <button type="button" onClick={() => setMsg('')} className="min-h-[44px] px-2 underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-primary rounded">Dismiss</button>
              </div>
            )}
            {errMsg && (
              <div role="alert" className="p-3.5 rounded-xl bg-light-error-container dark:bg-dark-error-container text-light-on-error-container dark:text-dark-on-error-container text-xs font-semibold flex items-center justify-between">
                <span>{errMsg}</span>
                <button type="button" onClick={() => setErrMsg('')} className="min-h-[44px] px-2 underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-primary rounded">Dismiss</button>
              </div>
            )}
          </div>

          {loadErr && <SectionErrorCard title="Overview unavailable" message={loadErr} onRetry={loadOverview} />}

          {/* Priority Operations KPIs */}
          <section className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            <article className="rounded-2xl bg-light-surface dark:bg-dark-surface border border-light-outline dark:border-dark-outline p-5 space-y-1">
              <span className="text-xs font-medium text-light-on-surface-variant dark:text-dark-on-surface-variant">Pending KYC</span>
              <p className="text-2xl font-bold tracking-[-0.02em] tabular-nums">{pendingKycCount}</p>
            </article>
            <article className="rounded-2xl bg-light-surface dark:bg-dark-surface border border-light-outline dark:border-dark-outline p-5 space-y-1">
              <span className="text-xs font-medium text-light-on-surface-variant dark:text-dark-on-surface-variant">Flagged Shifts</span>
              <p className="text-2xl font-bold tracking-[-0.02em] tabular-nums">{flaggedCount}</p>
            </article>
            <article className="rounded-2xl bg-light-surface dark:bg-dark-surface border border-light-outline dark:border-dark-outline p-5 space-y-1">
              <span className="text-xs font-medium text-light-on-surface-variant dark:text-dark-on-surface-variant">Listing Reports</span>
              <p className="text-2xl font-bold tracking-[-0.02em] tabular-nums">{openReportsCount}</p>
            </article>
            <article className="rounded-2xl bg-light-surface dark:bg-dark-surface border border-light-outline dark:border-dark-outline p-5 space-y-1">
              <span className="text-xs font-medium text-light-on-surface-variant dark:text-dark-on-surface-variant">Open Disputes</span>
              <p className="text-2xl font-bold tracking-[-0.02em] tabular-nums">{openDisputesCount}</p>
            </article>
          </section>

          {loading ? (
            <ShiftCardSkeleton count={3} />
          ) : (
            <>
              {tab === 'kyc' && (
                <section className="rounded-2xl bg-light-surface dark:bg-dark-surface border border-light-outline dark:border-dark-outline p-5 sm:p-6 space-y-4">
                  <h2 className="font-bold text-base">KYC Verification Queue (Workers &amp; Businesses)</h2>
                  {(!data?.kycQueue || data.kycQueue.length === 0) ? (
                    <div className="rounded-xl border border-dashed border-light-outline dark:border-dark-outline p-8 text-center space-y-1.5">
                      <p className="text-sm font-semibold">No pending KYC submissions</p>
                      <p className="text-xs text-light-on-surface-variant dark:text-dark-on-surface-variant">
                        New Worker 18+ Aadhaar/PAN and Business GST submissions will appear here for review.
                      </p>
                    </div>
                  ) : (
                    <div className="space-y-3">
                      {data.kycQueue.map((k: any) => (
                        <article
                          key={k.id}
                          className="p-4 rounded-xl border border-light-outline dark:border-dark-outline space-y-3"
                        >
                          <div className="flex flex-wrap items-center justify-between gap-3">
                            <div>
                              <div className="font-semibold text-sm">
                                {k.user?.workerProfile?.fullName || k.user?.businessProfile?.companyName || k.user?.phone} ·{' '}
                                <span className="font-mono">
                                  {k.docType} ({k.maskedNumber})
                                </span>
                              </div>
                              <div className="text-xs text-light-on-surface-variant dark:text-dark-on-surface-variant mt-1 tabular-nums">
                                Liveness {Math.round((k.livenessScore ?? 0) * 100)}% · Face Match{' '}
                                {Math.round((k.faceMatchScore ?? 0) * 100)}% · <strong>{k.status}</strong>
                              </div>
                            </div>
                            <div className="flex flex-wrap gap-2">
                              <button
                                type="button"
                                onClick={(e) => {
                                  lastTriggerRef.current = e.currentTarget;
                                  setShowRejectBox(false);
                                  setRejectNote('');
                                  setInspectKyc(k);
                                }}
                                className="min-h-[44px] px-4 rounded-full border border-light-outline dark:border-dark-outline text-xs font-semibold inline-flex items-center gap-1.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-primary"
                              >
                                <Eye className="w-3.5 h-3.5" aria-hidden="true" /> Inspect Docs
                              </button>
                              {k.status === 'PENDING_REVIEW' && (
                                <>
                                  <button
                                    type="button"
                                    disabled={isSubmitting}
                                    onClick={() => handleKyc(k.id, 'VERIFIED')}
                                    className="min-h-[44px] px-4 rounded-full bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary text-xs font-semibold inline-flex items-center gap-1.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-primary"
                                  >
                                    <CheckCircle className="w-3.5 h-3.5" aria-hidden="true" /> Approve
                                  </button>
                                  <button
                                    type="button"
                                    onClick={(e) => {
                                      lastTriggerRef.current = e.currentTarget;
                                      setShowRejectBox(true);
                                      setRejectNote(PRESET_REJECTION_REASONS[0].label);
                                      setInspectKyc(k);
                                    }}
                                    className="min-h-[44px] px-4 rounded-full bg-light-error-container dark:bg-dark-error-container text-light-on-error-container dark:text-dark-on-error-container text-xs font-semibold inline-flex items-center gap-1.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-primary"
                                  >
                                    <XCircle className="w-3.5 h-3.5" aria-hidden="true" /> Reject…
                                  </button>
                                </>
                              )}
                            </div>
                          </div>

                          {/* Decision History Panel */}
                          {(k.decisionHistory?.length > 0 || k.reviewerNote) && (
                            <div className="p-3 rounded-lg bg-light-background dark:bg-dark-surface-elevated border border-light-outline dark:border-dark-outline text-xs space-y-1.5">
                              <div className="font-semibold flex items-center gap-1.5">
                                <History className="w-3.5 h-3.5 text-light-primary dark:text-dark-primary" aria-hidden="true" />
                                Decision History
                              </div>
                              {k.decisionHistory?.length > 0 ? (
                                <ol className="space-y-1 list-decimal pl-4">
                                  {k.decisionHistory.map((log: any) => (
                                    <li key={log.id} className="text-[11px]">
                                      <div className="flex flex-wrap justify-between gap-2">
                                        <span>
                                          <strong>{log.decision}</strong> — {log.note || log.reasonCode}
                                        </span>
                                        <span className="text-light-on-surface-variant dark:text-dark-on-surface-variant">
                                          {new Date(log.createdAt).toLocaleString()}
                                        </span>
                                      </div>
                                    </li>
                                  ))}
                                </ol>
                              ) : (
                                <div className="text-[11px]">
                                  <strong>{k.status}</strong> — {k.reviewerNote}
                                </div>
                              )}
                            </div>
                          )}
                        </article>
                      ))}
                    </div>
                  )}
                </section>
              )}

              {tab === 'moderation' && (
                <section className="rounded-2xl bg-light-surface dark:bg-dark-surface border border-light-outline dark:border-dark-outline p-6 space-y-4">
                  <h2 className="font-bold text-base">Flagged &amp; Delayed Shift Moderation Queue</h2>
                  {(!data?.flaggedShifts || data.flaggedShifts.length === 0) && (
                    <div className="text-sm text-light-on-surface-variant dark:text-dark-on-surface-variant py-6">
                      No shifts pending moderation.
                    </div>
                  )}
                  {data?.flaggedShifts?.map((s: any) => (
                    <div
                      key={s.id}
                      className="p-4 rounded-xl border border-light-outline dark:border-dark-outline flex flex-wrap justify-between items-center gap-3"
                    >
                      <div>
                        <div className="font-semibold text-sm">
                          {s.title} — ₹{s.payRate}/{s.payType === 'FIXED' ? 'shift' : 'hr'}
                        </div>
                        <div className="text-xs text-error dark:text-error-dark">{s.moderationReason}</div>
                      </div>
                      <div className="flex gap-2">
                        <button
                          type="button"
                          disabled={isSubmitting}
                          onClick={() => handleModerateShift(s.id, 'OPEN')}
                          className="min-h-[44px] px-4 rounded-full bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary text-xs font-semibold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-primary"
                        >
                          Approve
                        </button>
                        <button
                          type="button"
                          disabled={isSubmitting}
                          onClick={() => handleModerateShift(s.id, 'BLOCKED')}
                          className="min-h-[44px] px-4 rounded-full bg-error text-on-error text-xs font-semibold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-primary"
                        >
                          Block
                        </button>
                      </div>
                    </div>
                  ))}
                </section>
              )}

              {tab === 'reports' && (
                <section className="rounded-2xl bg-light-surface dark:bg-dark-surface border border-light-outline dark:border-dark-outline p-6 space-y-4">
                  <h2 className="font-bold text-base">Listing Reports Queue</h2>
                  {reports.length === 0 && (
                    <div className="text-sm text-light-on-surface-variant dark:text-dark-on-surface-variant py-6">
                      No listing reports submitted.
                    </div>
                  )}
                  {reports.map((rep) => (
                    <article
                      key={rep.id}
                      className="p-4 rounded-xl border border-light-outline dark:border-dark-outline space-y-3"
                    >
                      <div className="flex flex-wrap justify-between items-start gap-2">
                        <div>
                          <div className="font-semibold text-sm">
                            {rep.shift?.title || `Shift ${rep.shiftId}`} · {rep.reasonCategory}
                          </div>
                          <p className="text-xs text-light-on-surface-variant dark:text-dark-on-surface-variant mt-0.5">
                            {rep.details || 'No additional details provided.'}
                          </p>
                        </div>
                        <span className="text-xs font-bold px-2.5 py-1 rounded-full bg-light-surface-elevated dark:bg-dark-surface-elevated">
                          {rep.status}
                        </span>
                      </div>

                      {rep.status === 'OPEN' && (
                        <div className="flex flex-col sm:flex-row gap-2">
                          <label htmlFor={`rep-note-${rep.id}`} className="sr-only">
                            Resolution note
                          </label>
                          <input
                            id={`rep-note-${rep.id}`}
                            value={reportNoteMap[rep.id] || ''}
                            onChange={(e) => setReportNoteMap((p) => ({ ...p, [rep.id]: e.target.value }))}
                            placeholder="Resolution note"
                            className="flex-1 min-h-[44px] px-3 py-2 border border-light-outline dark:border-dark-outline bg-light-background dark:bg-dark-background rounded-xl text-xs focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-primary dark:focus-visible:ring-dark-primary"
                          />
                          <button
                            type="button"
                            disabled={isSubmitting}
                            onClick={() => handleResolveReport(rep.id, 'ACTIONED')}
                            className="min-h-[44px] px-4 rounded-full bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary text-xs font-semibold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-primary"
                          >
                            Action Shift
                          </button>
                          <button
                            type="button"
                            disabled={isSubmitting}
                            onClick={() => handleResolveReport(rep.id, 'DISMISSED')}
                            className="min-h-[44px] px-4 rounded-full border border-light-outline dark:border-dark-outline text-xs font-semibold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-primary"
                          >
                            Dismiss
                          </button>
                        </div>
                      )}
                    </article>
                  ))}
                </section>
              )}

              {tab === 'disputes' && (
                <section className="rounded-2xl bg-light-surface dark:bg-dark-surface border border-light-outline dark:border-dark-outline p-6 space-y-4">
                  <h2 className="font-bold text-base">Dispute &amp; No-Show Resolution</h2>
                  {(!data?.disputes || data.disputes.length === 0) && (
                    <div className="text-sm text-light-on-surface-variant py-6">No active disputes.</div>
                  )}
                  {data?.disputes?.map((d: any) => (
                    <div
                      key={d.id}
                      className="p-4 rounded-xl border border-light-outline dark:border-dark-outline flex flex-wrap justify-between items-center gap-3"
                    >
                      <div>
                        <div className="font-semibold text-sm">
                          {d.category} ({d.status})
                        </div>
                        <div className="text-xs text-light-on-surface-variant dark:text-dark-on-surface-variant">
                          {d.description}
                        </div>
                      </div>
                      {d.status !== 'RESOLVED' && (
                        <div className="flex gap-2">
                          <button
                            type="button"
                            disabled={isSubmitting}
                            onClick={() => handleResolveDispute(d.id, false)}
                            className="min-h-[44px] px-3.5 rounded-full border border-light-outline text-xs font-medium focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-primary"
                          >
                            Close Without Strike
                          </button>
                          <button
                            type="button"
                            disabled={isSubmitting}
                            onClick={() => handleResolveDispute(d.id, true)}
                            className="min-h-[44px] px-3.5 rounded-full bg-error text-on-error text-xs font-semibold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-primary"
                          >
                            Issue Strike
                          </button>
                        </div>
                      )}
                    </div>
                  ))}
                </section>
              )}

              {tab === 'pricing' && (
                <div className="grid md:grid-cols-2 gap-6">
                  <form
                    onSubmit={handleAddRule}
                    className="rounded-2xl bg-light-surface dark:bg-dark-surface border border-light-outline dark:border-dark-outline p-6 space-y-3"
                  >
                    <h2 className="font-bold text-base">Commission &amp; Pricing Engine</h2>
                    <div>
                      <label htmlFor="rule-name" className="block text-xs font-medium mb-1">Rule Name</label>
                      <input
                        id="rule-name"
                        value={ruleName}
                        onChange={(e) => setRuleName(e.target.value)}
                        className="w-full min-h-[44px] px-3 py-2 border border-light-outline dark:border-dark-outline bg-light-background dark:bg-dark-background rounded-xl text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-primary dark:focus-visible:ring-dark-primary"
                      />
                    </div>
                    <div className="grid grid-cols-2 gap-3">
                      <div>
                        <label htmlFor="rule-fee" className="block text-xs font-medium mb-1">Fee %</label>
                        <input
                          id="rule-fee"
                          value={feePct}
                          onChange={(e) => setFeePct(e.target.value)}
                          className="w-full min-h-[44px] px-3 py-2 border border-light-outline dark:border-dark-outline bg-light-background dark:bg-dark-background rounded-xl text-sm font-mono focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-primary dark:focus-visible:ring-dark-primary"
                        />
                      </div>
                      <div>
                        <label htmlFor="rule-wage" className="block text-xs font-medium mb-1">Min Wage Floor (₹)</label>
                        <input
                          id="rule-wage"
                          value={minWage}
                          onChange={(e) => setMinWage(e.target.value)}
                          className="w-full min-h-[44px] px-3 py-2 border border-light-outline dark:border-dark-outline bg-light-background dark:bg-dark-background rounded-xl text-sm font-mono focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-primary dark:focus-visible:ring-dark-primary"
                        />
                      </div>
                    </div>
                    <button
                      type="submit"
                      disabled={isSubmitting}
                      className="min-h-[44px] px-5 rounded-full bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary text-sm font-semibold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-primary"
                    >
                      Save Rule
                    </button>
                  </form>
                  <div className="rounded-2xl bg-light-surface dark:bg-dark-surface border border-light-outline dark:border-dark-outline p-6 space-y-2">
                    <h3 className="font-bold text-sm">Active Commission Rules</h3>
                    {data?.pricingRules?.map((r: any) => (
                      <div key={r.id} className="p-3 rounded-xl border border-light-outline dark:border-dark-outline text-sm flex justify-between">
                        <span>{r.name}</span>
                        <strong className="font-bold tabular-nums">
                          {r.feePercent}% · Floor ₹{r.minWageFloor}/hr
                        </strong>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {tab === 'cities' && (
                <div className="grid md:grid-cols-2 gap-6">
                  <div className="space-y-5">
                    <form
                      onSubmit={handleAddCity}
                      className="rounded-2xl bg-light-surface dark:bg-dark-surface border border-light-outline dark:border-dark-outline p-6 space-y-3"
                    >
                      <h2 className="font-bold text-base">Launch Cities</h2>
                      <div>
                        <label htmlFor="city-name" className="block text-xs font-medium mb-1">City Name</label>
                        <input
                          id="city-name"
                          value={cityName}
                          onChange={(e) => setCityName(e.target.value)}
                          placeholder="e.g. Pune"
                          className="w-full min-h-[44px] px-3 py-2 border border-light-outline dark:border-dark-outline bg-light-background dark:bg-dark-background rounded-xl text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-primary dark:focus-visible:ring-dark-primary"
                          required
                        />
                      </div>
                      <div>
                        <label htmlFor="city-state" className="block text-xs font-medium mb-1">State</label>
                        <input
                          id="city-state"
                          value={cityState}
                          onChange={(e) => setCityState(e.target.value)}
                          placeholder="e.g. Maharashtra"
                          className="w-full min-h-[44px] px-3 py-2 border border-light-outline dark:border-dark-outline bg-light-background dark:bg-dark-background rounded-xl text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-primary dark:focus-visible:ring-dark-primary"
                          required
                        />
                      </div>
                      <button
                        type="submit"
                        disabled={isSubmitting}
                        className="min-h-[44px] px-5 rounded-full bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary text-sm font-semibold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-primary"
                      >
                        Add City
                      </button>
                    </form>

                    <form
                      onSubmit={handleAddCategory}
                      className="rounded-2xl bg-light-surface dark:bg-dark-surface border border-light-outline dark:border-dark-outline p-6 space-y-3"
                    >
                      <h2 className="font-bold text-base">Job Categories</h2>
                      <div>
                        <label htmlFor="cat-name" className="block text-xs font-medium mb-1">Category Name</label>
                        <input
                          id="cat-name"
                          value={catName}
                          onChange={(e) => setCatName(e.target.value)}
                          placeholder="Category Name"
                          className="w-full min-h-[44px] px-3 py-2 border border-light-outline dark:border-dark-outline bg-light-background dark:bg-dark-background rounded-xl text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-primary dark:focus-visible:ring-dark-primary"
                          required
                        />
                      </div>
                      <div className="grid grid-cols-2 gap-2">
                        <div>
                          <label htmlFor="cat-slug" className="block text-xs font-medium mb-1">Slug</label>
                          <input
                            id="cat-slug"
                            value={catSlug}
                            onChange={(e) => setCatSlug(e.target.value)}
                            placeholder="slug"
                            className="w-full min-h-[44px] px-3 py-2 border border-light-outline dark:border-dark-outline bg-light-background dark:bg-dark-background rounded-xl text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-primary dark:focus-visible:ring-dark-primary"
                            required
                          />
                        </div>
                        <div>
                          <label htmlFor="cat-wage" className="block text-xs font-medium mb-1">Min ₹/hr</label>
                          <input
                            id="cat-wage"
                            value={catWage}
                            onChange={(e) => setCatWage(e.target.value)}
                            placeholder="Min ₹/hr"
                            className="w-full min-h-[44px] px-3 py-2 border border-light-outline dark:border-dark-outline bg-light-background dark:bg-dark-background rounded-xl text-sm font-mono focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-primary dark:focus-visible:ring-dark-primary"
                            required
                          />
                        </div>
                      </div>
                      <button
                        type="submit"
                        disabled={isSubmitting}
                        className="min-h-[44px] px-5 rounded-full bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary text-sm font-semibold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-primary"
                      >
                        Save Category
                      </button>
                    </form>
                  </div>
                  <div className="rounded-2xl bg-light-surface dark:bg-dark-surface border border-light-outline dark:border-dark-outline p-6 space-y-3">
                    <h3 className="font-bold text-base">Enabled Cities &amp; Categories</h3>
                    <div className="flex flex-wrap gap-2">
                      {data?.cities?.map((c: any) => (
                        <span
                          key={c.id}
                          className="px-3 py-1 rounded-full bg-light-surface-elevated dark:bg-dark-surface-elevated border border-light-outline dark:border-dark-outline text-xs font-semibold"
                        >
                          {c.name}, {c.state}
                        </span>
                      ))}
                    </div>
                    <div className="flex flex-wrap gap-2 pt-3">
                      {data?.categories?.map((cat: any) => (
                        <span
                          key={cat.id}
                          className="px-3 py-1 rounded-full bg-light-primary-container dark:bg-dark-primary-container text-light-on-primary-container dark:text-dark-on-primary-container text-xs font-semibold"
                        >
                          {cat.name} (Min ₹{cat.minHourlyWage}/hr)
                        </span>
                      ))}
                    </div>
                  </div>
                </div>
              )}

              {tab === 'users' && (
                <section className="rounded-2xl bg-light-surface dark:bg-dark-surface border border-light-outline dark:border-dark-outline p-6 space-y-3">
                  <h2 className="font-bold text-base">User Accounts &amp; Strikes</h2>
                  {data?.users?.map((u: any) => (
                    <div
                      key={u.id}
                      className="p-3.5 rounded-xl border border-light-outline dark:border-dark-outline flex flex-wrap items-center justify-between gap-2 text-sm"
                    >
                      <div>
                        <strong>{u.workerProfile?.fullName || u.businessProfile?.companyName || u.phone}</strong> ({u.role}) ·{' '}
                        <span className="font-mono text-xs text-light-on-surface-variant dark:text-dark-on-surface-variant">{u.phone}</span> ·{' '}
                        <strong>{u.status}</strong>
                      </div>
                      {u.role !== 'ADMIN' && (
                        <button
                          type="button"
                          disabled={isSubmitting}
                          onClick={() => handleUserStatus(u.id, u.status === 'ACTIVE' ? 'SUSPENDED' : 'ACTIVE')}
                          className={`min-h-[44px] px-4 rounded-full text-xs font-semibold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-primary ${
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
                </section>
              )}

              {tab === 'surge' && (
                <section className="rounded-2xl bg-light-surface dark:bg-dark-surface border border-light-outline dark:border-dark-outline p-6 space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <h2 className="font-bold text-base">AI Demand Surge Prediction (City-Evidence Gated)</h2>
                    <div className="flex items-center gap-2">
                      <label htmlFor="surge-city" className="text-xs font-medium">City</label>
                      <select
                        id="surge-city"
                        value={surgeCity}
                        onChange={(e) => setSurgeCity(e.target.value)}
                        className="min-h-[44px] px-3 py-2 rounded-xl bg-light-background dark:bg-dark-background border border-light-outline dark:border-dark-outline text-xs focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-primary dark:focus-visible:ring-dark-primary"
                      >
                        {(data?.cities || [{ name: 'Bengaluru' }]).map((c: any) => (
                          <option key={c.id || c.name} value={c.name}>
                            {c.name}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>

                  {surgeErr && (
                    <SectionErrorCard
                      title="Surge forecast unavailable"
                      message={surgeErr}
                      onRetry={() => loadSurgeForecast(surgeCity)}
                    />
                  )}

                  {!surgeErr && (surgeData?.evidenceStatus === 'INSUFFICIENT_CITY_DATA' || !surgeData?.forecasts?.length) ? (
                    <div className="p-6 rounded-xl border border-dashed border-light-outline dark:border-dark-outline text-center space-y-2">
                      <p className="text-sm font-semibold">
                        Insufficient city-specific shift history for demand forecast
                      </p>
                      <p className="text-xs text-light-on-surface-variant dark:text-dark-on-surface-variant">
                        {surgeCity} currently has {surgeData?.historicalShiftCount ?? 0} historical shifts (minimum 10 completed/historical shifts required before showing surge multipliers).
                      </p>
                    </div>
                  ) : !surgeErr && surgeData?.forecasts ? (
                    <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-3">
                      {surgeData.forecasts.map((f: any, idx: number) => (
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
                  ) : null}
                </section>
              )}
            </>
          )}
        </main>
      </div>

      {/* Accessible Evidence Viewer Modal (PS-15) */}
      {inspectKyc && (
        <div
          className="fixed inset-0 bg-black/60 flex items-center justify-center p-4 z-50"
          role="dialog"
          aria-modal="true"
          aria-labelledby="evidence-viewer-title"
        >
          <div
            ref={evidenceModalRef}
            className="rounded-2xl bg-light-surface dark:bg-dark-surface border border-light-outline dark:border-dark-outline max-w-3xl w-full max-h-[92vh] overflow-y-auto p-6 space-y-4"
          >
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-light-outline dark:border-dark-outline pb-3">
              <div>
                <h2 id="evidence-viewer-title" className="text-lg font-bold">
                  Inspect KYC — {inspectKyc.docType} ({inspectKyc.maskedNumber})
                </h2>
                <p className="text-xs text-light-on-surface-variant dark:text-dark-on-surface-variant">
                  {inspectKyc.user?.workerProfile?.fullName || inspectKyc.user?.businessProfile?.companyName || inspectKyc.user?.phone}
                </p>
              </div>
              <button
                ref={modalCloseBtnRef}
                type="button"
                onClick={closeEvidenceModal}
                aria-label="Close evidence viewer"
                className="min-h-[44px] min-w-[44px] rounded-full border border-light-outline dark:border-dark-outline flex items-center justify-center focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-primary"
              >
                <X className="w-4 h-4" aria-hidden="true" />
              </button>
            </div>

            {/* Zoom Controls */}
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
              <span className="font-semibold">Zoom: {zoomPct}%</span>
              <div className="flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => setZoomPct((z) => Math.max(50, z - 25))}
                  aria-label="Zoom out"
                  className="min-h-[44px] px-3 rounded-full border border-light-outline dark:border-dark-outline inline-flex items-center gap-1 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-primary"
                >
                  <ZoomOut className="w-3.5 h-3.5" aria-hidden="true" /> -
                </button>
                {[100, 150, 200].map((pct) => (
                  <button
                    key={pct}
                    type="button"
                    aria-pressed={zoomPct === pct}
                    aria-label={`Zoom to ${pct}%`}
                    onClick={() => setZoomPct(pct)}
                    className={`min-h-[44px] px-3 rounded-full border text-xs font-semibold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-primary ${
                      zoomPct === pct
                        ? 'bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary border-transparent'
                        : 'border-light-outline dark:border-dark-outline'
                    }`}
                  >
                    {pct}%
                  </button>
                ))}
                <button
                  type="button"
                  onClick={() => setZoomPct((z) => Math.min(250, z + 25))}
                  aria-label="Zoom in"
                  className="min-h-[44px] px-3 rounded-full border border-light-outline dark:border-dark-outline inline-flex items-center gap-1 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-primary"
                >
                  <ZoomIn className="w-3.5 h-3.5" aria-hidden="true" /> +
                </button>
                <button
                  type="button"
                  onClick={() => setZoomPct(100)}
                  className="min-h-[44px] px-3 rounded-full border border-light-outline dark:border-dark-outline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-primary"
                >
                  Reset
                </button>
              </div>
            </div>

            {/* Side-by-side Evidence Panes */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
              <div className="border border-light-outline dark:border-dark-outline rounded-xl p-3 space-y-2">
                <div className="font-semibold">ID / Certificate Front</div>
                <div
                  tabIndex={0}
                  aria-label="Scrollable ID or certificate front image preview"
                  className="h-64 overflow-auto rounded-lg bg-light-background dark:bg-dark-surface-elevated flex p-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-primary dark:focus-visible:ring-dark-primary"
                >
                  {frontBlob.loading ? (
                    <span className="m-auto">Decrypting document…</span>
                  ) : frontBlob.url ? (
                    <img
                      src={frontBlob.url}
                      alt="Decrypted ID Front"
                      style={{
                        width: `${zoomPct}%`,
                        minWidth: zoomPct > 100 ? `${zoomPct}%` : undefined,
                        maxWidth: zoomPct > 100 ? 'none' : '100%',
                        maxHeight: zoomPct <= 100 ? `${zoomPct}%` : 'none',
                        height: 'auto',
                      }}
                      className="m-auto object-contain shrink-0"
                    />
                  ) : (
                    <div className="m-auto p-3 text-center text-light-on-surface-variant dark:text-dark-on-surface-variant">
                      {frontBlob.error || 'Document unavailable'}
                    </div>
                  )}
                </div>
              </div>

              <div className="border border-light-outline dark:border-dark-outline rounded-xl p-3 space-y-2">
                <div className="font-semibold">Live Selfie</div>
                <div
                  tabIndex={0}
                  aria-label="Scrollable live selfie image preview"
                  className="h-64 overflow-auto rounded-lg bg-light-background dark:bg-dark-surface-elevated flex p-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-primary dark:focus-visible:ring-dark-primary"
                >
                  {selfieBlob.loading ? (
                    <span className="m-auto">Decrypting selfie…</span>
                  ) : selfieBlob.url ? (
                    <img
                      src={selfieBlob.url}
                      alt="Decrypted Live Selfie"
                      style={{
                        width: `${zoomPct}%`,
                        minWidth: zoomPct > 100 ? `${zoomPct}%` : undefined,
                        maxWidth: zoomPct > 100 ? 'none' : '100%',
                        maxHeight: zoomPct <= 100 ? `${zoomPct}%` : 'none',
                        height: 'auto',
                      }}
                      className="m-auto object-contain shrink-0"
                    />
                  ) : (
                    <div className="m-auto p-3 text-center text-light-on-surface-variant dark:text-dark-on-surface-variant">
                      {selfieBlob.error || 'Selfie unavailable'}
                    </div>
                  )}
                </div>
              </div>
            </div>

            {/* Structured Rejection Reason Form */}
            {showRejectBox && (
              <div className="p-4 rounded-xl border border-error/40 bg-light-error-container/20 dark:bg-dark-error-container/20 space-y-3">
                <h3 className="font-bold text-sm">Rejection Reason (Required)</h3>
                <div className="flex flex-wrap gap-1.5">
                  {PRESET_REJECTION_REASONS.map((preset) => (
                    <button
                      key={preset.code}
                      type="button"
                      onClick={() => {
                        setRejectPreset(preset.label);
                        setRejectNote(preset.label);
                      }}
                      className={`min-h-[44px] px-3 rounded-full text-xs border focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-primary ${
                        rejectPreset === preset.label
                          ? 'bg-light-error-container dark:bg-dark-error-container text-light-on-error-container dark:text-dark-on-error-container border-error font-semibold'
                          : 'border-light-outline dark:border-dark-outline'
                      }`}
                    >
                      {preset.label}
                    </button>
                  ))}
                </div>
                <div>
                  <label htmlFor="kyc-reject-note" className="block text-xs font-medium mb-1">
                    Custom Reviewer Note (sent to user)
                  </label>
                  <textarea
                    id="kyc-reject-note"
                    rows={2}
                    value={rejectNote}
                    onChange={(e) => setRejectNote(e.target.value)}
                    placeholder="Explain what the user needs to fix and re-upload"
                    className="w-full px-3 py-2 rounded-xl bg-light-background dark:bg-dark-background border border-light-outline dark:border-dark-outline text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-primary"
                  />
                </div>
              </div>
            )}

            <div className="flex flex-wrap gap-2 pt-1">
              {inspectKyc.status === 'PENDING_REVIEW' && (
                <>
                  <button
                    type="button"
                    disabled={isSubmitting}
                    onClick={() => handleKyc(inspectKyc.id, 'VERIFIED')}
                    className="flex-1 min-h-[44px] rounded-full bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary text-sm font-semibold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-primary"
                  >
                    Approve &amp; Verify
                  </button>
                  {!showRejectBox ? (
                    <button
                      type="button"
                      onClick={() => {
                        setShowRejectBox(true);
                        setRejectNote(rejectPreset);
                      }}
                      className="flex-1 min-h-[44px] rounded-full bg-light-error-container dark:bg-dark-error-container text-light-on-error-container dark:text-dark-on-error-container text-sm font-semibold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-primary"
                    >
                      Reject with Reason…
                    </button>
                  ) : (
                    <button
                      type="button"
                      disabled={isSubmitting || !rejectNote.trim()}
                      onClick={() => handleKyc(inspectKyc.id, 'REJECTED', rejectNote)}
                      className="flex-1 min-h-[44px] rounded-full bg-error text-on-error text-sm font-semibold disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-primary"
                    >
                      Confirm Rejection
                    </button>
                  )}
                </>
              )}
              <button
                type="button"
                onClick={closeEvidenceModal}
                className="min-h-[44px] px-5 rounded-full border border-light-outline dark:border-dark-outline text-sm font-medium focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-primary"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
