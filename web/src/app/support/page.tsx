'use client';

import { useState } from 'react';
import Link from 'next/link';
import { apiFetch } from '@/lib/api';
import { ThemeToggle } from '@/components/ThemeToggle';
import { PublicFooter } from '@/components/PublicFooter';
import { OfflineBanner } from '@/components/PortalFeedback';
import { BrandLogo } from '@/components/BrandMark';
import { CheckCircle2, HelpCircle, Mail, Send } from 'lucide-react';

const FAQS = [
  {
    id: 'signin',
    aliasId: 'auth-help',
    q: 'Why did my OTP expire or fail to arrive?',
    a: 'OTPs expire after 10 minutes and allow up to 5 verification attempts. Wait for the resend timer (30 seconds) and request a fresh code via WhatsApp or SMS, or verify your country code (+91).',
  },
  {
    id: 'kyc',
    aliasId: 'kyc-help',
    q: 'How long does 18+ KYC or Business GST verification take?',
    a: 'Most Aadhaar/PAN and GSTIN submissions are reviewed within 24 hours. If rejected, check the reviewer note on your Profile or Venues & GST tab and re-upload clear documents.',
  },
  {
    id: 'applications',
    aliasId: 'applications-help',
    q: 'What do Applied, Shortlisted, Confirmed, Standby, and Released mean?',
    a: 'Applied means your interest is submitted. Shortlisted means the employer is reviewing your profile. Confirmed locks your shift spot. Standby holds you as backup if a spot opens. You can withdraw before check-in from Applications.',
  },
  {
    id: 'payouts',
    aliasId: 'payouts-help',
    q: 'When do I receive my shift wages and UTR?',
    a: 'Once the employer approves your checked-out hours and completes Razorpay Route checkout, funds move to Processing Transfer and your bank UTR appears in Wallet once settled.',
  },
];

