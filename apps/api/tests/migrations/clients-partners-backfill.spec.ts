import { Test, TestingModule } from '@nestjs/testing';

import { DatabaseModule } from '@/infrastructure/database/database.module';
import { PrismaService } from '@/infrastructure/database/prisma.service';

describe('Legacy client partner backfill', () => {
  let prisma: PrismaService;

  beforeAll(async () => {
    const module: TestingModule = await Test.createTestingModule({
      imports: [DatabaseModule],
    }).compile();
    prisma = module.get<PrismaService>(PrismaService);

    const path = require('path');
    const fs = require('fs');
    const sql: string = fs.readFileSync(
      path.resolve(
        __dirname,
        '../../prisma/migrations/20261130001400_backfill_clients_to_partners/migration.sql',
      ),
      'utf-8',
    );
    for (const statement of sql
      .split(';')
      .map((s: string) => s.trim())
      .filter(Boolean)) {
      await prisma.$executeRawUnsafe(`${statement};`);
    }
  });

  afterAll(async () => {
    await prisma.$disconnect();
  });

  it('turns every active legacy client into a customer partner', async () => {
    const missing = await prisma.$queryRawUnsafe<Array<{ id: string; legal_name: string }>>(
      `SELECT c.id, c.legal_name
       FROM clients c
       LEFT JOIN partners p ON p.id = c.id
       LEFT JOIN partner_roles pr ON pr.partner_id = c.id AND pr.role = 'CUSTOMER'
       WHERE c.deleted_at IS NULL AND (p.id IS NULL OR pr.partner_id IS NULL)`,
    );

    expect(missing).toEqual([]);
  });

  it('preserves the legacy document id and provenance', async () => {
    const mismatched = await prisma.$queryRawUnsafe<Array<{ id: string }>>(
      `SELECT c.id
       FROM clients c
       JOIN partners p ON p.id = c.id
       WHERE c.deleted_at IS NULL
         AND (p.external_id IS DISTINCT FROM c.document_id OR p.metadata_source <> 'client')`,
    );

    expect(mismatched).toEqual([]);
  });
});
