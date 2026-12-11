import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const schema = readFileSync(join(__dirname, '../../../prisma/schema.prisma'), 'utf8');

const modelBody = (name: string) =>
  schema.match(new RegExp(`model ${name} \\{([\\s\\S]*?)\\n\\}`))?.[1] ?? '';

describe('reserved traceability fields', () => {
  it('reserves variant, batch, expiration, serial and fefo fields on stock levels', () => {
    const body = modelBody('Stock');
    for (const field of ['variantId', 'batchId', 'expirationDate', 'serialNumber', 'fefoEnabled']) {
      expect(body).toContain(field);
    }
  });

  it('reserves variant, batch, expiration, serial and fefo fields on document lines', () => {
    const body = modelBody('DocumentLine');
    for (const field of ['variantId', 'batchId', 'expirationDate', 'serialNumber', 'fefoEnabled']) {
      expect(body).toContain(field);
    }
  });

  it('keeps the light lot and transfer metadata', () => {
    expect(modelBody('StockLot')).toContain('lotNumber');
    expect(modelBody('StockLot')).toContain('serialNumber');
    expect(modelBody('StockLot')).toContain('expirationDate');
    expect(modelBody('StockTransfer')).toContain('lotNumber');
    expect(modelBody('StockTransfer')).toContain('lotSerialNumber');
    expect(modelBody('StockTransfer')).toContain('lotExpirationDate');
  });
});
