import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';

import { normalizeCurrency } from '@/common/utils/currency';
import { PrismaService } from '@/infrastructure/database/prisma.service';
import { GeoService } from '@/modules/geo/application/geo.service';

import { Branch } from '../domain/branch.entity';
import { buildInternalEan13 } from '../domain/internal-barcode';
import {
  InventoryRepository,
  WarehouseSummary,
  StockAdjustmentInput,
  MovementFilter,
  StockLotFilter,
  StockLotExpirationStatus,
  StockLotView,
} from '../domain/inventory.repository.interface';
import { ProductCategory } from '../domain/product-category.entity';
import { Product, ProductInventoryBehavior } from '../domain/product.entity';
import { ReorderPoint } from '../domain/reorder-point.entity';
import { resolveStockMovementReason } from '../domain/stock-movement-reason';
import { StockMovement } from '../domain/stock-movement.entity';
import { StockTransfer } from '../domain/stock-transfer.entity';
import { Stock } from '../domain/stock.entity';
import { StorageLocation, StorageLocationType } from '../domain/storage-location.entity';
import { Warehouse } from '../domain/warehouse.entity';

const productInclude = {
  brand: { select: { name: true } },
  category: { select: { name: true } },
  tax: { select: { name: true } },
} satisfies Prisma.ProductInclude;

type ProductRecord = Prisma.ProductGetPayload<{ include: typeof productInclude }>;

@Injectable()
export class PrismaInventoryRepository implements InventoryRepository {
  constructor(
    private readonly prisma: PrismaService,
    private readonly geo?: GeoService,
  ) {}

  async createCategory(data: {
    tenantId: string;
    name: string;
    parentId?: string | null;
    imageFileId?: string | null;
    defaultTaxId?: string | null;
    minMarginPercent?: number;
  }): Promise<ProductCategory> {
    this.requireTenant(data.tenantId);
    const record = await this.serialTransaction(async (tx) => {
      if (
        data.parentId &&
        !(await tx.productCategory.findFirst({
          where: { id: data.parentId, tenantId: data.tenantId },
        }))
      )
        throw new BadRequestException('Parent category must belong to tenant');
      if (data.imageFileId !== undefined)
        await this.assertCategoryImageFile(tx, data.tenantId, data.imageFileId);
      return tx.productCategory.create({
        data: {
          tenantId: data.tenantId,
          name: data.name,
          parentId: data.parentId ?? null,
          ...(data.imageFileId !== undefined ? { imageFileId: data.imageFileId } : {}),
          defaultTaxId: data.defaultTaxId ?? null,
          minMarginPercent: data.minMarginPercent ?? null,
        },
      });
    });
    return new ProductCategory(
      record.id,
      record.tenantId,
      record.name,
      record.parentId,
      record.imageFileId ?? null,
      record.createdAt,
      record.defaultTaxId ?? null,
      record.minMarginPercent != null ? Number(record.minMarginPercent) : null,
    );
  }

  async findAllCategories(tenantId: string): Promise<ProductCategory[]> {
    const records = await this.prisma.productCategory.findMany({
      where: { tenantId },
      orderBy: [{ name: 'asc' }],
    });
    return records.map(
      (r) =>
        new ProductCategory(
          r.id,
          r.tenantId,
          r.name,
          r.parentId,
          r.imageFileId ?? null,
          r.createdAt,
          r.defaultTaxId ?? null,
          r.minMarginPercent != null ? Number(r.minMarginPercent) : null,
        ),
    );
  }

  async findCategoryById(id: string, tenantId: string): Promise<ProductCategory | null> {
    this.requireTenant(tenantId);
    const record = await this.prisma.productCategory.findFirst({ where: { id, tenantId } });
    if (!record) return null;
    return new ProductCategory(
      record.id,
      record.tenantId,
      record.name,
      record.parentId,
      record.imageFileId ?? null,
      record.createdAt,
      record.defaultTaxId ?? null,
      record.minMarginPercent != null ? Number(record.minMarginPercent) : null,
    );
  }

  async updateCategory(
    id: string,
    data: { name?: string; parentId?: string | null; imageFileId?: string | null },
    tenantId: string,
  ): Promise<ProductCategory> {
    this.requireTenant(tenantId);
    const record = await this.serialTransaction(async (tx) => {
      const categories = await tx.productCategory.findMany({ where: { tenantId } });
      if (!categories.some((c) => c.id === id)) throw new NotFoundException('Category not found');
      const visited = new Set([id]);
      let parentId = data.parentId;
      while (parentId) {
        if (visited.has(parentId))
          throw new BadRequestException('Category hierarchy must be acyclic');
        visited.add(parentId);
        const parent = categories.find((c) => c.id === parentId);
        if (!parent) throw new BadRequestException('Parent category must belong to tenant');
        parentId = parent.parentId;
      }
      if (data.imageFileId !== undefined)
        await this.assertCategoryImageFile(tx, tenantId, data.imageFileId);
      return tx.productCategory.update({ where: { id, tenantId }, data });
    });
    return new ProductCategory(
      record.id,
      record.tenantId,
      record.name,
      record.parentId,
      record.imageFileId ?? null,
      record.createdAt,
      record.defaultTaxId ?? null,
      record.minMarginPercent != null ? Number(record.minMarginPercent) : null,
    );
  }

  async deleteCategory(id: string, tenantId: string): Promise<void> {
    this.requireTenant(tenantId);
    await this.prisma.productCategory.delete({ where: { id, tenantId } });
  }

  async countProductsByCategory(categoryId: string): Promise<number> {
    return this.prisma.product.count({ where: { categoryId } });
  }

  async countProductsByCategoryIds(categoryIds: string[]): Promise<Record<string, number>> {
    if (categoryIds.length === 0) return {};
    const rows = await this.prisma.product.groupBy({
      by: ['categoryId'],
      where: { categoryId: { in: categoryIds }, deletedAt: null },
      _count: { _all: true },
    });
    return Object.fromEntries(rows.map((row) => [row.categoryId as string, row._count._all]));
  }

  async countChildCategories(categoryId: string): Promise<number> {
    return this.prisma.productCategory.count({ where: { parentId: categoryId } });
  }

  private async assertCategoryImageFile(
    tx: Prisma.TransactionClient,
    tenantId: string,
    imageFileId?: string | null,
  ) {
    if (!imageFileId) return;
    const file = await tx.file.findFirst({
      where: { id: imageFileId, tenantId, deletedAt: null },
      select: { mimeType: true },
    });
    if (!file) throw new NotFoundException('Image file not found');
    if (!file.mimeType.startsWith('image/'))
      throw new ConflictException('Category image must be an image');
  }

  async createProduct(data: {
    tenantId: string;
    sku: string;
    barcode?: string;
    name: string;
    description?: string;
    categoryId?: string;
    unitPrice: number;
    costPrice: number;
    taxId?: string;
    isService?: boolean;
    inventoryBehavior?: ProductInventoryBehavior;
    inputBehavior?: string;
    isSellable?: boolean;
    blockOnNoStock?: boolean;
    brandId?: string;
    baseUnit?: string;
    purchaseUnit?: string;
    conversionFactor?: number;
    minStock?: number;
    maxStock?: number;
    reorderPoint?: number;
    primarySupplierId?: string;
    supplierSku?: string;
    minMarginPercent?: number;
    pricingMode?: 'FIJO' | 'POR_HORA' | 'POR_UNIDAD';
    rate?: number;
  }): Promise<Product> {
    const barcode = data.barcode?.trim();
    let record: Prisma.ProductGetPayload<{}>;
    for (let attempt = 0; ; attempt++) {
      try {
        record = await this.serialTransaction(async (tx) => {
          await this.assertProductLinks(tx, data.tenantId, data);
          const created = await tx.product.create({
            data: {
              tenantId: data.tenantId,
              sku: data.sku,
              barcode: barcode || (await this.nextInternalBarcode()),
              name: data.name,
              description: data.description ?? null,
              categoryId: data.categoryId ?? null,
              unitPrice: data.unitPrice,
              costPrice: data.costPrice,
              taxId: data.taxId ?? null,
              isService: data.inventoryBehavior
                ? data.inventoryBehavior === 'SERVICE'
                : !!data.isService,
              inventoryBehavior: data.inventoryBehavior ?? (data.isService ? 'SERVICE' : 'RESALE'),
              inputBehavior: (data.inputBehavior ?? null) as any,
              isSellable: data.isSellable ?? true,
              blockOnNoStock: data.blockOnNoStock ?? true,
              brandId: data.brandId ?? null,
              baseUnit: data.baseUnit ?? 'unidad',
              purchaseUnit: data.purchaseUnit ?? null,
              conversionFactor: data.conversionFactor ?? 1,
              minStock: data.minStock ?? 0,
              maxStock: data.maxStock ?? null,
              reorderPoint: data.reorderPoint ?? 0,
              primarySupplierId: data.primarySupplierId ?? null,
              supplierSku: data.supplierSku ?? null,
              minMarginPercent: data.minMarginPercent ?? null,
              pricingMode: data.pricingMode ?? 'FIJO',
              rate: data.rate ?? null,
            },
          });
          if (Number(created.costPrice) > 0)
            await tx.productCostHistory.create({
              data: {
                tenantId: data.tenantId,
                productId: created.id,
                unitCost: created.costPrice,
                supplierId: data.primarySupplierId ?? null,
                referenceId: created.sku,
              },
            });
          return created;
        });
        break;
      } catch (error) {
        const barcodeConflict =
          error instanceof Prisma.PrismaClientKnownRequestError &&
          error.code === 'P2002' &&
          Array.isArray(error.meta?.target) &&
          error.meta.target.includes('barcode');
        if (barcode || !barcodeConflict || attempt >= 9) throw error;
      }
    }
    return Object.assign(
      new Product(
        record.id,
        record.tenantId,
        record.sku,
        record.name,
        record.description,
        record.categoryId,
        Number(record.unitPrice),
        Number(record.costPrice),
        record.taxId,
        record.isService,
        record.isActive,
        record.createdAt,
        record.updatedAt,
        record.deletedAt,
        record.barcode,
        record.inventoryBehavior,
        record.blockOnNoStock,
      ),
      {
        inputBehavior: record.inputBehavior,
        isSellable: record.isSellable,
      },
    );
  }

