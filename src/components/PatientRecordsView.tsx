import {
  AlertTriangle,
  CalendarPlus,
  Check,
  CheckCircle2,
  Download,
  FileText,
  FileUp,
  Pencil,
  Plus,
  Search,
  Upload,
  UserPlus,
  X,
} from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import {
  addPatientVisit,
  createPatient,
  importPatientsBatch,
  loadPatientVisits,
  updatePatient,
} from '../services/clinicService';
import {
  APPOINTMENT_STATUS_LABELS,
  BLOOD_TYPES,
  GENDERS,
  type Appointment,
  type BloodType,
  type Doctor,
  type Gender,
  type Patient,
  type PatientVisit,
} from '../types/clinic';
import {
  buildPatientCsvTemplate,
  buildPatientsCsv,
  buildPatientsJson,
  downloadTextFile,
  parsePatientImportFile,
  type PatientImportRow,
} from '../utils/patientIO';
import { formatIsoDate } from '../utils/schedule';

interface PatientRecordsViewProps {
  uid: string | null;
  patients: Patient[];
  doctors: Doctor[];
  appointments: Appointment[];
  initialSelectedPatientId: string | null;
  onClearInitialPatient: () => void;
  onBookForPatient: (patient: Patient) => void;
  onRequireSignIn: () => void;
}

