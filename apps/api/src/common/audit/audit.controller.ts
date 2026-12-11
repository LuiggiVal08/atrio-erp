import { Controller, Get, Param, Query, Req, UseGuards } from '@nestjs/common';
import { ApiTags, ApiOperation, ApiBearerAuth } from '@nestjs/swagger';
import { LoginStatus, SystemEventSeverity } from '@prisma/client';
import type { Request } from 'express';

import { JwtAuthGuard } from '@/common/auth/jwt-auth.guard';
import { RequirePermission } from '@/common/auth/require-permission.decorator';
import { PrismaService } from '@/infrastructure/database/prisma.service';

import { ActivityFeedService, ActivityKind } from './activity-feed.service';
import { LoginHistoryService } from './login-history.service';
import { SystemEventService } from './system-event.service';

@ApiTags('Audit')
@UseGuards(JwtAuthGuard)
@ApiBearerAuth()
@Controller('admin/audit-logs')
export class AuditController {
  constructor(
    private readonly prisma: PrismaService,
    private readonly activityFeed: ActivityFeedService,
    private readonly loginHistoryService: LoginHistoryService,
    private readonly systemEventService: SystemEventService,
  ) {}

  @Get()
  @RequirePermission('audit:read')
  @ApiOperation({ summary: 'List audit logs (filterable)' })
  async findAll(
    @Query('tenantId') tenantId?: string,
    @Query('action') action?: string,
    @Query('entityType') entityType?: string,
    @Query('from') from?: string,
    @Query('to') to?: string,
    @Query('limit') limit?: string,
    @Query('offset') offset?: string,
    @Req() request?: Request,
  ) {
    const where: any = {};
    const scopedTenantId = resolveTenantId(tenantId, request);
    if (scopedTenantId) where.tenantId = scopedTenantId;
    if (action) where.action = action;
    if (entityType) where.entityType = entityType;
    if (from || to) {
      where.createdAt = {};
      if (from) where.createdAt.gte = new Date(from);
      if (to) where.createdAt.lte = new Date(to);
    }

    const [items, total] = await Promise.all([
      this.prisma.auditLog.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        take: parseInt(limit || '50', 10),
        skip: parseInt(offset || '0', 10),
      }),
      this.prisma.auditLog.count({ where }),
    ]);

    return { items, total };
  }

  @Get('activity')
  @RequirePermission('audit:read')
  @ApiOperation({ summary: 'Unified activity feed (audit logs, logins, system events)' })
  async activity(
    @Query('tenantId') tenantId?: string,
    @Query('kind') kind?: string,
    @Query('search') search?: string,
    @Query('from') from?: string,
    @Query('to') to?: string,
    @Query('limit') limit?: string,
    @Query('offset') offset?: string,
    @Req() request?: Request,
  ) {
    return this.activityFeed.list({
      tenantId: resolveTenantId(tenantId, request),
      kind: oneOf<ActivityKind>(['AUDIT', 'LOGIN', 'SYSTEM'], kind),
      search,
      from,
      to,
      limit: limit ? parseInt(limit, 10) : undefined,
      offset: offset ? parseInt(offset, 10) : undefined,
    });
  }

  @Get('login-history')
  @RequirePermission('audit:read')
  @ApiOperation({ summary: 'List login history (filterable)' })
  async loginHistory(
    @Query('tenantId') tenantId?: string,
    @Query('email') email?: string,
    @Query('status') status?: string,
    @Query('from') from?: string,
    @Query('to') to?: string,
    @Query('limit') limit?: string,
    @Query('offset') offset?: string,
    @Req() request?: Request,
  ) {
    return this.loginHistoryService.list({
      tenantId: resolveTenantId(tenantId, request),
      email,
      status: oneOf<LoginStatus>(Object.values(LoginStatus), status),
      from,
      to,
      limit: limit ? parseInt(limit, 10) : undefined,
      offset: offset ? parseInt(offset, 10) : undefined,
    });
  }

  @Get('system-events')
  @RequirePermission('audit:read')
  @ApiOperation({ summary: 'List system events (filterable)' })
  async systemEvents(
    @Query('tenantId') tenantId?: string,
    @Query('severity') severity?: string,
    @Query('source') source?: string,
    @Query('search') search?: string,
    @Query('from') from?: string,
    @Query('to') to?: string,
    @Query('limit') limit?: string,
    @Query('offset') offset?: string,
    @Req() request?: Request,
  ) {
    return this.systemEventService.list({
      tenantId: resolveTenantId(tenantId, request),
      severity: oneOf<SystemEventSeverity>(Object.values(SystemEventSeverity), severity),
      source,
      search,
      from,
      to,
      limit: limit ? parseInt(limit, 10) : undefined,
      offset: offset ? parseInt(offset, 10) : undefined,
    });
  }

  @Get(':id')
  @RequirePermission('audit:read')
  @ApiOperation({ summary: 'Get audit log by ID' })
  async findOne(@Param('id') id: string) {
    return this.prisma.auditLog.findUniqueOrThrow({ where: { id } });
  }
}

function oneOf<T extends string>(values: readonly T[], value?: string): T | undefined {
  return value && (values as readonly string[]).includes(value) ? (value as T) : undefined;
}

function resolveTenantId(tenantId: string | undefined, request?: Request): string | undefined {
  if (tenantId) return tenantId;
  const header = request?.headers['x-tenant-id'];
  return typeof header === 'string' ? header : undefined;
}
