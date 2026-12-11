import { Type } from 'class-transformer';
import {
  IsString,
  IsNumber,
  IsOptional,
  IsDateString,
  Min,
  Max,
  IsArray,
  ValidateNested,
  ArrayMinSize,
  IsUUID,
  IsPositive,
  IsIn,
  Matches,
  Length,
  IsBoolean,
  ValidateIf,
} from 'class-validator';

import { PARTNER_TAX_REGIMES } from '@/core/business-partners/domain/partner.entity';

const PURCHASE_INVOICE_PAYMENT_METHODS = [
  'cash',
  'card',
  'transfer',
  'mobile_payment',
  'digital',
  'point',
  'other',
];

// Lot/serial/guide references come from supplier labels and often contain
// spaces, underscores or other separators (e.g. "LOTE 2026-05 A").
const DOCUMENT_REFERENCE_PATTERN = /^[\p{L}\p{N} _\-/.#]+$/u;

export class CreatePurchaseOrderLineTaxDto {
  @IsIn([
    'IVA_DEBIT',
    'IGTF',
    'RETE_IVA',
    'RETE_FUENTE',
    'RETE_ICA',
    'IRPF',
    'ISR',
    'GANANCIAS',
    'RETENCION',
  ])
  taxType!: string;
  @IsNumber({ maxDecimalPlaces: 4 }) @Min(0) @Max(100) percentage!: number;
  @IsOptional() @IsBoolean() isWithholding?: boolean;
  @IsOptional() @IsIn(['LINE', 'IVA']) base?: 'LINE' | 'IVA';
}

export class CreatePurchaseOrderLineDto {
  @IsUUID() productId!: string;
  @IsUUID() warehouseId!: string;
  @IsNumber({ maxDecimalPlaces: 4 }) @IsPositive() quantity!: number;
  @IsNumber() @Min(0) unitCost!: number;
  @IsOptional() @IsNumber() @Min(0) @Max(100) taxRate?: number;
  @IsOptional() @IsNumber() @Min(0) @Max(100) discountRate?: number;
  @IsOptional() @IsString() description?: string;
  @IsOptional() @IsString() unitOfMeasure?: string;
  @IsOptional() @IsNumber() @Min(0.000001) conversionFactor?: number;
  @IsOptional() @IsIn(['LIST', 'MANUAL']) priceSource?: 'LIST' | 'MANUAL';
  @IsOptional() @IsUUID() priceListRevisionId?: string;
  @IsOptional() @IsString() note?: string;
  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => CreatePurchaseOrderLineTaxDto)
  taxes?: CreatePurchaseOrderLineTaxDto[];
}

export class CreatePurchaseOrderDto {
  @IsOptional() @IsString() documentId?: string;
  @IsString() vendorId!: string;
  @IsNumber() @Min(0) subtotal!: number;
  @IsNumber() @Min(0) taxAmount!: number;
  @IsNumber() @Min(0) total!: number;
  @IsString() @Length(3, 3) @Matches(/^[A-Z]{3}$/) currency!: string;
  @IsOptional() @IsIn(['draft', 'pending', 'issued']) status?: 'draft' | 'pending' | 'issued';
  @IsOptional() @IsString() notes?: string;
  @IsOptional() @IsDateString() expectedDate?: string;
  @IsOptional() @IsNumber({ maxDecimalPlaces: 6 }) @Min(0.000001) manualRate?: number;
  @IsOptional() @IsString() rateReason?: string;
  @IsOptional() @IsUUID() approvedByUserId?: string;
  @IsOptional() @IsBoolean() withholdingsEnabled?: boolean;
  @IsOptional() @IsString() supplierContributorType?: string;
  @IsOptional() @IsIn(PARTNER_TAX_REGIMES as unknown as string[]) supplierTaxRegime?: string;
  @IsOptional() @IsString() supplierTaxIdValue?: string;
  @IsOptional() @IsString() @Length(2, 2) @Matches(/^[A-Z]{2}$/) supplierTaxIdCountry?: string;
  @IsOptional() @IsString() supplierTaxIdType?: string;
  @IsOptional() @IsString() supplierFiscalCondition?: string;
  @IsOptional() @IsString() paymentTerms?: string;
  @IsOptional() @IsDateString() issueDate?: string;
  @IsOptional() @IsString() supplierQuoteReference?: string;
  @IsOptional() @IsString() @Length(3, 3) @Matches(/^[A-Z]{3}$/) baseCurrency?: string;
  @IsOptional() @IsNumber() @Min(0) baseTotal?: number;
  @IsOptional() @IsNumber() @Min(0) @Max(100) globalDiscountRate?: number;
  @IsOptional() @IsNumber() @Min(0) globalDiscountAmount?: number;
  @IsOptional() @IsNumber() @Min(0) withholdingAmount?: number;
  @IsOptional() @IsString() supplierNotes?: string;
  @IsOptional() @IsString() internalNotes?: string;
  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @ArrayMinSize(1)
  @Type(() => CreatePurchaseOrderLineDto)
  lines?: CreatePurchaseOrderLineDto[];
}

