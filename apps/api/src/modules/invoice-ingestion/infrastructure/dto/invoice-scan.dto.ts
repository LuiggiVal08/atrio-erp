import { Type } from 'class-transformer';
import { IsIn, IsInt, IsOptional, IsUUID, Max, Min } from 'class-validator';

const SCAN_STATUSES = [
  'PENDING',
  'PROCESSING',
  'READY_FOR_REVIEW',
  'FAILED',
  'APPLIED',
  'DISCARDED',
] as const;

export class ListInvoiceScansDto {
  @IsOptional()
  @IsIn(SCAN_STATUSES)
  status?: (typeof SCAN_STATUSES)[number];

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100)
  limit?: number;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  offset?: number;
}

export class ApplyInvoiceScanDto {
  @IsOptional()
  @IsUUID()
  warehouseId?: string;
}
