import type { Metadata } from 'next';
import './globals.css';

export const metadata: Metadata = {
  metadataBase: new URL('https://partshift.in'),
  title: 'PARTSHIFT — On-Demand Hyperlocal Shift Staffing',
  description:
    'Verified 18+ shift staffing for hospitality, catering, events, retail, and logistics—with 100m geofenced check-in and direct UPI split payouts.',
  icons: {
    icon: '/icon.png',
    apple: '/apple-icon.png',
  },
  openGraph: {
    title: 'PARTSHIFT — On-Demand Hyperlocal Shift Staffing',
    description:
      'Verified 18+ shift staffing connecting college students and nearby employers with geofenced check-in and direct UPI payouts.',
    images: ['/opengraph-image.png'],
  },
};

const themeInitScript = `
(function() {
  try {
    var mode = localStorage.getItem('partshift-theme') || 'system';
    var prefersDark = window.matchMedia('(prefers-color-scheme: dark)').matches;
    var isDark = mode === 'dark' || (mode === 'system' && prefersDark);
    document.documentElement.classList.toggle('dark', isDark);
    document.documentElement.dataset.themeMode = mode;
  } catch (e) {}
})();
`;

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: themeInitScript }} />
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