export class ReturnLineDto {
  @IsUUID() purchaseOrderLineId!: string;
  @IsOptional() @IsUUID() productId?: string;
  @IsOptional() @IsUUID() warehouseId?: string;
  @IsNumber({ maxDecimalPlaces: 4 }) @IsPositive() quantity!: number;
  @IsNumber() @Min(0) unitPrice!: number;
  @IsOptional() @IsString() @Length(1, 64) @Matches(DOCUMENT_REFERENCE_PATTERN) lotNumber?: string;
  @IsOptional()
  @IsString()
  @Length(1, 64)
  @Matches(DOCUMENT_REFERENCE_PATTERN)
  serialNumber?: string;
  @IsOptional() @IsDateString() expirationDate?: string;
}

export class CreatePurchaseReturnDto {
  @IsString() reason!: string;
  @IsOptional() @IsString() reasonCode?: string;
  @IsOptional() @IsString() resolution?: string;
  @IsOptional() @IsString() supplierCreditNo?: string;
  @IsOptional() @IsUUID() warehouseId?: string;
  @IsNumber() @Min(0) subtotal!: number;
  @IsNumber() @Min(0) taxAmount!: number;
  @IsNumber() @Min(0) total!: number;
  @IsArray()
  @ValidateNested({ each: true })
  @ArrayMinSize(1)
  @Type(() => ReturnLineDto)
  lines!: ReturnLineDto[];
}

export class UpdatePurchaseReturnStatusDto {
  @IsString() status!: string;
}

export class UpdatePurchaseOrderStatusDto {
  @IsIn([
    'draft',
    'issued',
    'approved',
    'in_transit',
    'partial',
    'received',
    'invoiced',
    'closed',
    'cancelled',
  ])
  status!: string;
}

export class ReceiveLineDto {
  @IsUUID() lineId!: string;
  @IsOptional() @IsUUID() productId?: string;
  @IsOptional() @IsUUID() warehouseId?: string;
  @IsNumber({ maxDecimalPlaces: 4 }) @IsPositive() quantity!: number;
  @IsOptional() @IsNumber({ maxDecimalPlaces: 4 }) @Min(0) damagedQuantity?: number;
  @IsOptional() @IsNumber({ maxDecimalPlaces: 4 }) @IsPositive() unitCost?: number;
  @IsOptional() @IsString() @Length(1, 64) @Matches(DOCUMENT_REFERENCE_PATTERN) lotNumber?: string;
  @IsOptional()
  @IsString()
  @Length(1, 64)
  @Matches(DOCUMENT_REFERENCE_PATTERN)
  serialNumber?: string;
  @IsOptional() @IsDateString() expirationDate?: string;
}

export class DispatchGuideDto {
  @IsIn(['guide', 'invoice', 'remission', 'waybill']) type!: string;
  @IsString() @Length(1, 40) @Matches(DOCUMENT_REFERENCE_PATTERN) number!: string;
  @IsOptional() @IsString() @Length(2, 2) @Matches(/^[A-Z]{2}$/) country?: string;
  @IsOptional() @IsDateString() issuedAt?: string;
  @IsOptional() @IsString() @Length(0, 140) note?: string;
}

