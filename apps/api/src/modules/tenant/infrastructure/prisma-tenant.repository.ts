import { Injectable } from '@nestjs/common';
import * as bcrypt from 'bcryptjs';

import { normalizeCurrency } from '@/common/utils/currency';
import { PrismaService } from '@/infrastructure/database/prisma.service';

import { getCountryLocalizationPreset } from '../domain/country-localization.preset';
import { Tenant } from '../domain/tenant.entity';
import {
  TenantRepository,
  CreateTenantData,
  UpdateTenantData,
  CreateTenantWithAdminResult,
} from '../domain/tenant.repository.interface';

@Injectable()
export class PrismaTenantRepository implements TenantRepository {
  constructor(private readonly prisma: PrismaService) {}

  async create(data: CreateTenantData): Promise<CreateTenantWithAdminResult> {
    const passwordHash = await bcrypt.hash('TempPass123!', 10);

    return this.prisma.$transaction(async (tx) => {
      const tenant = await tx.tenant.create({
        data: {
          slug: data.slug,
          legalName: data.legalName,
          taxId: data.taxId,
          country: data.country ?? 'VE',
          baseCurrency: normalizeCurrency(data.baseCurrency),
          timezone: data.timezone || 'UTC',
          subscriptionPlan: data.subscriptionPlan || 'free',
          status: 'active',
        },
      });

      const preset = getCountryLocalizationPreset(data.country ?? 'VE');
      if (!preset) {
        throw new Error(`Missing country localization preset for ${data.country ?? 'VE'}`);
      }

      for (const tax of preset.taxes) {
        const existingTax = await tx.localizationTax.findFirst({
          where: { tenantId: tenant.id, code: tax.code, validTo: null },
          select: { id: true },
        });
        if (!existingTax) {
          await tx.localizationTax.create({
            data: {
              tenantId: tenant.id,
              code: tax.code,
              name: tax.name,
              rate: tax.rate,
              type: tax.type,
              country: preset.country,
              liability: tax.liability,
              calculationBase: tax.calculationBase,
            },
          });
        }
      }

      const adminUser = await tx.user.create({
        data: {
          tenantId: tenant.id,
          email: data.adminEmail,
          passwordHash,
          name: data.adminName,
          status: 'active',
        },
      });

      const adminRole = await tx.role.create({
        data: {
          tenantId: tenant.id,
          name: 'admin',
          isSystem: true,
        },
      });

      const allPermissions = await tx.permission.findMany();
      if (allPermissions.length > 0) {
        await tx.rolePermission.createMany({
          data: allPermissions.map((p) => ({
            roleId: adminRole.id,
            permissionId: p.id,
          })),
        });
      }

      await tx.userRole.create({
        data: {
          userId: adminUser.id,
          roleId: adminRole.id,
        },
      });

      return {
        tenant: tenant as any,
        adminUser: { id: adminUser.id, email: adminUser.email, tenantId: adminUser.tenantId },
      };
    });
  }

  async findById(id: string): Promise<Tenant | null> {
    const tenant = await this.prisma.tenant.findUnique({
      where: { id, deletedAt: null },
    });
    return tenant as any;
  }

  async findAll(): Promise<Tenant[]> {
    const tenants = await this.prisma.tenant.findMany({
      where: { deletedAt: null },
    });
    return tenants as any;
  }

  async update(id: string, data: UpdateTenantData): Promise<Tenant> {
    const updated = await this.prisma.tenant.update({
      where: { id },
      data: data as any,
    });
    return updated as any;
  }
}
