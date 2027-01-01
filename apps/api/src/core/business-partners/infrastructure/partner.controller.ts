import {
  Controller,
  Get,
  Post,
  Patch,
  Delete,
  Body,
  Param,
  Query,
  UseGuards,
  NotFoundException,
  BadRequestException,
  ForbiddenException,
  HttpCode,
  HttpStatus,
  Inject,
} from '@nestjs/common';
import { ApiTags, ApiBearerAuth, ApiOperation } from '@nestjs/swagger';

import { JwtAuthGuard } from '@/common/auth/jwt-auth.guard';
import { CurrentUser } from '@/common/decorators/current-user.decorator';
import { PrismaService } from '@/infrastructure/database/prisma.service';

import { PartnerService } from '../application/partner.service';
import { PARTNER_REPOSITORY } from '../domain/partner.repository.interface';
import type { PartnerRepository } from '../domain/partner.repository.interface';
import {
  CreatePartnerDto,
  UpdatePartnerDto,
  PartnerFiltersDto,
  AssignRoleDto,
  CreateContactDto,
  UpdateContactDto,
  CreateAddressDto,
  UpdateAddressDto,
  TagsDto,
} from './dto/partner.dto';
@ApiTags('Business Partners')
@UseGuards(JwtAuthGuard)
@ApiBearerAuth()
@Controller()
export class PartnerController {
  constructor(
    private readonly partnerService: PartnerService,
    @Inject(PARTNER_REPOSITORY) private readonly partnerRepository: PartnerRepository,
    private readonly prisma: PrismaService,
  ) {}

  private assertTenant(tenantId: string, user: any) {
    if (!user?.effectiveTenantId || tenantId !== user.effectiveTenantId)
      throw new ForbiddenException('Tenant does not match effective context');
  }

  private async requirePartner(id: string, tenantId: string, user: any) {
    this.assertTenant(tenantId, user);
    const partner = await this.partnerService.findPartnerById(id);
    if (!partner || partner.deletedAt || partner.tenantId !== tenantId)
      throw new NotFoundException('Partner not found');
    return partner;
  }

  @Get('tenants/:tenantId/partners')
  @ApiOperation({ summary: 'List partners with filters and pagination' })
  async findAll(
    @Param('tenantId') tenantId: string,
    @Query() filters: PartnerFiltersDto,
    @CurrentUser() user: any,
  ) {
    this.assertTenant(tenantId, user);
    const result = await this.partnerRepository.findMany({
      tenantId,
      search: filters.search,
      roles: filters.roles as any,
      types: filters.types as any,
      statuses: filters.statuses as any,
      tags: filters.tags,
      page: filters.page ?? 1,
      pageSize: filters.pageSize ?? 50,
      sortBy: (filters.sortBy as any) ?? 'legalName',
      sortOrder: filters.sortOrder ?? 'asc',
    });
    return result;
  }

  @Post('tenants/:tenantId/partners')
  @ApiOperation({ summary: 'Create a partner' })
  async create(
    @Param('tenantId') tenantId: string,
    @Body() dto: CreatePartnerDto,
    @CurrentUser() user: any,
  ) {
    this.assertTenant(tenantId, user);
    try {
      const partner = await this.partnerService.createPartner({
        tenantId,
        type: dto.type as any,
        legalName: dto.legalName,
        taxId: dto.taxId ?? null,
        commercialName: dto.commercialName ?? null,
        website: dto.website ?? null,
        paymentTerms: dto.paymentTerms ?? null,
        fiscalCondition: dto.fiscalCondition ?? null,
        taxRegime: (dto.taxRegime as any) ?? null,
        deliveryDays: dto.deliveryDays ?? null,
        roles: [(dto.type === 'COMPANY' ? 'CUSTOMER' : 'PROSPECT') as any],
        tags: dto.tags,
        creditLimit: dto.creditLimit ?? null,
        creditLimitCurrency: dto.creditLimitCurrency ?? null,
        creditBlocked: dto.creditBlocked ?? false,
        creditBlockReason: dto.creditBlockReason ?? null,
        createdById: user?.id ?? 'system',
        updatedById: user?.id ?? 'system',
      });

      if (dto.contacts?.length) {
        for (const c of dto.contacts) {
          await this.partnerRepository.addContact({
            partnerId: partner.id,
            fullName: c.fullName,
            position: c.position ?? null,
            email: c.email ?? null,
            phone: c.phone ?? null,
            mobile: c.mobile ?? null,
            isPrimary: c.isPrimary ?? false,
            createdById: user?.id ?? 'system',
            updatedById: user?.id ?? 'system',
          });
        }
      }

      if (dto.addresses?.length) {
        for (const a of dto.addresses) {
          await this.partnerRepository.addAddress({
            partnerId: partner.id,
            type: a.type as any,
            line1: a.line1,
            line2: a.line2 ?? null,
            city: a.city,
            state: a.state,
            country: a.country,
            ...(a.stateCode !== undefined ? { stateCode: a.stateCode } : {}),
            ...(a.cityId !== undefined ? { cityId: a.cityId } : {}),
            postalCode: a.postalCode ?? null,
            latitude: a.latitude ?? null,
            longitude: a.longitude ?? null,
            isPrimary: a.isPrimary ?? false,
            createdById: user?.id ?? 'system',
            updatedById: user?.id ?? 'system',
          });
        }
      }

      return this.partnerRepository.findById(partner.id);
    } catch (error: any) {
      throw new BadRequestException(error.message);
    }
  }

