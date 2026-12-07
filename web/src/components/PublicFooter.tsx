'use client';

import Link from 'next/link';

export function PublicFooter() {
  return (
    <footer className="border-t border-light-outline dark:border-dark-outline bg-light-surface dark:bg-dark-surface mt-auto">
      <div className="max-w-[1200px] mx-auto px-4 sm:px-6 lg:px-12 py-8 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 text-xs text-light-on-surface-variant dark:text-dark-on-surface-variant">
        <div className="space-y-1">
          <div className="font-bold text-light-on-surface dark:text-dark-on-surface tracking-[-0.01em]">
            PARTSHIFT Technologies
          </div>
          <p>
            Verified 18+ shift staffing ·{' '}
            <a
              href="mailto:support@partshift.in"
              className="underline hover:text-light-primary dark:hover:text-dark-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-primary rounded"
            >
              support@partshift.in
            </a>
          </p>
        </div>

        <nav aria-label="Public resources" className="flex flex-wrap items-center gap-x-5 gap-y-2">
          <Link
            href="/how-it-works"
            className="min-h-[44px] inline-flex items-center hover:text-light-primary dark:hover:text-dark-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-primary rounded"
          >
            How It Works
          </Link>
          <Link
            href="/support"
            className="min-h-[44px] inline-flex items-center hover:text-light-primary dark:hover:text-dark-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-primary rounded"
          >
            Help &amp; Support
          </Link>
          <Link
            href="/privacy"
            className="min-h-[44px] inline-flex items-center hover:text-light-primary dark:hover:text-dark-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-primary rounded"
          >
            Privacy Policy
          </Link>
          <Link
            href="/terms"
            className="min-h-[44px] inline-flex items-center hover:text-light-primary dark:hover:text-dark-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-primary rounded"
          >
            Terms of Service
          </Link>
          <Link
            href="/delete-account"
            className="min-h-[44px] inline-flex items-center hover:text-light-primary dark:hover:text-dark-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-primary rounded"
          >
            Delete Account
          </Link>
          <Link
            href="/admin-login"
            className="min-h-[44px] inline-flex items-center hover:text-light-primary dark:hover:text-dark-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-primary rounded"
          >
            Ops Sign-In
          </Link>
          <Link
            href="/test-area"
            className="min-h-[44px] inline-flex items-center hover:text-light-primary dark:hover:text-dark-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-primary rounded"
          >
            Test Area
          </Link>
        </nav>
      </div>
    </footer>
  );
}
