import Link from 'next/link';
import { ThemeToggle } from '@/components/ThemeToggle';
import { PublicFooter } from '@/components/PublicFooter';
import { Briefcase, CheckCircle2, QrCode, ShieldCheck, Wallet } from 'lucide-react';

export default function HowItWorksPage() {
  return (
    <div className="min-h-screen flex flex-col bg-light-background dark:bg-dark-background text-light-on-background dark:text-dark-on-background">
      <header className="sticky top-0 z-20 bg-light-surface/85 dark:bg-dark-surface/85 liquid-glass-subtle border-b border-light-outline/80 dark:border-dark-outline/80 px-4 sm:px-6 lg:px-12 py-3.5">
        <div className="max-w-[1100px] mx-auto flex items-center justify-between gap-3">
          <Link href="/" className="flex items-center gap-2.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-primary dark:focus-visible:ring-dark-primary rounded-lg">
            <div className="w-8 h-8 rounded-[6px] bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary flex items-center justify-center font-extrabold text-sm">
              P
            </div>
            <span className="font-extrabold text-base tracking-[-0.02em]">PARTSHIFT</span>
          </Link>
          <div className="flex items-center gap-2">
            <ThemeToggle compact />
            <Link
              href="/?role=WORKER"
              className="min-h-[44px] px-4 rounded-full border border-light-outline dark:border-dark-outline text-xs sm:text-sm font-semibold inline-flex items-center focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-primary dark:focus-visible:ring-dark-primary"
            >
              Find Shifts
            </Link>
            <Link
              href="/?role=BUSINESS"
              className="min-h-[44px] px-4 rounded-full bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary text-xs sm:text-sm font-semibold inline-flex items-center focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-primary dark:focus-visible:ring-dark-primary"
            >
              Post a Shift
            </Link>
          </div>
        </div>
      </header>

      <main className="flex-1 max-w-[1100px] w-full mx-auto px-4 sm:px-6 lg:px-12 py-10 space-y-10">
        <section className="space-y-2 max-w-2xl">
          <h1 className="text-3xl font-extrabold tracking-[-0.02em]">How PARTSHIFT Works</h1>
          <p className="text-sm text-light-on-surface-variant dark:text-dark-on-surface-variant leading-relaxed">
            Built for 18+ part-time workers and local hospitality, catering, event, and retail teams—with verified identities, geofenced attendance, and direct UPI payouts.
          </p>
        </section>

        <section className="grid grid-cols-1 md:grid-cols-2 gap-6">
          <article className="rounded-2xl bg-light-surface dark:bg-dark-surface border border-light-outline dark:border-dark-outline p-6 space-y-4">
            <h2 className="text-lg font-bold flex items-center gap-2">
              <Briefcase className="w-5 h-5 text-light-primary dark:text-dark-primary" aria-hidden="true" />
              For Workers &amp; Students (0% Fee)
            </h2>
            <ol className="space-y-3 text-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
              <li className="flex gap-2.5">
                <ShieldCheck className="w-4 h-4 text-light-primary dark:text-dark-primary shrink-0 mt-1" aria-hidden="true" />
                <span><strong>1. Verify 18+ KYC once:</strong> Upload Aadhaar or PAN + selfie. Documents are encrypted with AES-256-GCM.</span>
              </li>
              <li className="flex gap-2.5">
                <CheckCircle2 className="w-4 h-4 text-light-primary dark:text-dark-primary shrink-0 mt-1" aria-hidden="true" />
                <span><strong>2. Discover &amp; Apply nearby:</strong> Filter by city, radius, and hourly/fixed rate, inspect duties &amp; venue address, and apply or instant-book.</span>
              </li>
              <li className="flex gap-2.5">
                <QrCode className="w-4 h-4 text-light-primary dark:text-dark-primary shrink-0 mt-1" aria-hidden="true" />
                <span><strong>3. Geofenced Check-In:</strong> Arrive within 100m of the venue and enter the manager&apos;s rotating 60-second QR/OTP.</span>
              </li>
              <li className="flex gap-2.5">
                <Wallet className="w-4 h-4 text-light-primary dark:text-dark-primary shrink-0 mt-1" aria-hidden="true" />
                <span><strong>4. Direct UPI Payout + UTR:</strong> Track captured funds and receive your bank UTR receipt right in Wallet.</span>
              </li>
            </ol>
          </article>

          <article className="rounded-2xl bg-light-surface dark:bg-dark-surface border border-light-outline dark:border-dark-outline p-6 space-y-4">
            <h2 className="text-lg font-bold flex items-center gap-2">
              <ShieldCheck className="w-5 h-5 text-light-primary dark:text-dark-primary" aria-hidden="true" />
              For Employers &amp; Venue Managers
            </h2>
            <ol className="space-y-3 text-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
              <li className="flex gap-2.5">
                <CheckCircle2 className="w-4 h-4 text-light-primary dark:text-dark-primary shrink-0 mt-1" aria-hidden="true" />
                <span><strong>1. Verify Business GST &amp; Venue Pin:</strong> Submit your 15-digit GSTIN and search your venue address to lock the 100m geofence pin.</span>
              </li>
              <li className="flex gap-2.5">
                <Briefcase className="w-4 h-4 text-light-primary dark:text-dark-primary shrink-0 mt-1" aria-hidden="true" />
                <span><strong>2. Schedule Shifts with Clarity:</strong> Choose date, start/end time, timezone, headcount, and pay rate with an explicit review summary.</span>
              </li>
              <li className="flex gap-2.5">
                <QrCode className="w-4 h-4 text-light-primary dark:text-dark-primary shrink-0 mt-1" aria-hidden="true" />
                <span><strong>3. Manage Applicants &amp; Kiosk:</strong> Shortlist, accept, standby, or release slots—and run the live 60s QR/OTP kiosk on shift day.</span>
              </li>
              <li className="flex gap-2.5">
                <Wallet className="w-4 h-4 text-light-primary dark:text-dark-primary shrink-0 mt-1" aria-hidden="true" />
                <span><strong>4. Single GST Checkout:</strong> Approve hours and pay one Razorpay Route invoice; PartShift splits worker payouts automatically.</span>
              </li>
            </ol>
          </article>
        </section>
      </main>

      <PublicFooter />
    </div>
  );
}
