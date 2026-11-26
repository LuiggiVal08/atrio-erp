import { Module } from '@nestjs/common';
import { APP_INTERCEPTOR } from '@nestjs/core';
import { AuditInterceptor } from './audit.interceptor';
import { AuditController } from './audit.controller';
import { AuditService } from './audit.service';
import { ActivityFeedService } from './activity-feed.service';
import { LoginHistoryService } from './login-history.service';
import { SystemEventService } from './system-event.service';

@Module({
  controllers: [AuditController],
  providers: [
    AuditService,
    ActivityFeedService,
    LoginHistoryService,
    SystemEventService,
    {
      provide: APP_INTERCEPTOR,
      useClass: AuditInterceptor,
    },
  ],
  exports: [AuditService, ActivityFeedService, LoginHistoryService, SystemEventService],
})
export class AuditModule {}
