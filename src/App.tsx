import { onAuthStateChanged, type User } from 'firebase/auth';
import { collection, limit, onSnapshot, query, where } from 'firebase/firestore';
import { Database, LogIn, LogOut, ShieldCheck } from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { AdminAuthGate } from './components/AdminAuthGate';
import { AdminTokensView } from './components/AdminTokensView';
import { AppointmentsQueueView } from './components/AppointmentsQueueView';
import { AppointmentWizard } from './components/AppointmentWizard';
import { CustomerBookingsView } from './components/CustomerBookingsView';
import { CustomerProfileView } from './components/CustomerProfileView';
import { DoctorSchedulesView } from './components/DoctorSchedulesView';
import { ErrorBoundary } from './components/ErrorBoundary';
import { PatientRecordsView } from './components/PatientRecordsView';
import { SuperAdminClinicsView } from './components/SuperAdminClinicsView';
import { TopBar } from './components/TopBar';
import {
  auth,
  db,
  handleFirestoreError,
  OperationType,
  signInWithGoogle,
  signOutClinic,
  testConnection,
} from './firebase';
import {
  checkUserAdminStatus,
  ensureCustomerAccount,
  seedStarterClinic,
  syncOverdueClinicHolds,
} from './services/clinicService';
import type {
  AdminRecord,
  AdminToken,
  AdminView,
  Appointment,
  BookedSlot,
  Clinic,
  CustomerView,
  Doctor,
  Patient,
  ScheduleBlock,
} from './types/clinic';
import { evaluateClinicSubscription } from './utils/subscription';

type PortalMode = 'customer' | 'admin';

function readPortalFromUrl(): PortalMode {
  if (typeof window === 'undefined') return 'customer';
  return window.location.pathname.startsWith('/admin') ? 'admin' : 'customer';
}

