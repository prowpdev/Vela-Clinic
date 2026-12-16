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
  FIELD_LIMITS,
  type Appointment,
  type AppointmentStatus,
  type BloodType,
  type Clinic,
  type Doctor,
  type Gender,
  type Patient,
  type PatientVisit,
  type Weekday,
} from '../types/clinic';
import { formatIsoDate, generateMrn, generateRecordNumber } from '../utils/schedule';

function clamp(value: string, max: number, fallback = ''): string {
  const clean = (value ?? fallback).trim();
  return clean.slice(0, max);
}

export async function ensureUserProfile(user: User): Promise<void> {
  const path = `users/${user.uid}`;
  try {
    const ref = doc(db, 'users', user.uid);
    const snap = await getDoc(ref);
    if (!snap.exists()) {
      await setDoc(ref, {
        uid: user.uid,
        displayName: clamp(user.displayName || user.email?.split('@')[0] || 'Clinic Staff', FIELD_LIMITS.nameMax),
        email: clamp(user.email || 'staff@velaclinic.local', 200),
        role: 'staff',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

export async function createClinic(
  uid: string,
  input: {
    name: string;
    address: string;
    city: string;
    phone: string;
    hours: string;
  },
): Promise<string> {
  const ref = doc(collection(db, 'clinics'));
  try {
    await setDoc(ref, {
      ownerId: uid,
      name: clamp(input.name, FIELD_LIMITS.nameMax),
      address: clamp(input.address, FIELD_LIMITS.addressMax),
      city: clamp(input.city, FIELD_LIMITS.cityMax),
      phone: clamp(input.phone, FIELD_LIMITS.phoneMax),
      hours: clamp(input.hours, FIELD_LIMITS.hoursMax),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return ref.id;
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `clinics/${ref.id}`);
  }
}

export async function createDoctor(
  uid: string,
  clinic: Clinic,
  input: {
    fullName: string;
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
  },
): Promise<void> {
  const path = `doctors/${doctorId}`;
  try {
    await updateDoc(doc(db, 'doctors', doctorId), {
      workingDays: updates.workingDays.slice(0, 7),
      shiftStart: updates.shiftStart,
      shiftEnd: updates.shiftEnd,
      breakStart: updates.breakStart || '',
      breakEnd: updates.breakEnd || '',
      slotDurationMinutes: updates.slotDurationMinutes,
      active: updates.active,
      updatedAt: serverTimestamp(),
    });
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
    notes: string;
  },
): Promise<void> {
  const path = `patients/${patientId}`;
  try {
    await updateDoc(doc(db, 'patients', patientId), {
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
      notes: clamp(input.notes, FIELD_LIMITS.notesMax),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function loadPatientVisits(
  uid: string,
  patientId: string,
): Promise<PatientVisit[]> {
  const path = `patients/${patientId}/visits`;
  try {
    const q = query(
      collection(db, 'patients', patientId, 'visits'),
      where('ownerId', '==', uid),
      orderBy('visitDate', 'desc'),
      limit(30),
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<PatientVisit, 'id'>) }));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

export async function addPatientVisit(
  uid: string,
  patientId: string,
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
  const ref = doc(collection(db, 'patients', patientId, 'visits'));
  try {
    await setDoc(ref, {
      ownerId: uid,
      patientId,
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
    handleFirestoreError(err, OperationType.CREATE, `patients/${patientId}/visits/${ref.id}`);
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
  let patientId = params.existingPatient?.id || '';

  if (!patientId) {
    const created = await createPatient(uid, {
      fullName: params.patientName,
      phone: params.phone,
      dateOfBirth: params.patientDob || '',
      notes: params.commentary ? `Initial booking note: ${params.commentary}` : '',
    });
    patientId = created.id;
  }

  const apptRef = doc(collection(db, 'appointments'));
  const recordNumber = generateRecordNumber();

  try {
    await setDoc(apptRef, {
      ownerId: uid,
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
    return { appointmentId: apptRef.id, recordNumber, patientId };
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `appointments/${apptRef.id}`);
  }
}

export async function updateAppointmentStatus(
  appointmentId: string,
  status: AppointmentStatus,
  roomNumber: string,
  commentary: string,
): Promise<void> {
  const path = `appointments/${appointmentId}`;
  try {
    await updateDoc(doc(db, 'appointments', appointmentId), {
      status,
      roomNumber: clamp(roomNumber, FIELD_LIMITS.roomMax),
      commentary: clamp(commentary, FIELD_LIMITS.commentaryMax),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function rescheduleAppointment(
  appointmentId: string,
  updates: {
    date: string;
    time: string;
    doctor: Doctor;
    clinic: Clinic;
  },
): Promise<void> {
  const path = `appointments/${appointmentId}`;
  try {
    await updateDoc(doc(db, 'appointments', appointmentId), {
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
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function seedStarterClinic(uid: string): Promise<void> {
  try {
    const existingCheck = await getDocs(
      query(collection(db, 'clinics'), where('ownerId', '==', uid), limit(1)),
    );
    if (!existingCheck.empty) return;

    // Batch 1: Clinics
    const clinicBatch = writeBatch(db);
    const c1 = doc(collection(db, 'clinics'));
    const c2 = doc(collection(db, 'clinics'));
    const c3 = doc(collection(db, 'clinics'));

    const clinicsData = [
      {
        ref: c1,
        name: 'Central Medical Pavilion',
        address: 'Kyiv, st. Shevchenka 48',
        city: 'Kyiv',
        phone: '+380 44 234 8910',
        hours: 'Mon–Sat · 08:30–18:30',
      },
      {
        ref: c2,
        name: 'Northside Diagnostic Center',
        address: '410 Meridian Ave, Suite 200',
        city: 'Northside',
        phone: '+1 (555) 289-4100',
        hours: 'Mon–Fri · 08:00–17:30',
      },
      {
        ref: c3,
        name: 'Harborview Family Wing',
        address: '88 Waterfront Blvd, Floor 3',
        city: 'Harborview',
        phone: '+1 (555) 394-7712',
        hours: 'Mon–Sat · 09:00–17:00',
      },
    ];

    for (const c of clinicsData) {
      clinicBatch.set(c.ref, {
        ownerId: uid,
        name: c.name,
        address: c.address,
        city: c.city,
        phone: c.phone,
        hours: c.hours,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
    await clinicBatch.commit();

    // Batch 2: Doctors & Patients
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

    // Batch 3: Sample Appointments & Clinical Visit Notes
    const activityBatch = writeBatch(db);
    const today = new Date();
    const todayIso = formatIsoDate(today);
    const tomorrow = new Date(today);
    tomorrow.setDate(today.getDate() + 1);
    const tomorrowIso = formatIsoDate(tomorrow);

    const a1 = doc(collection(db, 'appointments'));
    activityBatch.set(a1, {
      ownerId: uid,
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
    activityBatch.set(a2, {
      ownerId: uid,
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
    activityBatch.set(a3, {
      ownerId: uid,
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
