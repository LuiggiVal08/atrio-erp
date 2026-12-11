import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const schema = readFileSync(join(__dirname, '../../../prisma/schema.prisma'), 'utf8');

const modelBody = (name: string) =>
  schema.match(new RegExp(`model ${name} \\{([\\s\\S]*?)\\n\\}`))?.[1] ?? '';

describe('withholding persistence', () => {
  it('defines withholding lines linked to documents', () => {
    const body = modelBody('WithholdingLine');
    for (const field of ['tenantId', 'documentId', 'taxType', 'taxRate', 'baseAmount', 'amount']) {
      expect(body).toContain(field);
    }
  });

  it('stores withholding metadata on payment lines', () => {
    const body = modelBody('PaymentLine');
    for (const field of ['withholdingAmount', 'withholdingBaseAmount', 'withholdingTaxType']) {
      expect(body).toContain(field);
    }
  });
});
