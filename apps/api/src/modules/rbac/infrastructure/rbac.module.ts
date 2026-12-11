import { Module } from '@nestjs/common';

import { CreateRoleUseCase } from '../application/create-role.use-case';
import { ListPermissionsUseCase } from '../application/list-permissions.use-case';
import { ManageRoleUseCase } from '../application/manage-role.use-case';
import { PrismaPermissionRepository } from './prisma-permission.repository';
import { PrismaRoleRepository } from './prisma-role.repository';
import { RoleController } from './role.controller';

export const ROLE_REPOSITORY = 'ROLE_REPOSITORY';
export const PERMISSION_REPOSITORY = 'PERMISSION_REPOSITORY';

@Module({
  controllers: [RoleController],
  providers: [
    { provide: ROLE_REPOSITORY, useClass: PrismaRoleRepository },
    { provide: PERMISSION_REPOSITORY, useClass: PrismaPermissionRepository },
    {
      provide: CreateRoleUseCase,
      useFactory: (roleRepo: any, permRepo: any) => new CreateRoleUseCase(roleRepo, permRepo),
      inject: [ROLE_REPOSITORY, PERMISSION_REPOSITORY],
    },
    {
      provide: ManageRoleUseCase,
      useFactory: (roleRepo: any) => new ManageRoleUseCase(roleRepo),
      inject: [ROLE_REPOSITORY],
    },
    {
      provide: ListPermissionsUseCase,
      useFactory: (permRepo: any) => new ListPermissionsUseCase(permRepo),
      inject: [PERMISSION_REPOSITORY],
    },
  ],
  exports: [],
})
export class RbacModule {}
