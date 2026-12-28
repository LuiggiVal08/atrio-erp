import { Injectable, Logger } from '@nestjs/common';
import * as promClient from 'prom-client';

@Injectable()
export class BusinessMetricsService {
  private readonly logger = new Logger(BusinessMetricsService.name);
  private readonly checkoutDuration: promClient.Histogram;
  private readonly paymentDuration: promClient.Histogram;
  private readonly paymentsTotal: promClient.Counter;
  private readonly paymentErrors: promClient.Counter;
  private readonly stockConflicts: promClient.Counter;
  private readonly aiAssistantRequests: promClient.Counter;
  private readonly aiAssistantDuration: promClient.Histogram;
  private readonly aiProviderTokensTotal: promClient.Counter;
  private readonly aiGovernanceRejectionsTotal: promClient.Counter;

  constructor() {
    const labelNames = ['tenant_id'] as const;

    this.checkoutDuration = new promClient.Histogram({
      name: 'pos_checkout_duration_seconds',
      help: 'Checkout duration in seconds',
      labelNames,
      buckets: [0.1, 0.3, 0.5, 1, 2, 5],
    });

    this.paymentDuration = new promClient.Histogram({
      name: 'pos_payment_duration_seconds',
      help: 'Payment duration in seconds',
      labelNames,
      buckets: [0.1, 0.3, 0.5, 1, 2, 5],
    });

    this.paymentsTotal = new promClient.Counter({
      name: 'pos_payments_total',
      help: 'Total number of POS payments',
      labelNames: [...labelNames, 'status'],
    });

    this.paymentErrors = new promClient.Counter({
      name: 'pos_payment_errors_total',
      help: 'POS payment errors by type',
      labelNames: [...labelNames, 'error_type'],
    });

    this.stockConflicts = new promClient.Counter({
      name: 'pos_stock_conflicts_total',
      help: 'Stock race conditions detected during payment',
      labelNames,
    });

    this.aiAssistantRequests = new promClient.Counter({
      name: 'ai_assistant_requests_total',
      help: 'Total number of scoped AI assistant requests',
      labelNames: [...labelNames, 'assistant', 'status'],
    });

    this.aiAssistantDuration = new promClient.Histogram({
      name: 'ai_assistant_duration_seconds',
      help: 'Scoped AI assistant request duration in seconds',
      labelNames: [...labelNames, 'assistant'],
      buckets: [0.1, 0.3, 0.5, 1, 2, 5, 10],
    });

    this.aiProviderTokensTotal = new promClient.Counter({
      name: 'ai_provider_tokens_total',
      help: 'AI provider tokens consumed',
      labelNames: ['tenant_id', 'type'],
    });

    this.aiGovernanceRejectionsTotal = new promClient.Counter({
      name: 'ai_governance_rejections_total',
      help: 'AI governance rejections',
      labelNames: ['tenant_id', 'reason'],
    });
  }

  observeCheckout(tenantId: string, durationMs: number): void {
    this.checkoutDuration.labels(tenantId).observe(durationMs / 1000);
  }

  observePayment(tenantId: string, durationMs: number): void {
    this.paymentDuration.labels(tenantId).observe(durationMs / 1000);
  }

  incrementPaymentsTotal(tenantId: string, status: string): void {
    this.paymentsTotal.labels(tenantId, status).inc();
  }

  incrementPaymentError(tenantId: string, errorType: string): void {
    this.paymentErrors.labels(tenantId, errorType).inc();
  }

  incrementStockConflict(tenantId: string): void {
    this.stockConflicts.labels(tenantId).inc();
  }

  observeAIAssistant(
    tenantId: string,
    assistant: string,
    durationMs: number,
    status: 'success' | 'error',
  ): void {
    this.aiAssistantRequests.labels(tenantId, assistant, status).inc();
    this.aiAssistantDuration.labels(tenantId, assistant).observe(durationMs / 1000);
  }

  observeAITokens(
    tenantId: string,
    usage?: { promptTokens?: number; completionTokens?: number; totalTokens?: number },
  ): void {
    const tid = tenantId || '__platform__';
    if (
      usage?.promptTokens !== undefined &&
      Number.isFinite(usage.promptTokens) &&
      usage.promptTokens >= 0
    ) {
      this.aiProviderTokensTotal.labels(tid, 'prompt').inc(usage.promptTokens);
    }
    if (
      usage?.completionTokens !== undefined &&
      Number.isFinite(usage.completionTokens) &&
      usage.completionTokens >= 0
    ) {
      this.aiProviderTokensTotal.labels(tid, 'completion').inc(usage.completionTokens);
    }
  }

  incrementAIGovernanceRejection(tenantId: string, reason: 'disabled' | 'rate_limit'): void {
    const tid = tenantId || '__platform__';
    this.aiGovernanceRejectionsTotal.labels(tid, reason).inc();
  }

  getMetrics(): Promise<string> {
    return promClient.register.metrics();
  }
}