export class CompleteReceiveOrderDto {
  @IsOptional() @IsUUID() operationId?: string;
  @IsOptional() @ValidateNested() @Type(() => DispatchGuideDto) dispatchGuide?: DispatchGuideDto;
}

export class ReceiveOrderDto extends CompleteReceiveOrderDto {
  @IsArray()
  @ValidateNested({ each: true })
  @ArrayMinSize(1)
  @Type(() => ReceiveLineDto)
  lines!: ReceiveLineDto[];
}

export class CreatePurchaseInvoiceLineTaxDto {
  @IsString() taxType!: string;
  @IsNumber({ maxDecimalPlaces: 4 }) @Min(0) percentage!: number;
  @IsNumber() @Min(0) amount!: number;
  @IsNumber() @Min(0) baseImponible!: number;
  @IsOptional() @IsBoolean() isWithholding?: boolean;
  @IsOptional() @IsBoolean() isCreditFiscal?: boolean;
}

export class CreatePurchaseInvoiceLineDto {
  @ValidateIf((line) => !line.purchaseOrderLineId && !line.lineId)
  @IsUUID()
  documentLineId?: string;
  @IsOptional() @IsUUID() purchaseOrderLineId?: string;
  @IsOptional() @IsUUID() lineId?: string;
  @IsNumber({ maxDecimalPlaces: 4 }) @IsPositive() quantity!: number;
  @IsNumber() @Min(0) unitPrice!: number;
  @IsOptional() @IsNumber() @Min(0) @Max(100) taxRate?: number;
  @IsOptional() @IsString() description?: string;
  @IsOptional() @IsUUID() productId?: string;
  @IsOptional() @IsUUID() warehouseId?: string;
  @IsOptional() @IsString() unitOfMeasure?: string;
  @IsOptional() @IsString() note?: string;
  @IsOptional() @IsNumber() @Min(0) @Max(100) discountRate?: number;
  @IsOptional() @IsNumber() @Min(0) discountAmount?: number;
  @IsNumber() @Min(0) lineTotal!: number;
  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => CreatePurchaseInvoiceLineTaxDto)
  taxes?: CreatePurchaseInvoiceLineTaxDto[];
}

export class CreatePurchaseInvoiceDto {
  @IsUUID() purchaseOrderId!: string;
  @IsString() invoiceNumber!: string;
  @IsOptional() @IsString() controlNumber?: string;
  @IsDateString() issueDate!: string;
  @IsOptional() @IsDateString() dueDate?: string;
  @IsString() @Length(3, 3) @Matches(/^[A-Z]{3}$/) currency!: string;
  @IsOptional() @IsString() @Length(3, 3) @Matches(/^[A-Z]{3}$/) baseCurrency?: string;
  @IsNumber() @Min(0) subtotal!: number;
  @IsNumber() @Min(0) taxAmount!: number;
  @IsOptional() @IsNumber() @Min(0) discountAmount?: number;
  @IsOptional() @IsNumber() @Min(0) withholdingAmount?: number;
  @IsNumber() @Min(0) total!: number;
  @IsOptional() @IsString() supplierTaxIdValue?: string;
  @IsOptional() @IsString() @Length(2, 2) @Matches(/^[A-Z]{2}$/) supplierTaxIdCountry?: string;
  @IsOptional() @IsString() supplierTaxIdType?: string;
  @IsOptional() @IsString() supplierFiscalCondition?: string;
  @IsOptional() @IsString() paymentTerms?: string;
  @IsOptional() @IsString() notes?: string;
  @IsOptional() @IsBoolean() supplierAcceptedCurrency?: boolean;
  @IsOptional() @IsString() varianceReason?: string;
  @IsOptional() @IsUUID() approvedByUserId?: string;
  @IsOptional() @IsString() operationId?: string;
  @IsArray()
  @ValidateNested({ each: true })
  @ArrayMinSize(1)
  @Type(() => CreatePurchaseInvoiceLineDto)
  lines!: CreatePurchaseInvoiceLineDto[];
}

