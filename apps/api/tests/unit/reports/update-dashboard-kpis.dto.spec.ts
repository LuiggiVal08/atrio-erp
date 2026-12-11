import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';

import { UpdateDashboardKpisDto } from '../../../src/modules/reports/infrastructure/dto/update-dashboard-kpis.dto';

async function validatePayload(payload: unknown) {
  return validate(plainToInstance(UpdateDashboardKpisDto, payload));
}

describe('UpdateDashboardKpisDto', () => {
  it('accepts up to 4 unique KPI identifiers', async () => {
    await expect(
      validatePayload({
        kpis: ['monthSales', 'ticketAverage', 'todayOrderCount', 'lowStockProducts'],
      }),
    ).resolves.toHaveLength(0);
  });

  it('rejects more than 4 KPI identifiers', async () => {
    await expect(validatePayload({ kpis: ['a', 'b', 'c', 'd', 'e'] })).resolves.not.toHaveLength(0);
  });

  it('rejects duplicated KPI identifiers', async () => {
    await expect(validatePayload({ kpis: ['monthSales', 'monthSales'] })).resolves.not.toHaveLength(
      0,
    );
  });

  it('rejects an empty selection', async () => {
    await expect(validatePayload({ kpis: [] })).resolves.not.toHaveLength(0);
  });

  it('rejects non-string identifiers', async () => {
    await expect(validatePayload({ kpis: ['monthSales', 42] })).resolves.not.toHaveLength(0);
  });
});
