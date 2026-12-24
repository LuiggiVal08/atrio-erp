import { ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { IsOptional, IsString, IsDateString, IsInt, IsIn, Min, Max } from 'class-validator';

export type CommercialMapMetric = 'revenue' | 'orders' | 'clients';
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

  @ApiPropertyOptional({ enum: ['revenue', 'orders', 'clients'], default: 'revenue' })
  @IsOptional()
  @IsIn(['revenue', 'orders', 'clients'])
  metric?: CommercialMapMetric;

  @ApiPropertyOptional({
    description: 'Radio en kilómetros para filtrar puntos cercanos (1-100)',
    example: 5,
    default: 5,
  })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100)
  radiusKm?: number;

  @ApiPropertyOptional({
    description: 'Capas a devolver separadas por comma: branches,vendors,clients,heatmap',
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
  code?: string;
  managerName?: string;
  value?: number;
  precision?: string;
  address?: string;
  city?: string;
  state?: string;
  warehousesCount?: number;
  nearbyClientsCount?: number;
  linkedVendorsCount?: number;
  coverageLabel?: 'Alta' | 'Media' | 'Baja' | 'N/D';
  coverageRadiusMeters?: number;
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

export interface ZoneRankingItemDto {
  rank: number;
  zoneLabel: string;
  city?: string;
  state?: string;
  percent: number;
  value: number;
}

export interface TopSalesFlowDto {
  zoneLabel: string;
  city?: string;
  state?: string;
  value: number;
  percent: number;
}

export interface CommercialMapResponseDto {
  branches: MapPointDto[];
  vendors: MapPointDto[];
  clients: MapPointDto[];
  heatmap: HeatmapCellDto[];
  zoneRanking: ZoneRankingItemDto[];
  summary: {
    totalPoints: number;
    mode: CommercialMapMode;
    withoutLocation: number;
    branchesCount: number;
    vendorsCount: number;
    clientsGeoCount: number;
    clientsWithoutLocation: number;
    topSalesFlow: TopSalesFlowDto | null;
    radiusKm: number;
  };
}
