import {
  AlertCircle,
  ArrowRight,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Clock,
  MapPin,
  PauseCircle,
  Share2,
} from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { bookAppointment } from '../services/clinicService';
import type { BookedSlot, Clinic, Doctor, Patient, ScheduleBlock } from '../types/clinic';
import {
  computeDoctorSlotsForDate,
  formatDateOption,
  generateUpcomingDates,
} from '../utils/schedule';
import { evaluateClinicSubscription, isSafeImageUrl } from '../utils/subscription';
import {
  ConsultationSuccessIllustration,
  DoctorPortraitIllustration,
} from './ClinicalIllustrations';
import { ClinicMapViewer } from './ClinicGoogleMap';

interface AppointmentWizardProps {
  uid: string | null;
  clinics: Clinic[];
  doctors: Doctor[];
  patients: Patient[];
  bookedSlots: BookedSlot[];
  scheduleBlocks: ScheduleBlock[];
  preselectedPatient: Patient | null;
  defaultCustomerPatient?: Patient | null;
  preselectedDoctorId: string | null;
  isAdmin?: boolean;
  seeding?: boolean;
  onSeedStarterClinic?: () => void;
  onClearPreselection: () => void;
  onRequireSignIn: () => void;
  onGoToAppointments: () => void;
}

interface BookingReceipt {
  recordNumber: string;
  doctorSpecialty: string;
  doctorName: string;
  dateFullLabel: string;
  time: string;
  clinicAddress: string;
  clinicId: string;
  patientName: string;
}

