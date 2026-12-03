import { Module } from '@nestjs/common';
import { AuditModule } from '@/common/audit/audit.module';
import { NotificationsService } from './application/notifications.service';
import { OperationalAlertsService } from './application/operational-alerts.service';
import { NotificationEventListener } from './application/notification-event.listener';
import { PrismaNotificationsRepository } from './infrastructure/prisma-notifications.repository';
import { NotificationsController } from './infrastructure/notifications.controller';
import { NOTIFICATIONS_REPOSITORY } from './domain/notifications.repository.interface';

@Module({
  imports: [AuditModule],
  controllers: [NotificationsController],
  providers: [
    NotificationsService,
    OperationalAlertsService,
    NotificationEventListener,
    PrismaNotificationsRepository,
    { provide: NOTIFICATIONS_REPOSITORY, useExisting: PrismaNotificationsRepository },
  ],
  exports: [NotificationsService, OperationalAlertsService],
})
export class NotificationsModule {}
