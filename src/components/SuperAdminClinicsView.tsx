import {
  AlertTriangle,
  Building2,
  CalendarCheck,
  Check,
  CreditCard,
  Eye,
  EyeOff,
  ImagePlus,
  MapPin,
  PauseCircle,
  PlayCircle,
  Plus,
  Search,
  Shield,
  Trash2,
  X,
} from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import {
  createClinic,
  deleteClinic,
  DEVELOPER_EMAIL,
  putClinicOnHold,
  recordClinicPaymentFailure,
  revokeAdminRecord,
  settleClinicSubscription,
  syncOverdueClinicHolds,
  toggleClinicPublicCatalog,
  updateAdminRole,
  updateClinicFees,
  updateClinicProfile,
} from '../services/clinicService';
import {
  DEFAULT_ANNUAL_FEE_USD,
  DEFAULT_MONTHLY_FEE_USD,
  type AdminRecord,
  type AdminRole,
  type Clinic,
  type Doctor,
  type SubscriptionPlan,
} from '../types/clinic';
import { formatIsoDate } from '../utils/schedule';
import {
  addMonthsIso,
  compressImageFile,
  evaluateClinicSubscription,
  isSafeImageUrl,
} from '../utils/subscription';
import {
  ClinicLocationPicker,
  ClinicMapViewer,
  type ClinicLocationSelection,
} from './ClinicGoogleMap';

interface SuperAdminClinicsViewProps {
  uid: string;
  isSuperAdmin: boolean;
  clinics: Clinic[];
  doctors: Doctor[];
  admins: AdminRecord[];
}

type StatusFilter = 'all' | 'active' | 'past_due' | 'on_hold';

