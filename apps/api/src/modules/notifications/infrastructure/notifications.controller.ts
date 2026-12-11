import {
  BadRequestException,
  Controller,
  Get,
  Param,
  Patch,
  Query,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';

import { JwtAuthGuard } from '@/common/auth/jwt-auth.guard';
import { CurrentUser } from '@/common/decorators/current-user.decorator';

import { NotificationsService } from '../application/notifications.service';
import { OperationalAlertsService } from '../application/operational-alerts.service';
import { NotificationQueryDto } from './dto/notification.dto';

@ApiTags('Notifications')
@UseGuards(JwtAuthGuard)
@ApiBearerAuth()
@Controller('notifications')
export class NotificationsController {
  constructor(
    private readonly notifications: NotificationsService,
    private readonly alerts: OperationalAlertsService,
  ) {}

  @Get()
  @ApiOperation({ summary: 'List actionable notifications for the current tenant and user' })
  async list(@CurrentUser() user: any, @Query() query: NotificationQueryDto) {
    const tenantId = this.tenantId(user);
    try {
      await this.alerts.sync(tenantId);
    } catch {}
    return this.notifications.list(tenantId, user.id, {
      category: query.category,
      limit: query.limit,
      offset: query.offset,
    });
  }

  @Patch('read-all')
  @ApiOperation({ summary: 'Mark all notifications as read' })
  markAllRead(@CurrentUser() user: any) {
    return this.notifications.markAllRead(this.tenantId(user), user.id);
  }

  @Patch(':id/read')
  @ApiOperation({ summary: 'Mark one notification as read' })
  markRead(@Param('id') id: string, @CurrentUser() user: any) {
    return this.notifications.markRead(this.tenantId(user), id, user.id);
  }

  private tenantId(user: any): string {
    if (!user?.effectiveTenantId) throw new BadRequestException('Tenant context is required');
    return user.effectiveTenantId;
  }
}
