import { Check, FileText, UserCircle2 } from 'lucide-react';
import { useEffect, useState } from 'react';
import { loadPatientVisits, updatePatient } from '../services/clinicService';
import {
  BLOOD_TYPES,
  GENDERS,
  type BloodType,
  type Gender,
  type Patient,
  type PatientVisit,
} from '../types/clinic';

interface CustomerProfileViewProps {
  uid: string | null;
  customerEmail: string;
  patients: Patient[];
  onRequireSignIn: () => void;
}

export function CustomerProfileView({
  uid,
  customerEmail,
  patients,
  onRequireSignIn,
}: CustomerProfileViewProps) {
  const primaryPatient = patients.find((p) => p.id === uid) || patients[0] || null;
  const [selectedId, setSelectedId] = useState<string>('');
  const activePatient =
    patients.find((p) => p.id === selectedId) || primaryPatient;

  const [form, setForm] = useState({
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
  });
  const [saving, setSaving] = useState(false);
  const [savedMsg, setSavedMsg] = useState('');
  const [visits, setVisits] = useState<PatientVisit[]>([]);
  const [loadingVisits, setLoadingVisits] = useState(false);

  useEffect(() => {
    if (activePatient) {
      setForm({
        fullName: activePatient.fullName,
        phone: activePatient.phone === 'Not provided' ? '' : activePatient.phone,
        email: activePatient.email || customerEmail,
        dateOfBirth: activePatient.dateOfBirth,
        gender: activePatient.gender,
        bloodType: activePatient.bloodType,
        allergies: activePatient.allergies,
        chronicConditions: activePatient.chronicConditions,
        emergencyContact: activePatient.emergencyContact,
        address: activePatient.address,
      });
    }
  }, [activePatient, customerEmail]);

  useEffect(() => {
    if (!uid || !activePatient) {
      setVisits([]);
      return;
    }
    let cancelled = false;
    setLoadingVisits(true);
    loadPatientVisits(activePatient.id, uid)
      .then((res) => {
        if (!cancelled) setVisits(res);
      })
      .finally(() => {
        if (!cancelled) setLoadingVisits(false);
      });
    return () => {
      cancelled = true;
    };
  }, [uid, activePatient]);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activePatient) return;
    setSaving(true);
    setSavedMsg('');
    try {
      await updatePatient(
        activePatient.id,
        {
          ...form,
          phone: form.phone.trim() || 'Not provided',
        },
        false,
      );
      setSavedMsg('Profile saved');
      window.setTimeout(() => setSavedMsg(''), 2500);
    } finally {
      setSaving(false);
    }
  };

  if (!uid) {
    return (
      <section className="py-10">
        <div className="max-w-lg mx-auto rounded-[24px] border border-slate-200 bg-[#F7F9FC] p-8 text-center">
          <UserCircle2 className="w-8 h-8 text-[#0B1F51]/60 mx-auto mb-3" />
          <h1 className="font-display text-xl font-bold text-[#0B1F51]">
            Sign In to View Your Profile
          </h1>
          <p className="text-sm text-slate-600 mt-1.5 mb-5">
            Log in with your Google (Gmail) account to manage your contact details, medical baseline, and visit summaries.
          </p>
          <button
            type="button"
            onClick={onRequireSignIn}
            className="px-6 py-2.5 rounded-full bg-[#0B1F51] text-white text-sm font-semibold hover:bg-[#132d6e]"
          >
            Sign In with Google
          </button>
        </div>
      </section>
    );
  }

  return (
    <section className="py-6 sm:py-8 space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl sm:text-3xl font-bold text-[#0B1F51] tracking-tight">
            My Patient Profile
          </h1>
          <p className="text-sm text-slate-600 mt-1">
            Keep your contact information, allergies, and emergency contact up to date for faster check-ins.
          </p>
        </div>

        {patients.length > 1 && (
          <select
            aria-label="Select patient profile"
            value={activePatient?.id || ''}
            onChange={(e) => setSelectedId(e.target.value)}
            className="rounded-xl bg-[#F7F9FC] border border-slate-200 px-3.5 py-2.5 text-sm text-[#0B1F51]"
          >
            {patients.map((p) => (
              <option key={p.id} value={p.id}>
                {p.fullName} ({p.mrn})
              </option>
            ))}
          </select>
        )}
      </div>

      {activePatient && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Editable Customer Details */}
          <form
            onSubmit={handleSave}
            className="lg:col-span-7 rounded-[24px] border border-slate-200 bg-[#F7F9FC] p-5 sm:p-7 space-y-4"
          >
            <div className="flex items-center justify-between border-b border-slate-200/80 pb-3">
              <div>
                <p className="font-mono text-xs tabular-nums text-slate-500">
                  {activePatient.mrn}
                </p>
                <h2 className="font-display text-lg font-bold text-[#0B1F51]">
                  Personal & Health Details
                </h2>
              </div>
              {savedMsg && (
                <span className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-700">
                  <Check className="w-4 h-4" />
                  {savedMsg}
                </span>
              )}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">
                  Full Name
                </label>
                <input
                  required
                  value={form.fullName}
                  onChange={(e) => setForm({ ...form, fullName: e.target.value })}
                  className="w-full rounded-xl bg-white border border-slate-200 px-3.5 py-2.5 text-sm text-[#0B1F51]"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">
                  Telephone
                </label>
                <input
                  required
                  value={form.phone}
                  onChange={(e) => setForm({ ...form, phone: e.target.value })}
                  placeholder="+1 (555) 000-0000"
                  className="w-full rounded-xl bg-white border border-slate-200 px-3.5 py-2.5 text-sm text-[#0B1F51]"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">
                  Email
                </label>
                <input
                  type="email"
                  value={form.email}
                  onChange={(e) => setForm({ ...form, email: e.target.value })}
                  className="w-full rounded-xl bg-white border border-slate-200 px-3.5 py-2.5 text-sm text-[#0B1F51]"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">
                  Date of Birth
                </label>
                <input
                  type="date"
                  value={form.dateOfBirth}
                  onChange={(e) => setForm({ ...form, dateOfBirth: e.target.value })}
                  className="w-full rounded-xl bg-white border border-slate-200 px-3.5 py-2.5 text-sm text-[#0B1F51]"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">
                  Gender
                </label>
                <select
                  value={form.gender}
                  onChange={(e) =>
                    setForm({ ...form, gender: e.target.value as Gender })
                  }
                  className="w-full rounded-xl bg-white border border-slate-200 px-3.5 py-2.5 text-sm text-[#0B1F51]"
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
                  value={form.bloodType}
                  onChange={(e) =>
                    setForm({ ...form, bloodType: e.target.value as BloodType })
                  }
                  className="w-full rounded-xl bg-white border border-slate-200 px-3.5 py-2.5 text-sm text-[#0B1F51]"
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
                value={form.allergies}
                onChange={(e) => setForm({ ...form, allergies: e.target.value })}
                className="w-full rounded-xl bg-white border border-slate-200 px-3.5 py-2.5 text-sm text-[#0B1F51]"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">
                Chronic Conditions
              </label>
              <input
                value={form.chronicConditions}
                onChange={(e) =>
                  setForm({ ...form, chronicConditions: e.target.value })
                }
                className="w-full rounded-xl bg-white border border-slate-200 px-3.5 py-2.5 text-sm text-[#0B1F51]"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">
                  Emergency Contact
                </label>
                <input
                  value={form.emergencyContact}
                  onChange={(e) =>
                    setForm({ ...form, emergencyContact: e.target.value })
                  }
                  placeholder="Name & phone"
                  className="w-full rounded-xl bg-white border border-slate-200 px-3.5 py-2.5 text-sm text-[#0B1F51]"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">
                  Home Address
                </label>
                <input
                  value={form.address}
                  onChange={(e) => setForm({ ...form, address: e.target.value })}
                  className="w-full rounded-xl bg-white border border-slate-200 px-3.5 py-2.5 text-sm text-[#0B1F51]"
                />
              </div>
            </div>

            <div className="pt-2 flex justify-end">
              <button
                type="submit"
                disabled={saving}
                className="px-6 py-2.5 rounded-full bg-[#0B1F51] text-white text-xs sm:text-sm font-semibold hover:bg-[#132d6e] disabled:opacity-60"
              >
                {saving ? 'Saving...' : 'Save Profile'}
              </button>
            </div>
          </form>

          {/* Read-only Clinical Visit Summaries */}
          <div className="lg:col-span-5 rounded-[24px] border border-slate-200 bg-white p-5 sm:p-6 space-y-4">
            <div className="flex items-center gap-2">
              <FileText className="w-4 h-4 text-[#0B1F51]" />
              <h2 className="font-display text-base font-bold text-[#0B1F51]">
                Visit Summaries ({visits.length})
              </h2>
            </div>

            {loadingVisits ? (
              <p className="text-xs text-slate-500">Loading visit summaries...</p>
            ) : visits.length === 0 ? (
              <p className="text-xs text-slate-500 leading-relaxed">
                Doctor consultation notes and prescriptions from completed visits will appear here automatically.
              </p>
            ) : (
              <div className="space-y-3">
                {visits.map((v) => (
                  <div
                    key={v.id}
                    className="rounded-2xl border border-slate-200 bg-[#F7F9FC] p-4 text-xs space-y-1.5"
                  >
                    <div className="flex items-center justify-between text-slate-500">
                      <span className="font-mono tabular-nums font-semibold text-[#0B1F51]">
                        {v.visitDate}
                      </span>
                      <span>{v.doctorName}</span>
                    </div>
                    <p className="text-sm font-semibold text-[#0B1F51]">{v.diagnosis}</p>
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
        </div>
      )}
    </section>
  );
}
