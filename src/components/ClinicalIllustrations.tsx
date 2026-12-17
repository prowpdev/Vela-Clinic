import { Building2, MapPin, PauseCircle } from 'lucide-react';
import { useEffect, useState } from 'react';
import { isSafeImageUrl } from '../utils/subscription';

export function DoctorPortraitIllustration({
  doctorName,
  specialty,
  room,
  clinicName,
  locationLabel,
  profilePictureUrl,
  coverPhotoUrl,
  clinicPhotoUrl,
  isOnHold = false,
}: {
  doctorName?: string;
  specialty?: string;
  room?: string;
  clinicName?: string;
  locationLabel?: string;
  profilePictureUrl?: string;
  coverPhotoUrl?: string;
  clinicPhotoUrl?: string;
  isOnHold?: boolean;
}) {
  const [doctorImgFailed, setDoctorImgFailed] = useState(false);
  const [clinicImgFailed, setClinicImgFailed] = useState(false);

  useEffect(() => {
    setDoctorImgFailed(false);
  }, [profilePictureUrl]);

  useEffect(() => {
    setClinicImgFailed(false);
  }, [clinicPhotoUrl, coverPhotoUrl]);

  const showDoctorImage = !doctorImgFailed && isSafeImageUrl(profilePictureUrl);
  const clinicThumbUrl = isSafeImageUrl(clinicPhotoUrl)
    ? clinicPhotoUrl
    : isSafeImageUrl(coverPhotoUrl)
      ? coverPhotoUrl
      : '';
  const showClinicThumb = !clinicImgFailed && Boolean(clinicThumbUrl);

  return (
    <div className="relative h-full min-h-[340px] lg:min-h-[480px] w-full overflow-hidden rounded-[20px] bg-gradient-to-br from-[#DCEBFF] via-[#EAF3FF] to-[#D4E6FF] flex flex-col justify-between p-5 sm:p-6">
      {/* Subtle Clinic Header / On-Hold Overlay */}
      {(clinicName || isOnHold) && (
        <div className="relative z-10 flex items-center justify-between gap-2 mb-3">
          {clinicName ? (
            <div className="inline-flex items-center gap-2 rounded-xl bg-white/90 backdrop-blur-sm border border-[#0B1F51]/10 px-2.5 py-1.5 min-w-0 max-w-full">
              {showClinicThumb ? (
                <img
                  src={clinicThumbUrl}
                  alt={clinicName}
                  onError={() => setClinicImgFailed(true)}
                  className="w-7 h-7 rounded-lg object-cover shrink-0 border border-slate-200"
                />
              ) : (
                <div className="w-7 h-7 rounded-lg bg-[#EAF3FF] text-[#0B1F51] flex items-center justify-center shrink-0">
                  <Building2 className="w-3.5 h-3.5" />
                </div>
              )}
              <div className="min-w-0">
                <p className="text-[11px] font-semibold text-[#0B1F51] truncate">
                  {clinicName}
                </p>
                {locationLabel && (
                  <p className="text-[10px] text-slate-600 truncate flex items-center gap-1">
                    <MapPin className="w-2.5 h-2.5 shrink-0" />
                    <span className="truncate">{locationLabel}</span>
                  </p>
                )}
              </div>
            </div>
          ) : (
            <span />
          )}

          {isOnHold && (
            <span className="inline-flex items-center gap-1 rounded-lg bg-red-600 text-white px-2.5 py-1 text-[11px] font-semibold shrink-0">
              <PauseCircle className="w-3.5 h-3.5" />
              <span>On Hold</span>
            </span>
          )}
        </div>
      )}

      {/* Selected Clinic Doctor Profile Picture OR Fallback Clinical Vector Illustration */}
      {showDoctorImage ? (
        <div className="relative flex-1 min-h-[220px] rounded-2xl overflow-hidden bg-white border border-[#0B1F51]/10 shadow-sm">
          <img
            src={profilePictureUrl}
            alt={doctorName || 'Selected clinic physician'}
            onError={() => setDoctorImgFailed(true)}
            className="w-full h-full max-h-[340px] object-cover object-top"
          />
        </div>
      ) : (
        <svg
          viewBox="0 0 400 440"
          className="w-full h-full max-h-[320px] mx-auto select-none"
          aria-hidden="true"
        >
          <defs>
            <linearGradient id="coatGrad" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#FFFFFF" />
              <stop offset="100%" stopColor="#EDF3FB" />
            </linearGradient>
            <linearGradient id="skinGrad" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#F5D0B5" />
              <stop offset="100%" stopColor="#E6B89A" />
            </linearGradient>
            <linearGradient id="hairGrad" x1="0" y1="0" x2="1" y2="1">
              <stop offset="0%" stopColor="#D6A96E" />
              <stop offset="100%" stopColor="#B88649" />
            </linearGradient>
          </defs>

          <rect x="28" y="24" width="144" height="190" rx="14" fill="#FFFFFF" fillOpacity="0.65" />
          <rect x="44" y="42" width="112" height="72" rx="8" fill="#C5DFFF" fillOpacity="0.55" />
          <rect x="44" y="128" width="112" height="68" rx="8" fill="#C5DFFF" fillOpacity="0.35" />
          <circle cx="332" cy="70" r="32" fill="#FFFFFF" fillOpacity="0.6" />
          <path d="M332 54v32M316 70h32" stroke="#0B1F51" strokeWidth="4" strokeLinecap="round" opacity="0.18" />

          <ellipse cx="200" cy="408" rx="120" ry="16" fill="#0B1F51" fillOpacity="0.08" />

          <path
            d="M84 408 C84 316, 126 266, 200 266 C274 266, 316 316, 316 408 Z"
            fill="url(#coatGrad)"
            stroke="#CBD8EC"
            strokeWidth="2"
          />

          <path
            d="M162 270 L200 342 L238 270 Z"
            fill="#0B1F51"
            fillOpacity="0.88"
          />

          <path
            d="M162 270 L142 325 L178 360 L200 342 Z"
            fill="#FFFFFF"
            stroke="#D7E2F2"
            strokeWidth="1.5"
          />
          <path
            d="M238 270 L258 325 L222 360 L200 342 Z"
            fill="#FFFFFF"
            stroke="#D7E2F2"
            strokeWidth="1.5"
          />

          <rect x="180" y="220" width="40" height="52" rx="16" fill="url(#skinGrad)" />
          <path
            d="M144 166 C144 114, 256 114, 256 166 C256 218, 232 238, 200 238 C168 238, 144 218, 144 166 Z"
            fill="url(#hairGrad)"
          />
          <ellipse cx="200" cy="176" rx="46" ry="56" fill="url(#skinGrad)" />

          <path
            d="M152 162 C154 120, 246 116, 248 164 C232 142, 186 138, 152 162 Z"
            fill="url(#hairGrad)"
          />

          <circle cx="182" cy="174" r="3.2" fill="#0B1F51" />
          <circle cx="218" cy="174" r="3.2" fill="#0B1F51" />
          <path
            d="M174 163 Q182 159 190 163"
            stroke="#8C6239"
            strokeWidth="2.2"
            fill="none"
            strokeLinecap="round"
          />
          <path
            d="M210 163 Q218 159 226 163"
            stroke="#8C6239"
            strokeWidth="2.2"
            fill="none"
            strokeLinecap="round"
          />
          <path
            d="M188 198 Q200 208 212 198"
            stroke="#B5745C"
            strokeWidth="2.6"
            fill="none"
            strokeLinecap="round"
          />

          <path
            d="M156 266 C144 304, 150 344, 178 358"
            stroke="#1E293B"
            strokeWidth="5"
            fill="none"
            strokeLinecap="round"
          />
          <path
            d="M244 266 C256 304, 246 344, 222 356"
            stroke="#1E293B"
            strokeWidth="5"
            fill="none"
            strokeLinecap="round"
          />
          <circle cx="178" cy="360" r="10" fill="#94A3B8" stroke="#1E293B" strokeWidth="2.5" />
          <circle cx="178" cy="360" r="4" fill="#E2E8F0" />

          <g transform="translate(198, 296) rotate(-7)">
            <rect x="0" y="10" width="96" height="114" rx="10" fill="#4BA3F7" />
            <rect x="26" y="0" width="44" height="16" rx="5" fill="#0B1F51" />
            <rect x="10" y="24" width="76" height="86" rx="6" fill="#FFFFFF" />
            <rect x="20" y="38" width="46" height="6" rx="3" fill="#C5DFFF" />
            <rect x="20" y="54" width="56" height="5" rx="2.5" fill="#E2E8F0" />
            <rect x="20" y="66" width="44" height="5" rx="2.5" fill="#E2E8F0" />
            <rect x="20" y="78" width="52" height="5" rx="2.5" fill="#E2E8F0" />
          </g>
        </svg>
      )}

      {/* Clean unboxed typographic summary at bottom of card */}
      <div className="mt-4 pt-3.5 border-t border-[#0B1F51]/10">
        <p className="text-xs font-medium text-[#0B1F51]/70">
          {specialty ? specialty.charAt(0).toUpperCase() + specialty.slice(1) : 'Specialist Selection'}
          {room ? ` · ${room}` : ''}
        </p>
        <p className="font-display text-base font-semibold text-[#0B1F51] mt-0.5 truncate">
          {doctorName || 'Select a clinic or doctor'}
        </p>
        {clinicName && (
          <p className="text-xs text-slate-600 mt-0.5 truncate">{clinicName}</p>
        )}
      </div>
    </div>
  );
}

