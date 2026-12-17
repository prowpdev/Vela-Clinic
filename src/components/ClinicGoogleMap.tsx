import {
  AdvancedMarker,
  APIProvider,
  InfoWindow,
  Map as GoogleMap,
  Pin,
  useMapsLibrary,
} from '@vis.gl/react-google-maps';
import { ExternalLink, MapPin, Search } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import type { Clinic } from '../types/clinic';
import { evaluateClinicSubscription, isSafeImageUrl } from '../utils/subscription';

const MAPS_API_KEY = (import.meta.env.VITE_GOOGLE_MAPS_API_KEY || '').trim();
const ATTRIBUTION_IDS = ['gmp_mcp_codeassist_v1_aistudio'];
const DEFAULT_CENTER = { lat: 50.4501, lng: 30.5234 };

export function buildExternalGoogleMapsUrl(clinic: Pick<Clinic, 'name' | 'address' | 'latitude' | 'longitude' | 'hasCoordinates' | 'placeId'>): string {
  if (clinic.hasCoordinates && typeof clinic.latitude === 'number' && typeof clinic.longitude === 'number') {
    const base = `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(
      `${clinic.latitude},${clinic.longitude}`,
    )}`;
    return clinic.placeId ? `${base}&query_place_id=${encodeURIComponent(clinic.placeId)}` : base;
  }
  return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(
    `${clinic.name} ${clinic.address}`,
  )}`;
}

interface ClinicMapViewerProps {
  clinics: Clinic[];
  selectedClinicId?: string;
  onSelectClinic?: (clinicId: string) => void;
  heightClassName?: string;
}

export function ClinicMapViewer({
  clinics,
  selectedClinicId,
  onSelectClinic,
  heightClassName = 'h-[260px]',
}: ClinicMapViewerProps) {
  const [activeInfoClinicId, setActiveInfoClinicId] = useState<string | null>(
    selectedClinicId || null,
  );

  useEffect(() => {
    if (selectedClinicId) {
      setActiveInfoClinicId(selectedClinicId);
    }
  }, [selectedClinicId]);

  const mappableClinics = useMemo(
    () =>
      clinics.filter(
        (c) =>
          c.hasCoordinates &&
          typeof c.latitude === 'number' &&
          typeof c.longitude === 'number',
      ),
    [clinics],
  );

  const focusedClinic = useMemo(() => {
    if (selectedClinicId) {
      const exact = mappableClinics.find((c) => c.id === selectedClinicId);
      if (exact) return exact;
    }
    return mappableClinics[0];
  }, [mappableClinics, selectedClinicId]);

  const mapCenter = useMemo(() => {
    if (focusedClinic && typeof focusedClinic.latitude === 'number' && typeof focusedClinic.longitude === 'number') {
      return { lat: focusedClinic.latitude, lng: focusedClinic.longitude };
    }
    return DEFAULT_CENTER;
  }, [focusedClinic]);

  const fallbackClinic =
    clinics.find((c) => c.id === selectedClinicId) || clinics[0] || null;

  if (!MAPS_API_KEY || mappableClinics.length === 0) {
    return (
      <div className="rounded-2xl border border-slate-200 bg-white p-4">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-start gap-2.5 min-w-0">
            <MapPin className="w-4 h-4 text-[#0B1F51] shrink-0 mt-0.5" />
            <div className="min-w-0">
              <p className="text-xs font-semibold text-[#0B1F51] truncate">
                {fallbackClinic?.name || 'Clinic Location'}
              </p>
              <p className="text-xs text-slate-600 mt-0.5">
                {fallbackClinic?.locationLabel
                  ? `${fallbackClinic.locationLabel} · ${fallbackClinic.address}`
                  : fallbackClinic?.address || 'Select a clinic to inspect map location'}
              </p>
            </div>
          </div>
          {fallbackClinic && (
            <a
              href={buildExternalGoogleMapsUrl(fallbackClinic)}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 text-xs font-semibold text-[#0B1F51] hover:underline shrink-0"
            >
              <span>Google Maps</span>
              <ExternalLink className="w-3.5 h-3.5" />
            </a>
          )}
        </div>
      </div>
    );
  }

  const infoClinic =
    mappableClinics.find((c) => c.id === activeInfoClinicId) || null;

  return (
    <div className="rounded-2xl border border-slate-200 bg-white overflow-hidden">
      <div className={`w-full ${heightClassName}`}>
        <APIProvider apiKey={MAPS_API_KEY}>
          <GoogleMap
            key={focusedClinic?.id || 'all-clinics'}
            defaultCenter={mapCenter}
            defaultZoom={selectedClinicId ? 14 : 11}
            mapId="DEMO_MAP_ID"
            internalUsageAttributionIds={ATTRIBUTION_IDS}
            gestureHandling="cooperative"
            disableDefaultUI={false}
          >
            {mappableClinics.map((clinic) => {
              const sub = evaluateClinicSubscription(clinic);
              const isSelected = clinic.id === selectedClinicId;
              const pinBg = !sub.canAcceptBookings
                ? '#B91C1C'
                : isSelected
                  ? '#0B1F51'
                  : '#2563EB';
              const pinBorder = !sub.canAcceptBookings ? '#7F1D1D' : '#0B1F51';
              return (
                <AdvancedMarker
                  key={clinic.id}
                  position={{
                    lat: clinic.latitude as number,
                    lng: clinic.longitude as number,
                  }}
                  title={clinic.name}
                  onClick={() => {
                    setActiveInfoClinicId(clinic.id);
                    onSelectClinic?.(clinic.id);
                  }}
                >
                  <Pin
                    background={pinBg}
                    borderColor={pinBorder}
                    glyphColor="#FFFFFF"
                  />
                </AdvancedMarker>
              );
            })}

            {infoClinic &&
              typeof infoClinic.latitude === 'number' &&
              typeof infoClinic.longitude === 'number' && (
                <InfoWindow
                  position={{ lat: infoClinic.latitude, lng: infoClinic.longitude }}
                  onCloseClick={() => setActiveInfoClinicId(null)}
                >
                  <div className="max-w-[230px] p-0.5 text-[#0B1F51]">
                    {isSafeImageUrl(infoClinic.clinicPhotoUrl) && (
                      <img
                        src={infoClinic.clinicPhotoUrl}
                        alt={infoClinic.name}
                        className="w-full h-20 object-cover rounded-lg mb-2"
                      />
                    )}
                    <p className="font-semibold text-xs leading-snug">
                      {infoClinic.name}
                    </p>
                    {infoClinic.locationLabel && (
                      <p className="text-[11px] font-medium text-slate-500 mt-0.5">
                        {infoClinic.locationLabel}
                      </p>
                    )}
                    <p className="text-[11px] text-slate-700 mt-1">
                      {infoClinic.address}
                    </p>
                    <p className="text-[11px] text-slate-500 mt-0.5">
                      {infoClinic.hours}
                    </p>
                    <a
                      href={buildExternalGoogleMapsUrl(infoClinic)}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 mt-1.5 text-[11px] font-semibold text-[#0B1F51] underline"
                    >
                      <span>Open in Google Maps</span>
                      <ExternalLink className="w-3 h-3" />
                    </a>
                  </div>
                </InfoWindow>
              )}
          </GoogleMap>
        </APIProvider>
      </div>

      {focusedClinic && (
        <div className="px-3.5 py-2.5 bg-[#F7F9FC] border-t border-slate-200 flex items-center justify-between gap-3 text-xs">
          <div className="min-w-0">
            <p className="font-semibold text-[#0B1F51] truncate">
              {focusedClinic.locationLabel || focusedClinic.city} · {focusedClinic.name}
            </p>
            <p className="text-slate-600 truncate">{focusedClinic.address}</p>
          </div>
          <a
            href={buildExternalGoogleMapsUrl(focusedClinic)}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1 font-semibold text-[#0B1F51] hover:underline shrink-0"
          >
            <span>Directions</span>
            <ExternalLink className="w-3.5 h-3.5" />
          </a>
        </div>
      )}
    </div>
  );
}

export interface ClinicLocationSelection {
  address: string;
  city: string;
  locationLabel: string;
  placeId: string;
  latitude?: number;
  longitude?: number;
  hasCoordinates: boolean;
}

interface ClinicLocationPickerProps {
  value: ClinicLocationSelection;
  onChange: (next: ClinicLocationSelection) => void;
  heightClassName?: string;
}

interface PlaceLike {
  fetchFields: (opts: { fields: string[] }) => Promise<unknown>;
  formattedAddress?: string | null;
  displayName?: string | null;
  id?: string | null;
  location?: { lat: () => number; lng: () => number } | null;
}

interface PlacePredictionLike {
  placeId: string;
  text: { text: string };
  mainText?: { text: string } | null;
  secondaryText?: { text: string } | null;
  toPlace: () => PlaceLike;
}

interface PlaceSuggestionItem {
  id: string;
  mainText: string;
  secondaryText: string;
  rawPrediction: PlacePredictionLike;
}

function PlacesAutocompleteAndMap({
  value,
  onChange,
  heightClassName,
}: ClinicLocationPickerProps) {
  const placesLib = useMapsLibrary('places');
  const [searchInput, setSearchInput] = useState(value.address || '');
  const [suggestions, setSuggestions] = useState<PlaceSuggestionItem[]>([]);
  const [searching, setSearching] = useState(false);
  const sessionTokenRef = useRef<NonNullable<typeof placesLib>['AutocompleteSessionToken'] extends new (...args: never[]) => infer T ? T | null : unknown>(null);

  useEffect(() => {
    setSearchInput(value.address || '');
  }, [value.address]);

  useEffect(() => {
    if (!placesLib) return;
    if (!sessionTokenRef.current) {
      sessionTokenRef.current = new placesLib.AutocompleteSessionToken();
    }
  }, [placesLib]);

  useEffect(() => {
    const trimmed = searchInput.trim();
    if (!placesLib || trimmed.length < 3) {
      setSuggestions([]);
      return;
    }

    let cancelled = false;
    const timer = window.setTimeout(async () => {
      setSearching(true);
      try {
        if (!sessionTokenRef.current) {
          sessionTokenRef.current = new placesLib.AutocompleteSessionToken();
        }
        const { suggestions: raw } =
          await placesLib.AutocompleteSuggestion.fetchAutocompleteSuggestions({
            input: trimmed,
            sessionToken: sessionTokenRef.current,
          });
        if (cancelled) return;
        const mapped: PlaceSuggestionItem[] = [];
        for (const item of raw) {
          if (item.placePrediction) {
            mapped.push({
              id: item.placePrediction.placeId,
              mainText: item.placePrediction.mainText?.text || item.placePrediction.text.text,
              secondaryText: item.placePrediction.secondaryText?.text || '',
              rawPrediction: item.placePrediction,
            });
          }
        }
        setSuggestions(mapped.slice(0, 5));
      } catch {
        if (!cancelled) setSuggestions([]);
      } finally {
        if (!cancelled) setSearching(false);
      }
    }, 280);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [placesLib, searchInput]);

  const handleSelectSuggestion = async (item: PlaceSuggestionItem) => {
    try {
      const place = item.rawPrediction.toPlace();
      await place.fetchFields({
        fields: ['formattedAddress', 'location', 'displayName', 'id'],
      });
      const lat = place.location?.lat();
      const lng = place.location?.lng();
      const formattedAddress = place.formattedAddress || item.mainText;
      const cityGuess =
        item.secondaryText.split(',')[0]?.trim() || value.city || 'Metro';

      onChange({
        address: formattedAddress,
        city: cityGuess,
        locationLabel: value.locationLabel || place.displayName || item.mainText,
        placeId: place.id || item.id,
        latitude: typeof lat === 'number' ? Number(lat.toFixed(6)) : value.latitude,
        longitude: typeof lng === 'number' ? Number(lng.toFixed(6)) : value.longitude,
        hasCoordinates: typeof lat === 'number' && typeof lng === 'number',
      });
      setSearchInput(formattedAddress);
      setSuggestions([]);
      if (placesLib) {
        sessionTokenRef.current = new placesLib.AutocompleteSessionToken();
      }
    } catch {
      // Keep typed input if fetchFields fails
    }
  };

  const center =
    value.hasCoordinates &&
    typeof value.latitude === 'number' &&
    typeof value.longitude === 'number'
      ? { lat: value.latitude, lng: value.longitude }
      : DEFAULT_CENTER;

  return (
    <div className="space-y-2.5">
      <div className="relative">
        <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
        <input
          type="text"
          value={searchInput}
          onChange={(e) => {
            setSearchInput(e.target.value);
            onChange({ ...value, address: e.target.value });
          }}
          placeholder="Search clinic address on Google Maps..."
          className="w-full rounded-xl bg-white border border-slate-200 pl-9 pr-3.5 py-2 text-sm text-[#0B1F51] focus:border-[#0B1F51] focus:outline-none"
        />
        {searching && (
          <span className="absolute right-3 top-1/2 -translate-y-1/2 text-[11px] text-slate-400">
            Searching...
          </span>
        )}
      </div>

      {suggestions.length > 0 && (
        <div className="rounded-xl border border-slate-200 bg-white divide-y divide-slate-100 shadow-sm max-h-44 overflow-y-auto">
          {suggestions.map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => handleSelectSuggestion(item)}
              className="w-full text-left px-3 py-2 hover:bg-[#EAF3FF] transition-colors"
            >
              <p className="text-xs font-semibold text-[#0B1F51] truncate">
                {item.mainText}
              </p>
              {item.secondaryText && (
                <p className="text-[11px] text-slate-500 truncate">
                  {item.secondaryText}
                </p>
              )}
            </button>
          ))}
        </div>
      )}

      <div className={`w-full ${heightClassName || 'h-[220px]'} rounded-xl overflow-hidden border border-slate-200`}>
        <GoogleMap
          center={center}
          zoom={value.hasCoordinates ? 15 : 11}
          mapId="DEMO_MAP_ID"
          internalUsageAttributionIds={ATTRIBUTION_IDS}
          gestureHandling="cooperative"
          onClick={(e) => {
            const latLng = e.detail.latLng;
            if (!latLng) return;
            onChange({
              ...value,
              latitude: Number(latLng.lat.toFixed(6)),
              longitude: Number(latLng.lng.toFixed(6)),
              hasCoordinates: true,
            });
          }}
        >
          {value.hasCoordinates &&
            typeof value.latitude === 'number' &&
            typeof value.longitude === 'number' && (
              <AdvancedMarker
                position={{ lat: value.latitude, lng: value.longitude }}
                title="Clinic Pin"
              >
                <Pin background="#0B1F51" borderColor="#0B1F51" glyphColor="#FFFFFF" />
              </AdvancedMarker>
            )}
        </GoogleMap>
      </div>

      <p className="text-[11px] text-slate-500 flex items-center justify-between gap-2">
        <span>Search via Google Places or click directly on the map to place the clinic pin.</span>
        {value.hasCoordinates &&
          typeof value.latitude === 'number' &&
          typeof value.longitude === 'number' && (
            <span className="font-mono tabular-nums text-[#0B1F51] shrink-0">
              {value.latitude.toFixed(4)}, {value.longitude.toFixed(4)}
            </span>
          )}
      </p>
    </div>
  );
}

export function ClinicLocationPicker({
  value,
  onChange,
  heightClassName = 'h-[220px]',
}: ClinicLocationPickerProps) {
  if (!MAPS_API_KEY) {
    return (
      <div className="space-y-2 rounded-xl border border-slate-200 bg-[#F7F9FC] p-3">
        <p className="text-xs text-slate-600">
          Google Maps key is not configured in the current build environment. Enter coordinates manually below.
        </p>
        <div className="grid grid-cols-2 gap-2">
          <input
            type="number"
            step="0.0001"
            value={value.latitude ?? ''}
            onChange={(e) => {
              const lat = Number(e.target.value);
              onChange({
                ...value,
                latitude: Number.isNaN(lat) ? undefined : lat,
                hasCoordinates: !Number.isNaN(lat) && typeof value.longitude === 'number',
              });
            }}
            placeholder="Latitude (e.g. 50.4501)"
            className="rounded-lg bg-white border border-slate-200 px-2.5 py-1.5 text-xs text-[#0B1F51]"
          />
          <input
            type="number"
            step="0.0001"
            value={value.longitude ?? ''}
            onChange={(e) => {
              const lng = Number(e.target.value);
              onChange({
                ...value,
                longitude: Number.isNaN(lng) ? undefined : lng,
                hasCoordinates: typeof value.latitude === 'number' && !Number.isNaN(lng),
              });
            }}
            placeholder="Longitude (e.g. 30.5234)"
            className="rounded-lg bg-white border border-slate-200 px-2.5 py-1.5 text-xs text-[#0B1F51]"
          />
        </div>
      </div>
    );
  }

  return (
    <APIProvider apiKey={MAPS_API_KEY}>
      <PlacesAutocompleteAndMap
        value={value}
        onChange={onChange}
        heightClassName={heightClassName}
      />
    </APIProvider>
  );
}
