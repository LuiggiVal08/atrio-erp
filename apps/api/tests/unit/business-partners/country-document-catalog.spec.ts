import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const schema = readFileSync(join(__dirname, '../../../prisma/schema.prisma'), 'utf8');

const modelBody = (name: string) =>
  schema.match(new RegExp(`model ${name} \\{([\\s\\S]*?)\\n\\}`))?.[1] ?? '';

describe('country document catalog', () => {
  it('defines country document types with server-side regex validation', () => {
    const body = modelBody('CountryDocumentType');
    expect(body).toContain('country');
    expect(body).toContain('type');
    expect(body).toContain('validationRegex');
  });

  it('keeps structured partner addresses', () => {
    const body = modelBody('PartnerAddress');
    for (const field of ['line1', 'city', 'state', 'country', 'postalCode']) {
      expect(body).toContain(field);
    }
  });
});
