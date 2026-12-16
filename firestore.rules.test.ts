/**
 * Payload-First Security TDD specification checks for Vela Clinic Firestore rules.
 * Mirrors the validation constraints enforced in firestore.rules and firebase-blueprint.json.
 */

export interface DirtyDozenCase {
  id: number;
  collection: string;
  attack: string;
  payload: Record<string, unknown>;
  expectedOutcome: 'PERMISSION_DENIED';
  enforcedByRule: string;
}

export const DIRTY_DOZEN_PAYLOADS: DirtyDozenCase[] = [
  {
    id: 1,
    collection: 'users',
    attack: 'Self-assigned admin role on user profile creation',
    payload: {
      uid: 'attacker_uid',
      displayName: 'Mallory',
      email: 'mallory@example.com',
      role: 'admin',
    },
    expectedOutcome: 'PERMISSION_DENIED',
    enforcedByRule: "data.role == 'staff'",
  },
  {
    id: 2,
    collection: 'patients',
    attack: 'Shadow field injection (isVerified: true)',
    payload: {
      ownerId: 'user_1',
      mrn: 'MRN-1001',
      fullName: 'Jane Doe',
      phone: '+1 555 0100',
      email: 'jane@example.com',
      dateOfBirth: '1990-05-12',
      gender: 'Female',
      bloodType: 'O+',
      allergies: 'None',
      chronicConditions: 'None',
      emergencyContact: 'John Doe',
      address: '100 Main St',
      notes: '',
      isVerified: true,
    },
    expectedOutcome: 'PERMISSION_DENIED',
    enforcedByRule: 'data.keys().hasOnly([...])',
  },
  {
    id: 3,
    collection: 'patients',
    attack: 'Cross-tenant PII read by non-owner',
    payload: { requestedOwnerId: 'victim_uid', callerUid: 'attacker_uid' },
    expectedOutcome: 'PERMISSION_DENIED',
    enforcedByRule: 'isClinicMemberOrAdmin(existing().ownerId)',
  },
  {
    id: 4,
    collection: 'appointments',
    attack: 'Unverified email token attempting write',
    payload: { emailVerified: false, status: 'scheduled' },
    expectedOutcome: 'PERMISSION_DENIED',
    enforcedByRule: 'isEmailVerified()',
  },
  {
    id: 5,
    collection: 'appointments',
    attack: 'Identity spoofing via forged ownerId',
    payload: { ownerId: 'victim_uid', callerUid: 'attacker_uid' },
    expectedOutcome: 'PERMISSION_DENIED',
    enforcedByRule: 'incoming().ownerId == request.auth.uid',
  },
  {
    id: 6,
    collection: 'appointments',
    attack: 'Backdated client-supplied createdAt timestamp',
    payload: { createdAt: '2020-01-01T00:00:00Z' },
    expectedOutcome: 'PERMISSION_DENIED',
    enforcedByRule: 'incoming().createdAt == request.time',
  },
  {
    id: 7,
    collection: 'appointments',
    attack: 'Reopening a completed appointment after terminal state lock',
    payload: { existingStatus: 'completed', nextStatus: 'scheduled' },
    expectedOutcome: 'PERMISSION_DENIED',
    enforcedByRule: "existing().status in ['scheduled', 'checked_in']",
  },
  {
    id: 8,
    collection: 'appointments',
    attack: 'Mutating immutable recordNumber during status update',
    payload: { status: 'checked_in', recordNumber: '99 999 99' },
    expectedOutcome: 'PERMISSION_DENIED',
    enforcedByRule: "affectedKeys().hasOnly(['status', 'roomNumber', 'commentary', 'updatedAt'])",
  },
  {
    id: 9,
    collection: 'doctors',
    attack: 'Document ID poisoning with path traversal characters',
    payload: { documentId: '../admin_override_' + 'a'.repeat(140) },
    expectedOutcome: 'PERMISSION_DENIED',
    enforcedByRule: 'isValidId(doctorId)',
  },
  {
    id: 10,
    collection: 'doctors',
    attack: 'Unbounded services list (>10) and invalid weekday enum',
    payload: {
      services: Array.from({ length: 15 }, (_, i) => `Service ${i}`),
      workingDays: ['Funday'],
    },
    expectedOutcome: 'PERMISSION_DENIED',
    enforcedByRule: "data.services.size() <= 10 && data.workingDays.hasOnly(['Mon','Tue','Wed','Thu','Fri','Sat','Sun'])",
  },
  {
    id: 11,
    collection: 'doctors',
    attack: 'Orphaned doctor referencing non-existent clinicId',
    payload: { clinicId: 'non_existent_clinic' },
    expectedOutcome: 'PERMISSION_DENIED',
    enforcedByRule: 'existsAfter(/databases/$(database)/documents/clinics/$(incoming().clinicId))',
  },
  {
    id: 12,
    collection: 'patients/visits',
    attack: 'Writing clinical note to another tenant patient subcollection',
    payload: { parentOwnerId: 'victim_uid', callerUid: 'attacker_uid' },
    expectedOutcome: 'PERMISSION_DENIED',
    enforcedByRule: 'get(/databases/$(database)/documents/patients/$(patientId)).data.ownerId == request.auth.uid',
  },
];
