import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const schema = readFileSync(join(__dirname, '../../../prisma/schema.prisma'), 'utf8');

const modelBody = (name: string) =>
  schema.match(new RegExp(`model ${name} \\{([\\s\\S]*?)\\n\\}`))?.[1] ?? '';

describe('currency master', () => {
  it('defines a Currency master with per-code decimal digits', () => {
    const body = modelBody('Currency');
    expect(body).toContain('code');
    expect(body).toContain('digits');
    expect(body).toContain('symbol');
  });
});
