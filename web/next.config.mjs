/** @type {import('next').NextConfig} */
const isProd = process.env.NODE_ENV === 'production';
const configuredApiUrl = (process.env.NEXT_PUBLIC_API_URL || '').trim();
const configuredWsUrl = (process.env.NEXT_PUBLIC_WS_URL || '').trim();

const usesLocalHttpApi =
  !configuredApiUrl ||
  /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?/i.test(configuredApiUrl);

const extraOrigins = [];
for (const raw of [configuredApiUrl, configuredWsUrl]) {
  if (!raw) continue;
  try {
    const parsed = new URL(raw);
    extraOrigins.push(parsed.origin);
    if (parsed.protocol === 'https:') extraOrigins.push(`wss://${parsed.host}`);
    if (parsed.protocol === 'http:') extraOrigins.push(`ws://${parsed.host}`);
  } catch {
    // Ignore malformed optional URL
  }
}

const localOrigins = usesLocalHttpApi
  ? ['http://localhost:4000', 'http://127.0.0.1:4000', 'ws://localhost:4000', 'ws://127.0.0.1:4000']
  : [];

const connectSrc = Array.from(new Set(["'self'", 'https:', 'wss:', ...extraOrigins, ...localOrigins])).join(' ');

const cspDirectives = [
  "default-src 'self'",
  "script-src 'self' 'unsafe-inline' https://checkout.razorpay.com",
  "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
  "font-src 'self' https://fonts.gstatic.com data:",
  "img-src 'self' data: blob: https:",
  `connect-src ${connectSrc}`,
  "frame-src https://api.razorpay.com https://checkout.razorpay.com",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'none'",
].join('; ');

const nextConfig = {
  poweredByHeader: false,
  productionBrowserSourceMaps: false,
  async headers() {
    const securityHeaders = [
      { key: 'Content-Security-Policy', value: cspDirectives },
      { key: 'X-Content-Type-Options', value: 'nosniff' },
      { key: 'X-Frame-Options', value: 'DENY' },
      { key: 'X-DNS-Prefetch-Control', value: 'off' },
      { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
      { key: 'Cross-Origin-Opener-Policy', value: 'same-origin-allow-popups' },
      { key: 'Permissions-Policy', value: 'camera=(self), geolocation=(self), microphone=()' },
    ];

    if (isProd && !usesLocalHttpApi) {
      securityHeaders.push({
        key: 'Strict-Transport-Security',
        value: 'max-age=31536000; includeSubDomains',
      });
    }

    return [
      {
        source: '/:path*',
        headers: securityHeaders,
      },
    ];
  },
};
export default nextConfig;
