import { Injectable } from '@nestjs/common';
import type { GeoPrecision } from '@prisma/client';

import { PrismaService } from '@/infrastructure/database/prisma.service';
import { GeoService } from '@/modules/geo/application/geo.service';
import { normalizeGeoFields } from '@/modules/geo/domain/address-data';

import type {
  Partner,
  PartnerWithRelations,
  PartnerSummary,
  PartnerRoleType,
  PartnerRoleRelation,
  PartnerTagRelation,
  PartnerCategoryRelation,
  ContactRelation,
  AddressRelation,
} from '../domain/partner.entity';
import type {
  PartnerRepository,
  CreatePartnerData,
  UpdatePartnerData,
  PartnerFilters,
  CreateContactData,
  UpdateContactData,
  CreateAddressData,
  UpdateAddressData,
} from '../domain/partner.repository.interface';

@Injectable()
export class PrismaPartnerRepository implements PartnerRepository {
  constructor(
    private readonly prisma: PrismaService,
    private readonly geo: GeoService,
  ) {}

  async withTransaction<T>(work: (repository: PartnerRepository) => Promise<T>): Promise<T> {
    return this.prisma.$transaction((tx) =>
      work(new PrismaPartnerRepository(tx as PrismaService, this.geo)),
    );
  }

  async create(data: CreatePartnerData): Promise<Partner> {
    const {
      roles,
      tags,
      categoryIds,
      brandIds,
      taxId,
      contacts,
      addresses,
      clientIdentity,
      creditLimit,
      creditLimitCurrency,
      creditBlocked,
      creditBlockReason,
      creditBlockedAt,
      ...fields
    } = data;
    const partner = await this.prisma.partner.create({
      data: {
        ...fields,
        creditLimit: creditLimit ?? null,
        creditLimitCurrency: creditLimitCurrency ?? null,
        creditBlocked: creditBlocked ?? false,
        creditBlockReason: creditBlockReason ?? null,
        creditBlockedAt: creditBlockedAt ?? null,
        contacts: contacts?.length ? { create: contacts } : undefined,
        events: clientIdentity
          ? {
              create: {
                eventType: 'compatibility.client.identity',
                payload: clientIdentity,
                createdById: data.createdById,
              },
            }
          : undefined,
        taxIdValue: taxId?.value ?? null,
        taxIdCountry: taxId?.country ?? null,
        taxIdType: taxId?.type ?? null,
        roles: roles?.length
          ? { create: roles.map((role) => ({ role })) }
          : { create: { role: 'PROSPECT' as any } },
        tags: tags?.length ? { create: tags.map((value) => ({ value })) } : undefined,
        categories: categoryIds?.length
          ? { create: categoryIds.map((categoryId) => ({ categoryId })) }
          : undefined,
        brands: brandIds?.length ? { create: brandIds.map((brandId) => ({ brandId })) } : undefined,
      },
    });
    for (const address of addresses ?? []) {
      let geoFields = this.geoFieldsForCreate(address);
      try {
        const resolved = await this.geo.resolve({
          country: address.country ?? '',
          state: address.state ?? '',
          city: address.city ?? '',
          stateCode: address.stateCode ?? undefined,
          cityId: address.cityId ?? undefined,
          addressLine: address.line1 ?? '',
          reference: address.line2 ?? undefined,
          postalCode: address.postalCode ?? undefined,
          latitude: address.latitude ?? undefined,
          longitude: address.longitude ?? undefined,
        });
        geoFields = {
          latitude: resolved.latitude,
          longitude: resolved.longitude,
          geoPrecision: resolved.geoPrecision,
          geocodedAt: resolved.geocodedAt,
        };
      } catch {
        // Si no se puede resolver (país/estado/ciudad no en catálogo),
        // se mantienen los valores enviados por el cliente (o null).
      }
      await this.prisma.address.create({
        data: {
          tenantId: partner.tenantId,
          partnerId: partner.id,
          type: address.type,
          country: address.country,
          stateCode: address.stateCode ?? null,
          cityId: address.cityId ?? null,
          state: address.state,
          city: address.city,
          addressLine: address.line1,
          reference: address.line2 ?? null,
          postalCode: address.postalCode ?? null,
          ...geoFields,
          isPrimary: address.isPrimary ?? false,
          createdById: address.createdById,
          updatedById: address.updatedById,
        },
      });
    }
    return partner as any;
  }

