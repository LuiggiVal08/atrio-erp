import { useGeoCities, useGeoCountries, useGeoStates } from '@/shared/hooks/useGeo';

interface AddressValues {
  country: string
  state: string
  city: string
  stateCode?: string
  cityId?: string
  addressLine: string
  reference?: string
  postalCode?: string
}

interface AddressInputProps {
  value: AddressValues
  onChange: (value: AddressValues) => void
  label?: string
  error?: string
  disabled?: boolean
  className?: string
}

const inputClass =
  'w-full rounded-lg border border-border bg-canvas px-3 py-2 text-sm text-text-primary focus:border-accent focus:outline-none placeholder:text-text-secondary'

const MANUAL = '__manual__'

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

  const stateOptions = statesQuery.data ?? [];
  const cityOptions = citiesQuery.data ?? [];

  return (
    <div className={className}>
      {label && (
        <label className="mb-1 block text-xs font-medium text-text-secondary">
          {label}
        </label>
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
            set({ cityId: city?.id, city: city?.name ?? '' });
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
      {error && <p className="mt-1 text-xs text-error">{error}</p>}
    </div>
  )
}

export type { AddressValues }