export function PatientRecordsView({
  uid,
  patients,
  doctors,
  appointments,
  initialSelectedPatientId,
  onClearInitialPatient,
  onBookForPatient,
  onRequireSignIn,
}: PatientRecordsViewProps) {
  const [searchQuery, setSearchQuery] = useState('');
  const [bloodFilter, setBloodFilter] = useState('');
  const [selectedPatientId, setSelectedPatientId] = useState<string | null>(null);

  // Patient visits state
  const [visits, setVisits] = useState<PatientVisit[]>([]);
  const [loadingVisits, setLoadingVisits] = useState(false);

  // Edit patient modal/inline state
  const [editingChart, setEditingChart] = useState(false);
  const [editForm, setEditForm] = useState({
    fullName: '',
    phone: '',
    email: '',
    dateOfBirth: '',
    gender: 'Unspecified' as Gender,
    bloodType: 'Unknown' as BloodType,
    allergies: '',
    chronicConditions: '',
    emergencyContact: '',
    address: '',
    notes: '',
  });
  const [savingPatient, setSavingPatient] = useState(false);
  const [savedNotice, setSavedNotice] = useState('');

  // New Patient Modal state
  const [showNewPatient, setShowNewPatient] = useState(false);
  const [newPatientForm, setNewPatientForm] = useState({
    fullName: '',
    phone: '',
    email: '',
    dateOfBirth: '',
    gender: 'Unspecified' as Gender,
    bloodType: 'Unknown' as BloodType,
    allergies: 'None reported',
    chronicConditions: 'None reported',
    emergencyContact: '',
    address: '',
    notes: '',
  });
  const [creatingPatient, setCreatingPatient] = useState(false);

  // New Visit Note Form state
  const [showAddVisit, setShowAddVisit] = useState(false);
  const [visitDoctorId, setVisitDoctorId] = useState('');
  const [visitDate, setVisitDate] = useState(formatIsoDate(new Date()));
  const [visitVitals, setVisitVitals] = useState('');
  const [visitComplaint, setVisitComplaint] = useState('');
  const [visitDiagnosis, setVisitDiagnosis] = useState('');
  const [visitPrescription, setVisitPrescription] = useState('');
  const [visitFollowUp, setVisitFollowUp] = useState('');
  const [savingVisit, setSavingVisit] = useState(false);

  // Import / Export state
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [showImportModal, setShowImportModal] = useState(false);
  const [importFileName, setImportFileName] = useState('');
  const [importRows, setImportRows] = useState<PatientImportRow[]>([]);
  const [importParseError, setImportParseError] = useState('');
  const [duplicateMode, setDuplicateMode] = useState<'skip' | 'update'>('skip');
  const [importing, setImporting] = useState(false);
  const [importResultSummary, setImportResultSummary] = useState('');

  useEffect(() => {
    if (initialSelectedPatientId) {
      setSelectedPatientId(initialSelectedPatientId);
      onClearInitialPatient();
    }
  }, [initialSelectedPatientId, onClearInitialPatient]);

  const filteredPatients = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return patients.filter((p) => {
      if (bloodFilter && p.bloodType !== bloodFilter) return false;
      if (!q) return true;
      return (
        p.fullName.toLowerCase().includes(q) ||
        p.mrn.toLowerCase().includes(q) ||
        p.phone.toLowerCase().includes(q) ||
        p.allergies.toLowerCase().includes(q)
      );
    });
  }, [patients, searchQuery, bloodFilter]);

  const selectedPatient = useMemo(
    () => patients.find((p) => p.id === selectedPatientId) || null,
    [patients, selectedPatientId],
  );

  const patientAppointments = useMemo(() => {
    if (!selectedPatient) return [];
    return appointments
      .filter((a) => a.patientId === selectedPatient.id)
      .sort((a, b) => `${b.date} ${b.time}`.localeCompare(`${a.date} ${a.time}`));
  }, [appointments, selectedPatient]);

  // Load clinical visit notes when patient is selected
  useEffect(() => {
    if (!uid || !selectedPatient) {
      setVisits([]);
      return;
    }
    setEditingChart(false);
    setEditForm({
      fullName: selectedPatient.fullName,
      phone: selectedPatient.phone,
      email: selectedPatient.email,
      dateOfBirth: selectedPatient.dateOfBirth,
      gender: selectedPatient.gender,
      bloodType: selectedPatient.bloodType,
      allergies: selectedPatient.allergies,
      chronicConditions: selectedPatient.chronicConditions,
      emergencyContact: selectedPatient.emergencyContact,
      address: selectedPatient.address,
      notes: selectedPatient.notes,
    });
    if (!visitDoctorId && doctors[0]) {
      setVisitDoctorId(doctors[0].id);
    }

    let cancelled = false;
    setLoadingVisits(true);
    loadPatientVisits(selectedPatient.id)
      .then((res) => {
        if (!cancelled) setVisits(res);
      })
      .finally(() => {
        if (!cancelled) setLoadingVisits(false);
      });
    return () => {
      cancelled = true;
    };
  }, [uid, selectedPatient, doctors, visitDoctorId]);

  const handleSavePatientEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!uid || !selectedPatient) return;
    setSavingPatient(true);
    try {
      await updatePatient(selectedPatient.id, editForm);
      setEditingChart(false);
      setSavedNotice('Patient chart updated');
      window.setTimeout(() => setSavedNotice(''), 2400);
    } finally {
      setSavingPatient(false);
    }
  };

  const handleCreatePatient = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!uid) return onRequireSignIn();
    if (newPatientForm.fullName.trim().length < 2 || newPatientForm.phone.trim().length < 5) {
      return;
    }
    setCreatingPatient(true);
    try {
      const created = await createPatient(uid, newPatientForm);
      setSelectedPatientId(created.id);
      setShowNewPatient(false);
      setNewPatientForm({
        fullName: '',
        phone: '',
        email: '',
        dateOfBirth: '',
        gender: 'Unspecified',
        bloodType: 'Unknown',
        allergies: 'None reported',
        chronicConditions: 'None reported',
        emergencyContact: '',
        address: '',
        notes: '',
      });
    } finally {
      setCreatingPatient(false);
    }
  };

  const handleAddVisit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!uid || !selectedPatient) return;
    const docObj = doctors.find((d) => d.id === visitDoctorId) || doctors[0];
    if (!docObj || !visitComplaint.trim() || !visitDiagnosis.trim()) return;
    setSavingVisit(true);
    try {
      await addPatientVisit(uid, selectedPatient, {
        doctorId: docObj.id,
        doctorName: docObj.fullName,
        visitDate,
        vitals: visitVitals,
        chiefComplaint: visitComplaint,
        diagnosis: visitDiagnosis,
        prescription: visitPrescription,
        followUpNotes: visitFollowUp,
      });
      const updated = await loadPatientVisits(selectedPatient.id);
      setVisits(updated);
      setVisitVitals('');
      setVisitComplaint('');
      setVisitDiagnosis('');
      setVisitPrescription('');
      setVisitFollowUp('');
      setShowAddVisit(false);
    } finally {
      setSavingVisit(false);
    }
  };

  const appointmentCountByPatient = useMemo(() => {
    const counts = new Map<string, number>();
    appointments.forEach((a) => {
      counts.set(a.patientId, (counts.get(a.patientId) || 0) + 1);
    });
    return counts;
  }, [appointments]);

  const validImportRows = useMemo(
    () => importRows.filter((r) => r.valid),
    [importRows],
  );
  const invalidImportRows = useMemo(
    () => importRows.filter((r) => !r.valid),
    [importRows],
  );

  const handleExportCsv = () => {
    if (filteredPatients.length === 0) return;
    const today = formatIsoDate(new Date());
    downloadTextFile(
      buildPatientsCsv(filteredPatients),
      `vela-clinic-patients-${today}.csv`,
      'text/csv;charset=utf-8;',
    );
  };

  const handleExportJson = () => {
    if (filteredPatients.length === 0) return;
    const today = formatIsoDate(new Date());
    downloadTextFile(
      buildPatientsJson(filteredPatients),
      `vela-clinic-patients-${today}.json`,
      'application/json;charset=utf-8;',
    );
  };

  const handleDownloadTemplate = () => {
    downloadTextFile(
      buildPatientCsvTemplate(),
      'vela-clinic-patient-import-template.csv',
      'text/csv;charset=utf-8;',
    );
  };

  const resetImportModal = () => {
    setShowImportModal(false);
    setImportFileName('');
    setImportRows([]);
    setImportParseError('');
    if (fileInputRef.current) {
      fileInputRef.current.value = '';
    }
  };

  const handleImportFileChange = async (
    e: React.ChangeEvent<HTMLInputElement>,
  ) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setImportFileName(file.name);
    setImportParseError('');
    setImportRows([]);
    try {
      const content = await file.text();
      const parsed = parsePatientImportFile(file.name, content);
      if (parsed.length === 0) {
        setImportParseError('No patient records were found in the selected file.');
        return;
      }
      setImportRows(parsed);
    } catch (err) {
      setImportParseError(
        err instanceof Error ? err.message : 'Unable to parse the selected file.',
      );
    }
  };

  const handleConfirmImport = async () => {
    if (!uid) {
      onRequireSignIn();
      return;
    }
    if (validImportRows.length === 0) return;
    setImporting(true);
    setImportParseError('');
    try {
      const result = await importPatientsBatch(
        uid,
        validImportRows,
        patients,
        duplicateMode,
      );
      setImportResultSummary(
        `Import complete: ${result.created} created, ${result.updated} updated, ${result.skipped} skipped.`,
      );
      resetImportModal();
    } catch (err) {
      setImportParseError(
        err instanceof Error ? err.message : 'Failed to import patient records.',
      );
    } finally {
      setImporting(false);
    }
  };

  return (
    <section className="py-6 sm:py-8">
      {/* Header */}
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4 mb-6">
        <div>
          <h1 className="font-display text-2xl sm:text-3xl font-bold text-[#0B1F51] tracking-tight">
            Patient Records
          </h1>
          <p className="text-sm text-slate-600 mt-1">
            Electronic health directory with allergies, chronic baselines, and chronological visit notes.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={handleExportCsv}
            disabled={filteredPatients.length === 0}
            className="inline-flex items-center gap-1.5 px-4 py-2.5 min-h-[42px] rounded-full bg-white border border-slate-200 text-[#0B1F51] text-xs sm:text-sm font-semibold hover:bg-[#F7F9FC] disabled:opacity-45 disabled:cursor-not-allowed transition-colors whitespace-nowrap"
          >
            <Download className="w-4 h-4" />
            <span>Export CSV</span>
          </button>
          <button
            type="button"
            onClick={handleExportJson}
            disabled={filteredPatients.length === 0}
            className="inline-flex items-center gap-1.5 px-4 py-2.5 min-h-[42px] rounded-full bg-white border border-slate-200 text-[#0B1F51] text-xs sm:text-sm font-semibold hover:bg-[#F7F9FC] disabled:opacity-45 disabled:cursor-not-allowed transition-colors whitespace-nowrap"
          >
            <Download className="w-4 h-4" />
            <span>Export JSON</span>
          </button>
          <button
            type="button"
            onClick={() => (uid ? setShowImportModal(true) : onRequireSignIn())}
            className="inline-flex items-center gap-1.5 px-4 py-2.5 min-h-[42px] rounded-full bg-[#C5DFFF] text-[#0B1F51] text-xs sm:text-sm font-semibold hover:bg-[#b5d4fb] transition-colors whitespace-nowrap"
          >
            <Upload className="w-4 h-4" />
            <span>Import</span>
          </button>
          <button
            type="button"
            onClick={() => (uid ? setShowNewPatient(true) : onRequireSignIn())}
            className="inline-flex items-center gap-2 px-5 py-2.5 min-h-[42px] rounded-full bg-[#0B1F51] text-white text-xs sm:text-sm font-semibold hover:bg-[#132d6e] transition-colors whitespace-nowrap"
          >
            <UserPlus className="w-4 h-4" />
            <span>Register Patient</span>
          </button>
        </div>
      </div>

      {importResultSummary && (
        <div className="mb-5 rounded-2xl border border-emerald-200 bg-emerald-50/80 px-4 py-3 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 text-sm font-medium text-emerald-900">
            <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0" />
            <span className="tabular-nums">{importResultSummary}</span>
          </div>
          <button
            type="button"
            onClick={() => setImportResultSummary('')}
            aria-label="Dismiss import notice"
            className="p-1.5 rounded-lg text-emerald-800 hover:bg-emerald-100 transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Search & Blood Type Filter */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 mb-6">
        <div className="relative sm:col-span-2">
          <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search by name, MRN, phone, or allergy..."
            className="w-full rounded-xl bg-[#F7F9FC] border border-slate-200 pl-10 pr-4 py-2.5 text-sm text-[#0B1F51] placeholder:text-slate-400 focus:border-[#0B1F51] focus:bg-white focus:outline-none"
          />
        </div>
        <select
          aria-label="Filter by blood type"
          value={bloodFilter}
          onChange={(e) => setBloodFilter(e.target.value)}
          className="w-full rounded-xl bg-[#F7F9FC] border border-slate-200 px-3.5 py-2.5 text-sm text-[#0B1F51] focus:border-[#0B1F51] focus:bg-white focus:outline-none"
        >
          <option value="">All Blood Types</option>
          {BLOOD_TYPES.map((bt) => (
            <option key={bt} value={bt}>
              Blood Type: {bt}
            </option>
          ))}
        </select>
      </div>

      {patients.length === 0 ? (
        <div className="rounded-[24px] border border-slate-200 bg-[#F7F9FC] p-10 text-center">
          <FileText className="w-8 h-8 text-[#0B1F51]/60 mx-auto mb-3" />
          <h2 className="font-display text-lg font-semibold text-[#0B1F51]">
            {uid ? 'No patient records found' : 'Sign in to access patient records'}
          </h2>
          <p className="text-sm text-slate-600 mt-1 max-w-md mx-auto">
            {uid
              ? 'Register a patient manually or book an appointment to generate an automatic patient medical chart.'
              : 'Patient medical records are encrypted and restricted to authenticated clinic staff.'}
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Patient Directory Table / List */}
          <div
            className={`${
              selectedPatient ? 'lg:col-span-6' : 'lg:col-span-12'
            } rounded-[24px] border border-slate-200 bg-white overflow-hidden`}
          >
            {/* Desktop Table */}
            <div className="hidden md:block overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="bg-[#F7F9FC] border-b border-slate-200 text-xs font-medium text-slate-500">
                    <th className="py-3 px-4">MRN</th>
                    <th className="py-3 px-4">Patient</th>
                    <th className="py-3 px-4">Blood</th>
                    <th className="py-3 px-4">Allergies</th>
                    <th className="py-3 px-4 text-right">Appts</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-sm">
                  {filteredPatients.map((p) => {
                    const active = selectedPatient?.id === p.id;
                    const count = appointmentCountByPatient.get(p.id) || 0;
                    const hasAllergy =
                      p.allergies && p.allergies.toLowerCase() !== 'none reported';
                    return (
                      <tr
                        key={p.id}
                        onClick={() => setSelectedPatientId(p.id)}
                        className={`cursor-pointer transition-colors ${
                          active ? 'bg-[#EAF3FF]' : 'hover:bg-[#F7F9FC]'
                        }`}
                      >
                        <td className="py-3.5 px-4 font-mono text-xs tabular-nums text-slate-500 whitespace-nowrap">
                          {p.mrn}
                        </td>
                        <td className="py-3.5 px-4">
                          <div className="font-semibold text-[#0B1F51]">{p.fullName}</div>
                          <div className="text-xs text-slate-500 font-mono tabular-nums">
                            {p.phone}
                          </div>
                        </td>
                        <td className="py-3.5 px-4 font-mono text-xs tabular-nums text-[#0B1F51]">
                          {p.bloodType}
                        </td>
                        <td className="py-3.5 px-4 text-xs">
                          <span
                            className={
                              hasAllergy ? 'text-amber-800 font-medium' : 'text-slate-500'
                            }
                          >
                            {p.allergies || 'None reported'}
                          </span>
                        </td>
                        <td className="py-3.5 px-4 text-right font-mono text-xs tabular-nums text-[#0B1F51]">
                          {count}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            {/* Mobile Card List */}
            <div className="md:hidden divide-y divide-slate-100">
              {filteredPatients.map((p) => {
                const active = selectedPatient?.id === p.id;
                const count = appointmentCountByPatient.get(p.id) || 0;
                return (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => setSelectedPatientId(p.id)}
                    className={`w-full text-left p-4 transition-colors ${
                      active ? 'bg-[#EAF3FF]' : 'hover:bg-[#F7F9FC]'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-semibold text-sm text-[#0B1F51]">
                        {p.fullName}
                      </span>
                      <span className="font-mono text-xs tabular-nums text-slate-500">
                        {p.mrn}
                      </span>
                    </div>
                    <div className="text-xs text-slate-500 mt-1 flex items-center justify-between">
                      <span>
                        {p.phone} · {p.bloodType}
                      </span>
                      <span className="tabular-nums">{count} visits</span>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Patient Medical Chart Detail Panel */}
          {selectedPatient && (
            <div className="lg:col-span-6 rounded-[24px] border border-slate-200 bg-[#F7F9FC] p-5 sm:p-7 space-y-6">
              <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3 pb-4 border-b border-slate-200/80">
                <div>
                  <p className="text-xs font-mono tabular-nums text-slate-500">
                    {selectedPatient.mrn} · {selectedPatient.gender} · Blood {selectedPatient.bloodType}
                    {selectedPatient.dateOfBirth ? ` · DOB ${selectedPatient.dateOfBirth}` : ''}
                  </p>
                  <h2 className="font-display text-xl font-bold text-[#0B1F51] mt-1">
                    {selectedPatient.fullName}
                  </h2>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setEditingChart((prev) => !prev)}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full bg-white border border-slate-200 text-xs font-semibold text-[#0B1F51] hover:bg-slate-50"
                  >
                    <Pencil className="w-3.5 h-3.5" />
                    <span>{editingChart ? 'Cancel' : 'Edit Chart'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => onBookForPatient(selectedPatient)}
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-[#0B1F51] text-white text-xs font-semibold hover:bg-[#132d6e]"
                  >
                    <CalendarPlus className="w-3.5 h-3.5" />
                    <span>Book Visit</span>
                  </button>
                  <button
                    type="button"
                    aria-label="Close chart"
                    onClick={() => setSelectedPatientId(null)}
                    className="p-2 rounded-full text-slate-400 hover:text-[#0B1F51] hover:bg-white"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
              </div>

              {savedNotice && (
                <div className="inline-flex items-center gap-1.5 text-xs font-medium text-emerald-700">
                  <Check className="w-4 h-4" />
                  <span>{savedNotice}</span>
                </div>
              )}

              {editingChart ? (
                <form onSubmit={handleSavePatientEdit} className="space-y-3 bg-white rounded-2xl p-4 border border-slate-200">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-medium text-slate-600 mb-1">
                        Full Name
                      </label>
                      <input
                        required
                        value={editForm.fullName}
                        onChange={(e) => setEditForm({ ...editForm, fullName: e.target.value })}
                        className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm text-[#0B1F51]"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-slate-600 mb-1">
                        Telephone
                      </label>
                      <input
                        required
                        value={editForm.phone}
                        onChange={(e) => setEditForm({ ...editForm, phone: e.target.value })}
                        className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm text-[#0B1F51]"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-slate-600 mb-1">
                        Date of Birth
                      </label>
                      <input
                        type="date"
                        value={editForm.dateOfBirth}
                        onChange={(e) => setEditForm({ ...editForm, dateOfBirth: e.target.value })}
                        className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm text-[#0B1F51]"
                      />
                    </div>
                    <div className="grid grid-cols-2 gap-2">
                      <div>
                        <label className="block text-xs font-medium text-slate-600 mb-1">
                          Gender
                        </label>
                        <select
                          value={editForm.gender}
                          onChange={(e) =>
                            setEditForm({ ...editForm, gender: e.target.value as Gender })
                          }
                          className="w-full rounded-xl border border-slate-200 px-2.5 py-2 text-sm text-[#0B1F51]"
                        >
                          {GENDERS.map((g) => (
                            <option key={g} value={g}>
                              {g}
                            </option>
                          ))}
                        </select>
                      </div>
                      <div>
                        <label className="block text-xs font-medium text-slate-600 mb-1">
                          Blood
                        </label>
                        <select
                          value={editForm.bloodType}
                          onChange={(e) =>
                            setEditForm({ ...editForm, bloodType: e.target.value as BloodType })
                          }
                          className="w-full rounded-xl border border-slate-200 px-2.5 py-2 text-sm text-[#0B1F51]"
                        >
                          {BLOOD_TYPES.map((bt) => (
                            <option key={bt} value={bt}>
                              {bt}
                            </option>
                          ))}
                        </select>
                      </div>
                    </div>
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-600 mb-1">
                      Allergies
                    </label>
                    <input
                      value={editForm.allergies}
                      onChange={(e) => setEditForm({ ...editForm, allergies: e.target.value })}
                      className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm text-[#0B1F51]"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-600 mb-1">
                      Chronic Conditions
                    </label>
                    <input
                      value={editForm.chronicConditions}
                      onChange={(e) =>
                        setEditForm({ ...editForm, chronicConditions: e.target.value })
                      }
                      className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm text-[#0B1F51]"
                    />
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-medium text-slate-600 mb-1">
                        Email
                      </label>
                      <input
                        type="email"
                        value={editForm.email}
                        onChange={(e) => setEditForm({ ...editForm, email: e.target.value })}
                        className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm text-[#0B1F51]"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-slate-600 mb-1">
                        Emergency Contact
                      </label>
                      <input
                        value={editForm.emergencyContact}
                        onChange={(e) =>
                          setEditForm({ ...editForm, emergencyContact: e.target.value })
                        }
                        className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm text-[#0B1F51]"
                      />
                    </div>
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-600 mb-1">
                      Address
                    </label>
                    <input
                      value={editForm.address}
                      onChange={(e) => setEditForm({ ...editForm, address: e.target.value })}
                      className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm text-[#0B1F51]"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-600 mb-1">
                      Clinical Baseline Notes
                    </label>
                    <textarea
                      rows={2}
                      value={editForm.notes}
                      onChange={(e) => setEditForm({ ...editForm, notes: e.target.value })}
                      className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm text-[#0B1F51]"
                    />
                  </div>
                  <div className="flex justify-end gap-2 pt-2">
                    <button
                      type="submit"
                      disabled={savingPatient}
                      className="px-5 py-2 rounded-full bg-[#0B1F51] text-white text-xs font-semibold"
                    >
                      {savingPatient ? 'Saving...' : 'Save Medical Record'}
                    </button>
                  </div>
                </form>
              ) : (
                <div className="space-y-4">
                  {/* Allergy Callout (subtle hairline alert, no thick left bar) */}
                  {selectedPatient.allergies &&
                    selectedPatient.allergies.toLowerCase() !== 'none reported' && (
                      <div className="rounded-2xl border border-amber-200 bg-amber-50/80 px-4 py-3 flex items-start gap-2.5 text-xs text-amber-900">
                        <AlertTriangle className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
                        <div>
                          <span className="font-semibold">Allergy Alert:</span>{' '}
                          {selectedPatient.allergies}
                        </div>
                      </div>
                    )}

                  <dl className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs bg-white rounded-2xl border border-slate-200 p-4">
                    <div>
                      <dt className="text-slate-500">Telephone</dt>
                      <dd className="font-mono tabular-nums text-[#0B1F51] font-medium mt-0.5">
                        {selectedPatient.phone}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-slate-500">Email</dt>
                      <dd className="text-[#0B1F51] font-medium mt-0.5 truncate">
                        {selectedPatient.email || '—'}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-slate-500">Chronic Conditions</dt>
                      <dd className="text-[#0B1F51] font-medium mt-0.5">
                        {selectedPatient.chronicConditions || 'None reported'}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-slate-500">Emergency Contact</dt>
                      <dd className="text-[#0B1F51] font-medium mt-0.5">
                        {selectedPatient.emergencyContact || '—'}
                      </dd>
                    </div>
                    <div className="sm:col-span-2">
                      <dt className="text-slate-500">Address & Baseline Notes</dt>
                      <dd className="text-[#0B1F51] mt-0.5 leading-relaxed">
                        {selectedPatient.address ? `${selectedPatient.address} · ` : ''}
                        {selectedPatient.notes || 'No baseline notes recorded.'}
                      </dd>
                    </div>
                  </dl>
                </div>
              )}

              {/* Clinical Visit Notes */}
              <div>
                <div className="flex items-center justify-between mb-3">
                  <h3 className="font-display text-sm font-bold text-[#0B1F51]">
                    Clinical Visit History ({visits.length})
                  </h3>
                  <button
                    type="button"
                    onClick={() => setShowAddVisit((prev) => !prev)}
                    className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full bg-[#C5DFFF] text-[#0B1F51] text-xs font-semibold hover:bg-[#b1d2fc]"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>{showAddVisit ? 'Close Form' : 'Add Visit Note'}</span>
                  </button>
                </div>

                {showAddVisit && (
                  <form
                    onSubmit={handleAddVisit}
                    className="mb-4 rounded-2xl bg-white border border-slate-200 p-4 space-y-3"
                  >
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div>
                        <label className="block text-xs font-medium text-slate-600 mb-1">
                          Attending Doctor
                        </label>
                        <select
                          value={visitDoctorId}
                          onChange={(e) => setVisitDoctorId(e.target.value)}
                          className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm text-[#0B1F51]"
                        >
                          {doctors.map((d) => (
                            <option key={d.id} value={d.id}>
                              {d.fullName}
                            </option>
                          ))}
                        </select>
                      </div>
                      <div>
                        <label className="block text-xs font-medium text-slate-600 mb-1">
                          Visit Date
                        </label>
                        <input
                          type="date"
                          required
                          value={visitDate}
                          onChange={(e) => setVisitDate(e.target.value)}
                          className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm text-[#0B1F51]"
                        />
                      </div>
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-slate-600 mb-1">
                        Vitals (optional)
                      </label>
                      <input
                        value={visitVitals}
                        onChange={(e) => setVisitVitals(e.target.value)}
                        placeholder="BP 120/78 · HR 72 · Temp 36.7°C"
                        className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm text-[#0B1F51]"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-slate-600 mb-1">
                        Chief Complaint
                      </label>
                      <input
                        required
                        value={visitComplaint}
                        onChange={(e) => setVisitComplaint(e.target.value)}
                        placeholder="Primary symptoms or reason for encounter"
                        className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm text-[#0B1F51]"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-slate-600 mb-1">
                        Diagnosis / Assessment
                      </label>
                      <input
                        required
                        value={visitDiagnosis}
                        onChange={(e) => setVisitDiagnosis(e.target.value)}
                        placeholder="Clinical diagnosis"
                        className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm text-[#0B1F51]"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-slate-600 mb-1">
                        Prescription & Plan
                      </label>
                      <input
                        value={visitPrescription}
                        onChange={(e) => setVisitPrescription(e.target.value)}
                        placeholder="Medications, dosage, or lab orders"
                        className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm text-[#0B1F51]"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-slate-600 mb-1">
                        Follow-Up Instructions
                      </label>
                      <input
                        value={visitFollowUp}
                        onChange={(e) => setVisitFollowUp(e.target.value)}
                        placeholder="Return in 4 weeks..."
                        className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm text-[#0B1F51]"
                      />
                    </div>
                    <div className="flex justify-end">
                      <button
                        type="submit"
                        disabled={savingVisit}
                        className="px-5 py-2 rounded-full bg-[#0B1F51] text-white text-xs font-semibold"
                      >
                        {savingVisit ? 'Saving...' : 'Save Visit Note'}
                      </button>
                    </div>
                  </form>
                )}

                {loadingVisits ? (
                  <p className="text-xs text-slate-500 py-3">Loading clinical notes...</p>
                ) : visits.length === 0 ? (
                  <p className="text-xs text-slate-500 bg-white rounded-2xl border border-slate-200 p-4">
                    No clinical visit notes logged yet for this patient.
                  </p>
                ) : (
                  <div className="space-y-3">
                    {visits.map((v) => (
                      <div
                        key={v.id}
                        className="rounded-2xl bg-white border border-slate-200 p-4 text-xs space-y-1.5"
                      >
                        <div className="flex items-center justify-between gap-2 text-slate-500">
                          <span className="font-mono tabular-nums font-medium text-[#0B1F51]">
                            {v.visitDate}
                          </span>
                          <span>{v.doctorName}</span>
                        </div>
                        <p className="text-sm font-semibold text-[#0B1F51]">{v.diagnosis}</p>
                        <p className="text-slate-600">
                          <span className="font-medium text-slate-700">Complaint:</span>{' '}
                          {v.chiefComplaint}
                        </p>
                        {v.vitals && (
                          <p className="font-mono tabular-nums text-slate-500">{v.vitals}</p>
                        )}
                        {v.prescription && (
                          <p className="text-slate-700">
                            <span className="font-medium">Rx:</span> {v.prescription}
                          </p>
                        )}
                        {v.followUpNotes && (
                          <p className="text-slate-500">Follow-up: {v.followUpNotes}</p>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Linked Appointments */}
              <div>
                <h3 className="font-display text-sm font-bold text-[#0B1F51] mb-2.5">
                  Scheduled & Past Bookings ({patientAppointments.length})
                </h3>
                {patientAppointments.length === 0 ? (
                  <p className="text-xs text-slate-500 bg-white rounded-2xl border border-slate-200 p-4">
                    No appointments linked to this patient yet.
                  </p>
                ) : (
                  <div className="rounded-2xl bg-white border border-slate-200 divide-y divide-slate-100">
                    {patientAppointments.map((appt) => (
                      <div
                        key={appt.id}
                        className="p-3.5 flex items-center justify-between gap-3 text-xs"
                      >
                        <div>
                          <p className="font-semibold text-[#0B1F51]">
                            {appt.serviceName} · {appt.doctorName}
                          </p>
                          <p className="text-slate-500 mt-0.5 font-mono tabular-nums">
                            {appt.date} at {appt.time} · #{appt.recordNumber}
                          </p>
                        </div>
                        <span className="font-medium text-[#0B1F51] shrink-0">
                          {APPOINTMENT_STATUS_LABELS[appt.status]}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}
        </div>
      )}

      {/* New Patient Modal */}
      {showNewPatient && (
        <div className="fixed inset-0 z-50 bg-[#0B1F51]/40 backdrop-blur-[2px] flex items-center justify-center p-4">
          <div className="bg-white rounded-[24px] max-w-lg w-full p-6 shadow-2xl border border-slate-200 max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between mb-4">
              <h3 className="font-display text-lg font-bold text-[#0B1F51]">
                Register New Patient
              </h3>
              <button
                type="button"
                aria-label="Close modal"
                onClick={() => setShowNewPatient(false)}
                className="p-2 rounded-full hover:bg-slate-100 text-slate-500"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleCreatePatient} className="space-y-3">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1">
                    Full Name
                  </label>
                  <input
                    required
                    value={newPatientForm.fullName}
                    onChange={(e) =>
                      setNewPatientForm({ ...newPatientForm, fullName: e.target.value })
                    }
                    placeholder="Last name and first name"
                    className="w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm text-[#0B1F51]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1">
                    Telephone
                  </label>
                  <input
                    required
                    value={newPatientForm.phone}
                    onChange={(e) =>
                      setNewPatientForm({ ...newPatientForm, phone: e.target.value })
                    }
                    placeholder="+1 (555) 010-2040"
                    className="w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm text-[#0B1F51]"
                  />
                </div>
              </div>
              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1">
                    Date of Birth
                  </label>
                  <input
                    type="date"
                    value={newPatientForm.dateOfBirth}
                    onChange={(e) =>
                      setNewPatientForm({ ...newPatientForm, dateOfBirth: e.target.value })
                    }
                    className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm text-[#0B1F51]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1">
                    Gender
                  </label>
                  <select
                    value={newPatientForm.gender}
                    onChange={(e) =>
                      setNewPatientForm({
                        ...newPatientForm,
                        gender: e.target.value as Gender,
                      })
                    }
                    className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm text-[#0B1F51]"
                  >
                    {GENDERS.map((g) => (
                      <option key={g} value={g}>
                        {g}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1">
                    Blood Type
                  </label>
                  <select
                    value={newPatientForm.bloodType}
                    onChange={(e) =>
                      setNewPatientForm({
                        ...newPatientForm,
                        bloodType: e.target.value as BloodType,
                      })
                    }
                    className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm text-[#0B1F51]"
                  >
                    {BLOOD_TYPES.map((bt) => (
                      <option key={bt} value={bt}>
                        {bt}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">
                  Allergies
                </label>
                <input
                  value={newPatientForm.allergies}
                  onChange={(e) =>
                    setNewPatientForm({ ...newPatientForm, allergies: e.target.value })
                  }
                  className="w-full rounded-xl border border-slate-200 px-3.5 py-2 text-sm text-[#0B1F51]"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">
                  Chronic Conditions
                </label>
                <input
                  value={newPatientForm.chronicConditions}
                  onChange={(e) =>
                    setNewPatientForm({
                      ...newPatientForm,
                      chronicConditions: e.target.value,
                    })
                  }
                  className="w-full rounded-xl border border-slate-200 px-3.5 py-2 text-sm text-[#0B1F51]"
                />
              </div>
              <div className="pt-2 flex justify-end gap-2.5">
                <button
                  type="button"
                  onClick={() => setShowNewPatient(false)}
                  className="px-4 py-2 rounded-full bg-[#C5DFFF] text-[#0B1F51] text-xs font-semibold"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={creatingPatient}
                  className="px-5 py-2 rounded-full bg-[#0B1F51] text-white text-xs font-semibold"
                >
                  {creatingPatient ? 'Creating...' : 'Create Record'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Import Patient Records Modal */}
      {showImportModal && (
        <div className="fixed inset-0 z-50 bg-[#0B1F51]/35 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="w-full max-w-3xl rounded-[24px] bg-white border border-slate-200 shadow-2xl p-6 max-h-[90vh] overflow-y-auto">
            <div className="flex items-start justify-between gap-4 mb-5">
              <div>
                <h3 className="font-display text-lg font-semibold text-[#0B1F51]">
                  Import Patient Records
                </h3>
                <p className="text-xs text-slate-600 mt-1">
                  Upload a CSV or JSON file to batch-create or update patient charts. Required columns: fullName and phone.
                </p>
              </div>
              <button
                type="button"
                onClick={resetImportModal}
                aria-label="Close import modal"
                className="p-1.5 rounded-lg text-slate-400 hover:text-[#0B1F51] hover:bg-slate-100 transition-colors"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4 mb-5">
              <div className="rounded-2xl border border-dashed border-slate-300 bg-[#F7F9FC] p-4 flex flex-col justify-between gap-3">
                <div>
                  <label
                    htmlFor="patient-import-file"
                    className="block text-xs font-semibold text-[#0B1F51] mb-1.5"
                  >
                    Select CSV or JSON File
                  </label>
                  <input
                    ref={fileInputRef}
                    id="patient-import-file"
                    type="file"
                    accept=".csv,.json,text/csv,application/json"
                    onChange={handleImportFileChange}
                    className="sr-only"
                  />
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 min-h-[44px] rounded-xl bg-white border border-slate-200 text-xs font-semibold text-[#0B1F51] hover:border-[#0B1F51] transition-colors"
                  >
                    <FileUp className="w-4 h-4" />
                    <span className="truncate">
                      {importFileName || 'Choose .csv or .json file'}
                    </span>
                  </button>
                </div>
                <div className="flex items-center justify-between gap-2 pt-1">
                  <span className="text-[11px] text-slate-500">
                    Need the expected column layout?
                  </span>
                  <button
                    type="button"
                    onClick={handleDownloadTemplate}
                    className="inline-flex items-center gap-1 text-xs font-semibold text-[#0B1F51] hover:underline whitespace-nowrap"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>Download CSV Template</span>
                  </button>
                </div>
              </div>

              <div className="rounded-2xl border border-slate-200 bg-[#F7F9FC] p-4 flex flex-col justify-between gap-3">
                <div>
                  <label
                    htmlFor="duplicate-mrn-mode"
                    className="block text-xs font-semibold text-[#0B1F51] mb-1.5"
                  >
                    Duplicate MRN Handling
                  </label>
                  <select
                    id="duplicate-mrn-mode"
                    value={duplicateMode}
                    onChange={(e) =>
                      setDuplicateMode(e.target.value as 'skip' | 'update')
                    }
                    className="w-full rounded-xl bg-white border border-slate-200 px-3 py-2.5 min-h-[44px] text-xs font-medium text-[#0B1F51] focus:border-[#0B1F51] focus:outline-none"
                  >
                    <option value="skip">
                      Skip records whose MRN already exists
                    </option>
                    <option value="update">
                      Update existing charts when MRN matches
                    </option>
                  </select>
                </div>
                <p className="text-[11px] text-slate-500">
                  Rows without an MRN receive an automatically generated MRN-XXXXX identifier.
                </p>
              </div>
            </div>

            {importParseError && (
              <div className="mb-4 rounded-xl border border-red-200 bg-red-50 px-4 py-3 flex items-start gap-2.5 text-xs text-red-800">
                <AlertTriangle className="w-4 h-4 text-red-600 shrink-0 mt-0.5" />
                <span>{importParseError}</span>
              </div>
            )}

            {importRows.length > 0 && (
              <div className="space-y-3 mb-5">
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                  <div className="flex items-center gap-4 tabular-nums">
                    <span className="font-semibold text-[#0B1F51]">
                      Parsed Rows: {importRows.length}
                    </span>
                    <span className="font-semibold text-emerald-700">
                      Valid: {validImportRows.length}
                    </span>
                    {invalidImportRows.length > 0 && (
                      <span className="font-semibold text-red-700">
                        Invalid: {invalidImportRows.length}
                      </span>
                    )}
                  </div>
                  {invalidImportRows.length > 0 && (
                    <span className="text-[11px] text-slate-500">
                      Invalid rows are excluded from import.
                    </span>
                  )}
                </div>

                <div className="rounded-xl border border-slate-200 overflow-hidden">
                  <div className="max-h-64 overflow-auto">
                    <table className="w-full text-left border-collapse text-xs">
                      <thead className="bg-[#F7F9FC] text-slate-600 sticky top-0 border-b border-slate-200">
                        <tr>
                          <th className="py-2.5 px-3 font-semibold whitespace-nowrap">
                            Row
                          </th>
                          <th className="py-2.5 px-3 font-semibold whitespace-nowrap">
                            MRN
                          </th>
                          <th className="py-2.5 px-3 font-semibold whitespace-nowrap">
                            Full Name
                          </th>
                          <th className="py-2.5 px-3 font-semibold whitespace-nowrap">
                            Telephone
                          </th>
                          <th className="py-2.5 px-3 font-semibold whitespace-nowrap">
                            Blood
                          </th>
                          <th className="py-2.5 px-3 font-semibold whitespace-nowrap">
                            Status
                          </th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {importRows.map((row) => (
                          <tr
                            key={`${row.rowNumber}-${row.mrn}`}
                            className={row.valid ? 'bg-white' : 'bg-red-50/50'}
                          >
                            <td className="py-2 px-3 tabular-nums text-slate-500">
                              {row.rowNumber}
                            </td>
                            <td className="py-2 px-3 font-mono text-[11px] text-[#0B1F51] whitespace-nowrap">
                              {row.mrn}
                            </td>
                            <td className="py-2 px-3 font-medium text-[#0B1F51]">
                              {row.fullName || '—'}
                            </td>
                            <td className="py-2 px-3 tabular-nums text-slate-700 whitespace-nowrap">
                              {row.phone || '—'}
                            </td>
                            <td className="py-2 px-3 text-slate-700 whitespace-nowrap">
                              {row.bloodType}
                            </td>
                            <td className="py-2 px-3">
                              {row.valid ? (
                                <span className="inline-flex items-center gap-1 text-emerald-700 font-medium whitespace-nowrap">
                                  <Check className="w-3.5 h-3.5" />
                                  Ready
                                </span>
                              ) : (
                                <span className="text-red-700 font-medium">
                                  {row.error}
                                </span>
                              )}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              </div>
            )}

            <div className="pt-2 flex flex-wrap items-center justify-end gap-2.5">
              <button
                type="button"
                onClick={resetImportModal}
                disabled={importing}
                className="px-4 py-2.5 min-h-[42px] rounded-full bg-[#C5DFFF] text-[#0B1F51] text-xs font-semibold hover:bg-[#b5d4fb] transition-colors whitespace-nowrap"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleConfirmImport}
                disabled={importing || validImportRows.length === 0}
                className="inline-flex items-center gap-1.5 px-5 py-2.5 min-h-[42px] rounded-full bg-[#0B1F51] text-white text-xs font-semibold hover:bg-[#132d6e] disabled:opacity-45 disabled:cursor-not-allowed transition-colors whitespace-nowrap tabular-nums"
              >
                <Upload className="w-3.5 h-3.5" />
                <span>
                  {importing
                    ? 'Importing...'
                    : `Import ${validImportRows.length} Record${validImportRows.length === 1 ? '' : 's'}`}
                </span>
              </button>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
