import {
  Injectable,
  Inject,
  NotFoundException,
  BadRequestException,
  ConflictException,
  Optional,
} from '@nestjs/common';

import { PrismaService } from '@/infrastructure/database/prisma.service';
import { assertPriceMargin } from '@/modules/inventory/domain/price-margin';

import { CustomerSnapshot } from '../domain/customer-snapshot.vo';
import { SalesOrder } from '../domain/sales-order.entity';
import type { SalesRepository, CreateOrderLineData } from '../domain/sales.repository.interface';

@Injectable()
export class SalesOrderService {
  constructor(
    @Inject('SalesRepository') private readonly repo: SalesRepository,
    @Optional() private readonly prisma?: PrismaService,
  ) {}

  async create(data: {
    tenantId: string;
    documentId?: string;
    clientId: string;
    subtotal: number;
    taxAmount: number;
    total: number;
    currency: string;
    notes?: string;
  }) {
    if (data.total < 0) throw new BadRequestException('Total must be >= 0');
    return this.repo.createOrder({
      tenantId: data.tenantId,
      documentId: data.documentId ?? null,
      clientId: data.clientId,
      customerSnapshot: new CustomerSnapshot(
        data.clientId,
        'Legacy Client',
        null,
        null,
        null,
        null,
      ),
      currency: data.currency,
      notes: data.notes ?? null,
      type: 'order',
    });
  }

  async findAll(tenantId: string) {
    return this.repo.findOrdersByTenant(tenantId);
  }

  async findById(id: string) {
    const order = await this.repo.findOrderById(id);
    if (!order) throw new NotFoundException('Sales order not found');
    return order;
  }

  async addLine(
    id: string,
    data: CreateOrderLineData & {
      minMarginPercent?: number | null;
      priceOverrideReason?: string | null;
      approvedByUserId?: string | null;
    },
  ) {
    const order = await this.findById(id);
    if (!this.prisma) throw new BadRequestException('Product pricing context is unavailable');

    const product = await this.prisma.product.findFirst({
      where: { id: data.productId, tenantId: order.tenantId, deletedAt: null },
      select: {
        name: true,
        sku: true,
        costPrice: true,
        minMarginPercent: true,
        category: { select: { minMarginPercent: true } },
      },
    });
    if (!product) throw new NotFoundException('Product not found');

    const costPrice = Number(product.costPrice ?? 0);
    const minMarginPercent =
      data.minMarginPercent ??
      (product.minMarginPercent != null ? Number(product.minMarginPercent) : null) ??
      (product.category?.minMarginPercent != null
        ? Number(product.category.minMarginPercent)
        : null) ??
      null;
    assertPriceMargin({
      unitPrice: data.unitPrice,
      costPrice,
      minMarginPercent,
      overrideReason: data.priceOverrideReason ?? null,
      approvedByUserId: data.approvedByUserId ?? null,
    });

    return this.repo.addLine(
      id,
      {
        ...data,
        productName: product.name,
        productSku: product.sku,
        costSnapshot: costPrice,
        minMarginPercent: minMarginPercent != null ? Number(minMarginPercent) : null,
        priceOverrideReason: data.priceOverrideReason ?? null,
        approvedByUserId: data.approvedByUserId ?? null,
        marginCheckPassed: true,
      },
      (order.lines?.length ?? 0) + 1,
    );
  }

  async update(
    id: string,
    data: {
      clientId?: string;
      subtotal?: number;
      taxAmount?: number;
      total?: number;
      currency?: string;
      notes?: string;
    },
  ) {
    const order = await this.repo.findOrderById(id);
    if (!order) throw new NotFoundException('Sales order not found');
    if (data.total !== undefined && data.total < 0)
      throw new BadRequestException('Total must be >= 0');
    return this.repo.updateOrder(id, {
      clientId: data.clientId,
      notes: data.notes ?? null,
    });
  }

  async delete(id: string, tenantId?: string): Promise<void> {
    const order = (await this.repo.findOrderById(id, tenantId)) as SalesOrder | null;
    if (!order) throw new NotFoundException('Sales order not found');
    // Guard: reject deletion if order has associated document that may be fiscally posted
    if (order.documentId) {
      throw new ConflictException(
        'No se puede eliminar una orden con documento fiscal asociado. Emita una nota de crédito o débito en su lugar.',
      );
    }
    if (tenantId) {
      await this.repo.deleteOrder(id, tenantId);
    } else {
      await this.repo.deleteOrder(id);
    }
  }

  async updateStatus(id: string, status: string) {
    const order = await this.repo.findOrderById(id);
    if (!order) throw new NotFoundException('Sales order not found');
    return this.repo.updateOrderStatus(id, status);
  }
}
