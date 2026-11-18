import { IsString, IsNumber, IsOptional, IsDateString, Min, Max, IsArray, ValidateNested, ArrayMinSize, IsUUID, IsPositive, IsIn, Matches, Length } from 'class-validator';
import { Type } from 'class-transformer';

export class CreatePurchaseOrderLineDto {
  @IsUUID() productId!: string;
  @IsUUID() warehouseId!: string;
  @IsNumber({ maxDecimalPlaces: 4 }) @IsPositive() quantity!: number;
  @IsNumber() @Min(0) unitCost!: number;
  @IsOptional() @IsNumber() @Min(0) @Max(100) taxRate?: number;
  @IsOptional() @IsNumber() @Min(0) @Max(100) discountRate?: number;
  @IsOptional() @IsString() description?: string;
}

export class CreatePurchaseOrderDto {
  @IsOptional() @IsString() documentId?: string;
  @IsString() vendorId!: string;
  @IsNumber() @Min(0) subtotal!: number;
  @IsNumber() @Min(0) taxAmount!: number;
  @IsNumber() @Min(0) total!: number;
  @IsString() @Length(3, 3) @Matches(/^[A-Z]{3}$/) currency!: string;
  @IsOptional() @IsString() notes?: string;
  @IsOptional() @IsDateString() expectedDate?: string;
  @IsOptional() @IsNumber({ maxDecimalPlaces: 6 }) @Min(0.000001) manualRate?: number;
  @IsOptional() @IsString() rateReason?: string;
  @IsOptional() @IsArray() @ValidateNested({ each: true }) @ArrayMinSize(1) @Type(() => CreatePurchaseOrderLineDto)
  lines?: CreatePurchaseOrderLineDto[];
}

export class ReturnLineDto {
  @IsUUID() productId!: string;
  @IsUUID() warehouseId!: string;
  @IsNumber({ maxDecimalPlaces: 4 }) @IsPositive() quantity!: number;
  @IsNumber() @Min(0) unitPrice!: number;
}

export class CreatePurchaseReturnDto {
  @IsString() reason!: string;
  @IsOptional() @IsString() reasonCode?: string;
  @IsOptional() @IsString() resolution?: string;
  @IsOptional() @IsString() supplierCreditNo?: string;
  @IsOptional() @IsUUID() warehouseId?: string;
  @IsNumber() @Min(0) subtotal!: number;
  @IsNumber() @Min(0) taxAmount!: number;
  @IsNumber() @Min(0) total!: number;
  @IsArray() @ValidateNested({ each: true }) @ArrayMinSize(1) @Type(() => ReturnLineDto)
  lines!: ReturnLineDto[];
}

export class UpdatePurchaseReturnStatusDto {
  @IsString() status!: string;
}

export class UpdatePurchaseOrderStatusDto {
  @IsIn(['approved', 'partial', 'received', 'cancelled']) status!: string;
}

export class ReceiveLineDto {
  @IsUUID() lineId!: string;
  @IsOptional() @IsUUID() productId?: string;
  @IsOptional() @IsUUID() warehouseId?: string;
  @IsNumber({ maxDecimalPlaces: 4 }) @IsPositive() quantity!: number;
}

export class CompleteReceiveOrderDto {
  @IsOptional() @IsUUID() operationId?: string;
}

export class ReceiveOrderDto extends CompleteReceiveOrderDto {
  @IsArray() @ValidateNested({ each: true }) @ArrayMinSize(1) @Type(() => ReceiveLineDto)
  lines!: ReceiveLineDto[];
}

export class UpdatePurchaseOrderDto {
  @IsOptional() @IsString() vendorId?: string;
  @IsOptional() @IsNumber() @Min(0) subtotal?: number;
  @IsOptional() @IsNumber() @Min(0) taxAmount?: number;
  @IsOptional() @IsNumber() @Min(0) total?: number;
  @IsOptional() @IsString() @Length(3, 3) @Matches(/^[A-Z]{3}$/) currency?: string;
  @IsOptional() @IsString() notes?: string;
  @IsOptional() @IsDateString() expectedDate?: string;
}
