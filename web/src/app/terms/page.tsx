import Link from 'next/link';
import { ThemeToggle } from '@/components/ThemeToggle';
import { PublicFooter } from '@/components/PublicFooter';

export default function TermsPage() {
  return (
    <div className="min-h-screen flex flex-col bg-light-background dark:bg-dark-background text-light-on-background dark:text-dark-on-background">
      <header className="sticky top-0 z-20 bg-light-surface/85 dark:bg-dark-surface/85 liquid-glass-subtle border-b border-light-outline/80 dark:border-dark-outline/80 px-4 sm:px-6 lg:px-12 py-3.5">
        <div className="max-w-[960px] mx-auto flex items-center justify-between gap-3">
          <Link href="/" className="flex items-center gap-2.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-primary dark:focus-visible:ring-dark-primary rounded-lg">
            <div className="w-8 h-8 rounded-[6px] bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary flex items-center justify-center font-extrabold text-sm">
              P
            </div>
            <span className="font-extrabold text-base tracking-[-0.02em]">PARTSHIFT</span>
          </Link>
          <div className="flex items-center gap-2">
            <ThemeToggle compact />
            <Link href="/" className="min-h-[44px] px-4 rounded-full border border-light-outline dark:border-dark-outline text-xs sm:text-sm font-semibold inline-flex items-center focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-primary dark:focus-visible:ring-dark-primary">
              Home
            </Link>
          </div>
        </div>
      </header>

      <main className="flex-1 max-w-3xl w-full mx-auto px-4 sm:px-6 py-10 space-y-6">
        <div className="space-y-2">
          <h1 className="text-3xl font-extrabold tracking-[-0.02em]">Terms of Service</h1>
          <p className="text-xs text-light-on-surface-variant dark:text-dark-on-surface-variant">
            Effective Date: December 2026 · PartShift Technologies
          </p>
        </div>

        <article className="rounded-2xl bg-light-surface dark:bg-dark-surface border border-light-outline dark:border-dark-outline p-6 space-y-5 text-sm leading-relaxed text-light-on-surface-variant dark:text-dark-on-surface-variant">
          <section className="space-y-1.5">
            <h2 className="font-bold text-base text-light-on-surface dark:text-dark-on-surface">1. 18+ Worker &amp; Verified Employer Eligibility</h2>
            <p>
              All workers must be at least 18 years old and pass Aadhaar/PAN KYC verification before applying to shifts. Employers must complete GSTIN business verification before publishing live shifts.
            </p>
          </section>

          <section className="space-y-1.5">
            <h2 className="font-bold text-base text-light-on-surface dark:text-dark-on-surface">2. Attendance, Lock-In &amp; No-Show Rules</h2>
            <p>
              Confirmed workers must check in on-site using the 100m geofence and rotating manager QR/OTP. Unexcused no-shows or proxy attendance attempts may result in reliability penalties, strikes, or account suspension.
            </p>
          </section>

          <section className="space-y-1.5">
            <h2 className="font-bold text-base text-light-on-surface dark:text-dark-on-surface">3. Shift Wages, Platform Fees &amp; Disputes</h2>
            <p>
              Workers pay 0% commission on earned wages. Businesses settle approved hours + platform fee + 18% GST on fee via Razorpay Route checkout. Attendance or payout disputes may be raised inside the portal and reviewed by Operations.
            </p>
          </section>

          <section className="space-y-1.5">
            <h2 className="font-bold text-base text-light-on-surface dark:text-dark-on-surface">4. Listing Integrity &amp; Moderation</h2>
            <p>
              Misleading pay rates, unsafe work requirements, or off-platform payment solicitation are prohibited. Users can report any listing via Report Listing, and Trust &amp; Safety may hold or block non-compliant shifts.
            </p>
          </section>
        </article>
      </main>

      <PublicFooter />
    </div>
  );
}
