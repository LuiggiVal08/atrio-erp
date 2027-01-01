import { Transform } from 'class-transformer';
import {
  IsBoolean,
  IsIn,
  IsNumber,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  Max,
  Min,
} from 'class-validator';

import { normalizeCurrency } from '@/common/utils/currency';

import {
  PAYMENT_DESTINATION_TYPES,
  PAYMENT_METHOD_TYPES,
  normalizePaymentDestinationType,
  normalizePaymentMethodType,
} from '../../domain/payment-method.entity';

export const WALLET_PROVIDERS = ['ZELLE', 'ZINLI', 'PAYPAL', 'OTHER'] as const;
export type WalletProvider = (typeof WALLET_PROVIDERS)[number];

const normalizeCurrencyValue = ({ value }: { value: unknown }) =>
  typeof value === 'string' ? normalizeCurrency(value) : value;
const normalizeMethodType = ({ value }: { value: unknown }) =>
  typeof value === 'string' ? normalizePaymentMethodType(value) : value;
const normalizeDestination = ({ value }: { value: unknown }) =>
  typeof value === 'string' ? normalizePaymentDestinationType(value) : value;

export class CreateCashRegisterDto {
  @IsString() name!: string;
  @IsOptional() @IsUUID() branchId?: string;
  @IsOptional() @IsString() code?: string;
  @IsOptional() @IsString() location?: string;
  @IsOptional() @Matches(/^[A-Z]{3}$/) @Transform(normalizeCurrencyValue) currency?: string;
}

export class UpdateCashRegisterDto {
  @IsOptional() @IsString() name?: string;
  @IsOptional() @IsUUID() branchId?: string;
  @IsOptional() @IsString() code?: string;
  @IsOptional() @IsString() location?: string;
  @IsOptional() @Matches(/^[A-Z]{3}$/) @Transform(normalizeCurrencyValue) currency?: string;
  @IsOptional() @IsBoolean() isActive?: boolean;
}

export class CreatePaymentMethodDto {
  @IsString() name!: string;
  @Transform(normalizeMethodType)
  @IsIn(PAYMENT_METHOD_TYPES)
  type!: string;
  @IsOptional()
  @Transform(normalizeDestination)
  @IsIn(PAYMENT_DESTINATION_TYPES)
  destinationType?: string;
  @IsOptional() @IsNumber() @Min(0) @Max(1) commissionRate?: number;
  @IsOptional() @IsUUID() defaultAccountId?: string | null;
  @IsOptional() @IsUUID() defaultWalletId?: string | null;
  @IsOptional() @IsBoolean() applyTransactionTax?: boolean;
  @IsOptional() @IsUUID() transactionTaxId?: string | null;
}

export class UpdatePaymentMethodDto {
  @IsOptional() @IsString() name?: string;
  @IsOptional()
  @Transform(normalizeMethodType)
  @IsIn(PAYMENT_METHOD_TYPES)
  type?: string;
  @IsOptional()
  @Transform(normalizeDestination)
  @IsIn(PAYMENT_DESTINATION_TYPES)
  destinationType?: string;
  @IsOptional() @IsNumber() @Min(0) @Max(1) commissionRate?: number | null;
  @IsOptional() @IsBoolean() isActive?: boolean;
  @IsOptional() @IsUUID() defaultAccountId?: string | null;
  @IsOptional() @IsUUID() defaultWalletId?: string | null;
  @IsOptional() @IsBoolean() applyTransactionTax?: boolean;
  @IsOptional() @IsUUID() transactionTaxId?: string | null;
}

export class CreateAccountOutflowDto {
  @IsNumber() @Min(0.01) amount!: number;
  @IsOptional() @IsString() description?: string;
  @IsOptional() @IsString() operationId?: string;
}

export class RegisterMovementDto {
  @IsIn(['in', 'out']) type!: 'in' | 'out';
  @IsNumber() @Min(1) amount!: number;
  @IsOptional() @Matches(/^[A-Z]{3}$/) @Transform(normalizeCurrencyValue) currency?: string;
  @IsOptional() @IsNumber() @Min(0) exchangeRate?: number;
  @IsOptional() @IsString() rateReason?: string;
  @IsOptional() @IsString() description?: string;
  @IsOptional() @IsString() category?: string;
  @IsOptional() @IsString() receiptName?: string;
}

export class CreateBankAccountDto {
  @IsString() name!: string;
  @IsString() accountNumber!: string;
  @IsString() bankName!: string;
  @IsIn(['checking', 'savings', 'cash']) accountType!: string;
  @IsOptional() @Matches(/^[A-Z]{3}$/) @Transform(normalizeCurrencyValue) currency?: string;
  @IsOptional() @IsBoolean() isActive?: boolean;
}

export class UpdateBankAccountDto {
  @IsOptional() @IsString() name?: string;
  @IsOptional() @IsString() accountNumber?: string;
  @IsOptional() @IsString() bankName?: string;
  @IsOptional() @IsIn(['checking', 'savings', 'cash']) accountType?: string;
  @IsOptional() @Matches(/^[A-Z]{3}$/) @Transform(normalizeCurrencyValue) currency?: string;
  @IsOptional() @IsBoolean() isActive?: boolean;
  @IsOptional() @IsBoolean() deactivateLinkedPaymentMethods?: boolean;
}

export class CreateWalletDto {
  @IsString() name!: string;
  @IsOptional() @IsIn(WALLET_PROVIDERS) provider?: WalletProvider;
  @IsOptional() @IsString() reference?: string;
  @IsOptional() @Matches(/^[A-Z]{3}$/) @Transform(normalizeCurrencyValue) currency?: string;
  @IsOptional() @IsBoolean() isActive?: boolean;
}

export class UpdateWalletDto {
  @IsOptional() @IsString() name?: string;
  @IsOptional() @IsIn(WALLET_PROVIDERS) provider?: WalletProvider;
  @IsOptional() @IsString() reference?: string;
  @IsOptional() @Matches(/^[A-Z]{3}$/) @Transform(normalizeCurrencyValue) currency?: string;
  @IsOptional() @IsBoolean() isActive?: boolean;
  @IsOptional() @IsBoolean() deactivateLinkedPaymentMethods?: boolean;
}
