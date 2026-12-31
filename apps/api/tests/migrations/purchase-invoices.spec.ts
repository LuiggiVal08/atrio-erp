import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

import { Prisma, PrismaClient } from '@prisma/client';

const tenantId = '019a57c0-1000-7000-8000-000000000001';
const otherTenantId = '019a57c0-1000-7000-8000-000000000002';
const userId = '019a57c0-1000-7000-8000-000000000003';
const missingId = '019a57c0-1000-7000-8000-000000000004';
const vendorId = '019a57c0-1000-7000-8000-000000000005';
const purchaseOrderId = '019a57c0-1000-7000-8000-000000000006';
const poDocumentId = '019a57c0-1000-7000-8000-000000000007';
const invoiceDocumentId = '019a57c0-1000-7000-8000-000000000008';
const secondInvoiceDocumentId = '019a57c0-1000-7000-8000-000000000009';
const invoiceLineId = '019a57c0-1000-7000-8000-000000000010';
const orderLineId = '019a57c0-1000-7000-8000-000000000011';
const issueDate = new Date('2026-11-19T00:00:00.000Z');

const invoiceData = {
  tenantId,
  documentId: invoiceDocumentId,
  purchaseOrderId,
  vendorId,
  invoiceNumber: 'FACT-001',
  issueDate,
  currency: 'VES',
  subtotal: 100,
  taxAmount: 16,
  total: 116,
  supplierTaxIdValue: 'J-12345678-9',
  supplierTaxIdCountry: 'VE',
  supplierTaxIdType: 'J',
  supplierFiscalCondition: 'CONTRIBUYENTE',
  exchangeRate: 1,
};

