import { describe, expect, it } from 'vitest';

import { formatMonthLabel } from '@/modules/reports/components/SalesTrendChart';

describe('SalesTrendChart', () => {
  it('formats a monthly bucket without shifting the timezone', () => {
    const label = formatMonthLabel('2026-06-01');

    expect(label.toLowerCase()).toContain('jun');
    expect(label).toContain('26');
  });
});
