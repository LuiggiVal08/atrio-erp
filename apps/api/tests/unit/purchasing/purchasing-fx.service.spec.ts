import { Prisma } from '@prisma/client';

import { PurchasingFxService } from '../../../src/modules/purchasing/application/purchasing-fx.service';

describe('PurchasingFxService', () => {
  const tenant = {
    id: 't1',
    baseCurrency: 'VES',
    settings: { purchasing: { rateVarianceThresholdPct: 5 } },
  };
  let prisma: any;
  let localization: any;
  let service: PurchasingFxService;

  beforeEach(() => {
    prisma = { tenant: { findUnique: jest.fn().mockResolvedValue(tenant) } };
    localization = { findRateAtDate: jest.fn().mockResolvedValue({ rate: 40 }) };
    service = new PurchasingFxService(prisma, localization);
  });

  it('uses rate 1 for the tenant base currency', async () => {
    const result = await service.resolve({ tenantId: 't1', currency: 'ves' });

    expect(result.rateSource).toBe('BASE');
    expect(result.exchangeRate.equals(new Prisma.Decimal(1))).toBe(true);
    expect(result.requiresAudit).toBe(false);
    expect(localization.findRateAtDate).not.toHaveBeenCalled();
  });

  it('freezes the official rate when no manual rate is supplied', async () => {
    const result = await service.resolve({ tenantId: 't1', currency: 'USD' });

    expect(localization.findRateAtDate).toHaveBeenCalledWith('t1', 'USD', 'VES', expect.any(Date));
    expect(result.rateSource).toBe('OFFICIAL');
    expect(result.exchangeRate.toNumber()).toBe(40);
    expect(result.requiresAudit).toBe(false);
  });

  it('audits manual rates within the tenant threshold', async () => {
    const result = await service.resolve({
      tenantId: 't1',
      currency: 'USD',
      manualRate: 41,
      rateReason: 'Proveedor solo factura a tasa contratada',
      approvedByUserId: 'user-1',
    });

    expect(result.rateSource).toBe('MANUAL');
    expect(result.rateVariancePct?.toNumber()).toBeCloseTo(2.5, 4);
    expect(result.exceedsThreshold).toBe(false);
    expect(result.requiresAudit).toBe(true);
    expect(result.rateReason).toBe('Proveedor solo factura a tasa contratada');
  });

  it('marks manual rates above the tenant threshold as exceptions', async () => {
    const result = await service.resolve({
      tenantId: 't1',
      currency: 'USD',
      manualRate: 50,
      rateReason: 'Cierre de mesa cambiaria',
      approvedByUserId: 'user-1',
    });

    expect(result.rateVariancePct?.toNumber()).toBeCloseTo(25, 4);
    expect(result.exceedsThreshold).toBe(true);
  });

  it('requires a reason for manual rates', async () => {
    await expect(
      service.resolve({ tenantId: 't1', currency: 'USD', manualRate: 41 }),
    ).rejects.toThrow('rateReason is required');
  });

  it('requires an approving user for manual rates', async () => {
    await expect(
      service.resolve({
        tenantId: 't1',
        currency: 'USD',
        manualRate: 41,
        rateReason: 'Contrato',
      }),
    ).rejects.toThrow('approvedByUserId is required');
  });

  it('rejects foreign currency orders without official or manual rate', async () => {
    localization.findRateAtDate.mockResolvedValue(null);

    await expect(service.resolve({ tenantId: 't1', currency: 'USD' })).rejects.toThrow(
      'No official exchange rate',
    );
  });

  it('accepts a documented manual rate when the official rate is unavailable', async () => {
    localization.findRateAtDate.mockResolvedValue(null);

    const result = await service.resolve({
      tenantId: 't1',
      currency: 'USD',
      manualRate: 42,
      rateReason: 'Sin tasa oficial publicada',
      approvedByUserId: 'user-1',
    });

    expect(result.approvedByUserId).toBe('user-1');
    expect(result.officialRate).toBeNull();
    expect(result.rateVariancePct).toBeNull();
    expect(result.exceedsThreshold).toBe(true);
    expect(result.requiresAudit).toBe(true);
  });
});
