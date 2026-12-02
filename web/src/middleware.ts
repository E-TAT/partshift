import { NextRequest, NextResponse } from 'next/server';

const PROTECTED_PREFIXES = ['/business', '/admin', '/worker'];

export function middleware(request: NextRequest) {
  const { pathname } = request.nextUrl;
  const isProtected = PROTECTED_PREFIXES.some((prefix) => pathname.startsWith(prefix));

  if (!isProtected) {
    return NextResponse.next();
  }

  const hasAccess = Boolean(request.cookies.get('ps_access')?.value);
  const hasRefresh = Boolean(request.cookies.get('ps_refresh')?.value);

  if (!hasAccess && !hasRefresh) {
    const loginUrl = new URL('/', request.url);
    loginUrl.searchParams.set('next', pathname);
    return NextResponse.redirect(loginUrl);
  }

  return NextResponse.next();
}

export const config = {
  matcher: ['/business/:path*', '/admin/:path*', '/worker/:path*'],
};
