import {
  Calendar,
  Check,
  ClipboardList,
  MapPin,
  Share2,
  XCircle,
} from 'lucide-react';
import { useMemo, useState } from 'react';
import { updateAppointmentStatus } from '../services/clinicService';
import {
  APPOINTMENT_STATUS_LABELS,
  type Appointment,
  type AppointmentStatus,
} from '../types/clinic';
import { formatDateOption } from '../utils/schedule';

interface CustomerBookingsViewProps {
  uid: string | null;
  appointments: Appointment[];
  onBookNew: () => void;
  onRequireSignIn: () => void;
}

const STATUS_STYLE: Record<AppointmentStatus, string> = {
  scheduled: 'text-[#0B1F51] bg-[#EAF3FF] border-[#C5DFFF]',
  checked_in: 'text-amber-900 bg-amber-50 border-amber-200',
  completed: 'text-emerald-900 bg-emerald-50 border-emerald-200',
  cancelled: 'text-red-800 bg-red-50 border-red-200',
};

export function CustomerBookingsView({
  uid,
  appointments,
  onBookNew,
  onRequireSignIn,
}: CustomerBookingsViewProps) {
  const [statusFilter, setStatusFilter] = useState<'all' | AppointmentStatus>('all');
  const [cancellingId, setCancellingId] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const sorted = useMemo(
    () =>
      [...appointments]
        .sort((a, b) => `${b.date} ${b.time}`.localeCompare(`${a.date} ${a.time}`))
        .filter((a) => (statusFilter === 'all' ? true : a.status === statusFilter)),
    [appointments, statusFilter],
  );

  const counts = useMemo(() => {
    const res = { total: 0, upcoming: 0, completed: 0 };
    appointments.forEach((a) => {
      res.total += 1;
      if (a.status === 'scheduled' || a.status === 'checked_in') res.upcoming += 1;
      if (a.status === 'completed') res.completed += 1;
    });
    return res;
  }, [appointments]);

  const handleCancel = async (appt: Appointment) => {
    if (!uid) return;
    setCancellingId(appt.id);
    try {
      await updateAppointmentStatus(
        appt,
        'cancelled',
        appt.roomNumber,
        appt.commentary,
        false,
      );
    } finally {
      setCancellingId(null);
    }
  };

  const handleCopy = async (appt: Appointment) => {
    const dateLabel = formatDateOption(appt.date).fullLabel;
    const text = [
      `Vela Clinic — Appointment Details`,
      `Record Number: ${appt.recordNumber}`,
      `Patient: ${appt.patientName}`,
      `Doctor: ${appt.doctorSpecialty} - ${appt.doctorName}`,
      `When: ${dateLabel} at ${appt.time}`,
      `Clinic: ${appt.clinicName} (${appt.clinicAddress})`,
      `Status: ${APPOINTMENT_STATUS_LABELS[appt.status]}`,
    ].join('\n');
    await navigator.clipboard.writeText(text);
    setCopiedId(appt.id);
    window.setTimeout(() => setCopiedId(null), 2000);
  };

  if (!uid) {
    return (
      <section className="py-10">
        <div className="max-w-lg mx-auto rounded-[24px] border border-slate-200 bg-[#F7F9FC] p-8 text-center">
          <ClipboardList className="w-8 h-8 text-[#0B1F51]/60 mx-auto mb-3" />
          <h1 className="font-display text-xl font-bold text-[#0B1F51]">
            Sign In to View Your Bookings
          </h1>
          <p className="text-sm text-slate-600 mt-1.5 mb-5">
            Log in with your Google (Gmail) account to see your upcoming clinic appointments, record numbers, and visit confirmations.
          </p>
          <button
            type="button"
            onClick={onRequireSignIn}
            className="px-6 py-2.5 rounded-full bg-[#0B1F51] text-white text-sm font-semibold hover:bg-[#132d6e] transition-colors"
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
            My Bookings
          </h1>
          <p className="text-sm text-slate-600 mt-1">
            Review your scheduled appointments, clinic addresses, and visit statuses.
          </p>
        </div>
        <button
          type="button"
          onClick={onBookNew}
          className="px-5 py-2.5 rounded-full bg-[#0B1F51] text-white text-xs sm:text-sm font-semibold hover:bg-[#132d6e] transition-colors whitespace-nowrap self-start sm:self-auto"
        >
          Make Appointment
        </button>
      </div>

      {/* 3-Column Summary Strip */}
      <div className="grid grid-cols-3 border border-slate-200 rounded-[20px] bg-[#F7F9FC] divide-x divide-slate-200">
        <div className="p-4 sm:p-5">
          <p className="text-xs text-slate-500">Total Bookings</p>
          <p className="font-display text-2xl font-bold text-[#0B1F51] tabular-nums mt-1">
            {counts.total}
          </p>
        </div>
        <div className="p-4 sm:p-5">
          <p className="text-xs text-slate-500">Upcoming</p>
          <p className="font-display text-2xl font-bold text-[#0B1F51] tabular-nums mt-1">
            {counts.upcoming}
          </p>
        </div>
        <div className="p-4 sm:p-5">
          <p className="text-xs text-slate-500">Completed</p>
          <p className="font-display text-2xl font-bold text-emerald-700 tabular-nums mt-1">
            {counts.completed}
          </p>
        </div>
      </div>

      {/* Status Filter */}
      <div className="flex items-center gap-1 p-1 bg-[#F7F9FC] border border-slate-200 rounded-xl w-fit max-w-full overflow-x-auto">
        {(
          [
            { id: 'all', label: 'All' },
            { id: 'scheduled', label: 'Scheduled' },
            { id: 'checked_in', label: 'Checked In' },
            { id: 'completed', label: 'Completed' },
            { id: 'cancelled', label: 'Cancelled' },
          ] as const
        ).map((tab) => (
          <button
            key={tab.id}
            type="button"
            onClick={() => setStatusFilter(tab.id)}
            className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-colors whitespace-nowrap ${
              statusFilter === tab.id
                ? 'bg-white text-[#0B1F51] shadow-xs font-semibold'
                : 'text-slate-600 hover:text-[#0B1F51]'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {sorted.length === 0 ? (
        <div className="rounded-[24px] border border-slate-200 bg-[#F7F9FC] p-10 text-center">
          <Calendar className="w-8 h-8 text-[#0B1F51]/60 mx-auto mb-3" />
          <h2 className="font-display text-lg font-semibold text-[#0B1F51]">
            No appointments yet
          </h2>
          <p className="text-sm text-slate-600 mt-1 mb-5">
            Book your first specialist visit in just three quick steps.
          </p>
          <button
            type="button"
            onClick={onBookNew}
            className="px-5 py-2.5 rounded-full bg-[#0B1F51] text-white text-xs sm:text-sm font-semibold hover:bg-[#132d6e]"
          >
            Book Appointment
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {sorted.map((appt) => {
            const dateLabel = formatDateOption(appt.date).fullLabel;
            return (
              <article
                key={appt.id}
                className="rounded-[22px] border border-slate-200 bg-white p-5 flex flex-col justify-between gap-4"
              >
                <div>
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <p className="font-mono text-xs tabular-nums text-slate-500">
                        Record #{appt.recordNumber}
                      </p>
                      <h2 className="font-display text-base font-bold text-[#0B1F51] mt-1">
                        {appt.serviceName}
                      </h2>
                      <p className="text-xs text-slate-600 mt-0.5">
                        {appt.doctorSpecialty} · {appt.doctorName}
                      </p>
                    </div>
                    <span
                      className={`inline-flex items-center px-2.5 py-1 rounded-md border text-xs font-medium shrink-0 ${
                        STATUS_STYLE[appt.status]
                      }`}
                    >
                      {APPOINTMENT_STATUS_LABELS[appt.status]}
                    </span>
                  </div>

                  <div className="mt-4 pt-3.5 border-t border-slate-100 space-y-1.5 text-xs text-slate-700">
                    <p className="flex items-center gap-2">
                      <Calendar className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                      <span>
                        {dateLabel} at{' '}
                        <span className="font-mono tabular-nums font-semibold text-[#0B1F51]">
                          {appt.time}
                        </span>
                      </span>
                    </p>
                    <p className="flex items-center gap-2">
                      <MapPin className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                      <span>
                        {appt.clinicName} — {appt.clinicAddress} ({appt.roomNumber})
                      </span>
                    </p>
                    <p className="text-slate-500 pt-1">
                      Patient: <span className="font-medium text-[#0B1F51]">{appt.patientName}</span>
                    </p>
                    {appt.commentary && (
                      <p className="text-slate-500">Note: {appt.commentary}</p>
                    )}
                  </div>
                </div>

                <div className="flex items-center justify-between gap-2 pt-2 border-t border-slate-100">
                  <button
                    type="button"
                    onClick={() => handleCopy(appt)}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full bg-[#EAF3FF] text-[#0B1F51] text-xs font-semibold hover:bg-[#C5DFFF]"
                  >
                    {copiedId === appt.id ? (
                      <>
                        <Check className="w-3.5 h-3.5" />
                        <span>Copied</span>
                      </>
                    ) : (
                      <>
                        <Share2 className="w-3.5 h-3.5" />
                        <span>Copy Details</span>
                      </>
                    )}
                  </button>

                  {appt.status === 'scheduled' && (
                    <button
                      type="button"
                      disabled={cancellingId === appt.id}
                      onClick={() => handleCancel(appt)}
                      className="inline-flex items-center gap-1 px-3.5 py-2 rounded-full text-red-700 hover:bg-red-50 text-xs font-semibold disabled:opacity-50"
                    >
                      <XCircle className="w-3.5 h-3.5" />
                      <span>{cancellingId === appt.id ? 'Cancelling...' : 'Cancel Visit'}</span>
                    </button>
                  )}
                </div>
              </article>
            );
          })}
        </div>
      )}
    </section>
  );
}
