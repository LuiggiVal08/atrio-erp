import {
  IsBoolean,
  IsDateString,
  IsNumber,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  MaxLength,
  Min,
} from 'class-validator';

export class CreatePriceListItemDto {
  @IsUUID() productId!: string;
  @IsNumber() @Min(0) unitPrice!: number;
}

export class CreatePriceListDto {
  @IsString() name!: string;
  @IsUUID() vendorId!: string;
  @Matches(/^[A-Z]{3}$/) currency!: string;
  @IsOptional() @IsDateString() validFrom?: string;
  @IsOptional() @IsDateString() validTo?: string;
  @IsOptional() @IsBoolean() isActive?: boolean;
}

export class UpdatePriceListDto {
  @IsOptional() @IsString() name?: string;
  @IsOptional() @IsUUID() vendorId?: string;
  @IsOptional() @Matches(/^[A-Z]{3}$/) currency?: string;
  @IsOptional() @IsDateString() validFrom?: string;
  @IsOptional() @IsDateString() validTo?: string;
  @IsOptional() @IsBoolean() isActive?: boolean;
}

export class AddPriceListItemDto {
  @IsUUID() productId!: string;
  @IsNumber() @Min(0) unitPrice!: number;
  @IsString() @MaxLength(64) purchaseUnit!: string;
  @IsNumber() @Min(0.000001) conversionFactor!: number;
  @IsOptional() @IsNumber() @Min(0) minQuantity?: number;
}

export class UpdatePriceListItemDto {
  @IsOptional() @IsUUID() productId?: string;
  @IsNumber() @Min(0) unitPrice!: number;
  @IsString() @MaxLength(64) purchaseUnit!: string;
  @IsNumber() @Min(0.000001) conversionFactor!: number;
  @IsOptional() @IsNumber() @Min(0) minQuantity?: number;
}
