import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const schema = readFileSync(join(__dirname, '../../../prisma/schema.prisma'), 'utf8');

const modelBody = (name: string) =>
  schema.match(new RegExp(`model ${name} \\{([\\s\\S]*?)\\n\\}`))?.[1] ?? '';

describe('pricing rate source configuration', () => {
  it('exposes rate source configuration on tenant and branch', () => {
    expect(modelBody('Tenant')).toContain('pricingRateSource');
    expect(modelBody('Branch')).toContain('pricingRateSource');
  });

  it('stores a report-only exchange rate snapshot on stock transfers', () => {
    expect(modelBody('StockTransfer')).toContain('exchangeRateSnapshot');
  });
});
