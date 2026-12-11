export const SERVICE_PERIODICITIES = [
  'ONE_TIME',
  'MONTHLY',
  'QUARTERLY',
  'SEMIANNUAL',
  'ANNUAL',
] as const;
export type ServicePeriodicity = (typeof SERVICE_PERIODICITIES)[number];

export type ServiceBillStatus = 'PENDING' | 'PAID';
export type ServiceBillEffectiveStatus = ServiceBillStatus | 'OVERDUE';

export interface ServiceData {
  id: string;
  tenantId: string;
  name: string;
  branchId: string | null;
  partnerId: string | null;
  currency: string;
  periodicity: string | null;
  defaultAmount: number;
  isActive: boolean;
  createdAt: Date;
  updatedAt: Date;
  deletedAt: Date | null;
}

export interface ServiceView extends ServiceData {
  branchName: string | null;
}

export const toServiceView = (service: ServiceData, branchName?: string | null): ServiceView => ({
  ...service,
  branchName: branchName ?? null,
});

export interface ServiceBillData {
  id: string;
  tenantId: string;
  serviceId: string;
  branchId: string | null;
  partnerId: string | null;
  period: string;
  amount: number;
  currency: string;
  dueDate: Date | null;
  paidAmount: number;
  igtfAmount: number;
  status: ServiceBillStatus;
  paidAt: Date | null;
  notes: string | null;
  createdById: string | null;
  updatedById: string | null;
  createdAt: Date;
  updatedAt: Date;
}

export interface ServiceBillView extends ServiceBillData {
  serviceName: string;
  branchName: string | null;
  balance: number;
  effectiveStatus: ServiceBillEffectiveStatus;
}

export const toServiceBillView = (
  bill: ServiceBillData,
  serviceName: string,
  branchName?: string | null,
): ServiceBillView => {
  const entity = new ServiceBill(bill);
  return {
    ...bill,
    serviceName,
    branchName: branchName ?? null,
    balance: entity.balance,
    effectiveStatus: entity.effectiveStatus,
  };
};

export const roundMoney = (value: number): number =>
  Math.round((value + Number.EPSILON) * 100) / 100;

export class Service {
  constructor(public readonly data: ServiceData) {}

  get isAvailable(): boolean {
    return this.data.isActive && !this.data.deletedAt;
  }
}

export class ServiceBill {
  constructor(public readonly data: ServiceBillData) {}

  get balance(): number {
    return roundMoney(Math.max(0, this.data.amount - this.data.paidAmount));
  }

  get effectiveStatus(): ServiceBillEffectiveStatus {
    if (this.data.status === 'PAID') return 'PAID';
    if (this.data.dueDate && this.data.dueDate.getTime() < Date.now()) return 'OVERDUE';
    return 'PENDING';
  }

  assertPayable(): void {
    if (this.data.status === 'PAID') throw new Error('Service bill is already paid');
    if (this.balance <= 0) throw new Error('Service bill has no outstanding balance');
  }
}
