import { Type } from 'class-transformer';
import { IsIn, IsInt, IsOptional, Max, Min } from 'class-validator';

import { NotificationCategory } from '../../domain/notification.entity';

export class NotificationQueryDto {
  @IsOptional()
  @IsIn(['APPROVAL', 'STOCK', 'SYSTEM'])
  category?: NotificationCategory;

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