function ClinicApp() {
  const [portalMode, setPortalMode] = useState<PortalMode>(readPortalFromUrl);
  const [authReady, setAuthReady] = useState(false);
  const [roleReady, setRoleReady] = useState(false);
  const [user, setUser] = useState<User | null>(null);
  const [isAdmin, setIsAdmin] = useState(false);
  const [isSuperAdmin, setIsSuperAdmin] = useState(false);
  const [authError, setAuthError] = useState('');
  const [quotaExceeded, setQuotaExceeded] = useState(false);

  const [customerView, setCustomerView] = useState<CustomerView>('book');
  const [adminView, setAdminView] = useState<AdminView>('appointments');

  const [clinics, setClinics] = useState<Clinic[]>([]);
  const [doctors, setDoctors] = useState<Doctor[]>([]);
  const [scheduleBlocks, setScheduleBlocks] = useState<ScheduleBlock[]>([]);
  const [bookedSlots, setBookedSlots] = useState<BookedSlot[]>([]);
  const [patients, setPatients] = useState<Patient[]>([]);
  const [appointments, setAppointments] = useState<Appointment[]>([]);
  const [adminTokens, setAdminTokens] = useState<AdminToken[]>([]);
  const [registeredAdmins, setRegisteredAdmins] = useState<AdminRecord[]>([]);
  const [loadingData, setLoadingData] = useState(false);
  const [seeding, setSeeding] = useState(false);

  // Cross-view navigation context
  const [preselectedPatient, setPreselectedPatient] = useState<Patient | null>(null);
  const [preselectedDoctorId, setPreselectedDoctorId] = useState<string | null>(null);
  const [openPatientChartId, setOpenPatientChartId] = useState<string | null>(null);
  const syncedHoldIdsRef = useRef<string>('');

  // Google Maps Demo Project Key quota banner listener
  useEffect(() => {
    const handler = () => setQuotaExceeded(true);
    window.addEventListener('gmp-quota-exceeded', handler);
    return () => window.removeEventListener('gmp-quota-exceeded', handler);
  }, []);

  const navigatePortal = useCallback((nextPortal: PortalMode) => {
    if (typeof window !== 'undefined') {
      const targetPath = nextPortal === 'admin' ? '/admin' : '/';
      if (window.location.pathname !== targetPath) {
        window.history.pushState({}, '', targetPath);
      }
    }
    setPortalMode(nextPortal);
  }, []);

  useEffect(() => {
    const handlePop = () => {
      setPortalMode(readPortalFromUrl());
    };
    window.addEventListener('popstate', handlePop);
    return () => window.removeEventListener('popstate', handlePop);
  }, []);

  const refreshRole = useCallback(async (currentUser: User | null) => {
    if (!currentUser) {
      setIsAdmin(false);
      setIsSuperAdmin(false);
      setRoleReady(true);
      return;
    }
    setRoleReady(false);
    try {
      const status = await checkUserAdminStatus(currentUser);
      setIsAdmin(status.isAdmin);
      setIsSuperAdmin(status.isSuperAdmin);
      if (!status.isAdmin) {
        await ensureCustomerAccount(currentUser);
      }
    } catch {
      setIsAdmin(false);
      setIsSuperAdmin(false);
    } finally {
      setRoleReady(true);
    }
  }, []);

  useEffect(() => {
    testConnection();
    const unsubscribe = onAuthStateChanged(auth, (currentUser) => {
      setUser(currentUser);
      setAuthReady(true);
      refreshRole(currentUser);
    });
    return unsubscribe;
  }, [refreshRole]);

  const uid = user?.uid ?? null;

  // Public clinic & active doctor catalog subscription (for customer booking flow & admin)
  useEffect(() => {
    if (!authReady) return;

    const clinicsQuery =
      isAdmin && portalMode === 'admin'
        ? query(collection(db, 'clinics'), limit(50))
        : query(
            collection(db, 'clinics'),
            where('isPublicCatalog', '==', true),
            limit(50),
          );

    const doctorsQuery =
      isAdmin && portalMode === 'admin'
        ? query(collection(db, 'doctors'), limit(100))
        : query(collection(db, 'doctors'), where('active', '==', true), limit(100));

    const unsubClinics = onSnapshot(
      clinicsQuery,
      (snap) => {
        setClinics(
          snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<Clinic, 'id'>) })),
        );
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'clinics'),
    );

    const unsubDoctors = onSnapshot(
      doctorsQuery,
      (snap) => {
        setDoctors(
          snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<Doctor, 'id'>) })),
        );
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'doctors'),
    );

    return () => {
      unsubClinics();
      unsubDoctors();
    };
  }, [authReady, isAdmin, portalMode]);

  // Authenticated role-isolated subscriptions
  useEffect(() => {
    if (!authReady || !roleReady || !uid) {
      setScheduleBlocks([]);
      setBookedSlots([]);
      setPatients([]);
      setAppointments([]);
      setAdminTokens([]);
      setRegisteredAdmins([]);
      return;
    }

    setLoadingData(true);

    const unsubBookedSlots = onSnapshot(
      query(collection(db, 'bookedSlots'), where('status', '==', 'booked'), limit(300)),
      (snap) => {
        setBookedSlots(
          snap.docs.map((d) => ({
            id: d.id,
            ...(d.data() as Omit<BookedSlot, 'id'>),
          })),
        );
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'bookedSlots'),
    );

    const blocksQuery =
      isAdmin && portalMode === 'admin'
        ? query(collection(db, 'scheduleBlocks'), limit(200))
        : query(
            collection(db, 'scheduleBlocks'),
            where('timeSlot', '!=', ''),
            limit(200),
          );

    const unsubBlocks = onSnapshot(
      blocksQuery,
      (snap) => {
        setScheduleBlocks(
          snap.docs.map((d) => ({
            id: d.id,
            ...(d.data() as Omit<ScheduleBlock, 'id'>),
          })),
        );
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'scheduleBlocks'),
    );

    const adminActive = isAdmin && portalMode === 'admin';

    const patientsQuery = adminActive
      ? query(collection(db, 'patients'), limit(200))
      : query(
          collection(db, 'patients'),
          where('customerUid', '==', uid),
          limit(50),
        );

    const appointmentsQuery = adminActive
      ? query(collection(db, 'appointments'), limit(200))
      : query(
          collection(db, 'appointments'),
          where('customerUid', '==', uid),
          limit(100),
        );

    const unsubPatients = onSnapshot(
      patientsQuery,
      (snap) => {
        setPatients(
          snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<Patient, 'id'>) })),
        );
        setLoadingData(false);
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'patients'),
    );

    const unsubAppointments = onSnapshot(
      appointmentsQuery,
      (snap) => {
        setAppointments(
          snap.docs.map((d) => ({
            id: d.id,
            ...(d.data() as Omit<Appointment, 'id'>),
          })),
        );
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'appointments'),
    );

    let unsubTokens: (() => void) | undefined;
    let unsubAdmins: (() => void) | undefined;
    if (adminActive) {
      unsubTokens = onSnapshot(
        query(collection(db, 'adminTokens'), limit(100)),
        (snap) => {
          setAdminTokens(
            snap.docs.map((d) => ({
              id: d.id,
              ...(d.data() as Omit<AdminToken, 'id'>),
            })),
          );
        },
        (err) => handleFirestoreError(err, OperationType.LIST, 'adminTokens'),
      );

      if (isSuperAdmin) {
        unsubAdmins = onSnapshot(
          query(collection(db, 'admins'), limit(100)),
          (snap) => {
            setRegisteredAdmins(
              snap.docs.map((d) => d.data() as AdminRecord),
            );
          },
          (err) => handleFirestoreError(err, OperationType.LIST, 'admins'),
        );
      } else {
        setRegisteredAdmins([]);
      }
    } else {
      setAdminTokens([]);
      setRegisteredAdmins([]);
    }

    return () => {
      unsubBookedSlots();
      unsubBlocks();
      unsubPatients();
      unsubAppointments();
      if (unsubTokens) unsubTokens();
      if (unsubAdmins) unsubAdmins();
    };
  }, [authReady, roleReady, uid, isAdmin, isSuperAdmin, portalMode]);

  // Automatically enforce expired 1-month holds when an admin views the workspace
  useEffect(() => {
    if (!uid || !isAdmin || portalMode !== 'admin' || clinics.length === 0) return;
    const expiredIds = clinics
      .filter((c) => {
        const sub = evaluateClinicSubscription(c);
        return c.subscriptionStatus === 'past_due' && sub.isGraceExpired;
      })
      .map((c) => c.id)
      .sort()
      .join(',');

    if (!expiredIds || syncedHoldIdsRef.current === expiredIds) return;
    syncedHoldIdsRef.current = expiredIds;
    syncOverdueClinicHolds(clinics).catch(() => {
      // Non-fatal background sync
    });
  }, [uid, isAdmin, portalMode, clinics]);

  const handleSignIn = async () => {
    setAuthError('');
    try {
      await signInWithGoogle();
    } catch (err) {
      setAuthError(
        err instanceof Error ? err.message : 'Unable to sign in with Google.',
      );
    }
  };

  const handleSeedStarterClinic = async () => {
    if (!uid || !isAdmin) return;
    setSeeding(true);
    try {
      await seedStarterClinic(uid);
    } finally {
      setSeeding(false);
    }
  };

  const adminAuthorized = portalMode === 'admin' && Boolean(uid) && isAdmin;

  return (
    <div className="min-h-screen flex flex-col bg-white text-[#0B1F51]">
      {quotaExceeded && (
        <div
          role="alert"
          className="sticky top-0 z-50 border-b border-amber-300 bg-amber-50 px-4 py-2.5 text-xs text-amber-950 flex flex-wrap items-center justify-between gap-3"
        >
          <span>
            <strong>Google Maps daily demo quota reached</strong> — this demo key is shared across prototypes and resets after midnight Pacific. Connect your own Cloud project API key via{' '}
            <code className="font-mono">VITE_GOOGLE_MAPS_API_KEY</code> to lift the cap.
          </span>
          <a
            href="https://console.cloud.google.com/apis/credentials"
            target="_blank"
            rel="noopener noreferrer"
            className="font-semibold underline whitespace-nowrap"
          >
            Cloud Credentials →
          </a>
        </div>
      )}

      {portalMode === 'admin' ? (
        <TopBar
          mode="admin"
          activeView={adminView}
          onNavigate={setAdminView}
          isAdminAuthenticated={adminAuthorized}
          isSuperAdmin={isSuperAdmin}
          onPrimaryAction={() => {
            if (!adminAuthorized) {
              handleSignIn();
            } else {
              setPreselectedPatient(null);
              setPreselectedDoctorId(null);
              setAdminView('book');
            }
          }}
          onGoCustomerPortal={() => navigatePortal('customer')}
        />
      ) : (
        <TopBar
          mode="customer"
          activeView={customerView}
          onNavigate={setCustomerView}
          isSignedIn={Boolean(uid)}
          onPrimaryAction={() => {
            if (!uid) {
              handleSignIn();
            } else {
              setPreselectedPatient(patients[0] || null);
              setPreselectedDoctorId(null);
              setCustomerView('book');
            }
          }}
        />
      )}

      {/* Workspace Context Bar */}
      <div className="border-b border-slate-100 bg-[#F7F9FC]/70">
        <div className="max-w-[1200px] mx-auto px-4 sm:px-6 py-2.5 flex flex-wrap items-center justify-between gap-3 text-xs">
          {!authReady || !roleReady ? (
            <span className="text-slate-500">Checking clinic session...</span>
          ) : portalMode === 'admin' ? (
            adminAuthorized && user ? (
              <>
                <div className="flex flex-wrap items-center gap-2 text-slate-600">
                  <span className="inline-flex items-center gap-1 font-semibold text-[#0B1F51]">
                    <ShieldCheck className="w-3.5 h-3.5" />
                    {isSuperAdmin ? 'Super Admin' : 'Admin'}: {user.email}
                  </span>
                  <span aria-hidden="true">·</span>
                  <span className="tabular-nums">{clinics.length} Clinics</span>
                  <span aria-hidden="true">·</span>
                  <span className="tabular-nums">{doctors.length} Doctors</span>
                  <span aria-hidden="true">·</span>
                  <span className="tabular-nums">{patients.length} Patients</span>
                  <span aria-hidden="true">·</span>
                  <span className="tabular-nums">{appointments.length} Bookings</span>
                </div>

                <div className="flex items-center gap-3">
                  {!loadingData && clinics.length === 0 && (
                    <button
                      type="button"
                      disabled={seeding}
                      onClick={handleSeedStarterClinic}
                      className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full bg-[#C5DFFF] text-[#0B1F51] font-semibold hover:bg-[#b1d2fc] transition-colors whitespace-nowrap"
                    >
                      <Database className="w-3.5 h-3.5" />
                      <span>
                        {seeding ? 'Loading Catalog...' : 'Load Starter Clinic Catalog'}
                      </span>
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => navigatePortal('customer')}
                    className="text-slate-600 hover:text-[#0B1F51] font-medium whitespace-nowrap"
                  >
                    Customer View
                  </button>
                  <button
                    type="button"
                    onClick={() => signOutClinic()}
                    className="inline-flex items-center gap-1 text-slate-600 hover:text-[#0B1F51] font-medium whitespace-nowrap"
                  >
                    <LogOut className="w-3.5 h-3.5" />
                    <span>Sign Out</span>
                  </button>
                </div>
              </>
            ) : (
              <div className="w-full flex items-center justify-between gap-2 text-slate-600">
                <span>Admin Dashboard Route (`/admin`) · Token verification required</span>
                <button
                  type="button"
                  onClick={() => navigatePortal('customer')}
                  className="font-semibold text-[#0B1F51] hover:underline whitespace-nowrap"
                >
                  Go to Customer Portal
                </button>
              </div>
            )
          ) : uid && user ? (
            <>
              <div className="flex flex-wrap items-center gap-2 text-slate-600">
                <span className="font-medium text-[#0B1F51]">
                  Customer: {user.email}
                </span>
                <span aria-hidden="true">·</span>
                <span className="tabular-nums">{appointments.length} My Bookings</span>
              </div>

              <button
                type="button"
                onClick={() => signOutClinic()}
                className="inline-flex items-center gap-1 text-slate-600 hover:text-[#0B1F51] font-medium whitespace-nowrap"
              >
                <LogOut className="w-3.5 h-3.5" />
                <span>Sign Out</span>
              </button>
            </>
          ) : (
            <div className="w-full flex flex-wrap items-center justify-between gap-2">
              <span className="text-slate-600">
                Sign in with Gmail to book appointments, track your visits, and manage your customer profile.
              </span>
              {authError && <span className="text-red-700 font-medium">{authError}</span>}
              <button
                type="button"
                onClick={handleSignIn}
                className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-full bg-[#C5DFFF] text-[#0B1F51] font-semibold hover:bg-[#b1d2fc] transition-colors whitespace-nowrap"
              >
                <LogIn className="w-3.5 h-3.5" />
                <span>Sign In with Google</span>
              </button>
            </div>
          )}
        </div>
      </div>

      {/* Main Content Viewport */}
      <main className="flex-1 max-w-[1200px] w-full mx-auto px-4 sm:px-6 pb-14">
        {portalMode === 'admin' ? (
          !authReady || !roleReady ? (
            <div className="py-16 text-center text-sm text-slate-500">
              Verifying administrator permissions...
            </div>
          ) : !adminAuthorized ? (
            <AdminAuthGate
              currentUser={user}
              onAdminRegistered={() => refreshRole(auth.currentUser)}
              onReturnCustomerPortal={() => navigatePortal('customer')}
            />
          ) : (
            <>
              {adminView === 'appointments' && (
                <AppointmentsQueueView
                  uid={uid}
                  appointments={appointments}
                  bookedSlots={bookedSlots}
                  doctors={doctors}
                  clinics={clinics}
                  scheduleBlocks={scheduleBlocks}
                  onOpenPatientChart={(patientId) => {
                    setOpenPatientChartId(patientId);
                    setAdminView('patients');
                  }}
                  onNewBooking={() => {
                    setPreselectedPatient(null);
                    setPreselectedDoctorId(null);
                    setAdminView('book');
                  }}
                  onRequireSignIn={handleSignIn}
                />
              )}

              {adminView === 'schedules' && (
                <DoctorSchedulesView
                  uid={uid}
                  clinics={clinics}
                  doctors={doctors}
                  appointments={appointments}
                  bookedSlots={bookedSlots}
                  scheduleBlocks={scheduleBlocks}
                  onBookWithDoctor={(docId) => {
                    setPreselectedDoctorId(docId);
                    setPreselectedPatient(null);
                    setAdminView('book');
                  }}
                  onRequireSignIn={handleSignIn}
                />
              )}

              {adminView === 'clinics' && uid && (
                <SuperAdminClinicsView
                  uid={uid}
                  isSuperAdmin={isSuperAdmin}
                  clinics={clinics}
                  doctors={doctors}
                  admins={registeredAdmins}
                />
              )}

              {adminView === 'patients' && (
                <PatientRecordsView
                  uid={uid}
                  patients={patients}
                  doctors={doctors}
                  appointments={appointments}
                  initialSelectedPatientId={openPatientChartId}
                  onClearInitialPatient={() => setOpenPatientChartId(null)}
                  onBookForPatient={(patient) => {
                    setPreselectedPatient(patient);
                    setPreselectedDoctorId(null);
                    setAdminView('book');
                  }}
                  onRequireSignIn={handleSignIn}
                />
              )}

              {adminView === 'tokens' && uid && (
                <AdminTokensView
                  uid={uid}
                  tokens={adminTokens}
                  isSuperAdmin={isSuperAdmin}
                />
              )}

              {adminView === 'book' && (
                <AppointmentWizard
                  uid={uid}
                  clinics={clinics}
                  doctors={doctors}
                  patients={patients}
                  bookedSlots={bookedSlots}
                  scheduleBlocks={scheduleBlocks}
                  preselectedPatient={preselectedPatient}
                  preselectedDoctorId={preselectedDoctorId}
                  isAdmin={true}
                  seeding={seeding}
                  onSeedStarterClinic={handleSeedStarterClinic}
                  onClearPreselection={() => {
                    setPreselectedPatient(null);
                    setPreselectedDoctorId(null);
                  }}
                  onRequireSignIn={handleSignIn}
                  onGoToAppointments={() => setAdminView('appointments')}
                />
              )}
            </>
          )
        ) : (
          <>
            {customerView === 'book' && (
              <AppointmentWizard
                uid={uid}
                clinics={clinics}
                doctors={doctors}
                patients={patients}
                bookedSlots={bookedSlots}
                scheduleBlocks={scheduleBlocks}
                preselectedPatient={preselectedPatient}
                defaultCustomerPatient={patients.find((p) => p.id === uid) || null}
                preselectedDoctorId={preselectedDoctorId}
                isAdmin={false}
                onClearPreselection={() => {
                  setPreselectedPatient(null);
                  setPreselectedDoctorId(null);
                }}
                onRequireSignIn={handleSignIn}
                onGoToAppointments={() => setCustomerView('my-bookings')}
              />
            )}

            {customerView === 'my-bookings' && (
              <CustomerBookingsView
                uid={uid}
                appointments={appointments}
                onBookNew={() => setCustomerView('book')}
                onRequireSignIn={handleSignIn}
              />
            )}

            {customerView === 'my-profile' && (
              <CustomerProfileView
                uid={uid}
                customerEmail={user?.email || ''}
                patients={patients}
                onRequireSignIn={handleSignIn}
              />
            )}
          </>
        )}
      </main>

      <footer className="border-t border-slate-100 py-5 text-xs text-slate-500">
        <div className="max-w-[1200px] mx-auto px-4 sm:px-6 flex flex-col sm:flex-row items-center justify-between gap-2">
          <span>
            {portalMode === 'admin'
              ? isSuperAdmin
                ? 'Vela Clinic Super Admin · Platform Governance & Billing Portal'
                : 'Vela Clinic Administration · Protected Staff Portal'
              : 'Vela Clinic · Patient Appointment & Care Portal'}
          </span>
          {portalMode === 'customer' ? (
            <div className="flex items-center gap-4">
              <button
                type="button"
                onClick={() => setCustomerView('book')}
                className="hover:text-[#0B1F51]"
              >
                Book Visit
              </button>
              <button
                type="button"
                onClick={() => setCustomerView('my-bookings')}
                className="hover:text-[#0B1F51]"
              >
                My Bookings
              </button>
              <button
                type="button"
                onClick={() => setCustomerView('my-profile')}
                className="hover:text-[#0B1F51]"
              >
                My Profile
              </button>
            </div>
          ) : (
            <div className="flex items-center gap-4">
              <button
                type="button"
                onClick={() => navigatePortal('customer')}
                className="hover:text-[#0B1F51]"
              >
                Customer Portal
              </button>
            </div>
          )}
        </div>
      </footer>
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <ClinicApp />
    </ErrorBoundary>
  );
}
