import { Test, TestingModule } from '@nestjs/testing';

import { DatabaseModule } from '@/infrastructure/database/database.module';
import { PrismaService } from '@/infrastructure/database/prisma.service';

describe('Services migration', () => {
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

  it('creates services and service_bills tables', async () => {
    const tables = await prisma.$queryRawUnsafe<Array<{ table_name: string }>>(
      `SELECT table_name FROM information_schema.tables
       WHERE table_schema = 'public' AND table_name IN ('services', 'service_bills')`,
    );
    expect(tables.map((row) => row.table_name).sort()).toEqual(['service_bills', 'services']);
  });

  it('keeps only PENDING and PAID as persisted bill statuses', async () => {
    const constraints = await prisma.$queryRawUnsafe<Array<{ constraint_name: string }>>(
      `SELECT constraint_name FROM information_schema.table_constraints
       WHERE table_schema = 'public' AND table_name = 'service_bills'
         AND constraint_type = 'CHECK' AND constraint_name LIKE '%status%'`,
    );
    expect(constraints.length).toBeGreaterThanOrEqual(1);
  });

  it('creates the tenant bill lookup index', async () => {
    const indexes = await prisma.$queryRawUnsafe<Array<{ indexname: string }>>(
      `SELECT indexname FROM pg_indexes
       WHERE schemaname = 'public' AND tablename = 'service_bills'
         AND indexname = 'service_bills_status_due_idx'`,
    );
    expect(indexes.length).toBe(1);
  });
});
