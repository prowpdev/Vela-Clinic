import {
  Ban,
  Building2,
  CalendarClock,
  Check,
  Clock,
  ImagePlus,
  PauseCircle,
  Plus,
  Search,
  UserPlus,
  X,
} from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import {
  createClinic,
  createDoctor,
  createScheduleBlock,
  deleteScheduleBlock,
  updateDoctorSchedule,
} from '../services/clinicService';
import {
  SLOT_DURATIONS,
  WEEKDAYS,
  type Appointment,
  type BookedSlot,
  type Clinic,
  type Doctor,
  type ScheduleBlock,
  type SubscriptionPlan,
  type Weekday,
} from '../types/clinic';
import {
  computeDoctorSlotsForDate,
  formatDateOption,
  formatIsoDate,
  generateUpcomingDates,
} from '../utils/schedule';
import {
  compressImageFile,
  evaluateClinicSubscription,
  isSafeImageUrl,
} from '../utils/subscription';
import {
  ClinicLocationPicker,
  type ClinicLocationSelection,
} from './ClinicGoogleMap';

interface DoctorSchedulesViewProps {
  uid: string | null;
  clinics: Clinic[];
  doctors: Doctor[];
  appointments: Appointment[];
  bookedSlots: BookedSlot[];
  scheduleBlocks: ScheduleBlock[];
  onBookWithDoctor: (doctorId: string) => void;
  onRequireSignIn: () => void;
}

