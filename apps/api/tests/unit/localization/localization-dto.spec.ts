import { validate } from 'class-validator';

import {
  PreviewBaseCurrencyChangeDto,
  UpdateTaxDto,
} from '../../../src/modules/localization/infrastructure/dto/localization.dto';

describe('Localization DTOs (unit)', () => {
  it('accepts four-letter currency codes for base change preview', async () => {
    const dto = Object.assign(new PreviewBaseCurrencyChangeDto(), {
      target: 'USDT',
      pivotCurrency: 'USD',
    });

    expect(await validate(dto)).toEqual([]);
  });

  it('accepts partial tax updates including clearing optional codes with null or empty strings', async () => {
    const dto = Object.assign(new UpdateTaxDto(), {
      name: 'IVA Reducido',
      rate: 8,
      type: 'VAT',
      country: 'VE',
      code: null,
      localCode: '',
      isActive: false,
    });

    expect(await validate(dto)).toEqual([]);
  });
});
