import { Module } from '@nestjs/common';

import { PlatformAdminGuard } from '@/common/auth/platform-admin.guard';

import { CreateTenantUseCase } from '../application/create-tenant.use-case';
import { GetTenantUseCase } from '../application/get-tenant.use-case';
import { TenantModuleService } from '../application/tenant-module.service';
import { UpdateTenantUseCase } from '../application/update-tenant.use-case';
import { PrismaTenantRepository } from './prisma-tenant.repository';
import { TenantController } from './tenant.controller';

export const TENANT_REPOSITORY = 'TENANT_REPOSITORY';

@Module({
  controllers: [TenantController],
  providers: [
    { provide: TENANT_REPOSITORY, useClass: PrismaTenantRepository },
    PlatformAdminGuard,
    {
      provide: CreateTenantUseCase,
      useFactory: (repo: any) => new CreateTenantUseCase(repo),
      inject: [TENANT_REPOSITORY],
    },
    {
      provide: GetTenantUseCase,
      useFactory: (repo: any) => new GetTenantUseCase(repo),
      inject: [TENANT_REPOSITORY],
    },
    {
      provide: UpdateTenantUseCase,
      useFactory: (repo: any) => new UpdateTenantUseCase(repo),
      inject: [TENANT_REPOSITORY],
    },
    TenantModuleService,
  ],
  exports: [],
})
export class TenantModule {}
