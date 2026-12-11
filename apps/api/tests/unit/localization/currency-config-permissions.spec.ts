import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const apiRoot = join(__dirname, '../../..');

describe('currency configuration permissions', () => {
  it('seeds the update permission used by currency configuration endpoints', () => {
    const seed = readFileSync(join(apiRoot, 'prisma/seed.ts'), 'utf8');

    expect(seed).toContain("code: 'localization:currency-rate:update'");
  });

  it('grants the update permission in the test RBAC setup', () => {
    const setup = readFileSync(join(apiRoot, 'tests/helpers/test-setup.ts'), 'utf8');

    expect(setup).toContain("'localization:currency-rate:update'");
  });

  it('ships a migration that grants the update permission to existing admin roles', () => {
    const migration = readFileSync(
      join(
        apiRoot,
        'prisma/migrations/20261128000100_seed_currency_config_permission/migration.sql',
      ),
      'utf8',
    );

    expect(migration).toContain("'localization:currency-rate:update'");
    expect(migration).toContain('r."name" = \'Admin\'');
  });

  it('repairs base currency flags left inconsistent by failed base changes', () => {
    const migration = readFileSync(
      join(apiRoot, 'prisma/migrations/20261128000200_repair_base_currency_flags/migration.sql'),
      'utf8',
    );

    expect(migration).toContain('"is_base" = false');
    expect(migration).toContain('"is_base" = true');
  });
});
