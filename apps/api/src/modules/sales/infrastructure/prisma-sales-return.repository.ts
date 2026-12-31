import { Injectable, NotFoundException } from '@nestjs/common';

import { PrismaService } from '@/infrastructure/database/prisma.service';

import { SalesReturn } from '../domain/sales-return.entity';
import { SalesReturnRepository } from '../domain/sales-return.repository.interface';

@Injectable()
export class PrismaSalesReturnRepository implements SalesReturnRepository {
  constructor(private readonly prisma: PrismaService) {}

  async create(data: any): Promise<SalesReturn> {
    const r = await this.prisma.salesReturn.create({ data });
    return this.map(r);
  }

  async findByTenant(tenantId: string): Promise<SalesReturn[]> {
    const records = await this.prisma.salesReturn.findMany({
      where: { tenantId },
      orderBy: { createdAt: 'desc' },
    });
    return records.map((r) => this.map(r));
  }

  async findById(id: string, tenantId?: string): Promise<SalesReturn | null> {
    const where = tenantId ? { id, tenantId, deletedAt: null } : { id, deletedAt: null };
    const r = await this.prisma.salesReturn.findUnique({ where });
    if (!r) return null;
    return this.map(r);
  }

  async updateStatus(id: string, status: string, tenantId?: string): Promise<SalesReturn> {
    const where = tenantId ? { id, tenantId, deletedAt: null } : { id, deletedAt: null };
    try {
      const r = await this.prisma.salesReturn.update({ where, data: { status } });
      return this.map(r);
    } catch (error) {
      if ((error as any).code === 'P2025') {
        throw new NotFoundException('Sales return not found');
      }
      throw error;
    }
  }

  private map(r: any): SalesReturn {
    return new SalesReturn(
      r.id,
      r.tenantId,
      r.invoiceId,
      r.reason,
      Number(r.subtotal),
      Number(r.taxAmount),
      Number(r.total),
      r.status,
      r.returnedAt,
      r.createdAt,
      r.updatedAt,
      r.deletedAt,
      r.reasonCode,
      r.productCondition,
      r.destination,
      r.resolution,
      r.warehouseId,
      r.cashRegisterId,
      r.creditNoteId,
      r.userId,
      r.lines ?? [],
      r.refundedAt,
    );
  }

  async delete(id: string, tenantId?: string): Promise<void> {
    const where = tenantId ? { id, tenantId, deletedAt: null } : { id, deletedAt: null };
    await this.prisma.salesReturn.update({
      where,
      data: { deletedAt: new Date() },
    } as any);
  }
}
