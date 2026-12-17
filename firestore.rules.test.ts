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
    attack: 'Self-assigned admin or super_admin role on user profile creation without /admins/{uid}',
    payload: {
      uid: 'attacker_uid',
      displayName: 'Mallory',
      email: 'mallory@example.com',
      role: 'super_admin',
    },
    expectedOutcome: 'PERMISSION_DENIED',
    enforcedByRule: "incoming().role == 'customer' || existsAfter(/databases/$(database)/documents/admins/$(userId))",
  },
  {
    id: 2,
    collection: 'patients',
    attack: 'Shadow field injection (isVerified: true)',
    payload: {
      ownerId: 'user_1',
      customerUid: 'user_1',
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
    attack: 'Cross-tenant PII read by non-owner customer',
    payload: { requestedCustomerUid: 'victim_uid', callerUid: 'attacker_uid' },
    expectedOutcome: 'PERMISSION_DENIED',
    enforcedByRule: 'isAdmin() || (isSignedIn() && existing().customerUid == request.auth.uid)',
  },
  {
    id: 4,
    collection: 'appointments',
    attack: 'Booking an appointment at a clinic put on hold for unpaid subscription',
    payload: {
      clinicId: 'clinic_on_hold',
      clinicSubscriptionStatus: 'on_hold',
      status: 'scheduled',
    },
    expectedOutcome: 'PERMISSION_DENIED',
    enforcedByRule: "getAfter(/databases/$(database)/documents/clinics/$(incoming().clinicId)).data.subscriptionStatus != 'on_hold'",
  },
  {
    id: 5,
    collection: 'appointments',
    attack: 'Identity spoofing via forged customerUid',
    payload: { customerUid: 'victim_uid', callerUid: 'attacker_uid' },
    expectedOutcome: 'PERMISSION_DENIED',
    enforcedByRule: 'isAdmin() || (incoming().ownerId == request.auth.uid && incoming().customerUid == request.auth.uid)',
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
    attack: 'Reopening a completed appointment after terminal state lock as customer',
    payload: { existingStatus: 'completed', nextStatus: 'scheduled' },
    expectedOutcome: 'PERMISSION_DENIED',
    enforcedByRule: "existing().status == 'scheduled' && incoming().status == 'cancelled'",
  },
  {
    id: 8,
    collection: 'appointments',
    attack: 'Mutating immutable recordNumber or patientId during status update',
    payload: { status: 'checked_in', recordNumber: '99 999 99' },
    expectedOutcome: 'PERMISSION_DENIED',
    enforcedByRule: 'incoming().recordNumber == existing().recordNumber && incoming().patientId == existing().patientId',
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
    attack: 'Oversized profilePictureUrl (>80,000 chars) and invalid weekday enum',
    payload: {
      profilePictureUrl: 'data:image/jpeg;base64,' + 'A'.repeat(85000),
      workingDays: ['Funday'],
    },
    expectedOutcome: 'PERMISSION_DENIED',
    enforcedByRule: "data.profilePictureUrl.size() <= 80000 && data.workingDays.hasOnly(['Mon','Tue','Wed','Thu','Fri','Sat','Sun'])",
  },
  {
    id: 11,
    collection: 'clinics',
    attack: 'Regular admin attempting to delete a clinic or change monthlyFeeUsd',
    payload: { callerRole: 'admin', monthlyFeeUsd: 0 },
    expectedOutcome: 'PERMISSION_DENIED',
    enforcedByRule: "isSuperAdmin() || !incoming().diff(existing()).affectedKeys().hasAny(['monthlyFeeUsd', 'annualFeeUsd'])",
  },
  {
    id: 12,
    collection: 'admins',
    attack: 'Regular admin attempting to promote self to super_admin or revoke another admin',
    payload: { callerRole: 'admin', role: 'super_admin' },
    expectedOutcome: 'PERMISSION_DENIED',
    enforcedByRule: 'isSuperAdmin()',
  },
];
