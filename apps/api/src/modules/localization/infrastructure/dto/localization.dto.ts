import { IsString, IsNumber, IsEnum, IsOptional, IsBoolean, IsInt, Min, IsArray, Matches, Length } from 'class-validator';

export class CreateTaxDto {
  @IsString() name!: string;
  @IsNumber() @Min(0) rate!: number;
  @IsEnum(['percentage', 'fixed']) type!: 'percentage' | 'fixed';
  @IsOptional() @IsString() country?: string;
}

export class UpdateTaxDto {
  @IsOptional() @IsString() name?: string;
  @IsOptional() @IsNumber() @Min(0) rate?: number;
  @IsOptional() @IsEnum(['percentage', 'fixed']) type?: 'percentage' | 'fixed';
  @IsOptional() @IsString() isActive?: string;
  @IsOptional() @IsString() country?: string;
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
  @Matches(/^[A-Za-z]{3}$/) currency!: string;
}

export class SetTenantCurrencyDto {
  @IsBoolean() isEnabled!: boolean;
  @IsOptional() @IsInt() @Min(0) displayOrder?: number;
}

export class SetBranchCurrencyDto {
  @IsBoolean() isEnabled!: boolean;
}

export class UpdatePricingCurrencyDto {
  @IsOptional() @Matches(/^[A-Za-z]{3}$/) currency?: string | null;
  @IsOptional() @Length(1, 100) branchId?: string;
}

export class ListCurrenciesDto {
  @IsOptional() @Length(1, 100) branchId?: string;
}

export class PreviewBaseCurrencyChangeDto {
  @Matches(/^[A-Za-z]{3}$/) target!: string;
  @IsOptional() @Matches(/^[A-Za-z]{3}$/) pivotCurrency?: string;
}

export class ChangeBaseCurrencyDto {
  @Matches(/^[A-Za-z]{3}$/) expectedBase!: string;
  @IsBoolean() confirm!: boolean;
  @IsOptional() @Matches(/^[A-Za-z]{3}$/) pivotCurrency?: string;
}
