'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { io } from 'socket.io-client';
import {
  ApiError,
  apiFetch,
  formatShiftTimeRange,
  formatTransferBadge,
  getWsUrl,
  logout,
} from '@/lib/api';
import { ThemeToggle } from '@/components/ThemeToggle';
import { NotificationCenter } from '@/components/NotificationCenter';
import { AccountDeletionSection } from '@/components/AccountDeletionSection';
import { BrandLoadingScreen, BrandLogo } from '@/components/BrandMark';
import {
  FieldFeedback,
  HoldToConfirmButton,
  MilestoneBurst,
  StepProgressBar,
  SwipeActionRow,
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
  BadgeCheck,
  Bookmark,
  Briefcase,
  Calendar,
  Flag,
  HelpCircle,
  LogOut,
  MapPin,
  Navigation,
  QrCode,
  ShieldAlert,
  Star,
  Upload,
  User,
  Wallet,
  X,
} from 'lucide-react';

type TabId = 'feed' | 'schedule' | 'wallet' | 'profile';
type GeoStatus = 'idle' | 'requesting' | 'granted' | 'denied' | 'unavailable';

const DAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
const SLOTS = ['Morning', 'Afternoon', 'Evening', 'Night'];

function getCurrentPositionPromise(): Promise<GeolocationPosition> {
  return new Promise((resolve, reject) => {
    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      reject(new Error('Geolocation is not supported in this browser.'));
      return;
    }
    navigator.geolocation.getCurrentPosition(resolve, reject, {
      enableHighAccuracy: true,
      timeout: 10000,
      maximumAge: 30000,
    });
  });
}

function isAdult18Plus(dobStr: string): boolean {
  const trimmed = (dobStr || '').trim();
  const match = trimmed.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (!match) return false;
  const year = Number(match[1]);
  const month = Number(match[2]) - 1;
  const day = Number(match[3]);
  const dob = new Date(Date.UTC(year, month, day));
  if (Number.isNaN(dob.getTime())) return false;
  const now = new Date();
  const cutoff = new Date(Date.UTC(now.getUTCFullYear() - 18, now.getUTCMonth(), now.getUTCDate()));
  return dob <= cutoff;
}