  async findAllProducts(
    tenantId: string,
    filter?: {
      categoryId?: string;
      brandId?: string;
      isActive?: boolean;
      search?: string;
      supplierId?: string;
      sellableOnly?: boolean;
      page?: number;
      pageSize?: number;
      sortBy?: string;
      sortDir?: 'asc' | 'desc';
    },
  ): Promise<{ items: Product[]; total: number }> {
    const where: any = { tenantId, deletedAt: null };
    if (filter?.categoryId) where.categoryId = filter.categoryId;
    if (filter?.brandId) where.brandId = filter.brandId;
    if (filter?.isActive !== undefined) where.isActive = filter.isActive;
    if (filter?.sellableOnly) where.isSellable = true;
    if (filter?.search) {
      where.OR = [
        { name: { contains: filter.search, mode: 'insensitive' } },
        { sku: { contains: filter.search, mode: 'insensitive' } },
        { barcode: { contains: filter.search, mode: 'insensitive' } },
      ];
    }
    if (filter?.supplierId) {
      const supplierFilter = {
        OR: [
          { primarySupplierId: filter.supplierId },
          { supplierLinks: { some: { partnerId: filter.supplierId, isActive: true } } },
        ],
      };
      if (where.OR) where.AND = [supplierFilter];
      else where.OR = supplierFilter.OR;
    }
    const page = filter?.page ?? 1;
    const pageSize = filter?.pageSize ?? 50;
    const skip = (page - 1) * pageSize;
    const sortMap: Record<string, string> = {
      sku: 'sku',
      name: 'name',
      unitPrice: 'unitPrice',
      costPrice: 'costPrice',
      averageCost: 'costPrice',
    };
    const orderBy: any[] = [];
    const sf = filter?.sortBy;
    const sd = filter?.sortDir;
    const mapped = sf ? sortMap[sf] : null;
    orderBy.push(mapped ? { [mapped]: sd === 'desc' ? 'desc' : 'asc' } : { name: 'asc' });
    orderBy.push({ id: 'asc' });
    const [records, total] = await this.prisma.$transaction([
      this.prisma.product.findMany({
        where,
        orderBy,
        skip,
        take: pageSize,
        include: {
          brand: { select: { name: true } },
          category: { select: { name: true } },
          stock: { select: { quantity: true } },
          tax: { select: { rate: true } },
          ...(filter?.supplierId
            ? {
                supplierLinks: {
                  where: { partnerId: filter.supplierId, isActive: true },
                  select: {
                    partnerId: true,
                    supplierSku: true,
                    unitCost: true,
                    leadTimeDays: true,
                  },
                  take: 1,
                },
              }
            : {}),
        },
      }),
      this.prisma.product.count({ where }),
    ]);
    const items = records.map((r) => {
      const stockQty = r.stock?.reduce?.((sum, s) => sum + Number(s.quantity), 0) ?? 0;
      const supplierLink = (r as any).supplierLinks?.[0];
      return Object.assign(
        new Product(
          r.id,
          r.tenantId,
          r.sku,
          r.name,
          r.description,
          r.categoryId,
          Number(r.unitPrice),
          Number(r.costPrice),
          r.taxId,
          r.isService,
          r.isActive,
          r.createdAt,
          r.updatedAt,
          r.deletedAt,
          r.barcode,
          r.inventoryBehavior,
          r.blockOnNoStock,
        ),
        {
          inputBehavior: r.inputBehavior,
          isSellable: r.isSellable,
          brandId: r.brandId,
          brand: r.brand?.name ?? '',
          category: r.category?.name ?? '',
          stock: stockQty,
          taxRate: Number((r as any).tax?.rate ?? 0),
          supplierId: filter?.supplierId ?? null,
          supplierSku: supplierLink?.supplierSku ?? r.supplierSku ?? null,
          supplierUnitCost:
            supplierLink?.unitCost != null ? Number(supplierLink.unitCost) : r.costPrice,
          supplierLeadTimeDays: supplierLink?.leadTimeDays ?? null,
          baseUnit: r.baseUnit,
          purchaseUnit: r.purchaseUnit,
          conversionFactor: r.conversionFactor,
          imageUrl: r.imageUrl,
        },
      );
    });
    return { items, total };
  }

  async findProductById(id: string, tenantId: string): Promise<Product | null> {
    this.requireTenant(tenantId);
    const record = await this.prisma.product.findFirst({
      where: { id, tenantId, deletedAt: null },
      include: productInclude,
    });
    if (!record) return null;
    return this.toProduct(record);
  }

  async updateProduct(
    id: string,
    data: Partial<Omit<Product, 'id' | 'tenantId' | 'createdAt'>> & Record<string, any>,
    tenantId: string,
    userId?: string,
  ): Promise<Product> {
    this.requireTenant(tenantId);
    const record = await this.serialTransaction(async (tx) => {
      const before = await tx.product.findFirst({ where: { id, tenantId, deletedAt: null } });
      if (!before) throw new NotFoundException('Product not found');
      await this.assertProductLinks(tx, tenantId, data);
      const updated = await tx.product.update({
        where: { id, tenantId },
        data: data as Prisma.ProductUncheckedUpdateInput,
        include: productInclude,
      });
      if (data.costPrice !== undefined && Number(before.costPrice) !== Number(updated.costPrice))
        await tx.productCostHistory.create({
          data: {
            tenantId,
            productId: id,
            unitCost: updated.costPrice,
            supplierId: updated.primarySupplierId ?? null,
            createdById: userId ?? null,
          },
        });
      return updated;
    });
    return this.toProduct(record);
  }

  private async assertProductLinks(
    tx: Prisma.TransactionClient,
    tenantId: string,
    data: Record<string, any>,
  ) {
    this.requireTenant(tenantId);
    if (
      data.categoryId &&
      !(await tx.productCategory.findFirst({ where: { id: data.categoryId, tenantId } }))
    )
      throw new BadRequestException('Category must belong to tenant');
    if (
      data.brandId &&
      !(await tx.productBrand.findFirst({ where: { id: data.brandId, tenantId, isActive: true } }))
    )
      throw new BadRequestException('Brand must be active and belong to tenant');
    if (
      data.taxId &&
      !(await tx.localizationTax.findFirst({ where: { id: data.taxId, tenantId, isActive: true } }))
    )
      throw new BadRequestException('Tax must be active and belong to tenant');
    if (
      data.primarySupplierId &&
      !(await tx.partner.findFirst({
        where: {
          id: data.primarySupplierId,
          tenantId,
          status: 'ACTIVE',
          deletedAt: null,
          roles: { some: { role: 'SUPPLIER' } },
        },
      }))
    )
      throw new BadRequestException('Supplier must be active and belong to tenant');
  }

  async generateProductBarcode(tenantId: string, id: string): Promise<Product> {
    const where = { id, tenantId, deletedAt: null };
    for (let attempt = 0; attempt < 10; attempt++) {
      const current = await this.prisma.product.findFirst({ where, include: productInclude });
      if (!current) throw new NotFoundException('Product not found');
      if (current.barcode?.trim()) return this.toProduct(current);
      try {
        const { count } = await this.prisma.product.updateMany({
          where: { ...where, barcode: current.barcode },
          data: { barcode: await this.nextInternalBarcode() },
        });
        if (count === 0) continue;
        const record = await this.prisma.product.findFirst({ where, include: productInclude });
        if (!record) throw new NotFoundException('Product not found');
        if (record.barcode?.trim()) return this.toProduct(record);
      } catch (error) {
        const barcodeConflict =
          error instanceof Prisma.PrismaClientKnownRequestError &&
          error.code === 'P2002' &&
          Array.isArray(error.meta?.target) &&
          error.meta.target.includes('barcode');
        if (!barcodeConflict || attempt >= 9) throw error;
      }
    }
    throw new ConflictException('Product changed while generating barcode; try again');
  }

