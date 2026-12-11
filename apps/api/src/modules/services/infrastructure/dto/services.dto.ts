import {
  IsBoolean,
  IsDateString,
  IsIn,
  IsNumber,
  IsOptional,
  IsPositive,
  IsString,
  IsUUID,
  Length,
  Matches,
  MaxLength,
  Min,
} from 'class-validator';

import {
  SERVICE_PAYMENT_DESTINATIONS,
  type ServicePaymentDestination,
} from '../../application/service-payment.service';
import { SERVICE_PERIODICITIES } from '../../domain/service.entity';

const CURRENCY_PATTERN = /^[A-Z]{3}$/;
const PAYMENT_METHODS = [
  'cash',
  'card',
  'transfer',
  'mobile_payment',
  'digital',
  'point',
  'other',
  'external',
];

export class CreateServiceDto {
  @IsString() @Length(1, 120) name!: string;
  @IsOptional() @IsUUID() branchId?: string;
  @IsOptional() @IsUUID() partnerId?: string;
  @IsString() @Length(3, 3) @Matches(CURRENCY_PATTERN) currency!: string;
  @IsOptional() @IsIn([...SERVICE_PERIODICITIES]) periodicity?: string;
  @IsOptional() @IsNumber({ maxDecimalPlaces: 2 }) @Min(0) defaultAmount?: number;
}

export class UpdateServiceDto {
  @IsOptional() @IsString() @Length(1, 120) name?: string;
  @IsOptional() @IsUUID() branchId?: string | null;
  @IsOptional() @IsUUID() partnerId?: string | null;
  @IsOptional() @IsString() @Length(3, 3) @Matches(CURRENCY_PATTERN) currency?: string;
  @IsOptional() @IsIn([...SERVICE_PERIODICITIES]) periodicity?: string | null;
  @IsOptional() @IsNumber({ maxDecimalPlaces: 2 }) @Min(0) defaultAmount?: number;
  @IsOptional() @IsBoolean() isActive?: boolean;
}

export class CreateServiceBillDto {
  @IsUUID() serviceId!: string;
  @IsString() @Length(1, 60) period!: string;
  @IsNumber({ maxDecimalPlaces: 2 }) @IsPositive() amount!: number;
  @IsOptional() @IsString() @Length(3, 3) @Matches(CURRENCY_PATTERN) currency?: string;
  @IsOptional() @IsUUID() branchId?: string;
  @IsOptional() @IsUUID() partnerId?: string;
  @IsOptional() @IsDateString() dueDate?: string;
  @IsOptional() @IsString() @MaxLength(500) notes?: string;
}

export class PayServiceBillDto {
  @IsNumber({ maxDecimalPlaces: 2 }) @IsPositive() amount!: number;
  @IsString() @Length(3, 3) @Matches(CURRENCY_PATTERN) currency!: string;
  @IsIn(PAYMENT_METHODS) paymentMethod!: string;
  @IsOptional() @IsUUID() paymentMethodId?: string;
  @IsIn([...SERVICE_PAYMENT_DESTINATIONS]) destinationType!: ServicePaymentDestination;
  @IsOptional() @IsUUID() destinationId?: string;
  @IsOptional() @IsUUID() cashRegisterId?: string;
  @IsOptional() @IsUUID() cashSessionId?: string;
  @IsOptional() @IsString() @MaxLength(120) paymentReference?: string;
  @IsOptional() @IsNumber({ maxDecimalPlaces: 6 }) @IsPositive() exchangeRate?: number;
  @IsOptional() @IsUUID() currencyRateId?: string;
  @IsOptional() @IsString() @MaxLength(200) rateReason?: string;
}

export class QuickServicePaymentDto extends PayServiceBillDto {
  @IsOptional() @IsUUID() serviceId?: string;
  @IsOptional() @IsString() @Length(1, 120) name?: string;
  @IsOptional() @IsUUID() branchId?: string;
  @IsOptional() @IsUUID() partnerId?: string;
  @IsOptional() @IsIn([...SERVICE_PERIODICITIES]) periodicity?: string;
  @IsOptional() @IsNumber({ maxDecimalPlaces: 2 }) @Min(0) defaultAmount?: number;
  @IsString() @Length(1, 60) period!: string;
  @IsOptional() @IsDateString() dueDate?: string;
  @IsOptional() @IsString() @MaxLength(500) notes?: string;
}
