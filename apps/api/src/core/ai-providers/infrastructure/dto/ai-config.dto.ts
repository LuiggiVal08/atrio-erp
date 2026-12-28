import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsBoolean, IsIn, IsOptional, IsString, Matches } from 'class-validator';

import { AICapability } from '../../domain/ai-errors';

/** Providers a tenant may configure (must match the supported provider classes). */
export const AI_PROVIDER_ALLOWLIST = ['openai-compatible', 'google', 'vertex'] as const;

const MODEL_PATTERN = /^[A-Za-z0-9._:-]{1,128}$/;
const BASE_URL_PATTERN = /^https?:\/\/\S+$/i;

export class SaveTenantAIConfigDto {
  @ApiProperty({ example: true })
  @IsBoolean()
  enabled!: boolean;

  @ApiProperty({ enum: AI_PROVIDER_ALLOWLIST })
  @IsIn(AI_PROVIDER_ALLOWLIST as unknown as string[])
  provider!: (typeof AI_PROVIDER_ALLOWLIST)[number];

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @Matches(BASE_URL_PATTERN, { message: 'baseUrl must be a valid http(s) URL' })
  baseUrl?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @Matches(MODEL_PATTERN, { message: 'model contains invalid characters' })
  model?: string;

  @ApiPropertyOptional({ description: 'Vertex: GCP project id' })
  @IsOptional()
  @IsString()
  projectId?: string;

  @ApiPropertyOptional({ description: 'Vertex: region (us-central1, etc.)' })
  @IsOptional()
  @IsString()
  location?: string;

  @ApiPropertyOptional({
    description:
      'Provider API key. Omit to keep the stored key; send empty string to clear it. Never returned by the API.',
  })
  @IsOptional()
  @IsString()
  apiKey?: string;

  @ApiPropertyOptional({
    description:
      'Vertex JSON credentials. Omit to keep the stored value; send empty string to clear it. Never returned by the API.',
  })
  @IsOptional()
  @IsString()
  credentials?: string;
}

export class TestTenantAIConfigDto {
  @ApiPropertyOptional({ enum: ['chat', 'vision'], default: 'chat' })
  @IsOptional()
  @IsIn(['chat', 'vision'])
  capability?: AICapability;
}