describe('Purchase invoice migration', () => {
  const schema = `purchase_invoice_test_${randomUUID().replace(/-/g, '')}`;
  let prisma: PrismaClient;
  let migration: string;

  beforeAll(() => {
    migration = readFileSync(
      resolve(
        __dirname,
        '../../prisma/migrations/20261119000000_add_purchase_invoices/migration.sql',
      ),
      'utf8',
    );
    const url = new URL(process.env.DATABASE_URL!);
    url.searchParams.set('schema', schema);
    prisma = new PrismaClient({ datasourceUrl: url.toString() });
  });

  afterAll(async () => {
    await prisma?.$disconnect();
  });

  async function withMigration<T>(run: (tx: Prisma.TransactionClient) => Promise<T>): Promise<T> {
    const rollback = new Error('Rollback isolated purchase invoice migration test');
    let result!: T;

    try {
      await prisma.$transaction(async (tx) => {
        await tx.$executeRawUnsafe(`CREATE SCHEMA "${schema}"`);
        await tx.$executeRawUnsafe(`SET LOCAL search_path TO "${schema}"`);
        await tx.$executeRawUnsafe(`CREATE TYPE "DocumentType" AS ENUM (
          'sales_invoice', 'purchase_order', 'credit_note', 'debit_note', 'delivery_order', 'stock_transfer', 'cash_movement'
        )`);
        await tx.$executeRawUnsafe(
          `CREATE TYPE "AuditAction" AS ENUM ('CREATE', 'UPDATE', 'DELETE', 'RATE_EXCEPTION')`,
        );
        await tx.$executeRawUnsafe('CREATE TABLE "tenants" ("id" UUID PRIMARY KEY)');
        await tx.$executeRawUnsafe('CREATE TABLE "users" ("id" UUID PRIMARY KEY)');
        await tx.$executeRawUnsafe(`CREATE TABLE "documents" (
          "id" UUID PRIMARY KEY,
          "tenant_id" UUID NOT NULL,
          "document_type" "DocumentType" NOT NULL
        )`);
        await tx.$executeRawUnsafe(`CREATE TABLE "purchase_orders" (
          "id" UUID PRIMARY KEY,
          "tenant_id" UUID NOT NULL,
          "document_id" UUID NOT NULL
        )`);
        await tx.$executeRawUnsafe(`CREATE TABLE "document_lines" (
          "id" UUID PRIMARY KEY,
          "document_id" UUID NOT NULL,
          "line_number" INTEGER NOT NULL
        )`);

        await tx.$executeRaw`INSERT INTO "tenants" ("id") VALUES (${tenantId}::uuid), (${otherTenantId}::uuid)`;
        await tx.$executeRaw`INSERT INTO "users" ("id") VALUES (${userId}::uuid)`;
        await tx.$executeRaw`INSERT INTO "documents" ("id", "tenant_id", "document_type") VALUES
          (${poDocumentId}::uuid, ${tenantId}::uuid, 'purchase_order'),
          (${invoiceDocumentId}::uuid, ${tenantId}::uuid, 'sales_invoice'),
          (${secondInvoiceDocumentId}::uuid, ${tenantId}::uuid, 'sales_invoice')`;
        await tx.$executeRaw`INSERT INTO "purchase_orders" ("id", "tenant_id", "document_id")
          VALUES (${purchaseOrderId}::uuid, ${tenantId}::uuid, ${poDocumentId}::uuid)`;
        await tx.$executeRaw`INSERT INTO "document_lines" ("id", "document_id", "line_number") VALUES
          (${orderLineId}::uuid, ${poDocumentId}::uuid, 1),
          (${invoiceLineId}::uuid, ${invoiceDocumentId}::uuid, 1)`;

        for (const statement of migration
          .split(';')
          .map((sql) => sql.trim())
          .filter(Boolean)) {
          await tx.$executeRawUnsafe(statement);
        }
        await tx.$executeRawUnsafe(`ALTER TABLE "purchase_invoices"
          ADD COLUMN "supplier_accepted_currency" BOOLEAN NOT NULL DEFAULT false,
          ADD COLUMN "supplier_currency_accepted_at" TIMESTAMP(3),
          ADD COLUMN "supplier_currency_accepted_by_user_id" UUID`);

        result = await run(tx);
        throw rollback;
      });
    } catch (error) {
      if (error !== rollback) throw error;
    }

    return result;
  }

  it('creates invoices with UUID v7 ids, fiscal snapshot and durable defaults', async () => {
    const invoice = await withMigration((tx) => tx.purchaseInvoice.create({ data: invoiceData }));

    const { exchangeRate: _exchangeRate, ...dataWithoutExchangeRate } = invoiceData;

    expect(invoice.id).toMatch(
      /^[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i,
    );
    expect(invoice).toMatchObject({
      ...dataWithoutExchangeRate,
      status: 'draft',
      baseCurrency: 'VES',
      paidAmount: 0,
      creditedAmount: 0,
      creditFiscalAmount: 0,
      withholdingAmount: 0,
      deletedAt: null,
    });
    expect(invoice.exchangeRate.toString()).toBe('1');
    expect(invoice.createdAt).toBeInstanceOf(Date);
  });

  it('allows multiple partial invoices for the same purchase order', async () => {
    await withMigration(async (tx) => {
      const first = await tx.purchaseInvoice.create({ data: invoiceData });
      const second = await tx.purchaseInvoice.create({
        data: { ...invoiceData, documentId: secondInvoiceDocumentId, invoiceNumber: 'FACT-002' },
      });

      expect(second.purchaseOrderId).toBe(first.purchaseOrderId);
      expect(await tx.purchaseInvoice.count({ where: { purchaseOrderId } })).toBe(2);
    });
  });

  it('rejects duplicate invoice numbers for the same tenant and vendor', async () => {
    await expect(
      withMigration(async (tx) => {
        await tx.purchaseInvoice.create({ data: invoiceData });
        return tx.purchaseInvoice.create({
          data: { ...invoiceData, documentId: secondInvoiceDocumentId },
        });
      }),
    ).rejects.toMatchObject({ code: 'P2002' });
  });

  it('stores lines with immutable matched snapshots and frozen taxes', async () => {
    const line = await withMigration(async (tx) => {
      await tx.purchaseInvoice.create({ data: invoiceData });
      return tx.purchaseInvoiceLine.create({
        data: {
          tenantId,
          invoiceId: (await tx.purchaseInvoice.findFirstOrThrow({ where: { tenantId } })).id,
          documentLineId: invoiceLineId,
          purchaseOrderLineId: orderLineId,
          lineNumber: 1,
          description: 'Tubo PVC 1/2',
          quantity: 10,
          unitPrice: 10,
          taxRate: 16,
          lineTotal: 116,
          matchedQuantity: 10,
          taxes: {
            create: [
              {
                tenantId,
                taxType: 'IVA',
                baseImponible: 100,
                percentage: 16,
                amount: 16,
                isCreditFiscal: true,
              },
            ],
          },
        },
        include: { taxes: true },
      });
    });

    expect(line.matchedQuantity).toBe(10);
    expect(line.taxes).toHaveLength(1);
    expect(line.taxes[0]).toMatchObject({ taxType: 'IVA', amount: 16, isCreditFiscal: true });
  });

  it('enforces one invoice line number per invoice', async () => {
    await expect(
      withMigration(async (tx) => {
        const invoice = await tx.purchaseInvoice.create({ data: invoiceData });
        const lineData = {
          tenantId,
          invoiceId: invoice.id,
          documentLineId: invoiceLineId,
          lineNumber: 1,
          description: 'Tubo PVC 1/2',
          quantity: 10,
          unitPrice: 10,
          lineTotal: 100,
          taxRate: 0,
        };
        await tx.purchaseInvoiceLine.create({ data: lineData });
        return tx.purchaseInvoiceLine.create({ data: lineData });
      }),
    ).rejects.toMatchObject({ code: 'P2002' });
  });

  it('cascades invoice deletion to lines and taxes', async () => {
    const counts = await withMigration(async (tx) => {
      const invoice = await tx.purchaseInvoice.create({ data: invoiceData });
      await tx.purchaseInvoiceLine.create({
        data: {
          tenantId,
          invoiceId: invoice.id,
          documentLineId: invoiceLineId,
          lineNumber: 1,
          description: 'Tubo PVC 1/2',
          quantity: 1,
          taxRate: 0,
          unitPrice: 10,
          lineTotal: 100,
          taxes: {
            create: [
              {
                tenantId,
                taxType: 'IVA',
                baseImponible: 100,
                percentage: 16,
                amount: 16,
              },
            ],
          },
        },
      });
      await tx.purchaseInvoice.delete({ where: { id: invoice.id } });

      return {
        invoices: await tx.purchaseInvoice.count(),
        lines: await tx.purchaseInvoiceLine.count(),
        taxes: await tx.purchaseInvoiceLineTax.count(),
      };
    });

    expect(counts).toEqual({ invoices: 0, lines: 0, taxes: 0 });
  });

  it('records purchase order lifecycle timestamps', async () => {
    const order = await withMigration(async (tx) => {
      const invoicedAt = new Date('2026-11-19T10:00:00.000Z');
      const closedAt = new Date('2026-11-19T11:00:00.000Z');
      await tx.$executeRaw`UPDATE "purchase_orders" SET "invoiced_at" = ${invoicedAt}::timestamp, "closed_at" = ${closedAt}::timestamp WHERE "id" = ${purchaseOrderId}::uuid`;
      return tx.$queryRaw<Array<{ invoiced_at: Date; closed_at: Date }>>`
        SELECT "invoiced_at", "closed_at" FROM "purchase_orders" WHERE "id" = ${purchaseOrderId}::uuid
      `;
    });

    expect(order[0]).toMatchObject({
      invoiced_at: new Date('2026-11-19T10:00:00.000Z'),
      closed_at: new Date('2026-11-19T11:00:00.000Z'),
    });
  });

  it('requires an existing purchase order', async () => {
    await expect(
      withMigration((tx) =>
        tx.purchaseInvoice.create({
          data: { ...invoiceData, purchaseOrderId: missingId },
        }),
      ),
    ).rejects.toMatchObject({ code: 'P2003' });
  });

  it('requires an existing document', async () => {
    await expect(
      withMigration((tx) =>
        tx.purchaseInvoice.create({
          data: { ...invoiceData, documentId: missingId },
        }),
      ),
    ).rejects.toMatchObject({ code: 'P2003' });
  });

  it('prevents deleting a purchase order referenced by an invoice', async () => {
    await expect(
      withMigration(async (tx) => {
        await tx.purchaseInvoice.create({ data: invoiceData });
        return tx.$executeRaw`DELETE FROM "purchase_orders" WHERE "id" = ${purchaseOrderId}::uuid`;
      }),
    ).rejects.toMatchObject({ code: 'P2010', meta: { code: '23503' } });
  });
});
