import { BadRequestException, Inject, Injectable, NotFoundException } from '@nestjs/common';

import { normalizeCurrency } from '@/common/utils/currency';
import { PrismaService } from '@/infrastructure/database/prisma.service';
import { CurrencyConfigService } from '@/modules/localization/application/currency-config.service';

import {
  roundMoney,
  SERVICE_PERIODICITIES,
  toServiceBillView,
  toServiceView,
  type ServiceView,
} from '../domain/service.entity';
import {
  SERVICES_REPOSITORY,
  type CreateBillInput,
  type CreateServiceInput,
  type ServicesRepository,
  type UpdateServiceInput,
} from '../domain/services.repository.interface';

@Injectable()
export class ServiceCatalogService {
  constructor(
    @Inject(SERVICES_REPOSITORY) private readonly repo: ServicesRepository,
    private readonly prisma: PrismaService,
    private readonly currencies: CurrencyConfigService,
  ) {}

  async create(tenantId: string, input: Omit<CreateServiceInput, 'tenantId'>) {
    if (!input.name?.trim()) throw new BadRequestException('Service name is required');
    if (input.periodicity && !SERVICE_PERIODICITIES.includes(input.periodicity as never)) {
      throw new BadRequestException(`Invalid service periodicity: ${input.periodicity}`);
    }
    if (input.defaultAmount !== undefined && input.defaultAmount < 0) {
      throw new BadRequestException('Service default amount cannot be negative');
    }
    const currency = await this.resolveCurrency(tenantId, input.currency, input.branchId ?? null);
    await this.assertBranch(tenantId, input.branchId ?? null);
    await this.assertPartner(tenantId, input.partnerId ?? null);
    const service = await this.repo.createService({
      ...input,
      tenantId,
      name: input.name.trim(),
      currency,
    });
    return toServiceView(service, await this.branchName(tenantId, service.branchId));
  }

  async findAll(tenantId: string, branchId?: string): Promise<ServiceView[]> {
    const [services, names] = await Promise.all([
      this.repo.listServices(tenantId, branchId),
      this.branchNames(tenantId),
    ]);
    return services.map((service) => toServiceView(service, names.get(service.branchId ?? '')));
  }

  async findById(id: string, tenantId: string): Promise<ServiceView> {
    const service = await this.repo.findService(id, tenantId);
    if (!service) throw new NotFoundException('Service not found');
    return toServiceView(service, await this.branchName(tenantId, service.branchId));
  }

  async update(id: string, tenantId: string, input: UpdateServiceInput) {
    await this.findById(id, tenantId);
    if (input.periodicity && !SERVICE_PERIODICITIES.includes(input.periodicity as never)) {
      throw new BadRequestException(`Invalid service periodicity: ${input.periodicity}`);
    }
    await this.assertBranch(tenantId, input.branchId ?? null);
    await this.assertPartner(tenantId, input.partnerId ?? null);
    if (input.currency) {
      await this.resolveCurrency(tenantId, input.currency, input.branchId ?? null);
    }
    const service = await this.repo.updateService(id, tenantId, input);
    return toServiceView(service, await this.branchName(tenantId, service.branchId));
  }

  async softDelete(id: string, tenantId: string) {
    const service = await this.findById(id, tenantId);
    const deleted = await this.repo.softDeleteService(id, tenantId);
    return toServiceView(deleted, service.branchName);
  }

  async createBill(tenantId: string, input: Omit<CreateBillInput, 'tenantId'>) {
    const service = await this.findById(input.serviceId, tenantId);
    if (!service.isActive || service.deletedAt)
      throw new BadRequestException('Service is not active');
    if (!input.period?.trim()) throw new BadRequestException('Service bill period is required');
    if (!Number.isFinite(input.amount) || input.amount <= 0) {
      throw new BadRequestException('Service bill amount must be greater than zero');
    }
    const branchId = input.branchId ?? service.branchId;
    const partnerId = input.partnerId ?? service.partnerId;
    const currency = await this.resolveCurrency(
      tenantId,
      input.currency ?? service.currency,
      branchId,
    );
    const bill = await this.repo.createBill({
      ...input,
      tenantId,
      period: input.period.trim(),
      amount: roundMoney(input.amount),
      currency,
      branchId,
      partnerId,
      dueDate: input.dueDate ?? null,
    });
    return toServiceBillView(bill, service.name, await this.branchName(tenantId, branchId));
  }

  async listBills(tenantId: string, filters?: Parameters<ServicesRepository['listBills']>[1]) {
    const [bills, services, names] = await Promise.all([
      this.repo.listBills(tenantId, filters),
      this.repo.listServices(tenantId),
      this.branchNames(tenantId),
    ]);
    const servicesById = new Map(services.map((service) => [service.id, service]));
    return bills.map((bill) => {
      const service = servicesById.get(bill.serviceId);
      return toServiceBillView(
        bill,
        service?.name ?? '—',
        this.resolveViewBranchName(bill.branchId ?? service?.branchId ?? null, null, names),
      );
    });
  }

  async findBill(id: string, tenantId: string) {
    const bill = await this.repo.findBill(id, tenantId);
    if (!bill) throw new NotFoundException('Service bill not found');
    const service = await this.repo.findService(bill.serviceId, tenantId);
    return toServiceBillView(
      bill,
      service?.name ?? '—',
      await this.branchName(tenantId, bill.branchId ?? service?.branchId ?? null),
    );
  }

  private async branchNames(tenantId: string): Promise<Map<string, string>> {
    const branches = await this.prisma.branch.findMany({
      where: { tenantId },
      select: { id: true, name: true },
    });
    return new Map(branches.map((branch) => [branch.id, branch.name]));
  }

  private async branchName(tenantId: string, branchId: string | null): Promise<string | null> {
    if (!branchId) return null;
    const branch = await this.prisma.branch.findFirst({
      where: { id: branchId, tenantId },
      select: { name: true },
    });
    return branch?.name ?? null;
  }

  private resolveViewBranchName(
    branchId: string | null,
    serviceBranchName: string | null | undefined,
    branchNames: Map<string, string>,
  ): string | null {
    if (!branchId) return null;
    return branchNames.get(branchId) ?? serviceBranchName ?? null;
  }

  private async resolveCurrency(tenantId: string, currency: string, branchId: string | null) {
    return this.currencies.assertCurrencyEnabled(tenantId, normalizeCurrency(currency), branchId);
  }

  private async assertBranch(tenantId: string, branchId: string | null) {
    if (!branchId) return;
    const branch = await this.prisma.branch.findFirst({
      where: { id: branchId, tenantId },
      select: { id: true },
    });
    if (!branch) throw new NotFoundException('Branch not found');
  }

  private async assertPartner(tenantId: string, partnerId: string | null) {
    if (!partnerId) return;
    const partner = await this.prisma.partner.findFirst({
      where: { id: partnerId, tenantId },
      select: { id: true },
    });
    if (!partner) throw new NotFoundException('Partner not found');
  }
}
