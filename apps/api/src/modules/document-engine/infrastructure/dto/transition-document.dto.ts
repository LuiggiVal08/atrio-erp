import { OmitType } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { IsEnum, IsNumber, IsOptional, IsString, IsArray, ValidateNested } from 'class-validator';

import { DocumentStatus } from '../../domain/document.entity';
import { CreateDocumentLineDto } from './create-document.dto';

export class CreateCounterDocumentLineDto extends OmitType(CreateDocumentLineDto, [
  'unitPrice',
] as const) {
  @IsNumber()
  unitPrice: number;
}

export class TransitionDocumentDto {
  @IsEnum(DocumentStatus)
  targetStatus: DocumentStatus;

  @IsOptional()
  @IsString()
  operationId?: string;
}

export class SubmitDocumentDto {}

export class ApproveDocumentDto {}

export class RejectDocumentDto {
  @IsString()
  rejectionReason: string;

  @IsOptional()
  @IsString()
  operationId?: string;
}

export class CreateCounterDocumentDto {
  @IsString()
  counterDocumentType: string;

  @IsOptional()
  @IsString()
  reason?: string;

  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => CreateCounterDocumentLineDto)
  lines: CreateCounterDocumentLineDto[];
}
