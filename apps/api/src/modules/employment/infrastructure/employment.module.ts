import { Module } from '@nestjs/common';

import { EmployeeTenantGuard } from '../../employee/infrastructure/employee-tenant.guard';
import { OrganizationModule } from '../../organization/infrastructure/organization.module';
import { ManageCompensationUseCase } from '../application/manage-compensation.use-case';
import { ManageContractUseCase } from '../application/manage-contract.use-case';
import { ManageEmploymentUseCase } from '../application/manage-employment.use-case';
import { CompensationController } from './compensation.controller';
import { ContractController } from './contract.controller';
import { EmployeeLifecycleListener } from './employee-lifecycle.listener';
import { EmploymentController } from './employment.controller';
import { PrismaCompensationRepository } from './prisma-compensation.repository';
import { PrismaContractRepository } from './prisma-contract.repository';
import { PrismaEmploymentRepository } from './prisma-employment.repository';

export const EMPLOYMENT_REPOSITORY = 'EMPLOYMENT_REPOSITORY';
export const CONTRACT_REPOSITORY = 'CONTRACT_REPOSITORY';
export const COMPENSATION_REPOSITORY = 'COMPENSATION_REPOSITORY';

@Module({
  imports: [OrganizationModule],
  controllers: [EmploymentController, ContractController, CompensationController],
  providers: [
    EmployeeTenantGuard,
    EmployeeLifecycleListener,
    { provide: EMPLOYMENT_REPOSITORY, useClass: PrismaEmploymentRepository },
    { provide: CONTRACT_REPOSITORY, useClass: PrismaContractRepository },
    { provide: COMPENSATION_REPOSITORY, useClass: PrismaCompensationRepository },
    {
      provide: ManageEmploymentUseCase,
      useFactory: (repo: any) => new ManageEmploymentUseCase(repo),
      inject: [EMPLOYMENT_REPOSITORY],
    },
    {
      provide: ManageContractUseCase,
      useFactory: (contractRepo: any, employmentRepo: any) =>
        new ManageContractUseCase(contractRepo, employmentRepo),
      inject: [CONTRACT_REPOSITORY, EMPLOYMENT_REPOSITORY],
    },
    {
      provide: ManageCompensationUseCase,
      useFactory: (compensationRepo: any, employmentRepo: any) =>
        new ManageCompensationUseCase(compensationRepo, employmentRepo),
      inject: [COMPENSATION_REPOSITORY, EMPLOYMENT_REPOSITORY],
    },
  ],
  exports: [],
})
export class EmploymentModule {}
