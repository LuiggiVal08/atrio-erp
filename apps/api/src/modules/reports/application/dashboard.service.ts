import { Injectable, Inject } from '@nestjs/common';
import { Prisma } from '@prisma/client';

import { PrismaService } from '@/infrastructure/database/prisma.service';

import { IReportsRepository, REPORTS_REPOSITORY } from '../domain/report.repository.interface';

@Injectable()
export class DashboardService {
  constructor(
    private readonly prisma: PrismaService,
    @Inject(REPORTS_REPOSITORY)
    private readonly repo: IReportsRepository,
  ) {}

  async getSummary(tenantId: string): Promise<Record<string, any>> {
    const now = new Date();
    const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    const startOfMonth = new Date(now.getFullYear(), now.getMonth(), 1);
    const startOfPrevMonth = new Date(now.getFullYear(), now.getMonth() - 1, 1);

    const tenant = await this.prisma.tenant.findUnique({
      where: { id: tenantId },
      select: { enabledModules: true },
    });
    const enabled = new Set(tenant?.enabledModules ?? []);
    const prisma = this.prisma;
    const tid = tenantId;

    const querySales = async () => {
      if (!enabled.has('sales')) {
        return {
          todaySales: 0,
          monthSales: 0,
          prevMonthSales: 0,
          pendingOrders: 0,
          monthInvoiceCount: 0,
          todayOrderCount: 0,
        };
      }
      const [todayRes, monthRes, prevRes, pending, monthInvoiceCount, todayOrderCount] =
        await Promise.all([
          prisma.$queryRaw<{ total: number }[]>`
          SELECT COALESCE(SUM(grand_total * COALESCE(exchange_rate, 1)), 0) as total FROM documents
          WHERE tenant_id = ${tid}::uuid AND document_type = 'sales_invoice' AND status IN ('paid', 'posted')
          AND created_at >= ${startOfToday}::date
        `,
          prisma.$queryRaw<{ total: number }[]>`
          SELECT COALESCE(SUM(grand_total * COALESCE(exchange_rate, 1)), 0) as total FROM documents
          WHERE tenant_id = ${tid}::uuid AND document_type = 'sales_invoice' AND status IN ('paid', 'posted')
          AND created_at >= ${startOfMonth}
        `,
          prisma.$queryRaw<{ total: number }[]>`
          SELECT COALESCE(SUM(grand_total * COALESCE(exchange_rate, 1)), 0) as total FROM documents
          WHERE tenant_id = ${tid}::uuid AND document_type = 'sales_invoice' AND status IN ('paid', 'posted')
          AND created_at >= ${startOfPrevMonth} AND created_at < ${startOfMonth}
        `,
          prisma.document.count({
            where: { tenantId: tid, documentType: 'sales_invoice', status: 'pending_approval' },
          }),
          prisma.document.count({
            where: {
              tenantId: tid,
              documentType: 'sales_invoice',
              status: { in: ['paid', 'posted'] },
              createdAt: { gte: startOfMonth },
            },
          }),
          prisma.document.count({
            where: {
              tenantId: tid,
              documentType: 'sales_invoice',
              createdAt: { gte: startOfToday },
            },
          }),
        ]);
      return {
        todaySales: Number(todayRes[0]?.total ?? 0),
        monthSales: Number(monthRes[0]?.total ?? 0),
        prevMonthSales: Number(prevRes[0]?.total ?? 0),
        pendingOrders: pending,
        monthInvoiceCount,
        todayOrderCount,
      };
    };

    const queryClients = async () => {
      if (!enabled.has('client-vendor')) return { activeClients: 0 };
      const count = await prisma.client.count({ where: { tenantId: tid, isActive: true } });
      return { activeClients: count };
    };

    const queryInventory = async () => {
      if (!enabled.has('inventory')) return { lowStockProducts: 0, outOfStockProducts: 0 };
      const [lowStock, outOfStock] = await Promise.all([
        prisma.$queryRaw<{ count: number }[]>`
          SELECT COUNT(*) as count FROM reorder_points rp
          LEFT JOIN stock s ON s.product_id = rp.product_id AND s.warehouse_id = rp.warehouse_id
          WHERE rp.tenant_id = ${tid}::uuid AND rp.is_active = true
          AND COALESCE(s.quantity, 0) <= rp.min_quantity
        `,
        prisma.$queryRaw<{ count: number }[]>`
          SELECT COUNT(*) as count FROM stock s
          JOIN products p ON p.id = s.product_id
          WHERE p.tenant_id = ${tid}::uuid AND p.is_active = true
          AND s.quantity = 0
        `,
      ]);
      return {
        lowStockProducts: Number(lowStock[0]?.count ?? 0),
        outOfStockProducts: Number(outOfStock[0]?.count ?? 0),
      };
    };

    const queryCash = async () => {
      if (!enabled.has('cash-payments')) return { todayCashMovements: 0 };
      const result = await prisma.$queryRaw<{ count: number }[]>`
        SELECT COUNT(*) as count FROM cash_movements cm
        JOIN cash_registers cr ON cr.id = cm.register_id
        WHERE cr.tenant_id = ${tid}::uuid
        AND cm.created_at >= ${new Date(now.getFullYear(), now.getMonth(), now.getDate())}::date
      `;
      return { todayCashMovements: Number(result[0]?.count ?? 0) };
    };

    const [sales, clients, inventory, cash] = await Promise.all([
      querySales(),
      queryClients(),
      queryInventory(),
      queryCash(),
    ]);

    const salesChange =
      sales.prevMonthSales > 0
        ? ((sales.monthSales - sales.prevMonthSales) / sales.prevMonthSales) * 100
        : 0;

    return {
      todaySales: sales.todaySales,
      monthSales: sales.monthSales,
      monthSalesPrev: sales.prevMonthSales,
      salesChange: Math.round(salesChange * 100) / 100,
      activeClients: clients.activeClients,
      lowStockProducts: inventory.lowStockProducts,
      todayCashMovements: cash.todayCashMovements,
      pendingOrders: sales.pendingOrders,
      ticketAverage:
        sales.monthInvoiceCount > 0
          ? Math.round((sales.monthSales / sales.monthInvoiceCount) * 100) / 100
          : 0,
      todayOrderCount: sales.todayOrderCount,
      outOfStockProducts: inventory.outOfStockProducts,
    };
  }

