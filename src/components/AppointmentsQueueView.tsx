import {
  Calendar,
  CalendarClock,
  CheckCircle2,
  ClipboardList,
  Search,
  UserCheck,
  X,
  XCircle,
} from 'lucide-react';
import { useMemo, useState } from 'react';
import {
  rescheduleAppointment,
  updateAppointmentStatus,
} from '../services/clinicService';
import {
  APPOINTMENT_STATUS_LABELS,
  type Appointment,
  type AppointmentStatus,
  type BookedSlot,
  type Clinic,
  type Doctor,
  type ScheduleBlock,
} from '../types/clinic';
import {
  computeDoctorSlotsForDate,
  formatIsoDate,
  generateUpcomingDates,
} from '../utils/schedule';

interface AppointmentsQueueViewProps {
  uid: string | null;
  appointments: Appointment[];
  bookedSlots: BookedSlot[];
  doctors: Doctor[];
  clinics: Clinic[];
  scheduleBlocks: ScheduleBlock[];
  onOpenPatientChart: (patientId: string) => void;
  onNewBooking: () => void;
  onRequireSignIn: () => void;
}

const STATUS_STYLE: Record<AppointmentStatus, string> = {
  scheduled: 'text-[#0B1F51] bg-[#EAF3FF] border-[#C5DFFF]',
  checked_in: 'text-amber-900 bg-amber-50 border-amber-200',
  completed: 'text-emerald-900 bg-emerald-50 border-emerald-200',
  cancelled: 'text-red-800 bg-red-50 border-red-200',
};