export function ConsultationSuccessIllustration() {
  return (
    <svg
      viewBox="0 0 280 210"
      className="w-48 sm:w-56 h-auto mx-auto my-3 select-none"
      aria-hidden="true"
    >
      <ellipse cx="140" cy="182" rx="108" ry="18" fill="#E2ECF9" />

      <g transform="translate(46, 36) skewY(-18)">
        <rect x="0" y="0" width="28" height="34" rx="3" fill="#FFFFFF" stroke="#B8CCE6" strokeWidth="1.5" />
        <line x1="6" y1="10" x2="22" y2="10" stroke="#94B5DF" strokeWidth="2" />
        <line x1="6" y1="17" x2="18" y2="17" stroke="#CBD8EC" strokeWidth="2" />
      </g>
      <g transform="translate(82, 22) skewY(-18)">
        <rect x="0" y="0" width="28" height="34" rx="3" fill="#FFFFFF" stroke="#B8CCE6" strokeWidth="1.5" />
        <circle cx="14" cy="14" r="6" fill="#C5DFFF" />
      </g>

      <g transform="translate(152, 28)">
        <rect x="0" y="0" width="32" height="32" rx="8" fill="#FFFFFF" stroke="#B8CCE6" strokeWidth="1.5" />
        <path d="M16 9v14M9 16h14" stroke="#E11D48" strokeWidth="3.5" strokeLinecap="round" />
      </g>

      <polygon points="78,128 144,96 202,126 136,158" fill="#9EC6F7" />
      <polygon points="78,128 136,158 136,180 78,150" fill="#5E95D8" />
      <polygon points="136,158 202,126 202,148 136,180" fill="#3C73B8" />

      <polygon points="122,94 148,82 148,108 122,120" fill="#0B1F51" />
      <polygon points="125,96 145,86 145,106 125,116" fill="#C5DFFF" />

      <ellipse cx="92" cy="166" rx="14" ry="8" fill="#1E293B" fillOpacity="0.14" />
      <path d="M84 128 C84 114, 102 114, 104 128 L108 156 L84 156 Z" fill="#0B1F51" />
      <circle cx="94" cy="108" r="9" fill="#F1C7A8" />
      <path d="M85 106 C86 98, 102 98, 103 106 Z" fill="#334155" />

      <path d="M180 112 C180 98, 206 98, 208 114 L212 166 L178 166 Z" fill="#FFFFFF" stroke="#B8CCE6" strokeWidth="1.5" />
      <rect x="184" y="164" width="8" height="20" rx="3" fill="#0B1F51" />
      <rect x="196" y="164" width="8" height="20" rx="3" fill="#0B1F51" />
      <circle cx="194" cy="90" r="9.5" fill="#F1C7A8" />
      <path d="M184 89 C185 80, 203 80, 204 89 Z" fill="#1E293B" />
      <rect x="166" y="116" width="14" height="19" rx="2" fill="#4BA3F7" />
      <rect x="168" y="119" width="10" height="13" rx="1" fill="#FFFFFF" />
    </svg>
  );
}
