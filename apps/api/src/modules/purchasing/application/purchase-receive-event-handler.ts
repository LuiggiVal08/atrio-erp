import { Injectable } from '@nestjs/common';
import { OnEvent } from '@nestjs/event-emitter';

@Injectable()
export class PurchaseReceiveEventHandler {
  @OnEvent('document.received')
  async handleDocumentReceived(_payload: {
    eventType: string;
    tenantId: string;
    documentId: string;
    documentType: string;
    metadata?: any;
  }) {
    // Stock is adjusted transactionally by PrismaPurchasingRepository.receiveOrder.
    // This handler is reserved for future purchase-specific logic (e.g., vendor payment)
  }
}
