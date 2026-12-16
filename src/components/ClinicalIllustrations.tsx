export function DoctorPortraitIllustration({
  doctorName,
  specialty,
  room,
  clinicName,
}: {
  doctorName?: string;
  specialty?: string;
  room?: string;
  clinicName?: string;
}) {
  return (
    <div className="relative h-full min-h-[300px] lg:min-h-[460px] w-full overflow-hidden rounded-[20px] bg-gradient-to-br from-[#DCEBFF] via-[#EAF3FF] to-[#D4E6FF] flex flex-col justify-between p-6">
      {/* Subtle architectural clinic backdrop */}
      <svg
        viewBox="0 0 400 440"
        className="w-full h-full max-h-[340px] mx-auto select-none"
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

        {/* Soft clinic room window & wall framing */}
        <rect x="28" y="24" width="144" height="190" rx="14" fill="#FFFFFF" fillOpacity="0.65" />
        <rect x="44" y="42" width="112" height="72" rx="8" fill="#C5DFFF" fillOpacity="0.55" />
        <rect x="44" y="128" width="112" height="68" rx="8" fill="#C5DFFF" fillOpacity="0.35" />
        <circle cx="332" cy="70" r="32" fill="#FFFFFF" fillOpacity="0.6" />
        <path d="M332 54v32M316 70h32" stroke="#0B1F51" strokeWidth="4" strokeLinecap="round" opacity="0.18" />

        {/* Soft floor shadow */}
        <ellipse cx="200" cy="408" rx="120" ry="16" fill="#0B1F51" fillOpacity="0.08" />

        {/* Doctor shoulders & white lab coat */}
        <path
          d="M84 408 C84 316, 126 266, 200 266 C274 266, 316 316, 316 408 Z"
          fill="url(#coatGrad)"
          stroke="#CBD8EC"
          strokeWidth="2"
        />

        {/* Navy clinical blouse beneath coat */}
        <path
          d="M162 270 L200 342 L238 270 Z"
          fill="#0B1F51"
          fillOpacity="0.88"
        />

        {/* Coat lapels */}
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

        {/* Neck & Head */}
        <rect x="180" y="220" width="40" height="52" rx="16" fill="url(#skinGrad)" />
        <path
          d="M144 166 C144 114, 256 114, 256 166 C256 218, 232 238, 200 238 C168 238, 144 218, 144 166 Z"
          fill="url(#hairGrad)"
        />
        <ellipse cx="200" cy="176" rx="46" ry="56" fill="url(#skinGrad)" />

        {/* Hair crown & side sweep */}
        <path
          d="M152 162 C154 120, 246 116, 248 164 C232 142, 186 138, 152 162 Z"
          fill="url(#hairGrad)"
        />

        {/* Calm facial features */}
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

        {/* Stethoscope */}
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

        {/* Sky-Blue Medical Clipboard (matching screenshot motif) */}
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

      {/* Clean unboxed typographic summary at bottom of card */}
      <div className="mt-4 pt-4 border-t border-[#0B1F51]/10">
        <p className="text-xs font-medium text-[#0B1F51]/70">
          {specialty ? specialty.charAt(0).toUpperCase() + specialty.slice(1) : 'Specialist Selection'}
          {room ? ` · ${room}` : ''}
        </p>
        <p className="font-display text-base font-semibold text-[#0B1F51] mt-0.5 truncate">
          {doctorName || 'Select a doctor to view schedule'}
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
      {/* Floor ellipse */}
      <ellipse cx="140" cy="182" rx="108" ry="18" fill="#E2ECF9" />

      {/* Wall medical frames */}
      <g transform="translate(46, 36) skewY(-18)">
        <rect x="0" y="0" width="28" height="34" rx="3" fill="#FFFFFF" stroke="#B8CCE6" strokeWidth="1.5" />
        <line x1="6" y1="10" x2="22" y2="10" stroke="#94B5DF" strokeWidth="2" />
        <line x1="6" y1="17" x2="18" y2="17" stroke="#CBD8EC" strokeWidth="2" />
      </g>
      <g transform="translate(82, 22) skewY(-18)">
        <rect x="0" y="0" width="28" height="34" rx="3" fill="#FFFFFF" stroke="#B8CCE6" strokeWidth="1.5" />
        <circle cx="14" cy="14" r="6" fill="#C5DFFF" />
      </g>

      {/* Clinic cross badge */}
      <g transform="translate(152, 28)">
        <rect x="0" y="0" width="32" height="32" rx="8" fill="#FFFFFF" stroke="#B8CCE6" strokeWidth="1.5" />
        <path d="M16 9v14M9 16h14" stroke="#E11D48" strokeWidth="3.5" strokeLinecap="round" />
      </g>

      {/* Isometric reception / consultation desk */}
      <polygon points="78,128 144,96 202,126 136,158" fill="#9EC6F7" />
      <polygon points="78,128 136,158 136,180 78,150" fill="#5E95D8" />
      <polygon points="136,158 202,126 202,148 136,180" fill="#3C73B8" />

      {/* Monitor on desk */}
      <polygon points="122,94 148,82 148,108 122,120" fill="#0B1F51" />
      <polygon points="125,96 145,86 145,106 125,116" fill="#C5DFFF" />

      {/* Seated patient (left) */}
      <ellipse cx="92" cy="166" rx="14" ry="8" fill="#1E293B" fillOpacity="0.14" />
      <path d="M84 128 C84 114, 102 114, 104 128 L108 156 L84 156 Z" fill="#0B1F51" />
      <circle cx="94" cy="108" r="9" fill="#F1C7A8" />
      <path d="M85 106 C86 98, 102 98, 103 106 Z" fill="#334155" />

      {/* Standing clinician with clipboard (right) */}
      <path d="M180 112 C180 98, 206 98, 208 114 L212 166 L178 166 Z" fill="#FFFFFF" stroke="#B8CCE6" strokeWidth="1.5" />
      <rect x="184" y="164" width="8" height="20" rx="3" fill="#0B1F51" />
      <rect x="196" y="164" width="8" height="20" rx="3" fill="#0B1F51" />
      <circle cx="194" cy="90" r="9.5" fill="#F1C7A8" />
      <path d="M184 89 C185 80, 203 80, 204 89 Z" fill="#1E293B" />
      {/* Mini clipboard */}
      <rect x="166" y="116" width="14" height="19" rx="2" fill="#4BA3F7" />
      <rect x="168" y="119" width="10" height="13" rx="1" fill="#FFFFFF" />
    </svg>
  );
}
