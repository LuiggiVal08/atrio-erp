import { ProductionEntryService } from '../../../src/modules/production/application/production-entry.service';
import { ProductionEntryKind } from '../../../src/modules/production/domain/production-entry.entity';
import { ProductionRepository } from '../../../src/modules/production/domain/production.repository.interface';

describe('ProductionEntryService', () => {
  let repo: jest.Mocked<ProductionRepository>;
  let idempotency: any;
  let service: ProductionEntryService;

  beforeEach(() => {
    repo = {
      create: jest.fn(),
      findAll: jest.fn(),
      findById: jest.fn(),
      findByOperationKey: jest.fn(),
      post: jest.fn(),
      cancel: jest.fn(),
    };
    idempotency = {
      claim: jest.fn().mockResolvedValue({ replay: false, resultRef: null }),
      complete: jest.fn().mockResolvedValue(undefined),
    };
    service = new ProductionEntryService(repo, idempotency);
  });

  it('creates a draft entry with generated ids and snapshots the input cost', async () => {
    repo.create.mockImplementation(async (entry) => entry);

    const result = await service.create({
      tenantId: 'tenant-1',
      warehouseId: 'warehouse-1',
      kind: ProductionEntryKind.CONSUMPTION,
      lines: [{ productId: 'product-1', quantity: 3, unitCost: 7 }],
    });

    expect(result.status).toBe('DRAFT');
    expect(result.lines[0]).toMatchObject({ productId: 'product-1', quantity: 3, unitCost: 7 });
    expect(result.lines[0].id).toEqual(expect.any(String));
    expect(repo.create).toHaveBeenCalled();
  });

  it('replays an idempotent production entry without writing twice', async () => {
    const cached = { id: 'entry-1', status: 'DRAFT' };
    idempotency.claim.mockResolvedValue({ replay: true, resultRef: JSON.stringify(cached) });

    expect(
      await service.create({
        tenantId: 'tenant-1',
        warehouseId: 'warehouse-1',
        kind: ProductionEntryKind.CONSUMPTION,
        operationId: 'op-1',
        lines: [{ productId: 'product-1', quantity: 1 }],
      }),
    ).toEqual(cached);
    expect(repo.create).not.toHaveBeenCalled();
  });

  it('completes the idempotency claim after creating the entry', async () => {
    repo.create.mockImplementation(async (entry) => entry);
    await service.create({
      tenantId: 'tenant-1',
      warehouseId: 'warehouse-1',
      kind: ProductionEntryKind.CONSUMPTION,
      operationId: 'op-1',
      lines: [{ productId: 'product-1', quantity: 1 }],
    });
    expect(idempotency.complete).toHaveBeenCalledWith(
      expect.objectContaining({
        operationType: 'production.entry.create',
        operationId: 'op-1',
      }),
      expect.any(String),
    );
  });

  it('defaults the unit cost to zero when not provided', async () => {
    repo.create.mockImplementation(async (entry) => entry);
    await service.create({
      tenantId: 'tenant-1',
      warehouseId: 'warehouse-1',
      kind: ProductionEntryKind.OUTPUT,
      lines: [{ productId: 'product-2', quantity: 1 }],
    });
    expect(repo.create.mock.calls[0][0].lines[0].unitCost).toBe(0);
  });

  it('computes the output unit cost from the batch consumption', async () => {
    repo.create.mockImplementation(async (entry) => entry);
    repo.findAll.mockResolvedValue([
      {
        id: 'consumption-1',
        tenantId: 'tenant-1',
        warehouseId: 'warehouse-1',
        kind: ProductionEntryKind.CONSUMPTION,
        status: 'POSTED',
        notes: null,
        batchCode: 'LOTE-1',
        reasonNote: null,
        operationKey: null,
        lines: [{ id: 'line-1', productId: 'flour', quantity: 12, unitCost: 2 }],
      },
    ] as any);

    await service.create({
      tenantId: 'tenant-1',
      warehouseId: 'warehouse-1',
      kind: ProductionEntryKind.OUTPUT,
      batchCode: 'LOTE-1',
      lines: [{ productId: 'bread', quantity: 10, unitCost: 0 }],
    });

    expect(repo.create.mock.calls[0][0].lines[0]).toMatchObject({
      unitCost: 2.4,
      costEstimateSource: 'CONSUMPTION_WEIGHTED',
    });
  });

  it('snapshots shrinkage reason and cost estimate source', async () => {
    repo.create.mockImplementation(async (entry) => entry);
    await service.create({
      tenantId: 'tenant-1',
      warehouseId: 'warehouse-1',
      kind: ProductionEntryKind.SHRINKAGE,
      batchCode: 'LOTE-1',
      reasonNote: 'Merma por evaporación',
      lines: [
        {
          productId: 'product-1',
          quantity: 1,
          unitCost: 5,
          costEstimateSource: 'PRODUCT_COST',
          approvedByUserId: 'user-1',
        },
      ],
    });
    expect(repo.create.mock.calls[0][0]).toMatchObject({
      batchCode: 'LOTE-1',
      reasonNote: 'Merma por evaporación',
    });
    expect(repo.create.mock.calls[0][0].lines[0]).toMatchObject({
      costEstimateSource: 'PRODUCT_COST',
      approvedByUserId: 'user-1',
    });
  });

  it('delegates post and cancel to the repository', async () => {
    await service.post('tenant-1', 'entry-1', 'user-1');
    await service.cancel('tenant-1', 'entry-1');
    expect(repo.post).toHaveBeenCalledWith('tenant-1', 'entry-1', 'user-1');
    expect(repo.cancel).toHaveBeenCalledWith('tenant-1', 'entry-1');
  });
});
