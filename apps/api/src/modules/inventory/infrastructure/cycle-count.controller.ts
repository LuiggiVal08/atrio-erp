import {
  Controller,
  Post,
  Param,
  Body,
  UseGuards,
  NotFoundException,
  BadRequestException,
} from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { ApiOperation } from '@nestjs/swagger';

import { JwtAuthGuard } from '@/common/auth/jwt-auth.guard';
import { RbacGuard } from '@/common/auth/rbac.guard';
import { RequirePermission } from '@/common/auth/require-permission.decorator';
import { CurrentUser } from '@/common/decorators/current-user.decorator';
import { ModuleEnabledGuard } from '@/common/guards/module-enabled.guard';
import { RequireModule } from '@/common/guards/require-module.decorator';
import { PrismaService } from '@/infrastructure/database/prisma.service';

import { CycleCountService } from '../application/cycle-count.service';

@ApiTags('Inventory')
@Controller('tenants')
@UseGuards(JwtAuthGuard, RbacGuard, ModuleEnabledGuard)
@RequireModule('inventory')
export class CycleCountController {
  constructor(private readonly cycleCountService: CycleCountService) {}

  private tenantId(user: any): string {
    if (!user?.effectiveTenantId) throw new BadRequestException('Tenant context is required');
    return user.effectiveTenantId;
  }

  @Post(':tenantId/cycle-counts')
  @RequirePermission('inventory:cycle-count:create')
  @ApiOperation({ summary: 'Create a cycle count for a tenant' })
  async postCycleCount(
    @Param('tenantId') tenantId: string,
    @Body() body: {
      warehouseId?: string;
      reason: string;
      notes?: string;
      countedById?: string;
      lines: Array<{
        productId: string;
        lotId?: string | null;
        systemQuantity: number;
        countedQuantity: number;
        lineReason?: string | null;
      }>;
    },
    @CurrentUser() user: any,
  ) {
    return this.cycleCountService.postCycleCountWithLines(
      tenantId,
      body.warehouseId,
      body.reason,
      body.lines,
      body.countedById,
    );
  }
}
