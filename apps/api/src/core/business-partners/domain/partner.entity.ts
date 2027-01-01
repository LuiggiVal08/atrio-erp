export type PartnerType = 'PERSON' | 'COMPANY';
export type PartnerStatus = 'ACTIVE' | 'INACTIVE' | 'BLOCKED' | 'ARCHIVED';
export type PartnerRoleType =
  | 'CUSTOMER'
  | 'SUPPLIER'
  | 'PROSPECT'
  | 'DISTRIBUTOR'
  | 'CARRIER'
  | 'MANUFACTURER'
  | 'CREDITOR';
export type PartnerTaxRegime = 'FORMAL' | 'ORDINARY' | 'SPECIAL' | 'PUBLIC';
export const PARTNER_TAX_REGIMES: readonly PartnerTaxRegime[] = [
  'FORMAL',
  'ORDINARY',
  'SPECIAL',
  'PUBLIC',
];
export type AddressType = 'FISCAL' | 'BILLING' | 'SHIPPING' | 'BRANCH' | 'PRIMARY' | 'OTHER';

export interface TaxIdentifier {
  value: string;
  country: string;
  type: string;
}

export interface Partner {
  id: string;
  tenantId: string;
  type: PartnerType;
  legalName: string;
  taxId?: TaxIdentifier | null;
  commercialName?: string | null;
  website?: string | null;
  paymentTerms?: string | null;
  fiscalCondition?: string | null;
  taxRegime?: PartnerTaxRegime | null;
  deliveryDays?: number | null;
  defaultCurrency?: string | null;
  status: PartnerStatus;
  metadataSource?: string | null;
  metadataNotes?: string | null;
  externalId?: string | null;
  createdById: string;
  updatedById: string;
  createdAt: Date;
  updatedAt: Date;
  deletedAt?: Date | null;

  // F4 Credit Limit fields
  creditLimit?: number | null;
  creditLimitCurrency?: string | null;
  creditBlocked?: boolean;
  creditBlockReason?: string | null;
  creditBlockedAt?: Date | null;
}

export interface PartnerWithRelations extends Partner {
  roles: PartnerRoleRelation[];
  tags: PartnerTagRelation[];
  categories?: PartnerCategoryRelation[];
  brands?: PartnerBrandRelation[];
  contacts: ContactRelation[];
  addresses: AddressRelation[];
  clientIdentity?: Record<string, string | null>;
}

export interface PartnerRoleRelation {
  role: PartnerRoleType;
  assignedAt: Date;
}

export interface PartnerTagRelation {
  value: string;
}

export interface PartnerCategoryRelation {
  categoryId: string;
  name: string;
}

export interface PartnerBrandRelation {
  brandId: string;
  name: string;
}

export interface ContactRelation {
  id: string;
  fullName: string;
  position?: string | null;
  email?: string | null;
  phone?: string | null;
  mobile?: string | null;
  identificationType?: string | null;
  identificationNumber?: string | null;
  isPrimary: boolean;
  deletedAt?: Date | null;
}

export interface AddressRelation {
  id: string;
  type: AddressType;
  line1: string;
  line2?: string | null;
  city: string;
  state: string;
  country: string;
  stateCode?: string | null;
  cityId?: string | null;
  postalCode?: string | null;
  latitude?: number | null;
  longitude?: number | null;
  geoPrecision?: string | null;
  geocodedAt?: Date | null;
  isPrimary: boolean;
  deletedAt?: Date | null;
}

export interface PartnerSummary {
  id: string;
  type: PartnerType;
  legalName: string;
  commercialName?: string | null;
  taxId?: TaxIdentifier | null;
  status: PartnerStatus;
  roles: PartnerRoleType[];
  tags: string[];
  categories?: { categoryId: string; name: string }[];
  brands?: { brandId: string; name: string }[];
  primaryContact?: { fullName: string; email?: string | null; phone?: string | null } | null;
  createdAt: Date;
}
