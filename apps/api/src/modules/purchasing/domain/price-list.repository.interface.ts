import { PriceList, PriceListItem, PriceListRevision } from './price-list.entity';

export interface PriceListFilter {
  vendorId?: string;
  activeOnly?: boolean;
  date?: Date;
  withItems?: boolean;
}

export interface CreatePriceListData {
  tenantId: string;
  name: string;
  currency: string;
  vendorId: string;
  validFrom?: Date;
  validTo?: Date;
  isActive?: boolean;
  createdById?: string;
}

export interface UpdatePriceListData {
  currency?: string;
  validFrom?: Date | null;
  validTo?: Date | null;
  isActive?: boolean;
  createdById?: string;
}

export interface AddPriceListItemData {
  priceListId: string;
  productId: string;
  unitPrice: number;
  purchaseUnit: string;
  conversionFactor: number;
  minQuantity?: number | null;
  baseUnitCost: number;
  createdById?: string;
}

export interface UpdatePriceListItemData {
  priceListId: string;
  itemId: string;
  productId?: string;
  unitPrice: number;
  purchaseUnit: string;
  conversionFactor: number;
  minQuantity?: number | null;
  baseUnitCost: number;
  createdById?: string;
}

export interface RemovePriceListItemData {
  priceListId: string;
  itemId: string;
  createdById?: string;
}

export interface ResolvedSupplierPrice {
  productId: string;
  unitPrice: number;
  baseUnitCost: number;
  purchaseUnit: string;
  conversionFactor: number;
  minQuantity: number | null;
  revisionId: string;
  priceListId: string;
}

export interface PriceListRepository {
  create(data: CreatePriceListData): Promise<PriceList>;
  findAll(tenantId: string, filters?: PriceListFilter): Promise<PriceList[]>;
  findById(tenantId: string, id: string): Promise<PriceList | null>;
  findActiveForVendor(
    tenantId: string,
    vendorId: string,
    currency: string,
    date: Date,
  ): Promise<PriceList | null>;
  update(tenantId: string, id: string, data: UpdatePriceListData): Promise<PriceList>;
  delete(tenantId: string, id: string, createdById?: string): Promise<void>;
  addItem(tenantId: string, data: AddPriceListItemData): Promise<PriceListItem>;
  updateItem(tenantId: string, data: UpdatePriceListItemData): Promise<PriceListItem>;
  removeItem(tenantId: string, data: RemovePriceListItemData): Promise<void>;
  findItems(tenantId: string, priceListId: string): Promise<PriceListItem[]>;
  findRevisions(tenantId: string, priceListId: string): Promise<PriceListRevision[]>;
  resolvePrices(
    tenantId: string,
    vendorId: string,
    productIds: string[],
    currency: string,
    date: Date,
  ): Promise<ResolvedSupplierPrice[]>;
}
