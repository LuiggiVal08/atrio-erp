import { IsString, IsNumber, IsEnum, IsOptional, IsBoolean, IsInt, Min, IsArray, Matches, Length, IsDateString, IsUUID } from 'class-validator';

export const TAX_LIABILITIES = ['GRAVADO', 'EXENTO', 'NO_SUJETO'] as const;
export const TAX_CALCULATION_BASES = ['LINE_NET', 'SUBTOTAL', 'CURRENCY_PAYMENT'] as const;

export class CreateTaxDto {
  @IsString() name!: string;
  @IsNumber() @Min(0) rate!: number;
  @IsEnum(['percentage', 'fixed']) type!: 'percentage' | 'fixed';
  @IsOptional() @IsString() country?: string;
  @IsOptional() @IsString() code?: string;
  @IsOptional() @IsEnum(TAX_LIABILITIES) liability?: (typeof TAX_LIABILITIES)[number];
  @IsOptional() @IsEnum(TAX_CALCULATION_BASES) calculationBase?: (typeof TAX_CALCULATION_BASES)[number];
  @IsOptional() @IsDateString() validFrom?: string;
  @IsOptional() @IsDateString() validTo?: string;
  @IsOptional() @IsUUID() taxRegimeId?: string;
  @IsOptional() @IsString() exemptReason?: string;
}

export class UpdateTaxDto {
  @IsOptional() @IsString() name?: string;
  @IsOptional() @IsNumber() @Min(0) rate?: number;
  @IsOptional() @IsEnum(['percentage', 'fixed']) type?: 'percentage' | 'fixed';
  @IsOptional() @IsBoolean() isActive?: boolean;
  @IsOptional() @IsString() country?: string;
  @IsOptional() @IsString() code?: string;
  @IsOptional() @IsEnum(TAX_LIABILITIES) liability?: (typeof TAX_LIABILITIES)[number];
  @IsOptional() @IsEnum(TAX_CALCULATION_BASES) calculationBase?: (typeof TAX_CALCULATION_BASES)[number];
  @IsOptional() @IsDateString() validFrom?: string;
  @IsOptional() @IsDateString() validTo?: string;
  @IsOptional() @IsUUID() taxRegimeId?: string;
  @IsOptional() @IsString() exemptReason?: string;
}

export class CreateCurrencyRateDto {
  @IsString() fromCurrency!: string;
  @IsString() toCurrency!: string;
  @IsNumber() @Min(0.000001) rate!: number;
  @IsString() date!: string; // ISO date
}

export class SyncCurrencyRateDto {
  @IsString() fromCurrency!: string;
  @IsString() toCurrency!: string;
  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  providerIds?: string[];
}

export class PreviewCurrencyRateDto extends SyncCurrencyRateDto {}

export class CurrencyCodeDto {
  @Matches(/^[A-Za-z]{3,8}$/) currency!: string;
}

export class SetTenantCurrencyDto {
  @IsBoolean() isEnabled!: boolean;
  @IsOptional() @IsInt() @Min(0) displayOrder?: number;
}

export class SetBranchCurrencyDto {
  @IsBoolean() isEnabled!: boolean;
}

export class UpdatePricingCurrencyDto {
  @IsOptional() @Matches(/^[A-Za-z]{3,8}$/) currency?: string | null;
  @IsOptional() @Length(1, 100) branchId?: string;
}

export class ListCurrenciesDto {
  @IsOptional() @Length(1, 100) branchId?: string;
}

export class PreviewBaseCurrencyChangeDto {
  @Matches(/^[A-Za-z]{3,8}$/) target!: string;
  @IsOptional() @Matches(/^[A-Za-z]{3,8}$/) pivotCurrency?: string;
}

export class ChangeBaseCurrencyDto {
  @Matches(/^[A-Za-z]{3,8}$/) expectedBase!: string;
  @IsBoolean() confirm!: boolean;
  @IsOptional() @Matches(/^[A-Za-z]{3,8}$/) pivotCurrency?: string;
}
