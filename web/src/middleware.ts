import { NextRequest, NextResponse } from 'next/server';

/**
 * Defense-in-depth middleware for Next.js 15.1.3 (CVE-2025-29927 mitigation while offline).
 * Production deployments MUST also upgrade Next.js to >= 15.2.3 (15.5.x) when online registry is reachable.
 * Never rely solely on middleware for authorization: every portal page verifies /auth/me + role on mount.
 */
const PROTECTED_PREFIXES = ['/business', '/admin', '/worker'];

export function middleware(request: NextRequest) {
  // Reject spoofed internal middleware subrequest header
  if (request.headers.has('x-middleware-subrequest')) {
    return new NextResponse('Forbidden', { status: 403 });
  }

  const { pathname, search } = request.nextUrl;
  const isProtected = PROTECTED_PREFIXES.some((prefix) => pathname.startsWith(prefix));

  if (!isProtected) {
    return NextResponse.next();
  }

  const hasAccess = Boolean(request.cookies.get('ps_access')?.value);
  const hasRefresh = Boolean(request.cookies.get('ps_refresh')?.value);

  if (!hasAccess && !hasRefresh) {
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

  return NextResponse.next();
}

export const config = {
  matcher: ['/business/:path*', '/admin/:path*', '/worker/:path*'],
};