  private async nextInternalBarcode(): Promise<string> {
    try {
      const [row] = await this.prisma.$queryRaw<
        { nextval: bigint }[]
      >`SELECT nextval('internal_barcode_seq')`;
      return buildInternalEan13(Number(row.nextval));
    } catch (error) {
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === 'P2010' &&
        error.meta?.code === '2200H'
      ) {
        throw new ConflictException('Internal barcode sequence exhausted');
      }
      throw error;
    }
  }

  private toProduct(record: ProductRecord): Product {
    return Object.assign(
      new Product(
        record.id,
        record.tenantId,
        record.sku,
        record.name,
        record.description,
        record.categoryId,
        Number(record.unitPrice),
        Number(record.costPrice),
        record.taxId,
        record.isService,
        record.isActive,
        record.createdAt,
        record.updatedAt,
        record.deletedAt,
        record.barcode,
        record.inventoryBehavior,
        record.blockOnNoStock,
      ),
      {
        inputBehavior: record.inputBehavior,
        isSellable: record.isSellable,
        brandId: record.brandId,
        brand: record.brand?.name ?? '',
        category: record.category?.name ?? '',
        taxName: record.tax?.name ?? '',
        baseUnit: record.baseUnit,
        purchaseUnit: record.purchaseUnit,
        conversionFactor: record.conversionFactor,
        minStock: record.minStock,
        maxStock: record.maxStock,
        reorderPoint: record.reorderPoint,
        supplierSku: record.supplierSku,
        primarySupplierId: record.primarySupplierId,
        imageUrl: record.imageUrl,
      },
    );
  }

  async softDeleteProduct(id: string, tenantId: string): Promise<void> {
    this.requireTenant(tenantId);
    await this.prisma.product.update({
      where: { id, tenantId },
      data: { deletedAt: new Date(), isActive: false },
    });
  }

  async createWarehouse(data: {
    tenantId: string;
    name: string;
    code?: string;
    branchId?: string;
  }): Promise<Warehouse> {
    const record = await this.prisma.warehouse.create({
      data: {
        tenantId: data.tenantId,
        name: data.name,
        code: data.code ?? null,
        branchId: data.branchId ?? null,
      },
    });
    return this.toWarehouse(record);
  }

  async findAllWarehouses(tenantId: string, includeInactive = false): Promise<Warehouse[]> {
    const records = await this.prisma.warehouse.findMany({
      where: { tenantId, ...(includeInactive ? {} : { isActive: true }) },
      orderBy: [{ name: 'asc' }],
    });
    return records.map((r) => this.toWarehouse(r));
  }

  async findWarehouseById(id: string): Promise<Warehouse | null> {
    const record = await this.prisma.warehouse.findUnique({ where: { id } });
    return record ? this.toWarehouse(record) : null;
  }

  async updateWarehouse(
    id: string,
    data: { name?: string; code?: string | null; branchId?: string | null; isActive?: boolean },
  ): Promise<Warehouse> {
    const record = await this.prisma.warehouse.update({ where: { id }, data });
    return this.toWarehouse(record);
  }

  async softDeleteWarehouse(id: string): Promise<void> {
    await this.prisma.warehouse.update({ where: { id }, data: { isActive: false } });
  }

  async setDefaultWarehouse(tenantId: string, warehouseId: string): Promise<void> {
    await this.prisma.tenant.update({
      where: { id: tenantId },
      data: { defaultWarehouseId: warehouseId },
    });
  }

  async getDefaultWarehouse(tenantId: string): Promise<Warehouse | null> {
    const tenant = await this.prisma.tenant.findUnique({
      where: { id: tenantId },
      select: { defaultWarehouse: true },
    });
    return tenant?.defaultWarehouse ? this.toWarehouse(tenant.defaultWarehouse) : null;
  }

  async getWarehouseSummary(tenantId: string, warehouseId: string): Promise<WarehouseSummary> {
    const [warehouse, tenant, products] = await Promise.all([
      this.prisma.warehouse.findFirst({
        where: { id: warehouseId, tenantId },
        select: { id: true },
      }),
      this.prisma.tenant.findUniqueOrThrow({
        where: { id: tenantId },
        select: { baseCurrency: true, referenceCurrency: true },
      }),
      this.prisma.product.findMany({
        where: { tenantId, deletedAt: null, isActive: true, isService: false },
        select: {
          id: true,
          categoryId: true,
          costPrice: true,
          minStock: true,
          maxStock: true,
          reorderPoint: true,
          category: { select: { name: true } },
          stock: { where: { warehouseId }, select: { quantity: true } },
          reorderPoints: {
            where: { warehouseId, isActive: true },
            select: { minQuantity: true, maxQuantity: true },
          },
        },
      }),
    ]);

    if (!warehouse) throw new NotFoundException('Warehouse not found');

    const health = { healthy: 0, low: 0, out: 0, overstock: 0 };
    const categoryMap = new Map<
      string | null,
      { categoryId: string | null; name: string | null; units: number; value: number }
    >();
    let skuCount = 0;
    let totalUnits = 0;
    let totalValue = 0;

    for (const product of products) {
      if (product.stock.length === 0) continue;
      const quantity = Math.max(
        0,
        product.stock.reduce((sum, s) => sum + Number(s.quantity), 0),
      );

      const local = product.reorderPoints[0];
      const minThreshold = local
        ? Number(local.minQuantity)
        : Math.max(Number(product.minStock), Number(product.reorderPoint));
      const maxThreshold = local
        ? Number(local.maxQuantity)
        : product.maxStock == null
          ? null
          : Number(product.maxStock);

      if (quantity <= 0) health.out += 1;
      else if (maxThreshold !== null && quantity > maxThreshold) health.overstock += 1;
      else if (quantity <= minThreshold) health.low += 1;
      else health.healthy += 1;

      const value = quantity * Number(product.costPrice);
      skuCount += 1;
      totalUnits = new Prisma.Decimal(totalUnits).plus(quantity).toNumber();
      totalValue += value;

      const entry = categoryMap.get(product.categoryId) ?? {
        categoryId: product.categoryId,
        name: product.category?.name ?? null,
        units: 0,
        value: 0,
      };
      entry.units = new Prisma.Decimal(entry.units).plus(quantity).toNumber();
      entry.value += value;
      categoryMap.set(product.categoryId, entry);
    }

    const round2 = (n: number) => Math.round(n * 100) / 100;

    return {
      warehouseId,
      skuCount,
      totalUnits,
      totalValue: round2(totalValue),
      currency: normalizeCurrency(tenant.referenceCurrency, tenant.baseCurrency),
      health,
      categories: Array.from(categoryMap.values())
        .map((c) => ({ ...c, value: round2(c.value) }))
        .sort((a, b) => b.value - a.value),
    };
  }

  async createStorageLocation(data: {
    tenantId: string;
    warehouseId: string;
    parentId: string | null;
    type: StorageLocationType;
    code: string;
    name?: string | null;
    path: string;
  }): Promise<StorageLocation> {
    const record = await this.serialTransaction(async (tx) => {
      await this.assertActiveWarehouse(tx, data.tenantId, data.warehouseId);
      const parent = data.parentId
        ? await tx.storageLocation.findFirst({
            where: {
              id: data.parentId,
              tenantId: data.tenantId,
              warehouseId: data.warehouseId,
              isActive: true,
            },
          })
        : null;
      if (data.parentId && !parent)
        throw new BadRequestException('Parent location must be active and belong to warehouse');
      try {
        StorageLocation.assertValidParent(data.type, parent?.type ?? null);
      } catch (error) {
        throw new BadRequestException((error as Error).message);
      }
      if (!data.code.trim() || data.code.includes('/'))
        throw new BadRequestException('Invalid location code');
      return tx.storageLocation.create({
        data: {
          ...data,
          path: StorageLocation.buildPath(parent?.path ?? null, data.code),
          name: data.name ?? null,
        },
      });
    });
    return this.toStorageLocation(record);
  }

  async findStorageLocationById(id: string): Promise<StorageLocation | null> {
    const record = await this.prisma.storageLocation.findUnique({ where: { id } });
    return record ? this.toStorageLocation(record) : null;
  }

  async findStorageLocationByPath(
    warehouseId: string,
    path: string,
  ): Promise<StorageLocation | null> {
    const record = await this.prisma.storageLocation.findUnique({
      where: { warehouseId_path: { warehouseId, path } },
    });
    return record ? this.toStorageLocation(record) : null;
  }

  async findStorageLocationsByWarehouse(warehouseId: string): Promise<StorageLocation[]> {
    const records = await this.prisma.storageLocation.findMany({
      where: { warehouseId },
      orderBy: [{ path: 'asc' }],
    });
    return records.map((r) => this.toStorageLocation(r));
  }

  async findStorageLocationSiblings(
    warehouseId: string,
    parentId: string | null,
  ): Promise<StorageLocation[]> {
    const records = await this.prisma.storageLocation.findMany({
      where: { warehouseId, parentId },
      orderBy: [{ path: 'asc' }],
    });
    return records.map((r) => this.toStorageLocation(r));
  }

  async findStorageLocationChildren(parentId: string): Promise<StorageLocation[]> {
    const records = await this.prisma.storageLocation.findMany({
      where: { parentId },
      orderBy: [{ path: 'asc' }],
    });
    return records.map((r) => this.toStorageLocation(r));
  }

  async updateStorageLocation(
    id: string,
    data: { code?: string; name?: string | null; isActive?: boolean; path?: string },
  ): Promise<StorageLocation> {
    const record = await this.prisma.storageLocation.update({ where: { id }, data });
    return this.toStorageLocation(record);
  }

  async softDeleteStorageLocation(id: string): Promise<void> {
    await this.prisma.storageLocation.update({ where: { id }, data: { isActive: false } });
  }

  private async assertActiveWarehouse(tx: Prisma.TransactionClient, tenantId: string, id: string) {
    this.requireTenant(tenantId);
    const warehouse = await tx.warehouse.findFirst({ where: { id, tenantId, isActive: true } });
    if (!warehouse) throw new BadRequestException('Warehouse must be active and belong to tenant');
    if (
      warehouse.branchId &&
      !(await tx.branch.findFirst({ where: { id: warehouse.branchId, tenantId, isActive: true } }))
    )
      throw new BadRequestException('Branch must be active and belong to tenant');
    return warehouse;
  }

  async rewriteStorageLocation(
    id: string,
    tenantId: string,
    data: { code?: string; name?: string | null; isActive?: boolean },
  ): Promise<StorageLocation> {
    this.requireTenant(tenantId);
    return this.serialTransaction(async (tx) => {
      const location = await tx.storageLocation.findFirst({ where: { id, tenantId } });
      if (!location) throw new NotFoundException('Storage location not found');
      const nodes = await tx.storageLocation.findMany({
        where: { tenantId, warehouseId: location.warehouseId },
      });
      if (data.isActive === false && nodes.some((node) => node.parentId === id && node.isActive))
        throw new BadRequestException('No se puede desactivar una ubicación con hijos activos');
      if (data.isActive === true || data.code !== undefined) {
        await this.assertActiveWarehouse(tx, tenantId, location.warehouseId);
        let parentId = location.parentId;
        const visited = new Set([id]);
        while (parentId) {
          const parent = nodes.find((node) => node.id === parentId);
          if (!parent || !parent.isActive || visited.has(parentId))
            throw new BadRequestException('All parent locations must be active');
          visited.add(parentId);
          parentId = parent.parentId;
        }
      }
      const parent = nodes.find((node) => node.id === location.parentId);
      const code = data.code?.trim() ?? location.code;
      if (!code || code.includes('/')) throw new BadRequestException('Invalid location code');
      const path = StorageLocation.buildPath(parent?.path ?? null, code);
      const updated = await tx.storageLocation.update({
        where: { id, tenantId },
        data: { ...data, code, path },
      });
      if (path !== location.path) {
        for (const node of nodes.filter((node) => node.path.startsWith(`${location.path}/`))) {
          await tx.storageLocation.update({
            where: { id: node.id, tenantId },
            data: { path: `${path}${node.path.slice(location.path.length)}` },
          });
        }
      }
      return this.toStorageLocation(updated);
    });
  }

  async generateStorageLocations(
    tenantId: string,
    warehouseId: string,
    input: { aisles: number; shelves: number; levels: number; bins: number },
  ): Promise<{ created: number; total: number }> {
    this.requireTenant(tenantId);
    const shelfCount = input.aisles * input.shelves;
    const levelCount = shelfCount * input.levels;
    if (
      ![input.aisles, input.shelves, input.levels, input.bins].every(
        (n) => Number.isSafeInteger(n) && n > 0,
      ) ||
      input.aisles + shelfCount + levelCount + levelCount * input.bins > 5000
    )
      throw new BadRequestException(
        'Location generation exceeds 5000 nodes or contains invalid counts',
      );
    for (let attempt = 0; ; attempt++) {
      try {
        return await this.serialTransaction(async (tx) => {
          await this.assertActiveWarehouse(tx, tenantId, warehouseId);
          const existing = await tx.storageLocation.findMany({ where: { tenantId, warehouseId } });
          const byPath = new Map(
            existing.map((node) => [
              node.path,
              { id: node.id, path: node.path, type: node.type, isActive: node.isActive },
            ]),
          );
          const added: Prisma.StorageLocationCreateManyInput[] = [];
          const ensure = (
            type: StorageLocationType,
            index: number,
            parent: { id: string; path: string } | null,
          ) => {
            const code = StorageLocation.codeForIndex(type, index);
            const path = StorageLocation.buildPath(parent?.path ?? null, code);
            const found = byPath.get(path);
            if (found) {
              if (!found.isActive || found.type !== type)
                throw new BadRequestException(
                  'Existing generated location must be active and have the expected type',
                );
              return found;
            }
            const node = { id: crypto.randomUUID(), path, type, isActive: true };
            added.push({ ...node, code, tenantId, warehouseId, parentId: parent?.id ?? null });
            byPath.set(path, node);
            return node;
          };
          for (let a = 0; a < input.aisles; a++) {
            const aisle = ensure('AISLE', a, null);
            for (let s = 0; s < input.shelves; s++) {
              const shelf = ensure('SHELF', s, aisle);
              for (let l = 0; l < input.levels; l++) {
                const level = ensure('LEVEL', l, shelf);
                for (let b = 0; b < input.bins; b++) ensure('BIN', b, level);
              }
            }
          }
          if (added.length) await tx.storageLocation.createMany({ data: added });
          return { created: added.length, total: existing.length + added.length };
        });
      } catch (error: any) {
        if (error?.code !== 'P2002' || attempt >= 3) throw error;
      }
    }
  }

  private toWarehouse(record: {
    id: string;
    tenantId: string;
    name: string;
    branchId: string | null;
    code: string | null;
    isActive: boolean;
    createdAt: Date;
  }): Warehouse {
    return new Warehouse(
      record.id,
      record.tenantId,
      record.name,
      record.branchId,
      record.code,
      record.isActive,
      record.createdAt,
    );
  }

  private toStorageLocation(record: {
    id: string;
    tenantId: string;
    warehouseId: string;
    parentId: string | null;
    type: StorageLocationType;
    code: string;
    name: string | null;
    path: string;
    isActive: boolean;
    createdAt: Date;
    updatedAt: Date;
  }): StorageLocation {
    return new StorageLocation(
      record.id,
      record.tenantId,
      record.warehouseId,
      record.parentId,
      record.type,
      record.code,
      record.name,
      record.path,
      record.isActive,
      record.createdAt,
      record.updatedAt,
    );
  }

  private toBranch(r: any): Branch {
    return new Branch(
      r.id,
      r.tenantId,
      r.name,
      r.code,
      r.address,
      r.city,
      r.state,
      r.phone,
      r.managerEmployeeId,
      r.isActive,
      r.createdAt,
      r.taxRegimeId ?? null,
      r.timezone ?? null,
      r.fiscalCutoffTime ?? null,
      r.addressId ?? null,
      r.addressRef
        ? {
            country: r.addressRef.country,
            stateCode: r.addressRef.stateCode,
            cityId: r.addressRef.cityId,
            state: r.addressRef.state,
            city: r.addressRef.city,
            addressLine: r.addressRef.addressLine,
            reference: r.addressRef.reference,
            postalCode: r.addressRef.postalCode,
            latitude: r.addressRef.latitude ?? null,
            longitude: r.addressRef.longitude ?? null,
            geoPrecision: r.addressRef.geoPrecision ?? null,
            geocodedAt: r.addressRef.geocodedAt ?? null,
          }
        : null,
    );
  }

  async createBranch(data: {
    tenantId: string;
    name: string;
    code?: string;
    address?: string;
    city?: string;
    state?: string;
    phone?: string;
    addressInput?: import('@/modules/geo/domain/address-data').AddressData;
    managerEmployeeId?: string;
    taxRegimeId?: string;
    timezone?: string;
    fiscalCutoffTime?: string;
  }): Promise<Branch> {
    const { addressInput, address, city, state, ...fields } = data;
    const resolved = addressInput ? await this.geo!.resolve(addressInput) : null;
    const record = await this.prisma.$transaction(async (tx) => {
      let addressId: string | null = null;
      if (resolved && addressInput) {
        const created = await tx.address.create({
          data: {
            tenantId: data.tenantId,
            type: 'BRANCH',
            country: resolved.countryIso2,
            stateCode: resolved.stateCode,
            cityId: resolved.cityId,
            state: resolved.stateName,
            city: resolved.cityName,
            addressLine: addressInput.addressLine.trim(),
            reference: addressInput.reference?.trim() || null,
            postalCode: addressInput.postalCode?.trim() || null,
            latitude: resolved.latitude,
            longitude: resolved.longitude,
            geoPrecision: resolved.geoPrecision,
            geocodedAt: resolved.geocodedAt,
          },
        });
        addressId = created.id;
      }
      return tx.branch.create({
        data: {
          ...fields,
          address:
            address ??
            (addressInput
              ? [addressInput.addressLine.trim(), addressInput.reference?.trim()]
                  .filter(Boolean)
                  .join(', ')
              : null),
          city: city ?? resolved?.cityName ?? null,
          state: state ?? resolved?.stateName ?? null,
          addressId,
          code: fields.code ?? null,
          managerEmployeeId: fields.managerEmployeeId ?? null,
          taxRegimeId: fields.taxRegimeId ?? null,
          timezone: fields.timezone ?? null,
          fiscalCutoffTime: fields.fiscalCutoffTime ?? null,
        },
      });
    });
    return this.toBranch(record);
  }

  async findAllBranches(tenantId: string, includeInactive = false): Promise<Branch[]> {
    const records = await this.prisma.branch.findMany({
      where: { tenantId, ...(includeInactive ? {} : { isActive: true }) },
      orderBy: [{ name: 'asc' }],
      include: { addressRef: true },
    });
    return records.map((r) => this.toBranch(r));
  }

  async findBranchById(id: string): Promise<Branch | null> {
    const record = await this.prisma.branch.findUnique({
      where: { id },
      include: { addressRef: true },
    });
    return record ? this.toBranch(record) : null;
  }

  async updateBranch(
    id: string,
    data: {
      name?: string;
      code?: string | null;
      address?: string | null;
      city?: string | null;
      state?: string | null;
      phone?: string | null;
      addressInput?: import('@/modules/geo/domain/address-data').AddressData;
      managerEmployeeId?: string | null;
      taxRegimeId?: string | null;
      timezone?: string | null;
      fiscalCutoffTime?: string | null;
      isActive?: boolean;
    },
  ): Promise<Branch> {
    const { addressInput, address, city, state, ...fields } = data;
    const current = addressInput
      ? await this.prisma.branch.findUnique({
          where: { id },
          select: { tenantId: true, addressId: true },
        })
      : null;
    const updateData: any = { ...fields, address, city, state };
    if (addressInput && current) {
      const resolved = await this.geo!.resolve(addressInput);
      const created = await this.prisma.address.create({
        data: {
          tenantId: current.tenantId,
          type: 'BRANCH',
          country: resolved.countryIso2,
          stateCode: resolved.stateCode,
          cityId: resolved.cityId,
          state: resolved.stateName,
          city: resolved.cityName,
          addressLine: addressInput.addressLine.trim(),
          reference: addressInput.reference?.trim() || null,
          postalCode: addressInput.postalCode?.trim() || null,
          latitude: resolved.latitude,
          longitude: resolved.longitude,
          geoPrecision: resolved.geoPrecision,
          geocodedAt: resolved.geocodedAt,
        },
      });
      updateData.addressId = created.id;
      updateData.address =
        address ??
        [addressInput.addressLine.trim(), addressInput.reference?.trim()]
          .filter(Boolean)
          .join(', ');
      updateData.city = city ?? resolved.cityName;
      updateData.state = state ?? resolved.stateName;
      if (current.addressId) {
        await this.prisma.address.update({
          where: { id: current.addressId },
          data: { deletedAt: new Date() },
        });
      }
    }
    const record = await this.prisma.branch.update({ where: { id }, data: updateData });
    return this.toBranch(record);
  }

  async softDeleteBranch(id: string): Promise<void> {
    await this.prisma.branch.update({ where: { id }, data: { isActive: false } });
  }

  async countActiveWarehousesByBranch(branchId: string): Promise<number> {
    return this.prisma.warehouse.count({ where: { branchId, isActive: true } });
  }

  async employeeBelongsToTenant(tenantId: string, employeeId: string): Promise<boolean> {
    const employee = await this.prisma.employee.findFirst({
      where: { id: employeeId, tenantId, deletedAt: null },
      select: { id: true },
    });
    return employee !== null;
  }

  async getStock(productId: string, warehouseId: string, tenantId: string): Promise<Stock | null> {
    this.requireTenant(tenantId);
    const record = await this.prisma.stock.findFirst({
      where: { productId, warehouseId, product: { tenantId }, warehouse: { tenantId } },
    });
    return record ? this.toStock(record) : null;
  }

  async getBalanceWithInTransit(
    tenantId: string,
    productId: string,
    warehouseId: string,
  ): Promise<{
    productId: string;
    warehouseId: string;
    quantity: number;
    committedQuantity: number;
    availableQuantity: number;
    inTransit: number;
  }> {
    this.requireTenant(tenantId);
    const stock = await this.getStock(productId, warehouseId, tenantId);
    const quantity = stock?.quantity ?? 0;
    const committedQuantity = stock?.committedQuantity ?? 0;

    const transfers = await this.prisma.stockTransfer.findMany({
      where: { tenantId, status: 'in_transit', toWarehouseId: warehouseId, productId },
    });
    const inTransit = transfers.reduce(
      (sum, t) =>
        sum + Number(t.quantity) - Number(t.receivedQuantity) - Number(t.shortageQuantity),
      0,
    );

    return {
      productId,
      warehouseId,
      quantity,
      committedQuantity,
      availableQuantity: Math.max(0, quantity - committedQuantity),
      inTransit: Math.max(0, inTransit),
    };
  }

  private requireTenant(tenantId: string): void {
    if (!tenantId) throw new BadRequestException('Tenant context is required');
  }

  private toStock(record: {
    id: string;
    productId: string;
    warehouseId: string;
    quantity: Prisma.Decimal | number;
    committedQuantity?: Prisma.Decimal | number | null;
    createdAt: Date;
    updatedAt: Date;
  }): Stock {
    return new Stock(
      record.id,
      record.productId,
      record.warehouseId,
      Number(record.quantity),
      record.createdAt,
      record.updatedAt,
      Number(record.committedQuantity ?? 0),
    );
  }

  private async assertStockResources(
    tx: Prisma.TransactionClient,
    tenantId: string,
    productId: string,
    warehouseId: string,
  ): Promise<void> {
    this.requireTenant(tenantId);
    const product = await tx.product.findFirst({
      where: { id: productId, tenantId, deletedAt: null, isActive: true, isService: false },
    });
    if (!product) throw new NotFoundException('Active stock product not found');
    const warehouse = await tx.warehouse.findFirst({
      where: { id: warehouseId, tenantId, isActive: true },
    });
    if (!warehouse) throw new NotFoundException('Active warehouse not found');
    if (warehouse.branchId) {
      const branch = await tx.branch.findFirst({
        where: { id: warehouse.branchId, tenantId, isActive: true },
      });
      if (!branch)
        throw new BadRequestException('Warehouse branch must be active and belong to tenant');
    }
  }

  private async serialTransaction<T>(fn: (tx: Prisma.TransactionClient) => Promise<T>): Promise<T> {
    for (let attempt = 0; ; attempt++) {
      try {
        return await this.prisma.$transaction(fn, {
          isolationLevel: Prisma.TransactionIsolationLevel.Serializable,
          timeout: 30000,
        });
      } catch (error: any) {
        if (error?.code !== 'P2034' || attempt >= 3) throw error;
      }
    }
  }

  async adjustStockAtomic(data: StockAdjustmentInput): Promise<Stock> {
    try {
      return await this.serialTransaction(async (tx) => this.applyStockAdjustment(tx, data));
    } catch (error: any) {
      const operationKey = this.stockOperationKey(data);
      if (operationKey && error?.code === 'P2002') {
        const existing = await this.prisma.stockMovement.findUnique({ where: { operationKey } });
        if (existing) return this.replayStockMovement(existing, data);
      }
      throw error;
    }
  }

  async adjustStockInTransaction(
    tx: Prisma.TransactionClient,
    data: StockAdjustmentInput,
  ): Promise<Stock> {
    try {
      return await this.applyStockAdjustment(tx, data);
    } catch (error: any) {
      const operationKey = this.stockOperationKey(data);
      if (operationKey && error?.code === 'P2002') {
        const existing = await tx.stockMovement.findUnique({ where: { operationKey } });
        if (existing) return this.replayStockMovement(existing, data);
      }
      throw error;
    }
  }

  async reserveStock(data: {
    tenantId: string;
    productId: string;
    warehouseId: string;
    quantity: number;
  }): Promise<Stock> {
    if (!data.tenantId) throw new BadRequestException('Tenant context is required');
    if (!Number.isFinite(data.quantity) || data.quantity <= 0) {
      throw new BadRequestException('Quantity must be positive and finite');
    }

    return this.serialTransaction(async (tx) => {
      await this.assertStockResources(tx, data.tenantId, data.productId, data.warehouseId);
      const where = { productId: data.productId, warehouseId: data.warehouseId };
      await tx.stock.upsert({
        where: { productId_warehouseId: where },
        update: {},
        create: { ...where, quantity: 0, committedQuantity: 0 },
      });
      const current = await tx.stock.findUniqueOrThrow({ where: { productId_warehouseId: where } });
      const available = Number(current.quantity) - Number(current.committedQuantity ?? 0);
      if (available < data.quantity) {
        throw new BadRequestException('Insufficient available stock');
      }

      const updated = await tx.stock.updateMany({
        where: {
          ...where,
          quantity: current.quantity,
          committedQuantity: current.committedQuantity,
        },
        data: { committedQuantity: { increment: data.quantity } },
      });
      if (updated.count !== 1) {
        throw new ConflictException('Stock changed while reserving; try again');
      }

      const stock = await tx.stock.findUniqueOrThrow({ where: { productId_warehouseId: where } });
      if (Number(stock.quantity) < Number(stock.committedQuantity ?? 0)) {
        throw new BadRequestException('Insufficient available stock');
      }
      return this.toStock(stock);
    });
  }

  async releaseStockReservation(data: {
    tenantId: string;
    productId: string;
    warehouseId: string;
    quantity: number;
  }): Promise<Stock | null> {
    if (!data.tenantId) throw new BadRequestException('Tenant context is required');
    if (!Number.isFinite(data.quantity) || data.quantity <= 0) {
      throw new BadRequestException('Quantity must be positive and finite');
    }

    return this.serialTransaction(async (tx) => {
      await this.assertStockResources(tx, data.tenantId, data.productId, data.warehouseId);
      const where = { productId: data.productId, warehouseId: data.warehouseId };
      const current = await tx.stock.findUnique({ where: { productId_warehouseId: where } });
      if (!current) return null;

      const committed = Number(current.committedQuantity ?? 0);
      const releaseQty = Math.min(data.quantity, committed);
      if (releaseQty <= 0) return this.toStock(current);

      const updated = await tx.stock.updateMany({
        where: {
          ...where,
          quantity: current.quantity,
          committedQuantity: current.committedQuantity,
        },
        data: { committedQuantity: { decrement: releaseQty } },
      });
      if (updated.count !== 1) {
        throw new ConflictException('Stock changed while releasing reservation; try again');
      }
      const stock = await tx.stock.findUniqueOrThrow({ where: { productId_warehouseId: where } });
      return this.toStock(stock);
    });
  }

  private stockOperationKey(data: StockAdjustmentInput): string | null {
    return data.operationId ? JSON.stringify([data.tenantId, data.operationId]) : null;
  }

  private replayStockMovement(
    movement: Prisma.StockMovementGetPayload<{}>,
    data: StockAdjustmentInput,
  ): Stock {
    if (
      movement.productId !== data.productId ||
      movement.warehouseId !== data.warehouseId ||
      movement.type !== data.type ||
      Number(movement.quantity) !== data.quantity ||
      movement.referenceType !== (data.referenceType ?? 'adjustment') ||
      movement.referenceId !== (data.referenceId ?? data.reason ?? null)
    ) {
      throw new ConflictException('Operation ID already used for a different stock effect');
    }
    return new Stock(
      movement.id,
      movement.productId,
      movement.warehouseId,
      Number(movement.balanceAfter!),
      movement.createdAt,
      movement.createdAt,
    );
  }

  private async applyStockAdjustment(
    tx: Prisma.TransactionClient,
    data: StockAdjustmentInput,
  ): Promise<Stock> {
    this.requireTenant(data.tenantId);
    if (!Number.isFinite(data.quantity) || data.quantity <= 0)
      throw new BadRequestException('Quantity must be positive and finite');
    if (!['in', 'out'].includes(data.type))
      throw new BadRequestException('Invalid adjustment type');
    const operationKey = this.stockOperationKey(data);
    await this.assertStockResources(tx, data.tenantId, data.productId, data.warehouseId);
    if (operationKey) {
      const existing = await tx.stockMovement.findUnique({ where: { operationKey } });
      if (existing) return this.replayStockMovement(existing, data);
    }
    const where = { productId: data.productId, warehouseId: data.warehouseId };
    await tx.stock.upsert({
      where: { productId_warehouseId: where },
      update: {},
      create: { ...where, quantity: 0 },
    });
    const current = await tx.stock.findUniqueOrThrow({ where: { productId_warehouseId: where } });
    if (
      data.type === 'out' &&
      data.expectedQuantity === undefined &&
      Number(current.quantity) - Number(current.committedQuantity) < data.quantity
    ) {
      throw new BadRequestException('Insufficient available stock');
    }
    if (
      data.expectedQuantity !== undefined &&
      data.expectedQuantity < Number(current.committedQuantity)
    ) {
      throw new ConflictException('Physical count cannot be lower than committed stock');
    }
    const delta = data.type === 'in' ? data.quantity : -data.quantity;
    const updated = await tx.stock.updateMany({
      where: {
        ...where,
        quantity:
          data.expectedQuantity !== undefined
            ? data.expectedQuantity
            : data.type === 'out'
              ? { gte: data.quantity + Number(current.committedQuantity) }
              : undefined,
      },
      data: { quantity: { increment: delta } },
    });
    if (updated.count !== 1) {
      if (data.expectedQuantity !== undefined)
        throw new ConflictException('Stock changed since physical count; reload and recount');
      throw new BadRequestException('Insufficient available stock');
    }
    const stock = await tx.stock.findUniqueOrThrow({ where: { productId_warehouseId: where } });
    if (Number(stock.quantity) < 0 || Number(stock.quantity) < Number(stock.committedQuantity))
      throw new BadRequestException('Insufficient available stock');

    // Fetch product to check valuation method
    const product = await tx.product.findUnique({
      where: { id: data.productId },
      select: { valuationMethod: true },
    });

    // FIFO valuation: for outgoing adjustments, compute FIFO lot depletion and cost history
    if (data.type === 'out' && product?.valuationMethod === 'FIFO') {
      const lotId = await this.applyFIFOLotDepletion(tx, data, delta, Number(stock.quantity));
      await tx.stockMovement.create({
        data: {
          ...where,
          type: data.type,
          quantity: data.quantity,
          operationKey,
          reason: (data.movementReason ??
            resolveStockMovementReason(data.referenceType, data.type)) as any,
          referenceType: data.referenceType ?? 'adjustment',
          referenceId: data.referenceId ?? data.reason ?? null,
          userId: data.userId ?? null,
          lotId,
          balanceBefore: Number(stock.quantity) - delta,
          balanceAfter: Number(stock.quantity),
        },
      });
      return this.toStock(stock);
    }

    const lotId = await this.applyLotDelta(tx, data, delta, Number(stock.quantity));
    await tx.stockMovement.create({
      data: {
        ...where,
        type: data.type,
        quantity: data.quantity,
        operationKey,
        reason: (data.movementReason ??
          resolveStockMovementReason(data.referenceType, data.type)) as any,
        referenceType: data.referenceType ?? 'adjustment',
        referenceId: data.referenceId ?? data.reason ?? null,
        userId: data.userId ?? null,
        lotId,
        balanceBefore: Number(stock.quantity) - delta,
        balanceAfter: Number(stock.quantity),
      },
    });
    return this.toStock(stock);
  }

  /**
   * Apply FIFO lot depletion for outgoing adjustments when product.valuationMethod === 'FIFO'.
   * - Lots are ordered [createdAt asc, id asc] (oldest first)
   * - Consumed quantity is decremented from lots in FIFO order
   * - FIFO cost is computed as weighted average by consumed quantity per lot
   * - ProductCostHistory row is inserted with warehouseId, valuationMethod: 'FIFO'
   * - If no lots have unitCost, falls back to existing behavior (no product.costPrice mutation)
   */
  private async applyFIFOLotDepletion(
    tx: Prisma.TransactionClient,
    data: StockAdjustmentInput,
    delta: number,
    balanceAfter: number,
  ): Promise<string | null> {
    const where = {
      tenantId: data.tenantId,
      productId: data.productId,
      warehouseId: data.warehouseId,
    };

    // Find lots with unitCost, ordered oldest first (FIFO): createdAt asc, id asc
    const lots = await tx.stockLot.findMany({
      where: { ...where, unitCost: { not: null } },
      orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
      select: {
        id: true,
        quantity: true,
        unitCost: true,
        currency: true,
      },
    });

    const totalAvailable = lots.reduce((sum, lot) => sum + Number(lot.quantity), 0);
    if (totalAvailable <= 1e-9) {
      // No lots with unitCost available; fall back to existing behavior
      return this.applyLotDelta(tx, data, delta, balanceAfter);
    }

    const dispatchedQuantity = Math.abs(delta); // delta is negative for 'out'
    let remainingToDispense = dispatchedQuantity;
    let totalCostNumerator = 0; // sum of (unitCost * quantity consumed)
    let totalCostDenominator = 0; // sum of quantity consumed

    // Consume from lots in FIFO order
    for (const lot of lots) {
      if (remainingToDispense <= 1e-9) break;
      const consumeFromLot = Math.min(remainingToDispense, Number(lot.quantity));
      if (consumeFromLot <= 0) continue;

      totalCostNumerator += Number(lot.unitCost) * consumeFromLot;
      totalCostDenominator += consumeFromLot;

      // Decrement the lot quantity
      await tx.stockLot.updateMany({
        where: {
          ...where,
          id: lot.id,
        },
        data: { quantity: { decrement: consumeFromLot } },
      });

      remainingToDispense -= consumeFromLot;
    }

    // If remainingToDispense > 0 after iterating all lots, we don't have enough stock
    if (remainingToDispense > 1e-9) {
      throw new BadRequestException('Insufficient available stock for FIFO valuation');
    }

    const averageCost = totalCostDenominator > 0 ? totalCostNumerator / totalCostDenominator : 0;
    const lastCost = lots.length > 0 ? Number(lots[lots.length - 1].unitCost) : 0;
    const warehouseId = data.warehouseId;
    const referenceId = data.referenceId ?? data.reason ?? null;

    // Insert ProductCostHistory row for FIFO valuation
    await tx.productCostHistory.create({
      data: {
        tenantId: data.tenantId,
        productId: data.productId,
        unitCost: new Prisma.Decimal(averageCost.toString()),
        averageCost: new Prisma.Decimal(averageCost.toString()),
        lastCost: new Prisma.Decimal(lastCost.toString()),
        warehouseId,
        valuationMethod: 'FIFO' as const,
        referenceId,
        createdById: data.userId ?? null,
      },
    });

    return null; // No single lot ID since multiple lots were consumed
  }

  private async applyLotDelta(
    tx: Prisma.TransactionClient,
    data: StockAdjustmentInput,
    delta: number,
    balanceAfter: number,
  ): Promise<string | null> {
    const where = {
      tenantId: data.tenantId,
      productId: data.productId,
      warehouseId: data.warehouseId,
    };

    if (data.lotId) {
      const lot = await tx.stockLot.findFirst({
        where: { id: data.lotId, ...where },
      });
      if (!lot) {
        throw new BadRequestException(
          'Specified lot does not exist or does not belong to tenant/warehouse/product',
        );
      }
      if (delta < 0) {
        if (Number(lot.quantity) < -delta) {
          throw new BadRequestException('Insufficient stock in specified lot');
        }
        await tx.stockLot.update({
          where: { id: lot.id },
          data: {
            quantity: { increment: delta },
            ...(data.serialNumber !== undefined ? { serialNumber: data.serialNumber } : {}),
            ...(data.expirationDate !== undefined
              ? { expirationDate: new Date(data.expirationDate) }
              : {}),
          },
        });
      } else {
        await tx.stockLot.update({
          where: { id: lot.id },
          data: {
            quantity: { increment: delta },
            ...(data.serialNumber !== undefined ? { serialNumber: data.serialNumber } : {}),
            ...(data.expirationDate !== undefined
              ? { expirationDate: new Date(data.expirationDate) }
              : {}),
          },
        });
      }
      return lot.id;
    }

    const tracked = !!(data.lotNumber || data.serialNumber || data.expirationDate);
    if (!tracked) {
      if (delta < 0) {
        const lots = await tx.stockLot.findMany({
          where: { ...where, quantity: { gt: 0 } },
          select: { quantity: true },
        });
        if (lots.reduce((sum, lot) => sum + Number(lot.quantity), 0) > balanceAfter)
          throw new BadRequestException('Select a lot: unallocated stock is insufficient');
      }
      return null;
    }
    const lotNumber = data.lotNumber?.trim() || data.serialNumber?.trim() || 'SIN_LOTE';
    const metadata = {
      ...(data.serialNumber !== undefined ? { serialNumber: data.serialNumber } : {}),
      ...(data.expirationDate !== undefined
        ? { expirationDate: new Date(data.expirationDate) }
        : {}),
    };
    const provenance = data.lotProvenance
      ? {
          supplierId: data.lotProvenance.supplierId,
          purchaseOrderId: data.lotProvenance.purchaseOrderId,
          purchaseLineId: data.lotProvenance.purchaseLineId,
          purchaseOperationId: data.lotProvenance.purchaseOperationId,
          unitCost: data.lotProvenance.unitCost,
          currency: data.lotProvenance.currency,
          conversionFactor: data.lotProvenance.conversionFactor,
          receivedQuantity: data.lotProvenance.receivedQuantity,
        }
      : {};
    if (delta < 0) {
      const updated = await tx.stockLot.updateMany({
        where: { ...where, lotNumber, quantity: { gte: -delta } },
        data: { quantity: { increment: delta }, ...metadata },
      });
      if (updated.count !== 1) throw new BadRequestException('Insufficient stock in selected lot');
      const lot = await tx.stockLot.findFirstOrThrow({ where: { ...where, lotNumber } });
      return lot.id;
    }
    const lot = await tx.stockLot.upsert({
      where: {
        productId_warehouseId_lotNumber: {
          productId: data.productId,
          warehouseId: data.warehouseId,
          lotNumber,
        },
      },
      update: { quantity: { increment: delta }, ...metadata },
      create: { ...where, lotNumber, quantity: delta, ...metadata, ...provenance },
    });
    if (lot.tenantId !== data.tenantId)
      throw new BadRequestException('Lot does not belong to tenant');
    return lot.id;
  }

  private async consumeLotForDispatch(
    tx: Prisma.TransactionClient,
    data: { tenantId: string; productId: string; warehouseId: string },
    dispatchedQuantity: number,
    balanceAfter: number,
  ): Promise<{
    id: string;
    lotNumber: string;
    serialNumber: string | null;
    expirationDate: Date | null;
  } | null> {
    const lots = await tx.stockLot.findMany({
      where: { ...data, quantity: { gt: 0 } },
      orderBy: [
        { fefoEnabled: 'desc' },
        { expirationDate: { sort: 'asc', nulls: 'last' } },
        { createdAt: 'asc' },
        { id: 'asc' },
      ],
    });
    const trackedQuantity = lots.reduce((sum, lot) => sum + Number(lot.quantity), 0);
    const requiredReduction = trackedQuantity - balanceAfter;
    if (requiredReduction <= 1e-9) return null;

    const lot = lots.find((candidate) => Number(candidate.quantity) + 1e-9 >= requiredReduction);
    if (!lot) throw new BadRequestException('Select a lot: unallocated stock is insufficient');
    const quantityToConsume = Math.min(dispatchedQuantity, Number(lot.quantity));
    const updated = await tx.stockLot.updateMany({
      where: { ...data, lotNumber: lot.lotNumber, quantity: { gte: quantityToConsume } },
      data: { quantity: { decrement: quantityToConsume } },
    });
    if (updated.count !== 1)
      throw new BadRequestException('Select a lot: unallocated stock is insufficient');

    return {
      id: lot.id,
      lotNumber: lot.lotNumber ?? 'SIN_LOTE',
      serialNumber: lot.serialNumber,
      expirationDate: lot.expirationDate,
    };
  }

  async findStockBalances(tenantId: string): Promise<any[]> {
    const balances = await this.prisma.stock.findMany({
      where: { product: { tenantId }, warehouse: { tenantId } },
      include: {
        product: {
          select: {
            id: true,
            name: true,
            sku: true,
            unitPrice: true,
            costPrice: true,
            minStock: true,
            maxStock: true,
            reorderPoint: true,
            baseUnit: true,
            purchaseUnit: true,
            conversionFactor: true,
            supplierSku: true,
          },
        },
        warehouse: { select: { id: true, name: true, code: true, branchId: true } },
      },
      orderBy: [{ warehouse: { name: 'asc' } }, { product: { name: 'asc' } }],
    });

    const transfers = await this.prisma.stockTransfer.findMany({
      where: { tenantId, status: 'in_transit' },
    });

    return balances.map((b) => {
      const inTransit = transfers
        .filter((t) => t.toWarehouseId === b.warehouseId && t.productId === b.productId)
        .reduce(
          (sum, t) =>
            sum + Number(t.quantity) - Number(t.receivedQuantity) - Number(t.shortageQuantity),
          0,
        );

      return {
        ...b,
        inTransit: Math.max(0, inTransit),
      };
    });
  }

  async createMovement(data: {
    productId: string;
    warehouseId: string;
    type: string;
    quantity: number;
    referenceId?: string;
    referenceType?: string;
    userId?: string;
    movementReason?: string;
    balanceBefore?: number;
    balanceAfter?: number;
    lotId?: string;
  }): Promise<StockMovement> {
    const record = await this.prisma.stockMovement.create({
      data: {
        productId: data.productId,
        warehouseId: data.warehouseId,
        type: data.type,
        quantity: data.quantity,
        reason: (data.movementReason ??
          resolveStockMovementReason(data.referenceType, data.type)) as any,
        referenceId: data.referenceId ?? null,
        referenceType: data.referenceType ?? null,
        userId: data.userId ?? null,
        lotId: data.lotId ?? null,
        balanceBefore: data.balanceBefore ?? null,
        balanceAfter: data.balanceAfter ?? null,
      },
    });
    return new StockMovement(
      record.id,
      record.productId,
      record.warehouseId,
      record.type as any,
      Number(record.quantity),
      record.referenceId,
      record.referenceType,
      record.createdAt,
      record.userId,
      record.reason ?? undefined,
    );
  }

  async findMovements(
    productId: string,
    warehouseId: string,
    tenantId: string,
  ): Promise<StockMovement[]> {
    this.requireTenant(tenantId);
    const [product, warehouse] = await Promise.all([
      this.prisma.product.findFirst({ where: { id: productId, tenantId } }),
      this.prisma.warehouse.findFirst({ where: { id: warehouseId, tenantId } }),
    ]);
    if (!product || !warehouse) throw new NotFoundException('Stock resource not found');
    const records = await this.prisma.stockMovement.findMany({
      where: { productId, warehouseId },
      orderBy: { createdAt: 'desc' },
    });
    return records.map(
      (r) =>
        new StockMovement(
          r.id,
          r.productId,
          r.warehouseId,
          r.type as any,
          Number(r.quantity),
          r.referenceId,
          r.referenceType,
          r.createdAt,
          r.userId,
          r.reason ?? undefined,
        ),
    );
  }

  async findAllMovements(
    tenantId: string,
    filter: MovementFilter = {},
  ): Promise<{ items: any[]; total: number; page: number; pageSize: number }> {
    this.requireTenant(tenantId);
    const page = filter.page ?? 1;
    const pageSize = filter.pageSize ?? 50;
    if (
      !Number.isInteger(page) ||
      page < 1 ||
      !Number.isInteger(pageSize) ||
      pageSize < 1 ||
      pageSize > 500
    )
      throw new BadRequestException('Invalid pagination');
    const from = filter.dateFrom ? new Date(filter.dateFrom) : undefined;
    const to = filter.dateTo ? new Date(filter.dateTo) : undefined;
    if ((from && !Number.isFinite(from.getTime())) || (to && !Number.isFinite(to.getTime())))
      throw new BadRequestException('Invalid movement date filter');
    // Date-only upper bounds include the entire day.
    if (to && /^\d{4}-\d{2}-\d{2}$/.test(filter.dateTo!)) to.setUTCHours(23, 59, 59, 999);
    if (from && to && from > to) throw new BadRequestException('Invalid movement date range');
    const [products, warehouses, users] = await Promise.all([
      this.prisma.product.findMany({
        where: { tenantId },
        select: { id: true, name: true, sku: true },
      }),
      this.prisma.warehouse.findMany({
        where: { tenantId },
        select: { id: true, name: true, code: true, branchId: true },
      }),
      this.prisma.user.findMany({ where: { tenantId }, select: { id: true, name: true } }),
    ]);
    const productIds = products
      .filter((p) => !filter.productId || p.id === filter.productId)
      .map((p) => p.id);
    const warehouseIds = warehouses
      .filter(
        (w) =>
          (!filter.warehouseId || w.id === filter.warehouseId) &&
          (!filter.branchId || w.branchId === filter.branchId),
      )
      .map((w) => w.id);
    const search = filter.search?.trim();
    const matchingProducts = search
      ? products
          .filter((p) => `${p.name} ${p.sku}`.toLowerCase().includes(search.toLowerCase()))
          .map((p) => p.id)
      : [];
    const where: Prisma.StockMovementWhereInput = {
      productId: { in: productIds },
      warehouseId: { in: warehouseIds },
      ...(filter.type ? { type: filter.type } : {}),
      ...(from || to ? { createdAt: { gte: from, lte: to } } : {}),
      ...(search
        ? {
            OR: [
              { productId: { in: matchingProducts } },
              { referenceId: { contains: search, mode: 'insensitive' } },
              { referenceType: { contains: search, mode: 'insensitive' } },
            ],
          }
        : {}),
    };
    const [records, total] = await this.prisma.$transaction([
      this.prisma.stockMovement.findMany({
        where,
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        skip: (page - 1) * pageSize,
        take: pageSize,
      }),
      this.prisma.stockMovement.count({ where }),
    ]);
    const productMap = new Map(products.map((p) => [p.id, p]));
    const warehouseMap = new Map(warehouses.map((w) => [w.id, w]));
    const userMap = new Map(users.map((u) => [u.id, u]));
    return {
      items: records.map((record) => ({
        ...record,
        product: productMap.get(record.productId) ?? null,
        warehouse: warehouseMap.get(record.warehouseId) ?? null,
        userName: record.userId ? (userMap.get(record.userId)?.name ?? record.userId) : 'Sistema',
      })),
      total,
      page,
      pageSize,
    };
  }

  async findAllStockLots(
    tenantId: string,
    filter: StockLotFilter = {},
  ): Promise<{ items: StockLotView[]; total: number; page: number; pageSize: number }> {
    this.requireTenant(tenantId);
    const page = filter.page ?? 1;
    const pageSize = filter.pageSize ?? 50;
    if (
      !Number.isInteger(page) ||
      page < 1 ||
      !Number.isInteger(pageSize) ||
      pageSize < 1 ||
      pageSize > 500
    )
      throw new BadRequestException('Invalid pagination');
    const days = filter.expiringWithinDays ?? 30;
    if (!Number.isInteger(days) || days < 1 || days > 365)
      throw new BadRequestException('Invalid expiration horizon');
    if (
      filter.expirationStatus &&
      !['ACTIVE', 'EXPIRING', 'EXPIRED', 'NO_EXPIRATION'].includes(filter.expirationStatus)
    )
      throw new BadRequestException('Invalid expiration status');
    for (const id of [
      filter.productId,
      filter.warehouseId,
      filter.branchId,
      filter.supplierId,
      filter.purchaseOrderId,
    ]) {
      if (
        id !== undefined &&
        !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(id)
      )
        throw new BadRequestException('Invalid stock lot filter');
    }

    const [products, warehouses, suppliers, purchaseOrders] = await Promise.all([
      this.prisma.product.findMany({
        where: { tenantId },
        select: { id: true, name: true, sku: true, baseUnit: true },
      }),
      this.prisma.warehouse.findMany({
        where: { tenantId },
        select: { id: true, name: true, code: true, branchId: true },
      }),
      this.prisma.partner.findMany({
        where: { tenantId },
        select: { id: true, legalName: true, commercialName: true },
      }),
      this.prisma.purchaseOrder.findMany({
        where: { tenantId },
        select: { id: true, document: { select: { documentNumber: true } } },
      }),
    ]);
    const productIds = products
      .filter((p) => !filter.productId || p.id === filter.productId)
      .map((p) => p.id);
    const warehouseIds = warehouses
      .filter(
        (w) =>
          (!filter.warehouseId || w.id === filter.warehouseId) &&
          (!filter.branchId || w.branchId === filter.branchId),
      )
      .map((w) => w.id);
    const supplierIds = new Set(suppliers.map((s) => s.id));
    const purchaseOrderIds = new Set(purchaseOrders.map((o) => o.id));
    const search = filter.search?.trim();
    const matchingProducts = search
      ? products
          .filter((p) => `${p.name} ${p.sku}`.toLowerCase().includes(search.toLowerCase()))
          .map((p) => p.id)
      : [];
    const matchingSuppliers = search
      ? suppliers
          .filter((s) =>
            `${s.legalName} ${s.commercialName ?? ''}`.toLowerCase().includes(search.toLowerCase()),
          )
          .map((s) => s.id)
      : [];
    const matchingOrders = search
      ? purchaseOrders
          .filter((o) => o.document?.documentNumber?.toLowerCase().includes(search.toLowerCase()))
          .map((o) => o.id)
      : [];

    const today = new Date();
    today.setUTCHours(0, 0, 0, 0);
    const horizon = new Date(today.getTime() + days * 86_400_000);
    const expirationWhere: Prisma.StockLotWhereInput['expirationDate'] =
      filter.expirationStatus === 'EXPIRED'
        ? { lt: today }
        : filter.expirationStatus === 'EXPIRING'
          ? { gte: today, lte: horizon }
          : filter.expirationStatus === 'ACTIVE'
            ? { gt: horizon }
            : filter.expirationStatus === 'NO_EXPIRATION'
              ? null
              : undefined;

    const where: Prisma.StockLotWhereInput = {
      tenantId,
      productId: { in: productIds },
      warehouseId: { in: warehouseIds },
      ...(filter.supplierId
        ? { supplierId: supplierIds.has(filter.supplierId) ? filter.supplierId : '__none__' }
        : {}),
      ...(filter.purchaseOrderId
        ? {
            purchaseOrderId: purchaseOrderIds.has(filter.purchaseOrderId)
              ? filter.purchaseOrderId
              : '__none__',
          }
        : {}),
      ...(filter.lotNumber
        ? { lotNumber: { contains: filter.lotNumber, mode: 'insensitive' } }
        : {}),
      ...(filter.serialNumber
        ? { serialNumber: { contains: filter.serialNumber, mode: 'insensitive' } }
        : {}),
      ...(expirationWhere !== undefined ? { expirationDate: expirationWhere } : {}),
      ...(search
        ? {
            OR: [
              { productId: { in: matchingProducts } },
              { supplierId: { in: matchingSuppliers } },
              { purchaseOrderId: { in: matchingOrders } },
              { lotNumber: { contains: search, mode: 'insensitive' } },
              { serialNumber: { contains: search, mode: 'insensitive' } },
            ],
          }
        : {}),
    };
    const [records, total] = await this.prisma.$transaction([
      this.prisma.stockLot.findMany({
        where,
        orderBy: [{ expirationDate: 'asc' }, { createdAt: 'asc' }, { id: 'desc' }],
        skip: (page - 1) * pageSize,
        take: pageSize,
      }),
      this.prisma.stockLot.count({ where }),
    ]);
    return {
      items: records.map((record) =>
        this.toStockLotView(
          record,
          { products, warehouses, suppliers, purchaseOrders },
          today,
          horizon,
        ),
      ),
      total,
      page,
      pageSize,
    };
  }

  async findStockLotById(tenantId: string, id: string): Promise<StockLotView | null> {
    this.requireTenant(tenantId);
    const record = await this.prisma.stockLot.findFirst({ where: { id, tenantId } });
    if (!record) return null;
    const [products, warehouses, suppliers, purchaseOrders, movements] = await Promise.all([
      this.prisma.product.findMany({
        where: { tenantId },
        select: { id: true, name: true, sku: true, baseUnit: true },
      }),
      this.prisma.warehouse.findMany({
        where: { tenantId },
        select: { id: true, name: true, code: true, branchId: true },
      }),
      this.prisma.partner.findMany({
        where: { tenantId },
        select: { id: true, legalName: true, commercialName: true },
      }),
      this.prisma.purchaseOrder.findMany({
        where: { tenantId },
        select: { id: true, document: { select: { documentNumber: true } } },
      }),
      this.prisma.stockMovement.findMany({
        where: { lotId: id, productId: record.productId, warehouseId: record.warehouseId },
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        take: 200,
      }),
    ]);
    const today = new Date();
    today.setUTCHours(0, 0, 0, 0);
    const horizon = new Date(today.getTime() + 30 * 86_400_000);
    return {
      ...this.toStockLotView(
        record,
        { products, warehouses, suppliers, purchaseOrders },
        today,
        horizon,
      ),
      movements: movements.map((movement) => ({
        id: movement.id,
        type: movement.type,
        quantity: Number(movement.quantity),
        referenceType: movement.referenceType ?? null,
        referenceId: movement.referenceId ?? null,
        createdAt: movement.createdAt.toISOString(),
        reason: movement.reason ?? null,
      })),
    };
  }

  private toStockLotView(
    record: any,
    maps: {
      products: Array<{ id: string; name: string; sku: string; baseUnit?: string | null }>;
      warehouses: Array<{ id: string; name: string; code: string | null; branchId: string | null }>;
      suppliers: Array<{ id: string; legalName: string; commercialName: string | null }>;
      purchaseOrders: Array<{ id: string; document?: { documentNumber: string } | null }>;
    },
    today: Date,
    horizon: Date,
  ): StockLotView {
    const expiry = record.expirationDate ? new Date(record.expirationDate) : null;
    const expirationStatus: StockLotExpirationStatus = !expiry
      ? 'NO_EXPIRATION'
      : expiry < today
        ? 'EXPIRED'
        : expiry <= horizon
          ? 'EXPIRING'
          : 'ACTIVE';
    const supplier = maps.suppliers.find((s) => s.id === record.supplierId);
    const purchaseOrder = maps.purchaseOrders.find((o) => o.id === record.purchaseOrderId);
    return {
      id: record.id,
      productId: record.productId,
      warehouseId: record.warehouseId,
      lotNumber: record.lotNumber ?? null,
      serialNumber: record.serialNumber ?? null,
      expirationDate: expiry ? expiry.toISOString() : null,
      expirationStatus,
      quantity: Number(record.quantity ?? 0),
      supplierId: record.supplierId ?? null,
      supplierName: supplier ? supplier.commercialName || supplier.legalName : null,
      purchaseOrderId: record.purchaseOrderId ?? null,
      purchaseOrderNumber: purchaseOrder?.document?.documentNumber ?? null,
      purchaseLineId: record.purchaseLineId ?? null,
      purchaseOperationId: record.purchaseOperationId ?? null,
      unitCost: record.unitCost == null ? null : Number(record.unitCost),
      currency: record.currency ?? null,
      conversionFactor: record.conversionFactor == null ? null : Number(record.conversionFactor),
      receivedQuantity: record.receivedQuantity == null ? null : Number(record.receivedQuantity),
      createdAt: new Date(record.createdAt ?? 0).toISOString(),
      updatedAt: new Date(record.updatedAt ?? 0).toISOString(),
      product: maps.products.find((p) => p.id === record.productId) ?? null,
      warehouse: maps.warehouses.find((w) => w.id === record.warehouseId) ?? null,
    };
  }

  // Transfers
  async createTransfer(data: {
    tenantId: string;
    fromWarehouseId: string;
    toWarehouseId: string;
    productId: string;
    quantity: number;
    notes?: string;
    lotNumber?: string;
    exchangeRateSnapshot?: number;
  }): Promise<StockTransfer> {
    this.requireTenant(data.tenantId);
    return this.serialTransaction(async (tx) => {
      await this.assertStockResources(tx, data.tenantId, data.productId, data.fromWarehouseId);
      await this.assertStockResources(tx, data.tenantId, data.productId, data.toWarehouseId);

      const source = await tx.stock.findUnique({
        where: {
          productId_warehouseId: { productId: data.productId, warehouseId: data.fromWarehouseId },
        },
      });
      const committed = Number(source?.committedQuantity ?? 0);
      const available = Number(source?.quantity ?? 0) - committed;
      if (!source || available < data.quantity) {
        throw new BadRequestException('Insufficient stock in source warehouse');
      }

      const reservation = await tx.stock.updateMany({
        where: {
          productId: data.productId,
          warehouseId: data.fromWarehouseId,
          quantity: source.quantity,
          committedQuantity: committed,
        },
        data: { committedQuantity: { increment: data.quantity } },
      });
      if (reservation.count !== 1) {
        throw new ConflictException('Stock changed while reserving the transfer; try again');
      }

      const created = await tx.stockTransfer.create({
        data: { ...data, notes: data.notes ?? null, reserved: true },
      });
      return this.toStockTransfer(created);
    });
  }

  async findTransfersByTenant(tenantId: string): Promise<StockTransfer[]> {
    const records = await this.prisma.stockTransfer.findMany({
      where: { tenantId },
      orderBy: { createdAt: 'desc' },
    });
    return records.map((r) => this.toStockTransfer(r));
  }

  async findTransferById(id: string): Promise<StockTransfer | null> {
    const r = await this.prisma.stockTransfer.findUnique({ where: { id } });
    return r ? this.toStockTransfer(r) : null;
  }

  async dispatchTransfer(id: string, tenantId: string, userId?: string): Promise<StockTransfer> {
    this.requireTenant(tenantId);
    return this.serialTransaction(async (tx) => {
      const transfer = await tx.stockTransfer.findFirst({ where: { id, tenantId } });
      if (!transfer) throw new NotFoundException('Transfer not found');
      if (transfer.status !== 'pending')
        throw new BadRequestException('Only pending transfers can be dispatched');
      await this.assertStockResources(tx, tenantId, transfer.productId, transfer.fromWarehouseId);
      await this.assertStockResources(tx, tenantId, transfer.productId, transfer.toWarehouseId);

      const claim = await tx.stockTransfer.updateMany({
        where: { id, tenantId, status: 'pending' },
        data: { status: 'in_transit', dispatchedAt: new Date() },
      });
      if (claim.count !== 1) {
        throw new BadRequestException('Only pending transfers can be dispatched');
      }

      const release = transfer.reserved ? Number(transfer.quantity) : 0;
      const sourceStockUpdate = await tx.stock.updateMany({
        where: {
          productId: transfer.productId,
          warehouseId: transfer.fromWarehouseId,
          quantity: { gte: transfer.quantity },
          ...(release > 0 ? { committedQuantity: { gte: release } } : {}),
        },
        data: {
          quantity: { decrement: transfer.quantity },
          ...(release > 0 ? { committedQuantity: { decrement: release } } : {}),
        },
      });
      if (sourceStockUpdate.count !== 1) {
        throw new BadRequestException('Insufficient stock in source warehouse');
      }

      const source = await tx.stock.findUniqueOrThrow({
        where: {
          productId_warehouseId: {
            productId: transfer.productId,
            warehouseId: transfer.fromWarehouseId,
          },
        },
      });
      let consumedLot: {
        id: string;
        lotNumber: string;
        serialNumber: string | null;
        expirationDate: Date | null;
      } | null = null;
      let sourceLotId: string | null = null;
      if (transfer.lotNumber) {
        sourceLotId = await this.applyLotDelta(
          tx,
          {
            tenantId,
            productId: transfer.productId,
            warehouseId: transfer.fromWarehouseId,
            type: 'out',
            quantity: Number(transfer.quantity),
            lotNumber: transfer.lotNumber ?? undefined,
          },
          -Number(transfer.quantity),
          Number(source.quantity),
        );
      } else {
        consumedLot = await this.consumeLotForDispatch(
          tx,
          {
            tenantId,
            productId: transfer.productId,
            warehouseId: transfer.fromWarehouseId,
          },
          Number(transfer.quantity),
          Number(source.quantity),
        );
        sourceLotId = consumedLot
          ? consumedLot.id
          : await this.applyLotDelta(
              tx,
              {
                tenantId,
                productId: transfer.productId,
                warehouseId: transfer.fromWarehouseId,
                type: 'out',
                quantity: Number(transfer.quantity),
              },
              -Number(transfer.quantity),
              Number(source.quantity),
            );
      }
      const sourceLot = sourceLotId
        ? await tx.stockLot.findUniqueOrThrow({ where: { id: sourceLotId } })
        : null;

      await tx.stockMovement.create({
        data: {
          productId: transfer.productId,
          warehouseId: transfer.fromWarehouseId,
          type: 'out',
          quantity: transfer.quantity,
          userId: userId ?? null,
          lotId: sourceLotId,
          balanceBefore: Number(source.quantity) + Number(transfer.quantity),
          balanceAfter: Number(source.quantity),
          referenceType: 'transfer_dispatch',
          referenceId: transfer.id,
        },
      });

      const dispatched = await tx.stockTransfer.update({
        where: { id },
        data: {
          status: 'in_transit',
          dispatchedAt: new Date(),
          lotNumber: consumedLot?.lotNumber ?? transfer.lotNumber,
          lotSerialNumber: sourceLot?.serialNumber ?? transfer.lotSerialNumber,
          lotExpirationDate: sourceLot?.expirationDate ?? transfer.lotExpirationDate,
        },
      });
      return this.toStockTransfer(dispatched);
    });
  }

  async receiveTransfer(
    id: string,
    tenantId: string,
    data: { quantity: number; closeShortage?: boolean; userId?: string },
  ): Promise<StockTransfer> {
    this.requireTenant(tenantId);
    return this.serialTransaction(async (tx) => {
      const transfer = await tx.stockTransfer.findFirst({ where: { id, tenantId } });
      if (!transfer) throw new NotFoundException('Transfer not found');
      if (transfer.status !== 'in_transit')
        throw new BadRequestException('Only in-transit transfers can be received');
      await this.assertStockResources(tx, tenantId, transfer.productId, transfer.toWarehouseId);

      const pendingQuantity =
        Number(transfer.quantity) -
        Number(transfer.receivedQuantity) -
        Number(transfer.shortageQuantity);
      if (!Number.isFinite(data.quantity) || data.quantity < 0 || data.quantity > pendingQuantity) {
        throw new BadRequestException('Received quantity exceeds the pending transfer quantity');
      }

      const receivedQuantity = Number(transfer.receivedQuantity) + data.quantity;
      const close =
        Boolean(data.closeShortage) ||
        receivedQuantity + Number(transfer.shortageQuantity) >= Number(transfer.quantity) - 1e-9;
      const shortageQuantity = close
        ? Math.max(0, Number(transfer.quantity) - receivedQuantity)
        : Number(transfer.shortageQuantity);
      const now = new Date();

      if (data.quantity > 0) {
        const sourceLot = transfer.lotNumber
          ? await tx.stockLot.findFirst({
              where: {
                tenantId,
                productId: transfer.productId,
                warehouseId: transfer.fromWarehouseId,
                lotNumber: transfer.lotNumber,
              },
            })
          : null;
        const lotProvenance =
          sourceLot?.supplierId &&
          sourceLot.purchaseOrderId &&
          sourceLot.purchaseLineId &&
          sourceLot.purchaseOperationId &&
          sourceLot.unitCost != null &&
          sourceLot.currency &&
          sourceLot.conversionFactor != null &&
          sourceLot.receivedQuantity != null
            ? {
                supplierId: sourceLot.supplierId,
                purchaseOrderId: sourceLot.purchaseOrderId,
                purchaseLineId: sourceLot.purchaseLineId,
                purchaseOperationId: sourceLot.purchaseOperationId,
                unitCost: Number(sourceLot.unitCost),
                currency: sourceLot.currency,
                conversionFactor: Number(sourceLot.conversionFactor),
                receivedQuantity: Number(sourceLot.receivedQuantity),
              }
            : undefined;
        const destination = await tx.stock.upsert({
          where: {
            productId_warehouseId: {
              productId: transfer.productId,
              warehouseId: transfer.toWarehouseId,
            },
          },
          update: { quantity: { increment: data.quantity } },
          create: {
            productId: transfer.productId,
            warehouseId: transfer.toWarehouseId,
            quantity: data.quantity,
          },
        });
        const destinationLotId = await this.applyLotDelta(
          tx,
          {
            tenantId,
            productId: transfer.productId,
            warehouseId: transfer.toWarehouseId,
            type: 'in',
            quantity: data.quantity,
            lotNumber: transfer.lotNumber ?? undefined,
            serialNumber: transfer.lotSerialNumber ?? undefined,
            expirationDate: transfer.lotExpirationDate?.toISOString(),
            ...(lotProvenance ? { lotProvenance } : {}),
          },
          data.quantity,
          Number(destination.quantity),
        );
        await tx.stockMovement.create({
          data: {
            productId: transfer.productId,
            warehouseId: transfer.toWarehouseId,
            type: 'in',
            quantity: data.quantity,
            userId: data.userId ?? null,
            lotId: destinationLotId,
            balanceBefore: Number(destination.quantity) - data.quantity,
            balanceAfter: Number(destination.quantity),
            referenceType: 'transfer_receipt',
            referenceId: transfer.id,
          },
        });
      }

      const received = await tx.stockTransfer.update({
        where: { id },
        data: {
          receivedQuantity,
          shortageQuantity,
          receivedAt: now,
          status: close ? 'completed' : 'in_transit',
          completedAt: close ? now : null,
        },
      });
      return this.toStockTransfer(received);
    });
  }

  async cancelTransfer(id: string, tenantId: string): Promise<StockTransfer> {
    this.requireTenant(tenantId);
    return this.serialTransaction(async (tx) => {
      const transfer = await tx.stockTransfer.findFirst({ where: { id, tenantId } });
      if (!transfer) throw new NotFoundException('Transfer not found');
      if (transfer.status !== 'pending')
        throw new BadRequestException('Only pending transfers can be cancelled');

      const cancelled = await tx.stockTransfer.updateMany({
        where: { id, tenantId, status: 'pending' },
        data: { status: 'cancelled', cancelledAt: new Date() },
      });
      if (cancelled.count !== 1) {
        throw new BadRequestException('Only pending transfers can be cancelled');
      }
      if (transfer.reserved) {
        const release = await tx.stock.updateMany({
          where: {
            productId: transfer.productId,
            warehouseId: transfer.fromWarehouseId,
            committedQuantity: { gte: transfer.quantity },
          },
          data: { committedQuantity: { decrement: transfer.quantity } },
        });
        if (release.count !== 1) {
          throw new BadRequestException('Transfer reservation is no longer available');
        }
      }
      const record = await tx.stockTransfer.findUniqueOrThrow({ where: { id } });
      return this.toStockTransfer(record);
    });
  }

  private toStockTransfer(record: any): StockTransfer {
    return new StockTransfer(
      record.id,
      record.tenantId,
      record.fromWarehouseId,
      record.toWarehouseId,
      record.productId,
      Number(record.quantity),
      record.status,
      record.notes,
      record.createdAt,
      record.completedAt,
      record.lotNumber,
      record.receivedQuantity ?? 0,
      record.shortageQuantity ?? 0,
      record.reserved ?? false,
      record.dispatchedAt ?? null,
      record.receivedAt ?? null,
      record.cancelledAt ?? null,
      record.lotSerialNumber ?? null,
      record.lotExpirationDate ?? null,
      record.exchangeRateSnapshot == null ? null : Number(record.exchangeRateSnapshot),
    );
  }

  // Reorder Points
  async setReorderPoint(data: {
    tenantId: string;
    productId: string;
    warehouseId: string;
    minQuantity: number;
    maxQuantity: number;
  }): Promise<ReorderPoint> {
    const r = await this.prisma.reorderPoint.upsert({
      where: {
        productId_warehouseId: { productId: data.productId, warehouseId: data.warehouseId },
      },
      update: { minQuantity: data.minQuantity, maxQuantity: data.maxQuantity, isActive: true },
      create: data,
    });
    return new ReorderPoint(
      r.id,
      r.tenantId,
      r.productId,
      r.warehouseId,
      Number(r.minQuantity),
      Number(r.maxQuantity),
      r.isActive,
      r.createdAt,
      r.updatedAt,
    );
  }

  async findReorderPointsByTenant(tenantId: string): Promise<ReorderPoint[]> {
    const records = await this.prisma.reorderPoint.findMany({
      where: { tenantId, isActive: true },
    });
    return records.map(
      (r) =>
        new ReorderPoint(
          r.id,
          r.tenantId,
          r.productId,
          r.warehouseId,
          Number(r.minQuantity),
          Number(r.maxQuantity),
          r.isActive,
          r.createdAt,
          r.updatedAt,
        ),
    );
  }

  async findReorderPoint(productId: string, warehouseId: string): Promise<ReorderPoint | null> {
    const r = await this.prisma.reorderPoint.findUnique({
      where: { productId_warehouseId: { productId, warehouseId } },
    });
    if (!r) return null;
    return new ReorderPoint(
      r.id,
      r.tenantId,
      r.productId,
      r.warehouseId,
      Number(r.minQuantity),
      Number(r.maxQuantity),
      r.isActive,
      r.createdAt,
      r.updatedAt,
    );
  }

  async findReorderPointById(id: string, tenantId: string): Promise<ReorderPoint | null> {
    this.requireTenant(tenantId);
    const r = await this.prisma.reorderPoint.findFirst({ where: { id, tenantId } });
    return r
      ? new ReorderPoint(
          r.id,
          r.tenantId,
          r.productId,
          r.warehouseId,
          Number(r.minQuantity),
          Number(r.maxQuantity),
          r.isActive,
          r.createdAt,
          r.updatedAt,
        )
      : null;
  }

  async updateReorderPoint(
    id: string,
    data: Partial<{ minQuantity: number; maxQuantity: number; isActive: boolean }>,
    tenantId: string,
  ): Promise<ReorderPoint> {
    this.requireTenant(tenantId);
    const r = await this.prisma.reorderPoint.update({ where: { id, tenantId }, data });
    return new ReorderPoint(
      r.id,
      r.tenantId,
      r.productId,
      r.warehouseId,
      Number(r.minQuantity),
      Number(r.maxQuantity),
      r.isActive,
      r.createdAt,
      r.updatedAt,
    );
  }

  async deleteReorderPoint(id: string, tenantId: string): Promise<void> {
    this.requireTenant(tenantId);
    await this.prisma.reorderPoint.deleteMany({ where: { id, tenantId } });
  }

  async findLowStock(tenantId: string): Promise<
    Array<{
      productId: string;
      warehouseId: string;
      currentQuantity: number;
      minQuantity: number;
      maxQuantity: number;
      suggestedQuantity: number;
      productName: string;
      productSku: string | null;
      warehouseName: string;
    }>
  > {
    this.requireTenant(tenantId);
    const reorderPoints = await this.prisma.reorderPoint.findMany({
      where: { tenantId, isActive: true },
      include: {
        product: { select: { name: true, sku: true } },
        warehouse: { select: { name: true } },
      },
    });
    const result: Array<{
      productId: string;
      warehouseId: string;
      currentQuantity: number;
      minQuantity: number;
      maxQuantity: number;
      suggestedQuantity: number;
      productName: string;
      productSku: string | null;
      warehouseName: string;
    }> = [];
    for (const rp of reorderPoints) {
      const stock = await this.prisma.stock.findUnique({
        where: { productId_warehouseId: { productId: rp.productId, warehouseId: rp.warehouseId } },
      });
      const currentQuantity = stock ? Number(stock.quantity) : 0;
      if (currentQuantity <= Number(rp.minQuantity)) {
        result.push({
          productId: rp.productId,
          warehouseId: rp.warehouseId,
          currentQuantity,
          minQuantity: Number(rp.minQuantity),
          maxQuantity: Number(rp.maxQuantity),
          suggestedQuantity: Math.max(0, Number(rp.maxQuantity) - currentQuantity),
          productName: rp.product.name,
          productSku: rp.product.sku,
          warehouseName: rp.warehouse.name,
        });
      }
    }
    return result.sort(
      (a, b) =>
        a.productName.localeCompare(b.productName) ||
        a.warehouseName.localeCompare(b.warehouseName),
    );
  }
}