export function SuperAdminClinicsView({
  uid,
  isSuperAdmin,
  clinics,
  doctors,
  admins,
}: SuperAdminClinicsViewProps) {
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all');
  const [selectedClinicId, setSelectedClinicId] = useState('');
  const [feedbackMsg, setFeedbackMsg] = useState('');
  const [errorMsg, setErrorMsg] = useState('');
  const [busyAction, setBusyAction] = useState('');
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  // Selected clinic editable profile
  const [editName, setEditName] = useState('');
  const [editPhone, setEditPhone] = useState('');
  const [editHours, setEditHours] = useState('');
  const [editCoverUrl, setEditCoverUrl] = useState('');
  const [editClinicPhotoUrl, setEditClinicPhotoUrl] = useState('');
  const [editPublic, setEditPublic] = useState(true);
  const [editLocation, setEditLocation] = useState<ClinicLocationSelection>({
    address: '',
    city: '',
    locationLabel: '',
    placeId: '',
    latitude: undefined,
    longitude: undefined,
    hasCoordinates: false,
  });

  // Super Admin fee configuration state
  const [editMonthlyFee, setEditMonthlyFee] = useState(DEFAULT_MONTHLY_FEE_USD);
  const [editAnnualFee, setEditAnnualFee] = useState(DEFAULT_ANNUAL_FEE_USD);

  // Register Clinic Modal state
  const [showAddModal, setShowAddModal] = useState(false);
  const [newName, setNewName] = useState('');
  const [newPhone, setNewPhone] = useState('');
  const [newHours, setNewHours] = useState('Mon–Fri · 08:30–18:00');
  const [newCoverUrl, setNewCoverUrl] = useState('');
  const [newPhotoUrl, setNewPhotoUrl] = useState('');
  const [newPlan, setNewPlan] = useState<SubscriptionPlan>('monthly');
  const [newLocation, setNewLocation] = useState<ClinicLocationSelection>({
    address: '',
    city: '',
    locationLabel: '',
    placeId: '',
    latitude: undefined,
    longitude: undefined,
    hasCoordinates: false,
  });

  const summary = useMemo(() => {
    let active = 0;
    let pastDue = 0;
    let onHold = 0;
    let expiredPendingHold = 0;

    for (const c of clinics) {
      const sub = evaluateClinicSubscription(c);
      if (sub.effectiveStatus === 'on_hold') {
        onHold += 1;
        if (c.subscriptionStatus === 'past_due' && sub.isGraceExpired) {
          expiredPendingHold += 1;
        }
      } else if (sub.effectiveStatus === 'past_due') {
        pastDue += 1;
      } else {
        active += 1;
      }
    }
    return {
      total: clinics.length,
      active,
      pastDue,
      onHold,
      expiredPendingHold,
    };
  }, [clinics]);

  const filteredClinics = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return clinics.filter((c) => {
      const sub = evaluateClinicSubscription(c);
      if (statusFilter !== 'all' && sub.effectiveStatus !== statusFilter) {
        return false;
      }
      if (
        q &&
        !c.name.toLowerCase().includes(q) &&
        !c.city.toLowerCase().includes(q) &&
        !c.address.toLowerCase().includes(q) &&
        !(c.locationLabel || '').toLowerCase().includes(q)
      ) {
        return false;
      }
      return true;
    });
  }, [clinics, searchQuery, statusFilter]);

  useEffect(() => {
    if (!selectedClinicId && filteredClinics.length > 0) {
      setSelectedClinicId(filteredClinics[0].id);
    }
  }, [filteredClinics, selectedClinicId]);

  const selectedClinic = useMemo(
    () =>
      clinics.find((c) => c.id === selectedClinicId) ||
      filteredClinics[0] ||
      null,
    [clinics, filteredClinics, selectedClinicId],
  );

  useEffect(() => {
    if (!selectedClinic) return;
    setEditName(selectedClinic.name);
    setEditPhone(selectedClinic.phone);
    setEditHours(selectedClinic.hours);
    setEditCoverUrl(selectedClinic.coverPhotoUrl || '');
    setEditClinicPhotoUrl(selectedClinic.clinicPhotoUrl || '');
    setEditPublic(selectedClinic.isPublicCatalog);
    setEditLocation({
      address: selectedClinic.address,
      city: selectedClinic.city,
      locationLabel: selectedClinic.locationLabel || '',
      placeId: selectedClinic.placeId || '',
      latitude: selectedClinic.latitude,
      longitude: selectedClinic.longitude,
      hasCoordinates: Boolean(selectedClinic.hasCoordinates),
    });
    setEditMonthlyFee(
      typeof selectedClinic.monthlyFeeUsd === 'number'
        ? selectedClinic.monthlyFeeUsd
        : DEFAULT_MONTHLY_FEE_USD,
    );
    setEditAnnualFee(
      typeof selectedClinic.annualFeeUsd === 'number'
        ? selectedClinic.annualFeeUsd
        : DEFAULT_ANNUAL_FEE_USD,
    );
    setConfirmDeleteId(null);
  }, [selectedClinic]);

  const notify = (msg: string) => {
    setFeedbackMsg(msg);
    setErrorMsg('');
    window.setTimeout(() => setFeedbackMsg(''), 3200);
  };

  const handleImageFile = async (
    file: File | undefined,
    setter: (v: string) => void,
    maxW: number,
    maxH: number,
  ) => {
    if (!file) return;
    setErrorMsg('');
    try {
      const encoded = await compressImageFile(file, maxW, maxH);
      setter(encoded);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to process image.');
    }
  };

  const handleSaveClinicProfile = async () => {
    if (!selectedClinic) return;
    setBusyAction('save-profile');
    setErrorMsg('');
    try {
      await updateClinicProfile(selectedClinic.id, {
        name: editName,
        address: editLocation.address,
        city: editLocation.city || 'Metro',
        locationLabel: editLocation.locationLabel,
        placeId: editLocation.placeId,
        latitude: editLocation.latitude,
        longitude: editLocation.longitude,
        hasCoordinates: editLocation.hasCoordinates,
        phone: editPhone,
        hours: editHours,
        coverPhotoUrl: editCoverUrl,
        clinicPhotoUrl: editClinicPhotoUrl,
        isPublicCatalog: editPublic,
      });
      notify('Clinic profile, Google Map pin, and imagery saved.');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to save clinic.');
    } finally {
      setBusyAction('');
    }
  };

  const handleSettle = async (plan: SubscriptionPlan) => {
    if (!selectedClinic) return;
    setBusyAction(`settle-${plan}`);
    setErrorMsg('');
    try {
      await settleClinicSubscription(selectedClinic.id, plan);
      notify(
        `${selectedClinic.name} settled on ${plan === 'annual' ? 'Annual' : 'Monthly'} billing. Bookings active.`,
      );
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Settlement failed.');
    } finally {
      setBusyAction('');
    }
  };

  const handleRecordFailure = async (overdue: boolean) => {
    if (!selectedClinic) return;
    setBusyAction(overdue ? 'fail-overdue' : 'fail-grace');
    setErrorMsg('');
    try {
      const todayIso = formatIsoDate(new Date());
      const failedDate = overdue ? addMonthsIso(todayIso, -2) : todayIso;
      await recordClinicPaymentFailure(selectedClinic, failedDate);
      notify(
        overdue
          ? `${selectedClinic.name} exceeded 1-month grace window and was placed ON HOLD.`
          : `Payment failure recorded for ${selectedClinic.name}. 1-month grace period started.`,
      );
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to record failure.');
    } finally {
      setBusyAction('');
    }
  };

  const handleSyncExpiredHolds = async () => {
    setBusyAction('sync-holds');
    setErrorMsg('');
    try {
      const count = await syncOverdueClinicHolds(clinics);
      notify(
        count > 0
          ? `${count} clinic(s) moved to On Hold after exceeding the 1-month grace period.`
          : 'All overdue holds are already up to date.',
      );
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Sync failed.');
    } finally {
      setBusyAction('');
    }
  };

  const handleCreateClinic = async (e: React.FormEvent) => {
    e.preventDefault();
    if (newName.trim().length < 2 || newLocation.address.trim().length < 4) {
      setErrorMsg('Please enter a clinic name and street address.');
      return;
    }
    setBusyAction('create-clinic');
    setErrorMsg('');
    try {
      const id = await createClinic(uid, {
        name: newName,
        address: newLocation.address,
        city: newLocation.city || 'Metro',
        locationLabel: newLocation.locationLabel,
        placeId: newLocation.placeId,
        latitude: newLocation.latitude,
        longitude: newLocation.longitude,
        hasCoordinates: newLocation.hasCoordinates,
        phone: newPhone || '+1 (555) 010-0000',
        hours: newHours,
        coverPhotoUrl: newCoverUrl,
        clinicPhotoUrl: newPhotoUrl,
        subscriptionPlan: newPlan,
      });
      setSelectedClinicId(id);
      setNewName('');
      setNewPhone('');
      setNewCoverUrl('');
      setNewPhotoUrl('');
      setNewPlan('monthly');
      setNewLocation({
        address: '',
        city: '',
        locationLabel: '',
        placeId: '',
        latitude: undefined,
        longitude: undefined,
        hasCoordinates: false,
      });
      setShowAddModal(false);
      notify('New clinic registered on platform.');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to create clinic.');
    } finally {
      setBusyAction('');
    }
  };

  const selectedSub = selectedClinic
    ? evaluateClinicSubscription(selectedClinic)
    : null;
  const selectedClinicDoctors = selectedClinic
    ? doctors.filter((d) => d.clinicId === selectedClinic.id)
    : [];

  return (
    <section className="py-6 sm:py-8 space-y-6">
      {/* Header */}
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl sm:text-3xl font-bold text-[#0B1F51] tracking-tight">
            {isSuperAdmin
              ? 'Super Admin · Registered Clinics & Subscriptions'
              : 'Clinic Profile, Map & Subscription Billing'}
          </h1>
          <p className="text-sm text-slate-600 mt-1">
            {isSuperAdmin
              ? 'Manage every registered clinic’s Google Map pin, cover & clinic photos, annual/monthly billing, and 1-month failed-payment hold enforcement.'
              : 'Manage clinic location details, cover & clinic pictures, and settle monthly or annual billing to prevent automatic booking holds.'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {summary.expiredPendingHold > 0 && (
            <button
              type="button"
              disabled={busyAction === 'sync-holds'}
              onClick={handleSyncExpiredHolds}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-full bg-amber-600 text-white text-xs sm:text-sm font-semibold hover:bg-amber-700 transition-colors whitespace-nowrap"
            >
              <AlertTriangle className="w-4 h-4" />
              <span>Enforce {summary.expiredPendingHold} Expired Hold(s)</span>
            </button>
          )}
          <button
            type="button"
            onClick={() => setShowAddModal(true)}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-full bg-[#0B1F51] text-white text-xs sm:text-sm font-semibold hover:bg-[#132d6e] transition-colors whitespace-nowrap"
          >
            <Plus className="w-4 h-4" />
            <span>Register Clinic</span>
          </button>
        </div>
      </div>

      {/* KPI Summary Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
        <div className="rounded-2xl border border-slate-200 bg-[#F7F9FC] p-4">
          <p className="text-xs font-medium text-slate-500">Registered Clinics</p>
          <p className="font-display text-2xl font-bold text-[#0B1F51] tabular-nums mt-1">
            {summary.total}
          </p>
        </div>
        <div className="rounded-2xl border border-slate-200 bg-white p-4">
          <p className="text-xs font-medium text-slate-500">Active & Bookable</p>
          <p className="font-display text-2xl font-bold text-emerald-700 tabular-nums mt-1">
            {summary.active}
          </p>
        </div>
        <div className="rounded-2xl border border-slate-200 bg-white p-4">
          <p className="text-xs font-medium text-slate-500">1-Month Grace Window</p>
          <p className="font-display text-2xl font-bold text-amber-700 tabular-nums mt-1">
            {summary.pastDue}
          </p>
        </div>
        <div className="rounded-2xl border border-slate-200 bg-white p-4">
          <p className="text-xs font-medium text-slate-500">On Hold (Paused)</p>
          <p className="font-display text-2xl font-bold text-red-700 tabular-nums mt-1">
            {summary.onHold}
          </p>
        </div>
      </div>

      {feedbackMsg && (
        <div className="rounded-2xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-900 flex items-center gap-2">
          <Check className="w-4 h-4 text-emerald-700 shrink-0" />
          <span>{feedbackMsg}</span>
        </div>
      )}
      {errorMsg && (
        <div className="rounded-2xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-900 flex items-center gap-2">
          <AlertTriangle className="w-4 h-4 text-red-700 shrink-0" />
          <span>{errorMsg}</span>
        </div>
      )}

      {/* Search & Status Filters */}
      <div className="flex flex-col sm:flex-row gap-3 items-stretch sm:items-center justify-between">
        <div className="relative flex-1 max-w-md">
          <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search clinics by name, city, or location..."
            className="w-full rounded-xl bg-[#F7F9FC] border border-slate-200 pl-10 pr-4 py-2.5 text-sm text-[#0B1F51] focus:border-[#0B1F51] focus:bg-white focus:outline-none"
          />
        </div>

        <div className="flex flex-wrap gap-1.5">
          {(
            [
              { id: 'all', label: 'All' },
              { id: 'active', label: 'Active' },
              { id: 'past_due', label: 'Grace Period' },
              { id: 'on_hold', label: 'On Hold' },
            ] as { id: StatusFilter; label: string }[]
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setStatusFilter(tab.id)}
              className={`px-3.5 py-2 rounded-full text-xs font-semibold transition-colors ${
                statusFilter === tab.id
                  ? 'bg-[#0B1F51] text-white'
                  : 'bg-[#F7F9FC] text-slate-600 border border-slate-200 hover:bg-slate-100'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </div>

      {/* Main Clinic Directory & Inspector Split */}
      {clinics.length === 0 ? (
        <div className="rounded-[24px] border border-slate-200 bg-[#F7F9FC] p-10 text-center">
          <Building2 className="w-8 h-8 text-[#0B1F51]/60 mx-auto mb-3" />
          <p className="font-display text-lg font-semibold text-[#0B1F51]">
            No clinics registered yet
          </p>
          <p className="text-sm text-slate-600 mt-1">
            Register a clinic branch or load the starter catalog from the workspace bar above.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Clinic List */}
          <div className="lg:col-span-5 rounded-[24px] border border-slate-200 bg-[#F7F9FC] overflow-hidden divide-y divide-slate-200/80">
            {filteredClinics.map((c) => {
              const sub = evaluateClinicSubscription(c);
              const isSelected = selectedClinic?.id === c.id;
              const statusBadge =
                sub.effectiveStatus === 'on_hold'
                  ? { label: 'On Hold', cls: 'bg-red-50 text-red-800 border-red-200' }
                  : sub.effectiveStatus === 'past_due'
                    ? {
                        label: `Grace · ${sub.daysRemainingInGrace}d left`,
                        cls: 'bg-amber-50 text-amber-800 border-amber-200',
                      }
                    : {
                        label: 'Active',
                        cls: 'bg-emerald-50 text-emerald-800 border-emerald-200',
                      };
              return (
                <button
                  key={c.id}
                  type="button"
                  onClick={() => setSelectedClinicId(c.id)}
                  className={`w-full text-left p-4 transition-colors ${
                    isSelected ? 'bg-[#EAF3FF]' : 'bg-white/75 hover:bg-white'
                  }`}
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex items-center gap-3 min-w-0">
                      {isSafeImageUrl(c.clinicPhotoUrl) ? (
                        <img
                          src={c.clinicPhotoUrl}
                          alt={c.name}
                          className="w-11 h-11 rounded-xl object-cover border border-slate-200 shrink-0 bg-white"
                        />
                      ) : (
                        <div className="w-11 h-11 rounded-xl bg-[#EAF3FF] text-[#0B1F51] flex items-center justify-center shrink-0">
                          <Building2 className="w-5 h-5" />
                        </div>
                      )}
                      <div className="min-w-0">
                        <p className="font-display text-sm font-bold text-[#0B1F51] truncate">
                          {c.name}
                        </p>
                        <p className="text-xs text-slate-600 truncate mt-0.5">
                          {c.locationLabel || c.city} · {c.address}
                        </p>
                      </div>
                    </div>

                    <span
                      className={`inline-flex items-center px-2 py-0.5 rounded-md border text-[11px] font-semibold shrink-0 ${statusBadge.cls}`}
                    >
                      {statusBadge.label}
                    </span>
                  </div>

                  <div className="mt-2.5 flex items-center justify-between text-xs text-slate-500">
                    <span>
                      Plan:{' '}
                      <strong className="text-[#0B1F51] capitalize">
                        {sub.plan}
                      </strong>
                    </span>
                    <span className="font-mono tabular-nums">
                      {sub.nextBillingDate ? `Next: ${sub.nextBillingDate}` : 'Billing active'}
                    </span>
                  </div>
                </button>
              );
            })}
          </div>

          {/* Selected Clinic Management Panel */}
          {selectedClinic && selectedSub && (
            <div className="lg:col-span-7 space-y-6">
              {/* Visual Cover + Clinic Photo Card */}
              <div className="rounded-[24px] border border-slate-200 bg-white overflow-hidden">
                <div className="relative h-36 sm:h-44 bg-gradient-to-br from-[#DCEBFF] to-[#EAF3FF]">
                  {isSafeImageUrl(editCoverUrl) && (
                    <img
                      src={editCoverUrl}
                      alt={`${selectedClinic.name} cover`}
                      className="w-full h-full object-cover"
                    />
                  )}
                  <div className="absolute -bottom-6 left-5 flex items-end gap-3">
                    {isSafeImageUrl(editClinicPhotoUrl) ? (
                      <img
                        src={editClinicPhotoUrl}
                        alt={selectedClinic.name}
                        className="w-16 h-16 rounded-2xl object-cover border-4 border-white shadow-md bg-white"
                      />
                    ) : (
                      <div className="w-16 h-16 rounded-2xl bg-[#0B1F51] text-white border-4 border-white shadow-md flex items-center justify-center">
                        <Building2 className="w-7 h-7" />
                      </div>
                    )}
                  </div>
                </div>

                <div className="p-5 sm:p-6 pt-9 space-y-5">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div>
                      <h2 className="font-display text-xl font-bold text-[#0B1F51]">
                        {selectedClinic.name}
                      </h2>
                      <p className="text-xs text-slate-500 mt-0.5 flex items-center gap-1.5">
                        <MapPin className="w-3.5 h-3.5 shrink-0" />
                        <span>
                          {selectedClinic.locationLabel
                            ? `${selectedClinic.locationLabel} · ${selectedClinic.address}`
                            : selectedClinic.address}
                        </span>
                      </p>
                      <p className="text-xs text-slate-500 mt-0.5">
                        {selectedClinicDoctors.length} assigned doctor(s) ·{' '}
                        {selectedClinic.isPublicCatalog ? 'Visible in public booking catalog' : 'Hidden from public catalog'}
                      </p>
                    </div>

                    {isSuperAdmin && (
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() =>
                            toggleClinicPublicCatalog(
                              selectedClinic.id,
                              !selectedClinic.isPublicCatalog,
                            )
                          }
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full border border-slate-200 text-xs font-semibold text-[#0B1F51] hover:bg-slate-50"
                        >
                          {selectedClinic.isPublicCatalog ? (
                            <>
                              <EyeOff className="w-3.5 h-3.5" />
                              <span>Hide Public</span>
                            </>
                          ) : (
                            <>
                              <Eye className="w-3.5 h-3.5" />
                              <span>Publish</span>
                            </>
                          )}
                        </button>

                        {confirmDeleteId === selectedClinic.id ? (
                          <div className="inline-flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={async () => {
                                await deleteClinic(selectedClinic.id);
                                setSelectedClinicId('');
                                setConfirmDeleteId(null);
                                notify('Clinic deleted.');
                              }}
                              className="px-3 py-1.5 rounded-full bg-red-600 text-white text-xs font-semibold"
                            >
                              Confirm Delete
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteId(null)}
                              className="px-2.5 py-1.5 rounded-full bg-slate-100 text-xs text-slate-600"
                            >
                              Cancel
                            </button>
                          </div>
                        ) : (
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteId(selectedClinic.id)}
                            aria-label="Delete clinic"
                            className="p-2 rounded-full text-red-700 hover:bg-red-50"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        )}
                      </div>
                    )}
                  </div>

                  {/* Subscription & 1-Month Hold Status Panel */}
                  <div
                    className={`rounded-2xl border p-4 sm:p-5 space-y-4 ${
                      selectedSub.effectiveStatus === 'on_hold'
                        ? 'border-red-200 bg-red-50/70'
                        : selectedSub.effectiveStatus === 'past_due'
                          ? 'border-amber-200 bg-amber-50/70'
                          : 'border-slate-200 bg-[#F7F9FC]'
                    }`}
                  >
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div>
                        <div className="flex items-center gap-2">
                          <CreditCard className="w-4 h-4 text-[#0B1F51]" />
                          <h3 className="font-display text-sm font-bold text-[#0B1F51]">
                            Clinic Subscription & Booking Access
                          </h3>
                        </div>
                        <p className="text-xs text-slate-600 mt-1">
                          Current Plan:{' '}
                          <strong className="capitalize text-[#0B1F51]">
                            {selectedSub.plan}
                          </strong>{' '}
                          (${selectedSub.plan === 'annual' ? selectedSub.annualFeeUsd : selectedSub.monthlyFeeUsd}
                          /{selectedSub.plan === 'annual' ? 'yr' : 'mo'}) · Last payment:{' '}
                          <span className="font-mono tabular-nums">
                            {selectedSub.lastPaymentDate || '—'}
                          </span>
                        </p>
                      </div>

                      <span
                        className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-md border text-xs font-semibold ${
                          selectedSub.effectiveStatus === 'on_hold'
                            ? 'bg-red-100 text-red-900 border-red-200'
                            : selectedSub.effectiveStatus === 'past_due'
                              ? 'bg-amber-100 text-amber-900 border-amber-200'
                              : 'bg-emerald-100 text-emerald-900 border-emerald-200'
                        }`}
                      >
                        {selectedSub.effectiveStatus === 'on_hold' ? (
                          <>
                            <PauseCircle className="w-3.5 h-3.5" />
                            <span>On Hold · Bookings Blocked</span>
                          </>
                        ) : selectedSub.effectiveStatus === 'past_due' ? (
                          <>
                            <AlertTriangle className="w-3.5 h-3.5" />
                            <span>
                              Payment Failed · {selectedSub.daysRemainingInGrace}d Left in 1-Mo Grace
                            </span>
                          </>
                        ) : (
                          <>
                            <CalendarCheck className="w-3.5 h-3.5" />
                            <span>Active · Next Bill {selectedSub.nextBillingDate || '—'}</span>
                          </>
                        )}
                      </span>
                    </div>

                    {selectedSub.effectiveStatus === 'past_due' && (
                      <p className="text-xs text-amber-900 leading-relaxed">
                        Payment failed on{' '}
                        <span className="font-mono tabular-nums font-semibold">
                          {selectedSub.paymentFailedAt}
                        </span>
                        . This clinic has a 1-month settlement window until{' '}
                        <span className="font-mono tabular-nums font-semibold">
                          {selectedSub.gracePeriodEndsAt}
                        </span>{' '}
                        before the system automatically places it on hold and pauses bookings.
                      </p>
                    )}

                    {selectedSub.effectiveStatus === 'on_hold' && (
                      <p className="text-xs text-red-900 leading-relaxed">
                        {selectedSub.holdReason} Settle a Monthly or Annual billing cycle below to immediately restore bookings.
                      </p>
                    )}

                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        disabled={Boolean(busyAction)}
                        onClick={() => handleSettle('monthly')}
                        className="px-4 py-2 rounded-full bg-[#0B1F51] text-white text-xs font-semibold hover:bg-[#132d6e] disabled:opacity-50"
                      >
                        Settle Monthly (${selectedSub.monthlyFeeUsd})
                      </button>
                      <button
                        type="button"
                        disabled={Boolean(busyAction)}
                        onClick={() => handleSettle('annual')}
                        className="px-4 py-2 rounded-full bg-[#C5DFFF] text-[#0B1F51] text-xs font-semibold hover:bg-[#b1d2fc] disabled:opacity-50"
                      >
                        Settle Annual (${selectedSub.annualFeeUsd})
                      </button>
                      <button
                        type="button"
                        disabled={Boolean(busyAction)}
                        onClick={() => handleRecordFailure(false)}
                        className="px-3.5 py-2 rounded-full bg-white border border-amber-300 text-amber-900 text-xs font-semibold hover:bg-amber-50 disabled:opacity-50"
                      >
                        Record Failed Payment (1-Mo Grace)
                      </button>
                      {isSuperAdmin && (
                        <>
                          <button
                            type="button"
                            disabled={Boolean(busyAction)}
                            onClick={() => handleRecordFailure(true)}
                            className="px-3.5 py-2 rounded-full bg-white border border-red-300 text-red-800 text-xs font-semibold hover:bg-red-50 disabled:opacity-50"
                          >
                            Simulate &gt;1 Mo Unpaid → Hold
                          </button>
                          {selectedSub.effectiveStatus !== 'on_hold' ? (
                            <button
                              type="button"
                              disabled={Boolean(busyAction)}
                              onClick={() =>
                                putClinicOnHold(
                                  selectedClinic.id,
                                  'Placed on administrative hold by Super Admin.',
                                ).then(() => notify(`${selectedClinic.name} placed on hold.`))
                              }
                              className="inline-flex items-center gap-1 px-3.5 py-2 rounded-full bg-red-600 text-white text-xs font-semibold hover:bg-red-700"
                            >
                              <PauseCircle className="w-3.5 h-3.5" />
                              <span>Put On Hold</span>
                            </button>
                          ) : (
                            <button
                              type="button"
                              disabled={Boolean(busyAction)}
                              onClick={() => handleSettle(selectedSub.plan)}
                              className="inline-flex items-center gap-1 px-3.5 py-2 rounded-full bg-emerald-700 text-white text-xs font-semibold hover:bg-emerald-800"
                            >
                              <PlayCircle className="w-3.5 h-3.5" />
                              <span>Reactivate Clinic</span>
                            </button>
                          )}
                        </>
                      )}
                    </div>

                    {isSuperAdmin && (
                      <div className="pt-3 border-t border-slate-200/80 flex flex-wrap items-end gap-3">
                        <div>
                          <label className="block text-[11px] font-medium text-slate-600 mb-1">
                            Monthly Fee (USD)
                          </label>
                          <input
                            type="number"
                            min={0}
                            value={editMonthlyFee}
                            onChange={(e) => setEditMonthlyFee(Number(e.target.value))}
                            className="w-28 rounded-lg bg-white border border-slate-200 px-2.5 py-1.5 text-xs font-mono tabular-nums text-[#0B1F51]"
                          />
                        </div>
                        <div>
                          <label className="block text-[11px] font-medium text-slate-600 mb-1">
                            Annual Fee (USD)
                          </label>
                          <input
                            type="number"
                            min={0}
                            value={editAnnualFee}
                            onChange={(e) => setEditAnnualFee(Number(e.target.value))}
                            className="w-28 rounded-lg bg-white border border-slate-200 px-2.5 py-1.5 text-xs font-mono tabular-nums text-[#0B1F51]"
                          />
                        </div>
                        <button
                          type="button"
                          onClick={async () => {
                            await updateClinicFees(
                              selectedClinic.id,
                              editMonthlyFee,
                              editAnnualFee,
                            );
                            notify('Clinic subscription fee schedule updated.');
                          }}
                          className="px-3.5 py-1.5 rounded-full bg-white border border-slate-300 text-xs font-semibold text-[#0B1F51] hover:bg-slate-50"
                        >
                          Update Pricing
                        </button>
                      </div>
                    )}
                  </div>

                  {/* Clinic Details, Media & Google Map Location Editor */}
                  <div className="space-y-4">
                    <h3 className="font-display text-sm font-bold text-[#0B1F51]">
                      Location, Google Map & Visual Assets
                    </h3>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div>
                        <label className="block text-xs font-medium text-slate-600 mb-1">
                          Clinic Name
                        </label>
                        <input
                          value={editName}
                          onChange={(e) => setEditName(e.target.value)}
                          className="w-full rounded-xl bg-[#F7F9FC] border border-slate-200 px-3 py-2 text-sm text-[#0B1F51]"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-medium text-slate-600 mb-1">
                          Location Label / District
                        </label>
                        <input
                          value={editLocation.locationLabel}
                          onChange={(e) =>
                            setEditLocation((prev) => ({
                              ...prev,
                              locationLabel: e.target.value,
                            }))
                          }
                          placeholder="Shevchenkivskyi District"
                          className="w-full rounded-xl bg-[#F7F9FC] border border-slate-200 px-3 py-2 text-sm text-[#0B1F51]"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-medium text-slate-600 mb-1">
                          City
                        </label>
                        <input
                          value={editLocation.city}
                          onChange={(e) =>
                            setEditLocation((prev) => ({
                              ...prev,
                              city: e.target.value,
                            }))
                          }
                          className="w-full rounded-xl bg-[#F7F9FC] border border-slate-200 px-3 py-2 text-sm text-[#0B1F51]"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-medium text-slate-600 mb-1">
                          Phone & Operating Hours
                        </label>
                        <div className="grid grid-cols-2 gap-2">
                          <input
                            value={editPhone}
                            onChange={(e) => setEditPhone(e.target.value)}
                            className="rounded-xl bg-[#F7F9FC] border border-slate-200 px-2.5 py-2 text-xs text-[#0B1F51]"
                          />
                          <input
                            value={editHours}
                            onChange={(e) => setEditHours(e.target.value)}
                            className="rounded-xl bg-[#F7F9FC] border border-slate-200 px-2.5 py-2 text-xs text-[#0B1F51]"
                          />
                        </div>
                      </div>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div>
                        <label className="block text-xs font-medium text-slate-600 mb-1">
                          Cover Photo URL or Upload
                        </label>
                        <div className="flex items-center gap-1.5">
                          <input
                            value={editCoverUrl}
                            onChange={(e) => setEditCoverUrl(e.target.value)}
                            placeholder="https://... or upload"
                            className="w-full rounded-xl bg-[#F7F9FC] border border-slate-200 px-3 py-2 text-xs text-[#0B1F51]"
                          />
                          <label className="inline-flex items-center gap-1 px-3 py-2 rounded-xl bg-[#EAF3FF] text-[#0B1F51] text-xs font-semibold cursor-pointer shrink-0">
                            <ImagePlus className="w-3.5 h-3.5" />
                            <span>Upload</span>
                            <input
                              type="file"
                              accept="image/*"
                              className="hidden"
                              onChange={(e) =>
                                handleImageFile(
                                  e.target.files?.[0],
                                  setEditCoverUrl,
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
                            value={editClinicPhotoUrl}
                            onChange={(e) => setEditClinicPhotoUrl(e.target.value)}
                            placeholder="https://... or upload"
                            className="w-full rounded-xl bg-[#F7F9FC] border border-slate-200 px-3 py-2 text-xs text-[#0B1F51]"
                          />
                          <label className="inline-flex items-center gap-1 px-3 py-2 rounded-xl bg-[#EAF3FF] text-[#0B1F51] text-xs font-semibold cursor-pointer shrink-0">
                            <ImagePlus className="w-3.5 h-3.5" />
                            <span>Upload</span>
                            <input
                              type="file"
                              accept="image/*"
                              className="hidden"
                              onChange={(e) =>
                                handleImageFile(
                                  e.target.files?.[0],
                                  setEditClinicPhotoUrl,
                                  640,
                                  480,
                                )
                              }
                            />
                          </label>
                        </div>
                      </div>
                    </div>

                    <div>
                      <label className="block text-xs font-medium text-slate-600 mb-1.5">
                        Google Maps Pin & Address Search
                      </label>
                      <ClinicLocationPicker
                        value={editLocation}
                        onChange={setEditLocation}
                        heightClassName="h-[220px]"
                      />
                    </div>

                    <div className="flex justify-end">
                      <button
                        type="button"
                        disabled={busyAction === 'save-profile'}
                        onClick={handleSaveClinicProfile}
                        className="px-5 py-2.5 rounded-full bg-[#0B1F51] text-white text-xs sm:text-sm font-semibold hover:bg-[#132d6e] disabled:opacity-50"
                      >
                        {busyAction === 'save-profile'
                          ? 'Saving Changes...'
                          : 'Save Clinic Location & Media'}
                      </button>
                    </div>
                  </div>
                </div>
              </div>

              {/* Network-Wide Clinic Map Overview */}
              <div className="rounded-[24px] border border-slate-200 bg-white p-5 sm:p-6 space-y-3">
                <h3 className="font-display text-base font-bold text-[#0B1F51]">
                  All Registered Clinics Map
                </h3>
                <ClinicMapViewer
                  clinics={clinics}
                  selectedClinicId={selectedClinic.id}
                  onSelectClinic={setSelectedClinicId}
                  heightClassName="h-[260px]"
                />
              </div>
            </div>
          )}
        </div>
      )}

      {/* Super Admin Governance: Registered Admins Roster */}
      {isSuperAdmin && (
        <div className="rounded-[24px] border border-slate-200 bg-white overflow-hidden">
          <div className="p-5 sm:p-6 border-b border-slate-100 flex items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <Shield className="w-4 h-4 text-[#0B1F51]" />
              <div>
                <h2 className="font-display text-base font-bold text-[#0B1F51]">
                  Registered Clinic Administrators & Super Admins
                </h2>
                <p className="text-xs text-slate-500">
                  Promote clinic admins, assign primary clinic branches, or revoke staff access.
                </p>
              </div>
            </div>
            <span className="text-xs font-mono tabular-nums text-slate-500">
              {admins.length} Account(s)
            </span>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-[#F7F9FC] border-b border-slate-200 text-xs font-medium text-slate-500">
                  <th className="py-3 px-4">Administrator</th>
                  <th className="py-3 px-4">Role</th>
                  <th className="py-3 px-4">Assigned Clinic</th>
                  <th className="py-3 px-4">Token Used</th>
                  <th className="py-3 px-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-sm">
                {admins.map((adm) => {
                  const isDev = adm.email === DEVELOPER_EMAIL;
                  const effectiveRole: AdminRole = isDev
                    ? 'super_admin'
                    : adm.role === 'super_admin'
                      ? 'super_admin'
                      : 'admin';
                  return (
                    <tr key={adm.uid} className="hover:bg-[#F7F9FC]/60">
                      <td className="py-3 px-4">
                        <p className="font-semibold text-[#0B1F51] text-xs sm:text-sm">
                          {adm.displayName}
                        </p>
                        <p className="text-xs text-slate-500">{adm.email}</p>
                      </td>
                      <td className="py-3 px-4">
                        {isDev ? (
                          <span className="inline-flex px-2.5 py-1 rounded-md border border-[#C5DFFF] bg-[#EAF3FF] text-xs font-semibold text-[#0B1F51]">
                            Platform Super Admin
                          </span>
                        ) : (
                          <select
                            aria-label={`Role for ${adm.email}`}
                            value={effectiveRole}
                            onChange={(e) =>
                              updateAdminRole(
                                adm.uid,
                                e.target.value as AdminRole,
                                adm.assignedClinicId || '',
                              )
                            }
                            className="rounded-lg bg-[#F7F9FC] border border-slate-200 px-2.5 py-1.5 text-xs font-medium text-[#0B1F51]"
                          >
                            <option value="admin">Clinic Admin</option>
                            <option value="super_admin">Super Admin</option>
                          </select>
                        )}
                      </td>
                      <td className="py-3 px-4">
                        <select
                          aria-label={`Clinic assignment for ${adm.email}`}
                          value={adm.assignedClinicId || ''}
                          onChange={(e) =>
                            updateAdminRole(adm.uid, effectiveRole, e.target.value)
                          }
                          className="rounded-lg bg-[#F7F9FC] border border-slate-200 px-2.5 py-1.5 text-xs text-[#0B1F51] max-w-[180px]"
                        >
                          <option value="">All Clinics</option>
                          {clinics.map((c) => (
                            <option key={c.id} value={c.id}>
                              {c.name}
                            </option>
                          ))}
                        </select>
                      </td>
                      <td className="py-3 px-4 font-mono text-xs text-slate-500">
                        {adm.tokenId}
                      </td>
                      <td className="py-3 px-4 text-right">
                        {adm.uid !== uid && !isDev ? (
                          <button
                            type="button"
                            onClick={() => revokeAdminRecord(adm.uid)}
                            className="px-3 py-1.5 rounded-lg border border-red-200 text-red-700 text-xs font-semibold hover:bg-red-50"
                          >
                            Revoke
                          </button>
                        ) : (
                          <span className="text-xs text-slate-400">Protected</span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Register Clinic Modal */}
      {showAddModal && (
        <div className="fixed inset-0 z-50 bg-[#0B1F51]/40 backdrop-blur-[2px] flex items-center justify-center p-4">
          <div className="bg-white rounded-[24px] max-w-xl w-full p-6 shadow-2xl border border-slate-200 max-h-[92vh] overflow-y-auto">
            <div className="flex items-center justify-between mb-4">
              <h3 className="font-display text-lg font-bold text-[#0B1F51]">
                Register New Clinic
              </h3>
              <button
                type="button"
                aria-label="Close modal"
                onClick={() => setShowAddModal(false)}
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
                    value={newName}
                    onChange={(e) => setNewName(e.target.value)}
                    placeholder="Metro Heart & Wellness"
                    className="w-full rounded-xl border border-slate-200 px-3.5 py-2 text-sm text-[#0B1F51]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1">
                    Location Label
                  </label>
                  <input
                    value={newLocation.locationLabel}
                    onChange={(e) =>
                      setNewLocation((prev) => ({
                        ...prev,
                        locationLabel: e.target.value,
                      }))
                    }
                    placeholder="Midtown Medical Quarter"
                    className="w-full rounded-xl border border-slate-200 px-3.5 py-2 text-sm text-[#0B1F51]"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">
                  Google Maps Address & Coordinates
                </label>
                <ClinicLocationPicker
                  value={newLocation}
                  onChange={setNewLocation}
                  heightClassName="h-[190px]"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1">
                    City
                  </label>
                  <input
                    value={newLocation.city}
                    onChange={(e) =>
                      setNewLocation((prev) => ({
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
                    Phone
                  </label>
                  <input
                    value={newPhone}
                    onChange={(e) => setNewPhone(e.target.value)}
                    placeholder="+1 555 234 5678"
                    className="w-full rounded-xl border border-slate-200 px-3.5 py-2 text-sm text-[#0B1F51]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1">
                    Initial Subscription
                  </label>
                  <select
                    value={newPlan}
                    onChange={(e) =>
                      setNewPlan(e.target.value as SubscriptionPlan)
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
                  value={newHours}
                  onChange={(e) => setNewHours(e.target.value)}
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
                      value={newCoverUrl}
                      onChange={(e) => setNewCoverUrl(e.target.value)}
                      placeholder="https://..."
                      className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs text-[#0B1F51]"
                    />
                    <label className="px-2.5 py-2 rounded-xl bg-[#EAF3FF] text-[#0B1F51] text-xs font-semibold cursor-pointer shrink-0">
                      Upload
                      <input
                        type="file"
                        accept="image/*"
                        className="hidden"
                        onChange={(e) =>
                          handleImageFile(
                            e.target.files?.[0],
                            setNewCoverUrl,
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
                      value={newPhotoUrl}
                      onChange={(e) => setNewPhotoUrl(e.target.value)}
                      placeholder="https://..."
                      className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs text-[#0B1F51]"
                    />
                    <label className="px-2.5 py-2 rounded-xl bg-[#EAF3FF] text-[#0B1F51] text-xs font-semibold cursor-pointer shrink-0">
                      Upload
                      <input
                        type="file"
                        accept="image/*"
                        className="hidden"
                        onChange={(e) =>
                          handleImageFile(
                            e.target.files?.[0],
                            setNewPhotoUrl,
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
                  onClick={() => setShowAddModal(false)}
                  className="px-4 py-2 rounded-full bg-[#C5DFFF] text-[#0B1F51] text-xs font-semibold"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={busyAction === 'create-clinic'}
                  className="px-5 py-2 rounded-full bg-[#0B1F51] text-white text-xs font-semibold"
                >
                  {busyAction === 'create-clinic' ? 'Registering...' : 'Register Clinic'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </section>
  );
}
