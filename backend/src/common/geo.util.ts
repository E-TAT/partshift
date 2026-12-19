import * as crypto from 'crypto';

const EARTH_RADIUS_M = 6371000;

export function haversineDistanceMeters(
  lat1: number,
  lng1: number,
  lat2: number,
  lng2: number,
): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2;
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return Math.round(EARTH_RADIUS_M * c);
}

function getAttendanceHmacSecret(): string {
  const configured = process.env.ATTENDANCE_HMAC_SECRET?.trim() || '';
  if (process.env.NODE_ENV === 'production') {
    if (
      !configured ||
      configured.length < 32 ||
      configured === 'partshift_dev_attendance_secret' ||
      configured === 'partshift_attendance_hmac_secret_change_me' ||
      /replace_with|change_me|your-|<[^>]+>/i.test(configured)
    ) {
      throw new Error('ATTENDANCE_HMAC_SECRET must be a secure >=32-char secret in production');
    }
    return configured;
  }
  return configured || 'partshift_dev_attendance_secret';
}

/**
 * Generates a 60-second rotating dynamic QR signature and 4-digit OTP
 * for anti-proxy on-site attendance verification.
 */
export function generateAttendanceToken(shiftId: string, venueId: string, offsetBucket = 0) {
  const bucket = Math.floor(Date.now() / 60000) + offsetBucket;
  const payload = `${shiftId}:${venueId}:${bucket}`;
  const hmac = crypto.createHmac('sha256', getAttendanceHmacSecret()).update(payload).digest('hex');
  const otpNum = parseInt(hmac.slice(0, 8), 16) % 10000;
  const otp = otpNum.toString().padStart(4, '0');
  const qrPayload = JSON.stringify({
    shiftId,
    venueId,
    bucket,
    sig: hmac.slice(0, 24),
  });
  const expiresInSeconds = 60 - (Math.floor(Date.now() / 1000) % 60);
  return { qrPayload, otp, bucket, expiresInSeconds };
}

export function verifyAttendanceProof(
  shiftId: string,
  venueId: string,
  method: 'QR' | 'OTP',
  proof: string,
): boolean {
  // Allow current 60s bucket and previous 60s bucket (clock skew / scan boundary)
  for (const offset of [0, -1]) {
    const token = generateAttendanceToken(shiftId, venueId, offset);
    if (method === 'OTP' && proof.trim() === token.otp) {
      return true;
    }
    if (method === 'QR') {
      try {
        const parsed = JSON.parse(proof);
        const expected = JSON.parse(token.qrPayload);
        if (
          parsed.shiftId === expected.shiftId &&
          parsed.venueId === expected.venueId &&
          parsed.bucket === expected.bucket &&
          parsed.sig === expected.sig
        ) {
          return true;
        }
      } catch {
        // Also support compact QR string format shiftId:sig
        if (proof === token.qrPayload) return true;
      }
    }
  }
  return false;
}

export function maskDocNumber(docType: string, raw: string): string {
  const clean = raw.replace(/\s+/g, '').toUpperCase();
  if (docType === 'AADHAAR' && clean.length >= 4) {
    return `XXXX-XXXX-${clean.slice(-4)}`;
  }
  if (clean.length >= 4) {
    return `${clean.slice(0, 2)}XXXX${clean.slice(-3)}`;
  }
  return 'XXXX';
}
