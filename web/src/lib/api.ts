const DEFAULT_API_ORIGIN = 'http://localhost:4000';

export type UserRole = 'WORKER' | 'BUSINESS' | 'ADMIN';

export class ApiError extends Error {
  status: number;
  code?: string;
  data: any;

  constructor(message: string, status: number, data: any = {}) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = data?.code;
    this.data = data;
  }
}

export function isDemoMode(): boolean {
  return process.env.NEXT_PUBLIC_DEMO_MODE === 'true';
}

export function getApiOrigin(): string {
  if (process.env.NEXT_PUBLIC_API_URL) {
    return process.env.NEXT_PUBLIC_API_URL.replace(/\/api\/v1$/, '');
  }
  if (typeof window !== 'undefined' && window.location?.hostname) {
    return `${window.location.protocol}//${window.location.hostname}:4000`;
  }
  return DEFAULT_API_ORIGIN;
}

export function getApiUrl(): string {
  return process.env.NEXT_PUBLIC_API_URL || `${getApiOrigin()}/api/v1`;
}

export function getWsUrl(): string {
  return process.env.NEXT_PUBLIC_WS_URL || getApiOrigin();
}

export const API_URL = process.env.NEXT_PUBLIC_API_URL || `${DEFAULT_API_ORIGIN}/api/v1`;
export const WS_URL = process.env.NEXT_PUBLIC_WS_URL || DEFAULT_API_ORIGIN;

export function getPortalHome(role?: string): string {
  if (role === 'ADMIN') return '/admin';
  if (role === 'BUSINESS') return '/business';
  return '/worker';
}

export function isSafeNextPath(nextPath?: string | null, role?: string): string | null {
  if (!nextPath) return null;
  const trimmed = nextPath.trim();
  // Must start with a single '/' and never '//', backslashes, or '..' traversal segments
  if (
    !trimmed.startsWith('/') ||
    trimmed.startsWith('//') ||
    trimmed.includes('\\') ||
    trimmed.split(/[/?#]/).includes('..') ||
    trimmed.includes('..')
  ) {
    return null;
  }
  if (role === 'ADMIN' && trimmed.startsWith('/admin')) return trimmed;
  if (role === 'BUSINESS' && trimmed.startsWith('/business')) return trimmed;
  if (role === 'WORKER' && trimmed.startsWith('/worker')) return trimmed;
  if (
    trimmed.startsWith('/support') ||
    trimmed.startsWith('/how-it-works') ||
    trimmed.startsWith('/privacy') ||
    trimmed.startsWith('/terms')
  ) {
    return trimmed;
  }
  return null;
}

export function maskPhoneDisplay(phone: string): string {
  const clean = (phone || '').trim();
  if (clean.length <= 4) return clean;
  const last4 = clean.slice(-4);
  if (clean.startsWith('+91')) {
    return `+91 ••••• •${last4}`;
  }
  return `${clean.slice(0, Math.min(3, clean.length - 4))} ••••• ${last4}`;
}

export function formatShiftTimeRange(
  startAt?: string | Date,
  endAt?: string | Date,
  timezone = 'Asia/Kolkata',
): { dateLabel: string; timeLabel: string; isOvernight: boolean } {
  if (!startAt || !endAt) {
    return { dateLabel: 'TBD', timeLabel: 'TBD', isOvernight: false };
  }
  const start = new Date(startAt);
  const end = new Date(endAt);
  if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime())) {
    return { dateLabel: 'TBD', timeLabel: 'TBD', isOvernight: false };
  }

  try {
    const dateFmt = new Intl.DateTimeFormat('en-IN', {
      timeZone: timezone,
      weekday: 'short',
      day: 'numeric',
      month: 'short',
    });
    const timeFmt = new Intl.DateTimeFormat('en-IN', {
      timeZone: timezone,
      hour: '2-digit',
      minute: '2-digit',
      hour12: true,
    });
    const startDayKey = new Intl.DateTimeFormat('en-CA', { timeZone: timezone }).format(start);
    const endDayKey = new Intl.DateTimeFormat('en-CA', { timeZone: timezone }).format(end);
    const isOvernight = endDayKey !== startDayKey;
    return {
      dateLabel: dateFmt.format(start),
      timeLabel: `${timeFmt.format(start)} – ${timeFmt.format(end)}${isOvernight ? ' (+1 day)' : ''}`,
      isOvernight,
    };
  } catch {
    return {
      dateLabel: start.toLocaleDateString(),
      timeLabel: `${start.toLocaleTimeString()} – ${end.toLocaleTimeString()}`,
      isOvernight: end.getDate() !== start.getDate(),
    };
  }
}

