import { BadRequestException, NotFoundException } from '@nestjs/common';

import { CashDenominationService } from '../../../src/modules/cash-payments/application/cash-denomination.service';

describe('CashDenominationService', () => {
  let service: CashDenominationService;
  let prisma: any;

  const catalog = [
    { id: 'd-usd-20', tenantId: 'tenant-1', currency: 'USD', denomValue: 20, isActive: true },
    { id: 'd-usd-10', tenantId: 'tenant-1', currency: 'USD', denomValue: 10, isActive: true },
    { id: 'd-ves-100', tenantId: 'tenant-1', currency: 'VES', denomValue: 100, isActive: true },
  ];

  beforeEach(() => {
    prisma = {
      cashDenomination: {
        findMany: jest.fn().mockResolvedValue(catalog),
        upsert: jest.fn().mockResolvedValue(catalog[0]),
      },
      cashDenominationCount: { findMany: jest.fn(), upsert: jest.fn().mockResolvedValue({}) },
      posSession: {
        findFirst: jest.fn().mockResolvedValue({
          id: 'session-1',
          tenantId: 'tenant-1',
          cashRegisterId: 'register-1',
          status: 'open',
        }),
        update: jest.fn().mockResolvedValue({}),
      },
      cashMovement: { findMany: jest.fn().mockResolvedValue([]) },
    };
    service = new CashDenominationService(prisma as any);
  });

  const submit = (overrides: Record<string, unknown> = {}) =>
    service.submitCounts({
      tenantId: 'tenant-1',
      sessionId: 'session-1',
      userId: 'user-1',
      countType: 'OPENING',
      counts: [{ currency: 'USD', denomination: 20, quantity: 2 }],
      ...overrides,
    });

  it('lista solo denominaciones activas de la moneda solicitada', async () => {
    await service.listCatalog('tenant-1', 'VED');

    expect(prisma.cashDenomination.findMany).toHaveBeenCalledWith({
      where: { tenantId: 'tenant-1', currency: 'VES', isActive: true },
      orderBy: [{ currency: 'asc' }, { denomValue: 'desc' }],
    });
  });

  it('rechaza denominaciones no positivas en el catálogo', async () => {
    await expect(
      service.upsertCatalogEntry('tenant-1', { currency: 'USD', denomination: 0 }),
    ).rejects.toThrow(BadRequestException);
  });

  it('rechaza contar una denominación que no está activa para la moneda', async () => {
    await expect(
      submit({ counts: [{ currency: 'USD', denomination: 50, quantity: 1 }] }),
    ).rejects.toThrow('Denomination 50 is not active for USD');
  });

  it('rechaza cantidades negativas o fraccionarias', async () => {
    await expect(
      submit({ counts: [{ currency: 'USD', denomination: 20, quantity: -1 }] }),
    ).rejects.toThrow(BadRequestException);
    await expect(
      submit({ counts: [{ currency: 'USD', denomination: 20, quantity: 1.5 }] }),
    ).rejects.toThrow(BadRequestException);
  });

  it('rechaza conteos en una sesión cerrada o inexistente', async () => {
    prisma.posSession.findFirst.mockResolvedValueOnce({
      id: 'session-1',
      tenantId: 'tenant-1',
      status: 'closed',
    });
    await expect(submit()).rejects.toThrow(BadRequestException);

    prisma.posSession.findFirst.mockResolvedValueOnce(null);
    await expect(submit()).rejects.toThrow(NotFoundException);
  });

  it('acumula el conteo por moneda y lo persiste en la sesión', async () => {
    const result = await submit({
      counts: [
        { currency: 'USD', denomination: 20, quantity: 2 },
        { currency: 'VED', denomination: 100, quantity: 1 },
      ],
    });

    expect(result).toEqual({
      sessionId: 'session-1',
      countType: 'OPENING',
      lines: 2,
      countedByCurrency: { USD: 40, VES: 100 },
    });
    expect(prisma.cashDenominationCount.upsert).toHaveBeenCalledTimes(2);
    expect(prisma.posSession.update).not.toHaveBeenCalled();
  });

  it('hereda el conteo de cierre anterior cuando la sesión no tiene apertura', async () => {
    prisma.posSession.findFirst
      .mockResolvedValueOnce({
        id: 'session-2',
        tenantId: 'tenant-1',
        cashRegisterId: 'register-1',
        status: 'open',
      })
      .mockResolvedValueOnce({
        id: 'session-1',
        tenantId: 'tenant-1',
        cashRegisterId: 'register-1',
        status: 'closed',
      });
    prisma.cashDenominationCount.findMany
      .mockResolvedValueOnce([])
      .mockResolvedValueOnce([{ currency: 'USD', denomValue: 20, quantity: 11 }]);

    const result = await service.listAvailableForSession('tenant-1', 'session-2');

    expect(result).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ currency: 'USD', denomValue: 20, available: 11 }),
      ]),
    );
    expect(prisma.cashDenominationCount.findMany).toHaveBeenNthCalledWith(
      2,
      expect.objectContaining({
        where: expect.objectContaining({ sessionId: 'session-1', countType: 'CLOSING' }),
      }),
    );
  });

  it('marca el conteo de cierre como enviado', async () => {
    await submit({ countType: 'CLOSING' });

    expect(prisma.posSession.update).toHaveBeenCalledWith({
      where: { id: 'session-1' },
      data: expect.objectContaining({ countedByCurrency: { USD: 40 } }),
    });
  });
});
