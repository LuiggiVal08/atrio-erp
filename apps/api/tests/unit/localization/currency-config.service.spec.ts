import { BadRequestException, NotFoundException } from '@nestjs/common';

import { PrismaService } from '../../../src/infrastructure/database/prisma.service';
import { CurrencyConfigService } from '../../../src/modules/localization/application/currency-config.service';

describe('CurrencyConfigService pricing currency', () => {
  let prisma: any;
  let service: CurrencyConfigService;

  beforeEach(() => {
    prisma = {
      tenant: {
        findUnique: jest.fn(),
        update: jest.fn(),
      },
      branch: {
        findFirst: jest.fn(),
        update: jest.fn(),
      },
      tenantCurrency: {
        findMany: jest.fn(),
        findUnique: jest.fn(),
        findUniqueOrThrow: jest.fn(),
        updateMany: jest.fn(),
        upsert: jest.fn(),
      },
      branchCurrency: {
        findMany: jest.fn().mockResolvedValue([]),
        upsert: jest.fn(),
        updateMany: jest.fn(),
      },
      cashDenomination: {
        upsert: jest.fn(),
      },
    };
    prisma.$transaction = jest.fn(async (fn: (tx: any) => unknown) => fn(prisma));
    service = new CurrencyConfigService(prisma as unknown as PrismaService);
  });

  it('unsets the previous base before promoting a new one', async () => {
    prisma.tenant.findUnique.mockResolvedValue({ baseCurrency: 'VES', referenceCurrency: null });
    const calls: string[] = [];
    prisma.tenantCurrency.updateMany.mockImplementation(async () => {
      calls.push('unset');
      return { count: 1 };
    });
    prisma.tenantCurrency.upsert.mockImplementation(async () => {
      calls.push('upsert');
      return { currency: 'COP' };
    });
    prisma.tenantCurrency.findUnique.mockResolvedValue({ currency: 'COP' });
    prisma.tenantCurrency.findUniqueOrThrow.mockResolvedValue({ currency: 'COP' });

    await expect(service.setBaseCurrency('tenant-1', 'COP')).resolves.toEqual({ currency: 'COP' });

    expect(calls).toEqual(['unset', 'upsert']);
    expect(prisma.tenantCurrency.updateMany).toHaveBeenCalledWith({
      where: { tenantId: 'tenant-1', isBase: true },
      data: { isBase: false, displayOrder: 10 },
    });
    expect(prisma.tenant.update).toHaveBeenCalledWith({
      where: { id: 'tenant-1' },
      data: { baseCurrency: 'COP' },
    });
  });

  it('lists every supported currency for tenant configuration', async () => {
    prisma.tenant.findUnique.mockResolvedValue({ baseCurrency: 'VES', referenceCurrency: null });
    prisma.tenantCurrency.findMany.mockResolvedValue([
      { currency: 'USD', isBase: false, isEnabled: true, displayOrder: 10 },
    ]);

    const currencies = await service.listTenantCurrencies('tenant-1');
    const byCode = new Map(currencies.map((currency) => [currency.currency, currency]));

    expect(byCode.get('VES')).toMatchObject({ isBase: true, isEnabled: true });
    expect(byCode.get('USD')).toMatchObject({ isBase: false, isEnabled: true });
    expect(byCode.get('COP')).toMatchObject({ isBase: false, isEnabled: false });
    expect(byCode.get('ARS')).toMatchObject({ isBase: false, isEnabled: false });
    expect(byCode.get('MXN')).toMatchObject({ isBase: false, isEnabled: false });
    expect(byCode.get('CLP')).toMatchObject({ isBase: false, isEnabled: false });
  });

  it('keeps disabled currencies visible in the branch catalog', async () => {
    prisma.tenant.findUnique.mockResolvedValue({ baseCurrency: 'VES', referenceCurrency: null });
    prisma.tenantCurrency.findMany.mockResolvedValue([
      { currency: 'VES', isBase: true, isEnabled: true, displayOrder: 0 },
      { currency: 'USD', isBase: false, isEnabled: true, displayOrder: 10 },
      { currency: 'ARS', isBase: false, isEnabled: true, displayOrder: 11 },
    ]);
    prisma.branchCurrency.findMany.mockResolvedValue([{ currency: 'ARS' }]);

    const currencies = await service.listEffectiveCurrencies('tenant-1', 'branch-1');
    const byCode = new Map(currencies.map((currency) => [currency.currency, currency]));

    expect(byCode.get('VES')).toMatchObject({ isEnabled: true });
    expect(byCode.get('USD')).toMatchObject({ isEnabled: true });
    expect(byCode.get('ARS')).toMatchObject({ isEnabled: false });
    expect(byCode.get('MXN')).toMatchObject({ isEnabled: false });
  });

  it('resolves the branch override over the tenant reference currency', async () => {
    prisma.tenant.findUnique.mockResolvedValue({ baseCurrency: 'VES', referenceCurrency: 'USD' });
    prisma.branch.findFirst.mockResolvedValue({ referenceCurrency: 'COP' });

    await expect(service.resolveReferenceCurrency('tenant-1', 'branch-1')).resolves.toEqual({
      baseCurrency: 'VES',
      currency: 'COP',
      source: 'branch',
    });
    expect(prisma.branch.findFirst).toHaveBeenCalledWith({
      where: { id: 'branch-1', tenantId: 'tenant-1' },
      select: { referenceCurrency: true },
    });
  });

  it('falls back to the base currency when no reference currency is configured', async () => {
    prisma.tenant.findUnique.mockResolvedValue({ baseCurrency: 'COP', referenceCurrency: null });

    await expect(service.resolveReferenceCurrency('tenant-1')).resolves.toEqual({
      baseCurrency: 'COP',
      currency: 'COP',
      source: 'base',
    });
    expect(prisma.branch.findFirst).not.toHaveBeenCalled();
  });

  it('rejects an unknown reference currency', async () => {
    prisma.tenant.findUnique.mockResolvedValue({ baseCurrency: 'VES', referenceCurrency: null });

    await expect(service.setTenantReferenceCurrency('tenant-1', 'XXX')).rejects.toBeInstanceOf(
      BadRequestException,
    );
    expect(prisma.tenant.update).not.toHaveBeenCalled();
  });

  it('rejects a branch reference currency disabled for the branch', async () => {
    prisma.tenant.findUnique.mockResolvedValue({ baseCurrency: 'VES', referenceCurrency: 'USD' });
    prisma.tenantCurrency.findMany.mockResolvedValue([
      { currency: 'COP', isBase: false, isEnabled: true, displayOrder: 10 },
    ]);
    prisma.branchCurrency.findMany.mockResolvedValue([{ currency: 'COP' }]);
    prisma.branch.findFirst.mockResolvedValue({ id: 'branch-1', referenceCurrency: null });

    await expect(
      service.setBranchReferenceCurrency('tenant-1', 'branch-1', 'COP'),
    ).rejects.toBeInstanceOf(BadRequestException);
    expect(prisma.branch.update).not.toHaveBeenCalled();
  });

  it('clears a branch override when it matches the inherited currency', async () => {
    prisma.tenant.findUnique.mockResolvedValue({ baseCurrency: 'VES', referenceCurrency: 'USD' });
    prisma.tenantCurrency.findMany.mockResolvedValue([
      { currency: 'COP', isBase: false, isEnabled: true, displayOrder: 10 },
    ]);
    prisma.branch.findFirst.mockResolvedValue({ id: 'branch-1', referenceCurrency: 'COP' });

    await expect(
      service.setBranchReferenceCurrency('tenant-1', 'branch-1', 'USD'),
    ).resolves.toEqual({
      baseCurrency: 'VES',
      currency: 'USD',
      source: 'tenant',
    });
    expect(prisma.branch.update).toHaveBeenCalledWith({
      where: { id: 'branch-1' },
      data: { referenceCurrency: null },
    });
  });

  it('exposes a currency accepted only by the branch', async () => {
    prisma.tenant.findUnique.mockResolvedValue({ baseCurrency: 'VES', referenceCurrency: null });
    prisma.tenantCurrency.findMany.mockResolvedValue([
      { currency: 'VES', isBase: true, isEnabled: true, displayOrder: 0 },
      { currency: 'USD', isBase: false, isEnabled: true, displayOrder: 10 },
    ]);
    prisma.branchCurrency.findMany.mockResolvedValue([{ currency: 'BRL', isEnabled: true }]);

    const currencies = await service.listEffectiveCurrencies('tenant-1', 'branch-1');
    const byCode = new Map(currencies.map((currency) => [currency.currency, currency]));

    expect(byCode.get('BRL')).toMatchObject({ isEnabled: true, isBase: false });
    expect(byCode.get('USD')).toMatchObject({ isEnabled: true });
  });

  it('accepts a new currency in a branch without enabling it tenant-wide', async () => {
    prisma.tenant.findUnique.mockResolvedValue({ baseCurrency: 'VES', referenceCurrency: null });
    prisma.branch.findFirst.mockResolvedValue({ id: 'branch-1' });
    prisma.tenantCurrency.upsert.mockResolvedValue({ currency: 'BRL' });
    prisma.cashDenomination.upsert.mockResolvedValue({});
    prisma.branchCurrency.upsert.mockResolvedValue({ currency: 'BRL', isEnabled: true });

    await expect(
      service.setBranchCurrency('tenant-1', 'branch-1', 'BRL', true),
    ).resolves.toMatchObject({
      currency: 'BRL',
      isEnabled: true,
    });
    expect(prisma.tenantCurrency.upsert).toHaveBeenCalledWith(
      expect.objectContaining({
        create: expect.objectContaining({
          tenantId: 'tenant-1',
          currency: 'BRL',
          isEnabled: false,
        }),
      }),
    );
    expect(prisma.cashDenomination.upsert).toHaveBeenCalled();
    expect(prisma.branchCurrency.upsert).toHaveBeenCalledWith(
      expect.objectContaining({
        create: expect.objectContaining({ branchId: 'branch-1', currency: 'BRL', isEnabled: true }),
      }),
    );
  });

  it('revokes branch acceptance when the tenant disables the currency', async () => {
    prisma.tenant.findUnique.mockResolvedValue({ baseCurrency: 'VES', referenceCurrency: null });
    prisma.tenantCurrency.findUnique.mockResolvedValue({ currency: 'BRL' });
    prisma.tenantCurrency.upsert.mockResolvedValue({ currency: 'BRL', isEnabled: false });
    prisma.branchCurrency.updateMany.mockResolvedValue({ count: 2 });

    await service.setTenantCurrency('tenant-1', 'BRL', { isEnabled: false });

    expect(prisma.branchCurrency.updateMany).toHaveBeenCalledWith({
      where: { tenantId: 'tenant-1', currency: 'BRL' },
      data: { isEnabled: false },
    });
  });

  it('fails when the branch does not belong to the tenant', async () => {
    prisma.tenant.findUnique.mockResolvedValue({ baseCurrency: 'VES', referenceCurrency: null });
    prisma.tenantCurrency.findMany.mockResolvedValue([
      { currency: 'USD', isBase: false, isEnabled: true, displayOrder: 10 },
    ]);
    prisma.branch.findFirst.mockResolvedValue(null);

    await expect(
      service.setBranchReferenceCurrency('tenant-1', 'branch-1', 'USD'),
    ).rejects.toBeInstanceOf(NotFoundException);
  });
});
