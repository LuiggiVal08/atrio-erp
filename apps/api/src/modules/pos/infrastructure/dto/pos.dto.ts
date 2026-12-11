import { Type } from 'class-transformer';
import {
  IsString,
  IsNumber,
  IsOptional,
  IsArray,
  ValidateNested,
  ArrayMinSize,
  Min,
  IsIn,
  IsUUID,
  IsObject,
  IsBoolean,
} from 'class-validator';

const PAYMENT_METHOD_VALUES = [
  'cash',
  'CASH',
  'card',
  'CARD',
  'card_pos',
  'CARD_POS',
  'transfer',
  'TRANSFER',
  'mobile_payment',
  'MOBILE_PAYMENT',
  'digital',
  'DIGITAL',
  'wallet',
  'WALLET',
  'point',
  'POINT',
  'other',
  'OTHER',
];

export class OpenSessionDto {
  @IsString() cashRegisterId!: string;
  @IsNumber() @Min(0) openingBalance!: number;
  @IsOptional() openingDenominations?: unknown;
}

export class CloseSessionDto {
  @IsNumber() @Min(0) closingBalance!: number;
  @IsOptional() @IsNumber() closingDifference?: number;
  @IsOptional() @IsString() closingNote?: string;
  @IsOptional() closingDenominations?: unknown;
}

export class QuickSaleItemDto {
  @IsUUID() productId!: string;
  @IsOptional() @IsUUID() warehouseId?: string;
  @IsNumber() @Min(1) quantity!: number;
  @IsNumber() @Min(0) unitPrice!: number;
  @IsOptional() @IsString() priceOverrideReason?: string;
  @IsOptional() @IsUUID() approvedByUserId?: string;
}

export class QuickSalePaymentAllocationDto {
  @IsIn(PAYMENT_METHOD_VALUES) method!: string;
  @IsNumber() @Min(0) amount!: number;
  @IsString() currency!: string;
  @IsOptional() @IsNumber() @Min(0) exchangeRate?: number;
  @IsOptional() @IsNumber() @Min(0) receivedAmount?: number;
  @IsOptional() @IsObject() denominationBreakdown?: Record<string, number>;
  @IsOptional() @IsString() currencyRateId?: string;
  @IsOptional() @IsString() paymentMethodId?: string;
  @IsOptional() @IsIn(['CASH_DRAWER', 'BANK_ACCOUNT', 'WALLET']) destinationType?: string;
  @IsOptional() @IsString() destinationId?: string;
  @IsOptional() @IsString() rateReason?: string;
  @IsOptional() @IsString() bankName?: string;
  @IsOptional() @IsString() reference?: string;
  @IsOptional() @IsString() details?: string;
}

export class QuickSaleChangeLineDto {
  @IsString() currency!: string;
  @IsNumber() @Min(0.01) amount!: number;
  @IsOptional() @IsObject() denominationBreakdown?: Record<string, number>;
  @IsOptional() @IsBoolean() acceptedByCustomer?: boolean;
}

export class QuickSaleDto {
  @IsOptional() @IsString() clientId?: string;
  @IsString() cashRegisterId!: string;
  @IsNumber() @Min(0) subtotal!: number;
  @IsNumber() @Min(0) taxAmount!: number;
  @IsNumber() @Min(0) total!: number;
  @IsOptional() @IsString() currency?: string;
  @IsOptional() @IsString() changeCurrency?: string;
  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => QuickSaleChangeLineDto)
  changeLines?: QuickSaleChangeLineDto[];
  @IsOptional()
  @IsIn(['FLOOR_TO_MIN_AVAILABLE_DENOMINATION', 'COMBINE_AVAILABLE_DENOMINATIONS'])
  changeRoundingMode?: string;
  @IsOptional() @IsBoolean() changeAvailabilityConfirmed?: boolean;
  @IsOptional() @IsString() notes?: string;
  @IsOptional() @IsString() operationId?: string;
  @IsOptional() @IsString() priceListId?: string;
  @IsIn(PAYMENT_METHOD_VALUES) paymentMethod!: string;
  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => QuickSalePaymentAllocationDto)
  paymentAllocations?: QuickSalePaymentAllocationDto[];
  @IsArray()
  @ValidateNested({ each: true })
  @ArrayMinSize(1)
  @Type(() => QuickSaleItemDto)
  items!: QuickSaleItemDto[];
}
