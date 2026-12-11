import { Injectable } from '@nestjs/common';
import { OnEvent } from '@nestjs/event-emitter';

import { OperationalAlertsService } from './operational-alerts.service';

interface TenantEvent {
  tenantId?: string;
  documentId?: string;
}

@Injectable()
export class NotificationEventListener {
  constructor(private readonly alerts: OperationalAlertsService) {}

  @OnEvent('document.status-changed')
  async onDocumentStatusChanged(event: TenantEvent): Promise<void> {
    await this.sync(event);
  }

  @OnEvent('document.approved')
  async onDocumentApproved(event: TenantEvent): Promise<void> {
    await this.sync(event);
  }

  @OnEvent('document.received')
  async onDocumentReceived(event: TenantEvent): Promise<void> {
    await this.sync(event);
  }

  private async sync(event: TenantEvent): Promise<void> {
    if (!event?.tenantId) return;
    await this.alerts.sync(event.tenantId);
  }
}
