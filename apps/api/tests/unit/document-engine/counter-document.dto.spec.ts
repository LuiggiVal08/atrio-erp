import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';

import { CreateCounterDocumentLineDto } from '../../../src/modules/document-engine/infrastructure/dto/transition-document.dto';

describe('CreateCounterDocumentLineDto', () => {
  it('accepts negative unit prices for credit notes', async () => {
    const dto = plainToInstance(CreateCounterDocumentLineDto, {
      description: 'Correction',
      quantity: 1,
      unitPrice: -50,
      taxRate: 0,
    });

    expect(await validate(dto)).toEqual([]);
  });
});
