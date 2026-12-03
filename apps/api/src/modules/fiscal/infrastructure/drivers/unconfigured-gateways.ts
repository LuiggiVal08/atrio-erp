import type { DianSubmissionResponse } from './co-dian.fiscal-driver';
import type { VePrinterResponse } from './ve-printer.fiscal-driver';

export class UnconfiguredVePrintGateway {
  async print(): Promise<VePrinterResponse> {
    throw new Error('VE fiscal printer gateway is not configured');
  }
}

export class UnconfiguredDianGateway {
  async submit(): Promise<DianSubmissionResponse> {
    throw new Error('DIAN gateway is not configured');
  }
}
