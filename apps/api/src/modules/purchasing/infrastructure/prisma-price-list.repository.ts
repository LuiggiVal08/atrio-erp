import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';

import { PrismaService } from '@/infrastructure/database/prisma.service';

import { PriceList, PriceListItem, PriceListRevision } from '../domain/price-list.entity';
import {
  AddPriceListItemData,
  CreatePriceListData,
  PriceListFilter,
  PriceListRepository,
  RemovePriceListItemData,
  ResolvedSupplierPrice,
  UpdatePriceListItemData,
  UpdatePriceListData,
} from '../domain/price-list.repository.interface';

@Injectable()
export class PrismaPriceListRepository implements PriceListRepository {
  constructor(private readonly prisma: PrismaService) {}

  private mapItem(r: any, revisionId?: string, priceListId?: string): PriceListItem {
    const conversionFactor = Number(r.conversionFactor);
    const baseUnitCost =
      r.baseUnitCost === null || r.baseUnitCost === undefined
        ? Number(r.unitPrice) / conversionFactor
        : Number(r.baseUnitCost);
    return new PriceListItem(
      r.id,
      r.revisionId ?? revisionId,
      r.priceListId ?? priceListId,
      r.productId,
      Number(r.unitPrice),
      r.purchaseUnit,
      conversionFactor,
      baseUnitCost,
      r.minQuantity === null || r.minQuantity === undefined ? null : Number(r.minQuantity),
      r.createdAt,
    );
  }

  private mapRevision(r: any): PriceListRevision {
    return new PriceListRevision(
      r.id,
      r.id,
      r.tenantId,
      r.priceListId,
      Number(r.revisionNumber),
      r.currency,
      r.validFrom,
      r.supersededBy?.validFrom ?? r.validTo,
      Boolean(r.isActive),
      r.supersedesId ?? null,
      r.createdAt,
      (r.items ?? []).map((item: any) => this.mapItem(item, r.id, r.priceListId)),
      (r.items ?? []).length,
    );
  }

  private mapList(r: any, vendorNames?: Map<string, string>): PriceList {
    const list = r.priceList ?? r;
    const items = (r.items ?? []).map((item: any) => this.mapItem(item, r.id, list.id));
    return new PriceList(
      list.id,
      list.tenantId,
      list.name,
      list.type,
      r.currency ?? list.currency,
      list.vendorId,
      r.validFrom ?? list.validFrom,
      r.validTo ?? list.validTo,
      r.isActive ?? list.isActive,
      list.createdAt,
      list.updatedAt,
      items,
      list.vendorId ? vendorNames?.get(list.vendorId) : undefined,
      r.id,
      Number(r.revisionNumber ?? 1),
      items.length,
    );
  }

  private async vendorNames(tenantId: string, vendorIds: string[]): Promise<Map<string, string>> {
    const ids = [...new Set(vendorIds.filter(Boolean))];
    if (!ids.length) return new Map();
    const partners = await this.prisma.partner.findMany({
      where: { tenantId, id: { in: ids } },
      select: { id: true, legalName: true },
    });
    return new Map(partners.map((partner) => [partner.id, partner.legalName]));
  }

