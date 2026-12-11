import { Transform, Type } from 'class-transformer';
import { IsBoolean, IsInt, IsNumber, IsOptional, IsString, Min } from 'class-validator';

const nullableNumber = ({ value }: { value: unknown }) =>
  value === '' || value === null ? null : value;

export class CreateProductSupplierDto {
  @IsString() supplierId!: string;
  @IsOptional() @IsString() supplierSku?: string;
  @IsOptional() @Transform(nullableNumber) @Type(() => Number) @IsNumber() @Min(0) unitCost?:
    | number
    | null;
  @IsOptional() @Transform(nullableNumber) @Type(() => Number) @IsNumber() @Min(0) lastCost?:
    | number
    | null;
  @IsOptional() @Transform(nullableNumber) @Type(() => Number) @IsInt() @Min(0) leadTimeDays?:
    | number
    | null;
  @IsOptional() @IsBoolean() isPrimary?: boolean;
  @IsOptional() @IsBoolean() isActive?: boolean;
  @IsOptional() @Type(() => Number) @IsInt() @Min(0) priority?: number;
}

export class UpdateProductSupplierDto {
  @IsOptional() @IsString() supplierSku?: string;
  @IsOptional() @Transform(nullableNumber) @Type(() => Number) @IsNumber() @Min(0) unitCost?:
    | number
    | null;
  @IsOptional() @Transform(nullableNumber) @Type(() => Number) @IsNumber() @Min(0) lastCost?:
    | number
    | null;
  @IsOptional() @Transform(nullableNumber) @Type(() => Number) @IsInt() @Min(0) leadTimeDays?:
    | number
    | null;
  @IsOptional() @IsBoolean() isPrimary?: boolean;
  @IsOptional() @IsBoolean() isActive?: boolean;
  @IsOptional() @Type(() => Number) @IsInt() @Min(0) priority?: number;
}
