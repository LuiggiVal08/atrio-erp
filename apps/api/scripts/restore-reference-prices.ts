import { PrismaService } from '../src/infrastructure/database/prisma.service';
import { BaseCurrencyChangeService } from '../src/modules/localization/application/base-currency-change.service';

function parseArgs(): Map<string, string> {
  const args = new Map<string, string>();
  const tokens = process.argv.slice(2);
  for (let index = 0; index < tokens.length; index += 1) {
    const match = /^--([a-z-]+)(?:=(.*))?$/.exec(tokens[index]);
    if (!match) continue;
    const next = tokens[index + 1];
    const hasValue = match[2] !== undefined || (next !== undefined && !next.startsWith('--'));
    args.set(match[1], match[2] ?? (hasValue ? next : 'true'));
    if (hasValue && match[2] === undefined) index += 1;
  }
  return args;
}

async function main(): Promise<void> {
  const args = parseArgs();
  const tenantSlug = args.get('tenant') ?? 'demo';
  const apply = args.get('apply') === 'true';

  const prisma = new PrismaService();
  try {
    await prisma.$connect();
    const tenant = await prisma.tenant.findUnique({
      where: { slug: tenantSlug },
      select: { id: true, referenceCurrency: true },
    });
    if (!tenant) throw new Error(`Tenant ${tenantSlug} not found`);
    if (!tenant.referenceCurrency)
      throw new Error(`Tenant ${tenantSlug} has no reference currency`);

    const referenceCurrency = args.get('reference') ?? tenant.referenceCurrency;
    const service = new BaseCurrencyChangeService(prisma);
    const preview = await service.previewReferenceRestore(tenant.id, referenceCurrency);
    console.log(
      JSON.stringify(
        { mode: apply ? 'apply' : 'dry-run', tenant: tenantSlug, ...preview },
        null,
        2,
      ),
    );

    if (apply) {
      const result = await service.restoreReferenceDenomination(tenant.id, {
        referenceCurrency,
        confirm: true,
      });
      console.log(JSON.stringify({ mode: 'applied', tenant: tenantSlug, ...result }, null, 2));
    }
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
});
