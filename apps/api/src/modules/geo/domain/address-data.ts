import type { GeoPrecision } from '@prisma/client';

export interface AddressData {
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

export interface GeoCoordinateFields {
  latitude?: number | null;
  longitude?: number | null;
  geoPrecision?: GeoPrecision | null;
  geocodedAt?: Date | null;
}

export interface StoredGeoFields {
  latitude: number | null;
  longitude: number | null;
  geoPrecision: GeoPrecision | null;
  geocodedAt: Date | null;
}

export function normalizeGeoFields(input: GeoCoordinateFields): StoredGeoFields {
  if (input.latitude == null || input.longitude == null) {
    return { latitude: null, longitude: null, geoPrecision: null, geocodedAt: null };
  }
  return {
    latitude: input.latitude,
    longitude: input.longitude,
    geoPrecision: input.geoPrecision ?? 'MANUAL',
    geocodedAt: input.geocodedAt ?? new Date(),
  };
}
