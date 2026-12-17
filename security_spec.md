# Security Specification & Payload-First TDD (`Vela Clinic`)

## 1. Data Invariants

1. **Workspace & PII Ownership**: Every clinic, doctor, schedule block, patient record, patient visit note, and appointment carries an immutable `ownerId` bound to `request.auth.uid` on creation. Non-admin users can never `get`, `list`, `create`, `update`, or `delete` records owned by another user.
2. **Email Verification Gate**: All writes require `request.auth != null && request.auth.token.email_verified == true`.
3. **Referential Integrity**:
   - A `doctor` cannot be created without a valid existing (or same-batch) `clinicId`.
   - A `scheduleBlock` cannot be created without a valid existing `doctorId`.
   - An `appointment` cannot be created without valid existing (or same-batch) `doctorId`, `clinicId`, `patientId`, and `bookedSlots/{slotKey}`, and must enter with `status == 'scheduled'`.
   - **Clinic Subscription Hold Lock**: An `appointment` cannot be created when the target clinic has `subscriptionStatus == 'on_hold'`.
   - A `patient/visits/{visitId}` subcollection document must pass the Master Gate checking the parent `/patients/{patientId}` document's `customerUid`.
4. **Temporal Integrity**: `createdAt == request.time` on creation; `createdAt` is immutable on update and `updatedAt == request.time`.
5. **Terminal State Locking**: Once an appointment reaches `completed` or `cancelled`, non-admin clients cannot mutate its fields.
6. **Privilege Escalation Prevention & Super Admin Governance**:
   - Customers can only register `/users/{uid}` with `role == 'customer'`, and `/admins/{uid}` requires either a valid unused `/adminTokens/{tokenId}` or the bootstrapped developer email (`jhomignacio08@gmail.com`).
   - Only `isSuperAdmin()` (developer email or `/admins/{uid}` with `role == 'super_admin'`) can mint `'super_admin'` tokens, modify admin roles or `assignedClinicId`, revoke other admins, adjust clinic subscription fee schedules (`monthlyFeeUsd`, `annualFeeUsd`), or delete clinics.
7. **Media & Coordinate Bounds**: Clinic `coverPhotoUrl`, `clinicPhotoUrl`, and doctor `profilePictureUrl` are capped at 80,000 characters; `latitude` (`[-90, 90]`) and `longitude` (`[-180, 180]`) are strictly range-validated.

---

## 2. The "Dirty Dozen" Adversarial Payloads

| # | Target Collection | Attack Vector | Expected Result |
|---|-------------------|---------------|-----------------|
| 1 | `/users/{uid}` | Self-assigned admin or super_admin privilege without valid `/admins/{uid}` record | `PERMISSION_DENIED` |
| 2 | `/patients/{id}` | Shadow field injection (`isVerified: true`) on create | `PERMISSION_DENIED` |
| 3 | `/patients/{id}` | Cross-tenant read (`get` / `list`) where `customerUid != request.auth.uid` | `PERMISSION_DENIED` |
| 4 | `/appointments/{id}` | Creating an appointment for a clinic with `subscriptionStatus == 'on_hold'` | `PERMISSION_DENIED` |
| 5 | `/appointments/{id}` | Forged `customerUid` pointing to another UID on create | `PERMISSION_DENIED` |
| 6 | `/appointments/{id}` | Client-forged `createdAt` timestamp (`createdAt != request.time`) | `PERMISSION_DENIED` |
| 7 | `/appointments/{id}` | Mutating a terminal `completed` appointment as non-admin | `PERMISSION_DENIED` |
| 8 | `/appointments/{id}` | Mutating `recordNumber` or `patientId` during a status update | `PERMISSION_DENIED` |
| 9 | `/doctors/{id}` | Path ID poisoning (`docId` > 128 chars or containing `../`) | `PERMISSION_DENIED` |
| 10 | `/doctors/{id}` | Oversized `profilePictureUrl` (> 80,000 chars) or invalid `workingDays` (`["Funday"]`) | `PERMISSION_DENIED` |
| 11 | `/clinics/{id}` | Regular clinic admin attempting to delete a clinic or alter `monthlyFeeUsd` | `PERMISSION_DENIED` |
| 12 | `/admins/{uid}` | Regular clinic admin attempting to promote self or mint a `super_admin` token | `PERMISSION_DENIED` |
