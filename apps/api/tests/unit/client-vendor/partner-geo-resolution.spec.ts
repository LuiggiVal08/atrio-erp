import { PrismaPartnerRepository } from '../../../src/core/business-partners/infrastructure/prisma-partner.repository';

describe('PrismaPartnerRepository geo auto-resolution', () => {
  const prisma = {
    partner: { create: jest.fn().mockResolvedValue({ id: 'p1', tenantId: 't1' }) },
    address: { create: jest.fn().mockResolvedValue({ id: 'a1' }) },
    geoCountry: { findUnique: jest.fn().mockResolvedValue({ iso2: 'VE', name: 'Venezuela' }) },
    geoState: {
      findUnique: jest.fn().mockResolvedValue({
        id: 's1',
        code: 'M',
        name: 'Miranda',
        latitude: 10.3,
        longitude: -66.2,
      }),
    },
    geoCity: {
      findFirst: jest
        .fn()
        .mockResolvedValue({ id: 'c1', name: 'Caracas', latitude: 10.48, longitude: -66.9 }),
    },
  } as any;

  const geo = {
    resolve: jest.fn().mockResolvedValue({
      countryIso2: 'VE',
      stateCode: 'M',
      stateName: 'Miranda',
      cityId: 'c1',
      cityName: 'Caracas',
      latitude: 10.48,
      longitude: -66.9,
      geoPrecision: 'CITY',
      geocodedAt: new Date('2026-01-01'),
    }),
  } as any;

  let repo: PrismaPartnerRepository;

  beforeEach(() => {
    jest.clearAllMocks();
    repo = new PrismaPartnerRepository(prisma, geo);
  });

  it('resolves geo coordinates automatically when creating a partner address', async () => {
    await repo.create({
      tenantId: 't1',
      type: 'PERSON',
      legalName: 'Ana',
      createdById: 'actor',
      updatedById: 'actor',
      addresses: [
        {
          type: 'FISCAL',
          line1: 'Av Principal',
          city: 'Caracas',
          state: 'Miranda',
          country: 'VE',
          stateCode: 'M',
          cityId: 'c1',
          createdById: 'actor',
          updatedById: 'actor',
        },
      ],
    } as any);

    expect(geo.resolve).toHaveBeenCalledTimes(1);
    expect(prisma.address.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        latitude: 10.48,
        longitude: -66.9,
        geoPrecision: 'CITY',
        geocodedAt: new Date('2026-01-01'),
      }),
    });
  });

  it('falls back to null geo fields when resolution fails', async () => {
    geo.resolve.mockRejectedValueOnce(new Error('Unsupported country'));

    await repo.create({
      tenantId: 't1',
      type: 'PERSON',
      legalName: 'Ana',
      createdById: 'actor',
      updatedById: 'actor',
      addresses: [
        {
          type: 'FISCAL',
          line1: 'Av Principal',
          city: 'Caracas',
          state: 'Miranda',
          country: 'XX',
          createdById: 'actor',
          updatedById: 'actor',
        },
      ],
    } as any);

    expect(prisma.address.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        latitude: null,
        longitude: null,
        geoPrecision: null,
        geocodedAt: null,
      }),
    });
  });
});