  async getSalesTrend(
    tenantId: string,
    dateFrom: Date,
    dateTo: Date,
  ): Promise<{ date: string; total: number }[]> {
    const from = new Date(dateFrom);
    from.setHours(0, 0, 0, 0);
    const to = new Date(dateTo);
    to.setHours(23, 59, 59, 999);

    const result = await this.prisma.$queryRaw<{ date: string; total: number }[]>`
      SELECT TO_CHAR(DATE_TRUNC('month', d.created_at), 'YYYY-MM-DD') as date,
             COALESCE(SUM(d.grand_total * COALESCE(d.exchange_rate, 1)), 0) as total
      FROM documents d
      WHERE d.tenant_id = ${tenantId}::uuid AND d.document_type = 'sales_invoice' AND d.status IN ('paid', 'posted')
      AND d.created_at >= ${from} AND d.created_at <= ${to}
      GROUP BY DATE_TRUNC('month', d.created_at) ORDER BY DATE_TRUNC('month', d.created_at) ASC
    `;
    return result.map((r) => ({ date: String(r.date), total: Number(r.total) }));
  }

  async getTopProducts(
    tenantId: string,
    limit: number,
    order: 'asc' | 'desc' = 'desc',
  ): Promise<{ product: string; quantity: number; total: number }[]> {
    const direction = order === 'asc' ? Prisma.sql`ASC` : Prisma.sql`DESC`;
    const result = await this.prisma.$queryRaw<
      { product: string; quantity: number; total: number }[]
    >`
      SELECT p.name as product, SUM(dl.quantity) as quantity,
             SUM(dl.line_total * COALESCE(d.exchange_rate, 1)) as total
      FROM document_lines dl
      JOIN documents d ON d.id = dl.document_id
      JOIN products p ON p.id = dl.product_id
      WHERE d.tenant_id = ${tenantId}::uuid AND d.document_type = 'sales_invoice' AND d.status IN ('paid', 'posted')
      GROUP BY p.name ORDER BY total ${direction} LIMIT ${limit}
    `;
    return result.map((r) => ({
      product: r.product,
      quantity: Number(r.quantity),
      total: Number(r.total),
    }));
  }

  async getHotProducts(
    tenantId: string,
    limit: number,
  ): Promise<
    {
      productId: string;
      product: string;
      sku: string;
      soldLast30Days: number;
      currentStock: number;
      dailyVelocity: number;
      daysOfStock: number | null;
      belowMinStock: boolean;
    }[]
  > {
    const rows = await this.prisma.$queryRaw<
      {
        id: string;
        name: string;
        sku: string;
        sold: number;
        stock: number;
        min_stock: number;
      }[]
    >`
      WITH product_sales AS (
        SELECT dl.product_id AS product_id, SUM(dl.quantity) AS sold
        FROM document_lines dl
        JOIN documents d ON d.id = dl.document_id
        WHERE d.tenant_id = ${tenantId}::uuid
          AND d.document_type = 'sales_invoice'
          AND d.status IN ('paid', 'posted')
          AND d.created_at >= NOW() - INTERVAL '30 days'
          AND dl.product_id IS NOT NULL
        GROUP BY dl.product_id
      ),
      product_stock AS (
        SELECT s.product_id AS product_id, SUM(s.quantity) AS stock
        FROM stock s
        JOIN products p ON p.id = s.product_id
        WHERE p.tenant_id = ${tenantId}::uuid
        GROUP BY s.product_id
      )
      SELECT p.id, p.name, p.sku, p.min_stock,
             COALESCE(ps.sold, 0) AS sold,
             COALESCE(st.stock, 0) AS stock
      FROM products p
      LEFT JOIN product_sales ps ON ps.product_id = p.id
      LEFT JOIN product_stock st ON st.product_id = p.id
      WHERE p.tenant_id = ${tenantId}::uuid
        AND p.is_active = true
        AND p.deleted_at IS NULL
        AND p.is_service = false
        AND COALESCE(ps.sold, 0) > 0
      ORDER BY (COALESCE(ps.sold, 0) / GREATEST(COALESCE(st.stock, 0), 1)) DESC, ps.sold DESC
      LIMIT ${limit}
    `;

    return rows.map((row) => {
      const soldLast30Days = Number(row.sold);
      const currentStock = Number(row.stock);
      const dailyVelocity = Math.round((soldLast30Days / 30) * 100) / 100;
      const daysOfStock =
        dailyVelocity > 0 ? Math.round((currentStock / dailyVelocity) * 10) / 10 : null;
      return {
        productId: row.id,
        product: row.name,
        sku: row.sku,
        soldLast30Days,
        currentStock,
        dailyVelocity,
        daysOfStock,
        belowMinStock: currentStock <= Number(row.min_stock),
      };
    });
  }

