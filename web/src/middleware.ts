import { NextRequest, NextResponse } from 'next/server';

/**
 * Defense-in-depth middleware (Next.js 15.5.31+): rejects spoofed internal subrequest headers,
 * blocks /test-area in production builds, and validates portal session tokens/role hints.
 * Every portal page also cryptographically verifies /auth/me + role on mount via backend JwtAuthGuard.
 */
const PROTECTED_PREFIXES = ['/business', '/admin', '/worker'];

function decodeJwtPayload(token: string | undefined): { role?: string; exp?: number } | null {
  if (!token) return null;
  const parts = token.split('.');
  if (parts.length !== 3 || !parts[1]) return null;
  try {
    const base64 = parts[1].replace(/-/g, '+').replace(/_/g, '/');
    const padded = base64.padEnd(base64.length + ((4 - (base64.length % 4)) % 4), '=');
    const json = atob(padded);
    return JSON.parse(json) as { role?: string; exp?: number };
  } catch {
    return null;
  }
}

export function middleware(request: NextRequest) {
  // Reject spoofed internal middleware subrequest header
  if (request.headers.has('x-middleware-subrequest')) {
    return new NextResponse('Forbidden', { status: 403 });
  }

  const { pathname, search } = request.nextUrl;

  if (
    pathname.startsWith('/test-area') &&
    process.env.NODE_ENV === 'production' &&
    process.env.NEXT_PUBLIC_DEMO_MODE !== 'true'
  ) {
    return new NextResponse('Not Found', { status: 404 });
  }

  const isProtected = PROTECTED_PREFIXES.some((prefix) => pathname.startsWith(prefix));

  if (!isProtected) {
    return NextResponse.next();
  }

  const accessCookie = request.cookies.get('ps_access')?.value;
  const refreshCookie = request.cookies.get('ps_refresh')?.value;
  const accessPayload = decodeJwtPayload(accessCookie);
  const refreshPayload = decodeJwtPayload(refreshCookie);

  const nowSec = Math.floor(Date.now() / 1000);
  const hasValidAccess = Boolean(accessPayload && (!accessPayload.exp || accessPayload.exp > nowSec));
  const hasValidRefresh = Boolean(refreshPayload && (!refreshPayload.exp || refreshPayload.exp > nowSec));

  if (!hasValidAccess && !hasValidRefresh) {
    const safeNext = `${pathname}${search || ''}`;
    if (pathname.startsWith('/admin')) {
      const adminLoginUrl = new URL('/admin-login', request.url);
      adminLoginUrl.searchParams.set('next', safeNext);
      return NextResponse.redirect(adminLoginUrl);
    }

    const loginUrl = new URL('/', request.url);
    loginUrl.searchParams.set('role', pathname.startsWith('/business') ? 'BUSINESS' : 'WORKER');
    loginUrl.searchParams.set('next', safeNext);
    return NextResponse.redirect(loginUrl);
  }

  const claimedRole = (hasValidAccess ? accessPayload?.role : refreshPayload?.role) || '';
  if (pathname.startsWith('/admin') && claimedRole && claimedRole !== 'ADMIN') {
    const home = claimedRole === 'BUSINESS' ? '/business' : '/worker';
    return NextResponse.redirect(new URL(home, request.url));
  }

  return NextResponse.next();
}

export const config = {
  matcher: ['/business/:path*', '/admin/:path*', '/worker/:path*', '/test-area/:path*'],
};
