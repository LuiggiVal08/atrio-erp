import { IsOptional, IsIn } from 'class-validator';

export class SummarizeDashboardDto {
  @IsOptional()
  @IsIn(['all', 'sales', 'inventory', 'cash'])
  focus?: 'all' | 'sales' | 'inventory' | 'cash';
}
