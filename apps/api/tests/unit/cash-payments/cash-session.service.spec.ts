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
      register: { id: 'register-1', name: 'Caja 1', code: 'CJ01' },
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
      documentSequence: {
        upsert: jest.fn().mockResolvedValue({ nextValue: 2 }),
      },
      cashSessionReport: {
        create: jest.fn(async ({ data }) => ({ id: 'report-1', ...data })),
        findMany: jest.fn().mockResolvedValue([]),
        findFirst: jest.fn().mockResolvedValue(null),
      },
      $transaction: jest.fn(async (fn: (tx: unknown) => unknown) => fn(prisma)),
    };
    service = new CashSessionService(prisma as any, {} as any);
  });

  it('rechaza abrir segunda sesión para la misma caja', async () => {
    prisma.cashRegister = {
      findFirst: jest.fn().mockResolvedValue({ id: 'register-1', currency: 'VES', isActive: true }),
    };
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
    prisma.cashRegister = {
      findFirst: jest.fn().mockResolvedValue({ id: 'register-2', currency: 'VES', isActive: true }),
    };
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
    expect(result.zReport).toMatchObject({
      type: 'Z',
      sessionId: 'session-1',
      sequence: 1,
    });
    expect(result.zReport.number).toMatch(/^Z-CJ01-\d{8}-000001$/);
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

    await expect(service.close({ tenantId: 'tenant-1', sessionId: 'session-1' })).rejects.toThrow(
      BadRequestException,
    );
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

    await expect(service.close({ tenantId: 'tenant-1', sessionId: 'session-1' })).rejects.toThrow(
      'Debe registrar el conteo físico antes de cerrar el turno',
    );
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

  it('genera un reporte X sin cerrar el turno y sin secuencia', async () => {
    const report = await service.generateX({
      tenantId: 'tenant-1',
      sessionId: 'session-1',
      userId: 'user-1',
    });

    expect(report).toMatchObject({ type: 'X', sequence: null, number: null });
    expect(prisma.cashSessionReport.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ type: 'X', sessionId: 'session-1' }),
      }),
    );
    expect(prisma.posSession.update).not.toHaveBeenCalled();
  });

  it('oculta el esperado en un X ciego mientras no se envía el conteo', async () => {
    prisma.posSession.findFirst.mockResolvedValue({
      ...session,
      countsSubmittedAt: null,
      blindClose: true,
    });

    const report = await service.generateX({
      tenantId: 'tenant-1',
      sessionId: 'session-1',
    });

    const snapshot = report.snapshot as any;
    expect(snapshot.expectedRevealed).toBe(false);
    expect(snapshot.expectedByCurrency).toEqual({});
    expect(snapshot.differenceByCurrency).toEqual({});
  });

  it('rechaza generar un X si el turno no está abierto', async () => {
    prisma.posSession.findFirst.mockResolvedValue({ ...session, status: 'closed' });

    await expect(
      service.generateX({ tenantId: 'tenant-1', sessionId: 'session-1' }),
    ).rejects.toThrow('Session is not open');
  });

  it('lista los reportes de una sesión existente', async () => {
    prisma.cashSessionReport.findMany.mockResolvedValue([{ id: 'report-1', type: 'Z' }]);

    const reports = await service.listReports('tenant-1', 'session-1');

    expect(reports).toEqual([{ id: 'report-1', type: 'Z' }]);
    expect(prisma.cashSessionReport.findMany).toHaveBeenCalledWith({
      where: { tenantId: 'tenant-1', sessionId: 'session-1' },
      orderBy: { createdAt: 'asc' },
    });
  });

  it('lanza NotFound si el reporte solicitado no existe', async () => {
    prisma.cashSessionReport.findFirst.mockResolvedValue(null);

    await expect(service.getReport('tenant-1', 'missing')).rejects.toThrow('Cash report not found');
  });

  it('exporta un reporte a CSV con esperado, contado y diferencia', async () => {
    prisma.cashSessionReport.findFirst.mockResolvedValue({
      id: 'report-1',
      type: 'Z',
      number: 'Z-CJ01-20261120-000001',
      baseCurrency: 'VES',
      snapshot: {
        register: { id: 'register-1', name: 'Caja 1' },
        user: { id: 'user-1', name: 'Cajero Uno' },
        expectedByCurrency: { VES: 150 },
        countedByCurrency: { VES: 150 },
        differenceByCurrency: { VES: 0 },
        digital: [],
      },
    });

    const csv = await service.exportReportCsv('tenant-1', 'report-1');

    expect(csv.filename).toBe('Z-CJ01-20261120-000001.csv');
    expect(csv.content).toContain('Esperado,VES,150');
    expect(csv.content).toContain('Contado,VES,150');
    expect(csv.content).toContain('Diferencia,VES,0');
  });
});