  async findById(id: string): Promise<PartnerWithRelations | null> {
    const row = await this.prisma.partner.findUnique({
      where: { id, deletedAt: null },
      include: {
        roles: true,
        tags: true,
        events: {
          where: { eventType: 'compatibility.client.identity' },
          orderBy: [{ occurredAt: 'desc' }, { id: 'desc' }],
          take: 1,
        },
        categories: { include: { category: { select: { id: true, name: true } } } },
        brands: { include: { brand: { select: { id: true, name: true } } } },
        contacts: { where: { deletedAt: null } },
      },
    });
    if (!row) return null;
    const addresses = await this.prisma.address.findMany({
      where: {
        deletedAt: null,
        OR: [{ partnerId: id }, { clients: { some: { id } } }, { vendors: { some: { id } } }],
      },
      orderBy: [{ isPrimary: 'desc' }, { createdAt: 'asc' }],
    });
    return this.toPartnerWithRelations(row, addresses);
  }

  async findMany(
    filters: PartnerFilters,
  ): Promise<{ data: PartnerSummary[]; total: number; page: number; pageSize: number }> {
    const {
      tenantId,
      search,
      roles,
      types,
      statuses,
      tags,
      categoryIds,
      page = 1,
      pageSize = 50,
      sortBy = 'legalName',
      sortOrder = 'asc',
    } = filters;
    const where: any = { tenantId, deletedAt: null };
    if (types?.length) where.type = { in: types };
    if (statuses?.length) where.status = { in: statuses };
    if (search) {
      where.OR = [
        { legalName: { contains: search, mode: 'insensitive' } },
        { commercialName: { contains: search, mode: 'insensitive' } },
        { taxIdValue: { contains: search } },
      ];
    }
    if (roles?.length) {
      where.roles = { some: { role: { in: roles } } };
    }
    if (tags?.length) {
      where.tags = { some: { value: { in: tags } } };
    }
    if (categoryIds?.length) {
      where.categories = { some: { categoryId: { in: categoryIds } } };
    }

    const orderMap: Record<string, string> = {
      legalName: 'legalName',
      createdAt: 'createdAt',
      status: 'status',
    };
    const orderBy = { [orderMap[sortBy] || 'legalName']: sortOrder };

    const [rows, total] = await Promise.all([
      this.prisma.partner.findMany({
        where,
        include: {
          roles: true,
          tags: true,
          categories: { include: { category: { select: { id: true, name: true } } } },
          brands: { include: { brand: { select: { id: true, name: true } } } },
          contacts: { where: { deletedAt: null, isPrimary: true }, take: 1 },
        },
        orderBy: [orderBy, { id: 'asc' }] as any,
        skip: (page - 1) * pageSize,
        take: pageSize,
      }),
      this.prisma.partner.count({ where }),
    ]);

    return {
      data: rows.map((row: any) => this.toPartnerSummary(row)),
      total,
      page,
      pageSize,
    };
  }

