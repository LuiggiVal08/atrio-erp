import { BadRequestException } from '@nestjs/common';
import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';

import { GeoService } from '../../../src/modules/geo/application/geo.service';
import { normalizeGeoFields } from '../../../src/modules/geo/domain/address-data';
import { AddressInputDto } from '../../../src/modules/geo/infrastructure/dto/address-input.dto';

const country = { iso2: 'VE', name: 'Venezuela' };
const state = {
  id: 'state-1',
  code: 'DC',
  name: 'Distrito Capital',
  latitude: 10.5,
  longitude: -66.9,
};
const city = {
  id: 'city-1',
  name: 'Caracas',
  latitude: 10.4806,
  longitude: -66.9036,
};

describe('GeoService geocoding', () => {
  let service: GeoService;
  let prisma: any;

  beforeEach(() => {
    prisma = {
      geoCountry: { findUnique: jest.fn().mockResolvedValue(country) },
      geoState: { findUnique: jest.fn().mockResolvedValue(state), findMany: jest.fn() },
      geoCity: {
        findFirst: jest.fn().mockResolvedValue(city),
        findMany: jest.fn(),
      },
      address: {
        create: jest.fn().mockResolvedValue({ id: 'address-1' }),
        update: jest.fn().mockResolvedValue(undefined),
      },
    };
    service = new GeoService(prisma);
  });

  it('resolves coordinates from the selected city catalog entry', async () => {
    const resolved = await service.resolve({
      country: 've',
      state: 'Distrito Capital',
      stateCode: 'DC',
      city: 'Caracas',
      cityId: 'city-1',
      addressLine: 'Av. Principal',
    });

    expect(resolved.countryIso2).toBe('VE');
    expect(resolved.cityId).toBe('city-1');
    expect(resolved.latitude).toBe(city.latitude);
    expect(resolved.longitude).toBe(city.longitude);
    expect(resolved.geoPrecision).toBe('CITY');
    expect(resolved.geocodedAt).toBeInstanceOf(Date);
  });

  it('falls back to state coordinates when the city has none', async () => {
    prisma.geoCity.findFirst.mockResolvedValue({ id: 'city-2', name: 'Los Teques' });

    const resolved = await service.resolve({
      country: 'VE',
      state: 'Distrito Capital',
      stateCode: 'DC',
      city: 'Los Teques',
      cityId: 'city-2',
      addressLine: 'Calle 1',
    });

    expect(resolved.latitude).toBe(state.latitude);
    expect(resolved.longitude).toBe(state.longitude);
    expect(resolved.geoPrecision).toBe('STATE');
  });

  it('prefers explicit coordinates and marks them as manual', async () => {
    const resolved = await service.resolve({
      country: 'VE',
      state: 'Distrito Capital',
      stateCode: 'DC',
      city: 'Caracas',
      cityId: 'city-1',
      addressLine: 'Av. Principal',
      latitude: 10.123456,
      longitude: -66.654321,
    });

    expect(resolved.latitude).toBe(10.123456);
    expect(resolved.longitude).toBe(-66.654321);
    expect(resolved.geoPrecision).toBe('MANUAL');
  });

  it('returns no coordinates when neither input nor catalog provides them', async () => {
    prisma.geoState.findUnique.mockResolvedValue({ ...state, latitude: null, longitude: null });
    prisma.geoCity.findFirst.mockResolvedValue({ ...city, latitude: null, longitude: null });

    const resolved = await service.resolve({
      country: 'VE',
      state: 'Distrito Capital',
      stateCode: 'DC',
      city: 'Caracas',
      cityId: 'city-1',
      addressLine: 'Av. Principal',
    });

    expect(resolved.latitude).toBeNull();
    expect(resolved.longitude).toBeNull();
    expect(resolved.geoPrecision).toBeNull();
    expect(resolved.geocodedAt).toBeNull();
  });

  it('rejects partial or out-of-range coordinates', async () => {
    await expect(
      service.resolve({
        country: 'VE',
        state: 'Distrito Capital',
        city: 'Caracas',
        addressLine: 'Av. Principal',
        latitude: 10,
      }),
    ).rejects.toBeInstanceOf(BadRequestException);

    await expect(
      service.resolve({
        country: 'VE',
        state: 'Distrito Capital',
        city: 'Caracas',
        addressLine: 'Av. Principal',
        latitude: 91,
        longitude: -66,
      }),
    ).rejects.toBeInstanceOf(BadRequestException);

    await expect(
      service.resolve({
        country: 'VE',
        state: 'Distrito Capital',
        city: 'Caracas',
        addressLine: 'Av. Principal',
        latitude: 10,
        longitude: -181,
      }),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it('persists resolved coordinates when creating an address', async () => {
    await service.createAddress({
      tenantId: 'tenant-1',
      type: 'OTHER' as any,
      input: {
        country: 'VE',
        state: 'Distrito Capital',
        stateCode: 'DC',
        city: 'Caracas',
        cityId: 'city-1',
        addressLine: '  Av. Principal  ',
      },
      createdById: 'user-1',
    });

    expect(prisma.address.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          addressLine: 'Av. Principal',
          latitude: city.latitude,
          longitude: city.longitude,
          geoPrecision: 'CITY',
          geocodedAt: expect.any(Date),
        }),
      }),
    );
  });

  it('updates coordinates when updating an address', async () => {
    await service.updateAddress(
      'address-1',
      {
        country: 'VE',
        state: 'Distrito Capital',
        city: 'Caracas',
        addressLine: 'Av. Principal',
        latitude: 10.2,
        longitude: -66.2,
      },
      'user-1',
    );

    expect(prisma.address.update).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: 'address-1' },
        data: expect.objectContaining({
          latitude: 10.2,
          longitude: -66.2,
          geoPrecision: 'MANUAL',
          geocodedAt: expect.any(Date),
        }),
      }),
    );
  });

  it('exposes coordinates in state and city listings', async () => {
    prisma.geoState.findMany.mockResolvedValue([state]);
    prisma.geoCity.findMany.mockResolvedValue([city]);

    await service.listStates('ve');
    await service.listCities('state-1');

    expect(prisma.geoState.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        select: expect.objectContaining({ latitude: true, longitude: true }),
      }),
    );
    expect(prisma.geoCity.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        select: expect.objectContaining({ latitude: true, longitude: true }),
      }),
    );
  });
});

