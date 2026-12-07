import Link from 'next/link';
import { ThemeToggle } from '@/components/ThemeToggle';
import { PublicFooter } from '@/components/PublicFooter';

export default function PrivacyPage() {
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
          <h1 className="text-3xl font-extrabold tracking-[-0.02em]">Privacy Policy</h1>
          <p className="text-xs text-light-on-surface-variant dark:text-dark-on-surface-variant">
            Effective Date: December 2026 · PartShift Technologies
          </p>
        </div>

        <article className="rounded-2xl bg-light-surface dark:bg-dark-surface border border-light-outline dark:border-dark-outline p-6 space-y-5 text-sm leading-relaxed text-light-on-surface-variant dark:text-dark-on-surface-variant">
          <section className="space-y-1.5">
            <h2 className="font-bold text-base text-light-on-surface dark:text-dark-on-surface">1. Information We Collect</h2>
            <p>
              We collect your phone number for OTP authentication, profile details (name, skills, college/organization, preferred city), location coordinates when you grant permission for nearby shift discovery and 100m attendance verification, and KYC/GST documents required to confirm 18+ eligibility and verified employer status.
            </p>
          </section>

          <section className="space-y-1.5">
            <h2 className="font-bold text-base text-light-on-surface dark:text-dark-on-surface">2. KYC Document Encryption &amp; Access</h2>
            <p>
              Uploaded Aadhaar, PAN, selfie, and GST certificates are encrypted at rest using AES-256-GCM before storage and are accessible only to the document owner and authorized Trust &amp; Safety reviewers via authenticated sessions.
            </p>
          </section>

          <section className="space-y-1.5">
            <h2 className="font-bold text-base text-light-on-surface dark:text-dark-on-surface">3. Payments &amp; Statutory Retention</h2>
            <p>
              Split UPI payouts and GST invoices are processed via Razorpay Route. Financial ledger entries and GST tax invoices are retained to comply with Indian accounting and tax obligations.
            </p>
          </section>

          <section className="space-y-1.5">
            <h2 className="font-bold text-base text-light-on-surface dark:text-dark-on-surface">4. Account &amp; Data Deletion</h2>
            <p>
              You may request account deletion anytime inside your Worker or Business portal, or via our public{' '}
              <Link href="/delete-account" className="text-light-primary dark:text-dark-primary underline font-semibold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-primary dark:focus-visible:ring-dark-primary rounded">
                Account Deletion page
              </Link>
              . Questions? Contact <a href="mailto:support@partshift.in" className="underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-primary dark:focus-visible:ring-dark-primary rounded">support@partshift.in</a>.
            </p>
          </section>
        </article>
      </main>

      <PublicFooter />
    </div>
  );
}