  async update(id: string, data: UpdatePartnerData): Promise<Partner> {
    const {
      taxId,
      categoryIds,
      brandIds,
      creditLimit,
      creditLimitCurrency,
      creditBlocked,
      creditBlockReason,
      creditBlockedAt,
      ...fields
    } = data;
    const updateData: any = { ...fields };
    if (taxId !== undefined) {
      updateData.taxIdValue = taxId?.value ?? null;
      updateData.taxIdCountry = taxId?.country ?? null;
      updateData.taxIdType = taxId?.type ?? null;
    }
    if (creditLimit !== undefined) updateData.creditLimit = creditLimit;
    if (creditLimitCurrency !== undefined) updateData.creditLimitCurrency = creditLimitCurrency;
    if (creditBlocked !== undefined) updateData.creditBlocked = creditBlocked;
    if (creditBlockReason !== undefined) updateData.creditBlockReason = creditBlockReason;
    if (creditBlockedAt !== undefined) updateData.creditBlockedAt = creditBlockedAt;
    const partner = await this.prisma.partner.update({ where: { id }, data: updateData });
    if (categoryIds !== undefined) {
      await this.prisma.partnerCategory.deleteMany({ where: { partnerId: id } });
      if (categoryIds.length) {
        await this.prisma.partnerCategory.createMany({
          data: categoryIds.map((categoryId) => ({ partnerId: id, categoryId })),
          skipDuplicates: true,
        });
      }
    }
    if (brandIds !== undefined) {
      await this.prisma.partnerBrand.deleteMany({ where: { partnerId: id } });
      if (brandIds.length) {
        await this.prisma.partnerBrand.createMany({
          data: brandIds.map((brandId) => ({ partnerId: id, brandId })),
          skipDuplicates: true,
        });
      }
    }
    return partner as any;
  }

  async softDelete(id: string, updatedById: string): Promise<void> {
    await this.prisma.partner.update({
      where: { id },
      data: { status: 'ARCHIVED' as any, deletedAt: new Date(), updatedById },
    });
  }

  async restore(id: string, updatedById: string): Promise<Partner> {
    const partner = await this.prisma.partner.update({
      where: { id },
      data: { status: 'ACTIVE' as any, deletedAt: null, updatedById },
    });
    return partner as any;
  }

  async assignRole(partnerId: string, role: PartnerRoleType): Promise<void> {
    await this.prisma.partnerRole.create({ data: { partnerId, role: role as any } });
  }

  async removeRole(partnerId: string, role: PartnerRoleType): Promise<void> {
    await this.prisma.partnerRole.delete({
      where: { partnerId_role: { partnerId, role: role as any } },
    });
  }

  async addTags(partnerId: string, tags: string[]): Promise<void> {
    const data = tags.map((value) => ({ partnerId, value }));
    await this.prisma.partnerTag.createMany({ data, skipDuplicates: true });
  }

  async removeTags(partnerId: string, tags: string[]): Promise<void> {
    await this.prisma.partnerTag.deleteMany({ where: { partnerId, value: { in: tags } } });
  }

  async addContact(data: CreateContactData): Promise<{ id: string }> {
    const contact = await this.prisma.contact.create({ data: data as any, select: { id: true } });
    if (data.isPrimary) {
      await this.prisma.contact.updateMany({
        where: { partnerId: data.partnerId, id: { not: contact.id }, isPrimary: true },
        data: { isPrimary: false },
      });
    }
    return contact;
  }

  async updateContact(id: string, data: UpdateContactData): Promise<void> {
    await this.prisma.contact.update({ where: { id }, data: data as any });
  }

  async softDeleteContact(id: string): Promise<void> {
    await this.prisma.contact.update({ where: { id }, data: { deletedAt: new Date() } });
  }

  async addAddress(data: CreateAddressData): Promise<{ id: string }> {
    const address = await this.prisma.address.create({
      data: {
        tenantId: data.tenantId ?? (await this.getPartnerTenantId(data.partnerId)),
        partnerId: data.partnerId,
        type: data.type,
        country: data.country,
        stateCode: data.stateCode ?? null,
        cityId: data.cityId ?? null,
        state: data.state,
        city: data.city,
        addressLine: data.line1,
        reference: data.line2 ?? null,
        postalCode: data.postalCode ?? null,
        ...this.geoFieldsForCreate(data),
        isPrimary: data.isPrimary ?? false,
        createdById: data.createdById,
        updatedById: data.updatedById,
      },
      select: { id: true },
    });
    if (data.isPrimary) {
      await this.prisma.address.updateMany({
        where: { partnerId: data.partnerId, id: { not: address.id }, isPrimary: true },
        data: { isPrimary: false },
      });
    }
    return address;
  }