export function AppointmentWizard({
  uid,
  clinics,
  doctors,
  patients,
  bookedSlots,
  scheduleBlocks,
  preselectedPatient,
  defaultCustomerPatient = null,
  preselectedDoctorId,
  isAdmin = false,
  seeding,
  onSeedStarterClinic,
  onClearPreselection,
  onRequireSignIn,
  onGoToAppointments,
}: AppointmentWizardProps) {
  const [step, setStep] = useState<1 | 2 | 3 | 4>(1);

  // Step 1 state
  const [direction, setDirection] = useState('');
  const [serviceName, setServiceName] = useState('');
  const [doctorId, setDoctorId] = useState('');
  const [clinicId, setClinicId] = useState('');

  // Step 2 state
  const upcomingDates = useMemo(() => generateUpcomingDates(14), []);
  const [dateWindowStart, setDateWindowStart] = useState(0);
  const [selectedIsoDate, setSelectedIsoDate] = useState(upcomingDates[0]?.isoDate || '');
  const [selectedTime, setSelectedTime] = useState('');

  // Step 3 state
  const [linkedPatientId, setLinkedPatientId] = useState('');
  const [bookedByName, setBookedByName] = useState('');
  const [phone, setPhone] = useState('');
  const [isAnotherPerson, setIsAnotherPerson] = useState(false);
  const [patientFullName, setPatientFullName] = useState('');
  const [patientDob, setPatientDob] = useState('');
  const [commentary, setCommentary] = useState('');

  // Submission & Feedback state
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [receipt, setReceipt] = useState<BookingReceipt | null>(null);
  const [copiedShare, setCopiedShare] = useState(false);

  const activeDoctors = useMemo(() => doctors.filter((d) => d.active), [doctors]);

  // Apply preselected patient from Patient Records view
  useEffect(() => {
    if (preselectedPatient) {
      setLinkedPatientId(preselectedPatient.id);
      setBookedByName(preselectedPatient.fullName);
      setPhone(preselectedPatient.phone === 'Not provided' ? '' : preselectedPatient.phone);
      setIsAnotherPerson(false);
      setPatientFullName('');
      setStep(1);
    }
  }, [preselectedPatient]);

  // Pre-fill customer name & phone softly without altering step
  useEffect(() => {
    if (!isAdmin && defaultCustomerPatient && !preselectedPatient && !bookedByName) {
      setLinkedPatientId(defaultCustomerPatient.id);
      setBookedByName(defaultCustomerPatient.fullName);
      if (defaultCustomerPatient.phone && defaultCustomerPatient.phone !== 'Not provided') {
        setPhone(defaultCustomerPatient.phone);
      }
    }
  }, [isAdmin, defaultCustomerPatient, preselectedPatient, bookedByName]);

  // Apply preselected doctor from Doctor Schedules view
  useEffect(() => {
    if (preselectedDoctorId) {
      const docMatch = activeDoctors.find((d) => d.id === preselectedDoctorId);
      if (docMatch) {
        setDirection(docMatch.direction);
        setServiceName(docMatch.services[0] || '');
        setDoctorId(docMatch.id);
        setClinicId(docMatch.clinicId);
        setStep(1);
      }
    }
  }, [preselectedDoctorId, activeDoctors]);

  // Derived option lists
  const directions = useMemo(() => {
    const set = new Set(activeDoctors.map((d) => d.direction));
    return Array.from(set).sort();
  }, [activeDoctors]);

  const filteredDoctors = useMemo(() => {
    return activeDoctors.filter((d) => {
      if (direction && d.direction !== direction) return false;
      if (clinicId && d.clinicId !== clinicId) return false;
      if (serviceName && !d.services.includes(serviceName)) return false;
      return true;
    });
  }, [activeDoctors, direction, clinicId, serviceName]);

  const availableServices = useMemo(() => {
    const pool = activeDoctors.filter((d) => (!direction ? true : d.direction === direction));
    const set = new Set<string>();
    pool.forEach((d) => d.services.forEach((s) => set.add(s)));
    return Array.from(set);
  }, [activeDoctors, direction]);

  const selectedClinic = useMemo(() => {
    if (clinicId) return clinics.find((c) => c.id === clinicId);
    const docMatch = activeDoctors.find((d) => d.id === doctorId);
    if (docMatch) return clinics.find((c) => c.id === docMatch.clinicId);
    return undefined;
  }, [clinics, clinicId, activeDoctors, doctorId]);

  // Selected doctor drives the left-side portrait image (auto-picks clinic's primary doctor if clinic selected without a matching doctor)
  const selectedDoctor = useMemo(() => {
    if (doctorId) {
      const exact = activeDoctors.find((d) => d.id === doctorId);
      if (exact) return exact;
    }
    if (selectedClinic) {
      return activeDoctors.find((d) => d.clinicId === selectedClinic.id);
    }
    return undefined;
  }, [activeDoctors, doctorId, selectedClinic]);

  const clinicSubscription = useMemo(
    () => (selectedClinic ? evaluateClinicSubscription(selectedClinic) : null),
    [selectedClinic],
  );
  const clinicIsOnHold = Boolean(clinicSubscription && !clinicSubscription.canAcceptBookings);

  const handleDirectionChange = (nextDir: string) => {
    setDirection(nextDir);
    setErrorMsg('');
    const matchingDocs = activeDoctors.filter((d) => (!nextDir ? true : d.direction === nextDir));
    if (matchingDocs.length > 0) {
      const keepCurrent = matchingDocs.find((d) => d.id === doctorId);
      const chosen = keepCurrent || matchingDocs[0];
      setDoctorId(chosen.id);
      setServiceName(chosen.services[0] || '');
      setClinicId(chosen.clinicId);
    } else {
      setDoctorId('');
      setServiceName('');
    }
  };

  const handleServiceChange = (nextService: string) => {
    setServiceName(nextService);
    setErrorMsg('');
    const matchingDoc = activeDoctors.find(
      (d) =>
        (!direction || d.direction === direction) &&
        (!nextService || d.services.includes(nextService)),
    );
    if (matchingDoc) {
      setDoctorId(matchingDoc.id);
      setDirection(matchingDoc.direction);
      setClinicId(matchingDoc.clinicId);
    }
  };

  const handleDoctorChange = (nextDoctorId: string) => {
    setDoctorId(nextDoctorId);
    setErrorMsg('');
    const docObj = activeDoctors.find((d) => d.id === nextDoctorId);
    if (docObj) {
      setDirection(docObj.direction);
      if (!docObj.services.includes(serviceName)) {
        setServiceName(docObj.services[0] || '');
      }
      setClinicId(docObj.clinicId);
    }
  };

  // Selecting a clinic immediately updates the active doctor for that clinic so the left portrait updates
  const handleClinicChange = (nextClinicId: string) => {
    setClinicId(nextClinicId);
    setErrorMsg('');
    if (!nextClinicId) return;

    const currentMatchesClinic =
      selectedDoctor && selectedDoctor.clinicId === nextClinicId;
    if (!currentMatchesClinic) {
      const clinicDoctors = activeDoctors.filter((d) => d.clinicId === nextClinicId);
      const dirMatch = clinicDoctors.find(
        (d) => !direction || d.direction === direction,
      );
      const chosen = dirMatch || clinicDoctors[0];
      if (chosen) {
        setDoctorId(chosen.id);
        setDirection(chosen.direction);
        setServiceName(chosen.services[0] || '');
      } else {
        setDoctorId('');
        setServiceName('');
      }
    }
  };

  const slots = useMemo(
    () =>
      computeDoctorSlotsForDate(
        selectedDoctor,
        selectedIsoDate,
        bookedSlots,
        scheduleBlocks,
      ),
    [selectedDoctor, selectedIsoDate, bookedSlots, scheduleBlocks],
  );

  const ensureWorkingDateSelected = (docObj: Doctor | undefined) => {
    if (!docObj) return;
    const currentSlots = computeDoctorSlotsForDate(
      docObj,
      selectedIsoDate,
      bookedSlots,
      scheduleBlocks,
    );
    if (currentSlots.some((s) => s.available)) return;

    const firstAvailableIdx = upcomingDates.findIndex((d) =>
      computeDoctorSlotsForDate(docObj, d.isoDate, bookedSlots, scheduleBlocks).some(
        (s) => s.available,
      ),
    );
    if (firstAvailableIdx >= 0) {
      setSelectedIsoDate(upcomingDates[firstAvailableIdx].isoDate);
      setDateWindowStart(Math.max(0, Math.min(firstAvailableIdx, upcomingDates.length - 3)));
      setSelectedTime('');
    }
  };

  const handleResetWizard = () => {
    setStep(1);
    setDirection('');
    setServiceName('');
    setDoctorId('');
    setClinicId('');
    setSelectedTime('');
    setLinkedPatientId('');
    setBookedByName('');
    setPhone('');
    setIsAnotherPerson(false);
    setPatientFullName('');
    setPatientDob('');
    setCommentary('');
    setErrorMsg('');
    setReceipt(null);
    onClearPreselection();
  };

  const handleStep1Next = () => {
    if (!uid) {
      onRequireSignIn();
      return;
    }
    if (!selectedDoctor || !selectedClinic) {
      setErrorMsg('Please choose a direction, service, doctor, and clinic to continue.');
      return;
    }
    if (clinicIsOnHold) {
      setErrorMsg(
        `${selectedClinic.name} is currently on hold due to an unsettled subscription and cannot accept bookings.`,
      );
      return;
    }
    setErrorMsg('');
    ensureWorkingDateSelected(selectedDoctor);
    setStep(2);
  };

  const handleStep2Next = () => {
    if (!selectedIsoDate || !selectedTime) {
      setErrorMsg('Please choose an available date and time slot.');
      return;
    }
    setErrorMsg('');
    setStep(3);
  };

  const handleSelectExistingPatient = (patientId: string) => {
    setLinkedPatientId(patientId);
    const p = patients.find((item) => item.id === patientId);
    if (p) {
      setBookedByName(p.fullName);
      setPhone(p.phone === 'Not provided' ? '' : p.phone);
      setIsAnotherPerson(false);
      setPatientFullName('');
    }
  };

  const handleSubmitBooking = async () => {
    if (!uid) {
      onRequireSignIn();
      return;
    }
    if (!selectedDoctor || !selectedClinic) {
      setErrorMsg('Doctor or clinic selection is incomplete.');
      return;
    }
    if (clinicIsOnHold) {
      setErrorMsg(
        `${selectedClinic.name} is currently on hold and cannot accept bookings.`,
      );
      return;
    }

    const cleanBookedBy = bookedByName.trim();
    const cleanPhone = phone.trim();
    const finalPatientName = isAnotherPerson ? patientFullName.trim() : cleanBookedBy;

    if (cleanBookedBy.length < 2) {
      setErrorMsg('Please enter your last name and first name.');
      return;
    }
    if (cleanPhone.length < 5) {
      setErrorMsg('Please enter a valid telephone number.');
      return;
    }
    if (isAnotherPerson && finalPatientName.length < 2) {
      setErrorMsg('Please enter the patient’s full name.');
      return;
    }

    const liveSlots = computeDoctorSlotsForDate(
      selectedDoctor,
      selectedIsoDate,
      bookedSlots,
      scheduleBlocks,
    );
    const chosenSlot = liveSlots.find((s) => s.time === selectedTime);
    if (!chosenSlot || !chosenSlot.available) {
      setErrorMsg('That time slot was just reserved. Please go back and select another slot.');
      return;
    }

    const matchedExisting =
      patients.find((p) => p.id === linkedPatientId) ||
      patients.find(
        (p) =>
          p.fullName.toLowerCase() === finalPatientName.toLowerCase() &&
          p.phone.replace(/\D/g, '') === cleanPhone.replace(/\D/g, ''),
      ) ||
      null;

    setSubmitting(true);
    setErrorMsg('');
    try {
      const result = await bookAppointment(uid, {
        direction: selectedDoctor.direction,
        serviceName: serviceName || selectedDoctor.services[0] || 'Consultation',
        doctor: selectedDoctor,
        clinic: selectedClinic,
        date: selectedIsoDate,
        time: selectedTime,
        bookedByName: cleanBookedBy,
        patientName: finalPatientName,
        patientDob: patientDob.trim(),
        phone: cleanPhone,
        isAnotherPerson,
        commentary: commentary.trim(),
        existingPatient: matchedExisting,
      });

      const dateOption = formatDateOption(selectedIsoDate);
      setReceipt({
        recordNumber: result.recordNumber,
        doctorSpecialty: selectedDoctor.specialtyTitle,
        doctorName: selectedDoctor.fullName,
        dateFullLabel: dateOption.fullLabel,
        time: selectedTime,
        clinicAddress: selectedClinic.address,
        clinicId: selectedClinic.id,
        patientName: finalPatientName,
      });
      setStep(4);
      onClearPreselection();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to complete booking.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleShareReceipt = async () => {
    if (!receipt) return;
    const summary = [
      `Vela Clinic — Appointment Confirmation`,
      `Record Number: ${receipt.recordNumber}`,
      `Patient: ${receipt.patientName}`,
      `Specialist: ${receipt.doctorSpecialty} - ${receipt.doctorName}`,
      `When: ${receipt.dateFullLabel} at ${receipt.time}`,
      `Address: ${receipt.clinicAddress}`,
    ].join('\n');

    if (navigator.share) {
      try {
        await navigator.share({
          title: `Appointment ${receipt.recordNumber}`,
          text: summary,
        });
        return;
      } catch {
        // Fallback to clipboard
      }
    }

    await navigator.clipboard.writeText(summary);
    setCopiedShare(true);
    window.setTimeout(() => setCopiedShare(false), 2400);
  };

  const visibleDates = upcomingDates.slice(dateWindowStart, dateWindowStart + 3);

  const stepHeaders: { num: 1 | 2 | 3 | 4; label: string }[] = [
    { num: 1, label: 'Step 1 / Choosing specialty, services, doctors & locations' },
    { num: 2, label: 'Step 2 / Choose the date and time' },
    { num: 3, label: 'Step 3 / Contact information' },
    { num: 4, label: 'Step 4 / Thanks' },
  ];

  return (
    <section className="py-6 sm:py-10">
      <div className="text-center mb-6 sm:mb-8">
        <h1 className="font-display text-3xl sm:text-4xl font-bold text-[#0B1F51] tracking-tight text-balance">
          Making an appointment
        </h1>
        <p className="mt-2 text-sm text-slate-600 max-w-xl mx-auto">
          Select a clinic location, choose a specialist and real-time slot, and complete your visit reservation.
        </p>
      </div>

      {/* Step Indicator Strip */}
      <div className="max-w-[1020px] mx-auto mb-5 overflow-x-auto">
        <div className="flex items-center justify-between gap-4 min-w-[640px] px-2 text-xs">
          {stepHeaders.map((item) => {
            const isCurrent = step === item.num;
            const isCompleted = step > item.num;
            return (
              <button
                key={item.num}
                type="button"
                disabled={item.num > step && step !== 4}
                onClick={() => {
                  if (item.num < step && step !== 4) setStep(item.num);
                }}
                className={`text-left transition-colors whitespace-nowrap shrink-0 pb-1.5 border-b-2 ${
                  isCurrent
                    ? 'border-[#0B1F51] text-[#0B1F51] font-semibold'
                    : isCompleted
                      ? 'border-[#C5DFFF] text-[#0B1F51]/80 hover:text-[#0B1F51]'
                      : 'border-transparent text-slate-400 cursor-default'
                }`}
              >
                {item.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* Main Wizard Card */}
      <div className="max-w-[1020px] mx-auto bg-[#F7F9FC] rounded-[24px] border border-[#E2E8F0] shadow-[0_14px_40px_rgba(11,31,81,0.08)] p-5 sm:p-8 space-y-6">
        {errorMsg && (
          <div
            role="alert"
            className="flex items-start gap-2.5 rounded-2xl border border-red-200 bg-red-50/90 px-4 py-3 text-sm text-red-800"
          >
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-red-600" />
            <span>{errorMsg}</span>
          </div>
        )}

        {/* STEP 1 */}
        {step === 1 && (
          <>
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 lg:gap-8 items-stretch">
              <div className="lg:col-span-5">
                <DoctorPortraitIllustration
                  doctorName={selectedDoctor?.fullName}
                  specialty={selectedDoctor?.specialtyTitle || direction}
                  room={selectedDoctor?.room}
                  clinicName={selectedClinic?.name}
                  locationLabel={selectedClinic?.locationLabel}
                  profilePictureUrl={selectedDoctor?.profilePictureUrl}
                  coverPhotoUrl={selectedClinic?.coverPhotoUrl}
                  clinicPhotoUrl={selectedClinic?.clinicPhotoUrl}
                  isOnHold={clinicIsOnHold}
                />
              </div>

              <div className="lg:col-span-7 flex flex-col justify-between py-1">
                <div>
                  <h2 className="font-display text-2xl font-bold text-[#0B1F51]">
                    Make an Appointment
                  </h2>
                  <p className="text-xs text-slate-500 mt-1 mb-5">Step 1 of 3</p>

                  {doctors.length === 0 ? (
                    <div className="rounded-2xl border border-slate-200 bg-white p-6 text-center">
                      <p className="text-sm font-medium text-[#0B1F51]">
                        {uid
                          ? 'Your clinic catalog has no active doctors yet.'
                          : 'Sign in with Google to access your clinic catalog and live booking schedule.'}
                      </p>
                      <p className="text-xs text-slate-500 mt-1.5 mb-4">
                        {uid
                          ? isAdmin
                            ? 'Load starter clinic branches, doctors, and patient records from the workspace bar above, or add doctors in Doctor Schedules.'
                            : 'The clinic has not published active specialists yet. Please check back shortly.'
                          : 'Once signed in with Google, you can book appointments, view your bookings, and manage your profile.'}
                      </p>
                      {!uid ? (
                        <button
                          type="button"
                          onClick={onRequireSignIn}
                          className="px-5 py-2.5 rounded-full bg-[#0B1F51] text-white text-sm font-medium hover:bg-[#132d6e] transition-colors"
                        >
                          Sign In with Google
                        </button>
                      ) : (
                        isAdmin &&
                        onSeedStarterClinic && (
                          <button
                            type="button"
                            disabled={seeding}
                            onClick={onSeedStarterClinic}
                            className="px-5 py-2.5 rounded-full bg-[#0B1F51] text-white text-sm font-medium hover:bg-[#132d6e] disabled:opacity-60 transition-colors"
                          >
                            {seeding ? 'Loading Catalog...' : 'Load Starter Clinic Catalog'}
                          </button>
                        )
                      )}
                    </div>
                  ) : (
                    <div className="space-y-4">
                      {/* Clinic first or synced selector */}
                      <div>
                        <label
                          htmlFor="booking-clinic"
                          className="block text-xs font-medium text-slate-600 mb-1.5"
                        >
                          Clinic
                        </label>
                        <div className="relative">
                          <select
                            id="booking-clinic"
                            value={clinicId}
                            onChange={(e) => handleClinicChange(e.target.value)}
                            className="w-full appearance-none rounded-xl bg-white border border-slate-200 px-4 py-3 pr-10 text-sm text-[#0B1F51] focus:border-[#0B1F51] focus:outline-none transition-colors"
                          >
                            <option value="">Choose a clinic</option>
                            {clinics.map((c) => {
                              const sub = evaluateClinicSubscription(c);
                              return (
                                <option key={c.id} value={c.id}>
                                  {c.name} — {c.locationLabel || c.city}
                                  {!sub.canAcceptBookings ? ' (On Hold)' : ''}
                                </option>
                              );
                            })}
                          </select>
                          <ChevronDown className="w-4 h-4 text-slate-400 pointer-events-none absolute right-3.5 top-1/2 -translate-y-1/2" />
                        </div>
                      </div>

                      {/* Direction */}
                      <div>
                        <label
                          htmlFor="booking-direction"
                          className="block text-xs font-medium text-slate-600 mb-1.5"
                        >
                          Direction
                        </label>
                        <div className="relative">
                          <select
                            id="booking-direction"
                            value={direction}
                            onChange={(e) => handleDirectionChange(e.target.value)}
                            className="w-full appearance-none rounded-xl bg-white border border-slate-200 px-4 py-3 pr-10 text-sm text-[#0B1F51] focus:border-[#0B1F51] focus:outline-none transition-colors"
                          >
                            <option value="">Choose a direction</option>
                            {directions.map((dir) => (
                              <option key={dir} value={dir}>
                                {dir}
                              </option>
                            ))}
                          </select>
                          <ChevronDown className="w-4 h-4 text-slate-400 pointer-events-none absolute right-3.5 top-1/2 -translate-y-1/2" />
                        </div>
                      </div>

                      {/* Service */}
                      <div>
                        <label
                          htmlFor="booking-service"
                          className="block text-xs font-medium text-slate-600 mb-1.5"
                        >
                          Service
                        </label>
                        <div className="relative">
                          <select
                            id="booking-service"
                            value={serviceName}
                            onChange={(e) => handleServiceChange(e.target.value)}
                            className="w-full appearance-none rounded-xl bg-white border border-slate-200 px-4 py-3 pr-10 text-sm text-[#0B1F51] focus:border-[#0B1F51] focus:outline-none transition-colors"
                          >
                            <option value="">Choose a service</option>
                            {availableServices.map((srv) => (
                              <option key={srv} value={srv}>
                                {srv}
                              </option>
                            ))}
                          </select>
                          <ChevronDown className="w-4 h-4 text-slate-400 pointer-events-none absolute right-3.5 top-1/2 -translate-y-1/2" />
                        </div>
                      </div>

                      {/* Doctor */}
                      <div>
                        <label
                          htmlFor="booking-doctor"
                          className="block text-xs font-medium text-slate-600 mb-1.5"
                        >
                          Doctor
                        </label>
                        <div className="relative">
                          <select
                            id="booking-doctor"
                            value={selectedDoctor?.id || doctorId}
                            onChange={(e) => handleDoctorChange(e.target.value)}
                            className="w-full appearance-none rounded-xl bg-white border border-slate-200 px-4 py-3 pr-10 text-sm text-[#0B1F51] focus:border-[#0B1F51] focus:outline-none transition-colors"
                          >
                            <option value="">Choose a doctor</option>
                            {(filteredDoctors.length > 0 ? filteredDoctors : activeDoctors).map(
                              (docItem) => (
                                <option key={docItem.id} value={docItem.id}>
                                  {docItem.fullName} ({docItem.specialtyTitle})
                                </option>
                              ),
                            )}
                          </select>
                          <ChevronDown className="w-4 h-4 text-slate-400 pointer-events-none absolute right-3.5 top-1/2 -translate-y-1/2" />
                        </div>
                      </div>

                      {clinicIsOnHold && selectedClinic && (
                        <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-xs text-red-900 flex items-start gap-2.5">
                          <PauseCircle className="w-4 h-4 text-red-600 shrink-0 mt-0.5" />
                          <div>
                            <p className="font-semibold">
                              {selectedClinic.name} is temporarily on hold
                            </p>
                            <p className="mt-0.5 text-red-800">
                              {clinicSubscription?.holdReason ||
                                'New bookings are paused until this clinic settles its overdue subscription balance.'}
                            </p>
                          </div>
                        </div>
                      )}
                    </div>
                  )}
                </div>

                <div className="mt-7 grid grid-cols-2 gap-4">
                  <button
                    type="button"
                    onClick={handleResetWizard}
                    className="py-3 px-6 rounded-full bg-[#C5DFFF] text-[#0B1F51] text-xs sm:text-sm font-semibold tracking-wide hover:bg-[#b1d2fc] transition-colors whitespace-nowrap"
                  >
                    CLOSE
                  </button>
                  <button
                    type="button"
                    disabled={clinicIsOnHold}
                    onClick={handleStep1Next}
                    className="py-3 px-6 rounded-full bg-[#0B1F51] text-white text-xs sm:text-sm font-semibold tracking-wide hover:bg-[#132d6e] disabled:opacity-45 disabled:cursor-not-allowed transition-colors inline-flex items-center justify-center gap-2.5 whitespace-nowrap"
                  >
                    <span>NEXT</span>
                    <span className="w-5 h-5 rounded-full bg-white text-[#0B1F51] inline-flex items-center justify-center">
                      <ArrowRight className="w-3.5 h-3.5" />
                    </span>
                  </button>
                </div>
              </div>
            </div>

            {/* Selected Clinic Cover/Photo + Interactive Google Map */}
            {clinics.length > 0 && (
              <div className="pt-5 border-t border-slate-200/80 grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
                {selectedClinic ? (
                  <div className="lg:col-span-5 rounded-2xl border border-slate-200 bg-white overflow-hidden flex flex-col">
                    {isSafeImageUrl(selectedClinic.coverPhotoUrl) && (
                      <div className="relative h-28 w-full bg-[#EAF3FF]">
                        <img
                          src={selectedClinic.coverPhotoUrl}
                          alt={`${selectedClinic.name} cover`}
                          className="w-full h-full object-cover"
                        />
                        {isSafeImageUrl(selectedClinic.clinicPhotoUrl) && (
                          <img
                            src={selectedClinic.clinicPhotoUrl}
                            alt={selectedClinic.name}
                            className="w-14 h-14 rounded-xl object-cover border-2 border-white shadow-md absolute -bottom-5 left-4 bg-white"
                          />
                        )}
                      </div>
                    )}
                    <div
                      className={`p-4 ${
                        isSafeImageUrl(selectedClinic.coverPhotoUrl) &&
                        isSafeImageUrl(selectedClinic.clinicPhotoUrl)
                          ? 'pt-7'
                          : ''
                      }`}
                    >
                      <p className="font-display text-sm font-bold text-[#0B1F51]">
                        {selectedClinic.name}
                      </p>
                      <p className="text-xs text-slate-600 mt-1 flex items-center gap-1.5">
                        <MapPin className="w-3.5 h-3.5 text-[#0B1F51] shrink-0" />
                        <span>
                          {selectedClinic.locationLabel
                            ? `${selectedClinic.locationLabel} · ${selectedClinic.address}`
                            : selectedClinic.address}
                        </span>
                      </p>
                      <p className="text-xs text-slate-500 mt-1 flex items-center gap-1.5">
                        <Clock className="w-3.5 h-3.5 shrink-0" />
                        <span>
                          {selectedClinic.hours} · {selectedClinic.phone}
                        </span>
                      </p>
                    </div>
                  </div>
                ) : (
                  <div className="lg:col-span-5 rounded-2xl border border-slate-200 bg-white p-4 flex flex-col justify-center">
                    <p className="font-display text-sm font-bold text-[#0B1F51]">
                      Clinic Locations Map
                    </p>
                    <p className="text-xs text-slate-600 mt-1">
                      Select a clinic from the dropdown or click a branch pin on the Google Map to preview its doctor portrait and details.
                    </p>
                  </div>
                )}

                <div className="lg:col-span-7">
                  <ClinicMapViewer
                    clinics={clinics}
                    selectedClinicId={selectedClinic?.id}
                    onSelectClinic={(id) => handleClinicChange(id)}
                    heightClassName="h-[220px]"
                  />
                </div>
              </div>
            )}
          </>
        )}

        {/* STEP 2 */}
        {step === 2 && (
          <div className="max-w-xl mx-auto py-2">
            <h2 className="font-display text-2xl font-bold text-[#0B1F51]">
              Make an Appointment
            </h2>
            <p className="text-xs text-slate-500 mt-1">
              Step 2 of 3 · {selectedDoctor?.fullName} ({selectedDoctor?.workingDays.join(', ')})
            </p>

            <h3 className="text-sm font-medium text-[#0B1F51] mt-6 mb-4">
              Choose a date and time
            </h3>

            <div className="flex items-center justify-between gap-2 bg-white rounded-full border border-slate-200 px-2 py-1.5 mb-6">
              <button
                type="button"
                aria-label="Previous dates"
                disabled={dateWindowStart === 0}
                onClick={() => setDateWindowStart((prev) => Math.max(0, prev - 1))}
                className="w-8 h-8 rounded-full flex items-center justify-center text-slate-500 hover:bg-slate-100 disabled:opacity-35 transition-colors shrink-0"
              >
                <ChevronLeft className="w-4 h-4" />
              </button>

              <div className="grid grid-cols-3 gap-1.5 flex-1">
                {visibleDates.map((d) => {
                  const isSelected = d.isoDate === selectedIsoDate;
                  const daySlots = computeDoctorSlotsForDate(
                    selectedDoctor,
                    d.isoDate,
                    bookedSlots,
                    scheduleBlocks,
                  );
                  const hasOpen = daySlots.some((s) => s.available);
                  return (
                    <button
                      key={d.isoDate}
                      type="button"
                      onClick={() => {
                        setSelectedIsoDate(d.isoDate);
                        setSelectedTime('');
                        setErrorMsg('');
                      }}
                      className={`px-2 sm:px-3 py-2 rounded-full text-xs sm:text-sm font-medium transition-colors whitespace-nowrap truncate ${
                        isSelected
                          ? 'bg-[#C5DFFF] text-[#0B1F51] font-semibold'
                          : hasOpen
                            ? 'text-[#0B1F51] hover:bg-slate-100'
                            : 'text-slate-400 hover:bg-slate-50'
                      }`}
                    >
                      {d.pillLabel}
                    </button>
                  );
                })}
              </div>

              <button
                type="button"
                aria-label="Next dates"
                disabled={dateWindowStart + 3 >= upcomingDates.length}
                onClick={() =>
                  setDateWindowStart((prev) => Math.min(upcomingDates.length - 3, prev + 1))
                }
                className="w-8 h-8 rounded-full flex items-center justify-center text-slate-500 hover:bg-slate-100 disabled:opacity-35 transition-colors shrink-0"
              >
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>

            {slots.length === 0 ? (
              <div className="rounded-2xl border border-slate-200 bg-white p-8 text-center mb-8">
                <p className="text-sm font-medium text-[#0B1F51]">
                  No clinic hours scheduled for this date.
                </p>
                <p className="text-xs text-slate-500 mt-1">
                  {selectedDoctor?.fullName} works {selectedDoctor?.workingDays.join(', ')}. Choose another date above.
                </p>
              </div>
            ) : (
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 mb-8">
                {slots.map((slot) => {
                  const isSelected = selectedTime === slot.time;
                  return (
                    <button
                      key={slot.time}
                      type="button"
                      disabled={!slot.available}
                      onClick={() => {
                        setSelectedTime(slot.time);
                        setErrorMsg('');
                      }}
                      title={
                        slot.status === 'booked'
                          ? 'Already booked'
                          : slot.status === 'blocked'
                            ? slot.block?.reason || 'Blocked'
                            : slot.status === 'break'
                              ? 'Doctor break'
                              : 'Available slot'
                      }
                      className={`py-2.5 px-3 rounded-full text-sm font-mono tabular-nums transition-colors min-h-[42px] ${
                        isSelected
                          ? 'bg-[#C5DFFF] text-[#0B1F51] font-semibold ring-1 ring-[#0B1F51]/20'
                          : slot.available
                            ? 'bg-white border border-slate-200 text-[#0B1F51] hover:bg-[#EAF3FF]'
                            : 'bg-slate-100 text-slate-400 cursor-not-allowed line-through'
                      }`}
                    >
                      {slot.time}
                    </button>
                  );
                })}
              </div>
            )}

            <div className="grid grid-cols-2 gap-4">
              <button
                type="button"
                onClick={() => {
                  setErrorMsg('');
                  setStep(1);
                }}
                className="py-3 px-6 rounded-full bg-[#C5DFFF] text-[#0B1F51] text-xs sm:text-sm font-semibold tracking-wide hover:bg-[#b1d2fc] transition-colors whitespace-nowrap"
              >
                BACK
              </button>
              <button
                type="button"
                onClick={handleStep2Next}
                className="py-3 px-6 rounded-full bg-[#0B1F51] text-white text-xs sm:text-sm font-semibold tracking-wide hover:bg-[#132d6e] transition-colors inline-flex items-center justify-center gap-2.5 whitespace-nowrap"
              >
                <span>NEXT</span>
                <span className="w-5 h-5 rounded-full bg-white text-[#0B1F51] inline-flex items-center justify-center">
                  <ArrowRight className="w-3.5 h-3.5" />
                </span>
              </button>
            </div>
          </div>
        )}

        {/* STEP 3 */}
        {step === 3 && (
          <div className="max-w-xl mx-auto py-2">
            <h2 className="font-display text-2xl font-bold text-[#0B1F51]">
              Make an Appointment
            </h2>
            <p className="text-xs text-slate-500 mt-1 mb-5">
              Step 3 of 3 · {formatDateOption(selectedIsoDate).fullLabel} at{' '}
              <span className="font-mono tabular-nums">{selectedTime}</span>
            </p>

            {patients.length > 0 && (
              <div className="mb-4">
                <label
                  htmlFor="existing-patient-select"
                  className="block text-xs font-medium text-slate-600 mb-1.5"
                >
                  Link existing patient record (optional)
                </label>
                <div className="relative">
                  <select
                    id="existing-patient-select"
                    value={linkedPatientId}
                    onChange={(e) => handleSelectExistingPatient(e.target.value)}
                    className="w-full appearance-none rounded-xl bg-white border border-slate-200 px-4 py-2.5 pr-10 text-sm text-[#0B1F51] focus:border-[#0B1F51] focus:outline-none"
                  >
                    <option value="">Create new patient or search existing...</option>
                    {patients.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.fullName} · {p.mrn} · {p.phone}
                      </option>
                    ))}
                  </select>
                  <ChevronDown className="w-4 h-4 text-slate-400 pointer-events-none absolute right-3.5 top-1/2 -translate-y-1/2" />
                </div>
              </div>
            )}

            <div className="space-y-4">
              <div>
                <label
                  htmlFor="booking-fullname"
                  className="block text-xs font-medium text-slate-600 mb-1.5"
                >
                  Last name and first name
                </label>
                <input
                  id="booking-fullname"
                  type="text"
                  value={bookedByName}
                  onChange={(e) => {
                    setBookedByName(e.target.value);
                    if (linkedPatientId) setLinkedPatientId('');
                  }}
                  placeholder="Last name and first name"
                  maxLength={120}
                  className="w-full rounded-xl bg-white border border-slate-200 px-4 py-3 text-sm text-[#0B1F51] placeholder:text-slate-400 focus:border-[#0B1F51] focus:outline-none"
                />
              </div>

              <div>
                <label
                  htmlFor="booking-phone"
                  className="block text-xs font-medium text-slate-600 mb-1.5"
                >
                  Telephone
                </label>
                <input
                  id="booking-phone"
                  type="tel"
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  placeholder="Telephone"
                  maxLength={40}
                  className="w-full rounded-xl bg-white border border-slate-200 px-4 py-3 text-sm text-[#0B1F51] placeholder:text-slate-400 focus:border-[#0B1F51] focus:outline-none"
                />
              </div>

              <label className="flex items-center gap-2.5 text-sm text-[#0B1F51] cursor-pointer py-1 select-none">
                <input
                  type="checkbox"
                  checked={isAnotherPerson}
                  onChange={(e) => {
                    setIsAnotherPerson(e.target.checked);
                    if (e.target.checked) setLinkedPatientId('');
                  }}
                  className="w-4 h-4 rounded border-slate-300 text-[#0B1F51] focus:ring-[#0B1F51]"
                />
                <span>The patient is another person</span>
              </label>

              {isAnotherPerson && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 p-4 rounded-2xl bg-white border border-slate-200">
                  <div>
                    <label
                      htmlFor="patient-another-name"
                      className="block text-xs font-medium text-slate-600 mb-1"
                    >
                      Patient full name
                    </label>
                    <input
                      id="patient-another-name"
                      type="text"
                      value={patientFullName}
                      onChange={(e) => setPatientFullName(e.target.value)}
                      placeholder="Patient last & first name"
                      maxLength={120}
                      className="w-full rounded-xl bg-[#F7F9FC] border border-slate-200 px-3.5 py-2.5 text-sm text-[#0B1F51] focus:border-[#0B1F51] focus:outline-none"
                    />
                  </div>
                  <div>
                    <label
                      htmlFor="patient-another-dob"
                      className="block text-xs font-medium text-slate-600 mb-1"
                    >
                      Patient date of birth
                    </label>
                    <input
                      id="patient-another-dob"
                      type="date"
                      value={patientDob}
                      onChange={(e) => setPatientDob(e.target.value)}
                      className="w-full rounded-xl bg-[#F7F9FC] border border-slate-200 px-3.5 py-2.5 text-sm text-[#0B1F51] focus:border-[#0B1F51] focus:outline-none"
                    />
                  </div>
                </div>
              )}

              <div>
                <label
                  htmlFor="booking-commentary"
                  className="block text-xs font-medium text-slate-600 mb-1.5"
                >
                  Commentary
                </label>
                <textarea
                  id="booking-commentary"
                  rows={3}
                  value={commentary}
                  onChange={(e) => setCommentary(e.target.value)}
                  placeholder="Commentary (symptoms, visit reason, preparation notes)"
                  maxLength={600}
                  className="w-full rounded-xl bg-white border border-slate-200 px-4 py-3 text-sm text-[#0B1F51] placeholder:text-slate-400 focus:border-[#0B1F51] focus:outline-none resize-none"
                />
              </div>
            </div>

            <div className="mt-7 grid grid-cols-2 gap-4">
              <button
                type="button"
                onClick={() => {
                  setErrorMsg('');
                  setStep(2);
                }}
                className="py-3 px-6 rounded-full bg-[#C5DFFF] text-[#0B1F51] text-xs sm:text-sm font-semibold tracking-wide hover:bg-[#b1d2fc] transition-colors whitespace-nowrap"
              >
                BACK
              </button>
              <button
                type="button"
                disabled={submitting}
                onClick={handleSubmitBooking}
                className="py-3 px-6 rounded-full bg-[#0B1F51] text-white text-xs sm:text-sm font-semibold tracking-wide hover:bg-[#132d6e] disabled:opacity-60 transition-colors inline-flex items-center justify-center gap-2.5 whitespace-nowrap"
              >
                <span>{submitting ? 'SAVING...' : 'SIGN UP'}</span>
                <span className="w-5 h-5 rounded-full bg-white text-[#0B1F51] inline-flex items-center justify-center">
                  <ArrowRight className="w-3.5 h-3.5" />
                </span>
              </button>
            </div>
          </div>
        )}

        {/* STEP 4: THANKS FOR RECORDING */}
        {step === 4 && receipt && (
          <div className="max-w-xl mx-auto text-center py-4 space-y-5">
            <h2 className="font-display text-2xl sm:text-3xl font-bold text-[#0B1F51]">
              Thanks for recording!
            </h2>

            <ConsultationSuccessIllustration />

            <div className="space-y-2.5 text-sm text-[#0B1F51]">
              <p>
                Your record number:{' '}
                <span className="font-mono tabular-nums font-bold">
                  {receipt.recordNumber}
                </span>
              </p>
              <p className="text-slate-700 leading-relaxed">
                You have successfully made an appointment with:{' '}
                <span className="font-semibold text-[#0B1F51]">
                  {receipt.doctorSpecialty} - {receipt.doctorName}
                </span>
              </p>
              <p className="text-slate-700 leading-relaxed">
                Reception will take place: on{' '}
                <span className="font-semibold text-[#0B1F51]">
                  {receipt.dateFullLabel}
                </span>
                , at{' '}
                <span className="font-mono tabular-nums font-semibold text-[#0B1F51]">
                  {receipt.time}
                </span>{' '}
                at the address -{' '}
                <span className="font-semibold text-[#0B1F51]">
                  {receipt.clinicAddress}
                </span>
              </p>
            </div>

            <div className="text-left">
              <ClinicMapViewer
                clinics={clinics}
                selectedClinicId={receipt.clinicId}
                heightClassName="h-[190px]"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              <button
                type="button"
                onClick={() => {
                  handleResetWizard();
                  onGoToAppointments();
                }}
                className="py-3 px-6 rounded-full bg-[#C5DFFF] text-[#0B1F51] text-xs sm:text-sm font-semibold tracking-wide hover:bg-[#b1d2fc] transition-colors whitespace-nowrap"
              >
                TO THE MAIN PAGE
              </button>
              <button
                type="button"
                onClick={handleShareReceipt}
                className="py-3 px-6 rounded-full bg-[#0B1F51] text-white text-xs sm:text-sm font-semibold tracking-wide hover:bg-[#132d6e] transition-colors inline-flex items-center justify-center gap-2 whitespace-nowrap"
              >
                {copiedShare ? (
                  <>
                    <Check className="w-4 h-4" />
                    <span>COPIED DETAILS</span>
                  </>
                ) : (
                  <>
                    <Share2 className="w-4 h-4" />
                    <span>SEND</span>
                  </>
                )}
              </button>
            </div>
          </div>
        )}
      </div>
    </section>
  );
}
