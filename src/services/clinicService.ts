import type { User } from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '../firebase';
import {
  DEFAULT_ANNUAL_FEE_USD,
  DEFAULT_MONTHLY_FEE_USD,
  FIELD_LIMITS,
  type AdminRecord,
  type AdminRole,
  type AdminToken,
  type Appointment,
  type AppointmentStatus,
  type BloodType,
  type Clinic,
  type Doctor,
  type Gender,
  type Patient,
  type PatientVisit,
  type SubscriptionPlan,
  type Weekday,
} from '../types/clinic';
import {
  buildSlotKey,
  formatIsoDate,
  generateAdminTokenCode,
  generateMrn,
  generateRecordNumber,
} from '../utils/schedule';
import { addMonthsIso, evaluateClinicSubscription } from '../utils/subscription';

export const DEVELOPER_EMAIL = 'jhomignacio08@gmail.com';

function clamp(value: string, max: number, fallback = ''): string {
  const clean = (value ?? fallback).trim();
  return clean.slice(0, max);
}

export async function ensureCustomerAccount(user: User): Promise<void> {
  const userPath = `users/${user.uid}`;
  try {
    const userRef = doc(db, 'users', user.uid);
    const userSnap = await getDoc(userRef);
    if (!userSnap.exists()) {
      await setDoc(userRef, {
        uid: user.uid,
        displayName: clamp(
          user.displayName || user.email?.split('@')[0] || 'Clinic Patient',
          FIELD_LIMITS.nameMax,
        ),
        email: clamp(user.email || 'patient@velaclinic.local', 200),
        role: 'customer',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }

    const patientRef = doc(db, 'patients', user.uid);
    const patientSnap = await getDoc(patientRef);
    if (!patientSnap.exists()) {
      await setDoc(patientRef, {
        ownerId: user.uid,
        customerUid: user.uid,
        mrn: generateMrn(),
        fullName: clamp(
          user.displayName || user.email?.split('@')[0] || 'Clinic Customer',
          FIELD_LIMITS.nameMax,
        ),
        phone: 'Not provided',
        email: clamp(user.email || '', 200),
        dateOfBirth: '',
        gender: 'Unspecified',
        bloodType: 'Unknown',
        allergies: 'None reported',
        chronicConditions: 'None reported',
        emergencyContact: '',
        address: '',
        notes: '',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, userPath);
  }
}

export async function checkUserAdminStatus(user: User): Promise<{
  isAdmin: boolean;
  isSuperAdmin: boolean;
  adminRecord: AdminRecord | null;
}> {
  const path = `admins/${user.uid}`;
  try {
    const adminRef = doc(db, 'admins', user.uid);
    const snap = await getDoc(adminRef);
    const isDev = user.email === DEVELOPER_EMAIL && user.emailVerified;

    if (snap.exists()) {
      const record = snap.data() as AdminRecord;
      const role: AdminRole = isDev
        ? 'super_admin'
        : record.role === 'super_admin'
          ? 'super_admin'
          : 'admin';

      if (isDev && record.role !== 'super_admin') {
        await updateDoc(adminRef, { role: 'super_admin' });
      }
      return {
        isAdmin: true,
        isSuperAdmin: role === 'super_admin',
        adminRecord: { ...record, role },
      };
    }

    if (isDev) {
      const batch = writeBatch(db);
      const record = {
        uid: user.uid,
        email: user.email,
        displayName: clamp(user.displayName || 'Super Admin', FIELD_LIMITS.nameMax),
        tokenId: 'DEVELOPER_BOOTSTRAP',
        role: 'super_admin' as AdminRole,
        assignedClinicId: '',
        createdAt: serverTimestamp(),
      };
      batch.set(adminRef, record);

      const userRef = doc(db, 'users', user.uid);
      const userSnap = await getDoc(userRef);
      if (userSnap.exists()) {
        batch.update(userRef, {
          displayName: record.displayName,
          role: 'super_admin',
          updatedAt: serverTimestamp(),
        });
      } else {
        batch.set(userRef, {
          uid: user.uid,
          displayName: record.displayName,
          email: user.email,
          role: 'super_admin',
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
      await batch.commit();
      return {
        isAdmin: true,
        isSuperAdmin: true,
        adminRecord: {
          uid: user.uid,
          email: user.email,
          displayName: record.displayName,
          tokenId: 'DEVELOPER_BOOTSTRAP',
          role: 'super_admin',
          assignedClinicId: '',
        },
      };
    }

    return { isAdmin: false, isSuperAdmin: false, adminRecord: null };
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, path);
  }
}

export async function verifyAdminToken(
  rawToken: string,
): Promise<{ valid: boolean; token?: AdminToken; reason?: string }> {
  const code = rawToken.trim().toUpperCase();
  if (!/^[a-zA-Z0-9_\-]{8,64}$/.test(code)) {
    return {
      valid: false,
      reason: 'Enter a valid developer token (letters, numbers, and hyphens, at least 8 characters).',
    };
  }

  const path = `adminTokens/${code}`;
  try {
    const snap = await getDoc(doc(db, 'adminTokens', code));
    if (!snap.exists()) {
      return {
        valid: false,
        reason: 'Token not found. Please request an admin registration token from the developer.',
      };
    }
    const data = snap.data() as Omit<AdminToken, 'id'>;
    if (!data.active) {
      return {
        valid: false,
        reason: 'This token has been deactivated by the developer.',
      };
    }
    if (data.inUse) {
      return {
        valid: false,
        reason: 'This token is already in use by another registered admin.',
      };
    }
    return {
      valid: true,
      token: { id: snap.id, ...data },
    };
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, path);
  }
}

export async function registerAdminWithToken(
  user: User,
  rawToken: string,
): Promise<AdminRecord> {
  const code = rawToken.trim().toUpperCase();
  const verification = await verifyAdminToken(code);
  if (!verification.valid || !verification.token) {
    throw new Error(verification.reason || 'Invalid registration token.');
  }

  const grantedRole: AdminRole =
    verification.token.tokenRole === 'super_admin' ? 'super_admin' : 'admin';

  const tokenRef = doc(db, 'adminTokens', code);
  const adminRef = doc(db, 'admins', user.uid);
  const userRef = doc(db, 'users', user.uid);
  const displayName = clamp(
    user.displayName || user.email?.split('@')[0] || 'Clinic Admin',
    FIELD_LIMITS.nameMax,
  );
  const email = clamp(user.email || '', 200);

  try {
    const existingUserSnap = await getDoc(userRef);
    const batch = writeBatch(db);

    batch.update(tokenRef, {
      inUse: true,
      usedByUid: user.uid,
      usedAt: serverTimestamp(),
    });

    batch.set(adminRef, {
      uid: user.uid,
      email,
      displayName,
      tokenId: code,
      role: grantedRole,
      assignedClinicId: '',
      createdAt: serverTimestamp(),
    });

    if (existingUserSnap.exists()) {
      batch.update(userRef, {
        displayName,
        role: grantedRole,
        updatedAt: serverTimestamp(),
      });
    } else {
      batch.set(userRef, {
        uid: user.uid,
        displayName,
        email,
        role: grantedRole,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }

    await batch.commit();
    return {
      uid: user.uid,
      email,
      displayName,
      tokenId: code,
      role: grantedRole,
      assignedClinicId: '',
    };
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `admins/${user.uid}`);
  }
}

export async function createAdminToken(
  adminUid: string,
  label: string,
  customCode?: string,
  tokenRole: AdminRole = 'admin',
): Promise<string> {
  const code = (customCode?.trim() || generateAdminTokenCode()).toUpperCase();
  if (!/^[a-zA-Z0-9_\-]{8,64}$/.test(code)) {
    throw new Error('Token code must be 8–64 alphanumeric/hyphen characters.');
  }
  const ref = doc(db, 'adminTokens', code);
  try {
    const existing = await getDoc(ref);
    if (existing.exists()) {
      throw new Error('A token with this code already exists.');
    }
    await setDoc(ref, {
      tokenCode: code,
      label: clamp(label || 'Clinic Admin Invite', FIELD_LIMITS.tokenLabelMax),
      tokenRole,
      active: true,
      inUse: false,
      usedByUid: '',
      createdByUid: adminUid,
      createdAt: serverTimestamp(),
    });
    return code;
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `adminTokens/${code}`);
  }
}

export async function setAdminTokenActive(
  tokenId: string,
  active: boolean,
): Promise<void> {
  const path = `adminTokens/${tokenId}`;
  try {
    await updateDoc(doc(db, 'adminTokens', tokenId), { active });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function deleteAdminToken(tokenId: string): Promise<void> {
  const path = `adminTokens/${tokenId}`;
  try {
    await deleteDoc(doc(db, 'adminTokens', tokenId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

export async function updateAdminRole(
  targetUid: string,
  role: AdminRole,
  assignedClinicId = '',
): Promise<void> {
  const path = `admins/${targetUid}`;
  try {
    const batch = writeBatch(db);
    batch.update(doc(db, 'admins', targetUid), {
      role,
      assignedClinicId: clamp(assignedClinicId, 128),
    });
    const userRef = doc(db, 'users', targetUid);
    const userSnap = await getDoc(userRef);
    if (userSnap.exists()) {
      batch.update(userRef, {
        role,
        updatedAt: serverTimestamp(),
      });
    }
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function revokeAdminRecord(targetUid: string): Promise<void> {
  const path = `admins/${targetUid}`;
  try {
    const batch = writeBatch(db);
    batch.delete(doc(db, 'admins', targetUid));
    const userRef = doc(db, 'users', targetUid);
    const userSnap = await getDoc(userRef);
    if (userSnap.exists()) {
      batch.update(userRef, {
        role: 'customer',
        updatedAt: serverTimestamp(),
      });
    }
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

export async function createClinic(
  uid: string,
  input: {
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
  },
): Promise<string> {
  const ref = doc(collection(db, 'clinics'));
  const todayIso = formatIsoDate(new Date());
  const plan: SubscriptionPlan = input.subscriptionPlan === 'annual' ? 'annual' : 'monthly';
  const nextBillingDate = addMonthsIso(todayIso, plan === 'annual' ? 12 : 1);

  const payload: Record<string, unknown> = {
    ownerId: uid,
    isPublicCatalog: true,
    name: clamp(input.name, FIELD_LIMITS.nameMax),
    address: clamp(input.address, FIELD_LIMITS.addressMax),
    city: clamp(input.city, FIELD_LIMITS.cityMax),
    locationLabel: clamp(input.locationLabel || input.city || '', FIELD_LIMITS.locationLabelMax),
    placeId: clamp(input.placeId || '', FIELD_LIMITS.placeIdMax),
    hasCoordinates: Boolean(
      input.hasCoordinates &&
        typeof input.latitude === 'number' &&
        typeof input.longitude === 'number',
    ),
    phone: clamp(input.phone, FIELD_LIMITS.phoneMax),
    hours: clamp(input.hours, FIELD_LIMITS.hoursMax),
    coverPhotoUrl: clamp(input.coverPhotoUrl || '', FIELD_LIMITS.imageUrlMax),
    clinicPhotoUrl: clamp(input.clinicPhotoUrl || '', FIELD_LIMITS.imageUrlMax),
    subscriptionPlan: plan,
    subscriptionStatus: 'active',
    billingCycleAnchor: todayIso,
    nextBillingDate,
    paymentFailedAt: '',
    gracePeriodEndsAt: '',
    lastPaymentDate: todayIso,
    lastPaymentStatus: 'paid',
    monthlyFeeUsd: DEFAULT_MONTHLY_FEE_USD,
    annualFeeUsd: DEFAULT_ANNUAL_FEE_USD,
    holdReason: '',
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  if (typeof input.latitude === 'number' && !Number.isNaN(input.latitude)) {
    payload.latitude = input.latitude;
  }
  if (typeof input.longitude === 'number' && !Number.isNaN(input.longitude)) {
    payload.longitude = input.longitude;
  }

  try {
    await setDoc(ref, payload);
    return ref.id;
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `clinics/${ref.id}`);
  }
}

export async function updateClinicProfile(
  clinicId: string,
  updates: {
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
    isPublicCatalog?: boolean;
  },
): Promise<void> {
  const path = `clinics/${clinicId}`;
  const payload: Record<string, unknown> = {
    name: clamp(updates.name, FIELD_LIMITS.nameMax),
    address: clamp(updates.address, FIELD_LIMITS.addressMax),
    city: clamp(updates.city, FIELD_LIMITS.cityMax),
    locationLabel: clamp(updates.locationLabel || '', FIELD_LIMITS.locationLabelMax),
    placeId: clamp(updates.placeId || '', FIELD_LIMITS.placeIdMax),
    hasCoordinates: Boolean(
      updates.hasCoordinates &&
        typeof updates.latitude === 'number' &&
        typeof updates.longitude === 'number',
    ),
    phone: clamp(updates.phone, FIELD_LIMITS.phoneMax),
    hours: clamp(updates.hours, FIELD_LIMITS.hoursMax),
    coverPhotoUrl: clamp(updates.coverPhotoUrl || '', FIELD_LIMITS.imageUrlMax),
    clinicPhotoUrl: clamp(updates.clinicPhotoUrl || '', FIELD_LIMITS.imageUrlMax),
    updatedAt: serverTimestamp(),
  };

  if (typeof updates.isPublicCatalog === 'boolean') {
    payload.isPublicCatalog = updates.isPublicCatalog;
  }
  if (typeof updates.latitude === 'number' && !Number.isNaN(updates.latitude)) {
    payload.latitude = updates.latitude;
  }
  if (typeof updates.longitude === 'number' && !Number.isNaN(updates.longitude)) {
    payload.longitude = updates.longitude;
  }

  try {
    await updateDoc(doc(db, 'clinics', clinicId), payload);
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function settleClinicSubscription(
  clinicId: string,
  plan: SubscriptionPlan,
  settledDateIso = formatIsoDate(new Date()),
): Promise<void> {
  const path = `clinics/${clinicId}`;
  const nextBillingDate = addMonthsIso(settledDateIso, plan === 'annual' ? 12 : 1);
  try {
    await updateDoc(doc(db, 'clinics', clinicId), {
      subscriptionPlan: plan,
      subscriptionStatus: 'active',
      billingCycleAnchor: settledDateIso,
      nextBillingDate,
      paymentFailedAt: '',
      gracePeriodEndsAt: '',
      lastPaymentDate: settledDateIso,
      lastPaymentStatus: 'paid',
      holdReason: '',
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function recordClinicPaymentFailure(
  clinic: Clinic,
  failedDateIso = formatIsoDate(new Date()),
): Promise<void> {
  const path = `clinics/${clinic.id}`;
  const graceEnds = addMonthsIso(failedDateIso, 1);
  const todayIso = formatIsoDate(new Date());
  const isAlreadyExpired = todayIso > graceEnds;

  try {
    await updateDoc(doc(db, 'clinics', clinic.id), {
      subscriptionStatus: isAlreadyExpired ? 'on_hold' : 'past_due',
      paymentFailedAt: failedDateIso,
      gracePeriodEndsAt: graceEnds,
      lastPaymentStatus: 'failed',
      holdReason: isAlreadyExpired
        ? '1-month grace window expired without settlement. Bookings paused.'
        : '',
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function putClinicOnHold(
  clinicId: string,
  reason = 'Clinic placed on hold pending subscription settlement.',
): Promise<void> {
  const path = `clinics/${clinicId}`;
  try {
    await updateDoc(doc(db, 'clinics', clinicId), {
      subscriptionStatus: 'on_hold',
      holdReason: clamp(reason, FIELD_LIMITS.holdReasonMax),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function syncOverdueClinicHolds(clinics: Clinic[]): Promise<number> {
  const todayIso = formatIsoDate(new Date());
  const overdue = clinics.filter((c) => {
    const evalSub = evaluateClinicSubscription(c, todayIso);
    return c.subscriptionStatus === 'past_due' && evalSub.isGraceExpired;
  });
  if (overdue.length === 0) return 0;

  try {
    const batch = writeBatch(db);
    for (const clinic of overdue) {
      batch.update(doc(db, 'clinics', clinic.id), {
        subscriptionStatus: 'on_hold',
        holdReason: '1-month grace period expired without payment settlement. Bookings paused.',
        updatedAt: serverTimestamp(),
      });
    }
    await batch.commit();
    return overdue.length;
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, 'clinics/syncOverdueHolds');
  }
}

export async function updateClinicFees(
  clinicId: string,
  monthlyFeeUsd: number,
  annualFeeUsd: number,
): Promise<void> {
  const path = `clinics/${clinicId}`;
  try {
    await updateDoc(doc(db, 'clinics', clinicId), {
      monthlyFeeUsd: Math.max(0, Math.min(50000, Math.round(monthlyFeeUsd))),
      annualFeeUsd: Math.max(0, Math.min(500000, Math.round(annualFeeUsd))),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function toggleClinicPublicCatalog(
  clinicId: string,
  isPublicCatalog: boolean,
): Promise<void> {
  const path = `clinics/${clinicId}`;
  try {
    await updateDoc(doc(db, 'clinics', clinicId), {
      isPublicCatalog,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function deleteClinic(clinicId: string): Promise<void> {
  const path = `clinics/${clinicId}`;
  try {
    await deleteDoc(doc(db, 'clinics', clinicId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

export async function createDoctor(
  uid: string,
  clinic: Clinic,
  input: {
    fullName: string;
    profilePictureUrl?: string;
    direction: string;
    specialtyTitle: string;
    services: string[];
    workingDays: Weekday[];
    shiftStart: string;
    shiftEnd: string;
    breakStart: string;
    breakEnd: string;
    slotDurationMinutes: number;
    room: string;
    bio: string;
  },
): Promise<string> {
  const ref = doc(collection(db, 'doctors'));
  const cleanServices = input.services
    .map((s) => clamp(s, FIELD_LIMITS.serviceMax))
    .filter((s) => s.length >= 2)
    .slice(0, FIELD_LIMITS.maxServices);
  if (cleanServices.length === 0) {
    cleanServices.push('Initial Specialist Consultation');
  }
  try {
    await setDoc(ref, {
      ownerId: uid,
      fullName: clamp(input.fullName, FIELD_LIMITS.nameMax),
      profilePictureUrl: clamp(input.profilePictureUrl || '', FIELD_LIMITS.imageUrlMax),
      direction: clamp(input.direction, FIELD_LIMITS.directionMax),
      specialtyTitle: clamp(input.specialtyTitle, FIELD_LIMITS.specialtyMax),
      services: cleanServices,
      clinicId: clinic.id,
      clinicName: clamp(clinic.name, FIELD_LIMITS.nameMax),
      clinicAddress: clamp(clinic.address, FIELD_LIMITS.addressMax),
      workingDays: input.workingDays.slice(0, 7),
      shiftStart: input.shiftStart,
      shiftEnd: input.shiftEnd,
      breakStart: input.breakStart || '',
      breakEnd: input.breakEnd || '',
      slotDurationMinutes: input.slotDurationMinutes,
      room: clamp(input.room || 'Room 101', FIELD_LIMITS.roomMax),
      bio: clamp(input.bio || '', FIELD_LIMITS.bioMax),
      active: true,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return ref.id;
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `doctors/${ref.id}`);
  }
}

export async function updateDoctorSchedule(
  doctorId: string,
  updates: {
    workingDays: Weekday[];
    shiftStart: string;
    shiftEnd: string;
    breakStart: string;
    breakEnd: string;
    slotDurationMinutes: number;
    active: boolean;
    profilePictureUrl?: string;
    room?: string;
    bio?: string;
  },
): Promise<void> {
  const path = `doctors/${doctorId}`;
  const payload: Record<string, unknown> = {
    workingDays: updates.workingDays.slice(0, 7),
    shiftStart: updates.shiftStart,
    shiftEnd: updates.shiftEnd,
    breakStart: updates.breakStart || '',
    breakEnd: updates.breakEnd || '',
    slotDurationMinutes: updates.slotDurationMinutes,
    active: updates.active,
    updatedAt: serverTimestamp(),
  };

  if (updates.profilePictureUrl !== undefined) {
    payload.profilePictureUrl = clamp(updates.profilePictureUrl, FIELD_LIMITS.imageUrlMax);
  }
  if (updates.room !== undefined) {
    payload.room = clamp(updates.room || 'Room 101', FIELD_LIMITS.roomMax);
  }
  if (updates.bio !== undefined) {
    payload.bio = clamp(updates.bio, FIELD_LIMITS.bioMax);
  }

  try {
    await updateDoc(doc(db, 'doctors', doctorId), payload);
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function createScheduleBlock(
  uid: string,
  input: {
    doctorId: string;
    date: string;
    timeSlot: string;
    reason: string;
  },
): Promise<string> {
  const ref = doc(collection(db, 'scheduleBlocks'));
  try {
    await setDoc(ref, {
      ownerId: uid,
      doctorId: input.doctorId,
      date: input.date,
      timeSlot: clamp(input.timeSlot, 10),
      reason: clamp(input.reason || 'Unavailable', FIELD_LIMITS.reasonMax),
      createdAt: serverTimestamp(),
    });
    return ref.id;
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `scheduleBlocks/${ref.id}`);
  }
}

export async function deleteScheduleBlock(blockId: string): Promise<void> {
  const path = `scheduleBlocks/${blockId}`;
  try {
    await deleteDoc(doc(db, 'scheduleBlocks', blockId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

export async function createPatient(
  uid: string,
  input: {
    customerUid?: string;
    fullName: string;
    phone: string;
    email?: string;
    dateOfBirth?: string;
    gender?: Gender;
    bloodType?: BloodType;
    allergies?: string;
    chronicConditions?: string;
    emergencyContact?: string;
    address?: string;
    notes?: string;
  },
): Promise<{ id: string; mrn: string }> {
  const ref = doc(collection(db, 'patients'));
  const mrn = generateMrn();
  try {
    await setDoc(ref, {
      ownerId: uid,
      customerUid: input.customerUid || uid,
      mrn,
      fullName: clamp(input.fullName, FIELD_LIMITS.nameMax),
      phone: clamp(input.phone, FIELD_LIMITS.phoneMax),
      email: clamp(input.email || '', 200),
      dateOfBirth: clamp(input.dateOfBirth || '', 20),
      gender: input.gender || 'Unspecified',
      bloodType: input.bloodType || 'Unknown',
      allergies: clamp(input.allergies || 'None reported', FIELD_LIMITS.allergiesMax),
      chronicConditions: clamp(input.chronicConditions || 'None reported', FIELD_LIMITS.chronicMax),
      emergencyContact: clamp(input.emergencyContact || '', FIELD_LIMITS.emergencyMax),
      address: clamp(input.address || '', FIELD_LIMITS.addressMax),
      notes: clamp(input.notes || '', FIELD_LIMITS.notesMax),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return { id: ref.id, mrn };
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `patients/${ref.id}`);
  }
}

export async function updatePatient(
  patientId: string,
  input: {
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
    notes?: string;
  },
  isAdminMode = true,
): Promise<void> {
  const path = `patients/${patientId}`;
  try {
    const payload: Record<string, unknown> = {
      fullName: clamp(input.fullName, FIELD_LIMITS.nameMax),
      phone: clamp(input.phone, FIELD_LIMITS.phoneMax),
      email: clamp(input.email, 200),
      dateOfBirth: clamp(input.dateOfBirth, 20),
      gender: input.gender,
      bloodType: input.bloodType,
      allergies: clamp(input.allergies, FIELD_LIMITS.allergiesMax),
      chronicConditions: clamp(input.chronicConditions, FIELD_LIMITS.chronicMax),
      emergencyContact: clamp(input.emergencyContact, FIELD_LIMITS.emergencyMax),
      address: clamp(input.address, FIELD_LIMITS.addressMax),
      updatedAt: serverTimestamp(),
    };
    if (isAdminMode && input.notes !== undefined) {
      payload.notes = clamp(input.notes, FIELD_LIMITS.notesMax);
    }
    await updateDoc(doc(db, 'patients', patientId), payload);
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function importPatientsBatch(
  adminUid: string,
  rows: {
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
  }[],
  existingPatients: Patient[],
  duplicateMode: 'skip' | 'update',
): Promise<{ created: number; updated: number; skipped: number }> {
  const existingByMrn = new Map<string, Patient>();
  existingPatients.forEach((p) => {
    existingByMrn.set(p.mrn.trim().toUpperCase(), p);
  });

  let created = 0;
  let updated = 0;
  let skipped = 0;

  const CHUNK_SIZE = 400;
  let batch = writeBatch(db);
  let opCount = 0;

  const flushBatch = async () => {
    if (opCount === 0) return;
    await batch.commit();
    batch = writeBatch(db);
    opCount = 0;
  };

  try {
    for (const row of rows) {
      const mrnKey = row.mrn.trim().toUpperCase();
      const existing = existingByMrn.get(mrnKey);

      if (existing) {
        if (duplicateMode === 'skip') {
          skipped += 1;
          continue;
        }
        batch.update(doc(db, 'patients', existing.id), {
          fullName: clamp(row.fullName, FIELD_LIMITS.nameMax),
          phone: clamp(row.phone, FIELD_LIMITS.phoneMax),
          email: clamp(row.email, 200),
          dateOfBirth: clamp(row.dateOfBirth, 20),
          gender: row.gender,
          bloodType: row.bloodType,
          allergies: clamp(row.allergies || 'None reported', FIELD_LIMITS.allergiesMax),
          chronicConditions: clamp(
            row.chronicConditions || 'None reported',
            FIELD_LIMITS.chronicMax,
          ),
          emergencyContact: clamp(row.emergencyContact, FIELD_LIMITS.emergencyMax),
          address: clamp(row.address, FIELD_LIMITS.addressMax),
          notes: clamp(row.notes, FIELD_LIMITS.notesMax),
          updatedAt: serverTimestamp(),
        });
        updated += 1;
        opCount += 1;
      } else {
        const ref = doc(collection(db, 'patients'));
        batch.set(ref, {
          ownerId: adminUid,
          customerUid: adminUid,
          mrn: clamp(row.mrn, 32),
          fullName: clamp(row.fullName, FIELD_LIMITS.nameMax),
          phone: clamp(row.phone, FIELD_LIMITS.phoneMax),
          email: clamp(row.email, 200),
          dateOfBirth: clamp(row.dateOfBirth, 20),
          gender: row.gender,
          bloodType: row.bloodType,
          allergies: clamp(row.allergies || 'None reported', FIELD_LIMITS.allergiesMax),
          chronicConditions: clamp(
            row.chronicConditions || 'None reported',
            FIELD_LIMITS.chronicMax,
          ),
          emergencyContact: clamp(row.emergencyContact, FIELD_LIMITS.emergencyMax),
          address: clamp(row.address, FIELD_LIMITS.addressMax),
          notes: clamp(row.notes, FIELD_LIMITS.notesMax),
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        existingByMrn.set(mrnKey, {
          id: ref.id,
          ownerId: adminUid,
          customerUid: adminUid,
          mrn: row.mrn,
          fullName: row.fullName,
          phone: row.phone,
          email: row.email,
          dateOfBirth: row.dateOfBirth,
          gender: row.gender,
          bloodType: row.bloodType,
          allergies: row.allergies,
          chronicConditions: row.chronicConditions,
          emergencyContact: row.emergencyContact,
          address: row.address,
          notes: row.notes,
        });
        created += 1;
        opCount += 1;
      }

      if (opCount >= CHUNK_SIZE) {
        await flushBatch();
      }
    }

    await flushBatch();
    return { created, updated, skipped };
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, 'patients/importBatch');
  }
}

export async function loadPatientVisits(
  patientId: string,
  customerUidFilter?: string,
): Promise<PatientVisit[]> {
  const path = `patients/${patientId}/visits`;
  try {
    const constraints = customerUidFilter
      ? [
          where('customerUid', '==', customerUidFilter),
          orderBy('visitDate', 'desc'),
          limit(30),
        ]
      : [orderBy('visitDate', 'desc'), limit(30)];
    const q = query(collection(db, 'patients', patientId, 'visits'), ...constraints);
    const snap = await getDocs(q);
    return snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<PatientVisit, 'id'>) }));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

export async function addPatientVisit(
  adminUid: string,
  patient: Patient,
  input: {
    appointmentId?: string;
    doctorId: string;
    doctorName: string;
    visitDate: string;
    chiefComplaint: string;
    diagnosis: string;
    prescription: string;
    vitals: string;
    followUpNotes: string;
  },
): Promise<string> {
  const ref = doc(collection(db, 'patients', patient.id, 'visits'));
  try {
    await setDoc(ref, {
      ownerId: adminUid,
      customerUid: patient.customerUid || patient.ownerId,
      patientId: patient.id,
      appointmentId: clamp(input.appointmentId || '', 128),
      doctorId: input.doctorId,
      doctorName: clamp(input.doctorName, FIELD_LIMITS.nameMax),
      visitDate: input.visitDate,
      chiefComplaint: clamp(input.chiefComplaint, FIELD_LIMITS.complaintMax),
      diagnosis: clamp(input.diagnosis, FIELD_LIMITS.diagnosisMax),
      prescription: clamp(input.prescription, FIELD_LIMITS.prescriptionMax),
      vitals: clamp(input.vitals, FIELD_LIMITS.vitalsMax),
      followUpNotes: clamp(input.followUpNotes, FIELD_LIMITS.followUpMax),
      createdAt: serverTimestamp(),
    });
    return ref.id;
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `patients/${patient.id}/visits/${ref.id}`);
  }
}

export async function bookAppointment(
  uid: string,
  params: {
    direction: string;
    serviceName: string;
    doctor: Doctor;
    clinic: Clinic;
    date: string;
    time: string;
    bookedByName: string;
    patientName: string;
    patientDob?: string;
    phone: string;
    isAnotherPerson: boolean;
    commentary: string;
    existingPatient?: Patient | null;
  },
): Promise<{ appointmentId: string; recordNumber: string; patientId: string }> {
  const subEval = evaluateClinicSubscription(params.clinic);
  if (!subEval.canAcceptBookings) {
    throw new Error(
      `${params.clinic.name} is currently on hold due to an unsettled subscription and cannot accept new bookings.`,
    );
  }

  let patientId = params.existingPatient?.id || '';
  const customerUid = params.existingPatient?.customerUid || uid;

  if (!patientId) {
    const created = await createPatient(uid, {
      customerUid: uid,
      fullName: params.patientName,
      phone: params.phone,
      dateOfBirth: params.patientDob || '',
      notes: params.commentary ? `Initial booking note: ${params.commentary}` : '',
    });
    patientId = created.id;
  }

  const apptRef = doc(collection(db, 'appointments'));
  const slotKey = buildSlotKey(params.doctor.id, params.date, params.time);
  const slotRef = doc(db, 'bookedSlots', slotKey);
  const recordNumber = generateRecordNumber();

  try {
    const existingSlotSnap = await getDoc(slotRef);
    const batch = writeBatch(db);

    batch.set(apptRef, {
      ownerId: uid,
      customerUid,
      slotKey,
      recordNumber,
      direction: clamp(params.direction, FIELD_LIMITS.directionMax),
      serviceName: clamp(params.serviceName, FIELD_LIMITS.serviceMax),
      doctorId: params.doctor.id,
      doctorName: clamp(params.doctor.fullName, FIELD_LIMITS.nameMax),
      doctorSpecialty: clamp(params.doctor.specialtyTitle, FIELD_LIMITS.specialtyMax),
      clinicId: params.clinic.id,
      clinicName: clamp(params.clinic.name, FIELD_LIMITS.nameMax),
      clinicAddress: clamp(params.clinic.address, FIELD_LIMITS.addressMax),
      date: params.date,
      time: params.time,
      patientId,
      patientName: clamp(params.patientName, FIELD_LIMITS.nameMax),
      bookedByName: clamp(params.bookedByName, FIELD_LIMITS.nameMax),
      phone: clamp(params.phone, FIELD_LIMITS.phoneMax),
      isAnotherPerson: params.isAnotherPerson,
      commentary: clamp(params.commentary || '', FIELD_LIMITS.commentaryMax),
      status: 'scheduled',
      roomNumber: clamp(params.doctor.room || 'Room 101', FIELD_LIMITS.roomMax),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    if (params.existingPatient && params.existingPatient.phone === 'Not provided') {
      batch.update(doc(db, 'patients', params.existingPatient.id), {
        phone: clamp(params.phone, FIELD_LIMITS.phoneMax),
        updatedAt: serverTimestamp(),
      });
    }

    if (existingSlotSnap.exists()) {
      batch.update(slotRef, {
        status: 'booked',
        appointmentId: apptRef.id,
        customerUid,
        updatedAt: serverTimestamp(),
      });
    } else {
      batch.set(slotRef, {
        doctorId: params.doctor.id,
        date: params.date,
        time: params.time,
        status: 'booked',
        customerUid,
        appointmentId: apptRef.id,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }

    await batch.commit();
    return { appointmentId: apptRef.id, recordNumber, patientId };
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `appointments/${apptRef.id}`);
  }
}

export async function updateAppointmentStatus(
  appointment: Appointment,
  status: AppointmentStatus,
  roomNumber: string,
  commentary: string,
  isAdminMode = true,
): Promise<void> {
  const path = `appointments/${appointment.id}`;
  try {
    const batch = writeBatch(db);
    if (isAdminMode) {
      batch.update(doc(db, 'appointments', appointment.id), {
        status,
        roomNumber: clamp(roomNumber, FIELD_LIMITS.roomMax),
        commentary: clamp(commentary, FIELD_LIMITS.commentaryMax),
        updatedAt: serverTimestamp(),
      });
    } else {
      batch.update(doc(db, 'appointments', appointment.id), {
        status,
        updatedAt: serverTimestamp(),
      });
    }

    if (status === 'cancelled' && appointment.slotKey) {
      const slotRef = doc(db, 'bookedSlots', appointment.slotKey);
      const slotSnap = await getDoc(slotRef);
      if (slotSnap.exists()) {
        batch.update(slotRef, {
          status: 'cancelled',
          updatedAt: serverTimestamp(),
        });
      }
    }

    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function rescheduleAppointment(
  appointment: Appointment,
  updates: {
    date: string;
    time: string;
    doctor: Doctor;
    clinic: Clinic;
  },
): Promise<void> {
  const path = `appointments/${appointment.id}`;
  const newSlotKey = buildSlotKey(updates.doctor.id, updates.date, updates.time);
  try {
    const newSlotRef = doc(db, 'bookedSlots', newSlotKey);
    const newSlotSnap = await getDoc(newSlotRef);
    const batch = writeBatch(db);

    if (appointment.slotKey && appointment.slotKey !== newSlotKey) {
      const oldSlotRef = doc(db, 'bookedSlots', appointment.slotKey);
      const oldSlotSnap = await getDoc(oldSlotRef);
      if (oldSlotSnap.exists()) {
        batch.update(oldSlotRef, {
          status: 'cancelled',
          updatedAt: serverTimestamp(),
        });
      }
    }

    if (newSlotSnap.exists()) {
      batch.update(newSlotRef, {
        status: 'booked',
        appointmentId: appointment.id,
        customerUid: appointment.customerUid,
        updatedAt: serverTimestamp(),
      });
    } else {
      batch.set(newSlotRef, {
        doctorId: updates.doctor.id,
        date: updates.date,
        time: updates.time,
        status: 'booked',
        customerUid: appointment.customerUid,
        appointmentId: appointment.id,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }

    batch.update(doc(db, 'appointments', appointment.id), {
      slotKey: newSlotKey,
      date: updates.date,
      time: updates.time,
      doctorId: updates.doctor.id,
      doctorName: clamp(updates.doctor.fullName, FIELD_LIMITS.nameMax),
      doctorSpecialty: clamp(updates.doctor.specialtyTitle, FIELD_LIMITS.specialtyMax),
      clinicId: updates.clinic.id,
      clinicName: clamp(updates.clinic.name, FIELD_LIMITS.nameMax),
      clinicAddress: clamp(updates.clinic.address, FIELD_LIMITS.addressMax),
      updatedAt: serverTimestamp(),
    });

    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function seedStarterClinic(uid: string): Promise<void> {
  try {
    const existingCheck = await getDocs(
      query(collection(db, 'clinics'), limit(1)),
    );
    if (!existingCheck.empty) return;

    const todayIso = formatIsoDate(new Date());
    const monthlyNext = addMonthsIso(todayIso, 1);
    const annualNext = addMonthsIso(todayIso, 12);

    // Batch 1: Clinics
    const clinicBatch = writeBatch(db);
    const c1 = doc(collection(db, 'clinics'));
    const c2 = doc(collection(db, 'clinics'));
    const c3 = doc(collection(db, 'clinics'));

    const clinicsData = [
      {
        ref: c1,
        name: 'Central Medical Pavilion',
        address: 'Tarasa Shevchenka Blvd 48, Kyiv',
        city: 'Kyiv',
        locationLabel: 'Shevchenkivskyi District · Downtown Pavilion',
        latitude: 50.4455,
        longitude: 30.4998,
        phone: '+380 44 234 8910',
        hours: 'Mon–Sat · 08:30–18:30',
        coverPhotoUrl: '/media/clinic-central-cover.svg',
        clinicPhotoUrl: '/media/clinic-central-photo.svg',
        subscriptionPlan: 'annual' as SubscriptionPlan,
        nextBillingDate: annualNext,
      },
      {
        ref: c2,
        name: 'Northside Diagnostic Center',
        address: '410 Meridian Ave, Suite 200, Chicago',
        city: 'Northside',
        locationLabel: 'Lincoln Park · Diagnostic Campus',
        latitude: 41.9214,
        longitude: -87.6513,
        phone: '+1 (555) 289-4100',
        hours: 'Mon–Fri · 08:00–17:30',
        coverPhotoUrl: '/media/clinic-northside-cover.svg',
        clinicPhotoUrl: '/media/clinic-northside-photo.svg',
        subscriptionPlan: 'monthly' as SubscriptionPlan,
        nextBillingDate: monthlyNext,
      },
      {
        ref: c3,
        name: 'Harborview Family Wing',
        address: '88 Seaport Blvd, Floor 3, Boston',
        city: 'Harborview',
        locationLabel: 'Seaport District · Waterfront Clinic',
        latitude: 42.3519,
        longitude: -71.0446,
        phone: '+1 (555) 394-7712',
        hours: 'Mon–Sat · 09:00–17:00',
        coverPhotoUrl: '/media/clinic-harborview-cover.svg',
        clinicPhotoUrl: '/media/clinic-harborview-photo.svg',
        subscriptionPlan: 'monthly' as SubscriptionPlan,
        nextBillingDate: monthlyNext,
      },
    ];

    for (const c of clinicsData) {
      clinicBatch.set(c.ref, {
        ownerId: uid,
        isPublicCatalog: true,
        name: c.name,
        address: c.address,
        city: c.city,
        locationLabel: c.locationLabel,
        placeId: '',
        latitude: c.latitude,
        longitude: c.longitude,
        hasCoordinates: true,
        phone: c.phone,
        hours: c.hours,
        coverPhotoUrl: c.coverPhotoUrl,
        clinicPhotoUrl: c.clinicPhotoUrl,
        subscriptionPlan: c.subscriptionPlan,
        subscriptionStatus: 'active',
        billingCycleAnchor: todayIso,
        nextBillingDate: c.nextBillingDate,
        paymentFailedAt: '',
        gracePeriodEndsAt: '',
        lastPaymentDate: todayIso,
        lastPaymentStatus: 'paid',
        monthlyFeeUsd: DEFAULT_MONTHLY_FEE_USD,
        annualFeeUsd: DEFAULT_ANNUAL_FEE_USD,
        holdReason: '',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
    await clinicBatch.commit();

    // Batch 2: Doctors & Sample Patients
    const staffBatch = writeBatch(db);
    const d1 = doc(collection(db, 'doctors'));
    const d2 = doc(collection(db, 'doctors'));
    const d3 = doc(collection(db, 'doctors'));
    const d4 = doc(collection(db, 'doctors'));
    const d5 = doc(collection(db, 'doctors'));
    const d6 = doc(collection(db, 'doctors'));

    const doctorsData = [
      {
        ref: d1,
        fullName: 'Shevchenko Elena Nikolaevna',
        profilePictureUrl: '/media/doctor-elena.svg',
        direction: 'Dermatology',
        specialtyTitle: 'dermatologist',
        services: [
          'Comprehensive Skin Consultation',
          'Digital Dermatoscopy Screening',
          'Acne & Rosacea Therapy Plan',
        ],
        clinicId: c1.id,
        clinicName: clinicsData[0].name,
        clinicAddress: clinicsData[0].address,
        workingDays: ['Mon', 'Tue', 'Wed', 'Thu', 'Fri'] as Weekday[],
        shiftStart: '09:00',
        shiftEnd: '17:00',
        breakStart: '12:30',
        breakEnd: '13:00',
        slotDurationMinutes: 30,
        room: 'Suite 204',
        bio: 'Senior clinical dermatologist specializing in preventive dermatoscopy and inflammatory skin care.',
      },
      {
        ref: d2,
        fullName: 'Dr. Marcus Vance',
        profilePictureUrl: '/media/doctor-marcus.svg',
        direction: 'Cardiology',
        specialtyTitle: 'cardiologist',
        services: [
          'Cardiology Consultation & ECG',
          'Echocardiogram Assessment',
          'Hypertension Management Review',
        ],
        clinicId: c1.id,
        clinicName: clinicsData[0].name,
        clinicAddress: clinicsData[0].address,
        workingDays: ['Mon', 'Tue', 'Wed', 'Thu', 'Sat'] as Weekday[],
        shiftStart: '08:30',
        shiftEnd: '16:30',
        breakStart: '12:00',
        breakEnd: '13:00',
        slotDurationMinutes: 30,
        room: 'Suite 108',
        bio: 'Non-invasive cardiology lead focused on preventive vascular diagnostics and cardiac rehabilitation.',
      },
      {
        ref: d3,
        fullName: 'Dr. Nadia Kovalenko',
        profilePictureUrl: '/media/doctor-nadia.svg',
        direction: 'Pediatrics',
        specialtyTitle: 'pediatrician',
        services: [
          'Well-Child Developmental Checkup',
          'Acute Pediatric Consultation',
          'Immunization & Travel Counseling',
        ],
        clinicId: c3.id,
        clinicName: clinicsData[2].name,
        clinicAddress: clinicsData[2].address,
        workingDays: ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'] as Weekday[],
        shiftStart: '09:00',
        shiftEnd: '17:00',
        breakStart: '13:00',
        breakEnd: '13:30',
        slotDurationMinutes: 30,
        room: 'Room 302',
        bio: 'Board-certified pediatrician providing longitudinal child wellness and family preventive care.',
      },
      {
        ref: d4,
        fullName: 'Dr. David Okafor',
        profilePictureUrl: '/media/doctor-david.svg',
        direction: 'Orthopedics',
        specialtyTitle: 'orthopedic surgeon',
        services: [
          'Joint & Spine Evaluation',
          'Sports Injury Rehabilitation',
          'Post-Operative Mobility Follow-Up',
        ],
        clinicId: c2.id,
        clinicName: clinicsData[1].name,
        clinicAddress: clinicsData[1].address,
        workingDays: ['Tue', 'Wed', 'Thu', 'Fri'] as Weekday[],
        shiftStart: '08:00',
        shiftEnd: '16:00',
        breakStart: '12:00',
        breakEnd: '12:45',
        slotDurationMinutes: 45,
        room: 'Suite 215',
        bio: 'Sports medicine and musculoskeletal specialist treating joint preservation and recovery.',
      },
      {
        ref: d5,
        fullName: 'Dr. Claire Moreau',
        profilePictureUrl: '/media/doctor-claire.svg',
        direction: 'Neurology',
        specialtyTitle: 'neurologist',
        services: [
          'Migraine & Headache Assessment',
          'Neurological Baseline Exam',
          'Sleep & Nerve Conduction Review',
        ],
        clinicId: c2.id,
        clinicName: clinicsData[1].name,
        clinicAddress: clinicsData[1].address,
        workingDays: ['Mon', 'Wed', 'Fri'] as Weekday[],
        shiftStart: '09:00',
        shiftEnd: '17:00',
        breakStart: '12:30',
        breakEnd: '13:00',
        slotDurationMinutes: 30,
        room: 'Suite 209',
        bio: 'Clinical neurologist specializing in headache disorders, peripheral neuropathy, and cognitive care.',
      },
      {
        ref: d6,
        fullName: 'Dr. Hannah Lindqvist',
        profilePictureUrl: '/media/doctor-hannah.svg',
        direction: 'General Practice',
        specialtyTitle: 'family physician',
        services: [
          'Annual Preventive Physical',
          'Same-Day Primary Care Visit',
          'Chronic Care & Lab Review',
        ],
        clinicId: c3.id,
        clinicName: clinicsData[2].name,
        clinicAddress: clinicsData[2].address,
        workingDays: ['Mon', 'Tue', 'Wed', 'Thu', 'Fri'] as Weekday[],
        shiftStart: '09:00',
        shiftEnd: '17:30',
        breakStart: '13:00',
        breakEnd: '13:30',
        slotDurationMinutes: 20,
        room: 'Room 305',
        bio: 'Primary care physician coordinating preventive screenings, lab panels, and holistic family care.',
      },
    ];

    for (const d of doctorsData) {
      staffBatch.set(d.ref, {
        ownerId: uid,
        fullName: d.fullName,
        profilePictureUrl: d.profilePictureUrl,
        direction: d.direction,
        specialtyTitle: d.specialtyTitle,
        services: d.services,
        clinicId: d.clinicId,
        clinicName: d.clinicName,
        clinicAddress: d.clinicAddress,
        workingDays: d.workingDays,
        shiftStart: d.shiftStart,
        shiftEnd: d.shiftEnd,
        breakStart: d.breakStart,
        breakEnd: d.breakEnd,
        slotDurationMinutes: d.slotDurationMinutes,
        room: d.room,
        bio: d.bio,
        active: true,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }

    const p1 = doc(collection(db, 'patients'));
    const p2 = doc(collection(db, 'patients'));
    const p3 = doc(collection(db, 'patients'));
    const p4 = doc(collection(db, 'patients'));

    const patientsData = [
      {
        ref: p1,
        mrn: 'MRN-10482',
        fullName: 'Sophia Bennett',
        phone: '+380 67 512 4091',
        email: 'sophia.bennett@example.com',
        dateOfBirth: '1991-04-18',
        gender: 'Female',
        bloodType: 'A+',
        allergies: 'Penicillin (rash)',
        chronicConditions: 'Mild atopic dermatitis',
        emergencyContact: 'Liam Bennett · +380 67 512 4092',
        address: '19 Tarasivska St, Apt 14',
        notes: 'Prefers morning dermatology follow-ups.',
      },
      {
        ref: p2,
        mrn: 'MRN-10483',
        fullName: 'Arthur Pendelton',
        phone: '+1 (555) 402-9811',
        email: 'arthur.p@example.com',
        dateOfBirth: '1968-11-03',
        gender: 'Male',
        bloodType: 'O+',
        allergies: 'None reported',
        chronicConditions: 'Essential hypertension (managed)',
        emergencyContact: 'Margaret Pendelton · +1 (555) 402-9812',
        address: '742 Oakridge Lane',
        notes: 'Quarterly blood pressure and ECG check.',
      },
      {
        ref: p3,
        mrn: 'MRN-10484',
        fullName: 'Maya Lin-Torres',
        phone: '+1 (555) 619-2204',
        email: 'maya.lintorres@example.com',
        dateOfBirth: '1986-07-29',
        gender: 'Female',
        bloodType: 'B+',
        allergies: 'Sulfa medications',
        chronicConditions: 'Episodic migraine',
        emergencyContact: 'Carlos Torres · +1 (555) 619-2205',
        address: '215 Harbor View Rd',
        notes: 'Responds well to preventive magnesium regimen.',
      },
      {
        ref: p4,
        mrn: 'MRN-10485',
        fullName: 'Oliver Kowalski',
        phone: '+1 (555) 738-1190',
        email: 'oliver.k@example.com',
        dateOfBirth: '2018-02-12',
        gender: 'Male',
        bloodType: 'AB+',
        allergies: 'Peanut sensitivity',
        chronicConditions: 'None reported',
        emergencyContact: 'Anna Kowalski (Mother) · +1 (555) 738-1190',
        address: '514 Maple Court',
        notes: 'Pediatric wellness chart; guardian Anna Kowalski.',
      },
    ];

    for (const p of patientsData) {
      staffBatch.set(p.ref, {
        ownerId: uid,
        customerUid: uid,
        mrn: p.mrn,
        fullName: p.fullName,
        phone: p.phone,
        email: p.email,
        dateOfBirth: p.dateOfBirth,
        gender: p.gender,
        bloodType: p.bloodType,
        allergies: p.allergies,
        chronicConditions: p.chronicConditions,
        emergencyContact: p.emergencyContact,
        address: p.address,
        notes: p.notes,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }

    await staffBatch.commit();

    // Batch 3: Sample Appointments, BookedSlots, & Clinical Visit Notes
    const activityBatch = writeBatch(db);
    const today = new Date();
    const tomorrow = new Date(today);
    tomorrow.setDate(today.getDate() + 1);
    const tomorrowIso = formatIsoDate(tomorrow);

    const a1 = doc(collection(db, 'appointments'));
    const s1Key = buildSlotKey(d1.id, todayIso, '14:00');
    activityBatch.set(doc(db, 'bookedSlots', s1Key), {
      doctorId: d1.id,
      date: todayIso,
      time: '14:00',
      status: 'booked',
      customerUid: uid,
      appointmentId: a1.id,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    activityBatch.set(a1, {
      ownerId: uid,
      customerUid: uid,
      slotKey: s1Key,
      recordNumber: '16 108 04',
      direction: doctorsData[0].direction,
      serviceName: doctorsData[0].services[0],
      doctorId: d1.id,
      doctorName: doctorsData[0].fullName,
      doctorSpecialty: doctorsData[0].specialtyTitle,
      clinicId: c1.id,
      clinicName: clinicsData[0].name,
      clinicAddress: clinicsData[0].address,
      date: todayIso,
      time: '14:00',
      patientId: p1.id,
      patientName: patientsData[0].fullName,
      bookedByName: patientsData[0].fullName,
      phone: patientsData[0].phone,
      isAnotherPerson: false,
      commentary: 'Annual mole mapping & seasonal skin dryness check.',
      status: 'scheduled',
      roomNumber: doctorsData[0].room,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    const a2 = doc(collection(db, 'appointments'));
    const s2Key = buildSlotKey(d2.id, todayIso, '10:30');
    activityBatch.set(doc(db, 'bookedSlots', s2Key), {
      doctorId: d2.id,
      date: todayIso,
      time: '10:30',
      status: 'booked',
      customerUid: uid,
      appointmentId: a2.id,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    activityBatch.set(a2, {
      ownerId: uid,
      customerUid: uid,
      slotKey: s2Key,
      recordNumber: '16 108 09',
      direction: doctorsData[1].direction,
      serviceName: doctorsData[1].services[0],
      doctorId: d2.id,
      doctorName: doctorsData[1].fullName,
      doctorSpecialty: doctorsData[1].specialtyTitle,
      clinicId: c1.id,
      clinicName: clinicsData[0].name,
      clinicAddress: clinicsData[0].address,
      date: todayIso,
      time: '10:30',
      patientId: p2.id,
      patientName: patientsData[1].fullName,
      bookedByName: patientsData[1].fullName,
      phone: patientsData[1].phone,
      isAnotherPerson: false,
      commentary: 'Routine 12-lead ECG and medication titration check.',
      status: 'checked_in',
      roomNumber: doctorsData[1].room,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    const a3 = doc(collection(db, 'appointments'));
    const s3Key = buildSlotKey(d3.id, tomorrowIso, '11:00');
    activityBatch.set(doc(db, 'bookedSlots', s3Key), {
      doctorId: d3.id,
      date: tomorrowIso,
      time: '11:00',
      status: 'booked',
      customerUid: uid,
      appointmentId: a3.id,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    activityBatch.set(a3, {
      ownerId: uid,
      customerUid: uid,
      slotKey: s3Key,
      recordNumber: '16 108 15',
      direction: doctorsData[2].direction,
      serviceName: doctorsData[2].services[0],
      doctorId: d3.id,
      doctorName: doctorsData[2].fullName,
      doctorSpecialty: doctorsData[2].specialtyTitle,
      clinicId: c3.id,
      clinicName: clinicsData[2].name,
      clinicAddress: clinicsData[2].address,
      date: tomorrowIso,
      time: '11:00',
      patientId: p4.id,
      patientName: patientsData[3].fullName,
      bookedByName: 'Anna Kowalski',
      phone: patientsData[3].phone,
      isAnotherPerson: true,
      commentary: 'School physical form and annual growth assessment.',
      status: 'scheduled',
      roomNumber: doctorsData[2].room,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    const v1 = doc(collection(db, 'patients', p1.id, 'visits'));
    activityBatch.set(v1, {
      ownerId: uid,
      customerUid: uid,
      patientId: p1.id,
      appointmentId: '',
      doctorId: d1.id,
      doctorName: doctorsData[0].fullName,
      visitDate: '2026-09-14',
      chiefComplaint: 'Dry patches on forearms during seasonal transition',
      diagnosis: 'Mild xerosis cutis / atopic flare',
      prescription: 'Ceramide barrier emollient BID; mild soap-free cleanser',
      vitals: 'BP 116/74 · HR 68 · Temp 36.6°C',
      followUpNotes: 'Re-evaluate in 3 months or if flare worsens.',
      createdAt: serverTimestamp(),
    });

    const v2 = doc(collection(db, 'patients', p2.id, 'visits'));
    activityBatch.set(v2, {
      ownerId: uid,
      customerUid: uid,
      patientId: p2.id,
      appointmentId: '',
      doctorId: d2.id,
      doctorName: doctorsData[1].fullName,
      visitDate: '2026-10-22',
      chiefComplaint: 'Quarterly hypertension & ECG follow-up',
      diagnosis: 'Controlled essential hypertension, normal sinus rhythm',
      prescription: 'Continue Lisinopril 10mg daily; home BP log',
      vitals: 'BP 126/80 · HR 71 · SpO2 99%',
      followUpNotes: 'Repeat lipid panel and ECG at next quarterly visit.',
      createdAt: serverTimestamp(),
    });

    await activityBatch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, 'seedStarterClinic');
  }
}