  async updateAddress(id: string, data: UpdateAddressData): Promise<void> {
    let geoFields: {
      latitude: number | null;
      longitude: number | null;
      geoPrecision: GeoPrecision | null;
      geocodedAt: Date | null;
    } = {
      latitude: null,
      longitude: null,
      geoPrecision: null,
      geocodedAt: null,
    };
    try {
      const resolved = await this.geo.resolve({
        country: data.country ?? '',
        state: data.state ?? '',
        city: data.city ?? '',
        stateCode: data.stateCode ?? undefined,
        cityId: data.cityId ?? undefined,
        addressLine: data.line1 ?? '',
        reference: data.line2 ?? undefined,
        postalCode: data.postalCode ?? undefined,
        latitude: data.latitude ?? undefined,
        longitude: data.longitude ?? undefined,
      });
      geoFields = {
        latitude: resolved.latitude,
        longitude: resolved.longitude,
        geoPrecision: resolved.geoPrecision,
        geocodedAt: resolved.geocodedAt,
      };
    } catch {
      const hasGeoUpdate =
        data.latitude !== undefined ||
        data.longitude !== undefined ||
        data.geoPrecision !== undefined ||
        data.geocodedAt !== undefined;
      if (hasGeoUpdate) {
        geoFields = normalizeGeoFields({
          latitude: data.latitude,
          longitude: data.longitude,
          geoPrecision: data.geoPrecision as GeoPrecision | null | undefined,
          geocodedAt: data.geocodedAt,
        });
      }
    }
    await this.prisma.address.update({
      where: { id },
      data: {
        type: data.type,
        country: data.country,
        stateCode: data.stateCode ?? undefined,
        cityId: data.cityId ?? undefined,
        state: data.state,
        city: data.city,
        addressLine: data.line1,
        reference: data.line2,
        postalCode: data.postalCode,
        ...geoFields,
        isPrimary: data.isPrimary,
        updatedById: data.updatedById,
      },
    });
    if (data.isPrimary) {
      const address = await this.prisma.address.findUnique({
        where: { id },
        select: { partnerId: true },
      });
      if (address?.partnerId) {
        await this.prisma.address.updateMany({
          where: { partnerId: address.partnerId, id: { not: id }, isPrimary: true },
          data: { isPrimary: false },
        });
      }
    }
  }

  async softDeleteAddress(id: string): Promise<void> {
    await this.prisma.address.update({ where: { id }, data: { deletedAt: new Date() } });
  }

  private async getPartnerTenantId(partnerId: string): Promise<string> {
    const partner = await this.prisma.partner.findUnique({
      where: { id: partnerId },
      select: { tenantId: true },
    });
    if (!partner) throw new Error(`Partner ${partnerId} not found`);
    return partner.tenantId;
  }

  async addEvent(
    partnerId: string,
    eventType: string,
    payload: Record<string, unknown>,
    createdById: string,
  ): Promise<void> {
    await this.prisma.partnerEvent.create({
      data: { partnerId, eventType, payload: payload as any, createdById },
    });
  }

  async findEvents(
    partnerId: string,
  ): Promise<
    { id: string; eventType: string; payload: Record<string, unknown>; occurredAt: Date }[]
  > {
    return this.prisma.partnerEvent.findMany({
      where: { partnerId },
      orderBy: { occurredAt: 'desc' },
      select: { id: true, eventType: true, payload: true, occurredAt: true },
    }) as any;
  }

  async findByTaxId(
    tenantId: string,
    taxId: { value: string; country: string; type: string },
  ): Promise<Partner | null> {
    const row = await this.prisma.partner.findFirst({
      where: {
        tenantId,
        taxIdValue: taxId.value,
        taxIdCountry: taxId.country,
        taxIdType: taxId.type,
        deletedAt: null,
      },
    });
    return row as any;
  }

