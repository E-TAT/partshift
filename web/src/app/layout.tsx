import type { Metadata } from 'next';
import './globals.css';

export const metadata: Metadata = {
  title: 'PartShift — On-Demand Shift Staffing Platform',
  description: 'Verified 18+ gig & part-time workforce staffing for hospitality, events, retail, and logistics.',
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body className="min-h-screen antialiased">{children}</body>
    </html>
  );
}
