import { Test, TestingModule } from '@nestjs/testing';

import { DatabaseModule } from '@/infrastructure/database/database.module';
import { PrismaService } from '@/infrastructure/database/prisma.service';

describe('Hybrid product behavior migrations', () => {
  let prisma: PrismaService;

  beforeAll(async () => {
    const module: TestingModule = await Test.createTestingModule({
      imports: [DatabaseModule],
    }).compile();
    prisma = module.get<PrismaService>(PrismaService);
  });

  afterAll(async () => {
    await prisma.$disconnect();
  });

  it('adds the behavior columns to products', async () => {
    const columns = await prisma.$queryRawUnsafe<Array<{ column_name: string }>>(
      `SELECT column_name FROM information_schema.columns
       WHERE table_schema = 'public' AND table_name = 'products'
         AND column_name IN ('inventory_behavior', 'block_on_no_stock')`,
    );

    expect(columns.map((row) => row.column_name).sort()).toEqual([
      'block_on_no_stock',
      'inventory_behavior',
    ]);
  });

  it('creates the behavior and production enums', async () => {
    const labels = await prisma.$queryRawUnsafe<Array<{ enumlabel: string }>>(
      `SELECT e.enumlabel FROM pg_enum e
       JOIN pg_type t ON t.oid = e.enumtypid
       WHERE t.typname IN ('ProductInventoryBehavior', 'ProductionEntryKind', 'ProductionEntryStatus')
       ORDER BY e.enumlabel`,
    );

    expect(labels.map((row) => row.enumlabel)).toEqual(
      expect.arrayContaining([
        'RESALE',
        'INPUT',
        'ELABORATED',
        'SERVICE',
        'CONSUMPTION',
        'OUTPUT',
        'DRAFT',
        'POSTED',
        'CANCELLED',
      ]),
    );
  });

  it('creates the production entry tables and indexes', async () => {
    const tables = await prisma.$queryRawUnsafe<Array<{ table_name: string }>>(
      `SELECT table_name FROM information_schema.tables
       WHERE table_schema = 'public'
         AND table_name IN ('production_entries', 'production_entry_lines')`,
    );
    const indexes = await prisma.$queryRawUnsafe<Array<{ indexname: string }>>(
      `SELECT indexname FROM pg_indexes
       WHERE schemaname = 'public'
         AND indexname IN (
           'production_entries_tenant_id_operation_key_key',
           'production_entries_tenant_id_kind_status_idx',
           'production_entries_tenant_id_created_at_idx',
           'production_entry_lines_tenant_id_entry_id_idx',
           'products_tenant_id_inventory_behavior_idx'
         )`,
    );

    expect(tables.map((row) => row.table_name).sort()).toEqual([
      'production_entries',
      'production_entry_lines',
    ]);
    expect(indexes.map((row) => row.indexname).sort()).toEqual([
      'production_entries_tenant_id_created_at_idx',
      'production_entries_tenant_id_kind_status_idx',
      'production_entries_tenant_id_operation_key_key',
      'production_entry_lines_tenant_id_entry_id_idx',
      'products_tenant_id_inventory_behavior_idx',
    ]);
  });
});
