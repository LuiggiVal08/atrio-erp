import {
  Inject,
  Injectable,
  NotFoundException,
  UnprocessableEntityException,
} from '@nestjs/common';

import { InvoiceScan } from '../domain/invoice-scan.entity';
import {
  INVOICE_SCANS_REPOSITORY,
  InvoiceScanRepository,
} from '../domain/invoice-scan.repository.interface';

@Injectable()
export class DiscardInvoiceScanUseCase {
  constructor(
    @Inject(INVOICE_SCANS_REPOSITORY)
    private readonly scans: InvoiceScanRepository,
  ) {}

  async execute(tenantId: string, scanId: string): Promise<InvoiceScan> {
    const scan = await this.scans.findById(tenantId, scanId);
    if (!scan) {
      throw new NotFoundException('Invoice scan not found');
    }
    if (!scan.canDiscard()) {
      throw new UnprocessableEntityException(
        `Invoice scan cannot be discarded from status ${scan.data.status}`,
      );
    }
    return this.scans.update(tenantId, scanId, { status: 'DISCARDED' });
  }
}
