import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsString,
  IsNotEmpty,
  MaxLength,
  IsOptional,
  IsArray,
  ArrayMinSize,
  ArrayMaxSize,
} from 'class-validator';

export class CategorizePurchaseLineDto {
  @ApiProperty({ description: 'Description of the purchase or invoice line', maxLength: 300 })
  @IsString()
  @IsNotEmpty()
  @MaxLength(300)
  description!: string;

  @ApiPropertyOptional({ description: 'Supplier category or classification', maxLength: 80 })
  @IsOptional()
  @IsString()
  @MaxLength(80)
  supplierCategory?: string;

  @ApiProperty({
    description: 'Allowed categories whitelist',
    type: [String],
    minItems: 1,
    maxItems: 30,
  })
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(30)
  @IsString({ each: true })
  @MaxLength(80, { each: true })
  allowedCategories!: string[];

  @ApiPropertyOptional({ description: 'Optional tax code', maxLength: 20 })
  @IsOptional()
  @IsString()
  @MaxLength(20)
  taxCode?: string;
}