describe('AddressInputDto coordinates validation', () => {
  const base = {
    country: 'VE',
    state: 'Distrito Capital',
    city: 'Caracas',
    addressLine: 'Av. Principal',
  };

  it('accepts valid coordinates', async () => {
    const dto = plainToInstance(AddressInputDto, {
      ...base,
      latitude: 10.4806,
      longitude: -66.9036,
    });
    await expect(validate(dto)).resolves.toHaveLength(0);
  });

  it('rejects out-of-range latitude', async () => {
    const dto = plainToInstance(AddressInputDto, { ...base, latitude: 95, longitude: -66 });
    const errors = await validate(dto);
    expect(errors.map((error) => error.property)).toContain('latitude');
  });

  it('rejects out-of-range longitude', async () => {
    const dto = plainToInstance(AddressInputDto, { ...base, latitude: 10, longitude: -185 });
    const errors = await validate(dto);
    expect(errors.map((error) => error.property)).toContain('longitude');
  });
});

describe('normalizeGeoFields', () => {
  it('returns empty geo fields when a coordinate is missing', () => {
    expect(normalizeGeoFields({ latitude: 10, longitude: null })).toEqual({
      latitude: null,
      longitude: null,
      geoPrecision: null,
      geocodedAt: null,
    });
  });

  it('defaults precision to MANUAL and sets geocodedAt for complete coordinates', () => {
    const result = normalizeGeoFields({ latitude: 10, longitude: -66 });
    expect(result.latitude).toBe(10);
    expect(result.longitude).toBe(-66);
    expect(result.geoPrecision).toBe('MANUAL');
    expect(result.geocodedAt).toBeInstanceOf(Date);
  });
});
