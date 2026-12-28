import {
  IsString,
  IsNotEmpty,
  MaxLength,
  IsIn,
  IsNumber,
  Min,
  Length,
  IsOptional,
} from 'class-validator';

export class DraftContactMessageDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(120)
  partnerName!: string;

  @IsIn(['payment-reminder', 'order-confirmation', 'general'])
  purpose!: 'payment-reminder' | 'order-confirmation' | 'general';

  @IsOptional()
  @IsNumber()
  @Min(0)
  amount?: number;

  @IsOptional()
  @IsString()
  @Length(3, 3)
  currency?: string;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  contextNote?: string;
}
