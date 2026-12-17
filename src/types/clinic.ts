import type { Timestamp } from 'firebase/firestore';

export type Weekday = 'Mon' | 'Tue' | 'Wed' | 'Thu' | 'Fri' | 'Sat' | 'Sun';

export const WEEKDAYS: Weekday[] = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

export const SLOT_DURATIONS = [15, 20, 30, 45, 60] as const;

export const GENDERS = ['Female', 'Male', 'Other', 'Unspecified'] as const;
export type Gender = (typeof GENDERS)[number];

export const BLOOD_TYPES = [
  'A+',
  'A-',
  'B+',
  'B-',
  'AB+',
  'AB-',
  'O+',
  'O-',
  'Unknown',
] as const;
export type BloodType = (typeof BLOOD_TYPES)[number];

export type UserRole = 'customer' | 'admin' | 'super_admin';
export type AdminRole = 'admin' | 'super_admin';

export type SubscriptionPlan = 'monthly' | 'annual';
export type SubscriptionStatus = 'active' | 'past_due' | 'on_hold';

export const DEFAULT_MONTHLY_FEE_USD = 79;
export const DEFAULT_ANNUAL_FEE_USD = 790;

export type AppointmentStatus =
  | 'scheduled'
  | 'checked_in'
  | 'completed'
  | 'cancelled';

export const APPOINTMENT_STATUS_LABELS: Record<AppointmentStatus, string> = {
  scheduled: 'Scheduled',
  checked_in: 'Checked In',
  completed: 'Completed',
  cancelled: 'Cancelled',
};

export const FIELD_LIMITS = {
  nameMax: 120,
  directionMax: 80,
  specialtyMax: 100,
  serviceMax: 140,
  addressMax: 240,
  cityMax: 80,
  locationLabelMax: 140,
  placeIdMax: 200,
  imageUrlMax: 80000,
  holdReasonMax: 240,
  phoneMax: 40,
  hoursMax: 100,
  roomMax: 40,
  bioMax: 500,
  reasonMax: 160,
  allergiesMax: 300,
  chronicMax: 300,
  emergencyMax: 160,
  notesMax: 1000,
  commentaryMax: 600,
  complaintMax: 300,
  diagnosisMax: 400,
  prescriptionMax: 500,
  vitalsMax: 200,
  followUpMax: 500,
  maxServices: 10,
  tokenLabelMax: 100,
} as const;

export interface UserProfile {
  uid: string;
  displayName: string;
  email: string;
  role: UserRole;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface AdminToken {
  id: string;
  tokenCode: string;
  label: string;
  tokenRole?: AdminRole;
  active: boolean;
  inUse: boolean;
  usedByUid: string;
  createdByUid: string;
  createdAt?: Timestamp;
  usedAt?: Timestamp;
}

export interface AdminRecord {
  uid: string;
  email: string;
  displayName: string;
  tokenId: string;
  role?: AdminRole;
  assignedClinicId?: string;
  createdAt?: Timestamp;
}

export interface Clinic {
  id: string;
  ownerId: string;
  isPublicCatalog: boolean;
  name: string;
  address: string;
  city: string;
  locationLabel?: string;
  placeId?: string;
  latitude?: number;
  longitude?: number;
  hasCoordinates?: boolean;
  phone: string;
  hours: string;
  coverPhotoUrl?: string;
  clinicPhotoUrl?: string;
  subscriptionPlan?: SubscriptionPlan;
  subscriptionStatus?: SubscriptionStatus;
  billingCycleAnchor?: string;
  nextBillingDate?: string;
  paymentFailedAt?: string;
  gracePeriodEndsAt?: string;
  lastPaymentDate?: string;
  lastPaymentStatus?: 'paid' | 'failed';
  monthlyFeeUsd?: number;
  annualFeeUsd?: number;
  holdReason?: string;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface Doctor {
  id: string;
  ownerId: string;
  fullName: string;
  profilePictureUrl?: string;
  direction: string;
  specialtyTitle: string;
  services: string[];
  clinicId: string;
  clinicName: string;
  clinicAddress: string;
  workingDays: Weekday[];
  shiftStart: string;
  shiftEnd: string;
  breakStart: string;
  breakEnd: string;
  slotDurationMinutes: number;
  room: string;
  bio: string;
  active: boolean;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface ScheduleBlock {
  id: string;
  ownerId: string;
  doctorId: string;
  date: string;
  timeSlot: string; // "ALL_DAY" or "HH:MM"
  reason: string;
  createdAt?: Timestamp;
}

export interface BookedSlot {
  id: string;
  doctorId: string;
  date: string;
  time: string;
  status: 'booked' | 'cancelled';
  customerUid: string;
  appointmentId: string;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface Patient {
  id: string;
  ownerId: string;
  customerUid: string;
  mrn: string;
  fullName: string;
  phone: string;
  email: string;
  dateOfBirth: string;
  gender: Gender;
  bloodType: BloodType;
  allergies: string;
  chronicConditions: string;
  emergencyContact: string;
  address: string;
  notes: string;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface PatientVisit {
  id: string;
  ownerId: string;
  customerUid: string;
  patientId: string;
  appointmentId: string;
  doctorId: string;
  doctorName: string;
  visitDate: string;
  chiefComplaint: string;
  diagnosis: string;
  prescription: string;
  vitals: string;
  followUpNotes: string;
  createdAt?: Timestamp;
}

export interface Appointment {
  id: string;
  ownerId: string;
  customerUid: string;
  slotKey: string;
  recordNumber: string;
  direction: string;
  serviceName: string;
  doctorId: string;
  doctorName: string;
  doctorSpecialty: string;
  clinicId: string;
  clinicName: string;
  clinicAddress: string;
  date: string;
  time: string;
  patientId: string;
  patientName: string;
  bookedByName: string;
  phone: string;
  isAnotherPerson: boolean;
  commentary: string;
  status: AppointmentStatus;
  roomNumber: string;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export type CustomerView = 'book' | 'my-bookings' | 'my-profile';
export type AdminView =
  | 'appointments'
  | 'schedules'
  | 'clinics'
  | 'patients'
  | 'tokens'
  | 'book';