export default function WorkerWebPortal() {
  const router = useRouter();

  const [authState, setAuthState] = useState<'loading' | 'ok' | 'expired' | 'denied' | 'error'>('loading');
  const [authErrMsg, setAuthErrMsg] = useState('');
  const [retryingAuth, setRetryingAuth] = useState(false);
  const [authUser, setAuthUser] = useState<any>(null);
  const [wsStatus, setWsStatus] = useState<'connected' | 'reconnecting' | 'disconnected'>('disconnected');
  const [wsReconnectTick, setWsReconnectTick] = useState(0);

  const [profile, setProfile] = useState<any>(null);
  const [profileErr, setProfileErr] = useState('');
  const [catalog, setCatalog] = useState<{ cities: any[]; categories: any[] }>({ cities: [], categories: [] });
  const [feed, setFeed] = useState<any[]>([]);
  const [feedLoading, setFeedLoading] = useState(true);
  const [feedErr, setFeedErr] = useState('');
  const [wallet, setWallet] = useState<any>(null);
  const [walletErr, setWalletErr] = useState('');

  const [tab, setTab] = useState<TabId>('feed');
  const [msg, setMsg] = useState('');
  const [errMsg, setErrMsg] = useState('');
  const [milestone, setMilestone] = useState<{ id: string; title: string; detail: string } | null>(null);
  const [savedShiftIds, setSavedShiftIds] = useState<string[]>([]);
  const [savedOnly, setSavedOnly] = useState(false);
  const [undoSavedShift, setUndoSavedShift] = useState<{ id: string; title: string } | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  // Location & Filters (PS-07: no hardcoded Bengaluru coordinates!)
  const [selectedCityId, setSelectedCityId] = useState('');
  const [geoStatus, setGeoStatus] = useState<GeoStatus>('idle');
  const [geoCoords, setGeoCoords] = useState<{ lat: number; lng: number } | null>(null);
  const [radiusKm, setRadiusKm] = useState('30');
  const [minPay, setMinPay] = useState('0');
  const [categorySlug, setCategorySlug] = useState('');
  const [instantOnly, setInstantOnly] = useState(false);

  // Modals & Focus restoration
  const [detailShift, setDetailShift] = useState<any>(null);
  const [reportShift, setReportShift] = useState<any>(null);
  const [reportReason, setReportReason] = useState('MISLEADING_PAY');
  const [reportDetails, setReportDetails] = useState('');
  const [reportSuccess, setReportSuccess] = useState('');
  const [receipt, setReceipt] = useState<any>(null);
  const lastTriggerRef = useRef<HTMLElement | null>(null);

  // Attendance OTP map per shiftId
  const [otpMap, setOtpMap] = useState<Record<string, string>>({});

  useEffect(() => {
    try {
      const raw = localStorage.getItem('ps_saved_shifts');
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) setSavedShiftIds(parsed.filter((x) => typeof x === 'string'));
      }
    } catch {
      // ignore storage failures
    }
  }, []);

  function toggleSavedShift(shiftId: string, shiftTitle: string) {
    setSavedShiftIds((prev) => {
      const exists = prev.includes(shiftId);
      const next = exists ? prev.filter((id) => id !== shiftId) : [...prev, shiftId];
      try {
        localStorage.setItem('ps_saved_shifts', JSON.stringify(next));
      } catch {
        // ignore
      }
      if (exists) {
        setUndoSavedShift({ id: shiftId, title: shiftTitle });
      } else {
        setUndoSavedShift(null);
      }
      return next;
    });
  }

  // Profile & KYC state
  const [workStatus, setWorkStatus] = useState('STUDENT');
  const [collegeName, setCollegeName] = useState('');
  const [preferredArea, setPreferredArea] = useState('');
  const [skillsText, setSkillsText] = useState('');
  const [bio, setBio] = useState('');
  const [availability, setAvailability] = useState<Record<string, string[]>>({});
  const [upiVpa, setUpiVpa] = useState('');
  const [docType, setDocType] = useState<'AADHAAR' | 'PAN'>('AADHAAR');
  const [docNumber, setDocNumber] = useState('');
  const [dob, setDob] = useState('2001-06-15');
  const [frontFileUrl, setFrontFileUrl] = useState('');
  const [selfieFileUrl, setSelfieFileUrl] = useState('');

  const requestBrowserLocation = useCallback(async () => {
    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      setGeoStatus('unavailable');
      return;
    }
    setGeoStatus('requesting');
    try {
      const pos = await getCurrentPositionPromise();
      setGeoCoords({ lat: pos.coords.latitude, lng: pos.coords.longitude });
      setGeoStatus('granted');
    } catch (err: any) {
      if (err?.code === 1) setGeoStatus('denied');
      else setGeoStatus('unavailable');
    }
  }, []);

  const loadFeed = useCallback(
    async (citiesList: any[], cityIdOverride?: string, coordsOverride?: { lat: number; lng: number } | null) => {
      setFeedLoading(true);
      setFeedErr('');
      try {
        const activeCityId = cityIdOverride ?? selectedCityId;
        const activeCity = citiesList.find((c) => c.id === activeCityId) || citiesList[0];
        const coords = coordsOverride !== undefined ? coordsOverride : geoCoords;

        const q = new URLSearchParams({
          radiusKm,
          minPay,
          ...(instantOnly ? { instantBook: 'true' } : {}),
          ...(categorySlug ? { category: categorySlug } : {}),
        });
        if (coords) {
          q.set('lat', String(coords.lat));
          q.set('lng', String(coords.lng));
        } else if (activeCity) {
          q.set('cityId', activeCity.id);
          q.set('lat', String(activeCity.lat));
          q.set('lng', String(activeCity.lng));
        }

        const shifts = await apiFetch<any[]>(`/shifts/feed?${q.toString()}`);
        setFeed(Array.isArray(shifts) ? shifts : []);
      } catch (err: any) {
        if (err instanceof ApiError && err.status === 401) {
          setAuthState('expired');
          return;
        }
        setFeedErr(err.message || 'Unable to load nearby shifts.');
      } finally {
        setFeedLoading(false);
      }
    },
    [selectedCityId, geoCoords, radiusKm, minPay, instantOnly, categorySlug],
  );

  const loadSections = useCallback(async () => {
    setProfileErr('');
    setWalletErr('');
    setFeedErr('');

    const [meRes, catRes, walRes] = await Promise.allSettled([
      apiFetch<any>('/workers/me'),
      apiFetch<{ cities: any[]; categories: any[] }>('/shifts/catalog'),
      apiFetch<any>('/workers/me/wallet'),
    ]);

    if (
      (meRes.status === 'rejected' && meRes.reason instanceof ApiError && meRes.reason.status === 401) ||
      (walRes.status === 'rejected' && walRes.reason instanceof ApiError && walRes.reason.status === 401)
    ) {
      setAuthState('expired');
      return;
    }

    if (meRes.status === 'fulfilled') {
      const me = meRes.value;
      setProfile(me);
      setWorkStatus(me.workStatus || 'STUDENT');
      setCollegeName(me.collegeName || '');
      setPreferredArea(me.preferredArea || '');
      setSkillsText((me.skills || []).join(', '));
      setBio(me.bio || '');
      setAvailability(me.availability && typeof me.availability === 'object' ? me.availability : {});
    } else {
      setProfileErr(meRes.reason?.message || 'Unable to load worker profile.');
    }

    let citiesList: any[] = [];
    if (catRes.status === 'fulfilled') {
      setCatalog(catRes.value);
      citiesList = catRes.value.cities || [];
      if (!selectedCityId && citiesList.length > 0) {
        setSelectedCityId(citiesList[0].id);
      }
    }

    if (walRes.status === 'fulfilled') {
      setWallet(walRes.value);
      setUpiVpa(walRes.value?.upiVpa || '');
    } else {
      setWalletErr(walRes.reason?.message || 'Unable to load wallet & payout transfers.');
    }

    await loadFeed(citiesList);
  }, [loadFeed, selectedCityId]);

  const loadSectionsRef = useRef(loadSections);
  useEffect(() => {
    loadSectionsRef.current = loadSections;
  }, [loadSections]);

  const verifySession = useCallback(async () => {
    setRetryingAuth(true);
    setAuthErrMsg('');
    try {
      const user = await apiFetch<any>('/auth/me');
      if (!user?.role) {
        setAuthState('expired');
        return;
      }
      if (user.role !== 'WORKER') {
        setAuthUser(user);
        setAuthState('denied');
        return;
      }
      setAuthUser(user);
      setAuthState('ok');
      requestBrowserLocation();
      await loadSectionsRef.current();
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
  }, [requestBrowserLocation]);

  useEffect(() => {
    verifySession();
  }, [verifySession]);

  useEffect(() => {
    if (authState !== 'ok' || catalog.cities.length === 0) return;
    loadFeed(catalog.cities);
  }, [radiusKm, minPay, instantOnly, categorySlug, selectedCityId, geoCoords]);

  // Socket.IO realtime status & updates
  useEffect(() => {
    if (authState !== 'ok' || !authUser?.id) return;
    const socket = io(getWsUrl(), { withCredentials: true });
    const refreshFromSocket = () => {
      loadSectionsRef.current();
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
      socket.emit('join_room', { room: `user:${authUser.id}` }, handleJoinAck);
      if (profile?.id) socket.emit('join_room', { room: `worker:${profile.id}` }, handleJoinAck);
    });
    socket.io.on('reconnect_attempt', handleReconnectAttempt);
    socket.io.on('reconnect', handleReconnect);
    socket.on('disconnect', () => setWsStatus('disconnected'));
    socket.on('connect_error', () => setWsStatus('disconnected'));
    socket.on('application_decision', refreshFromSocket);
    socket.on('payout_settled', refreshFromSocket);
    socket.on('payout_transfer_updated', refreshFromSocket);
    socket.on('shift_reminder', refreshFromSocket);
    socket.on('application_updated', refreshFromSocket);
    socket.on('shift_settled', refreshFromSocket);
    socket.on('roster_changed', refreshFromSocket);
    return () => {
      socket.io.off('reconnect_attempt', handleReconnectAttempt);
      socket.io.off('reconnect', handleReconnect);
      socket.disconnect();
    };
  }, [authState, authUser?.id, profile?.id, wsReconnectTick]);

  // Escape key handler for modals with focus restoration
  useEffect(() => {
    const hasModal = Boolean(detailShift || reportShift || receipt);
    if (!hasModal) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setDetailShift(null);
        setReportShift(null);
        setReceipt(null);
        lastTriggerRef.current?.focus();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [detailShift, reportShift, receipt]);

  async function applyToShift(shiftId: string) {
    if (isSubmitting) return;
    setErrMsg('');
    setMsg('');
    setIsSubmitting(true);
    try {
      const res = await apiFetch<any>(`/shifts/${shiftId}/apply`, { method: 'POST' });
      if (res.alreadyApplied) {
        setMsg(`You've already applied to this shift (Status: ${res.status}).`);
      } else if (res.status === 'CONFIRMED') {
        setMsg('Spot confirmed via Instant Book! View your shift in Applications.');
        if (triggerMilestoneOnce('worker_first_apply')) {
          setMilestone({
            id: `apply-${Date.now()}`,
            title: 'First Shift Application Confirmed!',
            detail: 'Your Instant Book spot is locked in. Check Applications for 100m check-in details.',
          });
        }
      } else {
        setMsg(`Application submitted! Status: ${res.status}`);
        if (triggerMilestoneOnce('worker_first_apply')) {
          setMilestone({
            id: `apply-${Date.now()}`,
            title: 'First Shift Application Sent!',
            detail: 'The employer has received your profile. Track shortlist updates in Applications.',
          });
        }
      }
      setDetailShift(null);
      await loadSections();
    } catch (err: any) {
      if (err instanceof ApiError && err.status === 409) {
        setErrMsg(err.message || 'This shift just filled. Try another nearby shift.');
      } else {
        setErrMsg(err.message || 'Unable to apply to shift.');
      }
    } finally {
      setIsSubmitting(false);
    }
  }

  async function withdrawApplication(shiftId: string, currentStatus?: string, skipConfirm = false) {
    if (isSubmitting) return;
    if (
      !skipConfirm &&
      currentStatus === 'CONFIRMED' &&
      typeof window !== 'undefined' &&
      !window.confirm(
        'You are already CONFIRMED for this shift. Withdrawing will release your spot and may affect your reliability score. Continue?',
      )
    ) {
      return;
    }
    setErrMsg('');
    setMsg('');
    setIsSubmitting(true);
    try {
      await apiFetch(`/shifts/${shiftId}/withdraw`, { method: 'POST' });
      setMsg('Application withdrawn and spot released.');
      setDetailShift(null);
      await loadSections();
    } catch (err: any) {
      setErrMsg(err.message || 'Unable to withdraw application.');
    } finally {
      setIsSubmitting(false);
    }
  }

  async function confirmLockIn(shiftId: string, enRoute = false) {
    if (isSubmitting) return;
    setErrMsg('');
    setIsSubmitting(true);
    try {
      await apiFetch(`/shifts/${shiftId}/confirm-lockin`, {
        method: 'POST',
        body: JSON.stringify({ enRoute }),
      });
      setMsg(enRoute ? 'Marked En Route! Manager has been notified.' : 'Attendance Lock-In confirmed!');
      await loadSections();
    } catch (err: any) {
      setErrMsg(err.message || 'Failed to update shift status.');
    } finally {
      setIsSubmitting(false);
    }
  }

  async function handleGeofenceAttendance(shiftId: string, type: 'check-in' | 'check-out') {
    if (isSubmitting) return;
    setErrMsg('');
    setMsg('');
    setIsSubmitting(true);
    try {
      const pos = await getCurrentPositionPromise();
      const otpProof = (otpMap[shiftId] || '').trim();
      if (!otpProof) {
        throw new Error('Enter the 4-digit Manager Kiosk OTP shown on-site.');
      }
      const res = await apiFetch<any>(`/attendance/${type}`, {
        method: 'POST',
        body: JSON.stringify({
          shiftId,
          lat: pos.coords.latitude,
          lng: pos.coords.longitude,
          method: 'OTP',
          proof: otpProof,
        }),
      });
      setMsg(
        type === 'check-in'
          ? `Checked in at ${res.distanceM}m from venue!`
          : `Checked out (${res.workedMin} mins logged)!`,
      );
      await loadSections();
    } catch (err: any) {
      if (err?.code === 1) {
        setErrMsg(
          'Location permission is required for 100m geofence attendance. Enable browser location or check in using the PartShift mobile app.',
        );
      } else {
        setErrMsg(err.message || `Attendance ${type} failed.`);
      }
    } finally {
      setIsSubmitting(false);
    }
  }

  async function handleUploadFile(file: File | undefined, side: 'front' | 'selfie') {
    if (!file || isSubmitting) return;
    setErrMsg('');
    setIsSubmitting(true);
    const reader = new FileReader();
    reader.onload = async () => {
      try {
        const res = await apiFetch<{ fileUrl: string }>('/storage/kyc-upload', {
          method: 'POST',
          body: JSON.stringify({ side, base64Data: reader.result as string, mimeType: file.type }),
        });
        if (side === 'front') setFrontFileUrl(res.fileUrl);
        else setSelfieFileUrl(res.fileUrl);
        setMsg(`Uploaded ${side} document securely to encrypted vault.`);
      } catch (err: any) {
        setErrMsg(err.message || `Failed to upload ${side} image.`);
      } finally {
        setIsSubmitting(false);
      }
    };
    reader.onerror = () => {
      setErrMsg(`Unable to read ${side} file.`);
      setIsSubmitting(false);
    };
    reader.readAsDataURL(file);
  }

  const dobValid = isAdult18Plus(dob);
  const cleanDoc = docNumber.trim().toUpperCase();
  const docValid =
    docType === 'AADHAAR' ? /^\d{12}$/.test(cleanDoc) : /^[A-Z]{5}\d{4}[A-Z]$/.test(cleanDoc);

  async function handleSubmitKyc(e: React.FormEvent) {
    e.preventDefault();
    if (isSubmitting) return;
    setErrMsg('');
    setMsg('');
    if (!isAdult18Plus(dob)) {
      setErrMsg('You must be at least 18 years old to work on PartShift.');
      return;
    }
    if (!docValid) {
      setErrMsg(
        docType === 'AADHAAR'
          ? 'Enter a valid 12-digit numeric Aadhaar number.'
          : 'Enter a valid 10-character PAN (e.g. ABCDE1234F).',
      );
      return;
    }
    setIsSubmitting(true);
    try {
      await apiFetch('/workers/me/kyc', {
        method: 'POST',
        body: JSON.stringify({
          docType,
          docNumber,
          dob,
          ...(frontFileUrl ? { frontImageUrl: frontFileUrl } : {}),
          ...(selfieFileUrl ? { selfieImageUrl: selfieFileUrl } : {}),
        }),
      });
      setMsg('18+ KYC submitted for Operations verification (typically reviewed within 24 hours).');
      await loadSections();
    } catch (err: any) {
      setErrMsg(err.message || 'Unable to submit KYC.');
    } finally {
      setIsSubmitting(false);
    }
  }

  async function handleSaveProfile(e: React.FormEvent) {
    e.preventDefault();
    if (isSubmitting) return;
    setErrMsg('');
    setMsg('');
    setIsSubmitting(true);
    try {
      await apiFetch('/workers/me', {
        method: 'PATCH',
        body: JSON.stringify({
          workStatus,
          collegeName: collegeName.trim(),
          preferredArea: preferredArea.trim(),
          skills: skillsText
            .split(',')
            .map((s) => s.trim())
            .filter(Boolean),
          availability,
          bio,
        }),
      });
      setMsg('Worker profile & availability saved!');
      await loadSections();
    } catch (err: any) {
      setErrMsg(err.message || 'Unable to save profile.');
    } finally {
      setIsSubmitting(false);
    }
  }

  async function handleSaveUpi(e: React.FormEvent) {
    e.preventDefault();
    if (isSubmitting) return;
    setErrMsg('');
    setMsg('');
    setIsSubmitting(true);
    try {
      await apiFetch('/workers/me/payout-method', {
        method: 'POST',
        body: JSON.stringify({ upiVpa }),
      });
      setMsg('UPI payout method verified!');
      await loadSections();
    } catch (err: any) {
      setErrMsg(err.message || 'Unable to verify UPI ID.');
    } finally {
      setIsSubmitting(false);
    }
  }

  async function handleReportSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!reportShift || isSubmitting) return;
    setErrMsg('');
    setIsSubmitting(true);
    try {
      await apiFetch(`/shifts/${reportShift.id}/report`, {
        method: 'POST',
        body: JSON.stringify({
          reasonCategory: reportReason,
          details: reportDetails.trim(),
        }),
      });
      setReportSuccess('Listing reported to Trust & Safety. Thank you for helping keep PartShift safe.');
      setReportDetails('');
    } catch (err: any) {
      setErrMsg(err.message || 'Could not submit listing report.');
    } finally {
      setIsSubmitting(false);
    }
  }

  async function viewReceipt(appId: string) {
    if (isSubmitting) return;
    setErrMsg('');
    setIsSubmitting(true);
    try {
      const res = await apiFetch(`/payments/receipts/${appId}`);
      setReceipt(res);
    } catch (err: any) {
      setErrMsg(err.message || 'Unable to load payout receipt.');
    } finally {
      setIsSubmitting(false);
    }
  }

  async function rateBusiness(appId: string) {
    if (isSubmitting) return;
    setErrMsg('');
    setIsSubmitting(true);
    try {
      await apiFetch(`/payments/applications/${appId}/review`, {
        method: 'POST',
        body: JSON.stringify({ rating: 5, comment: 'Clear shift instructions and smooth payout!' }),
      });
      setMsg('Business rated 5 stars!');
    } catch (err: any) {
      setErrMsg(err.message || 'Could not submit rating.');
    } finally {
      setIsSubmitting(false);
    }
  }

  async function raiseDispute(appId: string) {
    if (isSubmitting) return;
    setErrMsg('');
    setIsSubmitting(true);
    try {
      await apiFetch('/admin/disputes', {
        method: 'POST',
        body: JSON.stringify({
          applicationId: appId,
          category: 'ATTENDANCE_MISMATCH',
          description: 'Requesting Ops review for logged shift hours.',
        }),
      });
      setMsg('Dispute ticket submitted to Admin Ops!');
    } catch (err: any) {
      setErrMsg(err.message || 'Could not submit dispute.');
    } finally {
      setIsSubmitting(false);
    }
  }

  function toggleAvailabilitySlot(day: string, slot: string) {
    setAvailability((prev) => {
      const existing = prev[day] || [];
      const nextDay = existing.includes(slot) ? existing.filter((s) => s !== slot) : [...existing, slot];
      return { ...prev, [day]: nextDay };
    });
  }

  if (authState === 'loading') {
    return <BrandLoadingScreen label="Verifying your Worker session…" />;
  }

  if (authState === 'denied') {
    return (
      <AccessDeniedScreen
        expectedRole="WORKER"
        actualRole={authUser?.role}
        onSignedOut={() => router.replace('/?role=WORKER')}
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
    return (
      <div className="min-h-screen bg-light-background dark:bg-dark-background p-6 flex items-center justify-center">
        <div className="max-w-xl w-full space-y-4">
          <SessionExpiredBanner role="WORKER" nextPath="/worker" />
        </div>
      </div>
    );
  }

  const activeCity = catalog.cities.find((c) => c.id === selectedCityId) || catalog.cities[0];
  const kycStatus = profile?.kycStatus || 'UNVERIFIED';
  const kycReviewerNote = profile?.latestKycSubmission?.reviewerNote || profile?.kycReviewerNote;
  const settledPayoutsTotal =
    wallet?.payoutTransfers
      ?.filter((t: any) => t.status === 'PROCESSED')
      .reduce((sum: number, t: any) => sum + Number(t.amountInr || 0), 0) ?? (wallet?.balance ?? 0);
  const processingPayoutsTotal =
    wallet?.payoutTransfers
      ?.filter((t: any) => t.status === 'PENDING')
      .reduce((sum: number, t: any) => sum + Number(t.amountInr || 0), 0) ?? 0;

  return (
    <div className="min-h-screen flex bg-light-background dark:bg-dark-background text-light-on-background dark:text-dark-on-background overflow-x-hidden">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:flex w-[248px] shrink-0 bg-light-surface/85 dark:bg-dark-surface/85 liquid-glass-subtle border-r border-light-outline/80 dark:border-dark-outline/80 flex-col justify-between p-5">
        <div className="flex flex-col gap-6">
          <div className="flex items-center justify-between px-1">
            <Link href="/" className="flex items-center gap-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-primary dark:focus-visible:ring-dark-primary rounded-lg">
              <BrandLogo size="sm" />
            </Link>
            <span className="text-xs font-medium text-light-primary dark:text-dark-primary tabular-nums">
              {Math.round(profile?.reliabilityScore ?? 85)} {profile?.tier || 'STD'}
            </span>
          </div>

          <div className="p-3 rounded-xl bg-light-background dark:bg-dark-background border border-light-outline dark:border-dark-outline space-y-1">
            <p className="text-xs font-semibold truncate flex items-center gap-1">
              {profile?.fullName || 'Worker Account'}
              {profile?.verifiedBadge && (
                <BadgeCheck className="w-3.5 h-3.5 text-light-primary dark:text-dark-primary shrink-0" aria-label="Verified" />
              )}
            </p>
            <p className="text-[11px] font-medium text-light-on-surface-variant dark:text-dark-on-surface-variant tabular-nums">
              Wallet: <strong className="font-bold text-light-on-surface dark:text-dark-on-surface">₹{wallet?.balance ?? 0}</strong>
            </p>
          </div>

          <nav aria-label="Worker portal navigation" className="flex flex-col gap-1 text-sm font-medium">
            {[
              { id: 'feed', label: 'Find Shifts', icon: Briefcase },
              { id: 'schedule', label: 'Applications', icon: Calendar },
              { id: 'wallet', label: 'Wallet', icon: Wallet },
              { id: 'profile', label: 'Profile', icon: User },
            ].map((item) => {
              const Icon = item.icon;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setTab(item.id as TabId)}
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
                router.push('/?role=WORKER');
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
        <OfflineBanner onRetry={loadSections} />

        <header className="sticky top-0 z-20 bg-light-surface/85 dark:bg-dark-surface/85 liquid-glass-subtle border-b border-light-outline/80 dark:border-dark-outline/80 px-4 sm:px-6 lg:px-8 py-3.5 flex flex-wrap items-center justify-between gap-3">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="text-lg sm:text-xl font-bold tracking-[-0.02em]">
                {tab === 'feed'
                  ? `Find Shifts · ${geoCoords ? 'Near You' : activeCity?.name || 'Select City'}`
                  : tab === 'schedule'
                    ? 'Applications & Check-In'
                    : tab === 'wallet'
                      ? 'Wallet & UPI Payouts'
                      : 'Profile & 18+ KYC'}
              </h1>
              <RealtimeStatusBadge
                status={wsStatus}
                onReconnect={() => {
                  setWsStatus('reconnecting');
                  setWsReconnectTick((t) => t + 1);
                }}
              />
            </div>
            <p className="text-xs font-normal text-light-on-surface-variant dark:text-dark-on-surface-variant tabular-nums mt-0.5">
              {feed.length} open shifts within {radiusKm} km · 0% worker commission
            </p>
          </div>

          <div className="flex items-center gap-2 flex-wrap">
            <div className="lg:hidden mr-1">
              <BrandLogo variant="symbol" size="sm" />
            </div>
            <NotificationCenter onStatusMessage={setMsg} />
            <div className="lg:hidden">
              <ThemeToggle compact />
            </div>
            <button
              type="button"
              onClick={async () => {
                await logout();
                router.push('/?role=WORKER');
              }}
              className="lg:hidden min-h-[44px] px-3 rounded-full border border-light-outline dark:border-dark-outline text-xs font-semibold inline-flex items-center gap-1 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-primary"
            >
              <LogOut className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Logout</span>
            </button>
          </div>

          {/* Mobile / Tablet primary navigation */}
          <nav aria-label="Worker mobile tabs" className="w-full flex lg:hidden gap-1.5 overflow-x-auto pb-1">
            {[
              { id: 'feed', label: 'Find Shifts' },
              { id: 'schedule', label: 'Applications' },
              { id: 'wallet', label: 'Wallet' },
              { id: 'profile', label: 'Profile' },
            ].map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => setTab(item.id as TabId)}
                className={`min-h-[44px] px-4 rounded-full text-xs font-semibold shrink-0 transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-primary ${
                  tab === item.id
                    ? 'bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary'
                    : 'border border-light-outline dark:border-dark-outline bg-light-background dark:bg-dark-surface-elevated'
                }`}
              >
                {item.label}
              </button>
            ))}
          </nav>
        </header>

        <main className="p-4 sm:p-6 lg:p-8 max-w-[1280px] w-full space-y-6">
          <MilestoneBurst milestone={milestone} onDismiss={() => setMilestone(null)} />
          <div aria-live="polite" className="space-y-2">
            {msg && (
              <div className="p-3.5 rounded-xl bg-light-primary-container dark:bg-dark-primary-container text-light-on-primary-container dark:text-dark-on-primary-container text-xs font-semibold flex items-center justify-between gap-2">
                <span>{msg}</span>
                <button type="button" onClick={() => setMsg('')} aria-label="Dismiss status message" className="min-h-[44px] px-2 underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-primary rounded">
                  Dismiss
                </button>
              </div>
            )}
            {errMsg && (
              <div role="alert" className="p-3.5 rounded-xl bg-light-error-container dark:bg-dark-error-container text-light-on-error-container dark:text-dark-on-error-container text-xs font-semibold flex items-center justify-between gap-2">
                <span>{errMsg}</span>
                <button type="button" onClick={() => setErrMsg('')} aria-label="Dismiss error" className="min-h-[44px] px-2 underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-primary rounded">
                  Dismiss
                </button>
              </div>
            )}
          </div>

          {profileErr && <SectionErrorCard title="Profile section unavailable" message={profileErr} onRetry={loadSections} />}

          {/* Verification Gate Banner when not VERIFIED */}
          {profile && kycStatus !== 'VERIFIED' && (
            <div className="rounded-2xl bg-light-warning-container dark:bg-dark-warning-container text-light-on-warning-container dark:text-dark-on-warning-container p-4 flex flex-wrap items-center justify-between gap-3">
              <div className="space-y-1 text-xs">
                <p className="font-bold">
                  {kycStatus === 'REJECTED'
                    ? 'Action Needed — Verification Rejected'
                    : kycStatus === 'PENDING_REVIEW'
                      ? '18+ KYC Under Review'
                      : 'Verification Required Before Applying'}
                </p>
                <p>
                  {kycStatus === 'REJECTED'
                    ? `Reviewer note: ${kycReviewerNote || 'Please re-upload clearer ID & selfie documents.'}`
                    : kycStatus === 'PENDING_REVIEW'
                      ? 'Submitted for verification. Usually reviewed within 24 hours.'
                      : 'Complete 18+ Aadhaar or PAN KYC verification to unlock shift applications.'}
                </p>
              </div>
              <div className="flex items-center gap-2">
                <Link href="/support#kyc" className="min-h-[44px] inline-flex items-center px-2 text-xs underline font-semibold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-primary rounded">
                  KYC Help
                </Link>
                <button
                  type="button"
                  onClick={() => setTab('profile')}
                  className="min-h-[44px] px-4 rounded-full bg-light-surface dark:bg-dark-surface text-light-on-surface dark:text-dark-on-surface text-xs font-semibold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-primary"
                >
                  {kycStatus === 'REJECTED' ? 'Fix & Resubmit' : 'Open Profile & KYC'}
                </button>
              </div>
            </div>
          )}

          {tab === 'feed' && (
            <div className="space-y-5">
              {/* City + GPS + Filter bar */}
              <section
                aria-label="Discovery location and filters"
                className="rounded-2xl bg-light-surface dark:bg-dark-surface border border-light-outline dark:border-dark-outline p-4 sm:p-5 space-y-3"
              >
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
                  <div>
                    <label htmlFor="worker-city" className="block text-[11px] font-medium text-light-on-surface-variant dark:text-dark-on-surface-variant mb-1">
                      City
                    </label>
                    <select
                      id="worker-city"
                      value={selectedCityId}
                      onChange={(e) => {
                        setSelectedCityId(e.target.value);
                        setGeoCoords(null);
                      }}
                      className="w-full min-h-[44px] px-3 py-2 rounded-xl bg-light-background dark:bg-dark-background border border-light-outline dark:border-dark-outline text-xs focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-primary dark:focus-visible:ring-dark-primary"
                    >
                      {catalog.cities.map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.name}, {c.state}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label htmlFor="worker-radius" className="block text-[11px] font-medium text-light-on-surface-variant dark:text-dark-on-surface-variant mb-1">
                      Search Radius
                    </label>
                    <select
                      id="worker-radius"
                      value={radiusKm}
                      onChange={(e) => setRadiusKm(e.target.value)}
                      className="w-full min-h-[44px] px-3 py-2 rounded-xl bg-light-background dark:bg-dark-background border border-light-outline dark:border-dark-outline text-xs focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-primary dark:focus-visible:ring-dark-primary"
                    >
                      <option value="10">Within 10 km</option>
                      <option value="30">Within 30 km</option>
                      <option value="50">Within 50 km</option>
                    </select>
                  </div>

                  <div>
                    <label htmlFor="worker-minpay" className="block text-[11px] font-medium text-light-on-surface-variant dark:text-dark-on-surface-variant mb-1">
                      Minimum Pay
                    </label>
                    <select
                      id="worker-minpay"
                      value={minPay}
                      onChange={(e) => setMinPay(e.target.value)}
                      className="w-full min-h-[44px] px-3 py-2 rounded-xl bg-light-background dark:bg-dark-background border border-light-outline dark:border-dark-outline text-xs focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-primary dark:focus-visible:ring-dark-primary"
                    >
                      <option value="0">Any Pay</option>
                      <option value="180">₹180+/hr</option>
                      <option value="220">₹220+/hr</option>
                    </select>
                  </div>

                  <div>
                    <label htmlFor="worker-category" className="block text-[11px] font-medium text-light-on-surface-variant dark:text-dark-on-surface-variant mb-1">
                      Category
                    </label>
                    <select
                      id="worker-category"
                      value={categorySlug}
                      onChange={(e) => setCategorySlug(e.target.value)}
                      className="w-full min-h-[44px] px-3 py-2 rounded-xl bg-light-background dark:bg-dark-background border border-light-outline dark:border-dark-outline text-xs focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-primary dark:focus-visible:ring-dark-primary"
                    >
                      <option value="">All Categories</option>
                      {catalog.categories.map((cat) => (
                        <option key={cat.id} value={cat.slug}>
                          {cat.name}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="flex items-end gap-2">
                    <button
                      type="button"
                      onClick={requestBrowserLocation}
                      className="flex-1 min-h-[44px] px-3 rounded-xl border border-light-outline dark:border-dark-outline text-xs font-semibold inline-flex items-center justify-center gap-1.5 hover:bg-light-surface-elevated dark:hover:bg-dark-surface-elevated focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-primary"
                    >
                      <Navigation className="w-3.5 h-3.5 text-light-primary dark:text-dark-primary" aria-hidden="true" />
                      {geoCoords ? 'GPS Active' : 'Use My GPS'}
                    </button>
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                  <div className="flex flex-wrap items-center gap-3">
                    <button
                      type="button"
                      onClick={() => setInstantOnly((v) => !v)}
                      aria-pressed={instantOnly}
                      className={`min-h-[44px] px-3.5 rounded-full border text-xs font-semibold transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-primary ${
                        instantOnly
                          ? 'bg-light-primary-container dark:bg-dark-primary-container text-light-on-primary-container dark:text-dark-on-primary-container border-light-primary/40'
                          : 'border-light-outline dark:border-dark-outline text-light-on-surface-variant dark:text-dark-on-surface-variant'
                      }`}
                    >
                      Instant Book only
                    </button>
                    <button
                      type="button"
                      onClick={() => setSavedOnly((v) => !v)}
                      aria-pressed={savedOnly}
                      className={`min-h-[44px] px-3.5 rounded-full border text-xs font-semibold inline-flex items-center gap-1.5 transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-primary ${
                        savedOnly
                          ? 'bg-light-primary-container dark:bg-dark-primary-container text-light-on-primary-container dark:text-dark-on-primary-container border-light-primary/40'
                          : 'border-light-outline dark:border-dark-outline text-light-on-surface-variant dark:text-dark-on-surface-variant'
                      }`}
                    >
                      <Bookmark className="w-3.5 h-3.5" aria-hidden="true" />
                      Saved ({savedShiftIds.length})
                    </button>
                  </div>

                  {(geoStatus === 'denied' || geoStatus === 'unavailable') && (
                    <span className="text-xs text-light-on-surface-variant dark:text-dark-on-surface-variant">
                      GPS {geoStatus === 'denied' ? 'permission denied' : 'unavailable'} — showing shifts centered in{' '}
                      <strong>{activeCity?.name || 'selected city'}</strong>.
                    </span>
                  )}
                </div>
              </section>

              {undoSavedShift && (
                <div
                  role="status"
                  aria-live="polite"
                  className="p-3 rounded-xl bg-light-surface-elevated dark:bg-dark-surface-elevated border border-light-outline dark:border-dark-outline text-xs flex items-center justify-between gap-2 ps-fade-up motion-reduce:animate-none"
                >
                  <span>Removed &ldquo;{undoSavedShift.title}&rdquo; from Saved Shifts.</span>
                  <button
                    type="button"
                    onClick={() => toggleSavedShift(undoSavedShift.id, undoSavedShift.title)}
                    className="min-h-[36px] px-3 rounded-full text-light-primary dark:text-dark-primary font-bold hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-primary"
                  >
                    Undo
                  </button>
                </div>
              )}

              {feedErr && (
                <SectionErrorCard
                  title="Could not load shift feed"
                  message={feedErr}
                  onRetry={() => loadFeed(catalog.cities)}
                />
              )}

              {(() => {
                const visibleFeed = savedOnly
                  ? feed.filter((s) => savedShiftIds.includes(s.id))
                  : feed;

                return (
              <div className="grid lg:grid-cols-5 gap-6 items-start">
                <section className="lg:col-span-3 space-y-3" aria-label="Available shifts">
                  {feedLoading && feed.length === 0 ? (
                    <ShiftCardSkeleton count={3} />
                  ) : visibleFeed.length === 0 ? (
                    savedOnly ? (
                      <EmptyStatePanel
                        kind="no-results"
                        title="No saved shifts match your filters"
                        description="Bookmark shifts from the main feed or swipe left on a card to save shifts for later."
                        actionLabel="Show All Open Shifts"
                        onAction={() => setSavedOnly(false)}
                      />
                    ) : (
                      <EmptyStatePanel
                        kind="no-results"
                        title={`No open shifts found within ${radiusKm} km`}
                        description="Try expanding your search radius, clearing filters, or switching cities."
                        actionLabel={radiusKm !== '50' ? 'Expand Radius to 50 km' : 'Reset Filters'}
                        onAction={() => {
                          if (radiusKm !== '50') {
                            setRadiusKm('50');
                          } else {
                            setMinPay('0');
                            setCategorySlug('');
                            setInstantOnly(false);
                          }
                        }}
                      />
                    )
                  ) : (
                    visibleFeed.map((s) => {
                      const remaining = Math.max(0, (s.requiredHeadcount || 1) - (s.filledHeadcount || 0));
                      const sched = formatShiftTimeRange(s.startAt, s.endAt, s.timezone || 'Asia/Kolkata');
                      const isVerifiedBiz = s.business?.kycStatus === 'VERIFIED';
                      const isSaved = savedShiftIds.includes(s.id);

                      return (
                        <SwipeActionRow
                          key={s.id}
                          actionLabel={isSaved ? 'Remove' : 'Save'}
                          actionTone={isSaved ? 'danger' : 'primary'}
                          onAction={() => toggleSavedShift(s.id, s.title)}
                        >
                        <article
                          className="rounded-2xl bg-light-surface dark:bg-dark-surface border border-light-outline dark:border-dark-outline p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4 ps-fade-up motion-reduce:animate-none"
                        >
                          <div className="min-w-0 space-y-1.5">
                            <div className="flex flex-wrap items-center gap-2">
                              <h2 className="font-semibold text-base">{s.title}</h2>
                              {isVerifiedBiz && (
                                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-light-primary-container dark:bg-dark-primary-container text-light-on-primary-container dark:text-dark-on-primary-container text-[11px] font-semibold">
                                  <BadgeCheck className="w-3 h-3" aria-hidden="true" /> Verified Employer
                                </span>
                              )}
                            </div>
                            <p className="text-xs text-light-on-surface-variant dark:text-dark-on-surface-variant flex flex-wrap items-center gap-x-2 gap-y-1">
                              <span className="inline-flex items-center gap-1">
                                <MapPin className="w-3.5 h-3.5" aria-hidden="true" />
                                {s.venue?.name} ({s.distanceKm} km)
                              </span>
                              <span>· {sched.dateLabel}</span>
                              <span>· {sched.timeLabel}</span>
                            </p>
                            <div className="flex flex-wrap items-center gap-2 text-xs">
                              <span className="font-semibold text-light-primary dark:text-dark-primary tabular-nums">
                                {remaining} of {s.requiredHeadcount} spots left
                              </span>
                              {s.instantBook && (
                                <span className="px-2 py-0.5 rounded-full bg-light-surface-elevated dark:bg-dark-surface-elevated font-medium">
                                  Instant Book
                                </span>
                              )}
                              <span className="text-light-on-surface-variant dark:text-dark-on-surface-variant tabular-nums">
                                {s.matchScore}% match
                              </span>
                            </div>
                          </div>

                          <div className="flex sm:flex-col items-center sm:items-end justify-between gap-2 shrink-0">
                            <p className="font-bold text-base tabular-nums">
                              ₹{s.payRate}/{s.payType === 'FIXED' ? 'shift' : 'hr'}
                            </p>
                            <div className="flex items-center gap-2">
                              <button
                                type="button"
                                onClick={() => toggleSavedShift(s.id, s.title)}
                                aria-pressed={isSaved}
                                aria-label={isSaved ? `Remove ${s.title} from saved shifts` : `Save ${s.title}`}
                                className={`min-h-[44px] min-w-[44px] px-2.5 rounded-full border inline-flex items-center justify-center focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-primary ${
                                  isSaved
                                    ? 'border-light-primary text-light-primary dark:text-dark-primary bg-light-primary-container/30 dark:bg-dark-primary-container/30'
                                    : 'border-light-outline dark:border-dark-outline text-light-on-surface-variant dark:text-dark-on-surface-variant'
                                }`}
                              >
                                <Bookmark className={`w-4 h-4 ${isSaved ? 'fill-current' : ''}`} aria-hidden="true" />
                              </button>
                              {s.myApplication ? (
                                <span className="text-xs px-3 py-1.5 rounded-full bg-light-surface-elevated dark:bg-dark-surface-elevated font-semibold">
                                  {s.myApplication.status}
                                </span>
                              ) : null}
                              <button
                                type="button"
                                onClick={(e) => {
                                  lastTriggerRef.current = e.currentTarget;
                                  setDetailShift(s);
                                }}
                                className="min-h-[44px] px-4 rounded-full bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary text-xs font-semibold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-primary"
                              >
                                {s.myApplication ? 'View Details' : s.instantBook ? 'Details & Book' : 'View & Apply'}
                              </button>
                            </div>
                          </div>
                        </article>
                        </SwipeActionRow>
                      );
                    })
                  )}
                </section>

                <aside className="lg:col-span-2 rounded-2xl bg-light-surface dark:bg-dark-surface border border-light-outline dark:border-dark-outline p-5 space-y-4">
                  <div className="flex items-center justify-between">
                    <h2 className="font-semibold text-sm">Discovery Summary</h2>
                    <span className="text-xs font-semibold text-light-primary dark:text-dark-primary tabular-nums">
                      {feed.length} pins
                    </span>
                  </div>
                  <div className="rounded-xl bg-light-surface-elevated dark:bg-dark-surface-elevated border border-light-outline dark:border-dark-outline p-4 space-y-4">
                    <div className="text-xs text-light-on-surface-variant dark:text-dark-on-surface-variant">
                      Center: <strong>{geoCoords ? 'Live Browser GPS' : activeCity?.name || 'City Center'}</strong> · Radius{' '}
                      <strong>{radiusKm} km</strong>
                    </div>
                    <div className="flex flex-wrap gap-2">
                      {feed.slice(0, 6).map((s) => (
                        <button
                          key={s.id}
                          type="button"
                          onClick={(e) => {
                            lastTriggerRef.current = e.currentTarget;
                            setDetailShift(s);
                          }}
                          className="min-h-[44px] px-3 py-1.5 rounded-full bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary text-xs font-bold tabular-nums focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-primary"
                        >
                          ₹{s.payRate} · {s.venue?.name?.split(' ')[0]}
                        </button>
                      ))}
                    </div>
                    <p className="text-[11px] text-light-on-surface-variant dark:text-dark-on-surface-variant">
                      100m venue geofence + rotating 60s manager QR/OTP is enforced on shift check-in.
                    </p>
                  </div>
                </aside>
              </div>
                );
              })()}
            </div>
          )}

          {tab === 'schedule' && (
            <section className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="font-bold text-base">My Applications &amp; Geofenced Check-In</h2>
                <Link href="/support#applications" className="min-h-[44px] inline-flex items-center gap-1 text-xs font-semibold text-light-primary dark:text-dark-primary underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-primary rounded">
                  <HelpCircle className="w-3.5 h-3.5" aria-hidden="true" /> Application Status Guide
                </Link>
              </div>

              {(!profile?.applications || profile.applications.length === 0) && (
                <EmptyStatePanel
                  kind="first-use"
                  title="No shift applications yet"
                  description="Browse verified shifts nearby to apply or lock in Instant Book spots."
                  actionLabel="Browse Open Shifts"
                  onAction={() => setTab('feed')}
                />
              )}

              {profile?.applications?.map((app: any) => {
                const sched = formatShiftTimeRange(
                  app.shift?.startAt,
                  app.shift?.endAt,
                  app.shift?.timezone || 'Asia/Kolkata',
                );
                const canWithdraw = ['APPLIED', 'SHORTLISTED', 'CONFIRMED'].includes(app.status);
                const otpVal = otpMap[app.shiftId] || '';

                return (
                  <article
                    key={app.id}
                    className="rounded-2xl bg-light-surface dark:bg-dark-surface border border-light-outline dark:border-dark-outline p-5 space-y-3"
                  >
                    <div className="flex flex-wrap justify-between items-start gap-2">
                      <div>
                        <h3 className="font-semibold text-sm">{app.shift?.title}</h3>
                        <p className="text-xs text-light-on-surface-variant dark:text-dark-on-surface-variant">
                          {app.shift?.venue?.name} · {sched.dateLabel} · {sched.timeLabel}
                        </p>
                      </div>
                      <span className="text-xs px-3 py-1 rounded-full bg-light-primary-container dark:bg-dark-primary-container font-bold text-light-on-primary-container dark:text-dark-on-primary-container">
                        {app.status}
                      </span>
                    </div>

                    {/* Semantic Timeline */}
                    <ol
                      aria-label="Application progress"
                      className="flex flex-wrap items-center gap-1.5 text-[11px] text-light-on-surface-variant dark:text-dark-on-surface-variant list-none p-0 m-0"
                    >
                      {['APPLIED', 'SHORTLISTED', 'CONFIRMED', 'CHECKED_IN', 'SETTLED'].map((stepName) => (
                        <li
                          key={stepName}
                          aria-current={app.status === stepName ? 'step' : undefined}
                          className={`px-2 py-0.5 rounded-full border ${
                            app.status === stepName
                              ? 'border-light-primary bg-light-primary-container/40 dark:bg-dark-primary-container/40 text-light-on-surface dark:text-dark-on-surface font-semibold'
                              : 'border-light-outline dark:border-dark-outline'
                          }`}
                        >
                          {stepName.replace('_', ' ')}
                        </li>
                      ))}
                    </ol>

                    <div className="flex flex-wrap gap-2">
                      {(app.status === 'SHORTLISTED' || app.status === 'CONFIRMED') && (
                        <>
                          {!app.lockInConfirmedAt && (
                            <button
                              type="button"
                              disabled={isSubmitting}
                              onClick={() => confirmLockIn(app.shiftId, false)}
                              className="min-h-[44px] px-4 rounded-full bg-light-primary-container dark:bg-dark-primary-container text-light-on-primary-container dark:text-dark-on-primary-container text-xs font-semibold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-primary"
                            >
                              Confirm Lock-In
                            </button>
                          )}
                          <button
                            type="button"
                            disabled={isSubmitting}
                            onClick={() => confirmLockIn(app.shiftId, true)}
                            className="min-h-[44px] px-4 rounded-full bg-light-warning-container dark:bg-dark-warning-container text-light-on-warning-container dark:text-dark-on-warning-container text-xs font-semibold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-primary"
                          >
                            I&apos;m En Route
                          </button>
                        </>
                      )}

                      {canWithdraw && (
                        <HoldToConfirmButton
                          label="Hold to Withdraw"
                          holdingLabel="Hold to release spot…"
                          dialogTitle="Withdraw Shift Application?"
                          dialogDescription={
                            app.status === 'CONFIRMED'
                              ? 'You are already CONFIRMED for this shift. Withdrawing releases your spot and may affect your reliability score.'
                              : 'Withdraw your application for this shift and release your pending slot?'
                          }
                          confirmLabel="Withdraw Application"
                          disabled={isSubmitting}
                          onConfirm={() => withdrawApplication(app.shiftId, app.status, true)}
                        />
                      )}
                    </div>

                    {(app.status === 'CONFIRMED' || app.status === 'EN_ROUTE' || app.status === 'CHECKED_IN') && (
                      <div className="flex flex-col sm:flex-row gap-2 pt-1">
                        <div className="flex-1">
                          <label htmlFor={`otp-${app.id}`} className="sr-only">
                            4-digit Manager Kiosk OTP
                          </label>
                          <input
                            id={`otp-${app.id}`}
                            placeholder="4-digit Manager Kiosk OTP"
                            value={otpVal}
                            onChange={(e) => setOtpMap((prev) => ({ ...prev, [app.shiftId]: e.target.value }))}
                            className="w-full min-h-[44px] px-3 py-2 border border-light-outline dark:border-dark-outline bg-light-background dark:bg-dark-background rounded-xl text-sm font-mono focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-primary dark:focus-visible:ring-dark-primary"
                          />
                        </div>
                        {app.status === 'CHECKED_IN' ? (
                          <button
                            type="button"
                            disabled={isSubmitting}
                            onClick={() => handleGeofenceAttendance(app.shiftId, 'check-out')}
                            className="min-h-[44px] px-5 rounded-full bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary text-xs font-semibold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-primary"
                          >
                            GPS Check Out
                          </button>
                        ) : (
                          <button
                            type="button"
                            disabled={isSubmitting}
                            onClick={() => handleGeofenceAttendance(app.shiftId, 'check-in')}
                            className="min-h-[44px] px-5 rounded-full bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary text-xs font-semibold inline-flex items-center justify-center gap-1.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-primary"
                          >
                            <QrCode className="w-3.5 h-3.5" aria-hidden="true" /> GPS Check In
                          </button>
                        )}
                      </div>
                    )}

                    {app.status === 'SETTLED' && (
                      <div className="flex flex-wrap gap-2">
                        <button
                          type="button"
                          disabled={isSubmitting}
                          onClick={(e) => {
                            lastTriggerRef.current = e.currentTarget;
                            viewReceipt(app.id);
                          }}
                          className="min-h-[44px] px-4 rounded-full border border-light-outline dark:border-dark-outline text-xs font-semibold disabled:opacity-60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-primary"
                        >
                          Payout Receipt
                        </button>
                        <button
                          type="button"
                          disabled={isSubmitting}
                          onClick={() => rateBusiness(app.id)}
                          className="min-h-[44px] px-4 rounded-full border border-light-outline dark:border-dark-outline text-xs font-semibold inline-flex items-center gap-1 disabled:opacity-60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-primary"
                        >
                          <Star className="w-3.5 h-3.5 text-warning" aria-hidden="true" /> Rate 5★
                        </button>
                        <button
                          type="button"
                          disabled={isSubmitting}
                          onClick={() => raiseDispute(app.id)}
                          className="min-h-[44px] px-4 rounded-full bg-light-error-container dark:bg-dark-error-container text-light-on-error-container dark:text-dark-on-error-container text-xs font-semibold inline-flex items-center gap-1 disabled:opacity-60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-primary"
                        >
                          <ShieldAlert className="w-3.5 h-3.5" aria-hidden="true" /> Dispute
                        </button>
                      </div>
                    )}
                  </article>
                );
              })}
            </section>
          )}

          {tab === 'wallet' && (
            <div className="space-y-4">
              {walletErr && <SectionErrorCard title="Wallet unavailable" message={walletErr} onRetry={loadSections} />}
              <div className="grid md:grid-cols-2 gap-6">
                <form
                  onSubmit={handleSaveUpi}
                  className="rounded-2xl bg-light-surface dark:bg-dark-surface border border-light-outline dark:border-dark-outline p-6 space-y-4"
                >
                  <div className="space-y-3">
                    <div>
                      <h2 className="font-bold text-lg tracking-[-0.015em] tabular-nums">
                        Wallet Balance: ₹{wallet?.balance ?? 0}
                      </h2>
                      <p className="text-xs text-light-on-surface-variant dark:text-dark-on-surface-variant mt-1">
                        Reliability Score: {profile?.reliabilityScore ?? 85}/100 ({profile?.tier || 'STANDARD'})
                      </p>
                    </div>
                    <div className="grid grid-cols-2 gap-2.5 text-xs tabular-nums">
                      <div className="p-3 rounded-xl bg-light-background dark:bg-dark-surface-elevated border border-light-outline dark:border-dark-outline">
                        <span className="text-[11px] text-light-on-surface-variant dark:text-dark-on-surface-variant">
                          Settled Payouts
                        </span>
                        <div className="font-bold text-sm text-light-primary dark:text-dark-primary mt-0.5">
                          ₹{settledPayoutsTotal}
                        </div>
                      </div>
                      <div className="p-3 rounded-xl bg-light-background dark:bg-dark-surface-elevated border border-light-outline dark:border-dark-outline">
                        <span className="text-[11px] text-light-on-surface-variant dark:text-dark-on-surface-variant">
                          Processing / Pending Transfer
                        </span>
                        <div className="font-bold text-sm mt-0.5">
                          ₹{processingPayoutsTotal}
                        </div>
                      </div>
                    </div>
                  </div>
                  <div>
                    <label htmlFor="worker-upi" className="block text-xs font-medium mb-1">
                      UPI ID for Direct Split Payouts
                    </label>
                    <input
                      id="worker-upi"
                      value={upiVpa}
                      onChange={(e) => setUpiVpa(e.target.value)}
                      placeholder="name@okaxis"
                      className="w-full min-h-[44px] px-3 py-2 border border-light-outline dark:border-dark-outline bg-light-background dark:bg-dark-background rounded-xl text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-primary dark:focus-visible:ring-dark-primary"
                      required
                    />
                  </div>
                  <button
                    type="submit"
                    disabled={isSubmitting}
                    className="min-h-[44px] px-5 rounded-full bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary text-sm font-semibold disabled:opacity-60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-primary"
                  >
                    {isSubmitting ? 'Verifying…' : 'Save & Verify UPI'}
                  </button>
                </form>

                <div className="rounded-2xl bg-light-surface dark:bg-dark-surface border border-light-outline dark:border-dark-outline p-6 space-y-3">
                  <h3 className="font-bold text-sm">Split Payout Transfers &amp; Ledger</h3>
                  {wallet?.payoutTransfers?.map((trf: any) => {
                    const badge = formatTransferBadge(trf);
                    return (
                      <div
                        key={trf.id}
                        className="p-3 border border-light-outline dark:border-dark-outline rounded-xl text-xs space-y-1"
                      >
                        <div className="flex justify-between items-center gap-2">
                          <span className="font-semibold">{trf.upiVpa || 'PartShift Wallet'}</span>
                          <strong className="font-bold text-light-primary dark:text-dark-primary tabular-nums">
                            +₹{trf.amountInr}
                          </strong>
                        </div>
                        <div className="font-mono text-[11px]">{badge.label}</div>
                        {badge.tone === 'error' && (
                          <div className="text-[11px] text-error dark:text-error-dark">
                            {badge.detail} — Update your UPI ID on the left if needed.
                          </div>
                        )}
                      </div>
                    );
                  })}
                  {wallet?.transactions?.map((tx: any) => (
                    <div
                      key={tx.id}
                      className="p-2.5 border border-light-outline dark:border-dark-outline rounded-xl text-xs flex justify-between"
                    >
                      <span>{tx.description}</span>
                      <strong className="font-bold text-light-primary dark:text-dark-primary tabular-nums">
                        +₹{tx.amount}
                      </strong>
                    </div>
                  ))}
                  {!wallet?.payoutTransfers?.length && !wallet?.transactions?.length && (
                    <p className="text-xs text-light-on-surface-variant dark:text-dark-on-surface-variant">
                      Completed shift transfers and bank UTR references will appear here.
                    </p>
                  )}
                </div>
              </div>
            </div>
          )}

          {tab === 'profile' && (
            <div className="space-y-6">
              <div className="grid md:grid-cols-2 gap-6">
                <form
                  onSubmit={handleSaveProfile}
                  className="rounded-2xl bg-light-surface dark:bg-dark-surface border border-light-outline dark:border-dark-outline p-6 space-y-3.5"
                >
                  <h2 className="font-bold text-base">Worker Profile &amp; Weekly Availability</h2>
                  <div>
                    <label htmlFor="worker-status" className="block text-xs font-medium mb-1">
                      Current Status
                    </label>
                    <select
                      id="worker-status"
                      value={workStatus}
                      onChange={(e) => setWorkStatus(e.target.value)}
                      className="w-full min-h-[44px] px-3 py-2 border border-light-outline dark:border-dark-outline bg-light-background dark:bg-dark-background rounded-xl text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-primary dark:focus-visible:ring-dark-primary"
                    >
                      <option value="STUDENT">Student</option>
                      <option value="JOB_SEEKER">Active Job Seeker</option>
                      <option value="GIG_FREELANCER">Freelancer / Gig Worker</option>
                    </select>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label htmlFor="worker-college" className="block text-xs font-medium mb-1">
                        College / Organization
                      </label>
                      <input
                        id="worker-college"
                        value={collegeName}
                        onChange={(e) => setCollegeName(e.target.value)}
                        placeholder="e.g. Christ University"
                        className="w-full min-h-[44px] px-3 py-2 border border-light-outline dark:border-dark-outline bg-light-background dark:bg-dark-background rounded-xl text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-primary dark:focus-visible:ring-dark-primary"
                      />
                    </div>
                    <div>
                      <label htmlFor="worker-area" className="block text-xs font-medium mb-1">
                        Preferred Neighborhood / Area
                      </label>
                      <input
                        id="worker-area"
                        value={preferredArea}
                        onChange={(e) => setPreferredArea(e.target.value)}
                        placeholder="e.g. Koramangala, Indiranagar"
                        className="w-full min-h-[44px] px-3 py-2 border border-light-outline dark:border-dark-outline bg-light-background dark:bg-dark-background rounded-xl text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-primary dark:focus-visible:ring-dark-primary"
                      />
                    </div>
                  </div>
                  <div>
                    <label htmlFor="worker-skills" className="block text-xs font-medium mb-1">
                      Skills (comma-separated)
                    </label>
                    <input
                      id="worker-skills"
                      value={skillsText}
                      onChange={(e) => setSkillsText(e.target.value)}
                      placeholder="Catering, Event Setup, Billing"
                      className="w-full min-h-[44px] px-3 py-2 border border-light-outline dark:border-dark-outline bg-light-background dark:bg-dark-background rounded-xl text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-primary dark:focus-visible:ring-dark-primary"
                    />
                  </div>
                  <div>
                    <span className="block text-xs font-medium mb-1.5">Weekly Availability</span>
                    <div className="space-y-1.5">
                      {DAYS.map((day) => (
                        <div key={day} className="flex flex-wrap items-center gap-1.5 text-[11px]">
                          <span className="w-9 font-semibold">{day}</span>
                          {SLOTS.map((slot) => {
                            const active = (availability[day] || []).includes(slot);
                            return (
                              <button
                                key={slot}
                                type="button"
                                onClick={() => toggleAvailabilitySlot(day, slot)}
                                aria-pressed={active}
                                className={`min-h-[44px] px-3 rounded-full border transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-primary ${
                                  active
                                    ? 'bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary border-transparent font-semibold'
                                    : 'border-light-outline dark:border-dark-outline text-light-on-surface-variant dark:text-dark-on-surface-variant'
                                }`}
                              >
                                {slot}
                              </button>
                            );
                          })}
                        </div>
                      ))}
                    </div>
                  </div>
                  <div>
                    <label htmlFor="worker-bio" className="block text-xs font-medium mb-1">
                      Short Bio
                    </label>
                    <textarea
                      id="worker-bio"
                      value={bio}
                      onChange={(e) => setBio(e.target.value)}
                      rows={2}
                      placeholder="Experience in events, hospitality, or retail"
                      className="w-full px-3 py-2 border border-light-outline dark:border-dark-outline bg-light-background dark:bg-dark-background rounded-xl text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-primary dark:focus-visible:ring-dark-primary"
                    />
                  </div>
                  <button
                    type="submit"
                    disabled={isSubmitting}
                    className="min-h-[44px] px-5 rounded-full bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary text-sm font-semibold disabled:opacity-60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-primary"
                  >
                    {isSubmitting ? 'Saving…' : 'Save Profile'}
                  </button>
                </form>

                <form
                  onSubmit={handleSubmitKyc}
                  className="rounded-2xl bg-light-surface dark:bg-dark-surface border border-light-outline dark:border-dark-outline p-6 space-y-3.5"
                >
                  <div className="flex items-center justify-between gap-2">
                    <h2 className="font-bold text-base flex items-center gap-2">
                      <Upload className="w-4 h-4 text-light-primary dark:text-dark-primary" aria-hidden="true" />
                      Universal 18+ e-KYC
                    </h2>
                    <span className="text-xs font-semibold px-2.5 py-0.5 rounded-full bg-light-surface-elevated dark:bg-dark-surface-elevated">
                      {kycStatus}
                    </span>
                  </div>

                  <StepProgressBar
                    currentStep={
                      kycStatus === 'VERIFIED'
                        ? 4
                        : selfieFileUrl
                          ? 3
                          : frontFileUrl
                            ? 2
                            : 1
                    }
                    totalSteps={4}
                    label={
                      kycStatus === 'VERIFIED'
                        ? 'Verification Complete'
                        : selfieFileUrl
                          ? 'Ready to Submit e-KYC'
                          : frontFileUrl
                            ? 'Next: Upload Live Selfie'
                            : 'Personal Details & ID Photo'
                    }
                  />

                  {kycStatus === 'REJECTED' && (
                    <div role="alert" className="p-3 rounded-xl bg-light-error-container dark:bg-dark-error-container text-light-on-error-container dark:text-dark-on-error-container text-xs space-y-1">
                      <p className="font-bold">Rejected: {kycReviewerNote || 'Please re-upload clear documents.'}</p>
                      <p>Fix &amp; Resubmit Verification below.</p>
                    </div>
                  )}

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label htmlFor="kyc-doctype" className="block text-xs font-medium mb-1">
                        ID Document Type
                      </label>
                      <select
                        id="kyc-doctype"
                        value={docType}
                        onChange={(e) => setDocType(e.target.value as any)}
                        className="w-full min-h-[44px] px-3 py-2 border border-light-outline dark:border-dark-outline bg-light-background dark:bg-dark-background rounded-xl text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-primary dark:focus-visible:ring-dark-primary"
                      >
                        <option value="AADHAAR">Aadhaar</option>
                        <option value="PAN">PAN</option>
                      </select>
                    </div>
                    <div>
                      <label htmlFor="kyc-dob" className="block text-xs font-medium mb-1">
                        Date of Birth (18+)
                      </label>
                      <input
                        id="kyc-dob"
                        type="date"
                        value={dob}
                        onChange={(e) => setDob(e.target.value)}
                        aria-invalid={!dobValid}
                        aria-describedby={!dobValid ? 'kyc-dob-error' : undefined}
                        className="w-full min-h-[44px] px-3 py-2 border border-light-outline dark:border-dark-outline bg-light-background dark:bg-dark-background rounded-xl text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-primary"
                      />
                      {!dobValid && (
                        <p id="kyc-dob-error" role="alert" className="mt-1 text-xs font-medium text-error dark:text-error-dark">
                          You must be at least 18 years old to work on PartShift.
                        </p>
                      )}
                    </div>
                  </div>
                  <div>
                    <label htmlFor="kyc-docnum" className="block text-xs font-medium mb-1">
                      Document Number
                    </label>
                    <input
                      id="kyc-docnum"
                      value={docNumber}
                      onChange={(e) => setDocNumber(e.target.value)}
                      placeholder="12-digit Aadhaar or 10-char PAN"
                      aria-describedby="kyc-docnum-hint"
                      className="w-full min-h-[44px] px-3 py-2 border border-light-outline dark:border-dark-outline bg-light-background dark:bg-dark-background rounded-xl text-sm font-mono focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-primary dark:focus-visible:ring-dark-primary"
                      required
                    />
                    <FieldFeedback
                      id="kyc-docnum-hint"
                      error={
                        docNumber.trim().length > 0 && !docValid
                          ? docType === 'AADHAAR'
                            ? 'Aadhaar must be 12 numeric digits.'
                            : 'PAN must match AAAAA9999A format (e.g. ABCDE1234F).'
                          : undefined
                      }
                      success={docValid ? `${docType} format looks valid` : undefined}
                    />
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs">
                    <label className="min-h-[44px] p-2.5 border border-light-outline dark:border-dark-outline rounded-xl cursor-pointer flex items-center justify-center font-medium focus-within:ring-2 focus-within:ring-light-primary dark:focus-within:ring-dark-primary">
                      Upload ID Front {frontFileUrl && '✓'}
                      <input
                        type="file"
                        accept="image/*"
                        className="sr-only"
                        onChange={(e) => handleUploadFile(e.target.files?.[0], 'front')}
                      />
                    </label>
                    <label className="min-h-[44px] p-2.5 border border-light-outline dark:border-dark-outline rounded-xl cursor-pointer flex items-center justify-center font-medium focus-within:ring-2 focus-within:ring-light-primary dark:focus-within:ring-dark-primary">
                      Upload Live Selfie {selfieFileUrl && '✓'}
                      <input
                        type="file"
                        accept="image/*"
                        className="sr-only"
                        onChange={(e) => handleUploadFile(e.target.files?.[0], 'selfie')}
                      />
                    </label>
                  </div>
                  <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                    <button
                      type="submit"
                      disabled={isSubmitting || !dobValid}
                      className="min-h-[44px] px-5 rounded-full bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary text-sm font-semibold disabled:opacity-60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-primary"
                    >
                      {kycStatus === 'REJECTED' ? 'Fix & Resubmit Verification' : 'Submit KYC'}
                    </button>
                    <Link href="/support#kyc" className="min-h-[44px] inline-flex items-center px-2 text-xs underline text-light-primary dark:text-dark-primary font-medium focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-primary rounded">
                      KYC Help
                    </Link>
                  </div>
                </form>
              </div>

              <AccountDeletionSection roleLabel="Worker" onDeleted={() => router.replace('/?role=WORKER')} />
            </div>
          )}
        </main>
      </div>

      {/* Shift Details Drawer/Modal */}
      {detailShift && (
        <div
          className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="shift-details-title"
        >
          <div className="rounded-2xl bg-light-surface dark:bg-dark-surface border border-light-outline dark:border-dark-outline max-w-lg w-full max-h-[90vh] overflow-y-auto p-6 space-y-4">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h2 id="shift-details-title" className="text-lg font-bold">
                  {detailShift.title}
                </h2>
                <p className="text-xs text-light-on-surface-variant dark:text-dark-on-surface-variant mt-0.5">
                  {detailShift.business?.companyName}
                  {detailShift.business?.kycStatus === 'VERIFIED' ? ' · Verified Employer' : ''}
                </p>
              </div>
              <button
                type="button"
                onClick={() => {
                  setDetailShift(null);
                  lastTriggerRef.current?.focus();
                }}
                aria-label="Close shift details"
                className="min-h-[44px] min-w-[44px] rounded-full border border-light-outline dark:border-dark-outline flex items-center justify-center focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-primary"
              >
                <X className="w-4 h-4" aria-hidden="true" />
              </button>
            </div>

            {kycStatus !== 'VERIFIED' && (
              <div className="p-3.5 rounded-xl bg-light-warning-container dark:bg-dark-warning-container text-light-on-warning-container dark:text-dark-on-warning-container text-xs flex items-center justify-between gap-2">
                <span>18+ KYC verification is required before applying.</span>
                <button
                  type="button"
                  onClick={() => {
                    setDetailShift(null);
                    setTab('profile');
                  }}
                  className="min-h-[44px] px-2 underline font-semibold shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-primary rounded"
                >
                  Verify Now
                </button>
              </div>
            )}

            <div className="grid grid-cols-2 gap-3 text-xs p-3.5 rounded-xl bg-light-background dark:bg-dark-surface-elevated border border-light-outline dark:border-dark-outline tabular-nums">
              <div>
                <span className="text-light-on-surface-variant dark:text-dark-on-surface-variant">Pay Rate</span>
                <div className="font-bold text-sm text-light-primary dark:text-dark-primary">
                  ₹{detailShift.payRate}/{detailShift.payType === 'FIXED' ? 'shift' : 'hr'}
                </div>
              </div>
              <div>
                <span className="text-light-on-surface-variant dark:text-dark-on-surface-variant">Spots Remaining</span>
                <div className="font-bold text-sm">
                  {Math.max(0, (detailShift.requiredHeadcount || 1) - (detailShift.filledHeadcount || 0))} of{' '}
                  {detailShift.requiredHeadcount} left
                </div>
              </div>
              <div className="col-span-2">
                <span className="text-light-on-surface-variant dark:text-dark-on-surface-variant">Schedule</span>
                <div className="font-semibold">
                  {formatShiftTimeRange(detailShift.startAt, detailShift.endAt, detailShift.timezone || 'Asia/Kolkata').dateLabel}{' '}
                  ·{' '}
                  {formatShiftTimeRange(detailShift.startAt, detailShift.endAt, detailShift.timezone || 'Asia/Kolkata').timeLabel}{' '}
                  ({detailShift.timezone || 'Asia/Kolkata'})
                </div>
              </div>
            </div>

            <div className="space-y-2 text-xs">
              <h3 className="font-semibold text-sm">Duties &amp; Dress Code</h3>
              <p className="text-light-on-surface-variant dark:text-dark-on-surface-variant leading-relaxed">
                {detailShift.description}
              </p>
              <p>
                <strong>Dress Code:</strong> {detailShift.dressCode || 'Smart Casual'}
              </p>
            </div>

            <div className="p-3.5 rounded-xl border border-light-outline dark:border-dark-outline text-xs space-y-1">
              <div className="font-semibold">Venue &amp; Geofence Guidance</div>
              <div>{detailShift.venue?.name}</div>
              <div className="text-light-on-surface-variant dark:text-dark-on-surface-variant">
                {detailShift.venue?.address}
              </div>
              <div className="text-[11px] text-light-primary dark:text-dark-primary">
                Arrive within {detailShift.venue?.geofenceRadiusM || 100}m of this venue to scan/enter the Manager Kiosk OTP.
              </div>
            </div>

            <div className="flex flex-col sm:flex-row gap-2">
              {detailShift.myApplication ? (
                <>
                  <div className="flex-1 min-h-[44px] px-4 rounded-full bg-light-surface-elevated dark:bg-dark-surface-elevated text-xs font-semibold flex items-center justify-center">
                    Already Applied · Status: {detailShift.myApplication.status}
                  </div>
                  {['APPLIED', 'SHORTLISTED', 'CONFIRMED'].includes(detailShift.myApplication.status) && (
                    <HoldToConfirmButton
                      label="Hold to Withdraw"
                      holdingLabel="Hold to release spot…"
                      dialogTitle="Withdraw Shift Application?"
                      dialogDescription={
                        detailShift.myApplication.status === 'CONFIRMED'
                          ? 'You are already CONFIRMED for this shift. Withdrawing releases your spot and may affect your reliability score.'
                          : 'Withdraw your application and release your slot?'
                      }
                      confirmLabel="Withdraw"
                      disabled={isSubmitting}
                      onConfirm={() => withdrawApplication(detailShift.id, detailShift.myApplication.status, true)}
                    />
                  )}
                </>
              ) : (() => {
                const remaining = Math.max(0, (detailShift.requiredHeadcount || 1) - (detailShift.filledHeadcount || 0));
                return (
                  <button
                    type="button"
                    disabled={isSubmitting || kycStatus !== 'VERIFIED' || remaining === 0}
                    onClick={() => applyToShift(detailShift.id)}
                    className="flex-1 min-h-[44px] rounded-full bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary text-sm font-semibold disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-primary"
                  >
                    {isSubmitting
                      ? 'Submitting…'
                      : remaining === 0
                        ? 'Shift Full'
                        : detailShift.instantBook
                          ? 'Book Shift Now'
                          : 'Apply for Shift'}
                  </button>
                );
              })()}
              <button
                type="button"
                onClick={() => {
                  setReportShift(detailShift);
                  setReportSuccess('');
                  setDetailShift(null);
                }}
                className="min-h-[44px] px-4 rounded-full border border-light-outline dark:border-dark-outline text-xs font-semibold inline-flex items-center justify-center gap-1.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-primary"
              >
                <Flag className="w-3.5 h-3.5" aria-hidden="true" /> Report Listing
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Report Listing Modal */}
      {reportShift && (
        <div
          className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="report-listing-title"
        >
          <div className="rounded-2xl bg-light-surface dark:bg-dark-surface border border-light-outline dark:border-dark-outline max-w-md w-full p-6 space-y-4">
            <div className="flex items-center justify-between">
              <h2 id="report-listing-title" className="text-lg font-bold flex items-center gap-2">
                <AlertTriangle className="w-5 h-5 text-warning" aria-hidden="true" /> Report Listing
              </h2>
              <button
                type="button"
                onClick={() => {
                  setReportShift(null);
                  lastTriggerRef.current?.focus();
                }}
                aria-label="Close report modal"
                className="min-h-[44px] min-w-[44px] rounded-full border border-light-outline dark:border-dark-outline flex items-center justify-center focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-primary"
              >
                <X className="w-4 h-4" aria-hidden="true" />
              </button>
            </div>

            {reportSuccess ? (
              <div className="space-y-3">
                <p className="text-xs text-light-primary dark:text-dark-primary font-semibold">{reportSuccess}</p>
                <button
                  type="button"
                  onClick={() => {
                    setReportShift(null);
                    lastTriggerRef.current?.focus();
                  }}
                  className="w-full min-h-[44px] rounded-full bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary text-sm font-semibold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-primary"
                >
                  Done
                </button>
              </div>
            ) : (
              <form onSubmit={handleReportSubmit} className="space-y-3">
                <p className="text-xs text-light-on-surface-variant dark:text-dark-on-surface-variant">
                  Reporting: <strong>{reportShift.title}</strong>
                </p>
                <div>
                  <label htmlFor="report-reason" className="block text-xs font-medium mb-1">
                    Reason
                  </label>
                  <select
                    id="report-reason"
                    value={reportReason}
                    onChange={(e) => setReportReason(e.target.value)}
                    className="w-full min-h-[44px] px-3 py-2 rounded-xl bg-light-background dark:bg-dark-background border border-light-outline dark:border-dark-outline text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-primary dark:focus-visible:ring-dark-primary"
                  >
                    <option value="MISLEADING_PAY">Misleading pay rate or hours</option>
                    <option value="UNSAFE_CONDITIONS">Unsafe working conditions</option>
                    <option value="OFF_PLATFORM_PAYMENT">Soliciting off-platform cash/deposit</option>
                    <option value="SPAM_OR_FAKE">Fake venue or duplicate spam</option>
                  </select>
                </div>
                <div>
                  <label htmlFor="report-details" className="block text-xs font-medium mb-1">
                    Additional Details
                  </label>
                  <textarea
                    id="report-details"
                    rows={3}
                    value={reportDetails}
                    onChange={(e) => setReportDetails(e.target.value)}
                    placeholder="Describe what looked wrong or unsafe"
                    className="w-full px-3 py-2 rounded-xl bg-light-background dark:bg-dark-background border border-light-outline dark:border-dark-outline text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-primary dark:focus-visible:ring-dark-primary"
                  />
                </div>
                <div className="flex gap-2">
                  <button
                    type="submit"
                    disabled={isSubmitting}
                    className="flex-1 min-h-[44px] rounded-full bg-light-error-container dark:bg-dark-error-container text-light-on-error-container dark:text-dark-on-error-container text-sm font-semibold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-primary"
                  >
                    {isSubmitting ? 'Submitting…' : 'Submit Report'}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setReportShift(null);
                      lastTriggerRef.current?.focus();
                    }}
                    className="min-h-[44px] px-4 rounded-full border border-light-outline dark:border-dark-outline text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-primary"
                  >
                    Cancel
                  </button>
                </div>
              </form>
            )}
          </div>
        </div>
      )}

      {/* Payout Receipt Modal */}
      {receipt && (
        <div
          className="fixed inset-0 bg-black/50 flex items-center justify-center p-4 z-50"
          role="dialog"
          aria-modal="true"
          aria-labelledby="receipt-modal-title"
        >
          <div className="rounded-2xl bg-light-surface dark:bg-dark-surface border border-light-outline dark:border-dark-outline max-w-md w-full p-6 space-y-3 text-sm">
            <h2 id="receipt-modal-title" className="font-bold text-lg">
              Payout Receipt ({receipt.receiptId})
            </h2>
            <div className="space-y-1.5 border-y border-light-outline dark:border-dark-outline py-3 tabular-nums text-xs">
              <div className="flex justify-between">
                <span>Shift</span>
                <strong>{receipt.shiftTitle}</strong>
              </div>
              <div className="flex justify-between">
                <span>Approved Hours</span>
                <span className="font-mono">
                  {receipt.approvedHours}h (OT: {receipt.overtimeMinutes}m)
                </span>
              </div>
              <div className="flex justify-between">
                <span>UPI Destination</span>
                <span>{receipt.upiVpa}</span>
              </div>
              <div className="flex justify-between">
                <span>Transfer State</span>
                <span className="font-mono">
                  {
                    formatTransferBadge({
                      status: receipt.transferStatus,
                      utr: receipt.utr,
                    }).label
                  }
                </span>
              </div>
              <div className="flex justify-between font-bold text-base pt-2">
                <span>Net Paid</span>
                <span className="font-bold tabular-nums">₹{receipt.netWageInr}</span>
              </div>
            </div>
            <button
              type="button"
              onClick={() => {
                setReceipt(null);
                lastTriggerRef.current?.focus();
              }}
              className="w-full min-h-[44px] rounded-full bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary font-semibold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-primary"
            >
              Close
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
