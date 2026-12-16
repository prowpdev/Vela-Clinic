import { onAuthStateChanged, type User } from 'firebase/auth';
import { collection, limit, onSnapshot, query, where } from 'firebase/firestore';
import { Database, LogIn, LogOut } from 'lucide-react';
import { useEffect, useState } from 'react';
import { AppointmentsQueueView } from './components/AppointmentsQueueView';
import { AppointmentWizard } from './components/AppointmentWizard';
import { DoctorSchedulesView } from './components/DoctorSchedulesView';
import { ErrorBoundary } from './components/ErrorBoundary';
import { PatientRecordsView } from './components/PatientRecordsView';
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
import { ensureUserProfile, seedStarterClinic } from './services/clinicService';
import type {
  Appointment,
  AppView,
  Clinic,
  Doctor,
  Patient,
  ScheduleBlock,
} from './types/clinic';

function ClinicApp() {
  const [authReady, setAuthReady] = useState(false);
  const [user, setUser] = useState<User | null>(null);
  const [authError, setAuthError] = useState('');

  const [activeView, setActiveView] = useState<AppView>('book');
  const [clinics, setClinics] = useState<Clinic[]>([]);
  const [doctors, setDoctors] = useState<Doctor[]>([]);
  const [scheduleBlocks, setScheduleBlocks] = useState<ScheduleBlock[]>([]);
  const [patients, setPatients] = useState<Patient[]>([]);
  const [appointments, setAppointments] = useState<Appointment[]>([]);
  const [loadingData, setLoadingData] = useState(false);
  const [seeding, setSeeding] = useState(false);

  // Cross-view navigation context
  const [preselectedPatient, setPreselectedPatient] = useState<Patient | null>(null);
  const [preselectedDoctorId, setPreselectedDoctorId] = useState<string | null>(null);
  const [openPatientChartId, setOpenPatientChartId] = useState<string | null>(null);

  useEffect(() => {
    testConnection();
    const unsubscribe = onAuthStateChanged(auth, (currentUser) => {
      setUser(currentUser);
      setAuthReady(true);
    });
    return unsubscribe;
  }, []);

  const uid = user?.uid ?? null;

  useEffect(() => {
    if (!authReady || !uid || !user) {
      setClinics([]);
      setDoctors([]);
      setScheduleBlocks([]);
      setPatients([]);
      setAppointments([]);
      return;
    }

    ensureUserProfile(user).catch(() => {
      // Handled via ErrorBoundary or structured log
    });

    setLoadingData(true);

    const unsubClinics = onSnapshot(
      query(collection(db, 'clinics'), where('ownerId', '==', uid), limit(50)),
      (snap) => {
        setClinics(
          snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<Clinic, 'id'>) })),
        );
        setLoadingData(false);
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'clinics'),
    );

    const unsubDoctors = onSnapshot(
      query(collection(db, 'doctors'), where('ownerId', '==', uid), limit(100)),
      (snap) => {
        setDoctors(
          snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<Doctor, 'id'>) })),
        );
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'doctors'),
    );

    const unsubBlocks = onSnapshot(
      query(collection(db, 'scheduleBlocks'), where('ownerId', '==', uid), limit(200)),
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

    const unsubPatients = onSnapshot(
      query(collection(db, 'patients'), where('ownerId', '==', uid), limit(150)),
      (snap) => {
        setPatients(
          snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<Patient, 'id'>) })),
        );
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'patients'),
    );

    const unsubAppointments = onSnapshot(
      query(collection(db, 'appointments'), where('ownerId', '==', uid), limit(200)),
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

    return () => {
      unsubClinics();
      unsubDoctors();
      unsubBlocks();
      unsubPatients();
      unsubAppointments();
    };
  }, [authReady, uid, user]);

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
    if (!uid) return;
    setSeeding(true);
    try {
      await seedStarterClinic(uid);
    } finally {
      setSeeding(false);
    }
  };

  return (
    <div className="min-h-screen flex flex-col bg-white text-[#0B1F51]">
      <TopBar
        activeView={activeView}
        onNavigate={setActiveView}
        isSignedIn={Boolean(uid)}
        onPrimaryAction={() => {
          if (!uid) {
            handleSignIn();
          } else {
            setPreselectedPatient(null);
            setPreselectedDoctorId(null);
            setActiveView('book');
          }
        }}
      />

      {/* Sub-header Clinic Workspace Bar (keeps header strictly 3-zone) */}
      <div className="border-b border-slate-100 bg-[#F7F9FC]/70">
        <div className="max-w-[1200px] mx-auto px-4 sm:px-6 py-2.5 flex flex-wrap items-center justify-between gap-3 text-xs">
          {!authReady ? (
            <span className="text-slate-500">Connecting clinic workspace...</span>
          ) : uid && user ? (
            <>
              <div className="flex flex-wrap items-center gap-2 text-slate-600">
                <span className="font-medium text-[#0B1F51]">{user.email}</span>
                <span aria-hidden="true">·</span>
                <span className="tabular-nums">{clinics.length} Clinics</span>
                <span aria-hidden="true">·</span>
                <span className="tabular-nums">{doctors.length} Doctors</span>
                <span aria-hidden="true">·</span>
                <span className="tabular-nums">{patients.length} Patients</span>
                <span aria-hidden="true">·</span>
                <span className="tabular-nums">{appointments.length} Bookings</span>
              </div>

              <div className="flex items-center gap-2.5">
                {!loadingData && clinics.length === 0 && (
                  <button
                    type="button"
                    disabled={seeding}
                    onClick={handleSeedStarterClinic}
                    className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full bg-[#C5DFFF] text-[#0B1F51] font-semibold hover:bg-[#b1d2fc] transition-colors whitespace-nowrap"
                  >
                    <Database className="w-3.5 h-3.5" />
                    <span>{seeding ? 'Loading Catalog...' : 'Load Starter Clinic Catalog'}</span>
                  </button>
                )}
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
            <div className="w-full flex flex-wrap items-center justify-between gap-2">
              <span className="text-slate-600">
                Sign in with your Google staff account to sync bookings, doctor schedules, and patient charts.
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
        {activeView === 'book' && (
          <AppointmentWizard
            uid={uid}
            clinics={clinics}
            doctors={doctors}
            patients={patients}
            appointments={appointments}
            scheduleBlocks={scheduleBlocks}
            preselectedPatient={preselectedPatient}
            preselectedDoctorId={preselectedDoctorId}
            seeding={seeding}
            onSeedStarterClinic={handleSeedStarterClinic}
            onClearPreselection={() => {
              setPreselectedPatient(null);
              setPreselectedDoctorId(null);
            }}
            onRequireSignIn={handleSignIn}
            onGoToAppointments={() => setActiveView('appointments')}
          />
        )}

        {activeView === 'schedules' && (
          <DoctorSchedulesView
            uid={uid}
            clinics={clinics}
            doctors={doctors}
            appointments={appointments}
            scheduleBlocks={scheduleBlocks}
            onBookWithDoctor={(docId) => {
              setPreselectedDoctorId(docId);
              setPreselectedPatient(null);
              setActiveView('book');
            }}
            onRequireSignIn={handleSignIn}
          />
        )}

        {activeView === 'patients' && (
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
              setActiveView('book');
            }}
            onRequireSignIn={handleSignIn}
          />
        )}

        {activeView === 'appointments' && (
          <AppointmentsQueueView
            uid={uid}
            appointments={appointments}
            doctors={doctors}
            clinics={clinics}
            scheduleBlocks={scheduleBlocks}
            onOpenPatientChart={(patientId) => {
              setOpenPatientChartId(patientId);
              setActiveView('patients');
            }}
            onNewBooking={() => {
              setPreselectedPatient(null);
              setPreselectedDoctorId(null);
              setActiveView('book');
            }}
            onRequireSignIn={handleSignIn}
          />
        )}
      </main>

      {/* Quiet Clinical Footer */}
      <footer className="border-t border-slate-100 py-5 text-xs text-slate-500">
        <div className="max-w-[1200px] mx-auto px-4 sm:px-6 flex flex-col sm:flex-row items-center justify-between gap-2">
          <span>Vela Clinic · Appointment Booking, Doctor Schedules & Patient Records</span>
          <div className="flex items-center gap-4">
            <button
              type="button"
              onClick={() => setActiveView('book')}
              className="hover:text-[#0B1F51]"
            >
              Book Visit
            </button>
            <button
              type="button"
              onClick={() => setActiveView('schedules')}
              className="hover:text-[#0B1F51]"
            >
              Schedules
            </button>
            <button
              type="button"
              onClick={() => setActiveView('patients')}
              className="hover:text-[#0B1F51]"
            >
              Patient Records
            </button>
          </div>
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
