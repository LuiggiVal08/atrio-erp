import { useEffect, useRef } from 'react';

import { useGeoCities, useGeoCountries, useGeoStates } from '@/shared/hooks/useGeo';
import { LocationPickerMap } from '@/shared/ui/LocationPickerMap';

interface AddressValues {
  country: string;
  state: string;
  city: string;
  stateCode?: string;
  cityId?: string;
  addressLine: string;
  reference?: string;
  postalCode?: string;
  latitude?: number;
  longitude?: number;
}

interface AddressInputProps {
  value: AddressValues;
  onChange: (value: AddressValues) => void;
  label?: string;
  error?: string;
  disabled?: boolean;
  className?: string;
}

const inputClass =
  'w-full rounded-lg border border-border bg-canvas px-3 py-2 text-sm text-text-primary focus:border-accent focus:outline-none placeholder:text-text-secondary';

const MANUAL = '__manual__';

function parseCoordinate(raw: string): number | undefined {
  if (raw.trim() === '') return undefined;
  const parsed = Number(raw);
  return Number.isFinite(parsed) ? parsed : undefined;
}

export function AddressInput({
  value,
  onChange,
  label,
  error,
  disabled,
  className = '',
}: AddressInputProps) {
  const countriesQuery = useGeoCountries();
  const statesQuery = useGeoStates(value.country || undefined);
  const selectedState = statesQuery.data?.find((state) => state.code === value.stateCode);
  const citiesQuery = useGeoCities(selectedState?.id);
  const selectedCity = citiesQuery.data?.find((city) => city.id === value.cityId);

  const set = (patch: Partial<AddressValues>) => onChange({ ...value, ...patch });

  const countryOptions = countriesQuery.data?.length
    ? countriesQuery.data
    : [{ iso2: value.country, name: value.country, emoji: null, phonecode: null, currency: null }];

  const stateOptionsRef = useRef(statesQuery.data ?? []);
  const cityOptionsRef = useRef(citiesQuery.data ?? []);
  const prevStateRef = useRef(value.state);
  const prevCityRef = useRef(value.city);

  if (statesQuery.data) stateOptionsRef.current = statesQuery.data;
  if (citiesQuery.data) cityOptionsRef.current = citiesQuery.data;

  const stateOptions = stateOptionsRef.current;
  const cityOptions = cityOptionsRef.current;

  // Auto-resolve stateCode from catalog when state changes as free text
  useEffect(() => {
    if (
      !stateOptions.length ||
      !value.state ||
      value.stateCode ||
      prevStateRef.current === value.state
    )
      return;
    prevStateRef.current = value.state;
    const matchingState = stateOptions.find(
      (s) => s.name.toLowerCase() === value.state.toLowerCase(),
    );
    if (matchingState) {
      onChange({ ...value, stateCode: matchingState.code, state: matchingState.name });
    }
  }, [value.state, value.country, stateOptions, value.stateCode, onChange, value]);

  // Auto-resolve cityId from catalog when city changes as free text
  useEffect(() => {
    if (!cityOptions.length || !value.city || value.cityId || prevCityRef.current === value.city)
      return;
    prevCityRef.current = value.city;
    const matchingCity = cityOptions.find((c) => c.name.toLowerCase() === value.city.toLowerCase());
    if (matchingCity) {
      onChange({ ...value, cityId: matchingCity.id, city: matchingCity.name });
    }
  }, [value.city, value.stateCode, cityOptions, value.cityId, onChange, value]);

  const useCurrentLocation = () => {
    if (typeof navigator === 'undefined' || !navigator.geolocation) return;
    navigator.geolocation.getCurrentPosition(
      (position) => {
        set({
          latitude: Number(position.coords.latitude.toFixed(6)),
          longitude: Number(position.coords.longitude.toFixed(6)),
        });
      },
      () => undefined,
    );
  };

  return (
    <div className={className}>
      {label && (
        <label className="mb-1 block text-xs font-medium text-text-secondary">{label}</label>
      )}
      <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
        <select
          value={value.country}
          onChange={(event) => {
            const country = event.target.value;
            onChange({
              ...value,
              country,
              state: '',
              stateCode: undefined,
              city: '',
              cityId: undefined,
              latitude: undefined,
              longitude: undefined,
            });
          }}
          className={inputClass}
          disabled={disabled}
        >
          {countryOptions.map((country) => (
            <option key={country.iso2} value={country.iso2}>
              {country.name}
            </option>
          ))}
        </select>
        <select
          value={selectedState ? selectedState.code : MANUAL}
          onChange={(event) => {
            if (event.target.value === MANUAL) {
              set({ stateCode: undefined, cityId: undefined, city: '' });
              return;
            }
            const state = stateOptions.find((item) => item.code === event.target.value);
            set({
              stateCode: state?.code,
              state: state?.name ?? '',
              cityId: undefined,
              city: '',
              latitude: state?.latitude ?? undefined,
              longitude: state?.longitude ?? undefined,
            });
          }}
          className={inputClass}
          disabled={disabled || statesQuery.isPending}
        >
          <option value={MANUAL}>Estado / Departamento (manual)</option>
          {stateOptions.map((state) => (
            <option key={state.id} value={state.code}>
              {state.name}
            </option>
          ))}
        </select>
        <select
          value={selectedCity ? selectedCity.id : MANUAL}
          onChange={(event) => {
            if (event.target.value === MANUAL) {
              set({ cityId: undefined, city: '' });
              return;
            }
            const city = cityOptions.find((item) => item.id === event.target.value);
            set({
              cityId: city?.id,
              city: city?.name ?? '',
              latitude: city?.latitude ?? selectedState?.latitude ?? undefined,
              longitude: city?.longitude ?? selectedState?.longitude ?? undefined,
            });
          }}
          className={inputClass}
          disabled={disabled || !selectedState || citiesQuery.isPending}
        >
          <option value={MANUAL}>Ciudad (manual)</option>
          {cityOptions.map((city) => (
            <option key={city.id} value={city.id}>
              {city.name}
            </option>
          ))}
        </select>
      </div>
      {(!value.stateCode || !value.cityId) && (
        <div className="mt-2 grid grid-cols-1 gap-2 sm:grid-cols-2">
          {!value.stateCode && (
            <input
              type="text"
              value={value.state}
              onChange={(event) => set({ state: event.target.value })}
              placeholder="Estado / Departamento"
              className={inputClass}
              disabled={disabled}
            />
          )}
          {!value.cityId && (
            <input
              type="text"
              value={value.city}
              onChange={(event) => set({ city: event.target.value })}
              placeholder="Ciudad / Municipio"
              className={inputClass}
              disabled={disabled}
            />
          )}
        </div>
      )}
      <div className="mt-2 grid grid-cols-1 gap-2 sm:grid-cols-2">
        <input
          type="text"
          value={value.addressLine}
          onChange={(event) => set({ addressLine: event.target.value })}
          placeholder="Dirección (calle, #, urbanización / barrio / parroquia)"
          className={`${inputClass} sm:col-span-2`}
          disabled={disabled}
        />
        <input
          type="text"
          value={value.reference ?? ''}
          onChange={(event) => set({ reference: event.target.value })}
          placeholder="Punto de referencia"
          className={inputClass}
          disabled={disabled}
        />
        <input
          type="text"
          value={value.postalCode ?? ''}
          onChange={(event) => set({ postalCode: event.target.value })}
          placeholder="Código postal"
          className={inputClass}
          disabled={disabled}
        />
      </div>
      <div className="mt-2 grid grid-cols-1 gap-2 sm:grid-cols-3">
        <input
          type="number"
          step="0.000001"
          min={-90}
          max={90}
          aria-label="Latitud"
          value={value.latitude ?? ''}
          onChange={(event) => set({ latitude: parseCoordinate(event.target.value) })}
          placeholder="Latitud (ej. 10.4806)"
          className={inputClass}
          disabled={disabled}
        />
        <input
          type="number"
          step="0.000001"
          min={-180}
          max={180}
          aria-label="Longitud"
          value={value.longitude ?? ''}
          onChange={(event) => set({ longitude: parseCoordinate(event.target.value) })}
          placeholder="Longitud (ej. -66.9036)"
          className={inputClass}
          disabled={disabled}
        />
        <button
          type="button"
          onClick={useCurrentLocation}
          disabled={disabled}
          className="rounded-lg border border-border bg-surface px-3 py-2 text-sm text-text-secondary transition-colors hover:bg-surface-secondary disabled:opacity-50"
        >
          Usar mi ubicación
        </button>
      </div>
      {(value.latitude != null || value.longitude != null) && (
        <div className="mt-4">
          <span className="mb-1 block text-xs font-medium text-text-secondary">
            Ajustar ubicación en el mapa
          </span>
          <div className="rounded-lg border border-border overflow-hidden">
            <LocationPickerMap
              latitude={value.latitude}
              longitude={value.longitude}
              onChange={(lat, lng) => set({ latitude: lat, longitude: lng })}
              disabled={disabled}
            />
          </div>
        </div>
      )}
      {error && <p className="mt-1 text-xs text-error">{error}</p>}
    </div>
  );
}

export type { AddressValues };
