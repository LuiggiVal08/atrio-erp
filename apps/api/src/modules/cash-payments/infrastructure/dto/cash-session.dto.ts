import { Type } from 'class-transformer';
import {
  ArrayMinSize,
  IsArray,
  IsBoolean,
  IsIn,
  IsInt,
  IsNumber,
  IsObject,
  IsOptional,
  IsString,
  IsUUID,
  Min,
  ValidateNested,
} from 'class-validator';

import { CASH_MOVEMENT_TYPES } from '../../domain/cash-session.entity';

export class OpeningBalanceDto {
  @IsString()
  currency: string;

  @IsNumber()
  @Min(0)
  amount: number;
}

export class OpenCashSessionDto {
  @IsUUID()
  cashRegisterId: string;

  @IsNumber()
  @Min(0)
  openingBalance: number;

  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => OpeningBalanceDto)
  openingBalances?: OpeningBalanceDto[];

  @IsOptional()
  @IsObject()
  openingDenominations?: Record<string, Record<string, number>>;

  @IsOptional()
  @IsBoolean()
  blindClose?: boolean;
}

export class DenominationCountDto {
  @IsString()
  currency: string;

  @IsNumber()
  @Min(0)
  denomination: number;

  @IsInt()
  @Min(0)
  quantity: number;
}

export class SubmitCountsDto {
  @IsIn(['OPENING', 'CLOSING'])
  countType: 'OPENING' | 'CLOSING';

  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => DenominationCountDto)
  counts: DenominationCountDto[];
}

export class CloseCashSessionDto {
  @IsOptional()
  @IsString()
  justificationNote?: string;

  @IsOptional()
  @IsObject()
  countedBalances?: Record<string, number>;
}

export class ManualCashMovementDto {
  @IsIn(Object.values(CASH_MOVEMENT_TYPES))
  movementType: string;

  @IsNumber()
  @Min(0.01)
  amount: number;

  @IsOptional()
  @IsString()
  currency?: string;

  @IsString()
  reason: string;

  @IsOptional()
  @IsString()
  reference?: string;

  @IsOptional()
  @IsNumber()
  @Min(0)
  exchangeRate?: number;

  @IsOptional()
  @IsObject()
  denominations?: Record<string, number>;
}

export class CatalogDenominationDto {
  @IsString()
  currency: string;

  @IsNumber()
  @Min(0)
  denomination: number;

  @IsOptional()
  @IsBoolean()
  isActive?: boolean;
}

export class PaymentLineDto {
  @IsString()
  method: string;

  @IsIn(['CASH_DRAWER', 'BANK_ACCOUNT', 'WALLET'])
  destinationType: string;

  @IsOptional()
  @IsString()
  destinationId?: string;

  @IsOptional()
  @IsString()
  paymentMethodId?: string;

  @IsString()
  currency: string;

  @IsNumber()
  @Min(0)
  amount: number;

  @IsOptional()
  @IsNumber()
  @Min(0)
  exchangeRate?: number;

  @IsOptional()
  @IsNumber()
  baseAmount?: number;

  @IsOptional()
  @IsNumber()
  appliedDocumentAmount?: number;

  @IsOptional()
  @IsString()
  paymentReference?: string;

  @IsOptional()
  @IsString()
  lineType?: string;
}

export class RecordPaymentLinesDto {
  @IsString()
  documentType: string;

  @IsString()
  documentId: string;

  @IsArray()
  @ArrayMinSize(1)
  @ValidateNested({ each: true })
  @Type(() => PaymentLineDto)
  lines: PaymentLineDto[];

  @IsOptional()
  @IsUUID()
  cashSessionId?: string;

  @IsOptional()
  @IsUUID()
  cashRegisterId?: string;
}