  private async lock(tx: any, key: string): Promise<void> {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${key}))`;
  }

  private async lockScopes(
    tx: any,
    tenantId: string,
    vendorId: string,
    currencies: string[],
  ): Promise<void> {
    const keys = [
      ...new Set(currencies.map((currency) => `price-list:${tenantId}:${vendorId}:${currency}`)),
    ].sort();
    for (const key of keys) await this.lock(tx, key);
  }

  private async lockList(tx: any, tenantId: string, priceListId: string): Promise<void> {
    await this.lock(tx, `price-list-revision:${tenantId}:${priceListId}`);
  }

  private async currentRevision(tx: any, tenantId: string, priceListId: string): Promise<any> {
    return tx.priceRevision.findFirst({
      where: { tenantId, priceListId, supersededBy: null },
      include: { items: true },
      orderBy: { revisionNumber: 'desc' },
    });
  }

  private cloneItem(item: any, tenantId: string, overrides?: Partial<AddPriceListItemData>): any {
    const hasMinQuantity =
      overrides !== undefined && Object.prototype.hasOwnProperty.call(overrides, 'minQuantity');
    return {
      tenantId,
      productId: overrides?.productId ?? item.productId,
      unitPrice: overrides?.unitPrice ?? Number(item.unitPrice),
      purchaseUnit: overrides?.purchaseUnit ?? item.purchaseUnit,
      conversionFactor: overrides?.conversionFactor ?? Number(item.conversionFactor),
      minQuantity: hasMinQuantity ? (overrides?.minQuantity ?? null) : (item.minQuantity ?? null),
      baseUnitCost: overrides?.baseUnitCost ?? Number(item.baseUnitCost),
    };
  }

  private async insertRevision(
    tx: any,
    params: {
      tenantId: string;
      priceListId: string;
      revisionNumber: number;
      currency: string;
      validFrom: Date | null;
      validTo: Date | null;
      isActive: boolean;
      supersedesId?: string | null;
      createdById?: string;
      items: any[];
    },
  ): Promise<any> {
    return tx.priceRevision.create({
      data: {
        tenantId: params.tenantId,
        priceListId: params.priceListId,
        revisionNumber: params.revisionNumber,
        currency: params.currency,
        validFrom: params.validFrom,
        validTo: params.validTo,
        isActive: params.isActive,
        supersedesId: params.supersedesId ?? null,
        createdById: params.createdById ?? null,
        items: { create: params.items },
      },
      include: { items: true },
    });
  }

  private async deactivateOtherLists(
    tx: any,
    tenantId: string,
    vendorId: string,
    currency: string,
    exceptId: string,
    createdById?: string,
  ): Promise<void> {
    const others = await tx.priceRevision.findMany({
      where: {
        tenantId,
        currency,
        isActive: true,
        supersededBy: null,
        priceListId: { not: exceptId },
        priceList: { vendorId },
      },
      include: { items: true },
    });
    for (const other of others) {
      await this.insertRevision(tx, {
        tenantId,
        priceListId: other.priceListId,
        revisionNumber: Number(other.revisionNumber) + 1,
        currency: other.currency,
        validFrom: other.validFrom,
        validTo: other.validTo,
        isActive: false,
        supersedesId: other.id,
        createdById,
        items: other.items.map((item: any) => this.cloneItem(item, tenantId)),
      });
    }
  }

  async create(data: CreatePriceListData): Promise<PriceList> {
    const created = await this.prisma.$transaction(async (tx: any) => {
      await this.lockScopes(tx, data.tenantId, data.vendorId, [data.currency]);
      const list = await tx.priceList.create({
        data: {
          tenantId: data.tenantId,
          name: data.name,
          type: 'purchase',
          vendorId: data.vendorId,
          revisions: {
            create: {
              tenantId: data.tenantId,
              revisionNumber: 1,
              currency: data.currency,
              validFrom: data.validFrom ?? null,
              validTo: data.validTo ?? null,
              isActive: data.isActive ?? true,
              createdById: data.createdById ?? null,
            },
          },
        },
        include: { revisions: { where: { supersededBy: null }, include: { items: true } } },
      });
      if (data.isActive ?? true) {
        await this.deactivateOtherLists(
          tx,
          data.tenantId,
          data.vendorId,
          data.currency,
          list.id,
          data.createdById,
        );
      }
      return list;
    });
    const names = await this.vendorNames(
      created.tenantId,
      created.vendorId ? [created.vendorId] : [],
    );
    return this.mapList(created.revisions[0], names);
  }

  async findAll(tenantId: string, filters?: PriceListFilter): Promise<PriceList[]> {
    const where: any = { tenantId, supersededBy: null };
    if (filters?.vendorId) where.priceList = { vendorId: filters.vendorId };
    if (filters?.activeOnly) where.isActive = true;
    if (filters?.date) {
      where.AND = [
        { OR: [{ validFrom: null }, { validFrom: { lte: filters.date } }] },
        { OR: [{ validTo: null }, { validTo: { gte: filters.date } }] },
      ];
    }
    const revisions = await this.prisma.priceRevision.findMany({
      where,
      include: { items: filters?.withItems, priceList: true },
      orderBy: [{ validFrom: 'desc' }, { createdAt: 'desc' }],
    });
    const names = await this.vendorNames(
      tenantId,
      revisions.map((r: any) => r.priceList?.vendorId).filter((id: any): id is string => !!id),
    );
    return revisions.filter((r: any) => !!r.priceList).map((r: any) => this.mapList(r, names));
  }

  async findById(tenantId: string, id: string): Promise<PriceList | null> {
    const revision = await this.prisma.priceRevision.findFirst({
      where: { tenantId, priceListId: id, supersededBy: null },
      include: { items: true, priceList: true },
      orderBy: { revisionNumber: 'desc' },
    });
    if (!revision?.priceList) return null;
    const names = await this.vendorNames(
      tenantId,
      revision.priceList.vendorId ? [revision.priceList.vendorId] : [],
    );
    return this.mapList(revision, names);
  }

  async findActiveForVendor(
    tenantId: string,
    vendorId: string,
    currency: string,
    date: Date,
  ): Promise<PriceList | null> {
    const revision = await this.prisma.priceRevision.findFirst({
      where: {
        tenantId,
        currency,
        isActive: true,
        supersededBy: null,
        priceList: { vendorId },
        AND: [
          { OR: [{ validFrom: null }, { validFrom: { lte: date } }] },
          { OR: [{ validTo: null }, { validTo: { gte: date } }] },
        ],
      },
      include: { items: true, priceList: true },
      orderBy: [{ validFrom: 'desc' }, { createdAt: 'desc' }],
    });
    if (!revision?.priceList) return null;
    const names = await this.vendorNames(
      tenantId,
      revision.priceList.vendorId ? [revision.priceList.vendorId] : [],
    );
    return this.mapList(revision, names);
  }

  async update(tenantId: string, id: string, data: UpdatePriceListData): Promise<PriceList> {
    const updated = await this.prisma.$transaction(async (tx: any) => {
      const current = await tx.priceRevision.findFirst({
        where: { tenantId, priceListId: id, supersededBy: null },
        include: { items: true, priceList: true },
        orderBy: { revisionNumber: 'desc' },
      });
      if (!current?.priceList) throw new NotFoundException('Price list not found');
      const currency = data.currency ?? current.currency;
      const isActive = data.isActive ?? current.isActive;
      await this.lockScopes(tx, tenantId, current.priceList.vendorId, [currency]);
      await this.lockList(tx, tenantId, id);
      const revision = await this.insertRevision(tx, {
        tenantId,
        priceListId: id,
        revisionNumber: Number(current.revisionNumber) + 1,
        currency,
        validFrom: Object.prototype.hasOwnProperty.call(data, 'validFrom')
          ? (data.validFrom ?? null)
          : current.validFrom,
        validTo: Object.prototype.hasOwnProperty.call(data, 'validTo')
          ? (data.validTo ?? null)
          : current.validTo,
        isActive,
        supersedesId: current.id,
        createdById: data.createdById,
        items: current.items.map((item: any) => this.cloneItem(item, tenantId)),
      });
      if (isActive) {
        await this.deactivateOtherLists(
          tx,
          tenantId,
          current.priceList.vendorId,
          currency,
          id,
          data.createdById,
        );
      }
      return { ...revision, priceList: current.priceList };
    });
    const names = await this.vendorNames(
      tenantId,
      updated.priceList.vendorId ? [updated.priceList.vendorId] : [],
    );
    return this.mapList(updated, names);
  }

  async delete(tenantId: string, id: string, createdById?: string): Promise<void> {
    await this.prisma.$transaction(async (tx: any) => {
      const current = await tx.priceRevision.findFirst({
        where: { tenantId, priceListId: id, supersededBy: null },
        include: { items: true, priceList: true },
        orderBy: { revisionNumber: 'desc' },
      });
      if (!current?.priceList) throw new NotFoundException('Price list not found');
      await this.lockScopes(tx, tenantId, current.priceList.vendorId, [current.currency]);
      await this.lockList(tx, tenantId, id);
      await this.insertRevision(tx, {
        tenantId,
        priceListId: id,
        revisionNumber: Number(current.revisionNumber) + 1,
        currency: current.currency,
        validFrom: current.validFrom,
        validTo: current.validTo,
        isActive: false,
        supersedesId: current.id,
        createdById,
        items: current.items.map((item: any) => this.cloneItem(item, tenantId)),
      });
    });
  }

  async addItem(tenantId: string, data: AddPriceListItemData): Promise<PriceListItem> {
    const created = await this.prisma.$transaction(async (tx: any) => {
      await this.lockList(tx, tenantId, data.priceListId);
      const current = await this.currentRevision(tx, tenantId, data.priceListId);
      if (!current) throw new NotFoundException('Price list not found');
      if (current.items.some((item: any) => item.productId === data.productId)) {
        throw new BadRequestException('Product already exists in the current price list revision');
      }
      const newItem = this.cloneItem({ productId: data.productId }, tenantId, data);
      const revision = await this.insertRevision(tx, {
        tenantId,
        priceListId: data.priceListId,
        revisionNumber: Number(current.revisionNumber) + 1,
        currency: current.currency,
        validFrom: current.validFrom,
        validTo: current.validTo,
        isActive: current.isActive,
        supersedesId: current.id,
        createdById: data.createdById,
        items: [...current.items.map((item: any) => this.cloneItem(item, tenantId)), newItem],
      });
      const item = revision.items.find((entry: any) => entry.productId === data.productId);
      return { ...item, priceListId: data.priceListId };
    });
    return this.mapItem(created);
  }

  async updateItem(tenantId: string, data: UpdatePriceListItemData): Promise<PriceListItem> {
    const created = await this.prisma.$transaction(async (tx: any) => {
      await this.lockList(tx, tenantId, data.priceListId);
      const current = await this.currentRevision(tx, tenantId, data.priceListId);
      if (!current || current.priceListId !== data.priceListId) {
        throw new NotFoundException('Price list not found');
      }
      if (!current.items.some((item: any) => item.id === data.itemId)) {
        throw new NotFoundException('Price list item not found in the current revision');
      }
      const items = current.items.map((item: any) =>
        item.id === data.itemId
          ? this.cloneItem(item, tenantId, data)
          : this.cloneItem(item, tenantId),
      );
      const revision = await this.insertRevision(tx, {
        tenantId,
        priceListId: data.priceListId,
        revisionNumber: Number(current.revisionNumber) + 1,
        currency: current.currency,
        validFrom: current.validFrom,
        validTo: current.validTo,
        isActive: current.isActive,
        supersedesId: current.id,
        createdById: data.createdById,
        items,
      });
      const item = revision.items.find(
        (entry: any) =>
          entry.productId ===
          current.items.find((entry: any) => entry.id === data.itemId).productId,
      );
      return { ...item, priceListId: data.priceListId };
    });
    return this.mapItem(created);
  }

  async removeItem(tenantId: string, data: RemovePriceListItemData): Promise<void> {
    await this.prisma.$transaction(async (tx: any) => {
      await this.lockList(tx, tenantId, data.priceListId);
      const current = await this.currentRevision(tx, tenantId, data.priceListId);
      if (!current || current.priceListId !== data.priceListId) {
        throw new NotFoundException('Price list not found');
      }
      if (!current.items.some((item: any) => item.id === data.itemId)) {
        throw new NotFoundException('Price list item not found in the current revision');
      }
      await this.insertRevision(tx, {
        tenantId,
        priceListId: data.priceListId,
        revisionNumber: Number(current.revisionNumber) + 1,
        currency: current.currency,
        validFrom: current.validFrom,
        validTo: current.validTo,
        isActive: current.isActive,
        supersedesId: current.id,
        createdById: data.createdById,
        items: current.items
          .filter((item: any) => item.id !== data.itemId)
          .map((item: any) => this.cloneItem(item, tenantId)),
      });
    });
  }

  async findItems(tenantId: string, priceListId: string): Promise<PriceListItem[]> {
    const revision = await this.currentRevision(this.prisma, tenantId, priceListId);
    if (!revision) throw new NotFoundException('Price list not found');
    return revision.items.map((item: any) => this.mapItem(item, revision.id, priceListId));
  }

  async findRevisions(tenantId: string, priceListId: string): Promise<PriceListRevision[]> {
    const revisions = await this.prisma.priceRevision.findMany({
      where: { tenantId, priceListId },
      include: { items: true, supersededBy: true },
      orderBy: { revisionNumber: 'desc' },
    });
    return revisions.map((r: any) => this.mapRevision(r));
  }

  async resolvePrices(
    tenantId: string,
    vendorId: string,
    productIds: string[],
    currency: string,
    date: Date,
  ): Promise<ResolvedSupplierPrice[]> {
    const revision = await this.prisma.priceRevision.findFirst({
      where: {
        tenantId,
        currency,
        isActive: true,
        supersededBy: null,
        priceList: { vendorId },
        AND: [
          { OR: [{ validFrom: null }, { validFrom: { lte: date } }] },
          { OR: [{ validTo: null }, { validTo: { gte: date } }] },
        ],
      },
      include: { items: true },
      orderBy: [{ validFrom: 'desc' }, { createdAt: 'desc' }],
    });
    if (!revision || !productIds.length) return [];
    return revision.items
      .filter((item: any) => productIds.includes(item.productId))
      .map((item: any) => ({
        productId: item.productId,
        unitPrice: Number(item.unitPrice),
        baseUnitCost: Number(item.baseUnitCost),
        purchaseUnit: item.purchaseUnit,
        conversionFactor: Number(item.conversionFactor),
        minQuantity:
          item.minQuantity === null || item.minQuantity === undefined
            ? null
            : Number(item.minQuantity),
        revisionId: revision.id,
        priceListId: revision.priceListId,
      }));
  }
}