  @Get('tenants/:tenantId/partners/:id')
  @ApiOperation({ summary: 'Get partner detail with relations' })
  async findOne(
    @Param('id') id: string,
    @Param('tenantId') tenantId: string,
    @CurrentUser() user: any,
  ) {
    return this.requirePartner(id, tenantId, user);
  }

  @Patch('tenants/:tenantId/partners/:id')
  @ApiOperation({ summary: 'Update a partner' })
  async update(
    @Param('id') id: string,
    @Body() dto: UpdatePartnerDto,
    @CurrentUser() user: any,
    @Param('tenantId') tenantId: string,
  ) {
    await this.requirePartner(id, tenantId, user);
    try {
      return await this.partnerService.updatePartner(id, {
        legalName: dto.legalName,
        type: dto.type as any,
        taxId: dto.taxId ?? null,
        commercialName: dto.commercialName ?? null,
        website: dto.website ?? null,
        paymentTerms: dto.paymentTerms ?? null,
        fiscalCondition: dto.fiscalCondition ?? null,
        taxRegime: (dto.taxRegime as any) ?? null,
        deliveryDays: dto.deliveryDays ?? null,
        ...(dto.creditLimit !== undefined ? { creditLimit: dto.creditLimit } : {}),
        ...(dto.creditLimitCurrency !== undefined
          ? { creditLimitCurrency: dto.creditLimitCurrency }
          : {}),
        ...(dto.creditBlocked !== undefined ? { creditBlocked: dto.creditBlocked } : {}),
        ...(dto.creditBlockReason !== undefined
          ? { creditBlockReason: dto.creditBlockReason }
          : {}),
        updatedById: user?.id ?? 'system',
      });
    } catch (error: any) {
      if (error instanceof NotFoundException) throw error;
      throw new BadRequestException(error.message);
    }
  }

  @Delete('tenants/:tenantId/partners/:id')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Archive a partner (soft delete)' })
  async remove(
    @Param('id') id: string,
    @CurrentUser() user: any,
    @Param('tenantId') tenantId: string,
  ) {
    await this.requirePartner(id, tenantId, user);
    await this.partnerService.softDeletePartner(id, user.id);
  }

  @Post('tenants/:tenantId/partners/:id/roles')
  @ApiOperation({ summary: 'Assign a role to partner' })
  async assignRole(
    @Param('id') id: string,
    @Body() dto: AssignRoleDto,
    @CurrentUser() user: any,
    @Param('tenantId') tenantId: string,
  ) {
    await this.requirePartner(id, tenantId, user);
    await this.partnerService.assignRole(id, dto.role as any);
    await this.partnerRepository.addEvent(
      id,
      'role.assigned',
      { role: dto.role },
      user?.id ?? 'system',
    );
    return { role: dto.role, assignedAt: new Date().toISOString() };
  }

  @Delete('tenants/:tenantId/partners/:id/roles/:role')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Remove a role from partner' })
  async removeRole(
    @Param('id') id: string,
    @Param('role') role: string,
    @CurrentUser() user: any,
    @Param('tenantId') tenantId: string,
  ) {
    await this.requirePartner(id, tenantId, user);
    await this.partnerRepository.removeRole(id, role as any);
    await this.partnerRepository.addEvent(id, 'role.removed', { role }, user?.id ?? 'system');
  }