export function AppointmentsQueueView({
  uid,
  appointments,
  bookedSlots,
  doctors,
  clinics,
  scheduleBlocks,
  onOpenPatientChart,
  onNewBooking,
  onRequireSignIn,
}: AppointmentsQueueViewProps) {
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | AppointmentStatus>('all');
  const [dateFilter, setDateFilter] = useState('');
  const [updatingId, setUpdatingId] = useState<string | null>(null);

  // Reschedule modal state
  const [rescheduleTarget, setRescheduleTarget] = useState<Appointment | null>(null);
  const [rescheduleDate, setRescheduleDate] = useState(formatIsoDate(new Date()));
  const [rescheduleTime, setRescheduleTime] = useState('');
  const [savingReschedule, setSavingReschedule] = useState(false);

  const upcomingDates = useMemo(() => generateUpcomingDates(14), []);

  const counts = useMemo(() => {
    const summary = { total: 0, scheduled: 0, checked_in: 0, completed: 0 };
    appointments.forEach((a) => {
      summary.total += 1;
      if (a.status === 'scheduled') summary.scheduled += 1;
      if (a.status === 'checked_in') summary.checked_in += 1;
      if (a.status === 'completed') summary.completed += 1;
    });
    return summary;
  }, [appointments]);

  const filteredAppointments = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return [...appointments]
      .sort((a, b) => `${b.date} ${b.time}`.localeCompare(`${a.date} ${a.time}`))
      .filter((a) => {
        if (statusFilter !== 'all' && a.status !== statusFilter) return false;
        if (dateFilter && a.date !== dateFilter) return false;
        if (!q) return true;
        return (
          a.recordNumber.toLowerCase().includes(q) ||
          a.patientName.toLowerCase().includes(q) ||
          a.doctorName.toLowerCase().includes(q) ||
          a.serviceName.toLowerCase().includes(q)
        );
      });
  }, [appointments, searchQuery, statusFilter, dateFilter]);

  const rescheduleDoctor = useMemo(() => {
    if (!rescheduleTarget) return undefined;
    return doctors.find((d) => d.id === rescheduleTarget.doctorId);
  }, [doctors, rescheduleTarget]);

  const rescheduleSlots = useMemo(() => {
    if (!rescheduleDoctor) return [];
    return computeDoctorSlotsForDate(
      rescheduleDoctor,
      rescheduleDate,
      bookedSlots.filter((s) => s.appointmentId !== rescheduleTarget?.id),
      scheduleBlocks,
    );
  }, [rescheduleDoctor, rescheduleDate, bookedSlots, scheduleBlocks, rescheduleTarget]);

  const handleStatusChange = async (appt: Appointment, nextStatus: AppointmentStatus) => {
    if (!uid) return onRequireSignIn();
    setUpdatingId(appt.id);
    try {
      await updateAppointmentStatus(appt, nextStatus, appt.roomNumber, appt.commentary, true);
    } finally {
      setUpdatingId(null);
    }
  };

  const handleConfirmReschedule = async () => {
    if (!uid || !rescheduleTarget || !rescheduleDoctor || !rescheduleTime) return;
    const clinicObj =
      clinics.find((c) => c.id === rescheduleDoctor.clinicId) ||
      clinics.find((c) => c.id === rescheduleTarget.clinicId);
    if (!clinicObj) return;

    setSavingReschedule(true);
    try {
      await rescheduleAppointment(rescheduleTarget, {
        date: rescheduleDate,
        time: rescheduleTime,
        doctor: rescheduleDoctor,
        clinic: clinicObj,
      });
      setRescheduleTarget(null);
      setRescheduleTime('');
    } finally {
      setSavingReschedule(false);
    }
  };

  return (
    <section className="py-6 sm:py-8">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 mb-6">
        <div>
          <h1 className="font-display text-2xl sm:text-3xl font-bold text-[#0B1F51] tracking-tight">
            Appointments & Reception Queue
          </h1>
          <p className="text-sm text-slate-600 mt-1">
            Track scheduled visits, check in arriving patients, reschedule open slots, or open medical charts.
          </p>
        </div>
        <button
          type="button"
          onClick={onNewBooking}
          className="px-5 py-2.5 rounded-full bg-[#0B1F51] text-white text-xs sm:text-sm font-semibold hover:bg-[#132d6e] transition-colors whitespace-nowrap self-start sm:self-auto"
        >
          Make Appointment
        </button>
      </div>

      {/* 4-Column Summary Strip (hairline divided, no nested card clutter) */}
      <div className="grid grid-cols-2 lg:grid-cols-4 border border-slate-200 rounded-[20px] bg-[#F7F9FC] divide-y sm:divide-y-0 sm:divide-x divide-slate-200 mb-6">
        <div className="p-4 sm:p-5">
          <p className="text-xs text-slate-500">Total Bookings</p>
          <p className="font-display text-2xl font-bold text-[#0B1F51] tabular-nums mt-1">
            {counts.total}
          </p>
        </div>
        <div className="p-4 sm:p-5">
          <p className="text-xs text-slate-500">Scheduled</p>
          <p className="font-display text-2xl font-bold text-[#0B1F51] tabular-nums mt-1">
            {counts.scheduled}
          </p>
        </div>
        <div className="p-4 sm:p-5">
          <p className="text-xs text-slate-500">Checked In</p>
          <p className="font-display text-2xl font-bold text-amber-700 tabular-nums mt-1">
            {counts.checked_in}
          </p>
        </div>
        <div className="p-4 sm:p-5">
          <p className="text-xs text-slate-500">Completed</p>
          <p className="font-display text-2xl font-bold text-emerald-700 tabular-nums mt-1">
            {counts.completed}
          </p>
        </div>
      </div>

      {/* Search, Date & Status Segmented Filter */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 mb-6">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 flex-1">
          <div className="relative">
            <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search record #, patient, or doctor..."
              className="w-full rounded-xl bg-[#F7F9FC] border border-slate-200 pl-10 pr-4 py-2.5 text-sm text-[#0B1F51] placeholder:text-slate-400 focus:border-[#0B1F51] focus:bg-white focus:outline-none"
            />
          </div>
          <div className="flex items-center gap-2">
            <input
              type="date"
              aria-label="Filter by date"
              value={dateFilter}
              onChange={(e) => setDateFilter(e.target.value)}
              className="flex-1 rounded-xl bg-[#F7F9FC] border border-slate-200 px-3.5 py-2.5 text-sm text-[#0B1F51] focus:border-[#0B1F51] focus:bg-white focus:outline-none"
            />
            {dateFilter && (
              <button
                type="button"
                onClick={() => setDateFilter('')}
                className="px-3 py-2.5 rounded-xl bg-slate-100 text-xs font-medium text-slate-700 hover:bg-slate-200"
              >
                Clear
              </button>
            )}
          </div>
        </div>

        {/* Segmented Filter Control */}
        <div className="flex items-center gap-1 p-1 bg-[#F7F9FC] border border-slate-200 rounded-xl overflow-x-auto">
          {(
            [
              { id: 'all', label: 'All' },
              { id: 'scheduled', label: 'Scheduled' },
              { id: 'checked_in', label: 'Checked In' },
              { id: 'completed', label: 'Completed' },
              { id: 'cancelled', label: 'Cancelled' },
            ] as const
          ).map((tab) => {
            const active = statusFilter === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setStatusFilter(tab.id)}
                className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                  active
                    ? 'bg-white text-[#0B1F51] shadow-xs font-semibold'
                    : 'text-slate-600 hover:text-[#0B1F51]'
                }`}
              >
                {tab.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* Appointments List / Table */}
      {filteredAppointments.length === 0 ? (
        <div className="rounded-[24px] border border-slate-200 bg-[#F7F9FC] p-10 text-center">
          <ClipboardList className="w-8 h-8 text-[#0B1F51]/60 mx-auto mb-3" />
          <h2 className="font-display text-lg font-semibold text-[#0B1F51]">
            {uid ? 'No matching appointments' : 'Sign in to view clinic appointments'}
          </h2>
          <p className="text-sm text-slate-600 mt-1 max-w-md mx-auto">
            {uid
              ? 'Adjust your filters or book a new appointment using the multi-step booking flow.'
              : 'Authenticate with Google to view live clinic reception bookings and update visit statuses.'}
          </p>
        </div>
      ) : (
        <div className="rounded-[24px] border border-slate-200 bg-white overflow-hidden">
          {/* Desktop Table */}
          <div className="hidden lg:block overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-[#F7F9FC] border-b border-slate-200 text-xs font-medium text-slate-500">
                  <th className="py-3 px-4">Record #</th>
                  <th className="py-3 px-4">Date & Time</th>
                  <th className="py-3 px-4">Patient</th>
                  <th className="py-3 px-4">Specialist & Service</th>
                  <th className="py-3 px-4">Status</th>
                  <th className="py-3 px-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-sm">
                {filteredAppointments.map((appt) => {
                  const isTerminal =
                    appt.status === 'completed' || appt.status === 'cancelled';
                  const busy = updatingId === appt.id;
                  return (
                    <tr key={appt.id} className="hover:bg-[#F7F9FC]/80 transition-colors">
                      <td className="py-3.5 px-4 font-mono text-xs tabular-nums font-semibold text-[#0B1F51] whitespace-nowrap">
                        {appt.recordNumber}
                      </td>
                      <td className="py-3.5 px-4 whitespace-nowrap">
                        <div className="font-mono text-xs tabular-nums font-semibold text-[#0B1F51]">
                          {appt.date} · {appt.time}
                        </div>
                        <div className="text-xs text-slate-500">{appt.roomNumber}</div>
                      </td>
                      <td className="py-3.5 px-4">
                        <button
                          type="button"
                          onClick={() => onOpenPatientChart(appt.patientId)}
                          className="font-semibold text-[#0B1F51] hover:underline text-left"
                        >
                          {appt.patientName}
                        </button>
                        <div className="text-xs text-slate-500 font-mono tabular-nums">
                          {appt.phone}
                        </div>
                      </td>
                      <td className="py-3.5 px-4">
                        <div className="font-medium text-[#0B1F51]">{appt.doctorName}</div>
                        <div className="text-xs text-slate-500 truncate max-w-[240px]">
                          {appt.serviceName} · {appt.clinicName}
                        </div>
                      </td>
                      <td className="py-3.5 px-4 whitespace-nowrap">
                        <span
                          className={`inline-flex items-center px-2.5 py-1 rounded-md border text-xs font-medium ${
                            STATUS_STYLE[appt.status]
                          }`}
                        >
                          {APPOINTMENT_STATUS_LABELS[appt.status]}
                        </span>
                      </td>
                      <td className="py-3.5 px-4 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1.5">
                          {appt.status === 'scheduled' && (
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => handleStatusChange(appt, 'checked_in')}
                              className="px-2.5 py-1.5 rounded-lg bg-[#EAF3FF] text-[#0B1F51] text-xs font-semibold hover:bg-[#C5DFFF] transition-colors"
                            >
                              Check In
                            </button>
                          )}
                          {(appt.status === 'scheduled' || appt.status === 'checked_in') && (
                            <>
                              <button
                                type="button"
                                disabled={busy}
                                onClick={() => handleStatusChange(appt, 'completed')}
                                className="px-2.5 py-1.5 rounded-lg bg-emerald-50 text-emerald-800 text-xs font-semibold hover:bg-emerald-100 transition-colors"
                              >
                                Complete
                              </button>
                              <button
                                type="button"
                                disabled={busy}
                                onClick={() => {
                                  setRescheduleTarget(appt);
                                  setRescheduleDate(appt.date);
                                  setRescheduleTime('');
                                }}
                                className="px-2.5 py-1.5 rounded-lg border border-slate-200 text-slate-700 text-xs font-medium hover:bg-slate-50 transition-colors"
                              >
                                Reschedule
                              </button>
                              <button
                                type="button"
                                disabled={busy}
                                onClick={() => handleStatusChange(appt, 'cancelled')}
                                className="px-2.5 py-1.5 rounded-lg text-red-700 text-xs font-medium hover:bg-red-50 transition-colors"
                              >
                                Cancel
                              </button>
                            </>
                          )}
                          {isTerminal && (
                            <button
                              type="button"
                              onClick={() => onOpenPatientChart(appt.patientId)}
                              className="px-3 py-1.5 rounded-lg border border-slate-200 text-[#0B1F51] text-xs font-medium hover:bg-slate-50"
                            >
                              Open Chart
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          {/* Mobile & Tablet Cards */}
          <div className="lg:hidden divide-y divide-slate-100">
            {filteredAppointments.map((appt) => {
              const busy = updatingId === appt.id;
              return (
                <div key={appt.id} className="p-4 space-y-3">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <span className="font-mono text-xs tabular-nums text-slate-500">
                        #{appt.recordNumber} · {appt.date} at {appt.time}
                      </span>
                      <h3 className="font-semibold text-base text-[#0B1F51] mt-0.5">
                        {appt.patientName}
                      </h3>
                      <p className="text-xs text-slate-600">
                        {appt.doctorName} · {appt.serviceName}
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

                  <div className="flex flex-wrap items-center gap-2 pt-1">
                    <button
                      type="button"
                      onClick={() => onOpenPatientChart(appt.patientId)}
                      className="px-3 py-2 rounded-xl border border-slate-200 text-xs font-medium text-[#0B1F51]"
                    >
                      Chart
                    </button>
                    {appt.status === 'scheduled' && (
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => handleStatusChange(appt, 'checked_in')}
                        className="inline-flex items-center gap-1 px-3 py-2 rounded-xl bg-[#EAF3FF] text-[#0B1F51] text-xs font-semibold"
                      >
                        <UserCheck className="w-3.5 h-3.5" />
                        Check In
                      </button>
                    )}
                    {(appt.status === 'scheduled' || appt.status === 'checked_in') && (
                      <>
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => handleStatusChange(appt, 'completed')}
                          className="inline-flex items-center gap-1 px-3 py-2 rounded-xl bg-emerald-50 text-emerald-800 text-xs font-semibold"
                        >
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          Complete
                        </button>
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => {
                            setRescheduleTarget(appt);
                            setRescheduleDate(appt.date);
                            setRescheduleTime('');
                          }}
                          className="inline-flex items-center gap-1 px-3 py-2 rounded-xl border border-slate-200 text-slate-700 text-xs font-medium"
                        >
                          <CalendarClock className="w-3.5 h-3.5" />
                          Reschedule
                        </button>
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => handleStatusChange(appt, 'cancelled')}
                          className="inline-flex items-center gap-1 px-3 py-2 rounded-xl text-red-700 text-xs font-medium"
                        >
                          <XCircle className="w-3.5 h-3.5" />
                          Cancel
                        </button>
                      </>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Reschedule Modal */}
      {rescheduleTarget && (
        <div className="fixed inset-0 z-50 bg-[#0B1F51]/40 backdrop-blur-[2px] flex items-center justify-center p-4">
          <div className="bg-white rounded-[24px] max-w-md w-full p-6 shadow-2xl border border-slate-200">
            <div className="flex items-center justify-between mb-4">
              <div>
                <h3 className="font-display text-lg font-bold text-[#0B1F51]">
                  Reschedule Appointment
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  {rescheduleTarget.patientName} · {rescheduleTarget.doctorName}
                </p>
              </div>
              <button
                type="button"
                aria-label="Close modal"
                onClick={() => setRescheduleTarget(null)}
                className="p-2 rounded-full hover:bg-slate-100 text-slate-500"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="space-y-4">
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1.5">
                  Choose New Date
                </label>
                <div className="relative">
                  <Calendar className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <select
                    value={rescheduleDate}
                    onChange={(e) => {
                      setRescheduleDate(e.target.value);
                      setRescheduleTime('');
                    }}
                    className="w-full rounded-xl border border-slate-200 pl-9 pr-3 py-2.5 text-sm text-[#0B1F51]"
                  >
                    {upcomingDates.map((d) => (
                      <option key={d.isoDate} value={d.isoDate}>
                        {d.fullLabel}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1.5">
                  Available Slots
                </label>
                {rescheduleSlots.filter((s) => s.available).length === 0 ? (
                  <p className="text-xs text-slate-500 py-3">
                    No open slots on this date. Select another date above.
                  </p>
                ) : (
                  <div className="grid grid-cols-3 gap-2 max-h-48 overflow-y-auto">
                    {rescheduleSlots
                      .filter((s) => s.available)
                      .map((s) => (
                        <button
                          key={s.time}
                          type="button"
                          onClick={() => setRescheduleTime(s.time)}
                          className={`py-2 rounded-full text-xs font-mono tabular-nums transition-colors ${
                            rescheduleTime === s.time
                              ? 'bg-[#C5DFFF] text-[#0B1F51] font-semibold'
                              : 'bg-[#F7F9FC] border border-slate-200 text-[#0B1F51] hover:bg-[#EAF3FF]'
                          }`}
                        >
                          {s.time}
                        </button>
                      ))}
                  </div>
                )}
              </div>

              <div className="pt-2 flex justify-end gap-2.5">
                <button
                  type="button"
                  onClick={() => setRescheduleTarget(null)}
                  className="px-4 py-2 rounded-full bg-[#C5DFFF] text-[#0B1F51] text-xs font-semibold"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={!rescheduleTime || savingReschedule}
                  onClick={handleConfirmReschedule}
                  className="px-5 py-2 rounded-full bg-[#0B1F51] text-white text-xs font-semibold disabled:opacity-50"
                >
                  {savingReschedule ? 'Saving...' : 'Confirm Time'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
