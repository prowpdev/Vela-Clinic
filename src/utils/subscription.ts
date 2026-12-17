import {
  DEFAULT_ANNUAL_FEE_USD,
  DEFAULT_MONTHLY_FEE_USD,
  FIELD_LIMITS,
  type Clinic,
  type SubscriptionPlan,
  type SubscriptionStatus,
} from '../types/clinic';
import { formatIsoDate } from './schedule';

export interface EvaluatedSubscription {
  plan: SubscriptionPlan;
  rawStatus: SubscriptionStatus;
  effectiveStatus: SubscriptionStatus;
  canAcceptBookings: boolean;
  isGraceExpired: boolean;
  daysRemainingInGrace: number;
  gracePeriodEndsAt: string;
  nextBillingDate: string;
  paymentFailedAt: string;
  lastPaymentDate: string;
  holdReason: string;
  monthlyFeeUsd: number;
  annualFeeUsd: number;
}

export function addMonthsIso(isoDate: string, months: number): string {
  const parts = isoDate.split('-').map(Number);
  if (parts.length !== 3 || parts.some(Number.isNaN)) {
    const fallback = new Date();
    fallback.setMonth(fallback.getMonth() + months);
    return formatIsoDate(fallback);
  }
  const [year, month, day] = parts;
  const targetMonthIndex = month - 1 + months;
  const targetYear = year + Math.floor(targetMonthIndex / 12);
  const normalizedMonth = ((targetMonthIndex % 12) + 12) % 12;
  const lastDayOfTargetMonth = new Date(targetYear, normalizedMonth + 1, 0).getDate();
  const clampedDay = Math.min(day, lastDayOfTargetMonth);
  return formatIsoDate(new Date(targetYear, normalizedMonth, clampedDay));
}

export function diffDaysIso(fromIso: string, toIso: string): number {
  const [fy, fm, fd] = fromIso.split('-').map(Number);
  const [ty, tm, td] = toIso.split('-').map(Number);
  if ([fy, fm, fd, ty, tm, td].some(Number.isNaN)) return 0;
  const fromUtc = Date.UTC(fy, fm - 1, fd);
  const toUtc = Date.UTC(ty, tm - 1, td);
  return Math.round((toUtc - fromUtc) / (1000 * 60 * 60 * 24));
}

export function evaluateClinicSubscription(
  clinic: Clinic | undefined,
  referenceDateIso = formatIsoDate(new Date()),
): EvaluatedSubscription {
  const plan: SubscriptionPlan = clinic?.subscriptionPlan === 'annual' ? 'annual' : 'monthly';
  const rawStatus: SubscriptionStatus = clinic?.subscriptionStatus || 'active';
  const gracePeriodEndsAt =
    clinic?.gracePeriodEndsAt ||
    (clinic?.paymentFailedAt ? addMonthsIso(clinic.paymentFailedAt, 1) : '');
  const nextBillingDate = clinic?.nextBillingDate || '';
  const paymentFailedAt = clinic?.paymentFailedAt || '';
  const lastPaymentDate = clinic?.lastPaymentDate || '';
  const monthlyFeeUsd =
    typeof clinic?.monthlyFeeUsd === 'number' ? clinic.monthlyFeeUsd : DEFAULT_MONTHLY_FEE_USD;
  const annualFeeUsd =
    typeof clinic?.annualFeeUsd === 'number' ? clinic.annualFeeUsd : DEFAULT_ANNUAL_FEE_USD;

  let effectiveStatus: SubscriptionStatus = rawStatus;
  let isGraceExpired = false;
  let daysRemainingInGrace = 0;

  if (rawStatus === 'past_due' && gracePeriodEndsAt) {
    const remaining = diffDaysIso(referenceDateIso, gracePeriodEndsAt);
    if (remaining < 0) {
      effectiveStatus = 'on_hold';
      isGraceExpired = true;
      daysRemainingInGrace = 0;
    } else {
      effectiveStatus = 'past_due';
      daysRemainingInGrace = remaining;
    }
  } else if (rawStatus === 'on_hold') {
    isGraceExpired = true;
    daysRemainingInGrace = 0;
  }

  const canAcceptBookings = effectiveStatus !== 'on_hold';
  const holdReason =
    clinic?.holdReason ||
    (effectiveStatus === 'on_hold'
      ? 'Subscription unpaid beyond the 1-month grace period. Settle balance to resume bookings.'
      : '');

  return {
    plan,
    rawStatus,
    effectiveStatus,
    canAcceptBookings,
    isGraceExpired,
    daysRemainingInGrace,
    gracePeriodEndsAt,
    nextBillingDate,
    paymentFailedAt,
    lastPaymentDate,
    holdReason,
    monthlyFeeUsd,
    annualFeeUsd,
  };
}

export function isSafeImageUrl(url: string | undefined): boolean {
  if (!url) return false;
  const trimmed = url.trim();
  if (!trimmed || trimmed.length > FIELD_LIMITS.imageUrlMax) return false;
  if (trimmed.startsWith('https://') || trimmed.startsWith('http://')) return true;
  if (trimmed.startsWith('/') && !trimmed.startsWith('//')) return true;
  if (
    trimmed.startsWith('data:image/jpeg;base64,') ||
    trimmed.startsWith('data:image/png;base64,') ||
    trimmed.startsWith('data:image/webp;base64,')
  ) {
    return true;
  }
  return false;
}

export async function compressImageFile(
  file: File,
  maxWidth = 720,
  maxHeight = 720,
  initialQuality = 0.78,
): Promise<string> {
  if (!file.type.startsWith('image/')) {
    throw new Error('Please choose a valid image file (PNG, JPG, or WebP).');
  }

  const dataUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('Unable to read image file.'));
    reader.readAsDataURL(file);
  });

  const img = await new Promise<HTMLImageElement>((resolve, reject) => {
    const el = new Image();
    el.onload = () => resolve(el);
    el.onerror = () => reject(new Error('Unable to decode selected image.'));
    el.src = dataUrl;
  });

  const scale = Math.min(1, maxWidth / (img.width || maxWidth), maxHeight / (img.height || maxHeight));
  const width = Math.max(1, Math.round((img.width || maxWidth) * scale));
  const height = Math.max(1, Math.round((img.height || maxHeight) * scale));

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Image compression is unavailable in this browser.');
  }
  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, width, height);
  ctx.drawImage(img, 0, 0, width, height);

  let quality = initialQuality;
  let output = canvas.toDataURL('image/jpeg', quality);
  while (output.length > 72000 && quality > 0.32) {
    quality -= 0.12;
    output = canvas.toDataURL('image/jpeg', quality);
  }

  if (output.length > FIELD_LIMITS.imageUrlMax) {
    throw new Error('Image is still too large after compression. Choose a smaller image or paste an image URL.');
  }

  return output;
}
