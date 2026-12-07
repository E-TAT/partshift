'use client';

import { Suspense, useEffect } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { apiFetch, getPortalHome, isSafeNextPath } from '@/lib/api';
import { OtpAuthFlow } from '@/components/OtpAuthFlow';
import { ThemeToggle } from '@/components/ThemeToggle';
import { PublicFooter } from '@/components/PublicFooter';
import { OfflineBanner } from '@/components/PortalFeedback';
import { Shield } from 'lucide-react';

function AdminLoginContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const nextParam = searchParams.get('next');
  const expired = searchParams.get('expired') === '1';

  useEffect(() => {
    if (expired) return;
    apiFetch<{ role: string }>('/auth/me', {}, false)
      .then((user) => {
        if (user?.role === 'ADMIN') {
          const target = isSafeNextPath(nextParam, 'ADMIN') || '/admin';
          router.replace(target);
        } else if (user?.role) {
          router.replace(getPortalHome(user.role));
        }
      })
      .catch(() => undefined);
  }, [router, nextParam, expired]);

  return (
    <div className="min-h-screen flex flex-col bg-light-background dark:bg-dark-background text-light-on-background dark:text-dark-on-background">
      <OfflineBanner />

      <header className="sticky top-0 z-20 bg-light-surface/85 dark:bg-dark-surface/85 liquid-glass-subtle border-b border-light-outline/80 dark:border-dark-outline/80 px-4 sm:px-6 lg:px-12 py-3.5">
        <div className="max-w-[1200px] mx-auto flex items-center justify-between gap-3">
          <Link
            href="/"
            className="flex items-center gap-2.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-primary rounded-lg"
          >
            <div className="w-8 h-8 rounded-[6px] bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary flex items-center justify-center font-extrabold text-sm">
              P
            </div>
            <span className="font-extrabold text-base tracking-[-0.02em]">PARTSHIFT Ops</span>
          </Link>

          <div className="flex items-center gap-2.5">
            <ThemeToggle compact />
            <Link
              href="/"
              className="min-h-[44px] px-4 rounded-full border border-light-outline dark:border-dark-outline text-xs sm:text-sm font-semibold inline-flex items-center justify-center focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-primary"
            >
              Worker &amp; Business Sign-In
            </Link>
          </div>
        </div>
      </header>

      <main className="flex-1 max-w-lg w-full mx-auto px-4 sm:px-6 py-12 space-y-6">
        <div className="p-4 rounded-2xl bg-light-surface dark:bg-dark-surface border border-light-outline dark:border-dark-outline flex items-start gap-3 text-xs text-light-on-surface-variant dark:text-dark-on-surface-variant">
          <Shield className="w-5 h-5 text-light-primary dark:text-dark-primary shrink-0 mt-0.5" aria-hidden="true" />
          <div className="space-y-1">
            <p className="font-semibold text-light-on-surface dark:text-dark-on-surface">
              Dedicated Operations &amp; Trust Sign-In
            </p>
            <p>
              Public self-registration is disabled for Admin accounts. Only pre-provisioned Operations phone numbers can receive an Admin OTP.
            </p>
          </div>
        </div>

        <OtpAuthFlow mode="ADMIN" nextPath={nextParam} expired={expired} />
      </main>

      <PublicFooter />
    </div>
  );
}

export default function AdminLoginPage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen bg-light-background dark:bg-dark-background p-8 flex items-center justify-center text-sm">
          Loading Operations Sign-In…
        </div>
      }
    >
      <AdminLoginContent />
    </Suspense>
  );
}
