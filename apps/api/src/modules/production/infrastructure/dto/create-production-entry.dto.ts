import { Type } from 'class-transformer';
import {
  ArrayMinSize, IsEnum, IsNumber, IsOptional, IsPositive, IsString,
  IsUUID, MaxLength, ValidateNested,
} from 'class-validator';
import { ProductionEntryKind } from '../../domain/production-entry.entity';

export class CreateProductionEntryLineDto {
  @IsUUID() productId!: string;
  @IsNumber() @IsPositive() quantity!: number;
  @IsOptional() @IsNumber() @IsPositive() unitCost?: number;
}

export class CreateProductionEntryDto {
  @IsUUID() warehouseId!: string;
  @IsEnum(ProductionEntryKind) kind!: ProductionEntryKind;
  @IsOptional() @IsString() @MaxLength(1000) notes?: string;
  @IsOptional() @IsString() @MaxLength(120) operationKey?: string;
  @ValidateNested({ each: true }) @Type(() => CreateProductionEntryLineDto) @ArrayMinSize(1)
  lines!: CreateProductionEntryLineDto[];
}