  private toPartnerWithRelations(row: any, addresses: any[] = []): PartnerWithRelations {
    return {
      id: row.id,
      tenantId: row.tenantId,
      type: row.type,
      legalName: row.legalName,
      taxId: row.taxIdValue
        ? { value: row.taxIdValue, country: row.taxIdCountry, type: row.taxIdType }
        : null,
      commercialName: row.commercialName,
      website: row.website,
      paymentTerms: row.paymentTerms,
      fiscalCondition: row.fiscalCondition,
      taxRegime: row.taxRegime,
      deliveryDays: row.deliveryDays,
      defaultCurrency: row.defaultCurrency,
      status: row.status,
      metadataSource: row.metadataSource,
      metadataNotes: row.metadataNotes,
      externalId: row.externalId,
      createdById: row.createdById,
      updatedById: row.updatedById,
      createdAt: row.createdAt,
      updatedAt: row.updatedAt,
      deletedAt: row.deletedAt,
      creditLimit: row.creditLimit ? Number(row.creditLimit) : null,
      creditLimitCurrency: row.creditLimitCurrency ?? null,
      creditBlocked: row.creditBlocked ?? false,
      creditBlockReason: row.creditBlockReason ?? null,
      creditBlockedAt: row.creditBlockedAt ?? null,
      clientIdentity: row.events?.[0]?.payload ?? undefined,
      roles: (row.roles ?? []).map((r: any): PartnerRoleRelation => ({
        role: r.role,
        assignedAt: r.assignedAt,
      })),
      tags: (row.tags ?? []).map((t: any): PartnerTagRelation => ({ value: t.value })),
      categories: (row.categories ?? []).map((c: any): PartnerCategoryRelation => ({
        categoryId: c.categoryId,
        name: c.category?.name ?? '',
      })),
      brands: (row.brands ?? []).map((b: any) => ({
        brandId: b.brandId,
        name: b.brand?.name ?? '',
      })),
      contacts: (row.contacts ?? []).map((c: any): ContactRelation => ({
        id: c.id,
        fullName: c.fullName,
        position: c.position,
        email: c.email,
        phone: c.phone,
        mobile: c.mobile,
        identificationType: c.identificationType ?? null,
        identificationNumber: c.identificationNumber ?? null,
        isPrimary: c.isPrimary,
        deletedAt: c.deletedAt,
      })),
      addresses: addresses.map((a: any): AddressRelation => ({
        id: a.id,
        type: a.type ?? 'OTHER',
        line1: a.addressLine,
        line2: a.reference,
        city: a.city,
        state: a.state,
        country: a.country,
        stateCode: a.stateCode,
        cityId: a.cityId,
        postalCode: a.postalCode,
        latitude: a.latitude ?? null,
        longitude: a.longitude ?? null,
        geoPrecision: a.geoPrecision ?? null,
        geocodedAt: a.geocodedAt ?? null,
        isPrimary: a.isPrimary,
        deletedAt: a.deletedAt,
      })),
    };
  }

  private geoFieldsForCreate(data: {
    latitude?: number | null;
    longitude?: number | null;
    geoPrecision?: string | null;
    geocodedAt?: Date | null;
  }) {
    return normalizeGeoFields({
      latitude: data.latitude,
      longitude: data.longitude,
      geoPrecision: data.geoPrecision as GeoPrecision | null | undefined,
      geocodedAt: data.geocodedAt,
    });
  }

  private toPartnerSummary(row: any): PartnerSummary {
    const primaryContact = row.contacts?.[0] ?? null;
    return {
      id: row.id,
      type: row.type,
      legalName: row.legalName,
      commercialName: row.commercialName,
      taxId: row.taxIdValue
        ? { value: row.taxIdValue, country: row.taxIdCountry, type: row.taxIdType }
        : null,
      status: row.status,
      roles: (row.roles ?? []).map((r: any) => r.role),
      tags: (row.tags ?? []).map((t: any) => t.value),
      categories: (row.categories ?? []).map((c: any) => ({
        categoryId: c.categoryId,
        name: c.category?.name ?? '',
      })),
      brands: (row.brands ?? []).map((b: any) => ({
        brandId: b.brandId,
        name: b.brand?.name ?? '',
      })),
      primaryContact: primaryContact
        ? {
            fullName: primaryContact.fullName,
            email: primaryContact.email,
            phone: primaryContact.phone,
          }
        : null,
      createdAt: row.createdAt,
    };
  }
}