export function DoctorSchedulesView({
  uid,
  clinics,
  doctors,
  appointments,
  bookedSlots,
  scheduleBlocks,
  onBookWithDoctor,
  onRequireSignIn,
}: DoctorSchedulesViewProps) {
  const [searchQuery, setSearchQuery] = useState('');
  const [directionFilter, setDirectionFilter] = useState('');
  const [clinicFilter, setClinicFilter] = useState('');
  const [selectedDoctorId, setSelectedDoctorId] = useState('');

  // Editable schedule + profile image state for selected doctor
  const [editDays, setEditDays] = useState<Weekday[]>([]);
  const [editStart, setEditStart] = useState('09:00');
  const [editEnd, setEditEnd] = useState('17:00');
  const [editBreakStart, setEditBreakStart] = useState('12:30');
  const [editBreakEnd, setEditBreakEnd] = useState('13:00');
  const [editDuration, setEditDuration] = useState(30);
  const [editActive, setEditActive] = useState(true);
  const [editProfilePictureUrl, setEditProfilePictureUrl] = useState('');
  const [editRoom, setEditRoom] = useState('');
  const [editBio, setEditBio] = useState('');
  const [savingSchedule, setSavingSchedule] = useState(false);
  const [scheduleSavedMsg, setScheduleSavedMsg] = useState('');
  const [mediaErrorMsg, setMediaErrorMsg] = useState('');

  // Daily slot inspector state
  const upcomingDates = useMemo(() => generateUpcomingDates(14), []);
  const [inspectDate, setInspectDate] = useState(formatIsoDate(new Date()));
  const [blockReason, setBlockReason] = useState('Clinical rounds / Admin');
  const [blockingSlot, setBlockingSlot] = useState(false);

  // Add Doctor Modal state
  const [showAddDoctor, setShowAddDoctor] = useState(false);
  const [newDocName, setNewDocName] = useState('');
  const [newDocProfilePic, setNewDocProfilePic] = useState('');
  const [newDocDirection, setNewDocDirection] = useState('');
  const [newDocSpecialty, setNewDocSpecialty] = useState('');
  const [newDocServices, setNewDocServices] = useState('');
  const [newDocClinicId, setNewDocClinicId] = useState('');
  const [newDocRoom, setNewDocRoom] = useState('Room 104');
  const [newDocBio, setNewDocBio] = useState('');
  const [creatingDoc, setCreatingDoc] = useState(false);

  // Add Clinic Modal state
  const [showAddClinic, setShowAddClinic] = useState(false);
  const [newClinicName, setNewClinicName] = useState('');
  const [newClinicLocation, setNewClinicLocation] = useState<ClinicLocationSelection>({
    address: '',
    city: '',
    locationLabel: '',
    placeId: '',
    latitude: undefined,
    longitude: undefined,
    hasCoordinates: false,
  });
  const [newClinicPhone, setNewClinicPhone] = useState('');
  const [newClinicHours, setNewClinicHours] = useState('Mon–Fri · 08:30–18:00');
  const [newClinicCoverUrl, setNewClinicCoverUrl] = useState('');
  const [newClinicPhotoUrl, setNewClinicPhotoUrl] = useState('');
  const [newClinicPlan, setNewClinicPlan] = useState<SubscriptionPlan>('monthly');
  const [creatingClinic, setCreatingClinic] = useState(false);

  const directions = useMemo(
    () => Array.from(new Set(doctors.map((d) => d.direction))).sort(),
    [doctors],
  );

  const filteredDoctors = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return doctors.filter((d) => {
      if (directionFilter && d.direction !== directionFilter) return false;
      if (clinicFilter && d.clinicId !== clinicFilter) return false;
      if (
        q &&
        !d.fullName.toLowerCase().includes(q) &&
        !d.direction.toLowerCase().includes(q) &&
        !d.specialtyTitle.toLowerCase().includes(q)
      ) {
        return false;
      }
      return true;
    });
  }, [doctors, searchQuery, directionFilter, clinicFilter]);

  useEffect(() => {
    if (!selectedDoctorId && filteredDoctors.length > 0) {
      setSelectedDoctorId(filteredDoctors[0].id);
    }
  }, [filteredDoctors, selectedDoctorId]);

  const selectedDoctor = useMemo(
    () => doctors.find((d) => d.id === selectedDoctorId) || filteredDoctors[0],
    [doctors, filteredDoctors, selectedDoctorId],
  );

  const selectedDoctorClinic = useMemo(
    () => clinics.find((c) => c.id === selectedDoctor?.clinicId),
    [clinics, selectedDoctor],
  );

  useEffect(() => {
    if (selectedDoctor) {
      setEditDays(selectedDoctor.workingDays);
      setEditStart(selectedDoctor.shiftStart);
      setEditEnd(selectedDoctor.shiftEnd);
      setEditBreakStart(selectedDoctor.breakStart || '');
      setEditBreakEnd(selectedDoctor.breakEnd || '');
      setEditDuration(selectedDoctor.slotDurationMinutes || 30);
      setEditActive(selectedDoctor.active);
      setEditProfilePictureUrl(selectedDoctor.profilePictureUrl || '');
      setEditRoom(selectedDoctor.room || '');
      setEditBio(selectedDoctor.bio || '');
      setScheduleSavedMsg('');
      setMediaErrorMsg('');
    }
  }, [selectedDoctor]);

  const daySlots = useMemo(
    () =>
      computeDoctorSlotsForDate(
        selectedDoctor,
        inspectDate,
        bookedSlots,
        scheduleBlocks,
      ),
    [selectedDoctor, inspectDate, bookedSlots, scheduleBlocks],
  );

  const allDayBlock = useMemo(
    () =>
      scheduleBlocks.find(
        (b) =>
          selectedDoctor &&
          b.doctorId === selectedDoctor.id &&
          b.date === inspectDate &&
          b.timeSlot === 'ALL_DAY',
      ),
    [scheduleBlocks, selectedDoctor, inspectDate],
  );

  const toggleDay = (day: Weekday) => {
    setEditDays((prev) =>
      prev.includes(day) ? prev.filter((d) => d !== day) : [...prev, day],
    );
  };

  const handleUploadImage = async (
    file: File | undefined,
    setter: (val: string) => void,
    maxW = 720,
    maxH = 720,
  ) => {
    if (!file) return;
    setMediaErrorMsg('');
    try {
      const encoded = await compressImageFile(file, maxW, maxH);
      setter(encoded);
    } catch (err) {
      setMediaErrorMsg(err instanceof Error ? err.message : 'Unable to process image.');
    }
  };

  const handleSaveSchedule = async () => {
    if (!uid || !selectedDoctor) return;
    setSavingSchedule(true);
    setScheduleSavedMsg('');
    try {
      await updateDoctorSchedule(selectedDoctor.id, {
        workingDays: editDays,
        shiftStart: editStart,
        shiftEnd: editEnd,
        breakStart: editBreakStart,
        breakEnd: editBreakEnd,
        slotDurationMinutes: editDuration,
        active: editActive,
        profilePictureUrl: editProfilePictureUrl,
        room: editRoom,
        bio: editBio,
      });
      setScheduleSavedMsg('Profile & schedule updated');
      window.setTimeout(() => setScheduleSavedMsg(''), 2500);
    } finally {
      setSavingSchedule(false);
    }
  };

  const handleToggleSlotBlock = async (timeSlot: string, existingBlock?: ScheduleBlock) => {
    if (!uid || !selectedDoctor) return;
    setBlockingSlot(true);
    try {
      if (existingBlock) {
        await deleteScheduleBlock(existingBlock.id);
      } else {
        await createScheduleBlock(uid, {
          doctorId: selectedDoctor.id,
          date: inspectDate,
          timeSlot,
          reason: blockReason.trim() || 'Blocked by staff',
        });
      }
    } finally {
      setBlockingSlot(false);
    }
  };

  const handleCreateClinic = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!uid) return onRequireSignIn();
    if (
      newClinicName.trim().length < 2 ||
      newClinicLocation.address.trim().length < 4
    ) {
      return;
    }
    setCreatingClinic(true);
    try {
      await createClinic(uid, {
        name: newClinicName,
        address: newClinicLocation.address,
        city: newClinicLocation.city || 'Metro',
        locationLabel: newClinicLocation.locationLabel,
        placeId: newClinicLocation.placeId,
        latitude: newClinicLocation.latitude,
        longitude: newClinicLocation.longitude,
        hasCoordinates: newClinicLocation.hasCoordinates,
        phone: newClinicPhone || '+1 (555) 010-0000',
        hours: newClinicHours,
        coverPhotoUrl: newClinicCoverUrl,
        clinicPhotoUrl: newClinicPhotoUrl,
        subscriptionPlan: newClinicPlan,
      });
      setNewClinicName('');
      setNewClinicLocation({
        address: '',
        city: '',
        locationLabel: '',
        placeId: '',
        latitude: undefined,
        longitude: undefined,
        hasCoordinates: false,
      });
      setNewClinicPhone('');
      setNewClinicCoverUrl('');
      setNewClinicPhotoUrl('');
      setNewClinicPlan('monthly');
      setShowAddClinic(false);
    } finally {
      setCreatingClinic(false);
    }
  };

  const handleCreateDoctor = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!uid) return onRequireSignIn();
    const targetClinic = clinics.find((c) => c.id === (newDocClinicId || clinics[0]?.id));
    if (!targetClinic || newDocName.trim().length < 2 || newDocDirection.trim().length < 2) {
      return;
    }
    setCreatingDoc(true);
    try {
      const servicesArr = newDocServices
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean);
      const id = await createDoctor(uid, targetClinic, {
        fullName: newDocName,
        profilePictureUrl: newDocProfilePic,
        direction: newDocDirection,
        specialtyTitle: newDocSpecialty || newDocDirection.toLowerCase(),
        services: servicesArr.length > 0 ? servicesArr : [`${newDocDirection} Consultation`],
        workingDays: ['Mon', 'Tue', 'Wed', 'Thu', 'Fri'],
        shiftStart: '09:00',
        shiftEnd: '17:00',
        breakStart: '12:30',
        breakEnd: '13:00',
        slotDurationMinutes: 30,
        room: newDocRoom,
        bio: newDocBio,
      });
      setSelectedDoctorId(id);
      setNewDocName('');
      setNewDocProfilePic('');
      setNewDocDirection('');
      setNewDocSpecialty('');
      setNewDocServices('');
      setNewDocBio('');
      setShowAddDoctor(false);
    } finally {
      setCreatingDoc(false);
    }
  };

  const selectedClinicEval = evaluateClinicSubscription(selectedDoctorClinic);

  return (
    <section className="py-6 sm:py-8">
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 mb-6">
        <div>
          <h1 className="font-display text-2xl sm:text-3xl font-bold text-[#0B1F51] tracking-tight">
            Doctor Schedules
          </h1>
          <p className="text-sm text-slate-600 mt-1">
            Manage doctor profile pictures, weekly shifts, slot steps, and register clinic branches with Google Maps coordinates.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={() => (uid ? setShowAddClinic(true) : onRequireSignIn())}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-full bg-[#C5DFFF] text-[#0B1F51] text-xs sm:text-sm font-semibold hover:bg-[#b1d2fc] transition-colors whitespace-nowrap"
          >
            <Building2 className="w-4 h-4" />
            <span>Add Clinic</span>
          </button>
          <button
            type="button"
            onClick={() => {
              if (!uid) return onRequireSignIn();
              if (!newDocClinicId && clinics[0]) setNewDocClinicId(clinics[0].id);
              setShowAddDoctor(true);
            }}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-full bg-[#0B1F51] text-white text-xs sm:text-sm font-semibold hover:bg-[#132d6e] transition-colors whitespace-nowrap"
          >
            <UserPlus className="w-4 h-4" />
            <span>Add Doctor</span>
          </button>
        </div>
      </div>

      {/* Filters */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 mb-6">
        <div className="relative">
          <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search doctor or specialty..."
            className="w-full rounded-xl bg-[#F7F9FC] border border-slate-200 pl-10 pr-4 py-2.5 text-sm text-[#0B1F51] placeholder:text-slate-400 focus:border-[#0B1F51] focus:bg-white focus:outline-none"
          />
        </div>
        <select
          aria-label="Filter by direction"
          value={directionFilter}
          onChange={(e) => setDirectionFilter(e.target.value)}
          className="w-full rounded-xl bg-[#F7F9FC] border border-slate-200 px-3.5 py-2.5 text-sm text-[#0B1F51] focus:border-[#0B1F51] focus:bg-white focus:outline-none"
        >
          <option value="">All Directions</option>
          {directions.map((dir) => (
            <option key={dir} value={dir}>
              {dir}
            </option>
          ))}
        </select>
        <select
          aria-label="Filter by clinic branch"
          value={clinicFilter}
          onChange={(e) => setClinicFilter(e.target.value)}
          className="w-full rounded-xl bg-[#F7F9FC] border border-slate-200 px-3.5 py-2.5 text-sm text-[#0B1F51] focus:border-[#0B1F51] focus:bg-white focus:outline-none"
        >
          <option value="">All Clinic Branches</option>
          {clinics.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name}
            </option>
          ))}
        </select>
      </div>

      {doctors.length === 0 ? (
        <div className="rounded-[24px] border border-slate-200 bg-[#F7F9FC] p-10 text-center">
          <CalendarClock className="w-8 h-8 text-[#0B1F51]/60 mx-auto mb-3" />
          <h2 className="font-display text-lg font-semibold text-[#0B1F51]">
            {uid ? 'No doctor schedules configured yet' : 'Sign in to manage doctor schedules'}
          </h2>
          <p className="text-sm text-slate-600 mt-1 max-w-md mx-auto">
            {uid
              ? 'Add a clinic branch and your first physician, or load the starter clinic catalog from the top workspace bar.'
              : 'Connect your clinic staff account to view live timetables, adjust shifts, and block unavailable slots.'}
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Doctor Directory List */}
          <div className="lg:col-span-5 rounded-[24px] border border-slate-200 bg-[#F7F9FC] overflow-hidden divide-y divide-slate-200/80">
            {filteredDoctors.map((docItem) => {
              const isSelected = selectedDoctor?.id === docItem.id;
              return (
                <button
                  key={docItem.id}
                  type="button"
                  onClick={() => setSelectedDoctorId(docItem.id)}
                  className={`w-full text-left p-4 sm:p-5 transition-colors ${
                    isSelected
                      ? 'bg-[#EAF3FF]'
                      : 'bg-white/70 hover:bg-white'
                  }`}
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex items-center gap-3 min-w-0">
                      {isSafeImageUrl(docItem.profilePictureUrl) ? (
                        <img
                          src={docItem.profilePictureUrl}
                          alt={docItem.fullName}
                          className="w-10 h-10 rounded-xl object-cover border border-slate-200 shrink-0 bg-white"
                        />
                      ) : (
                        <div className="w-10 h-10 rounded-xl bg-[#EAF3FF] text-[#0B1F51] flex items-center justify-center font-display font-bold text-xs shrink-0">
                          {docItem.fullName.slice(0, 2).toUpperCase()}
                        </div>
                      )}
                      <div className="min-w-0">
                        <p className="font-display text-sm sm:text-base font-semibold text-[#0B1F51] truncate">
                          {docItem.fullName}
                        </p>
                        <p className="text-xs text-slate-600 mt-0.5 truncate">
                          {docItem.direction} · {docItem.clinicName} · {docItem.room}
                        </p>
                      </div>
                    </div>
                    <span
                      className={`text-xs font-medium shrink-0 ${
                        docItem.active ? 'text-emerald-700' : 'text-slate-500'
                      }`}
                    >
                      {docItem.active ? 'Active' : 'Paused'}
                    </span>
                  </div>

                  <div className="mt-2.5 flex items-center justify-between gap-2 text-xs text-slate-500">
                    <span className="truncate">{docItem.workingDays.join(' · ') || 'No active days'}</span>
                    <span className="font-mono tabular-nums shrink-0 text-[#0B1F51]">
                      {docItem.shiftStart}–{docItem.shiftEnd}
                    </span>
                  </div>
                </button>
              );
            })}
          </div>

          {/* Selected Doctor Schedule & Profile Editor */}
          {selectedDoctor && (
            <div className="lg:col-span-7 space-y-6">
              <div className="rounded-[24px] border border-slate-200 bg-white p-5 sm:p-7">
                {selectedDoctorClinic && !selectedClinicEval.canAcceptBookings && (
                  <div className="mb-4 rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs text-red-900 flex items-center gap-2">
                    <PauseCircle className="w-4 h-4 text-red-600 shrink-0" />
                    <span>
                      <strong>{selectedDoctorClinic.name}</strong> is on hold until its subscription is settled. Patient bookings are paused.
                    </span>
                  </div>
                )}

                <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4 pb-5 border-b border-slate-100">
                  <div className="flex items-start gap-3.5 min-w-0">
                    {isSafeImageUrl(editProfilePictureUrl) ? (
                      <img
                        src={editProfilePictureUrl}
                        alt={selectedDoctor.fullName}
                        className="w-16 h-16 rounded-2xl object-cover border border-slate-200 shrink-0 bg-[#EAF3FF]"
                      />
                    ) : (
                      <div className="w-16 h-16 rounded-2xl bg-[#EAF3FF] text-[#0B1F51] flex items-center justify-center font-display font-bold text-lg shrink-0">
                        {selectedDoctor.fullName.slice(0, 2).toUpperCase()}
                      </div>
                    )}
                    <div className="min-w-0">
                      <p className="text-xs font-medium text-slate-500">
                        {selectedDoctor.direction} · {selectedDoctor.clinicName} · {selectedDoctor.room}
                      </p>
                      <h2 className="font-display text-xl font-bold text-[#0B1F51] mt-0.5 truncate">
                        {selectedDoctor.fullName}
                      </h2>
                      {selectedDoctor.bio && (
                        <p className="text-xs sm:text-sm text-slate-600 mt-1 leading-relaxed">
                          {selectedDoctor.bio}
                        </p>
                      )}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => onBookWithDoctor(selectedDoctor.id)}
                    className="px-4 py-2 rounded-full bg-[#C5DFFF] text-[#0B1F51] text-xs font-semibold hover:bg-[#b1d2fc] transition-colors whitespace-nowrap shrink-0"
                  >
                    Book With Doctor
                  </button>
                </div>

                {/* Doctor Profile Picture & Room Editor */}
                <div className="mt-5 grid grid-cols-1 sm:grid-cols-12 gap-3 pb-5 border-b border-slate-100">
                  <div className="sm:col-span-8">
                    <label className="block text-xs font-medium text-slate-600 mb-1">
                      Doctor Profile Picture URL or Upload
                    </label>
                    <div className="flex items-center gap-2">
                      <input
                        type="text"
                        value={editProfilePictureUrl}
                        onChange={(e) => setEditProfilePictureUrl(e.target.value)}
                        placeholder="https://... or upload an image"
                        className="w-full rounded-xl bg-[#F7F9FC] border border-slate-200 px-3 py-2 text-xs sm:text-sm text-[#0B1F51]"
                      />
                      <label className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-[#EAF3FF] text-[#0B1F51] text-xs font-semibold cursor-pointer hover:bg-[#C5DFFF] shrink-0">
                        <ImagePlus className="w-3.5 h-3.5" />
                        <span>Upload</span>
                        <input
                          type="file"
                          accept="image/*"
                          className="hidden"
                          onChange={(e) =>
                            handleUploadImage(
                              e.target.files?.[0],
                              setEditProfilePictureUrl,
                              700,
                              700,
                            )
                          }
                        />
                      </label>
                    </div>
                  </div>
                  <div className="sm:col-span-4">
                    <label className="block text-xs font-medium text-slate-600 mb-1">
                      Suite / Room
                    </label>
                    <input
                      type="text"
                      value={editRoom}
                      onChange={(e) => setEditRoom(e.target.value)}
                      maxLength={40}
                      className="w-full rounded-xl bg-[#F7F9FC] border border-slate-200 px-3 py-2 text-xs sm:text-sm text-[#0B1F51]"
                    />
                  </div>
                  <div className="sm:col-span-12">
                    <label className="block text-xs font-medium text-slate-600 mb-1">
                      Physician Bio
                    </label>
                    <input
                      type="text"
                      value={editBio}
                      onChange={(e) => setEditBio(e.target.value)}
                      maxLength={500}
                      className="w-full rounded-xl bg-[#F7F9FC] border border-slate-200 px-3 py-2 text-xs sm:text-sm text-[#0B1F51]"
                    />
                  </div>
                  {mediaErrorMsg && (
                    <p className="sm:col-span-12 text-xs text-red-700">{mediaErrorMsg}</p>
                  )}
                </div>

                {/* Working Days Toggle */}
                <div className="mt-5">
                  <label className="block text-xs font-medium text-slate-600 mb-2">
                    Working Days
                  </label>
                  <div className="flex flex-wrap gap-2">
                    {WEEKDAYS.map((day) => {
                      const active = editDays.includes(day);
                      return (
                        <button
                          key={day}
                          type="button"
                          onClick={() => toggleDay(day)}
                          className={`px-3.5 py-2 rounded-full text-xs font-semibold transition-colors min-h-[38px] ${
                            active
                              ? 'bg-[#0B1F51] text-white'
                              : 'bg-[#F7F9FC] text-slate-600 border border-slate-200 hover:bg-slate-100'
                          }`}
                        >
                          {day}
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Hours & Slot Duration Grid */}
                <div className="grid grid-cols-2 sm:grid-cols-5 gap-3 mt-5">
                  <div>
                    <label className="block text-xs font-medium text-slate-600 mb-1">
                      Shift Start
                    </label>
                    <input
                      type="time"
                      value={editStart}
                      onChange={(e) => setEditStart(e.target.value)}
                      className="w-full rounded-xl bg-[#F7F9FC] border border-slate-200 px-3 py-2 text-sm font-mono tabular-nums text-[#0B1F51]"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-600 mb-1">
                      Shift End
                    </label>
                    <input
                      type="time"
                      value={editEnd}
                      onChange={(e) => setEditEnd(e.target.value)}
                      className="w-full rounded-xl bg-[#F7F9FC] border border-slate-200 px-3 py-2 text-sm font-mono tabular-nums text-[#0B1F51]"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-600 mb-1">
                      Break Start
                    </label>
                    <input
                      type="time"
                      value={editBreakStart}
                      onChange={(e) => setEditBreakStart(e.target.value)}
                      className="w-full rounded-xl bg-[#F7F9FC] border border-slate-200 px-3 py-2 text-sm font-mono tabular-nums text-[#0B1F51]"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-600 mb-1">
                      Break End
                    </label>
                    <input
                      type="time"
                      value={editBreakEnd}
                      onChange={(e) => setEditBreakEnd(e.target.value)}
                      className="w-full rounded-xl bg-[#F7F9FC] border border-slate-200 px-3 py-2 text-sm font-mono tabular-nums text-[#0B1F51]"
                    />
                  </div>
                  <div className="col-span-2 sm:col-span-1">
                    <label className="block text-xs font-medium text-slate-600 mb-1">
                      Slot Step
                    </label>
                    <select
                      value={editDuration}
                      onChange={(e) => setEditDuration(Number(e.target.value))}
                      className="w-full rounded-xl bg-[#F7F9FC] border border-slate-200 px-3 py-2 text-sm text-[#0B1F51]"
                    >
                      {SLOT_DURATIONS.map((mins) => (
                        <option key={mins} value={mins}>
                          {mins} min
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                <div className="mt-5 flex flex-wrap items-center justify-between gap-4 pt-4 border-t border-slate-100">
                  <label className="inline-flex items-center gap-2 text-sm text-[#0B1F51] cursor-pointer">
                    <input
                      type="checkbox"
                      checked={editActive}
                      onChange={(e) => setEditActive(e.target.checked)}
                      className="w-4 h-4 rounded border-slate-300 text-[#0B1F51]"
                    />
                    <span>Accepting new appointments</span>
                  </label>

                  <div className="flex items-center gap-3">
                    {scheduleSavedMsg && (
                      <span className="inline-flex items-center gap-1 text-xs font-medium text-emerald-700">
                        <Check className="w-3.5 h-3.5" />
                        {scheduleSavedMsg}
                      </span>
                    )}
                    <button
                      type="button"
                      disabled={savingSchedule}
                      onClick={handleSaveSchedule}
                      className="px-5 py-2.5 rounded-full bg-[#0B1F51] text-white text-xs sm:text-sm font-semibold hover:bg-[#132d6e] disabled:opacity-60 transition-colors whitespace-nowrap"
                    >
                      {savingSchedule ? 'Saving...' : 'Save Profile & Schedule'}
                    </button>
                  </div>
                </div>
              </div>

              {/* Daily Slot Matrix */}
              <div className="rounded-[24px] border border-slate-200 bg-[#F7F9FC] p-5 sm:p-7">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-4">
                  <div>
                    <h3 className="font-display text-base font-bold text-[#0B1F51]">
                      Daily Time-Slot Board
                    </h3>
                    <p className="text-xs text-slate-500 mt-0.5">
                      {formatDateOption(inspectDate).fullLabel} · Click an open slot to block or unblock it.
                    </p>
                  </div>

                  <div className="flex items-center gap-2">
                    <select
                      aria-label="Select date to inspect"
                      value={inspectDate}
                      onChange={(e) => setInspectDate(e.target.value)}
                      className="rounded-xl bg-white border border-slate-200 px-3 py-2 text-xs sm:text-sm text-[#0B1F51]"
                    >
                      {upcomingDates.map((d) => (
                        <option key={d.isoDate} value={d.isoDate}>
                          {d.pillLabel}
                        </option>
                      ))}
                    </select>
                    <button
                      type="button"
                      disabled={blockingSlot}
                      onClick={() => handleToggleSlotBlock('ALL_DAY', allDayBlock)}
                      className={`px-3.5 py-2 rounded-full text-xs font-semibold transition-colors whitespace-nowrap ${
                        allDayBlock
                          ? 'bg-red-100 text-red-800 hover:bg-red-200'
                          : 'bg-white border border-slate-200 text-[#0B1F51] hover:bg-slate-100'
                      }`}
                    >
                      {allDayBlock ? 'Reopen Full Day' : 'Block Full Day'}
                    </button>
                  </div>
                </div>

                <div className="mb-4">
                  <label className="block text-xs font-medium text-slate-600 mb-1">
                    Block / Time-Off Reason (used when clicking a slot)
                  </label>
                  <input
                    type="text"
                    value={blockReason}
                    onChange={(e) => setBlockReason(e.target.value)}
                    maxLength={160}
                    className="w-full rounded-xl bg-white border border-slate-200 px-3.5 py-2 text-sm text-[#0B1F51]"
                  />
                </div>

                {allDayBlock ? (
                  <div className="rounded-2xl border border-red-200 bg-red-50/70 p-6 text-center">
                    <Ban className="w-6 h-6 text-red-600 mx-auto mb-2" />
                    <p className="text-sm font-semibold text-red-900">
                      Full day blocked: {allDayBlock.reason}
                    </p>
                    <p className="text-xs text-red-700 mt-1">
                      Click “Reopen Full Day” above to restore bookable hours.
                    </p>
                  </div>
                ) : daySlots.length === 0 ? (
                  <div className="rounded-2xl border border-slate-200 bg-white p-6 text-center text-sm text-slate-500">
                    <Clock className="w-5 h-5 mx-auto mb-2 text-slate-400" />
                    No working shift configured for {formatDateOption(inspectDate).weekday}.
                  </div>
                ) : (
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                    {daySlots.map((slot) => {
                      if (slot.status === 'booked' && slot.bookedSlot) {
                        const matchedAppt = appointments.find(
                          (a) => a.id === slot.bookedSlot?.appointmentId,
                        );
                        return (
                          <div
                            key={slot.time}
                            className="rounded-2xl bg-[#EAF3FF] border border-[#C5DFFF] px-3 py-2.5 text-left"
                          >
                            <div className="flex items-center justify-between text-xs font-mono tabular-nums font-semibold text-[#0B1F51]">
                              <span>{slot.time}</span>
                              <span>Booked</span>
                            </div>
                            <p className="text-xs text-[#0B1F51]/80 truncate mt-0.5">
                              {matchedAppt?.patientName || 'Reserved'}
                            </p>
                          </div>
                        );
                      }

                      if (slot.status === 'break') {
                        return (
                          <div
                            key={slot.time}
                            className="rounded-2xl bg-slate-100 border border-slate-200/70 px-3 py-2.5 text-left text-slate-400"
                          >
                            <div className="text-xs font-mono tabular-nums font-medium">
                              {slot.time}
                            </div>
                            <div className="text-[11px] mt-0.5">Break</div>
                          </div>
                        );
                      }

                      if (slot.status === 'blocked' && slot.block) {
                        return (
                          <button
                            key={slot.time}
                            type="button"
                            disabled={blockingSlot}
                            onClick={() => handleToggleSlotBlock(slot.time, slot.block)}
                            className="rounded-2xl bg-amber-50 border border-amber-200 px-3 py-2.5 text-left hover:bg-amber-100 transition-colors"
                          >
                            <div className="flex items-center justify-between text-xs font-mono tabular-nums font-semibold text-amber-900">
                              <span>{slot.time}</span>
                              <span>Blocked</span>
                            </div>
                            <p className="text-[11px] text-amber-800 truncate mt-0.5">
                              {slot.block.reason}
                            </p>
                          </button>
                        );
                      }

                      return (
                        <button
                          key={slot.time}
                          type="button"
                          disabled={blockingSlot}
                          onClick={() => handleToggleSlotBlock(slot.time)}
                          className="rounded-2xl bg-white border border-slate-200 px-3 py-2.5 text-left hover:border-[#0B1F51] transition-colors"
                        >
                          <div className="flex items-center justify-between text-xs font-mono tabular-nums font-semibold text-[#0B1F51]">
                            <span>{slot.time}</span>
                            <span className="text-emerald-700 font-sans font-medium">Open</span>
                          </div>
                          <p className="text-[11px] text-slate-400 mt-0.5">Click to block</p>
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>
          )}
        </div>
      )}

      {/* Add Clinic Modal */}
      {showAddClinic && (
        <div className="fixed inset-0 z-50 bg-[#0B1F51]/40 backdrop-blur-[2px] flex items-center justify-center p-4">
          <div className="bg-white rounded-[24px] max-w-xl w-full p-6 shadow-2xl border border-slate-200 max-h-[92vh] overflow-y-auto">
            <div className="flex items-center justify-between mb-4">
              <h3 className="font-display text-lg font-bold text-[#0B1F51]">
                Register New Clinic Branch
              </h3>
              <button
                type="button"
                aria-label="Close modal"
                onClick={() => setShowAddClinic(false)}
                className="p-2 rounded-full hover:bg-slate-100 text-slate-500"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleCreateClinic} className="space-y-3.5">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1">
                    Clinic Name
                  </label>
                  <input
                    required
                    value={newClinicName}
                    onChange={(e) => setNewClinicName(e.target.value)}
                    placeholder="Westside Specialty Wing"
                    className="w-full rounded-xl border border-slate-200 px-3.5 py-2 text-sm text-[#0B1F51]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1">
                    Location Label / District
                  </label>
                  <input
                    value={newClinicLocation.locationLabel}
                    onChange={(e) =>
                      setNewClinicLocation((prev) => ({
                        ...prev,
                        locationLabel: e.target.value,
                      }))
                    }
                    placeholder="Downtown Medical District"
                    className="w-full rounded-xl border border-slate-200 px-3.5 py-2 text-sm text-[#0B1F51]"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">
                  Google Maps Address & Pin Location
                </label>
                <ClinicLocationPicker
                  value={newClinicLocation}
                  onChange={setNewClinicLocation}
                  heightClassName="h-[190px]"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1">
                    City
                  </label>
                  <input
                    value={newClinicLocation.city}
                    onChange={(e) =>
                      setNewClinicLocation((prev) => ({
                        ...prev,
                        city: e.target.value,
                      }))
                    }
                    placeholder="Kyiv"
                    className="w-full rounded-xl border border-slate-200 px-3.5 py-2 text-sm text-[#0B1F51]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1">
                    Telephone
                  </label>
                  <input
                    value={newClinicPhone}
                    onChange={(e) => setNewClinicPhone(e.target.value)}
                    placeholder="+1 555 210 9900"
                    className="w-full rounded-xl border border-slate-200 px-3.5 py-2 text-sm text-[#0B1F51]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1">
                    Billing Plan
                  </label>
                  <select
                    value={newClinicPlan}
                    onChange={(e) =>
                      setNewClinicPlan(e.target.value as SubscriptionPlan)
                    }
                    className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm text-[#0B1F51]"
                  >
                    <option value="monthly">Monthly ($79/mo)</option>
                    <option value="annual">Annual ($790/yr)</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">
                  Operating Hours
                </label>
                <input
                  value={newClinicHours}
                  onChange={(e) => setNewClinicHours(e.target.value)}
                  className="w-full rounded-xl border border-slate-200 px-3.5 py-2 text-sm text-[#0B1F51]"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1">
                    Cover Photo URL or Upload
                  </label>
                  <div className="flex items-center gap-1.5">
                    <input
                      value={newClinicCoverUrl}
                      onChange={(e) => setNewClinicCoverUrl(e.target.value)}
                      placeholder="https://... or upload"
                      className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs text-[#0B1F51]"
                    />
                    <label className="px-2.5 py-2 rounded-xl bg-[#EAF3FF] text-[#0B1F51] text-xs font-semibold cursor-pointer shrink-0">
                      Upload
                      <input
                        type="file"
                        accept="image/*"
                        className="hidden"
                        onChange={(e) =>
                          handleUploadImage(
                            e.target.files?.[0],
                            setNewClinicCoverUrl,
                            960,
                            420,
                          )
                        }
                      />
                    </label>
                  </div>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1">
                    Clinic Picture URL or Upload
                  </label>
                  <div className="flex items-center gap-1.5">
                    <input
                      value={newClinicPhotoUrl}
                      onChange={(e) => setNewClinicPhotoUrl(e.target.value)}
                      placeholder="https://... or upload"
                      className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs text-[#0B1F51]"
                    />
                    <label className="px-2.5 py-2 rounded-xl bg-[#EAF3FF] text-[#0B1F51] text-xs font-semibold cursor-pointer shrink-0">
                      Upload
                      <input
                        type="file"
                        accept="image/*"
                        className="hidden"
                        onChange={(e) =>
                          handleUploadImage(
                            e.target.files?.[0],
                            setNewClinicPhotoUrl,
                            640,
                            480,
                          )
                        }
                      />
                    </label>
                  </div>
                </div>
              </div>

              <div className="pt-2 flex justify-end gap-2.5">
                <button
                  type="button"
                  onClick={() => setShowAddClinic(false)}
                  className="px-4 py-2 rounded-full bg-[#C5DFFF] text-[#0B1F51] text-xs font-semibold"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={creatingClinic}
                  className="px-5 py-2 rounded-full bg-[#0B1F51] text-white text-xs font-semibold"
                >
                  {creatingClinic ? 'Saving...' : 'Create Clinic'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Add Doctor Modal */}
      {showAddDoctor && (
        <div className="fixed inset-0 z-50 bg-[#0B1F51]/40 backdrop-blur-[2px] flex items-center justify-center p-4">
          <div className="bg-white rounded-[24px] max-w-lg w-full p-6 shadow-2xl border border-slate-200 max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between mb-4">
              <h3 className="font-display text-lg font-bold text-[#0B1F51]">
                Add Doctor to Schedule
              </h3>
              <button
                type="button"
                aria-label="Close modal"
                onClick={() => setShowAddDoctor(false)}
                className="p-2 rounded-full hover:bg-slate-100 text-slate-500"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            {clinics.length === 0 ? (
              <p className="text-sm text-slate-600">
                Please add at least one clinic branch first before registering a doctor.
              </p>
            ) : (
              <form onSubmit={handleCreateDoctor} className="space-y-3.5">
                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1">
                    Full Name
                  </label>
                  <input
                    required
                    value={newDocName}
                    onChange={(e) => setNewDocName(e.target.value)}
                    placeholder="Dr. Julian Mercer"
                    className="w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm text-[#0B1F51]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1">
                    Doctor Profile Picture URL or Upload
                  </label>
                  <div className="flex items-center gap-2">
                    <input
                      value={newDocProfilePic}
                      onChange={(e) => setNewDocProfilePic(e.target.value)}
                      placeholder="https://... or upload portrait image"
                      className="w-full rounded-xl border border-slate-200 px-3.5 py-2 text-xs text-[#0B1F51]"
                    />
                    <label className="inline-flex items-center gap-1 px-3 py-2 rounded-xl bg-[#EAF3FF] text-[#0B1F51] text-xs font-semibold cursor-pointer shrink-0">
                      <ImagePlus className="w-3.5 h-3.5" />
                      <span>Upload</span>
                      <input
                        type="file"
                        accept="image/*"
                        className="hidden"
                        onChange={(e) =>
                          handleUploadImage(
                            e.target.files?.[0],
                            setNewDocProfilePic,
                            700,
                            700,
                          )
                        }
                      />
                    </label>
                  </div>
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-medium text-slate-600 mb-1">
                      Direction / Department
                    </label>
                    <input
                      required
                      value={newDocDirection}
                      onChange={(e) => setNewDocDirection(e.target.value)}
                      placeholder="Ophthalmology"
                      className="w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm text-[#0B1F51]"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-600 mb-1">
                      Specialty Title
                    </label>
                    <input
                      value={newDocSpecialty}
                      onChange={(e) => setNewDocSpecialty(e.target.value)}
                      placeholder="ophthalmologist"
                      className="w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm text-[#0B1F51]"
                    />
                  </div>
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-medium text-slate-600 mb-1">
                      Clinic Branch
                    </label>
                    <select
                      value={newDocClinicId || clinics[0]?.id || ''}
                      onChange={(e) => setNewDocClinicId(e.target.value)}
                      className="w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm text-[#0B1F51]"
                    >
                      {clinics.map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.name}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-600 mb-1">
                      Suite / Room
                    </label>
                    <input
                      value={newDocRoom}
                      onChange={(e) => setNewDocRoom(e.target.value)}
                      className="w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm text-[#0B1F51]"
                    />
                  </div>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1">
                    Clinical Services (comma-separated)
                  </label>
                  <input
                    value={newDocServices}
                    onChange={(e) => setNewDocServices(e.target.value)}
                    placeholder="Comprehensive Eye Exam, Retinal Imaging"
                    className="w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm text-[#0B1F51]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1">
                    Physician Bio
                  </label>
                  <textarea
                    rows={2}
                    value={newDocBio}
                    onChange={(e) => setNewDocBio(e.target.value)}
                    placeholder="Clinical focus and credentials..."
                    className="w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm text-[#0B1F51]"
                  />
                </div>
                <div className="pt-2 flex justify-end gap-2.5">
                  <button
                    type="button"
                    onClick={() => setShowAddDoctor(false)}
                    className="px-4 py-2 rounded-full bg-[#C5DFFF] text-[#0B1F51] text-xs font-semibold"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={creatingDoc}
                    className="inline-flex items-center gap-1.5 px-5 py-2 rounded-full bg-[#0B1F51] text-white text-xs font-semibold"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>{creatingDoc ? 'Adding...' : 'Add Doctor'}</span>
                  </button>
                </div>
              </form>
            )}
          </div>
        </div>
      )}
    </section>
  );
}
