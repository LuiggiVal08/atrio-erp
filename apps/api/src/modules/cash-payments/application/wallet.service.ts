import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '@/infrastructure/database/prisma.service';
import { normalizeCurrency } from '@/common/utils/currency';
import { WALLET_PROVIDERS, type WalletProvider } from '../infrastructure/dto/cash-payments.dto';
import { PrismaCashPaymentsRepository } from '../infrastructure/prisma-cash-payments.repository';

@Injectable()
export class WalletService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly repo: PrismaCashPaymentsRepository,
  ) {}

  findAll(tenantId: string, options?: { includeInactive?: boolean }) {
    return this.prisma.wallet.findMany({
      where: options?.includeInactive ? { tenantId } : { tenantId, isActive: true },
      orderBy: { name: 'asc' },
    });
  }

  async findById(id: string) {
    const wallet = await this.prisma.wallet.findUnique({ where: { id } });
    if (!wallet) throw new NotFoundException('Wallet not found');
    return wallet;
  }

  async create(tenantId: string, data: {
    name: string;
    provider?: WalletProvider;
    reference?: string;
    currency?: string;
    isActive?: boolean;
  }) {
    const provider = data.provider ?? 'OTHER';
    if (!WALLET_PROVIDERS.includes(provider)) {
      throw new BadRequestException('Proveedor de billetera no válido');
    }
    return this.prisma.wallet.create({
      data: {
        tenantId,
        name: data.name,
        provider,
        reference: data.reference?.trim() || null,
        currency: normalizeCurrency(data.currency ?? 'USD'),
        isActive: data.isActive ?? true,
      },
    });
  }

  async update(
    id: string,
    data: {
      name?: string;
      provider?: WalletProvider;
      reference?: string;
      currency?: string;
      isActive?: boolean;
    },
    options?: { deactivateLinkedPaymentMethods?: boolean },
  ) {
    const wallet = await this.findById(id);
    if (data.isActive === false && wallet.isActive) {
      const linked = await this.repo.findActivePaymentMethodsByDefaultWallet(id, wallet.tenantId);
      if (linked.length > 0 && options?.deactivateLinkedPaymentMethods) {
        await this.repo.deactivatePaymentMethods(linked.map((m) => m.id), wallet.tenantId);
      }
    }
    return this.prisma.wallet.update({
      where: { id },
      data: {
        ...data,
        ...(data.provider ? { provider: data.provider } : {}),
        ...(data.reference !== undefined ? { reference: data.reference.trim() || null } : {}),
        ...(data.currency ? { currency: normalizeCurrency(data.currency) } : {}),
      },
    });
  }

  async delete(id: string) {
    await this.findById(id);
    await this.prisma.wallet.update({ where: { id }, data: { isActive: false } });
  }
}
