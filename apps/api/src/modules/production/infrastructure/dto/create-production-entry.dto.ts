import { Type } from 'class-transformer';
import {
  ArrayMinSize,
  IsEnum,
  IsIn,
  IsNumber,
  IsOptional,
  IsPositive,
  IsString,
  IsUUID,
  MaxLength,
  ValidateNested,
} from 'class-validator';

import { ProductionEntryKind } from '../../domain/production-entry.entity';

export const PRODUCTION_COST_ESTIMATE_SOURCES = ['PRODUCT_COST', 'MANUAL_ESTIMATE'] as const;

export class CreateProductionEntryLineDto {
  @IsUUID() productId!: string;
  @IsNumber() @IsPositive() quantity!: number;
  @IsOptional() @IsNumber() @IsPositive() unitCost?: number;
  @IsOptional()
  @IsIn(PRODUCTION_COST_ESTIMATE_SOURCES)
  costEstimateSource?: (typeof PRODUCTION_COST_ESTIMATE_SOURCES)[number];
  @IsOptional() @IsUUID() approvedByUserId?: string;
}

export class CreateProductionEntryDto {
  @IsUUID() warehouseId!: string;
  @IsEnum(ProductionEntryKind) kind!: ProductionEntryKind;
  @IsOptional() @IsString() @MaxLength(1000) notes?: string;
  @IsOptional() @IsString() @MaxLength(120) batchCode?: string;
  @IsOptional() @IsString() @MaxLength(1000) reasonNote?: string;
  @IsOptional() @IsString() @MaxLength(120) operationKey?: string;
  @IsOptional() @IsString() operationId?: string;
  @ValidateNested({ each: true })
  @Type(() => CreateProductionEntryLineDto)
  @ArrayMinSize(1)
  lines!: CreateProductionEntryLineDto[];
}
