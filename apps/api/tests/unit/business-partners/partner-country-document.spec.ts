import { BadRequestException } from '@nestjs/common';

import { PartnerService } from '../../../src/core/business-partners/application/partner.service';

describe('PartnerService country document validation', () => {
  let prisma: any;
  let repo: any;
  let service: PartnerService;

  beforeEach(() => {
    prisma = {
      countryDocumentType: {
        findFirst: jest.fn().mockResolvedValue({
          country: 'VE',
          type: 'RIF',
          validationRegex: '^[VEJGP]\\d{9}$',
        }),
      },
    };
    repo = {
      create: jest.fn(async (data) => ({ id: 'partner-1', ...data })),
      findById: jest.fn(async () => ({ id: 'partner-1', tenantId: 't1' })),
      update: jest.fn(async (id, data) => ({ id, ...data })),
    };
    service = new PartnerService(prisma, repo);
  });

  const taxId = { value: 'J-12345678-9', country: 'VE', type: 'RIF' };
  const base = {
    tenantId: 't1',
    type: 'COMPANY' as const,
    legalName: 'Acme',
    createdById: 'user-1',
    updatedById: 'user-1',
  };

  it('accepts a formatted tax id that matches the country document regex', async () => {
    const result = await service.createPartner({ ...base, taxId });
    expect(result).toMatchObject({ id: 'partner-1', taxId });
    expect(repo.create).toHaveBeenCalled();
  });

  it('rejects a tax id that does not match the country document regex', async () => {
    await expect(
      service.createPartner({
        ...base,
        taxId: { ...taxId, value: 'J-123-9' },
      }),
    ).rejects.toThrow(BadRequestException);
    expect(repo.create).not.toHaveBeenCalled();
  });

  it('rejects document types without a country configuration', async () => {
    prisma.countryDocumentType.findFirst.mockResolvedValue(null);
    await expect(
      service.createPartner({
        ...base,
        taxId: { ...taxId, country: 'XX' },
      }),
    ).rejects.toThrow('Unsupported document type');
  });
});
