import { IsString, IsNumber, IsOptional, IsDateString, Min, Max, IsArray, ValidateNested, ArrayMinSize, IsUUID, IsPositive, IsIn, Matches, Length, IsBoolean } from 'class-validator';
import { Type } from 'class-transformer';

export class CreatePurchaseOrderLineTaxDto {
  @IsIn(['IVA_DEBIT', 'IGTF', 'RETE_IVA', 'RETE_FUENTE', 'RETE_ICA', 'IRPF', 'ISR', 'GANANCIAS', 'RETENCION'])
  taxType!: string;
  @IsNumber({ maxDecimalPlaces: 4 }) @Min(0) @Max(100) percentage!: number;
  @IsOptional() @IsBoolean() isWithholding?: boolean;
  @IsOptional() @IsIn(['LINE', 'IVA']) base?: 'LINE' | 'IVA';
}

export class CreatePurchaseOrderLineDto {
  @IsUUID() productId!: string;
  @IsUUID() warehouseId!: string;
  @IsNumber({ maxDecimalPlaces: 4 }) @IsPositive() quantity!: number;
  @IsNumber() @Min(0) unitCost!: number;
  @IsOptional() @IsNumber() @Min(0) @Max(100) taxRate?: number;
  @IsOptional() @IsNumber() @Min(0) @Max(100) discountRate?: number;
  @IsOptional() @IsString() description?: string;
  @IsOptional() @IsString() unitOfMeasure?: string;
  @IsOptional() @IsString() note?: string;
  @IsOptional() @IsArray() @ValidateNested({ each: true }) @Type(() => CreatePurchaseOrderLineTaxDto)
  taxes?: CreatePurchaseOrderLineTaxDto[];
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
  @IsOptional() @IsBoolean() withholdingsEnabled?: boolean;
  @IsOptional() @IsString() supplierContributorType?: string;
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
  @IsIn(['approved', 'in_transit', 'partial', 'received', 'cancelled']) status!: string;
}

export class ReceiveLineDto {
  @IsUUID() lineId!: string;
  @IsOptional() @IsUUID() productId?: string;
  @IsOptional() @IsUUID() warehouseId?: string;
  @IsNumber({ maxDecimalPlaces: 4 }) @IsPositive() quantity!: number;
  @IsOptional() @IsNumber({ maxDecimalPlaces: 4 }) @Min(0) damagedQuantity?: number;
  @IsOptional() @IsNumber({ maxDecimalPlaces: 4 }) @IsPositive() unitCost?: number;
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
