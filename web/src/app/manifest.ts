import type { MetadataRoute } from 'next';

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: 'PARTSHIFT — On-Demand Hyperlocal Shift Staffing',
    short_name: 'PARTSHIFT',
    description:
      'Verified 18+ shift staffing connecting college students and nearby part-time jobs with geofenced QR check-in and direct UPI split payouts.',
    start_url: '/',
    display: 'standalone',
    background_color: '#101112',
    theme_color: '#16804D',
    icons: [
      {
        src: '/brand/icon-192.png',
        sizes: '192x192',
        type: 'image/png',
        purpose: 'any',
      },
      {
        src: '/brand/icon-512.png',
        sizes: '512x512',
        type: 'image/png',
        purpose: 'any',
      },
      {
        src: '/brand/icon-512.png',
        sizes: '512x512',
        type: 'image/png',
        purpose: 'maskable',
      },
    ],
  };
}
