import { formatMoney as formatMoneyShared } from '@/shared/lib/format';

export function formatMoney(value: number, currency?: string | null): string {
  return formatMoneyShared(value, currency);
}
