import { Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '@/infrastructure/database/prisma.service';
import { PartnerService } from '@/core/business-partners/application/partner.service';

export interface ClientInsights {
  summary: {
    totalOrders: number;
    totalSpent: number;
    averageTicket: number;
    firstPurchaseAt: string | null;
    lastPurchaseAt: string | null;
    daysSinceLastPurchase: number | null;
    purchaseFrequencyPerMonth: number;
    interactions: number;
    lastInteractionAt: string | null;
  };
  preferences: {
    categories: { name: string; quantity: number }[];
    brands: { name: string; quantity: number }[];
  };
  recentOrders: {
    id: string;
    documentNumber: string;
    date: string;
    total: number;
    currency: string;
    status: string;
  }[];
  topProducts: {
    product: string;
    sku: string;
    quantity: number;
    total: number;
  }[];
  campaigns: {
    available: boolean;
    total: number;
  };
}

@Injectable()
export class ClientInsightsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly partnerService: PartnerService,
  ) {}

  async getInsights(tenantId: string, clientId: string): Promise<ClientInsights> {
    const partnerId = await this.partnerService.resolvePartnerId('client', clientId);
    const partner = await this.prisma.partner.findFirst({
      where: { id: partnerId, tenantId, deletedAt: null },
      select: { id: true },
    });
    if (!partner) throw new NotFoundException('Client not found');

    const round2 = (value: number) => Math.round((value + Number.EPSILON) * 100) / 100;

    const [summaryRows, interactionRows, categoryRows, brandRows, orderRows, productRows] =
      await Promise.all([
        this.prisma.$queryRaw<
          {
            total_orders: bigint;
            total_spent: number;
            first_purchase: Date | null;
            last_purchase: Date | null;
          }[]
        >`
          SELECT COUNT(*) AS total_orders,
                 COALESCE(SUM(d.grand_total * COALESCE(d.exchange_rate, 1)), 0) AS total_spent,
                 MIN(d.created_at) AS first_purchase,
                 MAX(d.created_at) AS last_purchase
          FROM sales_invoices si
          JOIN documents d ON d.id = si.document_id
          WHERE si.tenant_id = ${tenantId}::uuid
            AND (si.client_id = ${clientId}::uuid OR si.client_id = ${partnerId}::uuid)
            AND d.status <> 'cancelled'
        `,
        this.prisma.$queryRaw<{ count: bigint; last_event: Date | null }[]>`
          SELECT COUNT(*) AS count, MAX(occurred_at) AS last_event
          FROM partner_events
          WHERE partner_id = ${partnerId}::uuid
        `,
        this.prisma.$queryRaw<{ name: string; quantity: number }[]>`
          SELECT pc.name AS name, SUM(dl.quantity) AS quantity
          FROM sales_invoices si
          JOIN documents d ON d.id = si.document_id
          JOIN document_lines dl ON dl.document_id = d.id
          JOIN products p ON p.id = dl.product_id
          JOIN product_categories pc ON pc.id = p.category_id
          WHERE si.tenant_id = ${tenantId}::uuid
            AND (si.client_id = ${clientId}::uuid OR si.client_id = ${partnerId}::uuid)
            AND d.status <> 'cancelled'
          GROUP BY pc.name
          ORDER BY quantity DESC
          LIMIT 5
        `,
        this.prisma.$queryRaw<{ name: string; quantity: number }[]>`
          SELECT pb.name AS name, SUM(dl.quantity) AS quantity
          FROM sales_invoices si
          JOIN documents d ON d.id = si.document_id
          JOIN document_lines dl ON dl.document_id = d.id
          JOIN products p ON p.id = dl.product_id
          JOIN product_brands pb ON pb.id = p.brand_id
          WHERE si.tenant_id = ${tenantId}::uuid
            AND (si.client_id = ${clientId}::uuid OR si.client_id = ${partnerId}::uuid)
            AND d.status <> 'cancelled'
          GROUP BY pb.name
          ORDER BY quantity DESC
          LIMIT 5
        `,
        this.prisma.$queryRaw<
          {
            id: string;
            document_number: string;
            created_at: Date;
            grand_total: number;
            currency: string;
            status: string;
          }[]
        >`
          SELECT si.id, d.document_number, d.created_at, d.grand_total, d.currency, d.status
          FROM sales_invoices si
          JOIN documents d ON d.id = si.document_id
          WHERE si.tenant_id = ${tenantId}::uuid
            AND (si.client_id = ${clientId}::uuid OR si.client_id = ${partnerId}::uuid)
          ORDER BY d.created_at DESC
          LIMIT 10
        `,
        this.prisma.$queryRaw<
          { product: string; sku: string; quantity: number; total: number }[]
        >`
          SELECT COALESCE(p.name, dl.description) AS product,
                 COALESCE(p.sku, '') AS sku,
                 SUM(dl.quantity) AS quantity,
                 SUM(dl.line_total * COALESCE(d.exchange_rate, 1)) AS total
          FROM sales_invoices si
          JOIN documents d ON d.id = si.document_id
          JOIN document_lines dl ON dl.document_id = d.id
          LEFT JOIN products p ON p.id = dl.product_id
          WHERE si.tenant_id = ${tenantId}::uuid
            AND (si.client_id = ${clientId}::uuid OR si.client_id = ${partnerId}::uuid)
            AND d.status <> 'cancelled'
          GROUP BY COALESCE(p.name, dl.description), COALESCE(p.sku, '')
          ORDER BY quantity DESC
          LIMIT 8
        `,
      ]);

    const summary = summaryRows[0];
    const totalOrders = Number(summary?.total_orders ?? 0);
    const totalSpent = round2(Number(summary?.total_spent ?? 0));
    const firstPurchase = summary?.first_purchase ? new Date(summary.first_purchase) : null;
    const lastPurchase = summary?.last_purchase ? new Date(summary.last_purchase) : null;
    const now = new Date();

    const daysSinceLastPurchase = lastPurchase
      ? Math.max(0, Math.floor((now.getTime() - lastPurchase.getTime()) / 86_400_000))
      : null;

    const monthsActive = firstPurchase
      ? Math.max(1, (now.getTime() - firstPurchase.getTime()) / (30 * 86_400_000))
      : 1;
    const purchaseFrequencyPerMonth =
      totalOrders > 0 ? Math.round((totalOrders / monthsActive) * 100) / 100 : 0;
    const averageTicket = totalOrders > 0 ? round2(totalSpent / totalOrders) : 0;

    const interactions = Number(interactionRows[0]?.count ?? 0);
    const lastInteraction = interactionRows[0]?.last_event
      ? new Date(interactionRows[0].last_event)
      : null;

    return {
      summary: {
        totalOrders,
        totalSpent,
        averageTicket,
        firstPurchaseAt: firstPurchase?.toISOString() ?? null,
        lastPurchaseAt: lastPurchase?.toISOString() ?? null,
        daysSinceLastPurchase,
        purchaseFrequencyPerMonth,
        interactions,
        lastInteractionAt: lastInteraction?.toISOString() ?? null,
      },
      preferences: {
        categories: categoryRows.map((row) => ({
          name: row.name,
          quantity: Number(row.quantity),
        })),
        brands: brandRows.map((row) => ({
          name: row.name,
          quantity: Number(row.quantity),
        })),
      },
      recentOrders: orderRows.map((row) => ({
        id: row.id,
        documentNumber: row.document_number,
        date: new Date(row.created_at).toISOString(),
        total: Number(row.grand_total),
        currency: row.currency,
        status: row.status,
      })),
      topProducts: productRows.map((row) => ({
        product: row.product,
        sku: row.sku,
        quantity: Number(row.quantity),
        total: Number(row.total),
      })),
      campaigns: {
        available: false,
        total: 0,
      },
    };
  }
}
