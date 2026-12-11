import {
  Injectable,
  Inject,
  NotFoundException,
  ConflictException,
  BadRequestException,
} from '@nestjs/common';

import { PrismaService } from '@/infrastructure/database/prisma.service';

import { MinioStorageService } from '../../reports/infrastructure/minio-storage.service';
import { InventoryRepository } from '../domain/inventory.repository.interface';

@Injectable()
export class ProductCategoryService {
  constructor(
    @Inject('InventoryRepository') private readonly repo: InventoryRepository,
    private readonly prisma: PrismaService,
    private readonly storage: MinioStorageService,
  ) {}

  async create(data: {
    tenantId: string;
    name: string;
    parentId?: string | null;
    imageFileId?: string | null;
    defaultTaxId?: string | null;
    minMarginPercent?: number;
  }) {
    await this.assertParent(data.tenantId, undefined, data.parentId);
    return this.withImageUrl(data.tenantId, await this.repo.createCategory(data));
  }

  async findAll(tenantId: string) {
    if (!tenantId) throw new BadRequestException('Tenant context is required');
    return this.withImageUrls(tenantId, await this.repo.findAllCategories(tenantId));
  }

  async findById(tenantId: string, id: string) {
    if (!tenantId) throw new BadRequestException('Tenant context is required');
    const category = await this.repo.findCategoryById(id, tenantId);
    if (!category) throw new NotFoundException('Category not found');
    return this.withImageUrl(tenantId, category);
  }

  async getDetail(tenantId: string, id: string) {
    const [category, categories] = await Promise.all([
      this.repo.findCategoryById(id, tenantId),
      this.repo.findAllCategories(tenantId),
    ]);
    if (!category) throw new NotFoundException('Category not found');
    const childIds = categories.filter((c) => c.parentId === id).map((c) => c.id);
    const counts = await this.repo.countProductsByCategoryIds([id, ...childIds]);
    const enriched = await this.withImageUrls(tenantId, categories);
    const enrichedCategory = enriched.find((c) => c.id === id)!;
    const children = enriched
      .filter((c) => c.parentId === id)
      .map((c) => ({ ...c, productCount: counts[c.id] ?? 0 }))
      .sort((a, b) => a.name.localeCompare(b.name));
    const parent = category.parentId
      ? (enriched.find((c) => c.id === category.parentId) ?? null)
      : null;
    return {
      ...enrichedCategory,
      productCount: counts[id] ?? 0,
      parent,
      children,
    };
  }

  async listWithCounts(tenantId: string) {
    const categories = await this.repo.findAllCategories(tenantId);
    const counts = await this.repo.countProductsByCategoryIds(categories.map((c) => c.id));
    return (await this.withImageUrls(tenantId, categories)).map((category) => ({
      ...category,
      productCount: counts[category.id] ?? 0,
    }));
  }

  async update(
    tenantId: string,
    id: string,
    data: { name?: string; parentId?: string | null; imageFileId?: string | null },
  ) {
    await this.assertParent(tenantId, id, data.parentId);
    return this.withImageUrl(tenantId, await this.repo.updateCategory(id, data, tenantId));
  }

  async delete(tenantId: string, id: string) {
    await this.assertParent(tenantId, id, undefined);
    const productCount = await this.repo.countProductsByCategory(id);
    if (productCount > 0)
      throw new ConflictException(
        `No se puede eliminar la categoría: ${productCount} producto(s) están asociados`,
      );
    const childCount = await this.repo.countChildCategories(id);
    if (childCount > 0)
      throw new ConflictException(
        `No se puede eliminar la categoría: tiene ${childCount} subcategoría(s)`,
      );
    return this.repo.deleteCategory(id, tenantId);
  }

  private async assertParent(
    tenantId: string,
    id: string | undefined,
    parentId: string | null | undefined,
  ) {
    const categories = await this.repo.findAllCategories(tenantId);
    if (id && !categories.some((c) => c.id === id))
      throw new NotFoundException('Category not found');
    const visited = new Set<string>(id ? [id] : []);
    let current = parentId;
    while (current) {
      if (visited.has(current)) throw new BadRequestException('Category hierarchy must be acyclic');
      visited.add(current);
      const parent = categories.find((c) => c.id === current);
      if (!parent) throw new BadRequestException('Parent category must belong to tenant');
      current = parent.parentId;
    }
  }

  private async withImageUrls<T extends { id: string; imageFileId: string | null }>(
    tenantId: string,
    categories: T[],
  ) {
    const ids = categories.map((c) => c.imageFileId).filter((id): id is string => !!id);
    if (ids.length === 0) return categories.map((c) => ({ ...c, imageUrl: null as string | null }));
    const files = await this.prisma.file.findMany({
      where: { tenantId, id: { in: ids }, deletedAt: null },
      select: { id: true, storageKey: true },
    });
    const byId = new Map(files.map((f) => [f.id, f]));
    return Promise.all(
      categories.map(async (category) => {
        const file = category.imageFileId ? byId.get(category.imageFileId) : null;
        return {
          ...category,
          imageUrl: file ? await this.storage.getSignedUrl(tenantId, file.storageKey) : null,
        };
      }),
    );
  }

  private async withImageUrl<T extends { imageFileId: string | null }>(
    tenantId: string,
    category: T,
  ) {
    const [enriched] = await this.withImageUrls(tenantId, [category as T & { id: string }]);
    return enriched as T & { imageUrl: string | null };
  }
}
