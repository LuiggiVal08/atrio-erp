import { validate } from 'class-validator';
import { PreviewBaseCurrencyChangeDto } from '../../../src/modules/localization/infrastructure/dto/localization.dto';

describe('Localization DTOs (unit)', () => {
  it('accepts four-letter currency codes for base change preview', async () => {
    const dto = Object.assign(new PreviewBaseCurrencyChangeDto(), {
      target: 'USDT',
      pivotCurrency: 'USD',
    });

    expect(await validate(dto)).toEqual([]);
  });
});