export function formatTransferBadge(transfer?: {
  status?: string;
  utr?: string | null;
  failureReason?: string | null;
}) {
  if (!transfer) {
    return {
      label: 'Payment Pending',
      tone: 'neutral' as const,
      detail: 'Awaiting employer checkout.',
    };
  }
  if (transfer.status === 'PROCESSED' && transfer.utr) {
    return {
      label: `Confirmed Payout · UTR: ${transfer.utr}`,
      tone: 'success' as const,
      detail: 'Settled to verified UPI / bank account.',
    };
  }
  if (transfer.status === 'FAILED') {
    return {
      label: 'Transfer Failed',
      tone: 'error' as const,
      detail: transfer.failureReason || 'Transfer failed — update UPI or retry.',
    };
  }
  return {
    label: 'Funds Captured · Processing Transfer',
    tone: 'warning' as const,
    detail: 'UTR will appear once provider transfer completes.',
  };
}

let refreshInFlight: Promise<boolean> | null = null;

async function tryRefreshSession(): Promise<boolean> {
  if (refreshInFlight) return refreshInFlight;
  refreshInFlight = (async () => {
    try {
      const res = await fetch(`${getApiUrl()}/auth/refresh`, {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({}),
      });
      return res.ok;
    } catch {
      return false;
    } finally {
      refreshInFlight = null;
    }
  })();
  return refreshInFlight;
}

export async function logout(): Promise<void> {
  try {
    await fetch(`${getApiUrl()}/auth/logout`, {
      method: 'POST',
      credentials: 'include',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({}),
    });
  } catch {
    // Ignore network errors during logout
  }
}

export async function apiFetch<T = any>(
  path: string,
  init: RequestInit = {},
  retryOn401 = true,
): Promise<T> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...(init.headers as Record<string, string>),
  };

  let res: Response;
  try {
    res = await fetch(`${getApiUrl()}${path}`, {
      ...init,
      credentials: 'include',
      headers,
    });
  } catch (err: any) {
    throw new ApiError(
      err?.message || 'Unable to reach PartShift servers. Check your internet connection.',
      0,
      { code: 'NETWORK_ERROR' },
    );
  }

  const isRefreshExcludedAuthPath =
    path.startsWith('/auth/refresh') ||
    path.startsWith('/auth/otp/') ||
    path.startsWith('/auth/logout');
  if (res.status === 401 && retryOn401 && !isRefreshExcludedAuthPath) {
    const refreshed = await tryRefreshSession();
    if (refreshed) {
      return apiFetch<T>(path, init, false);
    }
  }

  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const msg = Array.isArray(data?.message) ? data.message.join('; ') : data?.message;
    throw new ApiError(msg || `Request failed (${res.status})`, res.status, data);
  }
  return data as T;
}

export async function fetchProtectedMediaBlobUrl(rawUrl?: string | null): Promise<{
  objectUrl: string | null;
  legacyUnavailable: boolean;
  error?: string;
}> {
  if (!rawUrl) {
    return { objectUrl: null, legacyUnavailable: true, error: 'No document uploaded.' };
  }
  if (rawUrl.startsWith('https://sandbox-storage.partshift.local/') || !rawUrl.startsWith('/api/v1/storage/kyc/')) {
    return {
      objectUrl: null,
      legacyUnavailable: true,
      error: 'Legacy or external document link — re-upload required in encrypted vault.',
    };
  }
  const targetUrl = `${getApiOrigin()}${rawUrl}`;
  try {
    const res = await fetch(targetUrl, { credentials: 'include' });
    if (res.status === 410) {
      return {
        objectUrl: null,
        legacyUnavailable: true,
        error: 'Legacy evidence unavailable (410). User must re-upload KYC document.',
      };
    }
    if (!res.ok) {
      return {
        objectUrl: null,
        legacyUnavailable: false,
        error: `Unable to load protected document (${res.status}).`,
      };
    }
    const blob = await res.blob();
    const objectUrl = URL.createObjectURL(blob);
    return { objectUrl, legacyUnavailable: false };
  } catch {
    return {
      objectUrl: null,
      legacyUnavailable: false,
      error: 'Network error while fetching protected document.',
    };
  }
}
