import { describe, expect, it } from 'vitest';

import {
  customerDisplayName,
  rankCustomers,
  toCustomerHit,
  type CustomerHit,
} from '@/modules/pos/hooks/usePosSearch';

const customers: CustomerHit[] = [
  {
    id: '1',
    name: 'Ferretería El Tornillo',
    taxId: 'J-12345678-9',
    documentId: 'V-12345678',
    email: 'ventas@tornillo.test',
  },
  {
    id: '2',
    name: 'Constructora Delta CA',
    taxId: 'J-98765432-1',
    documentId: 'V-98765432',
    email: 'contacto@delta.test',
  },
];

describe('customer search criteria', () => {
  it('prioritizes tax id + name when both are typed', () => {
    expect(rankCustomers(customers, 'J-12345678 tornillo').map((c) => c.id)).toEqual(['1']);
  });

  it('falls back to tax id only', () => {
    expect(rankCustomers(customers, 'J-98765432').map((c) => c.id)).toEqual(['2']);
  });

  it('falls back to name only', () => {
    expect(rankCustomers(customers, 'delta').map((c) => c.id)).toEqual(['2']);
  });

  it('does not search by phone', () => {
    expect(rankCustomers(customers, '0424-1234567')).toEqual([]);
  });

  it('formats the selected customer as tax id + name', () => {
    expect(customerDisplayName(customers[0])).toBe('J-12345678-9 · Ferretería El Tornillo');
  });

  it('builds the display name from the API person fields', () => {
    const hit = toCustomerHit({
      id: '3',
      legalName: 'Gómez, Pedro Alejandro',
      firstName: 'Pedro',
      middleName: 'Alejandro',
      lastName: 'Gómez',
      taxId: 'V-12345678',
      documentId: '12345678',
      email: 'pedro@test.local',
    });

    expect(hit.name).toBe('Pedro Alejandro Gómez');
    expect(customerDisplayName(hit)).toBe('V-12345678 · Pedro Alejandro Gómez');
  });

  it('finds a person by any name part, combination or identifier without accents', () => {
    const pedro = toCustomerHit({
      id: '3',
      legalName: 'Gómez, Pedro Alejandro',
      firstName: 'Pedro',
      middleName: 'Alejandro',
      lastName: 'Gómez',
      taxId: 'V-12345678',
      documentId: '12345678',
    });

    for (const query of [
      'pedro',
      'pedro alejandro',
      'pedro gomez',
      'gomez',
      '12345678',
      'V-12345678',
    ]) {
      expect(
        rankCustomers([pedro], query).map((c) => c.id),
        query,
      ).toEqual(['3']);
    }
  });
});
