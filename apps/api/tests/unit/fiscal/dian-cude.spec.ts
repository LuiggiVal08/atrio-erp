import { calculateDianCude } from '@/modules/fiscal/infrastructure/drivers/dian/dian-cude';

describe('calculateDianCude', () => {
  it('returns deterministic sha384 hex', () => {
    const input = {
      invoiceNumber: 'NC1',
      issueDate: '2026-11-30',
      issueTime: '13:50:00-00:00',
      lineExtensionAmount: '100.00',
      taxCode1: '01',
      taxAmount1: '19.00',
      taxCode2: '04',
      taxAmount2: '0.00',
      taxCode3: '03',
      taxAmount3: '0.00',
      payableAmount: '119.00',
      supplierNit: '900123456',
      customerNit: '800987654',
      pin: 'PIN123',
      environment: '2' as const,
    };
    expect(calculateDianCude(input)).toMatch(/^[a-f0-9]{96}$/);
    expect(calculateDianCude(input)).toBe(calculateDianCude(input));
  });
});
