import type { BookedSlot, Doctor, ScheduleBlock, Weekday } from '../types/clinic';

export interface DateOption {
  isoDate: string; // YYYY-MM-DD
  weekday: Weekday;
  pillLabel: string; // e.g., "We. 16.12 Dec"
  fullLabel: string; // e.g., "Wednesday 16.12.2026"
}

export interface TimeSlotStatus {
  time: string; // "9:00" or "14:00"
  available: boolean;
  status: 'available' | 'booked' | 'blocked' | 'break';
  bookedSlot?: BookedSlot;
  block?: ScheduleBlock;
}

const SHORT_DAY_MAP: Weekday[] = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const TWO_CHAR_DAY_MAP = ['Su.', 'Mo.', 'Tu.', 'We.', 'Th.', 'Fr.', 'Sa.'];
const FULL_DAY_MAP = [
  'Sunday',
  'Monday',
  'Tuesday',
  'Wednesday',
  'Thursday',
  'Friday',
  'Saturday',
];
const SHORT_MONTH_MAP = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'May',
  'Jun',
  'Jul',
  'Aug',
  'Sep',
  'Oct',
  'Nov',
  'Dec',
];

export function formatIsoDate(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function formatDateOption(isoDate: string): DateOption {
  const [y, m, d] = isoDate.split('-').map(Number);
  const dt = new Date(y, (m || 1) - 1, d || 1);
  const dayIdx = dt.getDay();
  const dd = String(dt.getDate()).padStart(2, '0');
  const mm = String(dt.getMonth() + 1).padStart(2, '0');
  const monShort = SHORT_MONTH_MAP[dt.getMonth()];
  return {
    isoDate,
    weekday: SHORT_DAY_MAP[dayIdx],
    pillLabel: `${TWO_CHAR_DAY_MAP[dayIdx]} ${dd}.${mm} ${monShort}`,
    fullLabel: `${FULL_DAY_MAP[dayIdx]} ${dd}.${mm}.${dt.getFullYear()}`,
  };
}

export function generateUpcomingDates(count = 14, startFrom = new Date()): DateOption[] {
  const result: DateOption[] = [];
  for (let i = 0; i < count; i++) {
    const d = new Date(startFrom);
    d.setDate(startFrom.getDate() + i);
    result.push(formatDateOption(formatIsoDate(d)));
  }
  return result;
}

export function parseTimeToMinutes(timeStr: string): number {
  if (!timeStr || !timeStr.includes(':')) return -1;
  const [hStr, mStr] = timeStr.split(':');
  const h = Number(hStr);
  const m = Number(mStr);
  if (Number.isNaN(h) || Number.isNaN(m)) return -1;
  return h * 60 + m;
}

export function formatMinutesToDisplay(totalMinutes: number): string {
  const h = Math.floor(totalMinutes / 60);
  const m = totalMinutes % 60;
  return `${h}:${String(m).padStart(2, '0')}`;
}

export function normalizeTimeKey(timeStr: string): string {
  const mins = parseTimeToMinutes(timeStr);
  if (mins < 0) return timeStr;
  return formatMinutesToDisplay(mins);
}

export function buildSlotKey(doctorId: string, isoDate: string, timeStr: string): string {
  const cleanTime = normalizeTimeKey(timeStr).replace(':', '');
  return `${doctorId}_${isoDate}_${cleanTime}`;
}

export function computeDoctorSlotsForDate(
  doctor: Doctor | undefined,
  isoDate: string,
  bookedSlots: BookedSlot[],
  scheduleBlocks: ScheduleBlock[],
): TimeSlotStatus[] {
  if (!doctor || !doctor.active) return [];

  const dateInfo = formatDateOption(isoDate);
  if (!doctor.workingDays.includes(dateInfo.weekday)) {
    return [];
  }

  const allDayBlock = scheduleBlocks.find(
    (b) => b.doctorId === doctor.id && b.date === isoDate && b.timeSlot === 'ALL_DAY',
  );
  if (allDayBlock) {
    return [];
  }

  const startMins = parseTimeToMinutes(doctor.shiftStart);
  const endMins = parseTimeToMinutes(doctor.shiftEnd);
  const breakStartMins = parseTimeToMinutes(doctor.breakStart);
  const breakEndMins = parseTimeToMinutes(doctor.breakEnd);
  const step = doctor.slotDurationMinutes || 30;

  if (startMins < 0 || endMins <= startMins) return [];

  const slots: TimeSlotStatus[] = [];

  for (let mins = startMins; mins + step <= endMins; mins += step) {
    const label = formatMinutesToDisplay(mins);

    const isBreak =
      breakStartMins >= 0 &&
      breakEndMins > breakStartMins &&
      mins >= breakStartMins &&
      mins < breakEndMins;

    if (isBreak) {
      slots.push({
        time: label,
        available: false,
        status: 'break',
      });
      continue;
    }

    const occupied = bookedSlots.find(
      (s) =>
        s.doctorId === doctor.id &&
        s.date === isoDate &&
        s.status === 'booked' &&
        normalizeTimeKey(s.time) === label,
    );

    if (occupied) {
      slots.push({
        time: label,
        available: false,
        status: 'booked',
        bookedSlot: occupied,
      });
      continue;
    }

    const block = scheduleBlocks.find(
      (b) =>
        b.doctorId === doctor.id &&
        b.date === isoDate &&
        normalizeTimeKey(b.timeSlot) === label,
    );

    if (block) {
      slots.push({
        time: label,
        available: false,
        status: 'blocked',
        block,
      });
      continue;
    }

    slots.push({
      time: label,
      available: true,
      status: 'available',
    });
  }

  return slots;
}

export function generateRecordNumber(): string {
  const p1 = Math.floor(10 + Math.random() * 89);
  const p2 = Math.floor(100 + Math.random() * 899);
  const p3 = Math.floor(10 + Math.random() * 89);
  return `${p1} ${p2} ${p3}`;
}

export function generateMrn(): string {
  const num = Math.floor(10000 + Math.random() * 89999);
  return `MRN-${num}`;
}

export function generateAdminTokenCode(): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const seg = (len: number) =>
    Array.from({ length: len }, () => chars[Math.floor(Math.random() * chars.length)]).join('');
  return `VELA-ADM-${seg(4)}-${seg(4)}`;
}
