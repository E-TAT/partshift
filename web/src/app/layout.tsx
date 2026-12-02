import type { Metadata } from 'next';
import './globals.css';

export const metadata: Metadata = {
  title: 'PARTSHIFT — On-Demand Hyperlocal Shift Staffing',
  description:
    'Verified 18+ shift staffing for hospitality, catering, events, retail, and logistics—with 100m geofenced check-in and direct UPI split payouts.',
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <head>
        <link
          href="https://fonts.googleapis.com/css2?family=Plus+Jakarta+Sans:wght@400;500;600;700;800&family=JetBrains+Mono:wght@500;700&display=swap"
          rel="stylesheet"
        />
      </head>
      <body className="min-h-screen bg-light-background dark:bg-dark-background font-sans text-light-on-background dark:text-dark-on-background antialiased">
        {children}
      </body>
    </html>
  );
}
