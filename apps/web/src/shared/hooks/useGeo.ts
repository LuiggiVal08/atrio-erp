import { useQuery } from '@tanstack/react-query';

import { refQueryOptions } from '@/core/lib/query-defaults';
import api from '@/shared/lib/api/client';

export interface GeoCountry {
  iso2: string;
  name: string;
  emoji: string | null;
  phonecode: string | null;
  currency: string | null;
}

export interface GeoState {
  id: string;
  code: string;
  name: string;
  latitude?: number | null;
  longitude?: number | null;
}

export interface GeoCity {
  id: string;
  name: string;
  latitude?: number | null;
  longitude?: number | null;
}

function unwrap<T>(data: unknown): T[] {
  const payload = data as { data?: T[]; items?: T[] };
  return payload?.data ?? payload?.items ?? (Array.isArray(data) ? data : []);
}

export function useGeoCountries() {
  return useQuery<GeoCountry[]>({
    ...refQueryOptions(),
    queryKey: ['geo', 'countries'],
    queryFn: async () => unwrap<GeoCountry>((await api.get('/geo/countries')).data),
  });
}

export function useGeoStates(countryIso2?: string) {
  return useQuery<GeoState[]>({
    ...refQueryOptions(),
    enabled: !!countryIso2,
    queryKey: ['geo', 'states', countryIso2],
    queryFn: async () =>
      unwrap<GeoState>((await api.get(`/geo/countries/${countryIso2}/states`)).data),
  });
}

export function useGeoCities(stateId?: string) {
  return useQuery<GeoCity[]>({
    ...refQueryOptions(),
    enabled: !!stateId,
    queryKey: ['geo', 'cities', stateId],
    queryFn: async () => unwrap<GeoCity>((await api.get(`/geo/states/${stateId}/cities`)).data),
  });
}
