import {
  Controller,
  Post,
  Param,
  Body,
  UseGuards,
  ForbiddenException,
  Headers,
} from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { ApiOperation } from '@nestjs/swagger';

import { JwtAuthGuard } from '@/common/auth/jwt-auth.guard';
import { RbacGuard } from '@/common/auth/rbac.guard';
import { RequirePermission } from '@/common/auth/require-permission.decorator';
import { CurrentUser } from '@/common/decorators/current-user.decorator';
import { ModuleEnabledGuard } from '@/common/guards/module-enabled.guard';
import { RequireModule } from '@/common/guards/require-module.decorator';

import { CycleCountService } from '../application/cycle-count.service';

@ApiTags('Inventory')
@Controller('tenants')
@UseGuards(JwtAuthGuard, RbacGuard, ModuleEnabledGuard)
@RequireModule('inventory')
export class CycleCountController {
  constructor(private readonly cycleCountService: CycleCountService) {}

  private assertTenant(tenantId: string, user: any) {
    if (!user?.effectiveTenantId || tenantId !== user.effectiveTenantId)
      throw new ForbiddenException('Tenant does not match effective context');
  }

  @Post(':tenantId/cycle-counts')
  @RequirePermission('inventory:stock:adjust')
  @ApiOperation({ summary: 'Create a cycle count for a tenant' })
  async postCycleCount(
    @Param('tenantId') tenantId: string,
    @Body() body: {
      warehouseId?: string;
      reason: string;
      notes?: string;
      operationId?: string;
      lines: Array<{
        productId: string;
        lotId?: string | null;
        systemQuantity: number;
        countedQuantity: number;
        lineReason?: string | null;
      }>;
    },
    @CurrentUser() user: any,
    @Headers('idempotency-key') idempotencyHeader?: string,
  ) {
    this.assertTenant(tenantId, user);
    const operationId = body.operationId ?? idempotencyHeader;
    return this.cycleCountService.postCycleCountWithLines(
      tenantId,
      body.warehouseId ?? null,
      body.reason,
      body.lines,
      user?.id ?? null,
      body.notes,
      operationId,
    );
  }
}
