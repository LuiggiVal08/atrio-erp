import { useTenantStore } from '@/core/tenant/store';
import { useTenant } from '@/modules/settings/hooks/useTenant';
import { normalizeCurrency } from '@/shared/lib/currency';

export function useBaseCurrency(): string {
  const tenantId = useTenantStore((state) => state.activeTenantId);
  const { data: tenant } = useTenant(tenantId);
  return normalizeCurrency(tenant?.baseCurrency, 'VES');
}