  async getFinancialSummary(
    tenantId: string,
    dateFrom: Date,
    dateTo: Date,
  ): Promise<{
    period: { from: string; to: string };
    income: number;
    expenses: number;
    balance: number;
    breakdown: {
      salesIncome: number;
      purchaseExpenses: number;
      pettyCashExpenses: number;
    };
  }> {
    const from = new Date(dateFrom);
    const to = new Date(dateTo);
    to.setHours(23, 59, 59, 999);

    const [salesRows, purchaseRows, pettyCashRows] = await Promise.all([
      this.prisma.$queryRaw<{ total: number }[]>`
        SELECT COALESCE(SUM(grand_total * COALESCE(exchange_rate, 1)), 0) AS total
        FROM documents
        WHERE tenant_id = ${tenantId}::uuid
          AND document_type = 'sales_invoice'
          AND status IN ('paid', 'posted')
          AND created_at BETWEEN ${from} AND ${to}
      `,
      this.prisma.$queryRaw<{ total: number }[]>`
        SELECT COALESCE(SUM(grand_total * COALESCE(exchange_rate, 1)), 0) AS total
        FROM documents
        WHERE tenant_id = ${tenantId}::uuid
          AND document_type = 'purchase_invoice'
          AND status IN ('paid', 'posted', 'approved')
          AND created_at BETWEEN ${from} AND ${to}
      `,
      this.prisma.$queryRaw<{ total: number }[]>`
        SELECT COALESCE(SUM(cm.base_amount), 0) AS total
        FROM cash_movements cm
        JOIN cash_registers cr ON cr.id = cm.register_id
        WHERE cr.tenant_id = ${tenantId}::uuid
          AND cm.type = 'out'
          AND cm.movement_type = 'PETTY_CASH_EXPENSE'
          AND cm.created_at BETWEEN ${from} AND ${to}
      `,
    ]);

    const round2 = (value: number) => Math.round((value + Number.EPSILON) * 100) / 100;
    const salesIncome = round2(Number(salesRows[0]?.total ?? 0));
    const purchaseExpenses = round2(Number(purchaseRows[0]?.total ?? 0));
    const pettyCashExpenses = round2(Number(pettyCashRows[0]?.total ?? 0));
    const expenses = round2(purchaseExpenses + pettyCashExpenses);

    return {
      period: { from: from.toISOString().slice(0, 10), to: to.toISOString().slice(0, 10) },
      income: salesIncome,
      expenses,
      balance: round2(salesIncome - expenses),
      breakdown: { salesIncome, purchaseExpenses, pettyCashExpenses },
    };
  }

  async getLowStock(
    tenantId: string,
  ): Promise<{ product: string; sku: string; warehouse: string; quantity: number }[]> {
    const result = await this.prisma.$queryRaw<
      { product: string; sku: string; warehouse: string; quantity: number }[]
    >`
      SELECT p.name as product, p.sku, w.name as warehouse, COALESCE(s.quantity, 0) as quantity
      FROM reorder_points rp
      JOIN products p ON p.id = rp.product_id
      JOIN warehouses w ON w.id = rp.warehouse_id
      LEFT JOIN stock s ON s.product_id = rp.product_id AND s.warehouse_id = rp.warehouse_id
      WHERE rp.tenant_id = ${tenantId}::uuid AND rp.is_active = true
      AND COALESCE(s.quantity, 0) <= rp.min_quantity
      ORDER BY COALESCE(s.quantity, 0) ASC
    `;
    return result.map((r) => ({
      product: r.product,
      sku: r.sku,
      warehouse: r.warehouse,
      quantity: Number(r.quantity),
    }));
  }
}
