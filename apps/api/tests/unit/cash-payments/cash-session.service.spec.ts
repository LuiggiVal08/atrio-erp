import { BadRequestException } from '@nestjs/common';
import { CashSessionService } from '../../../src/modules/cash-payments/application/cash-session.service';

describe('CashSessionService', () => {
  let service: CashSessionService;
  let prisma: any;
  let session: any;

  beforeEach(() => {
    session = {
      id: 'session-1',
      tenantId: 'tenant-1',
      cashRegisterId: 'register-1',
      userId: 'user-1',
      status: 'open',
      openedAt: new Date('2026-11-20T08:00:00Z'),
      openingByCurrency: { VES: 100 },
      closeTolerance: 0.01,
      blindClose: true,
      countsSubmittedAt: new Date('2026-11-20T16:00:00Z'),
      countedByCurrency: null,
      differenceByCurrency: null,
    };
    prisma = {
      posSession: {
        findFirst: jest.fn().mockResolvedValue(session),
        update: jest.fn(async ({ data }) => ({ ...session, ...data })),
      },
      cashMovement: {
        findMany: jest.fn().mockResolvedValue([
          {
            type: 'in',
            amount: 50,
            currency: 'VES',
            destinationType: 'CASH_DRAWER',
            sessionId: 'session-1',
          },
        ]),
      },
      cashDenominationCount: {
        findMany: jest.fn().mockResolvedValue([
          { currency: 'VES', denomValue: 100, quantity: 1, subtotal: 100, countType: 'CLOSING' },
          { currency: 'VES', denomValue: 50, quantity: 1, subtotal: 50, countType: 'CLOSING' },
        ]),
      },
      tenant: {
        findUnique: jest.fn().mockResolvedValue({
          baseCurrency: 'VES',
          settings: { cash: { closeTolerance: 0.01 } },
        }),
      },
      user: {
        findUnique: jest.fn().mockResolvedValue({
          id: 'user-1',
          name: 'Cajero Uno',
          email: 'cajero@example.com',
        }),
      },
      currencyRate: { findFirst: jest.fn() },
      paymentLine: { findMany: jest.fn().mockResolvedValue([]) },
      bankAccount: { findMany: jest.fn().mockResolvedValue([]) },
      wallet: { findMany: jest.fn().mockResolvedValue([]) },
    };
    service = new CashSessionService(prisma as any, {} as any);
  });

  it('rechaza abrir segunda sesión para la misma caja', async () => {
    prisma.cashRegister = { findFirst: jest.fn().mockResolvedValue({ id: 'register-1', currency: 'VES', isActive: true }) };
    prisma.posSession.findFirst.mockResolvedValueOnce({ id: 'session-1', status: 'open' });

    await expect(
      service.open({
        tenantId: 'tenant-1',
        cashRegisterId: 'register-1',
        userId: 'user-2',
        openingBalance: 100,
      }),
    ).rejects.toThrow('A session is already open for this register');
  });

  it('rechaza abrir segunda sesión para el mismo usuario', async () => {
    prisma.cashRegister = { findFirst: jest.fn().mockResolvedValue({ id: 'register-2', currency: 'VES', isActive: true }) };
    prisma.posSession.findFirst
      .mockResolvedValueOnce(null)
      .mockResolvedValueOnce({ id: 'session-2', status: 'open' });

    await expect(
      service.open({
        tenantId: 'tenant-1',
        cashRegisterId: 'register-2',
        userId: 'user-1',
        openingBalance: 100,
      }),
    ).rejects.toThrow('Ya tiene una caja abierta');
  });

  it('cierra sin discrepancia cuando el conteo coincide con el esperado', async () => {
    const result = await service.close({
      tenantId: 'tenant-1',
      sessionId: 'session-1',
    });

    expect(result.expectedByCurrency.VES).toBe(150);
    expect(result.countedByCurrency.VES).toBe(150);
    expect(result.differenceByCurrency.VES).toBe(0);
    expect(result.hasDiscrepancy).toBe(false);
    expect(prisma.posSession.update).toHaveBeenCalled();
  });

  it('cierra sin justificación cuando la diferencia equivale a la tolerancia', async () => {
    prisma.cashDenominationCount.findMany.mockResolvedValue([
      { currency: 'VES', denomValue: 100, quantity: 1, subtotal: 100, countType: 'CLOSING' },
      { currency: 'VES', denomValue: 50, quantity: 1, subtotal: 50.01, countType: 'CLOSING' },
    ]);

    const result = await service.close({ tenantId: 'tenant-1', sessionId: 'session-1' });

    expect(result.differenceByCurrency.VES).toBe(0.01);
    expect(result.hasDiscrepancy).toBe(false);
    expect(result.requiresApproval).toBe(false);
  });

  it('exige justificación cuando la diferencia supera la tolerancia', async () => {
    prisma.cashDenominationCount.findMany.mockResolvedValue([
      { currency: 'VES', denomValue: 100, quantity: 1, subtotal: 100, countType: 'CLOSING' },
      { currency: 'VES', denomValue: 49.5, quantity: 1, subtotal: 49.5, countType: 'CLOSING' },
    ]);

    await expect(
      service.close({ tenantId: 'tenant-1', sessionId: 'session-1' }),
    ).rejects.toThrow(BadRequestException);
  });

  it('marca requiresApproval pero permite cerrar con justificación', async () => {
    prisma.cashDenominationCount.findMany.mockResolvedValue([
      { currency: 'VES', denomValue: 100, quantity: 1, subtotal: 100, countType: 'CLOSING' },
      { currency: 'VES', denomValue: 49.5, quantity: 1, subtotal: 49.5, countType: 'CLOSING' },
    ]);

    const result = await service.close({
      tenantId: 'tenant-1',
      sessionId: 'session-1',
      justificationNote: 'Sobrante devuelto al cliente al final del turno',
    });

    expect(result.differenceByCurrency.VES).toBe(-0.5);
    expect(result.hasDiscrepancy).toBe(true);
    expect(result.requiresApproval).toBe(true);
    expect(result.justificationNote).toBe('Sobrante devuelto al cliente al final del turno');
  });

  it('bloquea el cierre ciego si aún no se registró el conteo', async () => {
    prisma.posSession.findFirst.mockResolvedValue({ ...session, countsSubmittedAt: null });

    await expect(
      service.close({ tenantId: 'tenant-1', sessionId: 'session-1' }),
    ).rejects.toThrow('Debe registrar el conteo físico antes de cerrar el turno');
  });

  it('expone el cajero y los movimientos netos en el resumen', async () => {
    const summary = await service.getSummary('tenant-1', 'session-1');

    expect(summary.user).toEqual({
      id: 'user-1',
      name: 'Cajero Uno',
      email: 'cajero@example.com',
    });
    expect(summary.movementsNetByCurrency.VES).toBe(50);
    expect(summary.cashByCurrency.expected.VES).toBe(150);
  });
});