  @Post('tenants/:tenantId/partners/:id/contacts')
  @ApiOperation({ summary: 'Add a contact to partner' })
  async addContact(
    @Param('id') id: string,
    @Body() dto: CreateContactDto,
    @CurrentUser() user: any,
    @Param('tenantId') tenantId: string,
  ) {
    await this.requirePartner(id, tenantId, user);
    return this.partnerRepository.addContact({
      partnerId: id,
      fullName: dto.fullName,
      position: dto.position ?? null,
      email: dto.email ?? null,
      phone: dto.phone ?? null,
      mobile: dto.mobile ?? null,
      isPrimary: dto.isPrimary ?? false,
      createdById: user?.id ?? 'system',
      updatedById: user?.id ?? 'system',
    });
  }

  @Patch('tenants/:tenantId/partners/:id/contacts/:contactId')
  @ApiOperation({ summary: 'Update a contact' })
  async updateContact(
    @Param('id') id: string,
    @Param('contactId') contactId: string,
    @Body() dto: UpdateContactDto,
    @CurrentUser() user: any,
    @Param('tenantId') tenantId: string,
  ) {
    const partner = await this.requirePartner(id, tenantId, user);
    if (!partner.contacts.some((c) => c.id === contactId && !c.deletedAt))
      throw new NotFoundException('Contact not found');
    await this.partnerRepository.updateContact(contactId, {
      fullName: dto.fullName,
      position: dto.position ?? null,
      email: dto.email ?? null,
      phone: dto.phone ?? null,
      mobile: dto.mobile ?? null,
      isPrimary: dto.isPrimary,
      updatedById: user?.id ?? 'system',
    });
  }

  @Delete('tenants/:tenantId/partners/:id/contacts/:contactId')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Delete a contact' })
  async removeContact(
    @Param('id') id: string,
    @Param('contactId') contactId: string,
    @Param('tenantId') tenantId: string,
    @CurrentUser() user: any,
  ) {
    const partner = await this.requirePartner(id, tenantId, user);
    if (!partner.contacts.some((c) => c.id === contactId && !c.deletedAt))
      throw new NotFoundException('Contact not found');
    await this.partnerRepository.softDeleteContact(contactId);
  }

  @Post('tenants/:tenantId/partners/:id/addresses')
  @ApiOperation({ summary: 'Add an address to partner' })
  async addAddress(
    @Param('id') id: string,
    @Body() dto: CreateAddressDto,
    @CurrentUser() user: any,
    @Param('tenantId') tenantId: string,
  ) {
    await this.requirePartner(id, tenantId, user);
    return this.partnerRepository.addAddress({
      partnerId: id,
      type: dto.type as any,
      line1: dto.line1,
      line2: dto.line2 ?? null,
      city: dto.city,
      state: dto.state,
      country: dto.country,
      ...(dto.stateCode !== undefined ? { stateCode: dto.stateCode } : {}),
      ...(dto.cityId !== undefined ? { cityId: dto.cityId } : {}),
      postalCode: dto.postalCode ?? null,
      latitude: dto.latitude ?? null,
      longitude: dto.longitude ?? null,
      isPrimary: dto.isPrimary ?? false,
      createdById: user?.id ?? 'system',
      updatedById: user?.id ?? 'system',
    });
  }

  @Patch('tenants/:tenantId/partners/:id/addresses/:addressId')
  @ApiOperation({ summary: 'Update an address' })
  async updateAddress(
    @Param('id') id: string,
    @Param('addressId') addressId: string,
    @Body() dto: UpdateAddressDto,
    @CurrentUser() user: any,
    @Param('tenantId') tenantId: string,
  ) {
    const partner = await this.requirePartner(id, tenantId, user);
    if (!partner.addresses.some((a) => a.id === addressId && !a.deletedAt))
      throw new NotFoundException('Address not found');
    await this.partnerRepository.updateAddress(addressId, {
      type: dto.type as any,
      line1: dto.line1,
      line2: dto.line2 ?? null,
      city: dto.city,
      state: dto.state,
      country: dto.country,
      ...(dto.stateCode !== undefined ? { stateCode: dto.stateCode } : {}),
      ...(dto.cityId !== undefined ? { cityId: dto.cityId } : {}),
      postalCode: dto.postalCode ?? null,
      latitude: dto.latitude ?? null,
      longitude: dto.longitude ?? null,
      isPrimary: dto.isPrimary,
      updatedById: user?.id ?? 'system',
    });
  }

