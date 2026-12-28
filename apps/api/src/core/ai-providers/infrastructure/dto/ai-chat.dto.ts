import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsIn,
  IsInt,
  IsNumber,
  IsOptional,
  IsString,
  Length,
  Max,
  Min,
  ValidateNested,
} from 'class-validator';

const MAX_PROMPT_CHARS = 16_000;
const MAX_MESSAGES = 32;

export class ChatMessageDto {
  @ApiProperty({ enum: ['system', 'user', 'assistant'] })
  @IsIn(['system', 'user', 'assistant'])
  role!: 'system' | 'user' | 'assistant';

  @ApiProperty({ maxLength: MAX_PROMPT_CHARS })
  @IsString()
  @Length(1, MAX_PROMPT_CHARS)
  content!: string;
}

export class ChatCompletionDto {
  @ApiPropertyOptional({ description: 'Single-turn prompt shorthand', maxLength: MAX_PROMPT_CHARS })
  @IsOptional()
  @IsString()
  @Length(1, MAX_PROMPT_CHARS)
  prompt?: string;

  @ApiPropertyOptional({ type: [ChatMessageDto], maxItems: MAX_MESSAGES })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(MAX_MESSAGES)
  @ValidateNested({ each: true })
  @Type(() => ChatMessageDto)
  messages?: ChatMessageDto[];

  @ApiPropertyOptional({ default: 'generic-assistant', maxLength: 64 })
  @IsOptional()
  @IsString()
  @Length(1, 64)
  templateKey?: string;

  @ApiPropertyOptional({ minimum: 1 })
  @IsOptional()
  @IsInt()
  @Min(1)
  templateVersion?: number;

  @ApiPropertyOptional({ minimum: 0, maximum: 2, default: 0.2 })
  @IsOptional()
  @IsNumber()
  @Min(0)
  @Max(2)
  temperature?: number;

  @ApiPropertyOptional({ minimum: 1, maximum: 4096, default: 1024 })
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(4096)
  maxTokens?: number;
}
