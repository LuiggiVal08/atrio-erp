import { IsOptional, IsString, IsDateString, IsIn } from 'class-validator';
import { ApiPropertyOptional } from '@nestjs/swagger';

export type CommercialMapMetric = 'revenue' | 'orders';
export type CommercialMapMode = 'clusters' | 'aggregated';
export type CommercialMapLayer = 'branches' | 'vendors' | 'clients' | 'heatmap';

export class CommercialMapQueryDto {
  @ApiPropertyOptional({ description: 'Fecha inicial (ISO 8601)' })
  @IsOptional()
  @IsDateString()
  from?: string;

  @ApiPropertyOptional({ description: 'Fecha final (ISO 8601)' })
  @IsOptional()
  @IsDateString()
  to?: string;

  @ApiPropertyOptional({ description: 'Filtrar por sucursal específica' })
  @IsOptional()
  @IsString()
  branchId?: string;

  @ApiPropertyOptional({ enum: ['revenue', 'orders'], default: 'revenue' })
  @IsOptional()
  @IsIn(['revenue', 'orders'])
  metric?: CommercialMapMetric;

  @ApiPropertyOptional({
    description: 'Capas a devolver separadas por coma: branches,vendors,clients,heatmap',
    example: 'branches,vendors,clients,heatmap',
  })
  @IsOptional()
  @IsString()
  layers?: string;

  @ApiPropertyOptional({ enum: ['clusters', 'aggregated'], default: 'clusters' })
  @IsOptional()
  @IsIn(['clusters', 'aggregated'])
  mode?: CommercialMapMode;
}

export interface MapPointDto {
  id: string;
  name: string;
  lat: number;
  lng: number;
  type: 'branch' | 'vendor' | 'client';
  value?: number;
  precision?: string;
  address?: string;
  city?: string;
  state?: string;
}

export interface HeatmapCellDto {
  cityId?: string;
  city?: string;
  state?: string;
  lat: number;
  lng: number;
  count: number;
  value: number;
}

export interface CommercialMapResponseDto {
  branches: MapPointDto[];
  vendors: MapPointDto[];
  clients: MapPointDto[];
  heatmap: HeatmapCellDto[];
  summary: {
    totalPoints: number;
    mode: CommercialMapMode;
    withoutLocation: number;
  };
}