export default function SupportPage() {
  const [name, setName] = useState('');
  const [contact, setContact] = useState('');
  const [topic, setTopic] = useState('SIGN_IN_OTP');
  const [message, setMessage] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [ticketRef, setTicketRef] = useState('');

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    setSubmitting(true);
    try {
      const res = await apiFetch<{ referenceCode?: string; ticketId?: string }>('/public/support', {
        method: 'POST',
        body: JSON.stringify({ name: name.trim(), contact: contact.trim(), topic, message: message.trim() }),
      });
      setTicketRef(res.referenceCode || res.ticketId || 'PS-SUP-RECEIVED');
      setMessage('');
    } catch (err: any) {
      setError(err.message || 'Unable to submit support request right now. Please email support@partshift.in.');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="min-h-screen flex flex-col bg-light-background dark:bg-dark-background text-light-on-background dark:text-dark-on-background">
      <OfflineBanner />

      <header className="sticky top-0 z-20 bg-light-surface/85 dark:bg-dark-surface/85 liquid-glass-subtle border-b border-light-outline/80 dark:border-dark-outline/80 px-4 sm:px-6 lg:px-12 py-3.5">
        <div className="max-w-[1100px] mx-auto flex items-center justify-between gap-3">
          <Link href="/" className="flex items-center gap-2.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-primary rounded-lg">
            <BrandLogo size="md" />
          </Link>
          <div className="flex items-center gap-2">
            <ThemeToggle compact />
            <Link
              href="/"
              className="min-h-[44px] px-4 rounded-full bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary text-xs sm:text-sm font-semibold inline-flex items-center justify-center focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-primary"
            >
              Sign In
            </Link>
          </div>
        </div>
      </header>

      <main className="flex-1 max-w-[1100px] w-full mx-auto px-4 sm:px-6 lg:px-12 py-10 grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
        <section className="lg:col-span-7 space-y-6">
          <div className="space-y-2">
            <h1 className="text-2xl sm:text-3xl font-extrabold tracking-[-0.02em]">Help &amp; Support Center</h1>
            <p className="text-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
              Answers for Workers, Employers, KYC verification, Attendance, and Razorpay Route payouts.
            </p>
          </div>

          <div className="space-y-3">
            {FAQS.map((item) => (
              <div key={item.id} id={item.aliasId} className="scroll-mt-24">
                <article
                  id={item.id}
                  className="rounded-2xl bg-light-surface dark:bg-dark-surface border border-light-outline dark:border-dark-outline p-5 space-y-2 scroll-mt-24"
                >
                  <h2 className="font-semibold text-sm flex items-center gap-2">
                    <HelpCircle className="w-4 h-4 text-light-primary dark:text-dark-primary shrink-0" aria-hidden="true" />
                    {item.q}
                  </h2>
                  <p className="text-xs leading-relaxed text-light-on-surface-variant dark:text-dark-on-surface-variant">
                    {item.a}
                  </p>
                </article>
              </div>
            ))}
          </div>

          <div className="rounded-2xl bg-light-surface dark:bg-dark-surface border border-light-outline dark:border-dark-outline p-5 flex flex-wrap items-center justify-between gap-3 text-xs">
            <div className="flex items-center gap-2">
              <Mail className="w-4 h-4 text-light-primary dark:text-dark-primary" aria-hidden="true" />
              <span>
                Direct Support Email:{' '}
                <a href="mailto:support@partshift.in" className="min-h-[44px] inline-flex items-center font-semibold underline text-light-primary dark:text-dark-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-primary rounded">
                  support@partshift.in
                </a>
              </span>
            </div>
            <div className="flex flex-wrap gap-x-4 font-semibold underline"><a className="inline-flex items-center min-h-[44px]" href="tel:+919400068436">+91 94000 68436</a><a className="inline-flex items-center min-h-[44px]" href="https://wa.me/919400068436">WhatsApp PartShift</a></div>
            <Link href="/delete-account" className="min-h-[44px] inline-flex items-center font-semibold underline text-light-primary dark:text-dark-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-primary rounded">
              Account Deletion Form
            </Link>
          </div>
        </section>

        <section className="lg:col-span-5 rounded-2xl bg-light-surface dark:bg-dark-surface border border-light-outline dark:border-dark-outline p-6 space-y-4">
          <h2 className="text-lg font-bold tracking-[-0.015em]">Contact Operations Support</h2>
          {ticketRef ? (
            <div className="space-y-3">
              <div className="p-4 rounded-xl bg-light-primary-container dark:bg-dark-primary-container text-light-on-primary-container dark:text-dark-on-primary-container text-xs space-y-1.5">
                <p className="font-bold flex items-center gap-1.5">
                  <CheckCircle2 className="w-4 h-4" aria-hidden="true" /> Support Ticket Created
                </p>
                <p>
                  Reference: <strong className="font-mono">{ticketRef}</strong>
                </p>
                <p>Our Ops team will reply to your phone or email within 1 business day.</p>
              </div>
              <button
                type="button"
                onClick={() => setTicketRef('')}
                className="min-h-[44px] px-4 rounded-full border border-light-outline dark:border-dark-outline text-xs font-semibold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-primary"
              >
                Send Another Message
              </button>
            </div>
          ) : (
            <form onSubmit={handleSubmit} className="space-y-3.5">
              <div>
                <label htmlFor="sup-name" className="block text-xs font-medium mb-1">
                  Your Name
                </label>
                <input
                  id="sup-name"
                  required
                  maxLength={100}
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  className="w-full min-h-[44px] px-3 py-2 rounded-xl bg-light-background dark:bg-dark-background border border-light-outline dark:border-dark-outline text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-primary"
                />
              </div>
              <div>
                <label htmlFor="sup-contact" className="block text-xs font-medium mb-1">
                  Phone Number or Email
                </label>
                <input
                  id="sup-contact"
                  required
                  maxLength={120}
                  value={contact}
                  onChange={(e) => setContact(e.target.value)}
                  placeholder="+91... or name@example.com"
                  className="w-full min-h-[44px] px-3 py-2 rounded-xl bg-light-background dark:bg-dark-background border border-light-outline dark:border-dark-outline text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-primary"
                />
              </div>
              <div>
                <label htmlFor="sup-topic" className="block text-xs font-medium mb-1">
                  Topic
                </label>
                <select
                  id="sup-topic"
                  value={topic}
                  onChange={(e) => setTopic(e.target.value)}
                  className="w-full min-h-[44px] px-3 py-2 rounded-xl bg-light-background dark:bg-dark-background border border-light-outline dark:border-dark-outline text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-primary"
                >
                  <option value="SIGN_IN_OTP">Sign-in &amp; OTP Delivery</option>
                  <option value="KYC_VERIFICATION">18+ KYC / Business GST</option>
                  <option value="SHIFT_DISPUTE">Shift Attendance or Dispute</option>
                  <option value="PAYOUT_UTR">Payments, Invoices &amp; UTR</option>
                  <option value="SAFETY_REPORT">Trust &amp; Safety Report</option>
                </select>
              </div>
              <div>
                <label htmlFor="sup-msg" className="block text-xs font-medium mb-1">
                  How can we help?
                </label>
                <textarea
                  id="sup-msg"
                  required
                  maxLength={2000}
                  rows={4}
                  value={message}
                  onChange={(e) => setMessage(e.target.value)}
                  aria-describedby={error ? 'sup-error' : undefined}
                  placeholder="Include your shift title, phone number, or invoice number if applicable"
                  className="w-full px-3 py-2 rounded-xl bg-light-background dark:bg-dark-background border border-light-outline dark:border-dark-outline text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-primary"
                />
              </div>

              {error && (
                <div id="sup-error" role="alert" className="p-3 rounded-xl bg-light-error-container dark:bg-dark-error-container text-light-on-error-container dark:text-dark-on-error-container text-xs">
                  {error}
                </div>
              )}

              <button
                type="submit"
                disabled={submitting}
                className="w-full min-h-[44px] rounded-full bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary text-sm font-semibold inline-flex items-center justify-center gap-2 disabled:opacity-60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-primary"
              >
                <Send className="w-4 h-4" aria-hidden="true" />
                {submitting ? 'Sending…' : 'Submit Support Request'}
              </button>
            </form>
          )}
        </section>
      </main>

      <PublicFooter />
    </div>
  );
}