export class ApprovePurchaseInvoiceDto {
  @IsOptional() @IsString() varianceReason?: string;
}

export class PayPurchaseInvoiceDto {
  @ValidateIf((payment) => !payment.bankAccountId)
  @IsUUID()
  cashRegisterId?: string;
  @IsOptional() @IsUUID() cashSessionId?: string;
  @IsOptional() @IsUUID() bankAccountId?: string;
  @IsNumber() @IsPositive() amount!: number;
  @IsString() @Length(3, 3) @Matches(/^[A-Z]{3}$/) currency!: string;
  @IsString() paymentReference!: string;
  @IsIn(PURCHASE_INVOICE_PAYMENT_METHODS) paymentMethod!: string;
  @IsOptional() @IsNumber({ maxDecimalPlaces: 6 }) @Min(0.000001) exchangeRate?: number;
  @IsOptional() @IsUUID() currencyRateId?: string;
  @IsOptional() @IsString() rateReason?: string;
}

export class UpsertPartnerPaymentCurrencyDto {
  @IsString() @Length(3, 3) @Matches(/^[A-Z]{3}$/) currency!: string;
  @IsOptional() @IsString() @Length(3, 3) @Matches(/^[A-Z]{3}$/) settlementCurrency?: string;
  @IsIn(['SAME_AS_INVOICE', 'BASE_CURRENCY', 'ALTERNATE_CURRENCY']) settlementMode!:
    | 'SAME_AS_INVOICE'
    | 'BASE_CURRENCY'
    | 'ALTERNATE_CURRENCY';
  @IsIn(['INVOICE_RATE', 'OFFICIAL_AT_PAYMENT']) rateBasis!: 'INVOICE_RATE' | 'OFFICIAL_AT_PAYMENT';
  @IsOptional() @IsBoolean() isEnabled?: boolean;
  @IsOptional() @IsBoolean() appliesIgtf?: boolean;
  @IsOptional() @IsBoolean() requiresRateReason?: boolean;
}

export class CreditPurchaseInvoiceDto {
  @IsNumber() @IsPositive() amount!: number;
  @IsString() reason!: string;
}

export class CancelPurchaseInvoiceDto {
  @IsString() reason!: string;
}

export class UpdatePurchaseOrderDto {
  @IsOptional() @IsString() vendorId?: string;
  @IsOptional() @IsNumber() @Min(0) subtotal?: number;
  @IsOptional() @IsNumber() @Min(0) taxAmount?: number;
  @IsOptional() @IsNumber() @Min(0) total?: number;
  @IsOptional() @IsString() @Length(3, 3) @Matches(/^[A-Z]{3}$/) currency?: string;
  @IsOptional() @IsString() notes?: string;
  @IsOptional() @IsDateString() expectedDate?: string;
  @IsOptional() @IsString() supplierTaxIdValue?: string;
  @IsOptional() @IsString() @Length(2, 2) @Matches(/^[A-Z]{2}$/) supplierTaxIdCountry?: string;
  @IsOptional() @IsString() supplierTaxIdType?: string;
  @IsOptional() @IsString() supplierFiscalCondition?: string;
  @IsOptional() @IsString() paymentTerms?: string;
  @IsOptional() @IsDateString() issueDate?: string;
  @IsOptional() @IsString() supplierQuoteReference?: string;
  @IsOptional() @IsString() @Length(3, 3) @Matches(/^[A-Z]{3}$/) baseCurrency?: string;
  @IsOptional() @IsNumber() @Min(0) baseTotal?: number;
  @IsOptional() @IsNumber() @Min(0) @Max(100) globalDiscountRate?: number;
  @IsOptional() @IsNumber() @Min(0) globalDiscountAmount?: number;
  @IsOptional() @IsNumber() @Min(0) withholdingAmount?: number;
  @IsOptional() @IsString() supplierNotes?: string;
  @IsOptional() @IsString() internalNotes?: string;
}
