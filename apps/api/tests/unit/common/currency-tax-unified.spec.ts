import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const root = join(__dirname, '../../..');
const schema = readFileSync(join(root, 'prisma/schema.prisma'), 'utf8');

const walk = (dir: string): string[] => {
  const { readdirSync, statSync } = require('node:fs') as typeof import('node:fs');
  return readdirSync(dir).flatMap((entry) => {
    const path = join(dir, entry);
    return statSync(path).isDirectory()
      ? walk(path)
      : path.endsWith('.ts') || path.endsWith('.tsx')
        ? [path]
        : [];
  });
};

describe('unified currency tax', () => {
  it('keeps the tax switch on partner payment currency, not on payment methods', () => {
    const partnerPaymentCurrency =
      schema.match(/model PartnerPaymentCurrency \{([\s\S]*?)\n\}/)?.[1] ?? '';
    expect(partnerPaymentCurrency).toContain('appliesIgtf');
  });

  it('does not expose the removed applyIgtf operation', () => {
    const sources = [...walk(join(root, 'src')), ...walk(join(root, '../web/src'))];
    const offenders = sources.filter((file) => readFileSync(file, 'utf8').includes('applyIgtf'));
    expect(offenders).toEqual([]);
  });
});
