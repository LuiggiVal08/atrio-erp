import { Injectable } from '@nestjs/common';
import {
  Prisma,
  type Service as ServiceRow,
  type ServiceBill as ServiceBillRow,
} from '@prisma/client';

import { PrismaService } from '@/infrastructure/database/prisma.service';

import type { ServiceBillData, ServiceBillStatus, ServiceData } from '../domain/service.entity';
import {
  SERVICES_REPOSITORY,
  type BillPaymentPatch,
  type CreateBillInput,
  type CreateServiceInput,
  type ListBillsFilter,
  type ServicesRepository,
  type UpdateServiceInput,
} from '../domain/services.repository.interface';

type DbClient = PrismaService | Prisma.TransactionClient;

@Injectable()
export class PrismaServicesRepository implements ServicesRepository {
  constructor(private readonly prisma: PrismaService) {}

  async createService(
    data: CreateServiceInput,
    tx?: Prisma.TransactionClient,
  ): Promise<ServiceData> {
    const db = tx ?? this.prisma;
    return mapService(await db.service.create({ data }));
  }

  async listServices(tenantId: string, branchId?: string): Promise<ServiceData[]> {
    const rows = await this.prisma.service.findMany({
      where: { tenantId, deletedAt: null, ...(branchId ? { branchId } : {}) },
      orderBy: { name: 'asc' },
    });
    return rows.map(mapService);
  }

  async findService(
    id: string,
    tenantId: string,
    tx?: Prisma.TransactionClient,
  ): Promise<ServiceData | null> {
    const db: DbClient = tx ?? this.prisma;
    const row = await db.service.findFirst({ where: { id, tenantId, deletedAt: null } });
    return row ? mapService(row) : null;
  }

  async updateService(
    id: string,
    tenantId: string,
    data: UpdateServiceInput,
  ): Promise<ServiceData> {
    const row = await this.prisma.service.update({
      where: { id },
      data: { ...data, ...(data.branchId === undefined ? {} : { branchId: data.branchId }) },
    });
    if (row.tenantId !== tenantId) throw new Error('Service not found for tenant');
    return mapService(row);
  }

  async softDeleteService(id: string, tenantId: string): Promise<ServiceData> {
    const current = await this.findService(id, tenantId);
    if (!current) throw new Error('Service not found');
    return mapService(
      await this.prisma.service.update({
        where: { id },
        data: { deletedAt: new Date(), isActive: false },
      }),
    );
  }

  async createBill(data: CreateBillInput, tx?: Prisma.TransactionClient): Promise<ServiceBillData> {
    const { currency, ...rest } = data;
    if (!currency) throw new Error('Currency is required to create a service bill');
    const db = tx ?? this.prisma;
    return mapBill(await db.serviceBill.create({ data: { ...rest, currency } }));
  }

  async listBills(tenantId: string, filters: ListBillsFilter = {}): Promise<ServiceBillData[]> {
    const rows = await this.prisma.serviceBill.findMany({
      where: {
        tenantId,
        ...(filters.branchId ? { branchId: filters.branchId } : {}),
        ...(filters.serviceId ? { serviceId: filters.serviceId } : {}),
        ...(filters.status && filters.status !== 'OVERDUE'
          ? { status: filters.status }
          : filters.status === 'OVERDUE'
            ? { status: 'PENDING' }
            : {}),
      },
      orderBy: [{ dueDate: 'asc' }, { createdAt: 'desc' }],
    });
    return rows
      .map(mapBill)
      .filter(
        (bill) =>
          filters.status !== 'OVERDUE' || (bill.dueDate?.getTime() ?? Infinity) < Date.now(),
      );
  }

  async findBill(
    id: string,
    tenantId: string,
    tx?: Prisma.TransactionClient,
  ): Promise<ServiceBillData | null> {
    const db: DbClient = tx ?? this.prisma;
    const row = await db.serviceBill.findFirst({ where: { id, tenantId } });
    return row ? mapBill(row) : null;
  }

  async updateBill(
    id: string,
    tenantId: string,
    expectedStatus: ServiceBillStatus,
    patch: BillPaymentPatch,
    tx: Prisma.TransactionClient,
  ): Promise<ServiceBillData | null> {
    const result = await tx.serviceBill.updateMany({
      where: { id, tenantId, status: expectedStatus },
      data: patch,
    });
    if (result.count !== 1) return null;
    return this.findBill(id, tenantId, tx);
  }

  static readonly injectionToken = SERVICES_REPOSITORY;
}

function mapService(row: ServiceRow): ServiceData {
  return {
    id: row.id,
    tenantId: row.tenantId,
    name: row.name,
    branchId: row.branchId,
    partnerId: row.partnerId,
    currency: row.currency,
    periodicity: row.periodicity,
    defaultAmount: Number(row.defaultAmount),
    isActive: row.isActive,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
    deletedAt: row.deletedAt,
  };
}

function mapBill(row: ServiceBillRow): ServiceBillData {
  return {
    id: row.id,
    tenantId: row.tenantId,
    serviceId: row.serviceId,
    branchId: row.branchId,
    partnerId: row.partnerId,
    period: row.period,
    amount: Number(row.amount),
    currency: row.currency,
    dueDate: row.dueDate,
    paidAmount: Number(row.paidAmount),
    igtfAmount: Number(row.igtfAmount),
    status: row.status as ServiceBillStatus,
    paidAt: row.paidAt,
    notes: row.notes,
    createdById: row.createdById,
    updatedById: row.updatedById,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  };
}
