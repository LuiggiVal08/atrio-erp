import type { PartnerWithRelations } from '../../../src/core/business-partners/domain/partner.entity';
import { PartnerToClientMapper } from '../../../src/modules/client-vendor/infrastructure/partner-to-client.mapper';

describe('PartnerToClientMapper', () => {
  let mapper: PartnerToClientMapper;
  const now = new Date('2026-01-01');

  const basePartner: PartnerWithRelations = {
    id: 'p1',
    tenantId: 't1',
    type: 'COMPANY',
    legalName: 'Test Corp',
    taxId: { value: 'J-123', country: 'VE', type: 'J' },
    commercialName: null,
    website: null,
    status: 'ACTIVE',
    metadataSource: null,
    metadataNotes: null,
    externalId: 'DOC-001',
    createdById: 'sys',
    updatedById: 'sys',
    createdAt: now,
    updatedAt: now,
    deletedAt: null,
    roles: [{ role: 'CUSTOMER', assignedAt: now }],
    tags: [],
    contacts: [],
    addresses: [],
  };

  beforeEach(() => {
    mapper = new PartnerToClientMapper();
  });

  it('should map PartnerWithRelations to Client', () => {
    const client = mapper.toClient(basePartner);
    expect(client.id).toBe('p1');
    expect(client.legalName).toBe('Test Corp');
    expect(client.taxId).toBe('J-123');
    expect(client.isActive).toBe(true);
    expect(client.documentId).toBe('DOC-001');
  });

  it('should flatten taxId value into Client.taxId', () => {
    const client = mapper.toClient(basePartner);
    expect(typeof client.taxId).toBe('string');
    expect(client.taxId).toBe('J-123');
  });

  it('should map status ACTIVE → isActive true', () => {
    expect(mapper.toClient(basePartner).isActive).toBe(true);
  });

  it('should map status INACTIVE → isActive false', () => {
    const p = { ...basePartner, status: 'INACTIVE' as const };
    expect(mapper.toClient(p).isActive).toBe(false);
  });

  it('should use primary contact email/phone', () => {
    const p = {
      ...basePartner,
      contacts: [
        {
          id: 'c1',
          fullName: 'Non Primary',
          email: 'secondary@t.com',
          phone: '555-0002',
          mobile: null,
          position: null,
          isPrimary: false,
          deletedAt: null,
        },
        {
          id: 'c2',
          fullName: 'Primary',
          email: 'primary@t.com',
          phone: '555-0001',
          mobile: null,
          position: null,
          isPrimary: true,
          deletedAt: null,
        },
      ],
    };
    const client = mapper.toClient(p);
    expect(client.email).toBe('primary@t.com');
    expect(client.phone).toBe('555-0001');
  });

  it('should fall back to first contact when no primary', () => {
    const p = {
      ...basePartner,
      contacts: [
        {
          id: 'c1',
          fullName: 'First',
          email: 'first@t.com',
          phone: '555-0010',
          mobile: null,
          position: null,
          isPrimary: false,
          deletedAt: null,
        },
      ],
    };
    const client = mapper.toClient(p);
    expect(client.email).toBe('first@t.com');
    expect(client.phone).toBe('555-0010');
  });

  it('should use externalId as documentId, falling back to partner.id', () => {
    const p = { ...basePartner, externalId: null };
    expect(mapper.toClient(p).documentId).toBe('p1');
  });

  it('should map fiscal address into Client.address', () => {
    const p = {
      ...basePartner,
      addresses: [
        {
          id: 'a2',
          type: 'SHIPPING' as const,
          line1: 'Other',
          city: 'Caracas',
          state: 'DC',
          country: 'VE',
          isPrimary: false,
          deletedAt: null,
        },
        {
          id: 'a1',
          type: 'FISCAL' as const,
          line1: 'Av. Principal 123',
          line2: 'Ref',
          city: 'Caracas',
          state: 'DC',
          country: 'VE',
          stateCode: 'DC',
          cityId: null,
          postalCode: '1010',
          isPrimary: true,
          deletedAt: null,
        },
      ],
    };
    const client = mapper.toClient(p);
    expect(client.addressId).toBe('a1');
    expect(client.address).toEqual({
      id: 'a1',
      line1: 'Av. Principal 123',
      line2: 'Ref',
      city: 'Caracas',
      state: 'DC',
      country: 'VE',
      stateCode: 'DC',
      cityId: null,
      postalCode: '1010',
      latitude: null,
      longitude: null,
      geoPrecision: null,
      geocodedAt: null,
      isPrimary: true,
    });
  });

  it('should map fiscal address coordinates into Client.address', () => {
    const geocodedAt = new Date('2026-06-01');
    const p = {
      ...basePartner,
      addresses: [
        {
          id: 'a1',
          type: 'FISCAL' as const,
          line1: 'Av. Principal 123',
          city: 'Caracas',
          state: 'DC',
          country: 'VE',
          latitude: 10.4806,
          longitude: -66.9036,
          geoPrecision: 'CITY',
          geocodedAt,
          isPrimary: true,
          deletedAt: null,
        },
      ],
    };
    const client = mapper.toClient(p);
    expect(client.address).toEqual(
      expect.objectContaining({
        latitude: 10.4806,
        longitude: -66.9036,
        geoPrecision: 'CITY',
        geocodedAt,
      }),
    );
  });

  it('should set Client.address to null when no active address exists', () => {
    const p = {
      ...basePartner,
      addresses: [
        {
          id: 'a1',
          type: 'FISCAL' as const,
          line1: 'Deleted',
          city: 'Caracas',
          state: 'DC',
          country: 'VE',
          isPrimary: true,
          deletedAt: now,
        },
      ],
    };
    const client = mapper.toClient(p);
    expect(client.addressId).toBeNull();
    expect(client.address).toBeNull();
  });

  it('matchesActiveFilter should filter correctly', () => {
    const active = { ...basePartner, status: 'ACTIVE' as const };
    const inactive = { ...basePartner, status: 'INACTIVE' as const };
    expect(mapper.matchesActiveFilter(active, true)).toBe(true);
    expect(mapper.matchesActiveFilter(active, false)).toBe(false);
    expect(mapper.matchesActiveFilter(inactive, true)).toBe(false);
    expect(mapper.matchesActiveFilter(inactive, false)).toBe(true);
    expect(mapper.matchesActiveFilter(active, undefined)).toBe(true);
  });
});
