import { Module } from '@nestjs/common';
import { EventEmitter2 } from '@nestjs/event-emitter';

import { GeoModule } from '@/modules/geo/geo.module';

import { ManageEmployeeUseCase } from '../application/manage-employee.use-case';
import { EmployeeSetupService } from './employee-setup.service';
import { EmployeeTenantGuard } from './employee-tenant.guard';
import { EmployeeController } from './employee.controller';
import { PrismaEmployeeRepository } from './prisma-employee.repository';

export const EMPLOYEE_REPOSITORY = 'EMPLOYEE_REPOSITORY';

@Module({
  imports: [GeoModule],
  controllers: [EmployeeController],
  providers: [
    EmployeeTenantGuard,
    EmployeeSetupService,
    { provide: EMPLOYEE_REPOSITORY, useClass: PrismaEmployeeRepository },
    {
      provide: ManageEmployeeUseCase,
      useFactory: (repo: any, events: EventEmitter2) => new ManageEmployeeUseCase(repo, events),
      inject: [EMPLOYEE_REPOSITORY, EventEmitter2],
    },
  ],
  exports: [],
})
export class EmployeeModule {}
