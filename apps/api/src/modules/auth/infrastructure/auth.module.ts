import { Module } from '@nestjs/common';
import { AuthController } from './auth.controller';
import { LoginUseCase } from '../application/login.use-case';
import { JwtAuthAdapter } from './jwt-auth.adapter';
import { PrismaAuthRepository } from './prisma-auth.repository';
import { AuthFoundationModule } from '@/common/auth/auth.module';
import { AuditModule } from '@/common/audit/audit.module';
import { LoginHistoryService } from '@/common/audit/login-history.service';
import { SystemEventService } from '@/common/audit/system-event.service';
import { PrismaService } from '@/infrastructure/database/prisma.service';

export const AUTH_REPOSITORY = 'AUTH_REPOSITORY';

@Module({
  imports: [
    AuthFoundationModule,
    AuditModule,
  ],
  controllers: [AuthController],
  providers: [
    JwtAuthAdapter,
    { provide: AUTH_REPOSITORY, useClass: PrismaAuthRepository },
    {
      provide: LoginUseCase,
      useFactory: (
        repo: any,
        prisma: PrismaService,
        loginHistory: LoginHistoryService,
        systemEvents: SystemEventService,
      ) => new LoginUseCase(repo, prisma, loginHistory, systemEvents),
      inject: [AUTH_REPOSITORY, PrismaService, LoginHistoryService, SystemEventService],
    },
  ],
  exports: [],
})
export class AuthModule {}
