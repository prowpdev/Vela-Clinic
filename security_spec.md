# Security Specification & Payload-First TDD (`Vela Clinic`)

## 1. Data Invariants

1. **Workspace & PII Ownership**: Every clinic, doctor, schedule block, patient record, patient visit note, and appointment carries an immutable `ownerId` bound to `request.auth.uid` on creation. Non-admin users can never `get`, `list`, `create`, `update`, or `delete` records owned by another user.
2. **Email Verification Gate**: All writes require `request.auth != null && request.auth.token.email_verified == true`.
3. **Referential Integrity**:
   - A `doctor` cannot be created without a valid existing (or same-batch) `clinicId` owned by the same `ownerId`.
   - A `scheduleBlock` cannot be created without a valid existing `doctorId`.
   - An `appointment` cannot be created without valid existing (or same-batch) `doctorId`, `clinicId`, and `patientId`, and must enter with `status == 'scheduled'`.
   - A `patient/visits/{visitId}` subcollection document must pass the Master Gate checking the parent `/patients/{patientId}` document's `ownerId`.
4. **Temporal Integrity**: `createdAt == request.time` on creation; `createdAt` is immutable on update and `updatedAt == request.time`.
5. **Terminal State Locking**: Once an appointment reaches `completed` or `cancelled`, non-admin clients cannot mutate its fields.
6. **Privilege Escalation Prevention**: Users can only register `/users/{uid}` with `role == 'staff'` and cannot modify their own `role` or `uid`.

---

## 2. The "Dirty Dozen" Adversarial Payloads

| # | Target Collection | Attack Vector | Expected Result |
|---|-------------------|---------------|-----------------|
| 1 | `/users/{uid}` | Self-assigned admin privilege (`role: "admin"`) on create | `PERMISSION_DENIED` |
| 2 | `/patients/{id}` | Shadow field injection (`isVerified: true`) on create | `PERMISSION_DENIED` |
| 3 | `/patients/{id}` | Cross-tenant read (`get` / `list`) where `ownerId != request.auth.uid` | `PERMISSION_DENIED` |
| 4 | `/appointments/{id}` | Unverified email token attempting `create` | `PERMISSION_DENIED` |
| 5 | `/appointments/{id}` | Forged `ownerId` pointing to another UID on create | `PERMISSION_DENIED` |
| 6 | `/appointments/{id}` | Client-forged `createdAt` timestamp (`createdAt != request.time`) | `PERMISSION_DENIED` |
| 7 | `/appointments/{id}` | Mutating a terminal `completed` appointment as non-admin | `PERMISSION_DENIED` |
| 8 | `/appointments/{id}` | Mutating `recordNumber` or `patientId` during a status update | `PERMISSION_DENIED` |
| 9 | `/doctors/{id}` | Path ID poisoning (`docId` > 128 chars or containing `../`) | `PERMISSION_DENIED` |
| 10 | `/doctors/{id}` | Unbounded `services` array (> 10 items) or invalid `workingDays` (`["Funday"]`) | `PERMISSION_DENIED` |
| 11 | `/doctors/{id}` | Orphaned doctor pointing to a non-existent `clinicId` | `PERMISSION_DENIED` |
| 12 | `/patients/{pid}/visits/{vid}` | Writing a visit note under another owner's `patientId` | `PERMISSION_DENIED` |
