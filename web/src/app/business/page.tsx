'use client';

import { Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { io } from 'socket.io-client';
import { QRCodeSVG } from 'qrcode.react';
import {
  ApiError,
  apiFetch,
  formatShiftTimeRange,
  formatTransferBadge,
  getWsUrl,
  isDemoMode,
  logout,
} from '@/lib/api';
import { ThemeToggle } from '@/components/ThemeToggle';
import { NotificationCenter } from '@/components/NotificationCenter';
import { AccountDeletionSection } from '@/components/AccountDeletionSection';
import { BrandLoadingScreen, BrandLogo } from '@/components/BrandMark';
import {
  FieldFeedback,
  MilestoneBurst,
  StepProgressBar,
  triggerMilestoneOnce,
} from '@/components/MotionPrimitives';
import {
  AccessDeniedScreen,
  EmptyStatePanel,
  OfflineBanner,
  RealtimeStatusBadge,
  SectionErrorCard,
  SessionExpiredBanner,
  SessionVerifyErrorCard,
  ShiftCardSkeleton,
} from '@/components/PortalFeedback';
import {
  AlertTriangle,
  BarChart3,
  Building2,
  CheckCircle2,
  Clock,
  Copy,
  CreditCard,
  FileText,
  LayoutDashboard,
  LogOut,
  MapPin,
  Navigation,
  Plus,
  QrCode,
  RefreshCw,
  Search,
  Star,
  Users,
} from 'lucide-react';

declare global {
  interface Window {
    Razorpay?: any;
  }
}

function loadRazorpayScript(): Promise<boolean> {
  return new Promise((resolve) => {
    if (typeof window === 'undefined') return resolve(false);
    if (window.Razorpay) return resolve(true);
    const script = document.createElement('script');
    script.src = 'https://checkout.razorpay.com/v1/checkout.js';
    script.async = true;
    script.onload = () => resolve(true);
    script.onerror = () => resolve(false);
    document.body.appendChild(script);
  });
}

function defaultTomorrowDate(): string {
  const d = new Date(Date.now() + 24 * 3600 * 1000);
  return d.toISOString().slice(0, 10);
}

function buildIsoFromDateTime(dateStr: string, timeStr: string, timezoneOffsetHours = 5.5): {
  startIso: string;
  endIso: string;
  overnight: boolean;
} | null {
  if (!dateStr || !timeStr) return null;
  const [y, m, d] = dateStr.split('-').map(Number);
  const [hh, mm] = timeStr.split(':').map(Number);
  if ([y, m, d, hh, mm].some((n) => Number.isNaN(n))) return null;
  // Use Asia/Kolkata (+05:30) or local fallback cleanly
  const offsetMin = Math.round(timezoneOffsetHours * 60);
  const utcMs = Date.UTC(y, m - 1, d, hh, mm) - offsetMin * 60 * 1000;
  return {
    startIso: new Date(utcMs).toISOString(),
    endIso: new Date(utcMs).toISOString(),
    overnight: false,
  };
}

function computeScheduleRange(dateStr: string, startTime: string, endTime: string, timezone: string) {
  const offsetMap: Record<string, number> = {
    'Asia/Kolkata': 5.5,
    'Asia/Dubai': 4,
    UTC: 0,
  };
  const offsetHours = offsetMap[timezone] ?? 5.5;
  const s = buildIsoFromDateTime(dateStr, startTime, offsetHours);
  const e = buildIsoFromDateTime(dateStr, endTime, offsetHours);
  if (!s || !e) return null;
  const startMs = new Date(s.startIso).getTime();
  let endMs = new Date(e.startIso).getTime();
  let overnight = false;
  if (endMs <= startMs) {
    endMs += 24 * 3600 * 1000;
    overnight = true;
  }
  const durationHours = Math.round(((endMs - startMs) / (1000 * 3600)) * 10) / 10;
  return {
    startAt: new Date(startMs).toISOString(),
    endAt: new Date(endMs).toISOString(),
    overnight,
    durationHours,
  };
}

function BusinessDashboardContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const checkoutShiftIdParam = searchParams.get('checkoutShiftId') || '';
  const checkoutOrderIdParam = searchParams.get('orderId') || '';
  const demoMode = isDemoMode();

  const [authState, setAuthState] = useState<'loading' | 'ok' | 'expired' | 'denied' | 'error'>('loading');
  const [authErrMsg, setAuthErrMsg] = useState('');
  const [retryingAuth, setRetryingAuth] = useState(false);
  const [authUser, setAuthUser] = useState<any>(null);
  const [wsStatus, setWsStatus] = useState<'connected' | 'reconnecting' | 'disconnected'>('disconnected');
  const [wsReconnectTick, setWsReconnectTick] = useState(0);

  const [business, setBusiness] = useState<any>(null);
  const [bizErr, setBizErr] = useState('');
  const [shifts, setShifts] = useState<any[]>([]);
  const [shiftsLoading, setShiftsLoading] = useState(true);
  const [shiftsErr, setShiftsErr] = useState('');
  const [templates, setTemplates] = useState<any[]>([]);
  const [analytics, setAnalytics] = useState<any>(null);
  const [analyticsErr, setAnalyticsErr] = useState('');
  const [catalog, setCatalog] = useState<{ cities: any[]; categories: any[] }>({ cities: [], categories: [] });

  const [selectedShiftId, setSelectedShiftId] = useState<string>(checkoutShiftIdParam);
  const [shiftPaymentStatus, setShiftPaymentStatus] = useState<any>(null);
  const [tokenInfo, setTokenInfo] = useState<any>(null);
  const [kioskSecondsLeft, setKioskSecondsLeft] = useState<number>(0);

  const [checkoutModal, setCheckoutModal] = useState<any>(null);
  const [invoiceModal, setInvoiceModal] = useState<any>(null);
  const [copiedField, setCopiedField] = useState<string | null>(null);
  const handoffHandledKeyRef = useRef<string>('');
  const lastTriggerRef = useRef<HTMLElement | null>(null);
  const modalPanelRef = useRef<HTMLDivElement | null>(null);
  const [tab, setTab] = useState<'shifts' | 'venues' | 'analytics'>('shifts');
  const [statusMsg, setStatusMsg] = useState('');
  const [errMsg, setErrMsg] = useState('');
  const [milestone, setMilestone] = useState<{ id: string; title: string; detail: string } | null>(null);
  const [scheduleError, setScheduleError] = useState('');
  const [payRateError, setPayRateError] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');

  // Shift posting form state (PS-06: real date, start/end time, timezone, overnight, review step)
  const [title, setTitle] = useState('Weekend Hospitality & Service Crew');
  const [roleName, setRoleName] = useState('Catering Service');
  const [description, setDescription] = useState('Table service, buffet setup, and guest hospitality.');
  const [venueId, setVenueId] = useState('');
  const [categoryId, setCategoryId] = useState('');
  const [shiftDate, setShiftDate] = useState(defaultTomorrowDate);
  const [startTime, setStartTime] = useState('17:00');
  const [endTime, setEndTime] = useState('23:00');
  const [timezone, setTimezone] = useState('Asia/Kolkata');
  const [headcount, setHeadcount] = useState(4);
  const [payType, setPayType] = useState<'HOURLY' | 'FIXED'>('HOURLY');
  const [payRate, setPayRate] = useState(210);
  const [instantBook, setInstantBook] = useState(false);
  const [isSurge, setIsSurge] = useState(false);
  const [templateName, setTemplateName] = useState('');
  const [reviewStep, setReviewStep] = useState(false);

  const [overtimeMap, setOvertimeMap] = useState<Record<string, { minutes: string; reason: string }>>({});
  const [ratingApp, setRatingApp] = useState<any>(null);
  const [ratingStars, setRatingStars] = useState(5);
  const [ratingComment, setRatingComment] = useState('Punctual and professional.');

  // Venue Address Search + Confirmed Pin (PS-13: no raw lat/lng typing)
  const [vName, setVName] = useState('');
  const [vCityId, setVCityId] = useState('');
  const [vSearchQ, setVSearchQ] = useState('');
  const [geocodeResults, setGeocodeResults] = useState<any[]>([]);
  const [searchingGeo, setSearchingGeo] = useState(false);
  const [vAddr, setVAddr] = useState('');
  const [vLat, setVLat] = useState<number | null>(null);
  const [vLng, setVLng] = useState<number | null>(null);
  const [vRadius, setVRadius] = useState('100');
  const [showAdvancedCoords, setShowAdvancedCoords] = useState(false);

  const [gstinInput, setGstinInput] = useState('');
  const [gstCertUrl, setGstCertUrl] = useState('');

  const loadAll = useCallback(async () => {
    setBizErr('');
    setShiftsErr('');
    setAnalyticsErr('');
    setShiftsLoading(true);

    const [bizRes, shRes, tplsRes, anRes, catRes] = await Promise.allSettled([
      apiFetch<any>('/businesses/me'),
      apiFetch<any[]>('/shifts'),
      apiFetch<any[]>('/shifts/templates'),
      apiFetch<any>('/businesses/me/analytics'),
      apiFetch<{ cities: any[]; categories: any[] }>('/shifts/catalog'),
    ]);

    if (
      (bizRes.status === 'rejected' && bizRes.reason instanceof ApiError && bizRes.reason.status === 401) ||
      (shRes.status === 'rejected' && shRes.reason instanceof ApiError && shRes.reason.status === 401)
    ) {
      setAuthState('expired');
      return;
    }

    if (bizRes.status === 'fulfilled') {
      const biz = bizRes.value;
      setBusiness(biz);
      if (biz.gstin) setGstinInput((prev) => prev || biz.gstin);
      if (biz.venues?.length > 0) setVenueId((prev) => prev || biz.venues[0].id);
    } else {
      setBizErr(bizRes.reason?.message || 'Unable to load business profile.');
    }

    if (shRes.status === 'fulfilled') {
      const sh = Array.isArray(shRes.value) ? shRes.value : [];
      setShifts(sh);
      if (sh.length > 0) setSelectedShiftId((prev) => prev || sh[0].id);
    } else {
      setShiftsErr(shRes.reason?.message || 'Unable to load posted shifts.');
    }
    setShiftsLoading(false);

    if (tplsRes.status === 'fulfilled') setTemplates(Array.isArray(tplsRes.value) ? tplsRes.value : []);
    if (anRes.status === 'fulfilled') {
      setAnalytics(anRes.value);
    } else {
      setAnalytics(null);
      setAnalyticsErr(anRes.reason?.message || 'Unable to load business analytics.');
    }
    if (catRes.status === 'fulfilled') {
      const cat = catRes.value;
      setCatalog(cat);
      if (cat.categories?.length > 0) setCategoryId((prev) => prev || cat.categories[0].id);
      if (cat.cities?.length > 0) setVCityId((prev) => prev || cat.cities[0].id);
    }
  }, []);

  const loadAllRef = useRef(loadAll);
  useEffect(() => {
    loadAllRef.current = loadAll;
  }, [loadAll]);

  const verifySession = useCallback(async () => {
    setRetryingAuth(true);
    setAuthErrMsg('');
    try {
      const user = await apiFetch<any>('/auth/me');
      if (!user?.role) {
        setAuthState('expired');
        return;
      }
      if (user.role !== 'BUSINESS') {
        setAuthUser(user);
        setAuthState('denied');
        return;
      }
      setAuthUser(user);
      setAuthState('ok');
      await loadAllRef.current();
    } catch (err: any) {
      if (err instanceof ApiError) {
        if (err.status === 403) setAuthState('denied');
        else if (err.status === 401) setAuthState('expired');
        else {
          setAuthErrMsg(err.message || 'Unable to verify your session right now.');
          setAuthState('error');
        }
      } else {
        setAuthErrMsg(err?.message || 'Unable to verify your session right now.');
        setAuthState('error');
      }
    } finally {
      setRetryingAuth(false);
    }
  }, []);

  useEffect(() => {
    verifySession();
  }, [verifySession]);

  // Load payment/transfer status for selected shift
  const loadShiftPaymentStatus = useCallback(async (shiftId: string) => {
    if (!shiftId) return;
    try {
      const res = await apiFetch<any>(`/payments/shifts/${shiftId}/status`);
      setShiftPaymentStatus(res);
    } catch {
      setShiftPaymentStatus(null);
    }
  }, []);

  const loadShiftPaymentStatusRef = useRef(loadShiftPaymentStatus);
  useEffect(() => {
    loadShiftPaymentStatusRef.current = loadShiftPaymentStatus;
  }, [loadShiftPaymentStatus]);

  useEffect(() => {
    if (authState === 'ok' && selectedShiftId) {
      loadShiftPaymentStatus(selectedShiftId);
    }
  }, [authState, selectedShiftId, loadShiftPaymentStatus]);

  // Socket.IO realtime updates
  useEffect(() => {
    if (authState !== 'ok' || (!business?.id && !selectedShiftId)) return;
    const socket = io(getWsUrl(), { withCredentials: true });
    const refreshAll = () => {
      loadAllRef.current();
    };
    const handleJoinAck = (ack?: { error?: string }) => {
      if (ack?.error) {
        setWsStatus('disconnected');
      }
    };
    const handleReconnectAttempt = () => setWsStatus('reconnecting');
    const handleReconnect = () => setWsStatus('connected');
    socket.on('connect', () => {
      setWsStatus('connected');
      if (selectedShiftId) socket.emit('join_room', { room: `shift:${selectedShiftId}` }, handleJoinAck);
      if (business?.id) socket.emit('join_room', { room: `business:${business.id}` }, handleJoinAck);
    });
    socket.io.on('reconnect_attempt', handleReconnectAttempt);
    socket.io.on('reconnect', handleReconnect);
    socket.on('disconnect', () => setWsStatus('disconnected'));
    socket.on('connect_error', () => setWsStatus('disconnected'));
    socket.on('roster_changed', refreshAll);
    socket.on('worker_checked_in', refreshAll);
    socket.on('worker_checked_out', refreshAll);
    socket.on('application_withdrawn', refreshAll);
    socket.on('attendance_approved', refreshAll);
    socket.on('shift_settled', () => {
      loadAllRef.current();
      if (selectedShiftId) loadShiftPaymentStatusRef.current(selectedShiftId);
    });
    socket.on('no_show_alert', refreshAll);
    socket.on('new_application', refreshAll);
    return () => {
      socket.io.off('reconnect_attempt', handleReconnectAttempt);
      socket.io.off('reconnect', handleReconnect);
      socket.disconnect();
    };
  }, [authState, selectedShiftId, business?.id, wsReconnectTick]);

  // Mobile hosted checkout handoff (?checkoutShiftId=<shiftId>&orderId=<gatewayOrderId>)
  useEffect(() => {
    if (authState !== 'ok' || !checkoutShiftIdParam) return;
    const handoffKey = `${checkoutShiftIdParam}:${checkoutOrderIdParam}`;
    if (handoffHandledKeyRef.current === handoffKey) return;
    handoffHandledKeyRef.current = handoffKey;

    setTab('shifts');
    setSelectedShiftId(checkoutShiftIdParam);
    (async () => {
      try {
        const orderRes = await apiFetch<any>(`/payments/shifts/${checkoutShiftIdParam}/checkout-order`, {
          method: 'POST',
          headers: { 'Idempotency-Key': `web-order-${checkoutShiftIdParam}` },
        });
        setCheckoutModal({
          shiftId: checkoutShiftIdParam,
          ...orderRes,
          fromMobileHandoff: true,
          handoffOrderId: checkoutOrderIdParam || orderRes?.order?.gatewayOrderId,
        });
        setStatusMsg(
          checkoutOrderIdParam
            ? `Mobile checkout handoff loaded for order ${checkoutOrderIdParam}.`
            : 'Mobile checkout handoff loaded.',
        );
      } catch (err: any) {
        try {
          const statusRes = await apiFetch<any>(`/payments/shifts/${checkoutShiftIdParam}/status`);
          setShiftPaymentStatus(statusRes);
          if (statusRes?.latestPayment?.status === 'SETTLED') {
            setStatusMsg('This shift payment is already settled.');
            setInvoiceModal({
              payment: statusRes.latestPayment,
              payoutTransfers: statusRes.payoutTransfers || [],
              workerPayouts: (statusRes.payoutTransfers || []).map((t: any) => ({
                workerId: t.workerId,
                upiVpa: t.upiVpa,
                netWage: t.amountInr,
                utr: t.status === 'PROCESSED' ? t.utr : null,
                status: t.status,
                failureReason: t.failureReason,
              })),
              verifiedGatewayCreds: statusRes.latestPayment.gatewayPaymentId
                ? {
                    razorpay_order_id: statusRes.latestPayment.gatewayOrderId || checkoutOrderIdParam,
                    razorpay_payment_id: statusRes.latestPayment.gatewayPaymentId,
                    razorpay_signature: statusRes.latestPayment.gatewaySignature || '',
                  }
                : undefined,
              fromMobileHandoff: true,
            });
            return;
          }
        } catch {
          // Ignore secondary lookup failure
        }
        setErrMsg(err?.message || 'Unable to load mobile checkout handoff order.');
      }
    })();
  }, [authState, checkoutShiftIdParam, checkoutOrderIdParam]);

  // Escape key + focus management for checkoutModal, invoiceModal, ratingApp
  useEffect(() => {
    const hasModal = Boolean(checkoutModal || invoiceModal || ratingApp);
    if (!hasModal) return;
    const t = setTimeout(() => modalPanelRef.current?.focus(), 0);
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        setCheckoutModal(null);
        setInvoiceModal(null);
        setRatingApp(null);
        setTimeout(() => lastTriggerRef.current?.focus(), 0);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      clearTimeout(t);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [checkoutModal, invoiceModal, ratingApp]);

  // On-Site Kiosk 60s countdown + auto-refresh
  useEffect(() => {
    if (!tokenInfo || kioskSecondsLeft <= 0) return;
    const t = setTimeout(() => {
      const next = kioskSecondsLeft - 1;
      setKioskSecondsLeft(next);
      if (next === 0 && tokenInfo?.shiftId) {
        handleFetchToken(tokenInfo.shiftId);
      }
    }, 1000);
    return () => clearTimeout(t);
  }, [tokenInfo, kioskSecondsLeft]);

  const schedulePreview = useMemo(
    () => computeScheduleRange(shiftDate, startTime, endTime, timezone),
    [shiftDate, startTime, endTime, timezone],
  );

  function applyTemplate(tplId: string) {
    const t = templates.find((item) => item.id === tplId);
    if (!t) return;
    setTitle(t.title);
    setRoleName(t.roleName);
    setDescription(t.description);
    setHeadcount(t.requiredHeadcount);
    setPayRate(t.payRate);
    setPayType(t.payType || 'HOURLY');
    setInstantBook(t.instantBook);
    setIsSurge(t.isSurge);
    if (t.venueId) setVenueId(t.venueId);
    if (t.categoryId) setCategoryId(t.categoryId);
    setStatusMsg(`Loaded template "${t.templateName}".`);
  }

  async function handleCreateShift() {
    if (isSubmitting) return;
    setErrMsg('');
    setStatusMsg('');
    if (!schedulePreview) {
      setErrMsg('Please choose a valid shift date, start time, and end time.');
      return;
    }
    setIsSubmitting(true);
    try {
      const res = await apiFetch<{ shift: any; moderation?: any }>('/shifts', {
        method: 'POST',
        body: JSON.stringify({
          venueId,
          categoryId,
          title: title.trim(),
          roleName: roleName.trim(),
          description: description.trim(),
          requiredHeadcount: Number(headcount),
          startAt: schedulePreview.startAt,
          endAt: schedulePreview.endAt,
          timezone,
          payType,
          payRate: Number(payRate),
          instantBook,
          isSurge,
          ...(templateName.trim() ? { templateName: templateName.trim() } : {}),
        }),
      });
      setTemplateName('');
      setReviewStep(false);
      if (res.shift?.status === 'OPEN') {
        setStatusMsg('Published — Visible to verified workers nearby.');
        if (triggerMilestoneOnce('business_first_shift')) {
          setMilestone({
            id: `shift-${Date.now()}`,
            title: 'First Shift Published!',
            detail: 'Your shift is live in worker discovery within your venue geofence.',
          });
        }
      } else if (res.shift?.moderationStatus === 'UNAVAILABLE_RETRY') {
        setStatusMsg(
          'Moderation Check Delayed — Automated screening was unavailable. Use Retry Screening or wait for manual Ops review.',
        );
      } else {
        setStatusMsg(
          'Under Review — Your shift is pending Trust & Safety review and is hidden from discovery until approved.',
        );
      }
      if (res.shift?.id) setSelectedShiftId(res.shift.id);
      await loadAll();
    } catch (err: any) {
      setErrMsg(err.message || 'Unable to publish shift.');
    } finally {
      setIsSubmitting(false);
    }
  }

  async function handleRetryModeration(shiftId: string) {
    if (isSubmitting) return;
    setErrMsg('');
    setIsSubmitting(true);
    try {
      const res = await apiFetch<any>(`/shifts/${shiftId}/retry-moderation`, { method: 'POST' });
      const nextStatus = res.shift?.status || res.status;
      setStatusMsg(
        nextStatus === 'OPEN'
          ? 'Screening passed — Shift is now Published!'
          : 'Moderation check updated. Check shift status badge.',
      );
      await loadAll();
    } catch (err: any) {
      setErrMsg(err.message || 'Retry screening failed.');
    } finally {
      setIsSubmitting(false);
    }
  }

  async function handleClone(id: string) {
    if (isSubmitting) return;
    setErrMsg('');
    setIsSubmitting(true);
    try {
      await apiFetch(`/shifts/${id}/clone`, { method: 'POST', body: JSON.stringify({ offsetDays: 7 }) });
      setStatusMsg('Shift cloned for next week!');
      await loadAll();
    } catch (err: any) {
      setErrMsg(err.message || 'Unable to clone shift.');
    } finally {
      setIsSubmitting(false);
    }
  }

  async function handleDecision(shiftId: string, appId: string, decision: string, workerName?: string) {
    if (isSubmitting) return;
    if (
      decision === 'STANDBY' &&
      workerName !== undefined &&
      typeof window !== 'undefined' &&
      !window.confirm(`Release ${workerName || 'this worker'}'s confirmed slot and move them to Standby?`)
    ) {
      return;
    }
    setErrMsg('');
    setIsSubmitting(true);
    try {
      await apiFetch(`/shifts/${shiftId}/applications/${appId}/decision`, {
        method: 'POST',
        body: JSON.stringify({ decision }),
      });
      setStatusMsg(`Applicant updated to ${decision}.`);
      await loadAll();
    } catch (err: any) {
      setErrMsg(err.message || 'Could not update applicant decision.');
    } finally {
      setIsSubmitting(false);
    }
  }

  async function handleRequestBackup(shiftId: string) {
    if (isSubmitting) return;
    setErrMsg('');
    setIsSubmitting(true);
    try {
      const res = await apiFetch<{ alertedWorkersCount: number }>(`/shifts/${shiftId}/request-backup`, {
        method: 'POST',
      });
      setStatusMsg(`Backup alert sent via WhatsApp/Push to ${res.alertedWorkersCount} nearby verified workers!`);
      await loadAll();
    } catch (err: any) {
      setErrMsg(err.message || 'Could not send backup alert.');
    } finally {
      setIsSubmitting(false);
    }
  }

  async function handleFetchToken(shiftId: string) {
    try {
      const tok = await apiFetch<any>(`/attendance/shifts/${shiftId}/token`);
      setTokenInfo(tok);
      setKioskSecondsLeft(tok.expiresInSeconds || 60);
    } catch (err: any) {
      setErrMsg(err.message || 'Unable to load Kiosk QR/OTP.');
    }
  }

  async function handleApproveHours(app: any) {
    if (isSubmitting) return;
    setErrMsg('');
    setIsSubmitting(true);
    try {
      const ot = overtimeMap[app.id] || { minutes: '0', reason: '' };
      const otMins = Math.max(0, Number(ot.minutes || 0));
      const baseMins = app.attendance?.approvedMinutes || 360;
      await apiFetch(`/attendance/${app.id}/approve`, {
        method: 'POST',
        body: JSON.stringify({
          overtimeMinutes: otMins,
          approvedMinutes: baseMins + otMins,
          overtimeReason: ot.reason || undefined,
        }),
      });
      setStatusMsg(`Approved hours (+${otMins}m overtime)!`);
      await loadAll();
    } catch (err: any) {
      setErrMsg(err.message || 'Unable to approve hours.');
    } finally {
      setIsSubmitting(false);
    }
  }

  async function handleOpenCheckout(shiftId: string) {
    if (isSubmitting) return;
    setErrMsg('');
    setIsSubmitting(true);
    try {
      const orderRes = await apiFetch<any>(`/payments/shifts/${shiftId}/checkout-order`, {
        method: 'POST',
        headers: { 'Idempotency-Key': `web-order-${shiftId}` },
      });
      setCheckoutModal({ shiftId, ...orderRes });
    } catch (err: any) {
      setErrMsg(err.message || 'Unable to create checkout order.');
    } finally {
      setIsSubmitting(false);
    }
  }

  async function handleLiveRazorpayCheckout() {
    if (!checkoutModal || isSubmitting) return;
    setErrMsg('');
    setIsSubmitting(true);
    try {
      const loaded = await loadRazorpayScript();
      if (!loaded || !window.Razorpay) {
        throw new Error('Unable to load Razorpay Checkout JS. Please check your network and retry.');
      }
      const order = checkoutModal.order || {};
      const keyId = order.keyId || process.env.NEXT_PUBLIC_RAZORPAY_KEY_ID;
      if (!keyId) {
        throw new Error('Missing Razorpay keyId from checkout order response.');
      }

      const rzp = new window.Razorpay({
        key: keyId,
        amount: order.amountPaise,
        currency: order.currency || 'INR',
        name: 'PARTSHIFT',
        image: `${typeof window !== 'undefined' ? window.location.origin : ''}/brand/icon-192.png`,
        description: `Shift Settlement (${order.gatewayOrderId})`,
        order_id: order.gatewayOrderId,
        handler: async (response: {
          razorpay_order_id: string;
          razorpay_payment_id: string;
          razorpay_signature: string;
        }) => {
          try {
            const verifyRes = await apiFetch<any>(`/payments/shifts/${checkoutModal.shiftId}/verify-checkout`, {
              method: 'POST',
              headers: { 'Idempotency-Key': `web-verify-${response.razorpay_order_id}` },
              body: JSON.stringify(response),
            });
            const verifiedGatewayCreds = {
              razorpay_order_id: response.razorpay_order_id,
              razorpay_payment_id: response.razorpay_payment_id || verifyRes?.payment?.gatewayPaymentId || '',
              razorpay_signature: response.razorpay_signature || verifyRes?.payment?.gatewaySignature || '',
            };
            setCheckoutModal(null);
            setInvoiceModal({
              ...verifyRes,
              verifiedGatewayCreds,
              fromMobileHandoff: Boolean(checkoutModal.fromMobileHandoff || checkoutOrderIdParam),
            });
            setStatusMsg('Payment captured! Transfer status updated.');
            await loadAll();
            await loadShiftPaymentStatus(checkoutModal.shiftId);
          } catch (err: any) {
            setErrMsg(err.message || 'Payment verification failed.');
          } finally {
            setIsSubmitting(false);
          }
        },
        modal: {
          ondismiss: () => setIsSubmitting(false),
        },
      });
      rzp.on?.('payment.failed', async (response: any) => {
        const reason =
          response?.error?.description ||
          response?.error?.reason ||
          'Payment failed — Retry Checkout.';
        setErrMsg(`Payment Failed — ${reason}`);
        setIsSubmitting(false);
        await loadShiftPaymentStatus(checkoutModal.shiftId);
        await loadAll();
      });
      rzp.open();
    } catch (err: any) {
      setErrMsg(err.message || 'Checkout initialization failed.');
      setIsSubmitting(false);
    }
  }

  async function handleSandboxCheckout() {
    if (!checkoutModal || isSubmitting) return;
    setErrMsg('');
    setIsSubmitting(true);
    try {
      const orderId = checkoutModal.order?.gatewayOrderId;
      const res = await apiFetch<any>(`/payments/shifts/${checkoutModal.shiftId}/verify-checkout`, {
        method: 'POST',
        headers: { 'Idempotency-Key': `web-verify-${orderId}` },
        body: JSON.stringify({
          razorpay_order_id: orderId,
          sandboxAutoSign: true,
        }),
      });
      const verifiedGatewayCreds =
        res?.payment?.gatewayPaymentId || res?.payment?.gatewaySignature
          ? {
              razorpay_order_id: res?.payment?.gatewayOrderId || orderId || '',
              razorpay_payment_id: res?.payment?.gatewayPaymentId || '',
              razorpay_signature: res?.payment?.gatewaySignature || '',
            }
          : undefined;
      setCheckoutModal(null);
      setInvoiceModal({
        ...res,
        verifiedGatewayCreds,
        fromMobileHandoff: Boolean(checkoutModal.fromMobileHandoff || checkoutOrderIdParam),
      });
      setStatusMsg('Sandbox Route split payout completed!');
      await loadAll();
      await loadShiftPaymentStatus(checkoutModal.shiftId);
    } catch (err: any) {
      setErrMsg(err.message || 'Sandbox checkout failed.');
    } finally {
      setIsSubmitting(false);
    }
  }

  async function handleCopyText(field: string, value: string) {
    if (!value) return;
    try {
      await navigator.clipboard?.writeText(value);
      setCopiedField(field);
      setTimeout(() => setCopiedField((prev) => (prev === field ? null : prev)), 2000);
    } catch {
      setErrMsg(`Unable to copy ${field}. Please copy it manually.`);
    }
  }

  async function handleRetryTransfer(transferId: string) {
    if (isSubmitting) return;
    setErrMsg('');
    setIsSubmitting(true);
    try {
      await apiFetch(`/payments/transfers/${transferId}/retry`, { method: 'POST' });
      setStatusMsg('Payout transfer retry initiated!');
      if (selectedShiftId) await loadShiftPaymentStatus(selectedShiftId);
      await loadAll();
    } catch (err: any) {
      setErrMsg(err.message || 'Transfer retry failed.');
    } finally {
      setIsSubmitting(false);
    }
  }

  async function handleSettle(shiftId: string) {
    if (isSubmitting) return;
    setErrMsg('');
    setIsSubmitting(true);
    try {
      const res = await apiFetch(`/payments/shifts/${shiftId}/settle`, {
        method: 'POST',
        headers: { 'Idempotency-Key': `web-settle-${shiftId}` },
      });
      setInvoiceModal(res);
      await loadAll();
      await loadShiftPaymentStatus(shiftId);
    } catch (err: any) {
      setErrMsg(err.message || 'Settle failed.');
    } finally {
      setIsSubmitting(false);
    }
  }

  async function handlePrintInvoice(paymentId: string) {
    try {
      const res = await apiFetch<{ html: string }>(`/payments/invoices/${paymentId}/html`);
      const iframe = document.createElement('iframe');
      iframe.setAttribute('sandbox', 'allow-same-origin allow-modals');
      iframe.setAttribute('aria-hidden', 'true');
      iframe.style.position = 'fixed';
      iframe.style.right = '0';
      iframe.style.bottom = '0';
      iframe.style.width = '0';
      iframe.style.height = '0';
      iframe.style.border = '0';
      iframe.srcdoc = res.html;
      iframe.onload = () => {
        try {
          iframe.contentWindow?.focus();
          iframe.contentWindow?.print();
        } finally {
          setTimeout(() => iframe.remove(), 1500);
        }
      };
      document.body.appendChild(iframe);
    } catch (err: any) {
      setErrMsg(err.message || 'Unable to load GST invoice.');
    }
  }

  async function handleSubmitRating(e: React.FormEvent) {
    e.preventDefault();
    if (!ratingApp || isSubmitting) return;
    setIsSubmitting(true);
    try {
      await apiFetch(`/payments/applications/${ratingApp.id}/review`, {
        method: 'POST',
        body: JSON.stringify({ rating: ratingStars, comment: ratingComment, tags: ['Punctual'] }),
      });
      setRatingApp(null);
      setStatusMsg('Worker rating submitted!');
      await loadAll();
    } catch (err: any) {
      setErrMsg(err.message || 'Could not submit rating.');
    } finally {
      setIsSubmitting(false);
    }
  }

  async function handleAddressSearch() {
    if (!vSearchQ.trim()) return;
    setSearchingGeo(true);
    setErrMsg('');
    try {
      const res = await apiFetch<any[] | { results: any[] }>(
        `/shifts/geocode?q=${encodeURIComponent(vSearchQ.trim())}`,
      );
      const list = Array.isArray(res) ? res : res?.results || [];
      setGeocodeResults(list);
      if (list.length === 0) {
        setStatusMsg('No matching landmarks found. Try a broader area name or Use Current GPS.');
      }
    } catch (err: any) {
      setErrMsg(err.message || 'Address lookup failed.');
    } finally {
      setSearchingGeo(false);
    }
  }

  function handleUseCurrentGpsForVenue() {
    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      setErrMsg('Browser geolocation is unavailable.');
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setVLat(Number(pos.coords.latitude.toFixed(6)));
        setVLng(Number(pos.coords.longitude.toFixed(6)));
        if (!vAddr) setVAddr(vSearchQ || 'Pinned via Current GPS');
        setStatusMsg('Venue GPS pin locked from your current location.');
      },
      () => setErrMsg('Location permission denied. Search for an address or landmark instead.'),
    );
  }

  async function handleCreateVenue(e: React.FormEvent) {
    e.preventDefault();
    if (isSubmitting) return;
    setErrMsg('');
    if (vLat === null || vLng === null) {
      setErrMsg('Please search and select an address pin (or Use Current GPS) before saving the venue.');
      return;
    }
    setIsSubmitting(true);
    try {
      await apiFetch('/businesses/me/venues', {
        method: 'POST',
        body: JSON.stringify({
          name: vName.trim(),
          address: vAddr.trim(),
          cityId: vCityId || catalog.cities[0]?.id,
          lat: vLat,
          lng: vLng,
          geofenceRadiusM: Number(vRadius),
        }),
      });
      setVName('');
      setVAddr('');
      setVSearchQ('');
      setGeocodeResults([]);
      setVLat(null);
      setVLng(null);
      setStatusMsg('Venue added with confirmed 100m GPS geofence!');
      await loadAll();
    } catch (err: any) {
      setErrMsg(err.message || 'Unable to save venue.');
    } finally {
      setIsSubmitting(false);
    }
  }

  async function handleUploadGstCert(file: File | undefined) {
    if (!file) return;
    const reader = new FileReader();
    reader.onload = async () => {
      try {
        const res = await apiFetch<{ fileUrl: string }>('/storage/kyc-upload', {
          method: 'POST',
          body: JSON.stringify({ side: 'gst', base64Data: reader.result as string, mimeType: file.type }),
        });
        setGstCertUrl(res.fileUrl);
        setStatusMsg('GST certificate uploaded securely to encrypted vault.');
      } catch (err: any) {
        setErrMsg(err.message || 'Failed to upload GST certificate.');
      }
    };
    reader.readAsDataURL(file);
  }

  async function handleSubmitGstKyc(e: React.FormEvent) {
    e.preventDefault();
    if (isSubmitting) return;
    setErrMsg('');
    setIsSubmitting(true);
    try {
      await apiFetch('/businesses/me/kyc', {
        method: 'POST',
        body: JSON.stringify({
          gstin: gstinInput.trim().toUpperCase(),
          ...(gstCertUrl ? { certImageUrl: gstCertUrl } : {}),
        }),
      });
      setStatusMsg('Business GST KYC submitted to Operations verification queue!');
      await loadAll();
    } catch (err: any) {
      setErrMsg(err.message || 'Unable to submit GST KYC.');
    } finally {
      setIsSubmitting(false);
    }
  }

  if (authState === 'loading') {
    return <BrandLoadingScreen label="Loading Employer Operations…" />;
  }

  if (authState === 'denied') {
    return (
      <AccessDeniedScreen
        expectedRole="BUSINESS"
        actualRole={authUser?.role}
        onSignedOut={() => router.replace('/?role=BUSINESS')}
      />
    );
  }

  if (authState === 'error') {
    return (
      <SessionVerifyErrorCard
        message={authErrMsg}
        onRetry={verifySession}
        retrying={retryingAuth}
      />
    );
  }

  if (authState === 'expired') {
    const nextBusinessPath = checkoutShiftIdParam
      ? `/business?checkoutShiftId=${encodeURIComponent(checkoutShiftIdParam)}${
          checkoutOrderIdParam ? `&orderId=${encodeURIComponent(checkoutOrderIdParam)}` : ''
        }`
      : '/business';
    return (
      <div className="min-h-screen bg-light-background dark:bg-dark-background p-6 flex items-center justify-center">
        <div className="max-w-xl w-full">
          <SessionExpiredBanner role="BUSINESS" nextPath={nextBusinessPath} />
        </div>
      </div>
    );
  }

  const filteredShifts = shifts.filter(
    (s) =>
      !searchQuery ||
      s.title.toLowerCase().includes(searchQuery.toLowerCase()) ||
      s.venue?.name?.toLowerCase().includes(searchQuery.toLowerCase()),
  );
  const activeShift = filteredShifts.find((s) => s.id === selectedShiftId) || filteredShifts[0] || shifts[0];
  const bizKycStatus = business?.kycStatus || 'UNVERIFIED';
  const bizVerified = bizKycStatus === 'VERIFIED';
  const bizReviewerNote = business?.latestKycSubmission?.reviewerNote || business?.kycReviewerNote;
  const activeTransfers = shiftPaymentStatus?.payoutTransfers || activeShift?.payments?.[0]?.payoutTransfers || [];

  return (
    <div className="min-h-screen flex bg-light-background dark:bg-dark-background text-light-on-background dark:text-dark-on-background overflow-x-hidden">
      <aside className="hidden lg:flex w-[248px] shrink-0 bg-light-surface/85 dark:bg-dark-surface/85 liquid-glass-subtle border-r border-light-outline/80 dark:border-dark-outline/80 flex-col justify-between p-5">
        <div className="flex flex-col gap-6">
          <div className="flex items-center justify-between px-1">
            <Link href="/" className="flex items-center gap-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-primary dark:focus-visible:ring-dark-primary rounded-lg">
              <BrandLogo size="sm" />
            </Link>
            {business?.proTier && <span className="text-xs font-medium text-light-primary dark:text-dark-primary">Pro</span>}
          </div>

          <div className="p-3 rounded-xl bg-light-background dark:bg-dark-background border border-light-outline dark:border-dark-outline">
            <p className="text-xs font-semibold truncate">{business?.companyName || 'Business Account'}</p>
            <p className="text-[11px] text-light-on-surface-variant dark:text-dark-on-surface-variant truncate mt-0.5">
              GSTIN: {business?.gstin || 'Pending'} · {bizKycStatus}
            </p>
          </div>

          <nav aria-label="Business dashboard navigation" className="flex flex-col gap-1 text-sm font-medium">
            {[
              { id: 'shifts', label: 'Post & Manage Shifts', icon: LayoutDashboard },
              { id: 'venues', label: 'Venues & GST', icon: MapPin },
              { id: 'analytics', label: 'Analytics', icon: BarChart3 },
            ].map((item) => {
              const Icon = item.icon;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setTab(item.id as any)}
                  className={`min-h-[44px] flex items-center gap-2.5 px-3 py-2.5 rounded-xl text-left transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-primary ${
                    tab === item.id
                      ? 'bg-light-surface-elevated dark:bg-dark-surface-elevated border border-light-outline/60 dark:border-dark-outline/60 font-semibold'
                      : 'text-light-on-surface-variant dark:text-dark-on-surface-variant hover:bg-light-background dark:hover:bg-dark-surface-elevated'
                  }`}
                >
                  <Icon className="w-4 h-4 text-light-primary dark:text-dark-primary" aria-hidden="true" />
                  <span>{item.label}</span>
                </button>
              );
            })}
          </nav>
        </div>

        <div className="pt-4 border-t border-light-outline dark:border-dark-outline space-y-3">
          <div className="flex items-center justify-between gap-2">
            <ThemeToggle compact />
            <button
              type="button"
              onClick={async () => {
                await logout();
                router.push('/?role=BUSINESS');
              }}
              className="flex-1 min-h-[44px] py-2 px-3 rounded-full border border-light-outline dark:border-dark-outline text-xs font-semibold flex items-center justify-center gap-1.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-primary"
            >
              <LogOut className="w-3.5 h-3.5" aria-hidden="true" /> Logout
            </button>
          </div>
          <div className="flex items-center justify-between text-[11px] text-light-on-surface-variant dark:text-dark-on-surface-variant px-1">
            <Link href="/support" className="min-h-[44px] inline-flex items-center underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-primary rounded">Support</Link>
            <Link href="/privacy" className="min-h-[44px] inline-flex items-center underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-primary rounded">Privacy</Link>
            <Link href="/terms" className="min-h-[44px] inline-flex items-center underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-primary rounded">Terms</Link>
          </div>
        </div>
      </aside>

      <div className="flex-1 flex flex-col min-w-0">
        <OfflineBanner onRetry={loadAll} />

        <header className="sticky top-0 z-20 bg-light-surface/85 dark:bg-dark-surface/85 liquid-glass-subtle border-b border-light-outline/80 dark:border-dark-outline/80 px-4 sm:px-6 lg:px-8 py-3.5 flex flex-wrap items-center justify-between gap-3">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="text-lg sm:text-xl font-bold tracking-[-0.02em]">Employer Operations</h1>
              <RealtimeStatusBadge
                status={wsStatus}
                onReconnect={() => {
                  setWsStatus('reconnecting');
                  setWsReconnectTick((t) => t + 1);
                }}
              />
            </div>
            <p className="text-xs text-light-on-surface-variant dark:text-dark-on-surface-variant mt-0.5">
              Post shifts, screen applicants, run 60s attendance kiosk &amp; settle GST invoices
            </p>
          </div>

          <div className="flex items-center gap-2 flex-wrap">
            <div className="relative">
              <label htmlFor="biz-search" className="sr-only">
                Search shifts or venues
              </label>
              <Search className="w-4 h-4 text-light-on-surface-variant absolute left-3.5 top-3" aria-hidden="true" />
              <input
                id="biz-search"
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search shifts or venues"
                className="min-h-[44px] pl-9 pr-4 rounded-full bg-light-background dark:bg-dark-background border border-light-outline dark:border-dark-outline text-xs focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-primary dark:focus-visible:ring-dark-primary"
              />
            </div>
            <div className="lg:hidden mr-1">
              <BrandLogo variant="symbol" size="sm" />
            </div>
            <NotificationCenter onStatusMessage={setStatusMsg} />
            <div className="lg:hidden">
              <ThemeToggle compact />
            </div>
          </div>

          <nav aria-label="Business mobile tabs" className="w-full flex lg:hidden gap-1.5 overflow-x-auto pb-1">
            {[
              { id: 'shifts', label: 'Post & Shifts' },
              { id: 'venues', label: 'Venues & GST' },
              { id: 'analytics', label: 'Analytics' },
            ].map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => setTab(t.id as any)}
                className={`min-h-[44px] px-4 rounded-full text-xs font-semibold shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-primary ${
                  tab === t.id
                    ? 'bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary'
                    : 'border border-light-outline dark:border-dark-outline'
                }`}
              >
                {t.label}
              </button>
            ))}
          </nav>
        </header>

        <main className="p-4 sm:p-6 lg:p-8 max-w-[1280px] w-full space-y-6">
          <MilestoneBurst milestone={milestone} onDismiss={() => setMilestone(null)} />
          <div aria-live="polite" className="space-y-2">
            {statusMsg && (
              <div className="p-3.5 rounded-xl bg-light-primary-container dark:bg-dark-primary-container text-light-on-primary-container dark:text-dark-on-primary-container text-xs font-semibold flex items-center justify-between gap-2">
                <span>{statusMsg}</span>
                <button type="button" onClick={() => setStatusMsg('')} className="min-h-[44px] px-2 underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-primary rounded">
                  Dismiss
                </button>
              </div>
            )}
            {errMsg && (
              <div role="alert" className="p-3.5 rounded-xl bg-light-error-container dark:bg-dark-error-container text-light-on-error-container dark:text-dark-on-error-container text-xs font-semibold flex items-center justify-between gap-2">
                <span>{errMsg}</span>
                <button type="button" onClick={() => setErrMsg('')} className="min-h-[44px] px-2 underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-primary rounded">
                  Dismiss
                </button>
              </div>
            )}
          </div>

          {bizErr && <SectionErrorCard title="Business profile unavailable" message={bizErr} onRetry={loadAll} />}
          {shiftsErr && <SectionErrorCard title="Shifts section unavailable" message={shiftsErr} onRetry={loadAll} />}

          {/* Employer Publication Gate Banner (PS-05) */}
          {business && !bizVerified && (
            <div className="rounded-2xl bg-light-warning-container dark:bg-dark-warning-container text-light-on-warning-container dark:text-dark-on-warning-container p-4 flex flex-wrap items-center justify-between gap-3">
              <div className="space-y-1 text-xs">
                <p className="font-bold">
                  {bizKycStatus === 'REJECTED'
                    ? 'Action Needed — Business GST Verification Rejected'
                    : bizKycStatus === 'PENDING_REVIEW'
                      ? 'Employer Verification Under Review'
                      : 'Employer Verification Required to Publish Shifts'}
                </p>
                <p>
                  {bizKycStatus === 'REJECTED'
                    ? `Reviewer note: ${bizReviewerNote || 'Please re-submit valid GSTIN & certificate.'}`
                    : bizKycStatus === 'PENDING_REVIEW'
                      ? 'Your GST verification is pending Operations approval. Shift publishing unlocks once verified.'
                      : 'Submit your 15-character Indian GSTIN and create at least one verified venue pin to publish live shifts.'}
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <Link
                  href="/support#kyc"
                  className="min-h-[44px] inline-flex items-center px-2 text-xs font-semibold underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-primary rounded"
                >
                  Verification Help
                </Link>
                <button
                  type="button"
                  onClick={() => setTab('venues')}
                  className="min-h-[44px] px-4 rounded-full bg-light-surface dark:bg-dark-surface text-light-on-surface dark:text-dark-on-surface text-xs font-semibold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-primary"
                >
                  {bizKycStatus === 'REJECTED' ? 'Fix & Resubmit GST' : 'Complete GST & Venues'}
                </button>
              </div>
            </div>
          )}

          {tab === 'shifts' && (
            <div className="grid lg:grid-cols-12 gap-6 items-start">
              {/* Left 5 cols: Post a Shift FIRST + Shift List */}
              <div className="lg:col-span-5 min-w-0 space-y-5">
                <section
                  aria-label="Post a Shift"
                  className="rounded-2xl bg-light-surface dark:bg-dark-surface border border-light-outline dark:border-dark-outline p-5 space-y-3.5"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h2 className="font-bold text-base flex items-center gap-1.5">
                      <Plus className="w-4 h-4 text-light-primary dark:text-dark-primary" aria-hidden="true" />
                      Post a Shift
                    </h2>
                    <span className="shrink-0 text-[11px] px-2.5 py-0.5 rounded-full bg-light-primary-container dark:bg-dark-primary-container text-light-on-primary-container dark:text-dark-on-primary-container font-semibold">
                      Step {reviewStep ? '2 of 2: Review' : '1 of 2: Details'}
                    </span>
                  </div>

                  <StepProgressBar
                    currentStep={reviewStep ? 2 : 1}
                    totalSteps={2}
                    label={reviewStep ? 'Review & Publish Shift' : 'Shift Details & Schedule'}
                    indeterminate={isSubmitting}
                  />

                  {!reviewStep ? (
                    <form
                      onSubmit={(e) => {
                        e.preventDefault();
                        setScheduleError('');
                        setPayRateError('');
                        if (!schedulePreview) {
                          setScheduleError('Please choose a valid shift date, start time, and end time.');
                          return;
                        }
                        const startMs = new Date(schedulePreview.startAt).getTime();
                        if (startMs < Date.now() - 5 * 60 * 1000) {
                          setScheduleError('Start time must be in the future.');
                          return;
                        }
                        if (schedulePreview.durationHours < 1 || schedulePreview.durationHours > 24) {
                          setScheduleError('Shift duration must be between 1 hour and 24 hours.');
                          return;
                        }
                        if (!Number.isFinite(payRate) || payRate < 100) {
                          setPayRateError('Pay rate must be at least ₹100.');
                          return;
                        }
                        setReviewStep(true);
                      }}
                      className="space-y-3"
                    >
                      {templates.length > 0 && (
                        <div>
                          <label htmlFor="shift-template" className="block text-[11px] font-medium mb-1">
                            Load Saved Template (Optional)
                          </label>
                          <select
                            id="shift-template"
                            onChange={(e) => applyTemplate(e.target.value)}
                            defaultValue=""
                            className="w-full min-h-[44px] px-3 py-2 border border-light-outline dark:border-dark-outline bg-light-background dark:bg-dark-background rounded-xl text-xs focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-primary dark:focus-visible:ring-dark-primary"
                          >
                            <option value="" disabled>
                              Select a saved template…
                            </option>
                            {templates.map((t) => (
                              <option key={t.id} value={t.id}>
                                {t.templateName} ({t.requiredHeadcount} staff · ₹{t.payRate})
                              </option>
                            ))}
                          </select>
                        </div>
                      )}

                      <div>
                        <label htmlFor="shift-title" className="block text-xs font-medium mb-1">
                          Shift Title
                        </label>
                        <input
                          id="shift-title"
                          value={title}
                          onChange={(e) => setTitle(e.target.value)}
                          required
                          className="w-full min-h-[44px] px-3 py-2 border border-light-outline dark:border-dark-outline bg-light-background dark:bg-dark-background rounded-xl text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-primary dark:focus-visible:ring-dark-primary"
                        />
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                        <div>
                          <label htmlFor="shift-venue" className="block text-xs font-medium mb-1">
                            Venue
                          </label>
                          <select
                            id="shift-venue"
                            value={venueId}
                            onChange={(e) => setVenueId(e.target.value)}
                            required
                            className="w-full min-h-[44px] px-3 py-2 border border-light-outline dark:border-dark-outline bg-light-background dark:bg-dark-background rounded-xl text-xs focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-primary dark:focus-visible:ring-dark-primary"
                          >
                            {!business?.venues?.length && <option value="">Add a venue first</option>}
                            {business?.venues?.map((v: any) => (
                              <option key={v.id} value={v.id}>
                                {v.name}
                              </option>
                            ))}
                          </select>
                        </div>
                        <div>
                          <label htmlFor="shift-category" className="block text-xs font-medium mb-1">
                            Category
                          </label>
                          <select
                            id="shift-category"
                            value={categoryId}
                            onChange={(e) => setCategoryId(e.target.value)}
                            className="w-full min-h-[44px] px-3 py-2 border border-light-outline dark:border-dark-outline bg-light-background dark:bg-dark-background rounded-xl text-xs focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-primary dark:focus-visible:ring-dark-primary"
                          >
                            {catalog.categories.map((c) => (
                              <option key={c.id} value={c.id}>
                                {c.name}
                              </option>
                            ))}
                          </select>
                        </div>
                      </div>

                      {/* Real Date, Start/End Time, Timezone, Overnight indicator */}
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                        <div>
                          <label htmlFor="shift-date" className="block text-xs font-medium mb-1">
                            Shift Date
                          </label>
                          <input
                            id="shift-date"
                            type="date"
                            value={shiftDate}
                            onChange={(e) => setShiftDate(e.target.value)}
                            required
                            className="w-full min-h-[44px] px-3 py-2 border border-light-outline dark:border-dark-outline bg-light-background dark:bg-dark-background rounded-xl text-xs focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-primary dark:focus-visible:ring-dark-primary"
                          />
                        </div>
                        <div>
                          <label htmlFor="shift-tz" className="block text-xs font-medium mb-1">
                            Timezone
                          </label>
                          <select
                            id="shift-tz"
                            value={timezone}
                            onChange={(e) => setTimezone(e.target.value)}
                            className="w-full min-h-[44px] px-3 py-2 border border-light-outline dark:border-dark-outline bg-light-background dark:bg-dark-background rounded-xl text-xs focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-primary dark:focus-visible:ring-dark-primary"
                          >
                            <option value="Asia/Kolkata">Asia/Kolkata (IST)</option>
                            <option value="Asia/Dubai">Asia/Dubai (GST)</option>
                            <option value="UTC">UTC</option>
                          </select>
                        </div>
                      </div>

                      <div className="grid grid-cols-2 gap-2.5">
                        <div>
                          <label htmlFor="shift-start" className="block text-xs font-medium mb-1">
                            Start Time
                          </label>
                          <input
                            id="shift-start"
                            type="time"
                            value={startTime}
                            onChange={(e) => setStartTime(e.target.value)}
                            required
                            className="w-full min-h-[44px] px-3 py-2 border border-light-outline dark:border-dark-outline bg-light-background dark:bg-dark-background rounded-xl text-xs focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-primary dark:focus-visible:ring-dark-primary"
                          />
                        </div>
                        <div>
                          <label htmlFor="shift-end" className="block text-xs font-medium mb-1">
                            End Time
                          </label>
                          <input
                            id="shift-end"
                            type="time"
                            value={endTime}
                            onChange={(e) => setEndTime(e.target.value)}
                            required
                            className="w-full min-h-[44px] px-3 py-2 border border-light-outline dark:border-dark-outline bg-light-background dark:bg-dark-background rounded-xl text-xs focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-primary dark:focus-visible:ring-dark-primary"
                          />
                        </div>
                      </div>

                      {schedulePreview && (
                        <div
                          aria-live="polite"
                          className="p-2.5 rounded-xl bg-light-background dark:bg-dark-surface-elevated border border-light-outline dark:border-dark-outline text-[11px] flex flex-wrap items-center justify-between gap-2"
                        >
                          <span>
                            Duration: <strong>{schedulePreview.durationHours}h</strong> ({timezone})
                          </span>
                          {schedulePreview.overnight && (
                            <span className="px-2 py-0.5 rounded-full bg-light-warning-container dark:bg-dark-warning-container text-light-on-warning-container dark:text-dark-on-warning-container font-semibold">
                              Ends next day (+1 day) · {schedulePreview.durationHours}h shift
                            </span>
                          )}
                        </div>
                      )}
                      {scheduleError && (
                        <p id="shift-schedule-error" role="alert" className="text-xs font-medium text-error dark:text-error-dark">
                          {scheduleError}
                        </p>
                      )}

                      <div className="grid grid-cols-3 gap-2">
                        <div>
                          <label htmlFor="shift-headcount" className="block text-xs font-medium mb-1">
                            Staff Needed
                          </label>
                          <input
                            id="shift-headcount"
                            type="number"
                            min={1}
                            value={headcount}
                            onChange={(e) => setHeadcount(Number(e.target.value))}
                            className="w-full min-h-[44px] px-3 py-2 border border-light-outline dark:border-dark-outline bg-light-background dark:bg-dark-background rounded-xl text-sm font-mono focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-primary dark:focus-visible:ring-dark-primary"
                          />
                        </div>
                        <div>
                          <label htmlFor="shift-paytype" className="block text-xs font-medium mb-1">
                            Pay Type
                          </label>
                          <select
                            id="shift-paytype"
                            value={payType}
                            onChange={(e) => setPayType(e.target.value as any)}
                            className="w-full min-h-[44px] px-2.5 py-2 border border-light-outline dark:border-dark-outline bg-light-background dark:bg-dark-background rounded-xl text-xs focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-primary dark:focus-visible:ring-dark-primary"
                          >
                            <option value="HOURLY">Hourly</option>
                            <option value="FIXED">Fixed</option>
                          </select>
                        </div>
                        <div>
                          <label htmlFor="shift-payrate" className="block text-xs font-medium mb-1">
                            Pay (₹)
                          </label>
                          <input
                            id="shift-payrate"
                            type="number"
                            min={100}
                            value={payRate}
                            onChange={(e) => {
                              const val = Number(e.target.value);
                              setPayRate(val);
                              if (!Number.isFinite(val) || val < 100) {
                                setPayRateError('Pay rate must be at least ₹100.');
                              } else {
                                setPayRateError('');
                              }
                            }}
                            aria-invalid={Boolean(payRateError)}
                            aria-describedby={payRateError ? 'shift-payrate-error' : 'shift-payrate-hint'}
                            className="w-full min-h-[44px] px-3 py-2 border border-light-outline dark:border-dark-outline bg-light-background dark:bg-dark-background rounded-xl text-sm font-mono focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-primary"
                          />
                          <p id="shift-payrate-hint" className="sr-only">
                            Minimum pay rate is ₹100.
                          </p>
                          <FieldFeedback
                            id="shift-payrate-error"
                            error={payRateError}
                          />
                        </div>
                      </div>

                      <div>
                        <label htmlFor="shift-desc" className="block text-xs font-medium mb-1">
                          Duties &amp; Instructions
                        </label>
                        <textarea
                          id="shift-desc"
                          rows={2}
                          value={description}
                          onChange={(e) => setDescription(e.target.value)}
                          className="w-full px-3 py-2 border border-light-outline dark:border-dark-outline bg-light-background dark:bg-dark-background rounded-xl text-xs focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-primary dark:focus-visible:ring-dark-primary"
                        />
                      </div>

                      <div>
                        <label htmlFor="shift-tplname" className="block text-xs font-medium mb-1">
                          Save as Template (Optional)
                        </label>
                        <input
                          id="shift-tplname"
                          value={templateName}
                          onChange={(e) => setTemplateName(e.target.value)}
                          placeholder="e.g. Weekend Banquet Crew"
                          className="w-full min-h-[44px] px-3 py-2 border border-light-outline dark:border-dark-outline bg-light-background dark:bg-dark-background rounded-xl text-xs focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-primary dark:focus-visible:ring-dark-primary"
                        />
                      </div>

                      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                        <label className="inline-flex items-center gap-2 min-h-[44px] cursor-pointer">
                          <input type="checkbox" checked={instantBook} onChange={(e) => setInstantBook(e.target.checked)} className="w-4 h-4 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-primary dark:focus-visible:ring-dark-primary rounded" />
                          Instant Book
                        </label>
                        <label className="inline-flex items-center gap-2 min-h-[44px] cursor-pointer">
                          <input type="checkbox" checked={isSurge} onChange={(e) => setIsSurge(e.target.checked)} className="w-4 h-4 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-primary dark:focus-visible:ring-dark-primary rounded" />
                          Weekend Surge
                        </label>
                      </div>

                      <button
                        type="submit"
                        disabled={!bizVerified || !venueId}
                        className="w-full min-h-[44px] rounded-full bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary font-semibold text-sm disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-primary"
                      >
                        Review &amp; Confirm Shift
                      </button>
                    </form>
                  ) : (
                    <div className="space-y-3 text-xs">
                      <div className="p-4 rounded-xl bg-light-background dark:bg-dark-surface-elevated border border-light-outline dark:border-dark-outline space-y-2">
                        <div className="font-bold text-sm">{title}</div>
                        <div>Booking: <strong>{instantBook ? "Instant Book" : "Employer selects applicants"}</strong></div>
                        <div>
                          Venue:{' '}
                          <strong>{business?.venues?.find((v: any) => v.id === venueId)?.name || 'Selected Venue'}</strong>
                        </div>
                        <div>
                          Schedule:{' '}
                          <strong>
                            {shiftDate} · {startTime}–{endTime} ({timezone})
                            {schedulePreview?.overnight ? ' · Ends next day' : ''}
                          </strong>
                        </div>
                        <div>
                          Capacity &amp; Pay:{' '}
                          <strong>
                            {headcount} staff · ₹{payRate}/{payType === 'FIXED' ? 'shift' : 'hr'}
                          </strong>
                        </div>
                      </div>
                      <div className="flex gap-2">
                        <button
                          type="button"
                          disabled={isSubmitting}
                          onClick={handleCreateShift}
                          className="flex-1 min-h-[44px] rounded-full bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary font-semibold text-sm disabled:opacity-60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-primary"
                        >
                          {isSubmitting ? 'Publishing…' : 'Confirm & Publish Shift'}
                        </button>
                        <button
                          type="button"
                          disabled={isSubmitting}
                          onClick={() => setReviewStep(false)}
                          className="min-h-[44px] px-4 rounded-full border border-light-outline dark:border-dark-outline font-semibold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-primary"
                        >
                          Edit
                        </button>
                      </div>
                    </div>
                  )}
                </section>

                {/* Posted Shifts List */}
                <div className="rounded-2xl bg-light-surface dark:bg-dark-surface border border-light-outline dark:border-dark-outline p-4 space-y-2.5">
                  <h3 className="font-semibold text-xs uppercase tracking-wider text-light-on-surface-variant dark:text-dark-on-surface-variant">
                    Posted Shifts ({filteredShifts.length})
                  </h3>
                  {shiftsLoading && shifts.length === 0 ? (
                    <ShiftCardSkeleton count={2} />
                  ) : filteredShifts.length === 0 ? (
                    searchQuery ? (
                      <EmptyStatePanel
                        kind="no-results"
                        title={`No shifts match "${searchQuery}"`}
                        description="Try another title or venue name, or clear your search filter."
                        actionLabel="Clear Search"
                        onAction={() => setSearchQuery('')}
                      />
                    ) : (
                      <EmptyStatePanel
                        kind="first-use"
                        title="No shifts posted yet"
                        description="Complete your GST verification and use the Post a Shift form above to publish your first shift."
                      />
                    )
                  ) : (
                    filteredShifts.map((s) => {
                      const statusLabel =
                        s.status === 'OPEN'
                          ? 'Published'
                          : s.status === 'MODERATION_PENDING' && s.moderationStatus === 'UNAVAILABLE_RETRY'
                            ? 'Moderation Check Delayed'
                            : s.status === 'MODERATION_PENDING'
                              ? 'Under Review'
                              : s.status;
                      return (
                        <div
                          key={s.id}
                          onClick={() => setSelectedShiftId(s.id)}
                          role="button"
                          tabIndex={0}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter' || e.key === ' ') setSelectedShiftId(s.id);
                          }}
                          className={`p-3.5 rounded-xl border cursor-pointer transition space-y-1.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-primary dark:focus-visible:ring-dark-primary ${
                            activeShift?.id === s.id
                              ? 'border-light-primary dark:border-dark-primary bg-light-surface-elevated dark:bg-dark-surface-elevated'
                              : 'border-light-outline dark:border-dark-outline hover:bg-light-background dark:hover:bg-dark-surface-elevated'
                          }`}
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-semibold text-xs truncate">{s.title}</span>
                            <span className="text-[11px] px-2 py-0.5 rounded-full bg-light-background dark:bg-dark-background border border-light-outline dark:border-dark-outline font-medium shrink-0">
                              {statusLabel}
                            </span>
                          </div>
                          <div className="text-[11px] font-medium text-light-on-surface-variant dark:text-dark-on-surface-variant flex flex-wrap justify-between gap-2 tabular-nums">
                            <span>
                              {s.filledHeadcount}/{s.requiredHeadcount} filled ·{' '}
                              <strong className="font-bold text-light-on-surface dark:text-dark-on-surface">
                                ₹{s.payRate}/{s.payType === 'FIXED' ? 'shift' : 'hr'}
                              </strong>
                            </span>
                            <div className="flex items-center gap-2">
                              {s.moderationStatus === 'UNAVAILABLE_RETRY' && (
                                <button
                                  type="button"
                                  disabled={isSubmitting}
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    handleRetryModeration(s.id);
                                  }}
                                  className="min-h-[44px] px-3 rounded-full bg-light-surface dark:bg-dark-surface text-light-primary dark:text-dark-primary border border-light-outline dark:border-dark-outline font-semibold hover:underline inline-flex items-center gap-1 disabled:opacity-60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-primary dark:focus-visible:ring-dark-primary"
                                >
                                  <RefreshCw className="w-3 h-3" aria-hidden="true" /> Retry Screening
                                </button>
                              )}
                              <button
                                type="button"
                                disabled={isSubmitting}
                                onClick={(e) => {
                                  e.stopPropagation();
                                  handleClone(s.id);
                                }}
                                className="min-h-[44px] px-3 rounded-full bg-light-surface dark:bg-dark-surface text-light-primary dark:text-dark-primary border border-light-outline dark:border-dark-outline font-semibold hover:underline inline-flex items-center gap-1 disabled:opacity-60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-primary dark:focus-visible:ring-dark-primary"
                              >
                                <Copy className="w-3 h-3" aria-hidden="true" /> Clone
                              </button>
                            </div>
                          </div>
                          {s.status === 'BLOCKED' && s.moderationReason && (
                            <p role="alert" className="text-[11px] font-medium text-error dark:text-error-dark">
                              Blocked: {s.moderationReason}
                            </p>
                          )}
                        </div>
                      );
                    })
                  )}
                </div>
              </div>

              {/* Right 7 cols: Active Shift Roster, Capacity, Kiosk & Settlement */}
              <div className="lg:col-span-7 min-w-0 space-y-5">
                {activeShift && (
                  <div className="rounded-2xl bg-light-surface dark:bg-dark-surface border border-light-outline dark:border-dark-outline p-5 sm:p-6 space-y-5">
                    <div className="flex flex-wrap items-start justify-between gap-4 border-b border-light-outline dark:border-dark-outline pb-4">
                      <div className="space-y-1">
                        <h2 className="text-lg font-bold">{activeShift.title}</h2>
                        <p className="text-xs text-light-on-surface-variant dark:text-dark-on-surface-variant">
                          {activeShift.venue?.name} ·{' '}
                          {
                            formatShiftTimeRange(
                              activeShift.startAt,
                              activeShift.endAt,
                              activeShift.timezone || 'Asia/Kolkata',
                            ).dateLabel
                          }{' '}
                          ·{' '}
                          {
                            formatShiftTimeRange(
                              activeShift.startAt,
                              activeShift.endAt,
                              activeShift.timezone || 'Asia/Kolkata',
                            ).timeLabel
                          }
                        </p>
                        {/* Live Capacity Bar */}
                        <div className="flex items-center gap-2 pt-1 text-xs tabular-nums">
                          <div
                            role="progressbar"
                            aria-valuenow={activeShift.filledHeadcount || 0}
                            aria-valuemin={0}
                            aria-valuemax={Math.max(1, activeShift.requiredHeadcount || 1)}
                            aria-label="Shift capacity filled"
                            className="w-32 h-2 rounded-full bg-light-surface-elevated dark:bg-dark-surface-elevated overflow-hidden"
                          >
                            <div
                              className="h-full bg-light-primary dark:bg-dark-primary"
                              style={{
                                width: `${Math.min(
                                  100,
                                  Math.round(
                                    ((activeShift.filledHeadcount || 0) / Math.max(1, activeShift.requiredHeadcount || 1)) * 100,
                                  ),
                                )}%`,
                              }}
                            />
                          </div>
                          <span className="font-semibold">
                            {activeShift.filledHeadcount}/{activeShift.requiredHeadcount} filled
                          </span>
                        </div>
                        {activeShift.status === 'BLOCKED' && activeShift.moderationReason && (
                          <p role="alert" className="text-xs font-medium text-error dark:text-error-dark pt-1">
                            Blocked: {activeShift.moderationReason}
                          </p>
                        )}
                      </div>

                      <div className="flex flex-wrap gap-2">
                        <button
                          type="button"
                          onClick={() => handleFetchToken(activeShift.id)}
                          className="min-h-[44px] px-3.5 rounded-full bg-light-surface-elevated dark:bg-dark-surface-elevated border border-light-outline dark:border-dark-outline text-xs font-semibold inline-flex items-center gap-1.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-primary"
                        >
                          <QrCode className="w-3.5 h-3.5 text-light-primary dark:text-dark-primary" aria-hidden="true" />
                          On-Site Kiosk
                        </button>
                        <button
                          type="button"
                          disabled={isSubmitting}
                          onClick={() => handleRequestBackup(activeShift.id)}
                          className="min-h-[44px] px-3.5 rounded-full bg-light-warning-container dark:bg-dark-warning-container text-light-on-warning-container dark:text-dark-on-warning-container text-xs font-semibold inline-flex items-center gap-1.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-primary"
                        >
                          <AlertTriangle className="w-3.5 h-3.5" aria-hidden="true" /> Request Backup
                        </button>
                        <button
                          type="button"
                          disabled={isSubmitting}
                          onClick={(e) => {
                            lastTriggerRef.current = e.currentTarget;
                            handleOpenCheckout(activeShift.id);
                          }}
                          className="min-h-[44px] px-4 rounded-full bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary text-xs font-semibold inline-flex items-center gap-1.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-primary"
                        >
                          <CreditCard className="w-3.5 h-3.5" aria-hidden="true" /> Pay via Razorpay
                        </button>
                        {demoMode && (
                          <button
                            type="button"
                            disabled={isSubmitting}
                            onClick={(e) => {
                              lastTriggerRef.current = e.currentTarget;
                              handleSettle(activeShift.id);
                            }}
                            className="min-h-[44px] px-3.5 rounded-full border border-light-outline dark:border-dark-outline text-xs font-semibold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-primary"
                          >
                            Sandbox Settle
                          </button>
                        )}
                        {activeShift.payments?.[0] && (
                          <button
                            type="button"
                            onClick={() => handlePrintInvoice(activeShift.payments[0].id)}
                            className="min-h-[44px] px-3.5 rounded-full border border-light-outline dark:border-dark-outline text-xs font-semibold inline-flex items-center gap-1.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-primary"
                          >
                            <FileText className="w-3.5 h-3.5" aria-hidden="true" /> GST Invoice
                          </button>
                        )}
                      </div>
                    </div>

                    {activeShift.moderationStatus === 'UNAVAILABLE_RETRY' && (
                      <div className="p-3.5 rounded-xl bg-light-warning-container dark:bg-dark-warning-container text-light-on-warning-container dark:text-dark-on-warning-container text-xs flex flex-wrap items-center justify-between gap-2">
                        <span>
                          <strong>Moderation Check Delayed:</strong> Automated screening was unavailable. Retry screening or wait for Ops review.
                        </span>
                        <button
                          type="button"
                          disabled={isSubmitting}
                          onClick={() => handleRetryModeration(activeShift.id)}
                          className="min-h-[44px] px-4 rounded-full bg-light-surface dark:bg-dark-surface text-light-on-surface dark:text-dark-on-surface font-semibold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-primary"
                        >
                          Retry Screening
                        </button>
                      </div>
                    )}

                    {/* Payment & Route Transfer Reconciliation Panel (PS-03) */}
                    {(activeShift.payments?.length > 0 || activeTransfers.length > 0) && (() => {
                      const latestPay = activeShift.payments?.[0];
                      const payLabel =
                        latestPay?.status === 'PENDING'
                          ? 'Payment Pending'
                          : latestPay?.status === 'FAILED'
                            ? 'Payment Failed — Retry Checkout'
                            : latestPay?.status === 'SETTLED'
                              ? 'Funds Captured'
                              : latestPay?.status;
                      return (
                        <div className="p-4 rounded-xl bg-light-background dark:bg-dark-surface-elevated border border-light-outline dark:border-dark-outline space-y-2.5 text-xs">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <span className="font-bold">Settlement &amp; Split Transfer Status</span>
                            {latestPay && (
                              <div className="flex flex-wrap items-center gap-2">
                                <span className="font-mono text-[11px]">
                                  <strong>{payLabel}</strong>
                                  {latestPay.failureReason ? ` (${latestPay.failureReason})` : ''}
                                </span>
                                {latestPay.status === 'FAILED' && (
                                  <button
                                    type="button"
                                    disabled={isSubmitting}
                                    onClick={(e) => {
                                      lastTriggerRef.current = e.currentTarget;
                                      handleOpenCheckout(activeShift.id);
                                    }}
                                    className="min-h-[44px] px-3.5 rounded-full bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary text-xs font-semibold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-primary"
                                  >
                                    Retry Checkout
                                  </button>
                                )}
                              </div>
                            )}
                          </div>
                          {activeTransfers.map((trf: any) => {
                            const badge = formatTransferBadge(trf);
                            return (
                              <div
                                key={trf.id}
                                className="p-2.5 rounded-lg bg-light-surface dark:bg-dark-surface border border-light-outline dark:border-dark-outline flex flex-wrap items-center justify-between gap-2"
                              >
                                <div>
                                  <div className="font-semibold">
                                    {trf.worker?.fullName || trf.upiVpa || 'Worker'} · ₹{trf.amountInr}
                                  </div>
                                  <div className="font-mono text-[11px]">{badge.label}</div>
                                  {badge.tone === 'error' && (
                                    <div className="text-[11px] text-error dark:text-error-dark">{badge.detail}</div>
                                  )}
                                </div>
                                {trf.status === 'FAILED' && (
                                  <button
                                    type="button"
                                    disabled={isSubmitting}
                                    onClick={() => handleRetryTransfer(trf.id)}
                                    className="min-h-[44px] px-3.5 rounded-full bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary text-xs font-semibold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-primary"
                                  >
                                    Retry Transfer
                                  </button>
                                )}
                              </div>
                            );
                          })}
                        </div>
                      );
                    })()}

                    {/* On-Site Kiosk */}
                    {tokenInfo && tokenInfo.shiftId === activeShift.id && (
                      <div className="p-4 rounded-xl bg-light-background dark:bg-dark-surface-elevated border border-light-outline dark:border-dark-outline flex flex-wrap items-center justify-between gap-6">
                        <div className="space-y-1">
                          <div className="text-xs font-semibold text-light-primary dark:text-dark-primary flex items-center gap-1.5 tabular-nums">
                            <Clock className="w-3.5 h-3.5" aria-hidden="true" />
                            On-Site Kiosk · Rotates in {kioskSecondsLeft}s
                          </div>
                          <div className="text-3xl font-mono font-bold tracking-widest tabular-nums">
                            {tokenInfo.otp}
                          </div>
                          <div className="text-xs text-light-on-surface-variant dark:text-dark-on-surface-variant">
                            {tokenInfo.geofenceRadiusM}m GPS geofence enforced
                          </div>
                        </div>
                        <div className="bg-white p-2 rounded-lg border border-light-outline">
                          <QRCodeSVG value={tokenInfo.qrPayload} size={104} />
                        </div>
                      </div>
                    )}

                    {/* Applicant Queue */}
                    <div>
                      <h3 className="font-semibold text-xs uppercase tracking-wider text-light-on-surface-variant dark:text-dark-on-surface-variant mb-3 flex items-center gap-1.5">
                        <Users className="w-4 h-4 text-light-primary dark:text-dark-primary" aria-hidden="true" />
                        Applicant Queue &amp; Live Roster ({activeShift.applications?.length || 0})
                      </h3>
                      <div className="space-y-2.5">
                        {activeShift.applications?.map((app: any) => {
                          const canDecide = ['APPLIED', 'SHORTLISTED', 'STANDBY'].includes(app.status);
                          const canRelease = app.status === 'CONFIRMED' || app.status === 'EN_ROUTE';

                          return (
                            <div
                              key={app.id}
                              className="p-3.5 rounded-xl border border-light-outline dark:border-dark-outline flex flex-wrap items-center justify-between gap-3"
                            >
                              <div>
                                <div className="font-semibold text-sm flex flex-wrap items-center gap-2">
                                  <span>{app.worker?.fullName}</span>
                                  {app.worker?.verifiedBadge && (
                                    <span className="text-[11px] px-2 py-0.5 rounded-full bg-light-primary-container dark:bg-dark-primary-container text-light-on-primary-container dark:text-dark-on-primary-container">
                                      Verified
                                    </span>
                                  )}
                                  <span className="text-[11px] font-mono text-light-primary dark:text-dark-primary tabular-nums">
                                    {app.matchScore}% match
                                  </span>
                                </div>
                                <div className="text-xs text-light-on-surface-variant dark:text-dark-on-surface-variant mt-0.5 tabular-nums">
                                  Reliability {app.worker?.reliabilityScore} · {app.worker?.completedShifts} shifts · ★{' '}
                                  {app.worker?.avgRating} · <strong>{app.status}</strong>
                                </div>
                              </div>

                              <div className="flex flex-wrap items-center gap-1.5">
                                {canDecide && (
                                  <>
                                    {app.status !== 'SHORTLISTED' && (
                                      <button
                                        type="button"
                                        disabled={isSubmitting}
                                        aria-label={`Shortlist ${app.worker?.fullName || 'applicant'}`}
                                        onClick={() => handleDecision(activeShift.id, app.id, 'SHORTLISTED')}
                                        className="min-h-[44px] px-3 rounded-full border border-light-outline dark:border-dark-outline text-xs font-semibold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-primary"
                                      >
                                        Shortlist
                                      </button>
                                    )}
                                    <button
                                      type="button"
                                      disabled={isSubmitting}
                                      aria-label={`Accept ${app.worker?.fullName || 'applicant'}`}
                                      onClick={() => handleDecision(activeShift.id, app.id, 'CONFIRMED')}
                                      className="min-h-[44px] px-3.5 rounded-full bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary text-xs font-semibold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-primary"
                                    >
                                      Accept
                                    </button>
                                    {app.status !== 'STANDBY' && (
                                      <button
                                        type="button"
                                        disabled={isSubmitting}
                                        aria-label={`Move ${app.worker?.fullName || 'applicant'} to Standby`}
                                        onClick={() => handleDecision(activeShift.id, app.id, 'STANDBY')}
                                        className="min-h-[44px] px-3.5 rounded-full bg-light-warning-container dark:bg-dark-warning-container text-light-on-warning-container dark:text-dark-on-warning-container text-xs font-semibold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-primary"
                                      >
                                        Standby
                                      </button>
                                    )}
                                    <button
                                      type="button"
                                      disabled={isSubmitting}
                                      aria-label={`Reject ${app.worker?.fullName || 'applicant'}`}
                                      onClick={() => handleDecision(activeShift.id, app.id, 'REJECTED')}
                                      className="min-h-[44px] px-3.5 rounded-full border border-light-outline dark:border-dark-outline text-xs font-medium focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-primary"
                                    >
                                      Reject
                                    </button>
                                  </>
                                )}

                                {canRelease && (
                                  <button
                                    type="button"
                                    disabled={isSubmitting}
                                    aria-label={`Release slot for ${app.worker?.fullName || 'applicant'}`}
                                    onClick={() => handleDecision(activeShift.id, app.id, 'STANDBY', app.worker?.fullName || 'this worker')}
                                    className="min-h-[44px] px-3.5 rounded-full bg-light-warning-container dark:bg-dark-warning-container text-light-on-warning-container dark:text-dark-on-warning-container text-xs font-semibold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-primary"
                                  >
                                    Release Slot
                                  </button>
                                )}

                                {app.status === 'CHECKED_OUT' && (
                                  <div className="flex flex-wrap items-center gap-1.5">
                                    <label htmlFor={`ot-min-${app.id}`} className="sr-only">
                                      Overtime minutes
                                    </label>
                                    <input
                                      id={`ot-min-${app.id}`}
                                      type="number"
                                      min={0}
                                      placeholder="OT min"
                                      value={overtimeMap[app.id]?.minutes || ''}
                                      onChange={(e) =>
                                        setOvertimeMap({
                                          ...overtimeMap,
                                          [app.id]: { minutes: e.target.value, reason: overtimeMap[app.id]?.reason || '' },
                                        })
                                      }
                                      className="w-20 min-h-[44px] px-2.5 py-1 border border-light-outline dark:border-dark-outline bg-light-background dark:bg-dark-background rounded-lg text-xs font-mono focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-primary"
                                    />
                                    <label htmlFor={`ot-reason-${app.id}`} className="sr-only">
                                      Overtime reason
                                    </label>
                                    <input
                                      id={`ot-reason-${app.id}`}
                                      placeholder="OT reason"
                                      value={overtimeMap[app.id]?.reason || ''}
                                      onChange={(e) =>
                                        setOvertimeMap({
                                          ...overtimeMap,
                                          [app.id]: { minutes: overtimeMap[app.id]?.minutes || '0', reason: e.target.value },
                                        })
                                      }
                                      className="w-28 min-h-[44px] px-2.5 py-1 border border-light-outline dark:border-dark-outline bg-light-background dark:bg-dark-background rounded-lg text-xs focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-primary"
                                    />
                                    <button
                                      type="button"
                                      disabled={isSubmitting}
                                      onClick={() => handleApproveHours(app)}
                                      className="min-h-[44px] px-3.5 rounded-full bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary text-xs font-semibold inline-flex items-center gap-1 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-primary"
                                    >
                                      <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" /> Approve
                                    </button>
                                  </div>
                                )}

                                {app.status === 'SETTLED' && (
                                  <button
                                    type="button"
                                    onClick={(e) => {
                                      lastTriggerRef.current = e.currentTarget;
                                      setRatingApp(app);
                                    }}
                                    className="min-h-[44px] px-3.5 rounded-full border border-light-outline dark:border-dark-outline text-xs font-semibold inline-flex items-center gap-1 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-primary"
                                  >
                                    <Star className="w-3.5 h-3.5 text-warning" aria-hidden="true" /> Rate Worker
                                  </button>
                                )}
                              </div>
                            </div>
                          );
                        })}
                        {(!activeShift.applications || activeShift.applications.length === 0) && (
                          <div className="text-xs text-light-on-surface-variant dark:text-dark-on-surface-variant py-6 text-center border border-dashed border-light-outline dark:border-dark-outline rounded-xl">
                            Waiting for verified workers nearby to apply.
                          </div>
                        )}
                      </div>
                    </div>
                  </div>
                )}
              </div>
            </div>
          )}

          {tab === 'venues' && (
            <div className="space-y-6">
              <div className="grid md:grid-cols-2 gap-6">
                <form
                  onSubmit={handleCreateVenue}
                  className="rounded-2xl bg-light-surface dark:bg-dark-surface border border-light-outline dark:border-dark-outline p-6 space-y-4"
                >
                  <h2 className="font-bold text-base flex items-center gap-2">
                    <MapPin className="w-5 h-5 text-light-primary dark:text-dark-primary" aria-hidden="true" />
                    Add Branch / Venue Geofence
                  </h2>

                  <div>
                    <label htmlFor="venue-name" className="block text-xs font-medium mb-1">
                      Venue Name
                    </label>
                    <input
                      id="venue-name"
                      placeholder="e.g. Koramangala Banquet Hall"
                      value={vName}
                      onChange={(e) => setVName(e.target.value)}
                      className="w-full min-h-[44px] px-3 py-2 border border-light-outline dark:border-dark-outline bg-light-background dark:bg-dark-background rounded-xl text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-primary dark:focus-visible:ring-dark-primary"
                      required
                    />
                  </div>

                  <div>
                    <label htmlFor="venue-city" className="block text-xs font-medium mb-1">
                      City
                    </label>
                    <select
                      id="venue-city"
                      value={vCityId}
                      onChange={(e) => setVCityId(e.target.value)}
                      className="w-full min-h-[44px] px-3 py-2 border border-light-outline dark:border-dark-outline bg-light-background dark:bg-dark-background rounded-xl text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-primary dark:focus-visible:ring-dark-primary"
                    >
                      {catalog.cities.map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.name}, {c.state}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label htmlFor="venue-search" className="block text-xs font-medium mb-1">
                      Search Address or Landmark
                    </label>
                    <div className="flex gap-2">
                      <input
                        id="venue-search"
                        role="combobox"
                        aria-expanded={geocodeResults.length > 0}
                        aria-controls="venue-geocode-listbox"
                        aria-autocomplete="list"
                        value={vSearchQ}
                        onChange={(e) => setVSearchQ(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === 'Escape') setGeocodeResults([]);
                        }}
                        placeholder="Search street, area, or landmark…"
                        className="flex-1 min-h-[44px] px-3 py-2 border border-light-outline dark:border-dark-outline bg-light-background dark:bg-dark-background rounded-xl text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-primary"
                      />
                      <button
                        type="button"
                        disabled={searchingGeo}
                        onClick={handleAddressSearch}
                        className="min-h-[44px] px-4 rounded-xl border border-light-outline dark:border-dark-outline text-xs font-semibold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-primary"
                      >
                        {searchingGeo ? 'Searching…' : 'Find Pin'}
                      </button>
                    </div>
                    <button
                      type="button"
                      onClick={handleUseCurrentGpsForVenue}
                      className="mt-2 min-h-[44px] px-2 text-xs font-semibold text-light-primary dark:text-dark-primary inline-flex items-center gap-1 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-primary rounded"
                    >
                      <Navigation className="w-3.5 h-3.5" aria-hidden="true" /> Use Current GPS Location
                    </button>
                  </div>

                  {geocodeResults.length > 0 && (
                    <div
                      id="venue-geocode-listbox"
                      role="listbox"
                      aria-label="Matching address pins"
                      className="space-y-1.5 max-h-48 overflow-y-auto border border-light-outline dark:border-dark-outline rounded-xl p-2"
                    >
                      {geocodeResults.map((r, i) => (
                        <button
                          key={i}
                          type="button"
                          role="option"
                          aria-selected={false}
                          onClick={() => {
                            setVAddr(r.displayName || r.address || vSearchQ);
                            setVLat(Number(r.lat));
                            setVLng(Number(r.lng));
                            if (r.cityId) setVCityId(r.cityId);
                            setGeocodeResults([]);
                          }}
                          className="w-full min-h-[44px] text-left p-2 rounded-lg hover:bg-light-surface-elevated dark:hover:bg-dark-surface-elevated text-xs focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-primary"
                        >
                          <div className="font-semibold">{r.label || r.displayName || r.address}</div>
                          <div className="text-[11px] text-light-on-surface-variant dark:text-dark-on-surface-variant">
                            {r.displayName || r.address}
                          </div>
                        </button>
                      ))}
                    </div>
                  )}

                  <div>
                    <label htmlFor="venue-addr" className="block text-xs font-medium mb-1">
                      Full Street Address
                    </label>
                    <input
                      id="venue-addr"
                      placeholder="Resolved street address"
                      value={vAddr}
                      onChange={(e) => setVAddr(e.target.value)}
                      className="w-full min-h-[44px] px-3 py-2 border border-light-outline dark:border-dark-outline bg-light-background dark:bg-dark-background rounded-xl text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-primary dark:focus-visible:ring-dark-primary"
                      required
                    />
                  </div>

                  {/* Confirmed Pin Summary */}
                  <div className="p-3.5 rounded-xl bg-light-background dark:bg-dark-surface-elevated border border-light-outline dark:border-dark-outline text-xs space-y-1.5">
                    <div className="flex items-center justify-between">
                      <span className="font-semibold">
                        {vLat !== null && vLng !== null ? 'Confirmed Venue Pin' : 'No Pin Selected Yet'}
                      </span>
                      <button
                        type="button"
                        onClick={() => setShowAdvancedCoords((s) => !s)}
                        className="min-h-[44px] px-2 text-[11px] underline text-light-primary dark:text-dark-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-primary rounded"
                      >
                        {showAdvancedCoords ? 'Hide Manual Coordinates' : 'Manual Override'}
                      </button>
                    </div>
                    {vLat !== null && vLng !== null && (
                      <div className="font-mono text-[11px] text-light-primary dark:text-dark-primary tabular-nums">
                        Pin locked at ({vLat}, {vLng}) · {vRadius}m geofence
                      </div>
                    )}
                    {showAdvancedCoords && (
                      <div className="grid grid-cols-3 gap-2 pt-2">
                        <div>
                          <label htmlFor="v-lat" className="block text-[11px] mb-1">Lat</label>
                          <input
                            id="v-lat"
                            type="number"
                            step="any"
                            value={vLat ?? ''}
                            onChange={(e) => setVLat(e.target.value ? Number(e.target.value) : null)}
                            className="w-full px-2 py-1.5 border border-light-outline dark:border-dark-outline rounded-lg font-mono text-xs focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-primary dark:focus-visible:ring-dark-primary"
                          />
                        </div>
                        <div>
                          <label htmlFor="v-lng" className="block text-[11px] mb-1">Lng</label>
                          <input
                            id="v-lng"
                            type="number"
                            step="any"
                            value={vLng ?? ''}
                            onChange={(e) => setVLng(e.target.value ? Number(e.target.value) : null)}
                            className="w-full px-2 py-1.5 border border-light-outline dark:border-dark-outline rounded-lg font-mono text-xs focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-primary dark:focus-visible:ring-dark-primary"
                          />
                        </div>
                        <div>
                          <label htmlFor="v-rad" className="block text-[11px] mb-1">Radius (m)</label>
                          <input
                            id="v-rad"
                            type="number"
                            value={vRadius}
                            onChange={(e) => setVRadius(e.target.value)}
                            className="w-full px-2 py-1.5 border border-light-outline dark:border-dark-outline rounded-lg font-mono text-xs focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-primary dark:focus-visible:ring-dark-primary"
                          />
                        </div>
                      </div>
                    )}
                  </div>

                  <button
                    type="submit"
                    disabled={isSubmitting}
                    className="min-h-[44px] px-5 rounded-full bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary text-sm font-semibold disabled:opacity-60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-primary"
                  >
                    {isSubmitting ? 'Saving…' : 'Save Venue'}
                  </button>
                </form>

                <div className="space-y-6">
                  <form
                    onSubmit={handleSubmitGstKyc}
                    className="rounded-2xl bg-light-surface dark:bg-dark-surface border border-light-outline dark:border-dark-outline p-6 space-y-3"
                  >
                    <div className="flex items-center justify-between">
                      <h2 className="font-bold text-base">GSTIN &amp; Business Verification</h2>
                      <span className="text-xs font-semibold px-2.5 py-0.5 rounded-full bg-light-surface-elevated dark:bg-dark-surface-elevated">
                        {bizKycStatus}
                      </span>
                    </div>
                    {bizKycStatus === 'REJECTED' && (
                      <div role="alert" className="p-3 rounded-xl bg-light-error-container dark:bg-dark-error-container text-light-on-error-container dark:text-dark-on-error-container text-xs">
                        Rejected: {bizReviewerNote || 'Please re-check GSTIN and re-upload certificate.'}
                      </div>
                    )}
                    <div>
                      <label htmlFor="biz-gstin" className="block text-xs font-medium mb-1">
                        15-Character GSTIN
                      </label>
                      <input
                        id="biz-gstin"
                        value={gstinInput}
                        onChange={(e) => setGstinInput(e.target.value)}
                        placeholder="29ABCDE1234F1Z5"
                        className="w-full min-h-[44px] px-3 py-2 border border-light-outline dark:border-dark-outline bg-light-background dark:bg-dark-background rounded-xl text-sm font-mono uppercase focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-primary dark:focus-visible:ring-dark-primary"
                        required
                      />
                    </div>
                    <label className="min-h-[44px] p-2.5 border border-light-outline dark:border-dark-outline rounded-xl cursor-pointer flex items-center justify-center text-xs font-medium focus-within:ring-2 focus-within:ring-light-primary dark:focus-within:ring-dark-primary">
                      Upload GST Certificate (Optional in Sandbox) {gstCertUrl && '✓'}
                      <input
                        type="file"
                        accept="image/*,application/pdf"
                        className="sr-only"
                        onChange={(e) => handleUploadGstCert(e.target.files?.[0])}
                      />
                    </label>
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <button
                        type="submit"
                        disabled={isSubmitting}
                        className="min-h-[44px] px-5 rounded-full bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary text-xs font-semibold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-primary"
                      >
                        {bizKycStatus === 'REJECTED' ? 'Fix & Resubmit GST Verification' : 'Submit GST for Verification'}
                      </button>
                      <Link
                        href="/support#kyc"
                        className="min-h-[44px] inline-flex items-center px-2 text-xs underline text-light-primary dark:text-dark-primary font-medium focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-primary rounded"
                      >
                        GST Verification Help
                      </Link>
                    </div>
                  </form>

                  <div className="rounded-2xl bg-light-surface dark:bg-dark-surface border border-light-outline dark:border-dark-outline p-6 space-y-3">
                    <h2 className="font-bold text-base flex items-center gap-2">
                      <Building2 className="w-5 h-5 text-light-primary dark:text-dark-primary" aria-hidden="true" />
                      Active Venues ({business?.venues?.length || 0})
                    </h2>
                    {business?.venues?.map((v: any) => (
                      <div
                        key={v.id}
                        className="p-3.5 rounded-xl border border-light-outline dark:border-dark-outline bg-light-background dark:bg-dark-surface-elevated"
                      >
                        <div className="font-semibold text-sm">{v.name}</div>
                        <div className="text-xs text-light-on-surface-variant dark:text-dark-on-surface-variant mt-0.5">
                          {v.address}
                        </div>
                        <div className="text-xs text-light-primary dark:text-dark-primary mt-1 font-mono tabular-nums">
                          ({v.lat}, {v.lng}) · Geofence {v.geofenceRadiusM}m
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              </div>

              <AccountDeletionSection roleLabel="Business" onDeleted={() => router.replace('/?role=BUSINESS')} />
            </div>
          )}

          {tab === 'analytics' && (
            <div className="space-y-4">
              {analyticsErr && (
                <SectionErrorCard
                  title="Analytics unavailable"
                  message={analyticsErr}
                  onRetry={loadAll}
                />
              )}
              {analytics && (
                <section className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                  <article className="rounded-2xl bg-light-surface dark:bg-dark-surface border border-light-outline dark:border-dark-outline p-5 space-y-2">
                    <span className="text-xs font-medium text-light-on-surface-variant dark:text-dark-on-surface-variant">
                      Posted Shifts
                    </span>
                    <p className="text-2xl font-bold tracking-[-0.02em] tabular-nums">{analytics.totalShiftsPosted}</p>
                    <p className="text-xs text-light-on-surface-variant dark:text-dark-on-surface-variant">
                      {analytics.uniqueWorkersHired} unique workers hired
                    </p>
                  </article>
                  <article className="rounded-2xl bg-light-surface dark:bg-dark-surface border border-light-outline dark:border-dark-outline p-5 space-y-2">
                    <span className="text-xs font-medium text-light-on-surface-variant dark:text-dark-on-surface-variant">
                      Shift Fill Rate
                    </span>
                    <p className="text-2xl font-bold tracking-[-0.02em] tabular-nums">{analytics.fillRatePct}%</p>
                    <p className="text-xs font-medium text-light-primary dark:text-dark-primary">
                      {analytics.repeatWorkerRetentionPct}% repeat retention
                    </p>
                  </article>
                  <article className="rounded-2xl bg-light-surface dark:bg-dark-surface border border-light-outline dark:border-dark-outline p-5 space-y-2">
                    <span className="text-xs font-medium text-light-on-surface-variant dark:text-dark-on-surface-variant">
                      Avg Time-to-Hire
                    </span>
                    <p className="text-2xl font-bold tracking-[-0.02em] tabular-nums">{analytics.avgTimeToHireMinutes}m</p>
                  </article>
                  <article className="rounded-2xl bg-light-surface dark:bg-dark-surface border border-light-outline dark:border-dark-outline p-5 space-y-2">
                    <span className="text-xs font-medium text-light-on-surface-variant dark:text-dark-on-surface-variant">
                      Total Staffing Spend
                    </span>
                    <p className="text-2xl font-bold tracking-[-0.02em] tabular-nums">₹{analytics.totalSpendInr}</p>
                  </article>
                </section>
              )}
            </div>
          )}
        </main>
      </div>

      {/* Checkout Modal (PS-03: Live Razorpay JS vs Sandbox Demo Mode) */}
      {checkoutModal && (
        <div
          className="fixed inset-0 bg-black/50 flex items-center justify-center p-4 z-50"
          role="dialog"
          aria-modal="true"
          aria-labelledby="checkout-modal-title"
        >
          <div
            ref={modalPanelRef}
            tabIndex={-1}
            className="rounded-2xl bg-light-surface dark:bg-dark-surface border border-light-outline dark:border-dark-outline max-w-lg w-full max-h-[90vh] overflow-y-auto p-6 space-y-4 focus:outline-none"
          >
            <div>
              <span className="text-[11px] font-medium px-2.5 py-0.5 rounded-full bg-light-primary-container dark:bg-dark-primary-container text-light-on-primary-container dark:text-dark-on-primary-container">
                Razorpay Route · {checkoutModal.order?.mode === 'live' ? (checkoutModal.order?.keyId?.startsWith('rzp_test_') ? 'Razorpay Test Mode' : 'Live Gateway') : 'Local simulation'}
              </span>
              <h2 id="checkout-modal-title" className="text-lg font-bold tracking-[-0.015em] mt-2">
                Confirm Split Settlement Checkout
              </h2>
              {isSubmitting && (
                <div className="mt-3">
                  <StepProgressBar
                    currentStep={1}
                    totalSteps={1}
                    indeterminate
                    label="Processing Payment Confirmation"
                    helperText="Waiting for Razorpay signature verification — do not close this window."
                  />
                </div>
              )}
            </div>

            {checkoutModal.fromMobileHandoff && (
              <div className="p-3 rounded-xl bg-light-primary-container/40 dark:bg-dark-primary-container/30 border border-light-primary/30 text-xs space-y-0.5">
                <div className="font-semibold text-light-on-primary-container dark:text-dark-on-primary-container">
                  Mobile Hosted Checkout Handoff
                </div>
                <div className="font-mono text-[11px]">
                  Order: {checkoutModal.handoffOrderId || checkoutModal.order?.gatewayOrderId}
                </div>
              </div>
            )}

            <div className="text-sm space-y-2.5 border-y border-light-outline dark:border-dark-outline py-3.5 tabular-nums">
              <div className="flex justify-between">
                <span>Gateway Order</span>
                <strong className="font-mono text-xs font-semibold">{checkoutModal.order?.gatewayOrderId}</strong>
              </div>
              <div className="flex justify-between">
                <span>Gross Worker Wages ({checkoutModal.breakdown?.workersCount} workers)</span>
                <span className="font-bold">₹{checkoutModal.breakdown?.grossWageAmount}</span>
              </div>
              <div className="flex justify-between">
                <span>Platform Fee ({checkoutModal.breakdown?.feePercentApplied}%)</span>
                <span className="font-bold">₹{checkoutModal.breakdown?.platformFeeAmount}</span>
              </div>
              <div className="flex justify-between">
                <span>GST (18% on fee)</span>
                <span className="font-bold">₹{checkoutModal.breakdown?.gstOnFeeAmount}</span>
              </div>
              <div className="flex justify-between font-bold text-base pt-2.5 border-t border-light-outline dark:border-dark-outline">
                <span>Total Payable</span>
                <span className="font-bold text-light-primary dark:text-dark-primary">
                  ₹{checkoutModal.breakdown?.totalPaidAmount}
                </span>
              </div>
            </div>

            <div className="flex flex-col sm:flex-row gap-2">
              {checkoutModal.order?.mode === 'live' ? (
                <button
                  type="button"
                  disabled={isSubmitting}
                  onClick={handleLiveRazorpayCheckout}
                  className="flex-1 min-h-[44px] rounded-full bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary font-semibold text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-primary"
                >
                  {isSubmitting
                    ? 'Opening Razorpay…'
                    : `Pay ₹${checkoutModal.breakdown?.totalPaidAmount ?? ''} via Razorpay`}
                </button>
              ) : demoMode ? (
                <button
                  type="button"
                  disabled={isSubmitting}
                  onClick={handleSandboxCheckout}
                  className="flex-1 min-h-[44px] rounded-full bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary font-semibold text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-primary"
                >
                  {isSubmitting ? 'Settling…' : 'Authorize Sandbox Route Checkout'}
                </button>
              ) : (
                <div role="alert" className="flex-1 p-3 rounded-xl bg-light-error-container text-light-on-error-container text-xs">
                  Sandbox checkout is disabled in production builds.
                </div>
              )}
              <button
                type="button"
                onClick={() => {
                  setCheckoutModal(null);
                  setTimeout(() => lastTriggerRef.current?.focus(), 0);
                }}
                className="min-h-[44px] px-4 rounded-full border border-light-outline dark:border-dark-outline text-sm font-medium focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-primary"
              >
                Cancel
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Invoice Modal */}
      {invoiceModal && (
        <div
          className="fixed inset-0 bg-black/50 flex items-center justify-center p-4 z-50"
          role="dialog"
          aria-modal="true"
          aria-labelledby="invoice-modal-title"
        >
          <div
            ref={!checkoutModal ? modalPanelRef : undefined}
            tabIndex={-1}
            className="rounded-2xl bg-light-surface dark:bg-dark-surface border border-light-outline dark:border-dark-outline max-w-lg w-full max-h-[90vh] overflow-y-auto p-6 space-y-4 focus:outline-none"
          >
            <h2 id="invoice-modal-title" className="text-lg font-bold tracking-[-0.015em]">
              Tax Invoice &amp; Settlement Receipt
            </h2>
            {(invoiceModal.verifiedGatewayCreds || invoiceModal.payment?.gatewayPaymentId) && (() => {
              const paymentId =
                invoiceModal.verifiedGatewayCreds?.razorpay_payment_id ||
                invoiceModal.payment?.gatewayPaymentId ||
                '';
              const signature =
                invoiceModal.verifiedGatewayCreds?.razorpay_signature ||
                invoiceModal.payment?.gatewaySignature ||
                '';
              return (
                <div className="p-3.5 rounded-xl bg-light-primary-container/40 dark:bg-dark-primary-container/30 border border-light-primary/30 space-y-2.5 text-xs">
                  <div className="font-bold text-light-on-primary-container dark:text-dark-on-primary-container flex items-center gap-1.5">
                    <CheckCircle2 className="w-4 h-4 text-light-primary dark:text-dark-primary shrink-0" aria-hidden="true" />
                    <span>Return to Mobile App &amp; Refresh Payment Status</span>
                  </div>
                  {paymentId && (
                    <div className="space-y-1">
                      <div className="text-[11px] text-light-on-surface-variant dark:text-dark-on-surface-variant font-medium">
                        razorpay_payment_id
                      </div>
                      <div className="flex items-center justify-between gap-2 p-2 rounded-lg bg-light-surface dark:bg-dark-surface border border-light-outline dark:border-dark-outline">
                        <code className="font-mono text-[11px] break-all">{paymentId}</code>
                        <button
                          type="button"
                          onClick={() => handleCopyText('razorpay_payment_id', paymentId)}
                          aria-label="Copy razorpay_payment_id"
                          className="min-h-[44px] px-3 rounded-full border border-light-outline dark:border-dark-outline text-[11px] font-semibold inline-flex items-center gap-1 shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-primary dark:focus-visible:ring-dark-primary"
                        >
                          <Copy className="w-3 h-3" aria-hidden="true" />
                          {copiedField === 'razorpay_payment_id' ? 'Copied' : 'Copy'}
                        </button>
                      </div>
                    </div>
                  )}
                  {signature && (
                    <div className="space-y-1">
                      <div className="text-[11px] text-light-on-surface-variant dark:text-dark-on-surface-variant font-medium">
                        razorpay_signature
                      </div>
                      <div className="flex items-center justify-between gap-2 p-2 rounded-lg bg-light-surface dark:bg-dark-surface border border-light-outline dark:border-dark-outline">
                        <code className="font-mono text-[11px] break-all">{signature}</code>
                        <button
                          type="button"
                          onClick={() => handleCopyText('razorpay_signature', signature)}
                          aria-label="Copy razorpay_signature"
                          className="min-h-[44px] px-3 rounded-full border border-light-outline dark:border-dark-outline text-[11px] font-semibold inline-flex items-center gap-1 shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-primary dark:focus-visible:ring-dark-primary"
                        >
                          <Copy className="w-3 h-3" aria-hidden="true" />
                          {copiedField === 'razorpay_signature' ? 'Copied' : 'Copy'}
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              );
            })()}
            <div className="text-sm space-y-2.5 border-y border-light-outline dark:border-dark-outline py-3.5 tabular-nums">
              <div className="flex justify-between">
                <span>Invoice #</span>
                <strong className="font-mono font-semibold">{invoiceModal.payment?.invoiceNumber}</strong>
              </div>
              <div className="flex justify-between">
                <span>Gateway Order</span>
                <span className="font-mono text-xs">{invoiceModal.payment?.gatewayOrderId}</span>
              </div>
              <div className="flex justify-between">
                <span>Gross Worker Wages</span>
                <span className="font-bold">₹{invoiceModal.payment?.grossWageAmount}</span>
              </div>
              <div className="flex justify-between">
                <span>Platform Fee ({invoiceModal.feePercentApplied ?? 10}%)</span>
                <span className="font-bold">₹{invoiceModal.payment?.platformFeeAmount}</span>
              </div>
              <div className="flex justify-between">
                <span>GST (18% on fee)</span>
                <span className="font-bold">₹{invoiceModal.payment?.gstOnFeeAmount}</span>
              </div>
              <div className="flex justify-between font-bold text-base pt-2.5 border-t border-light-outline dark:border-dark-outline">
                <span>Total Settled</span>
                <span className="font-bold">₹{invoiceModal.payment?.totalPaidAmount}</span>
              </div>
            </div>
            {invoiceModal.workerPayouts?.length > 0 && (
              <div className="space-y-1.5 text-xs">
                <div className="font-semibold text-light-on-surface-variant dark:text-dark-on-surface-variant">
                  Worker Split Transfers
                </div>
                {invoiceModal.workerPayouts.map((w: any, idx: number) => {
                  const badge = formatTransferBadge({
                    status: w.status || (w.utr ? 'PROCESSED' : 'PENDING'),
                    utr: w.utr,
                    failureReason: w.failureReason,
                  });
                  return (
                    <div
                      key={idx}
                      className="flex justify-between items-center p-2 rounded-lg bg-light-background dark:bg-dark-surface-elevated"
                    >
                      <span>
                        {w.workerName || w.upiVpa || 'Worker'} · <span className="font-mono">{badge.label}</span>
                      </span>
                      <strong className="font-bold tabular-nums">₹{w.netWage}</strong>
                    </div>
                  );
                })}
              </div>
            )}
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => handlePrintInvoice(invoiceModal.payment.id)}
                className="flex-1 min-h-[44px] rounded-full border border-light-primary dark:border-dark-primary text-light-primary dark:text-dark-primary font-semibold text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-primary"
              >
                Print / Save PDF Invoice
              </button>
              <button
                type="button"
                onClick={() => {
                  setInvoiceModal(null);
                  setTimeout(() => lastTriggerRef.current?.focus(), 0);
                }}
                className="flex-1 min-h-[44px] rounded-full bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary font-semibold text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-primary"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Rating Modal */}
      {ratingApp && (
        <div
          className="fixed inset-0 bg-black/50 flex items-center justify-center p-4 z-50"
          role="dialog"
          aria-modal="true"
          aria-labelledby="rating-modal-title"
        >
          <div
            ref={!checkoutModal && !invoiceModal ? modalPanelRef : undefined}
            tabIndex={-1}
            className="max-w-md w-full focus:outline-none"
          >
            <form
              onSubmit={handleSubmitRating}
              className="rounded-2xl bg-light-surface dark:bg-dark-surface border border-light-outline dark:border-dark-outline w-full p-6 space-y-4"
            >
            <h2 id="rating-modal-title" className="text-lg font-bold">
              Rate {ratingApp.worker?.fullName}
            </h2>
            <div>
              <label htmlFor="rate-stars" className="block text-xs font-medium mb-1">
                Rating
              </label>
              <select
                id="rate-stars"
                value={ratingStars}
                onChange={(e) => setRatingStars(Number(e.target.value))}
                className="w-full min-h-[44px] px-3 py-2 border border-light-outline dark:border-dark-outline bg-light-background dark:bg-dark-background rounded-xl text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-primary dark:focus-visible:ring-dark-primary"
              >
                {[5, 4, 3, 2, 1].map((n) => (
                  <option key={n} value={n}>
                    {n} Stars
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label htmlFor="rate-comment" className="block text-xs font-medium mb-1">
                Feedback Comment
              </label>
              <textarea
                id="rate-comment"
                value={ratingComment}
                onChange={(e) => setRatingComment(e.target.value)}
                rows={3}
                className="w-full px-3 py-2 border border-light-outline dark:border-dark-outline bg-light-background dark:bg-dark-background rounded-xl text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-primary dark:focus-visible:ring-dark-primary"
              />
            </div>
            <div className="flex gap-2">
              <button
                type="submit"
                disabled={isSubmitting}
                className="flex-1 min-h-[44px] rounded-full bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary text-sm font-semibold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-primary"
              >
                Submit Review
              </button>
              <button
                type="button"
                onClick={() => {
                  setRatingApp(null);
                  setTimeout(() => lastTriggerRef.current?.focus(), 0);
                }}
                className="min-h-[44px] px-4 rounded-full border border-light-outline dark:border-dark-outline text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-primary"
              >
                Cancel
              </button>
            </div>
          </form>
          </div>
        </div>
      )}
    </div>
  );
}

export default function BusinessDashboard() {
  return (
    <Suspense fallback={<BrandLoadingScreen label="Loading Employer Operations…" />}>
      <BusinessDashboardContent />
    </Suspense>
  );
}