  @Delete('tenants/:tenantId/partners/:id/addresses/:addressId')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Delete an address' })
  async removeAddress(
    @Param('id') id: string,
    @Param('addressId') addressId: string,
    @Param('tenantId') tenantId: string,
    @CurrentUser() user: any,
  ) {
    await this.requirePartner(id, tenantId, user);
    await this.partnerRepository.softDeleteAddress(addressId);
  }

  @Post('tenants/:tenantId/partners/:id/tags')
  @ApiOperation({ summary: 'Add tags to partner' })
  async addTags(
    @Param('id') id: string,
    @Body() dto: TagsDto,
    @CurrentUser() user: any,
    @Param('tenantId') tenantId: string,
  ) {
    await this.requirePartner(id, tenantId, user);
    await this.partnerRepository.addTags(id, dto.tags);
    await this.partnerRepository.addEvent(
      id,
      'tags.updated',
      { added: dto.tags },
      user?.id ?? 'system',
    );
    return { tags: dto.tags };
  }

  @Delete('tenants/:tenantId/partners/:id/tags')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Remove tags from partner' })
  async removeTags(
    @Param('id') id: string,
    @Body() dto: TagsDto,
    @CurrentUser() user: any,
    @Param('tenantId') tenantId: string,
  ) {
    await this.requirePartner(id, tenantId, user);
    await this.partnerRepository.removeTags(id, dto.tags);
    await this.partnerRepository.addEvent(
      id,
      'tags.updated',
      { removed: dto.tags },
      user?.id ?? 'system',
    );
    return { tags: dto.tags };
  }

  @Get('tenants/:tenantId/partners/:id/commercial-history')
  @ApiOperation({ summary: 'Get commercial history (delegated to Sales/Purchasing)' })
  async getCommercialHistory(
    @Param('id') id: string,
    @Param('tenantId') tenantId: string,
    @CurrentUser() user: any,
  ) {
    await this.requirePartner(id, tenantId, user);
    const partner = await this.partnerRepository.findById(id);
    if (!partner) {
      throw new NotFoundException('Partner not found');
    }

    // Find linked client IDs via PartnerMigrationMap
    const clientLinks = await this.prisma.partnerMigrationMap.findMany({
      where: { partnerId: id, legacyType: 'client' },
      select: { legacyId: true },
    });
    const clientIds = clientLinks.map((l) => l.legacyId);

    // The credit limit is expressed in one currency: only receivables in that
    // currency count towards the balance (mixing currencies is meaningless).
    const limitCurrency = partner.creditLimitCurrency ?? partner.defaultCurrency ?? 'VES';
    let balance = 0;
    if (clientIds.length > 0) {
      const receivables = await this.prisma.receivable.findMany({
        where: {
          tenantId,
          customerId: { in: clientIds },
          status: { in: ['OPEN', 'PARTIAL'] as any },
          currency: limitCurrency,
        },
        select: { balance: true, currency: true },
      });
      balance = receivables.reduce((sum, r) => sum + Number(r.balance), 0);
    }

    const limit = partner.creditLimit ? Number(partner.creditLimit) : 0;
    const available = Math.max(limit - balance, 0);

    return {
      sales: {
        lastInvoices: [],
        pendingInvoices: [],
        totalPaid: { amount: 0, currency: 'USD' },
        totalPending: { amount: 0, currency: 'USD' },
      },
      purchases: { lastOrders: [], totalSpent: { amount: 0, currency: 'USD' } },
      credit: {
        limit: { amount: limit, currency: limitCurrency },
        currentBalance: { amount: balance, currency: limitCurrency },
        available: { amount: available, currency: limitCurrency },
        blocked: partner.creditBlocked ?? false,
        blockReason: partner.creditBlockReason ?? null,
        blockedAt: partner.creditBlockedAt ?? null,
      },
    };
  }

  @Get('tenants/:tenantId/partners/:id/events')
  @ApiOperation({ summary: 'Get partner event timeline' })
  async getEvents(
    @Param('id') id: string,
    @Param('tenantId') tenantId: string,
    @CurrentUser() user: any,
  ) {
    await this.requirePartner(id, tenantId, user);
    return this.partnerRepository.findEvents(id);
  }
}
