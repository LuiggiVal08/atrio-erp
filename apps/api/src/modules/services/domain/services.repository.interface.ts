import type { Prisma } from '@prisma/client';

import type { ServiceBillData, ServiceBillStatus, ServiceData } from './service.entity';

export const SERVICES_REPOSITORY = 'ServicesRepository';

export interface CreateServiceInput {
  tenantId: string;
  name: string;
  branchId?: string | null;
  partnerId?: string | null;
  currency: string;
  periodicity?: string | null;
  defaultAmount?: number;
}

export interface UpdateServiceInput {
  name?: string;
  branchId?: string | null;
  partnerId?: string | null;
  currency?: string;
  periodicity?: string | null;
  defaultAmount?: number;
  isActive?: boolean;
}

export interface CreateBillInput {
  tenantId: string;
  serviceId: string;
  branchId?: string | null;
  partnerId?: string | null;
  period: string;
  amount: number;
  currency?: string;
  dueDate?: Date | null;
  notes?: string | null;
  createdById?: string | null;
  updatedById?: string | null;
}

export interface ListBillsFilter {
  status?: ServiceBillStatus | 'OVERDUE';
  branchId?: string;
  serviceId?: string;
}

export interface BillPaymentPatch {
  paidAmount: number;
  igtfAmount: number;
  status: ServiceBillStatus;
  paidAt: Date | null;
  updatedById?: string | null;
}

export interface ServicesRepository {
  createService(data: CreateServiceInput, tx?: Prisma.TransactionClient): Promise<ServiceData>;
  listServices(tenantId: string, branchId?: string): Promise<ServiceData[]>;
  findService(
    id: string,
    tenantId: string,
    tx?: Prisma.TransactionClient,
  ): Promise<ServiceData | null>;
  updateService(id: string, tenantId: string, data: UpdateServiceInput): Promise<ServiceData>;
  softDeleteService(id: string, tenantId: string): Promise<ServiceData>;

  createBill(data: CreateBillInput, tx?: Prisma.TransactionClient): Promise<ServiceBillData>;
  listBills(tenantId: string, filters?: ListBillsFilter): Promise<ServiceBillData[]>;
  findBill(
    id: string,
    tenantId: string,
    tx?: Prisma.TransactionClient,
  ): Promise<ServiceBillData | null>;
  updateBill(
    id: string,
    tenantId: string,
    expectedStatus: ServiceBillStatus,
    patch: BillPaymentPatch,
    tx: Prisma.TransactionClient,
  ): Promise<ServiceBillData | null>;
}
