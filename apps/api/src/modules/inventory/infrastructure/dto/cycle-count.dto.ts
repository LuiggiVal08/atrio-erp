import { Type } from 'class-transformer';
import {
  IsArray,
  IsEnum,
  IsNumber,
  IsOptional,
  IsString,
  IsUUID,
  Min,
  ValidateNested,
  ArrayMinSize,
} from 'class-validator';

export enum CycleCountReasonDtoEnum {
  PHYSICAL_COUNT = 'PHYSICAL_COUNT',
  SHRINKAGE = 'SHRINKAGE',
  FOUND_OVERAGE = 'FOUND_OVERAGE',
  DAMAGE = 'DAMAGE',
  EXPIRED = 'EXPIRED',
  AUDIT_CORRECTION = 'AUDIT_CORRECTION',
}

export class CycleCountLineDto {
  @IsUUID()
  productId!: string;

  @IsOptional()
  @IsUUID()
  lotId?: string | null;

  @IsNumber()
  @Min(0)
  systemQuantity!: number;

  @IsNumber()
  @Min(0)
  countedQuantity!: number;

  @IsOptional()
  @IsEnum(CycleCountReasonDtoEnum)
  lineReason?: CycleCountReasonDtoEnum | null;
}

export class CreateCycleCountDto {
  @IsOptional()
  @IsUUID()
  warehouseId?: string;

  @IsEnum(CycleCountReasonDtoEnum)
  reason!: CycleCountReasonDtoEnum;

  @IsOptional()
  @IsString()
  notes?: string;

  @IsOptional()
  @IsString()
  operationId?: string;

  @IsArray()
  @ArrayMinSize(1)
  @ValidateNested({ each: true })
  @Type(() => CycleCountLineDto)
  lines!: CycleCountLineDto[];
}
