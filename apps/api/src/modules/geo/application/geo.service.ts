import { BadRequestException, Injectable } from '@nestjs/common';
import { AddressType, type GeoPrecision } from '@prisma/client';

import { PrismaService } from '@/infrastructure/database/prisma.service';

import type { AddressData } from '../domain/address-data';

export interface ResolvedAddress {
  countryIso2: string;
  stateCode: string | null;
  stateName: string;
  cityId: string | null;
  cityName: string;
  latitude: number | null;
  longitude: number | null;
  geoPrecision: GeoPrecision | null;
  geocodedAt: Date | null;
}

export interface CreateCanonicalAddressData {
  tenantId: string;
  input: AddressData;
  partnerId?: string;
  type?: AddressType;
  isPrimary?: boolean;
  createdById?: string;
  updatedById?: string;
}

@Injectable()
export class GeoService {
  constructor(private readonly prisma: PrismaService) {}

  listCountries() {
    return this.prisma.geoCountry.findMany({
      orderBy: { name: 'asc' },
      select: { iso2: true, name: true, emoji: true, phonecode: true, currency: true },
    });
  }

  listStates(countryIso2: string) {
    return this.prisma.geoState.findMany({
      where: { countryIso2: countryIso2.toUpperCase() },
      orderBy: { name: 'asc' },
      select: { id: true, code: true, name: true, latitude: true, longitude: true },
    });
  }

  listCities(stateId: string) {
    return this.prisma.geoCity.findMany({
      where: { stateId },
      orderBy: { name: 'asc' },
      select: { id: true, name: true, latitude: true, longitude: true },
    });
  }

  async resolve(input: AddressData): Promise<ResolvedAddress> {
    const countryIso2 = input.country.toUpperCase();
    const country = await this.prisma.geoCountry.findUnique({ where: { iso2: countryIso2 } });
    if (!country) throw new BadRequestException(`Unsupported country: ${input.country}`);

    const state = input.stateCode
      ? await this.prisma.geoState.findUnique({
          where: { countryIso2_code: { countryIso2, code: input.stateCode } },
        })
      : null;
    if (input.stateCode && !state) {
      throw new BadRequestException(`Unknown state ${input.stateCode} for country ${countryIso2}`);
    }

    const city = input.cityId
      ? await this.prisma.geoCity.findFirst({
          where: {
            id: input.cityId,
            countryIso2,
            ...(state ? { stateId: state.id } : {}),
          },
        })
      : null;
    if (input.cityId && !city) {
      throw new BadRequestException(`Unknown city ${input.cityId} for the selected state`);
    }

    const hasLatitude = input.latitude !== undefined && input.latitude !== null;
    const hasLongitude = input.longitude !== undefined && input.longitude !== null;
    if (hasLatitude !== hasLongitude) {
      throw new BadRequestException('Latitude and longitude must be provided together');
    }
    if (
      hasLatitude &&
      (!Number.isFinite(input.latitude) || input.latitude! < -90 || input.latitude! > 90)
    ) {
      throw new BadRequestException('Latitude must be between -90 and 90');
    }
    if (
      hasLongitude &&
      (!Number.isFinite(input.longitude) || input.longitude! < -180 || input.longitude! > 180)
    ) {
      throw new BadRequestException('Longitude must be between -180 and 180');
    }

    let latitude: number | null = null;
    let longitude: number | null = null;
    let geoPrecision: GeoPrecision | null = null;

    if (hasLatitude && hasLongitude) {
      latitude = input.latitude!;
      longitude = input.longitude!;
      geoPrecision = 'MANUAL';
    } else if (city?.latitude != null && city.longitude != null) {
      latitude = city.latitude;
      longitude = city.longitude;
      geoPrecision = 'CITY';
    } else if (state?.latitude != null && state.longitude != null) {
      latitude = state.latitude;
      longitude = state.longitude;
      geoPrecision = 'STATE';
    }

    return {
      countryIso2,
      stateCode: state?.code ?? null,
      stateName: state?.name ?? input.state ?? '',
      cityId: city?.id ?? null,
      cityName: city?.name ?? input.city ?? '',
      latitude,
      longitude,
      geoPrecision,
      geocodedAt: latitude != null && longitude != null ? new Date() : null,
    };
  }

  async createAddress(data: CreateCanonicalAddressData): Promise<{ id: string }> {
    const resolved = await this.resolve(data.input);
    return this.prisma.address.create({
      data: {
        tenantId: data.tenantId,
        partnerId: data.partnerId,
        type: data.type,
        country: resolved.countryIso2,
        stateCode: resolved.stateCode,
        cityId: resolved.cityId,
        state: resolved.stateName,
        city: resolved.cityName,
        addressLine: data.input.addressLine.trim(),
        reference: data.input.reference?.trim() || null,
        postalCode: data.input.postalCode?.trim() || null,
        latitude: resolved.latitude,
        longitude: resolved.longitude,
        geoPrecision: resolved.geoPrecision,
        geocodedAt: resolved.geocodedAt,
        isPrimary: data.isPrimary ?? false,
        createdById: data.createdById,
        updatedById: data.updatedById ?? data.createdById,
      },
      select: { id: true },
    });
  }

  async updateAddress(id: string, input: AddressData, updatedById?: string): Promise<void> {
    const resolved = await this.resolve(input);
    await this.prisma.address.update({
      where: { id },
      data: {
        country: resolved.countryIso2,
        stateCode: resolved.stateCode,
        cityId: resolved.cityId,
        state: resolved.stateName,
        city: resolved.cityName,
        addressLine: input.addressLine.trim(),
        reference: input.reference?.trim() || null,
        postalCode: input.postalCode?.trim() || null,
        latitude: resolved.latitude,
        longitude: resolved.longitude,
        geoPrecision: resolved.geoPrecision,
        geocodedAt: resolved.geocodedAt,
        updatedById,
      },
    });
  }
}
