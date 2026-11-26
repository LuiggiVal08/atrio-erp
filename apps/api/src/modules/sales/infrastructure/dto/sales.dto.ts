import { IsString, IsNumber, IsOptional, Min, IsUUID, IsDateString } from 'class-validator';

export class CreateSalesOrderDto {
  @IsString() documentId!: string;
  @IsString() clientId!: string;
  @IsNumber() @Min(0) subtotal!: number;
  @IsNumber() @Min(0) taxAmount!: number;
  @IsNumber() @Min(0) total!: number;
  @IsString() currency!: string;
  @IsOptional() @IsString() notes?: string;
}

export class AddSalesOrderLineDto {
  @IsString() productId!: string;
  @IsString() productName!: string;
  @IsOptional() @IsString() productSku?: string;
  @IsNumber() quantity!: number;
  @IsNumber() unitPrice!: number;
  @IsNumber() lineTotal!: number;
  @IsOptional() @IsNumber() minMarginPercent?: number;
  @IsOptional() @IsString() priceOverrideReason?: string;
  @IsOptional() @IsUUID() approvedByUserId?: string;
}

export class UpdateSalesOrderDto {
  @IsOptional() @IsString() clientId?: string;
  @IsOptional() @IsNumber() @Min(0) subtotal?: number;
  @IsOptional() @IsNumber() @Min(0) taxAmount?: number;
  @IsOptional() @IsNumber() @Min(0) total?: number;
  @IsOptional() @IsString() currency?: string;
  @IsOptional() @IsString() notes?: string;
}

export class UpdateSalesOrderStatusDto {
  @IsString() status!: string;
}

export class CreateSalesInvoiceDto {
  @IsString() documentId!: string;
  @IsOptional() @IsString() salesOrderId?: string;
  @IsString() clientId!: string;
  @IsNumber() @Min(0) subtotal!: number;
  @IsNumber() @Min(0) taxAmount!: number;
  @IsNumber() @Min(0) total!: number;
  @IsString() currency!: string;
  @IsOptional() @IsNumber() currencyRate?: number;
  @IsOptional() @IsString() notes?: string;
  @IsOptional() @IsUUID() salespersonId?: string;
  @IsOptional() @IsNumber() commissionRate?: number;
  @IsOptional() @IsDateString() dueDate?: string;
}

export class UpdateSalesInvoiceDto {
  @IsOptional() @IsString() clientId?: string;
  @IsOptional() @IsNumber() @Min(0) subtotal?: number;
  @IsOptional() @IsNumber() @Min(0) taxAmount?: number;
  @IsOptional() @IsNumber() @Min(0) total?: number;
  @IsOptional() @IsString() currency?: string;
  @IsOptional() @IsNumber() currencyRate?: number;
  @IsOptional() @IsString() notes?: string;
}

export class PayInvoiceDto {
  @IsUUID() paymentMethodId!: string;
  @IsOptional() @IsUUID() cashSessionId?: string;
  @IsOptional() @IsUUID() cashRegisterId?: string;
}
