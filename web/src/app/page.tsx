'use client';

import { Suspense, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { apiFetch, getPortalHome, isSafeNextPath } from '@/lib/api';
import { OtpAuthFlow } from '@/components/OtpAuthFlow';
import { ThemeToggle } from '@/components/ThemeToggle';
import { PublicFooter } from '@/components/PublicFooter';
import { OfflineBanner } from '@/components/PortalFeedback';
import { BrandLoadingScreen, BrandLogo } from '@/components/BrandMark';
import { BadgeCheck, Menu, QrCode, ShieldCheck, Wallet, X } from 'lucide-react';

interface MarketplaceShiftPreview {
  id: string;
  title: string;
  venueName?: string;
  venueArea?: string;
  cityName?: string;
  payRate: number;
  payType?: string;
  remainingSpots?: number;
  spotsRemaining?: number;
  instantBook?: boolean;
}

const ILLUSTRATIVE_SHIFTS: MarketplaceShiftPreview[] = [
  {
    id: 'sample-1',
    title: 'Wedding Banquet Steward · Koramangala Hall',
    cityName: 'Bengaluru',
    payRate: 220,
    payType: 'HOURLY',
    spotsRemaining: 4,
    instantBook: true,
  },
  {
    id: 'sample-2',
    title: 'Tech Summit Setup Crew · Indiranagar',
    cityName: 'Bengaluru',
    payRate: 200,
    payType: 'HOURLY',
    spotsRemaining: 6,
    instantBook: false,
  },
];

function HomePageContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const authCardRef = useRef<HTMLDivElement | null>(null);

  const queryRole = searchParams.get('role') === 'WORKER' ? 'WORKER' : 'BUSINESS';
  const nextParam = searchParams.get('next');
  const expired = searchParams.get('expired') === '1';

  const [selectedRole, setSelectedRole] = useState<'WORKER' | 'BUSINESS'>(queryRole);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [sessionUser, setSessionUser] = useState<{ role: string } | null>(null);
  const [summaryLoading, setSummaryLoading] = useState(true);
  const [summary, setSummary] = useState<{
    activeCitiesCount: number;
    openPositionsCount: number;
    shifts: MarketplaceShiftPreview[];
  } | null>(null);

  useEffect(() => {
    setSelectedRole(queryRole);
  }, [queryRole]);

  useEffect(() => {
    if (expired) return;
    apiFetch<{ role: string }>('/auth/me', {}, false)
      .then((user) => {
        if (!user?.role) return;
        setSessionUser(user);
        const target = isSafeNextPath(nextParam, user.role) || getPortalHome(user.role);
        router.replace(target);
      })
      .catch(() => setSessionUser(null));
  }, [router, nextParam, expired]);

  useEffect(() => {
    let active = true;
    setSummaryLoading(true);
    apiFetch<{
      activeCitiesCount?: number;
      openPositionsCount?: number;
      featuredShifts?: MarketplaceShiftPreview[];
      openShifts?: MarketplaceShiftPreview[];
      shifts?: MarketplaceShiftPreview[];
    }>('/public/marketplace-summary', {}, false)
      .then((res) => {
        if (!active) return;
        const rawList = res.featuredShifts || res.shifts || res.openShifts || [];
        const normalized = rawList.slice(0, 3).map((shift) => ({
          ...shift,
          spotsRemaining: shift.remainingSpots ?? shift.spotsRemaining,
        }));
        setSummary({
          activeCitiesCount: Number(res.activeCitiesCount || 0),
          openPositionsCount: Number(res.openPositionsCount || 0),
          shifts: normalized,
        });
      })
      .catch(() => {
        if (!active) return;
        setSummary({ activeCitiesCount: 0, openPositionsCount: 0, shifts: [] });
      })
      .finally(() => {
        if (active) setSummaryLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  function handleRoleCta(role: 'WORKER' | 'BUSINESS') {
    if (sessionUser?.role === role) {
      router.push(role === 'WORKER' ? '/worker' : '/business');
      return;
    }
    setSelectedRole(role);
    const params = new URLSearchParams(searchParams.toString());
    params.set('role', role);
    router.replace(`/?${params.toString()}`, { scroll: false });
    const reduceMotion =
      typeof window !== 'undefined' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    authCardRef.current?.scrollIntoView({
      behavior: reduceMotion ? 'auto' : 'smooth',
      block: 'center',
    });
    const phoneInput = document.getElementById('public-auth-phone');
    if (phoneInput) phoneInput.focus();
  }

  const hasLiveShifts = Boolean(summary && summary.shifts.length > 0);
  const displayedShifts = hasLiveShifts ? summary!.shifts : ILLUSTRATIVE_SHIFTS;

  return (
    <div className="min-h-screen flex flex-col bg-light-background dark:bg-dark-background text-light-on-background dark:text-dark-on-background overflow-x-hidden">
      <OfflineBanner />

      <header className="sticky top-0 z-20 bg-light-surface/85 dark:bg-dark-surface/85 liquid-glass-subtle border-b border-light-outline/80 dark:border-dark-outline/80 px-4 sm:px-6 lg:px-12 py-3.5">
        <div className="max-w-[1200px] mx-auto flex flex-wrap items-center justify-between gap-3">
          <Link
            href="/"
            className="flex items-center gap-2.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-primary rounded-lg"
          >
            <BrandLogo size="md" />
          </Link>

          <nav aria-label="Primary actions" className="flex flex-wrap items-center gap-2">
            <Link
              href="/how-it-works"
              className="hidden md:inline-flex min-h-[44px] px-3 items-center text-xs font-semibold text-light-on-surface-variant dark:text-dark-on-surface-variant hover:text-light-primary dark:hover:text-dark-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-primary rounded-full"
            >
              How It Works
            </Link>
            <Link
              href="/support"
              className="hidden md:inline-flex min-h-[44px] px-3 items-center text-xs font-semibold text-light-on-surface-variant dark:text-dark-on-surface-variant hover:text-light-primary dark:hover:text-dark-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-primary rounded-full"
            >
              Support
            </Link>
            <div className="hidden sm:block">
              <ThemeToggle compact />
            </div>
            <button
              type="button"
              onClick={() => handleRoleCta('WORKER')}
              className="min-h-[44px] px-4 rounded-full border border-light-outline dark:border-dark-outline text-xs sm:text-sm font-semibold hover:bg-light-surface-elevated dark:hover:bg-dark-surface-elevated transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-primary"
            >
              Find Shifts
            </button>
            <button
              type="button"
              onClick={() => handleRoleCta('BUSINESS')}
              className="min-h-[44px] px-4 rounded-full bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary text-xs sm:text-sm font-semibold hover:opacity-90 transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-primary"
            >
              Post a Shift
            </button>
            <button
              type="button"
              onClick={() => setMobileMenuOpen((v) => !v)}
              aria-expanded={mobileMenuOpen}
              aria-controls="public-mobile-menu"
              aria-label={mobileMenuOpen ? 'Close navigation menu' : 'Open navigation menu'}
              className="md:hidden min-h-[44px] min-w-[44px] rounded-full border border-light-outline dark:border-dark-outline inline-flex items-center justify-center focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-primary"
            >
              {mobileMenuOpen ? <X className="w-4 h-4" aria-hidden="true" /> : <Menu className="w-4 h-4" aria-hidden="true" />}
            </button>
          </nav>
        </div>

        {mobileMenuOpen && (
          <div
            id="public-mobile-menu"
            className="md:hidden max-w-[1200px] mx-auto mt-3 pt-3 border-t border-light-outline dark:border-dark-outline flex flex-col gap-2 ps-fade-up motion-reduce:animate-none"
          >
            <div className="flex items-center justify-between gap-2 pb-1">
              <BrandLogo size="sm" />
              <ThemeToggle compact />
            </div>
            <div className="grid grid-cols-2 gap-2 text-xs font-semibold">
              <Link href="/how-it-works" onClick={() => setMobileMenuOpen(false)} className="min-h-[44px] px-3 rounded-xl border border-light-outline dark:border-dark-outline inline-flex items-center justify-center">
                How It Works
              </Link>
              <Link href="/support" onClick={() => setMobileMenuOpen(false)} className="min-h-[44px] px-3 rounded-xl border border-light-outline dark:border-dark-outline inline-flex items-center justify-center">
                Help &amp; Support
              </Link>
              <Link href="/privacy" onClick={() => setMobileMenuOpen(false)} className="min-h-[44px] px-3 rounded-xl border border-light-outline dark:border-dark-outline inline-flex items-center justify-center">
                Privacy Policy
              </Link>
              <Link href="/terms" onClick={() => setMobileMenuOpen(false)} className="min-h-[44px] px-3 rounded-xl border border-light-outline dark:border-dark-outline inline-flex items-center justify-center">
                Terms of Service
              </Link>
            </div>
          </div>
        )}
      </header>

      <main className="flex-1 max-w-[1200px] w-full mx-auto px-4 sm:px-6 lg:px-12 py-8 sm:py-12 flex flex-col gap-10">
        <section className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-10 items-start">
          <div className="lg:col-span-7 flex flex-col gap-6 pt-1">
            <span className="self-start px-3.5 py-1 rounded-full bg-light-surface dark:bg-dark-surface border border-light-outline dark:border-dark-outline text-xs font-semibold tracking-[0.01em] text-light-primary dark:text-dark-primary">
              Hyperlocal On-Demand Shift Staffing
            </span>
            <h1 className="text-3xl sm:text-4xl lg:text-[42px] font-extrabold tracking-[-0.03em] leading-[1.14]">
              Verified 18+ shift staffing, settled with full transparency.
            </h1>
            <p className="text-[15px] font-normal leading-[1.65] text-light-on-surface-variant dark:text-dark-on-surface-variant max-w-xl">
              PARTSHIFT connects verified 18+ workers with local hospitality, catering, events,
              retail, and logistics businesses—using 100m geofenced attendance and direct UPI split payouts.
            </p>

            {/* Mobile-friendly hero CTA stack */}
            <div className="flex flex-col sm:flex-row gap-3">
              <button
                type="button"
                onClick={() => handleRoleCta('WORKER')}
                className="min-h-[44px] px-6 rounded-full border border-light-outline dark:border-dark-outline bg-light-surface dark:bg-dark-surface text-sm font-semibold hover:bg-light-surface-elevated dark:hover:bg-dark-surface-elevated transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-primary"
              >
                Find Shifts (Workers &amp; Students)
              </button>
              <button
                type="button"
                onClick={() => handleRoleCta('BUSINESS')}
                className="min-h-[44px] px-6 rounded-full bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary text-sm font-semibold hover:opacity-90 transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-primary"
              >
                Hire Staff / Post a Shift
              </button>
            </div>

            {/* Marketplace Preview Card */}
            <div className="rounded-2xl bg-light-surface dark:bg-dark-surface border border-light-outline dark:border-dark-outline p-5 sm:p-6 flex flex-col gap-3.5">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-light-outline dark:border-dark-outline pb-3.5">
                <div className="flex items-center gap-2">
                  <span className="font-semibold text-[15px] tracking-[-0.01em]">
                    {hasLiveShifts ? 'Live Shift Marketplace' : 'Sample Shift Preview (Illustrative)'}
                  </span>
                  {!hasLiveShifts && !summaryLoading && (
                    <span className="px-2.5 py-0.5 rounded-full bg-light-warning-container dark:bg-dark-warning-container text-light-on-warning-container dark:text-dark-on-warning-container text-[11px] font-semibold">
                      Illustrative Example
                    </span>
                  )}
                </div>
                <span className="text-xs font-medium text-light-primary dark:text-dark-primary tabular-nums">
                  {summaryLoading
                    ? 'Checking live shifts…'
                    : hasLiveShifts
                      ? `${summary?.openPositionsCount || summary?.shifts.length} open spots · ${summary?.activeCitiesCount || 1} active cities`
                      : 'Sign in to view live shifts in your city'}
                </span>
              </div>

              {summaryLoading ? (
                <div className="space-y-3" aria-busy="true">
                  <div className="h-[72px] rounded-xl bg-light-surface-elevated dark:bg-dark-surface-elevated animate-pulse motion-reduce:animate-none" />
                  <div className="h-[72px] rounded-xl bg-light-surface-elevated dark:bg-dark-surface-elevated animate-pulse motion-reduce:animate-none" />
                </div>
              ) : (
                displayedShifts.map((shift) => (
                  <div
                    key={shift.id}
                    className="flex flex-wrap items-center justify-between gap-3 p-4 rounded-xl bg-light-background dark:bg-dark-surface-elevated border border-light-outline dark:border-dark-outline"
                  >
                    <div className="space-y-0.5 min-w-0">
                      <p className="font-semibold text-sm flex items-center gap-1.5">
                        <span className="truncate">{shift.title}</span>
                        <BadgeCheck className="w-4 h-4 text-light-primary dark:text-dark-primary shrink-0" aria-hidden="true" />
                      </p>
                      <p className="text-xs font-normal text-light-on-surface-variant dark:text-dark-on-surface-variant">
                        {shift.cityName || 'Verified City'}
                        {shift.instantBook ? ' · Instant Book' : ''}
                        {typeof (shift.remainingSpots ?? shift.spotsRemaining) === 'number'
                          ? ` · ${shift.remainingSpots ?? shift.spotsRemaining} spots left`
                          : ''}
                      </p>
                    </div>
                    <span className="font-bold text-base text-light-primary dark:text-dark-primary tabular-nums">
                      ₹{shift.payRate}/{shift.payType === 'FIXED' ? 'shift' : 'hr'}
                    </span>
                  </div>
                ))
              )}
            </div>
          </div>

          <div ref={authCardRef} className="lg:col-span-5">
            <OtpAuthFlow
              mode="PUBLIC"
              initialRole={selectedRole}
              nextPath={nextParam}
              expired={expired}
              onRoleChange={setSelectedRole}
            />
          </div>
        </section>

        <section className="grid grid-cols-1 md:grid-cols-3 gap-6">
          <article className="rounded-2xl bg-light-surface dark:bg-dark-surface border border-light-outline dark:border-dark-outline p-6 space-y-2.5">
            <ShieldCheck className="w-6 h-6 text-light-primary dark:text-dark-primary" aria-hidden="true" />
            <h2 className="font-semibold text-base tracking-[-0.01em]">Universal 18+ KYC</h2>
            <p className="text-[13px] font-normal leading-relaxed text-light-on-surface-variant dark:text-dark-on-surface-variant">
              Encrypted Aadhaar or PAN verification with live selfie check for workers, and GST verification for employers.
            </p>
          </article>
          <article className="rounded-2xl bg-light-surface dark:bg-dark-surface border border-light-outline dark:border-dark-outline p-6 space-y-2.5">
            <QrCode className="w-6 h-6 text-light-primary dark:text-dark-primary" aria-hidden="true" />
            <h2 className="font-semibold text-base tracking-[-0.01em]">Anti-Proxy Attendance</h2>
            <p className="text-[13px] font-normal leading-relaxed text-light-on-surface-variant dark:text-dark-on-surface-variant">
              100m GPS geofence paired with a rotating 60-second QR code and 4-digit manager OTP.
            </p>
          </article>
          <article className="rounded-2xl bg-light-surface dark:bg-dark-surface border border-light-outline dark:border-dark-outline p-6 space-y-2.5">
            <Wallet className="w-6 h-6 text-light-primary dark:text-dark-primary" aria-hidden="true" />
            <h2 className="font-semibold text-base tracking-[-0.01em]">Automated Split UPI</h2>
            <p className="text-[13px] font-normal leading-relaxed text-light-on-surface-variant dark:text-dark-on-surface-variant">
              Businesses pay one GST invoice; worker wages route directly to verified UPI IDs with real UTR tracking.
            </p>
          </article>
        </section>
      </main>

      <PublicFooter />
    </div>
  );
}

export default function HomePage() {
  return (
    <Suspense fallback={<BrandLoadingScreen label="Loading PARTSHIFT marketplace…" />}>
      <HomePageContent />
    </Suspense>
  );
}
