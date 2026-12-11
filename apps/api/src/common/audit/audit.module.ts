import { Module } from '@nestjs/common';
import { APP_INTERCEPTOR } from '@nestjs/core';

import { ActivityFeedService } from './activity-feed.service';
import { AuditController } from './audit.controller';
import { AuditInterceptor } from './audit.interceptor';
import { AuditService } from './audit.service';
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
