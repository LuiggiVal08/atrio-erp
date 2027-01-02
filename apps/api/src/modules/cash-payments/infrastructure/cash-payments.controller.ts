import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  ForbiddenException,
  Get,
  NotFoundException,
  Param,
  Patch,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';

import { JwtAuthGuard } from '@/common/auth/jwt-auth.guard';
import { RbacGuard } from '@/common/auth/rbac.guard';
import { CurrentUser } from '@/common/decorators/current-user.decorator';
import { ModuleEnabledGuard } from '@/common/guards/module-enabled.guard';
import { RequireModule } from '@/common/guards/require-module.decorator';
import { PrismaService } from '@/infrastructure/database/prisma.service';

import { BankAccountService } from '../application/bank-account.service';
import { CashDenominationService } from '../application/cash-denomination.service';
import { CashMovementService } from '../application/cash-movement.service';
import { CashRegisterService } from '../application/cash-register.service';
import { CashSessionService } from '../application/cash-session.service';
import { DestinationSummaryService } from '../application/destination-summary.service';
import {
  PaymentLineService,
  normalizeDenominationBreakdown,
} from '../application/payment-line.service';
import { WalletService } from '../application/wallet.service';
import { CASH_MOVEMENT_DIRECTION } from '../domain/cash-session.entity';
import {
  DESTINATIONS_FOR_METHOD_TYPE,
  DEFAULT_DESTINATION_FOR_METHOD_TYPE,
  normalizePaymentDestinationType,
  normalizePaymentMethodType,
} from '../domain/payment-method.entity';
import {
  CreateAccountOutflowDto,
  CreateBankAccountDto,
  CreateCashRegisterDto,
  CreatePaymentMethodDto,
  CreateWalletDto,
  RegisterMovementDto,
  UpdateBankAccountDto,
  UpdateCashRegisterDto,
  UpdatePaymentMethodDto,
  UpdateWalletDto,
} from './dto/cash-payments.dto';
import {
  CatalogDenominationDto,
  CloseCashSessionDto,
  ManualCashMovementDto,
  OpenCashSessionDto,
  RecordPaymentLinesDto,
  SubmitCountsDto,
} from './dto/cash-session.dto';
import { PrismaCashPaymentsRepository } from './prisma-cash-payments.repository';

@ApiTags('Cash & Payments')
@Controller('cash-payments')
@UseGuards(JwtAuthGuard, RbacGuard, ModuleEnabledGuard)
@RequireModule('cash-payments')
export class CashPaymentsController {
  constructor(
    private readonly registerService: CashRegisterService,
    private readonly movementService: CashMovementService,
    private readonly sessionService: CashSessionService,
    private readonly denominationService: CashDenominationService,
    private readonly paymentLines: PaymentLineService,
    private readonly bankAccountService: BankAccountService,
    private readonly walletService: WalletService,
    private readonly repo: PrismaCashPaymentsRepository,
    private readonly destinationSummary: DestinationSummaryService,
    private readonly prisma: PrismaService,
  ) {}

  @Get('destination-summary')
  @ApiOperation({ summary: 'Net sales collected by destination: cash, banks and wallets' })
  async getDestinationSummary(
    @CurrentUser() user: any,
    @Query('from') from?: string,
    @Query('to') to?: string,
  ) {
    return this.destinationSummary.getSummary(user.effectiveTenantId, from, to);
  }

  @Post('registers')
  @ApiOperation({ summary: 'Create cash register' })
  async createRegister(@Body() dto: CreateCashRegisterDto, @CurrentUser() user: any) {
    return this.registerService.create({ tenantId: user.effectiveTenantId, ...dto });
  }

  @Patch('registers/:id')
  @ApiOperation({ summary: 'Update cash register' })
  async updateRegister(
    @Param('id') id: string,
    @Body() dto: UpdateCashRegisterDto,
    @CurrentUser() user: any,
  ) {
    return this.registerService.update(id, user.effectiveTenantId, dto);
  }

  @Get('registers')
  @ApiOperation({ summary: 'List cash registers' })
  async listRegisters(@CurrentUser() user: any, @Query('branchId') branchId?: string) {
    const registers = await this.registerService.findAll(user.effectiveTenantId);
    return branchId ? registers.filter((register) => register.branchId === branchId) : registers;
  }

  @Get('registers/:id/detail')
  @ApiOperation({ summary: 'Get operational cash register detail' })
  async getRegisterDetail(@Param('id') id: string, @CurrentUser() user: any) {
    return this.registerService.getDetail(id, user.effectiveTenantId);
  }

  @Delete('registers/:id')
  @ApiOperation({ summary: 'Soft-delete cash register' })
  async deleteRegister(@Param('id') id: string, @CurrentUser() user: any) {
    return this.registerService.softDelete(id, user.effectiveTenantId);
  }

  @Post('payment-methods')
  @ApiOperation({ summary: 'Create payment method' })
  async createPaymentMethod(@Body() dto: CreatePaymentMethodDto, @CurrentUser() user: any) {
    const data = await this.normalizePaymentMethodConfig(dto, user.effectiveTenantId);
    return this.repo.createPaymentMethod({
      tenantId: user.effectiveTenantId,
      name: dto.name,
      type: data.type ?? 'OTHER',
      destinationType: data.destinationType,
      commissionRate: data.commissionRate ?? undefined,
      defaultAccountId: data.defaultAccountId,
      defaultWalletId: data.defaultWalletId,
      applyTransactionTax: data.applyTransactionTax ?? false,
      transactionTaxId: data.transactionTaxId ?? null,
    });
  }

  @Get('payment-methods')
  @ApiOperation({ summary: 'List payment methods' })
  async listPaymentMethods(@CurrentUser() user: any) {
    const tenantId = user.effectiveTenantId;
    const methods = await this.repo.findAllPaymentMethods(tenantId);
    return Promise.all(
      methods.map(async (method) => {
        let linkedDestinationInactive = false;
        let defaultDestinationCurrency: string | null = null;
        if (method.isActive) {
          if (method.defaultAccountId) {
            const account = await this.repo.findBankAccountById(method.defaultAccountId, tenantId);
            linkedDestinationInactive = !!account && !account.isActive;
            defaultDestinationCurrency = account?.currency ?? null;
          } else if (method.defaultWalletId) {
            try {
              const wallet = await this.walletService.findById(method.defaultWalletId, tenantId);
              linkedDestinationInactive = !!wallet && !wallet.isActive;
              defaultDestinationCurrency = wallet.currency ?? null;
            } catch {
              linkedDestinationInactive = false;
            }
          }
        }
        return { ...method, linkedDestinationInactive, defaultDestinationCurrency };
      }),
    );
  }

  @Patch('payment-methods/:id')
  @ApiOperation({ summary: 'Update payment method' })
  async updatePaymentMethod(
    @Param('id') id: string,
    @Body() dto: UpdatePaymentMethodDto,
    @CurrentUser() user: any,
  ) {
    const existing = (await this.repo.findAllPaymentMethods(user.effectiveTenantId)).find(
      (method) => method.id === id,
    );
    if (!existing) throw new NotFoundException('Payment method not found');
    const payload = existing.isSystem
      ? {
          ...existing,
          ...dto,
          name: existing.name,
          type: existing.type,
          destinationType: existing.destinationType,
          defaultAccountId: null,
          defaultWalletId: null,
          isActive: existing.isActive,
          isSystem: true,
        }
      : { ...existing, ...dto, isSystem: existing.isSystem };
    const data = await this.normalizePaymentMethodConfig(payload, user.effectiveTenantId);
    const method = await this.repo.updatePaymentMethod(id, user.effectiveTenantId, data);
    if (!method) throw new NotFoundException('Payment method not found');
    return method;
  }

  @Delete('payment-methods/:id')
  @ApiOperation({ summary: 'Delete payment method' })
  async deletePaymentMethod(@Param('id') id: string, @CurrentUser() user: any) {
    const existing = (await this.repo.findAllPaymentMethods(user.effectiveTenantId)).find(
      (method) => method.id === id,
    );
    if (!existing) throw new NotFoundException('Payment method not found');
    if (existing.isSystem) {
      throw new ForbiddenException('El método Efectivo del sistema no se puede eliminar');
    }
    return this.repo.deletePaymentMethod(id, user.effectiveTenantId);
  }

  @Post('registers/:id/movements')
  @ApiOperation({ summary: 'Register cash movement (in/out)' })
  async registerMovement(
    @Param('id') id: string,
    @Body() dto: RegisterMovementDto,
    @CurrentUser() user: any,
  ) {
    return this.movementService.register({
      tenantId: user.effectiveTenantId,
      cashRegisterId: id,
      type: dto.type,
      amount: dto.amount,
      currency: dto.currency,
      exchangeRate: dto.exchangeRate,
      rateReason: dto.rateReason,
      description: dto.description,
      category: dto.category,
      receiptName: dto.receiptName,
      userId: user.id,
    });
  }

  @Get('registers/:id/movements')
  @ApiOperation({ summary: 'List movements for a register' })
  async listMovements(@Param('id') id: string, @CurrentUser() user: any) {
    return this.movementService.getMovements(id, user.effectiveTenantId);
  }

  @Get('sessions/:id/available-denominations')
  @ApiOperation({ summary: 'List cash denominations available in a session drawer' })
  async listAvailableDenominations(@Param('id') id: string, @CurrentUser() user: any) {
    return this.denominationService.listAvailableForSession(user.effectiveTenantId, id);
  }

  @Get('denominations')
  @ApiOperation({ summary: 'List cash denomination catalog' })
  async listDenominations(
    @CurrentUser() user: any,
    @Query('currency') currency?: string,
    @Query('includeInactive') includeInactive?: string,
  ) {
    return this.denominationService.listCatalog(
      user.effectiveTenantId,
      currency,
      includeInactive === 'true',
    );
  }

  @Post('denominations')
  @ApiOperation({ summary: 'Upsert a cash denomination catalog entry' })
  async upsertDenomination(@Body() dto: CatalogDenominationDto, @CurrentUser() user: any) {
    return this.denominationService.upsertCatalogEntry(user.effectiveTenantId, dto);
  }

  @Post('sessions')
  @ApiOperation({ summary: 'Open a cash session / turno' })
  async openSession(@Body() dto: OpenCashSessionDto, @CurrentUser() user: any) {
    return this.sessionService.open({ tenantId: user.effectiveTenantId, userId: user.id, ...dto });
  }

  @Get('sessions/:id')
  @ApiOperation({ summary: 'Get cash session summary' })
  async getSession(@Param('id') id: string, @CurrentUser() user: any) {
    return this.sessionService.getSummary(user.effectiveTenantId, id);
  }

  @Post('sessions/:id/counts')
  @ApiOperation({ summary: 'Submit physical denomination counts (blind close safe)' })
  async submitCounts(
    @Param('id') id: string,
    @Body() dto: SubmitCountsDto,
    @CurrentUser() user: any,
  ) {
    return this.denominationService.submitCounts({
      tenantId: user.effectiveTenantId,
      sessionId: id,
      userId: user.id,
      countType: dto.countType,
      counts: dto.counts,
    });
  }

  @Post('sessions/:id/close')
  @ApiOperation({ summary: 'Close a cash session and reveal differences' })
  async closeSession(
    @Param('id') id: string,
    @Body() dto: CloseCashSessionDto,
    @CurrentUser() user: any,
  ) {
    return this.sessionService.close({
      tenantId: user.effectiveTenantId,
      sessionId: id,
      userId: user.id,
      justificationNote: dto.justificationNote,
      countedBalances: dto.countedBalances,
    });
  }

  @Get('sessions/:id/reports')
  @ApiOperation({ summary: 'List X/Z cash reports for a session' })
  async listSessionReports(@Param('id') id: string, @CurrentUser() user: any) {
    return this.sessionService.listReports(user.effectiveTenantId, id);
  }

  @Post('sessions/:id/reports/x')
  @ApiOperation({ summary: 'Generate a partial X cash report without closing the session' })
  async generateXReport(@Param('id') id: string, @CurrentUser() user: any) {
    return this.sessionService.generateX({
      tenantId: user.effectiveTenantId,
      sessionId: id,
      userId: user.id,
    });
  }

  @Get('reports/:id')
  @ApiOperation({ summary: 'Get a stored X/Z cash report snapshot' })
  async getCashReport(@Param('id') id: string, @CurrentUser() user: any) {
    return this.sessionService.getReport(user.effectiveTenantId, id);
  }

  @Get('reports/:id/export')
  @ApiOperation({ summary: 'Export a stored X/Z cash report as CSV' })
  async exportCashReport(@Param('id') id: string, @CurrentUser() user: any) {
    return this.sessionService.exportReportCsv(user.effectiveTenantId, id);
  }

  @Post('sessions/:id/movements')
  @ApiOperation({ summary: 'Register a manual cash movement (drop, withdrawal, expense)' })
  async createManualMovement(
    @Param('id') id: string,
    @Body() dto: ManualCashMovementDto,
    @CurrentUser() user: any,
  ) {
    const direction =
      CASH_MOVEMENT_DIRECTION[dto.movementType as keyof typeof CASH_MOVEMENT_DIRECTION];
    if (!direction) throw new BadRequestException('Unsupported movement type');
    const registerId = await this.sessionService.getRegisterId(user.effectiveTenantId, id);
    const denominationBreakdown = normalizeDenominationBreakdown(dto.denominations, dto.amount);
    return this.paymentLines.recordCashEffect({
      tenantId: user.effectiveTenantId,
      registerId,
      sessionId: id,
      currency: dto.currency ?? 'USD',
      amount: dto.amount,
      direction,
      movementType: dto.movementType,
      reason: dto.reason,
      reference: dto.reference,
      exchangeRate: dto.exchangeRate,
      denominationBreakdown,
      userId: user.id,
      description: dto.reason,
    });
  }

  @Post('payment-lines')
  @ApiOperation({ summary: 'Record canonical payment lines for a document' })
  async recordPaymentLines(@Body() dto: RecordPaymentLinesDto, @CurrentUser() user: any) {
    const count = await this.paymentLines.record({
      tenantId: user.effectiveTenantId,
      documentType: dto.documentType,
      documentId: dto.documentId,
      cashSessionId: dto.cashSessionId,
      cashRegisterId: dto.cashRegisterId,
      lines: dto.lines,
    });
    return { recorded: count };
  }

  @Post('bank-accounts')
  @ApiOperation({ summary: 'Create bank account' })
  async createBankAccount(@Body() dto: CreateBankAccountDto, @CurrentUser() user: any) {
    return this.bankAccountService.create({ tenantId: user.effectiveTenantId, ...dto });
  }

  @Get('bank-accounts')
  @ApiOperation({ summary: 'List bank accounts' })
  async listBankAccounts(
    @CurrentUser() user: any,
    @Query('includeInactive') includeInactive?: string,
  ) {
    return this.bankAccountService.findAll(user.effectiveTenantId, {
      includeInactive: includeInactive === 'true',
    });
  }

  @Get('bank-accounts/:id')
  @ApiOperation({ summary: 'Get bank account by ID' })
  async getBankAccount(@Param('id') id: string, @CurrentUser() user: any) {
    return this.bankAccountService.findById(id, user.effectiveTenantId);
  }

  @Post('bank-accounts/:id/movements')
  @ApiOperation({ summary: 'Register an outflow from a bank account' })
  async createBankAccountOutflow(
    @Param('id') id: string,
    @Body() dto: CreateAccountOutflowDto,
    @CurrentUser() user: any,
  ) {
    return this.bankAccountService.registerOutflow(user.effectiveTenantId, id, dto, user.id);
  }

  @Get('bank-accounts/:id/movements')
  @ApiOperation({ summary: 'List bank account transaction history with running balance' })
  async getBankAccountMovements(
    @Param('id') id: string,
    @Query('reference') reference: string | undefined,
    @Query('from') from: string | undefined,
    @Query('to') to: string | undefined,
    @CurrentUser() user: any,
  ) {
    return this.bankAccountService.findMovements(user.effectiveTenantId, id, reference, from, to);
  }

  @Patch('bank-accounts/:id')
  @ApiOperation({ summary: 'Update bank account' })
  async updateBankAccount(
    @Param('id') id: string,
    @Body() dto: UpdateBankAccountDto,
    @CurrentUser() user: any,
  ) {
    const { deactivateLinkedPaymentMethods, ...data } = dto;
    return this.bankAccountService.update(id, user.effectiveTenantId, data, {
      deactivateLinkedPaymentMethods,
    });
  }

  @Delete('bank-accounts/:id')
  @ApiOperation({ summary: 'Deactivate bank account' })
  async deleteBankAccount(@Param('id') id: string, @CurrentUser() user: any) {
    return this.bankAccountService.delete(id, user.effectiveTenantId);
  }

  @Get('wallets')
  @ApiOperation({ summary: 'List wallets' })
  async listWallets(@CurrentUser() user: any, @Query('includeInactive') includeInactive?: string) {
    return this.walletService.findAll(user.effectiveTenantId, {
      includeInactive: includeInactive === 'true',
    });
  }

  @Get('wallets/:id')
  @ApiOperation({ summary: 'Get wallet by ID' })
  async getWallet(@Param('id') id: string, @CurrentUser() user: any) {
    return this.walletService.findById(id, user.effectiveTenantId);
  }

  @Post('wallets/:id/movements')
  @ApiOperation({ summary: 'Register an outflow from a wallet' })
  async createWalletOutflow(
    @Param('id') id: string,
    @Body() dto: CreateAccountOutflowDto,
    @CurrentUser() user: any,
  ) {
    return this.walletService.registerOutflow(user.effectiveTenantId, id, dto, user.id);
  }

  @Get('wallets/:id/movements')
  @ApiOperation({ summary: 'List wallet transaction history with running balance' })
  async getWalletMovements(
    @Param('id') id: string,
    @Query('reference') reference: string | undefined,
    @Query('from') from: string | undefined,
    @Query('to') to: string | undefined,
    @CurrentUser() user: any,
  ) {
    return this.walletService.findMovements(user.effectiveTenantId, id, reference, from, to);
  }

  @Post('wallets')
  @ApiOperation({ summary: 'Create wallet' })
  async createWallet(@Body() dto: CreateWalletDto, @CurrentUser() user: any) {
    return this.walletService.create(user.effectiveTenantId, dto);
  }

  @Patch('wallets/:id')
  @ApiOperation({ summary: 'Update wallet' })
  async updateWallet(
    @Param('id') id: string,
    @Body() dto: UpdateWalletDto,
    @CurrentUser() user: any,
  ) {
    const { deactivateLinkedPaymentMethods, ...data } = dto;
    return this.walletService.update(id, user.effectiveTenantId, data, {
      deactivateLinkedPaymentMethods,
    });
  }

  @Delete('wallets/:id')
  @ApiOperation({ summary: 'Deactivate wallet' })
  async deleteWallet(@Param('id') id: string, @CurrentUser() user: any) {
    return this.walletService.delete(id, user.effectiveTenantId);
  }

  private async normalizePaymentMethodConfig(
    dto: {
      name?: string;
      type?: string | null;
      destinationType?: string | null;
      commissionRate?: number | null;
      isActive?: boolean;
      defaultAccountId?: string | null;
      defaultWalletId?: string | null;
      isSystem?: boolean | null;
      applyTransactionTax?: boolean;
      transactionTaxId?: string | null;
    },
    tenantId: string,
  ) {
    const type = normalizePaymentMethodType(dto.type ?? undefined) ?? 'OTHER';
    const destinationType =
      normalizePaymentDestinationType(dto.destinationType ?? undefined) ??
      DEFAULT_DESTINATION_FOR_METHOD_TYPE[type];
    if (!DESTINATIONS_FOR_METHOD_TYPE[type].includes(destinationType)) {
      throw new BadRequestException(`El tipo ${type} no admite el destino ${destinationType}`);
    }
    if (destinationType === 'CASH_DRAWER' && !dto.isSystem) {
      throw new ForbiddenException(
        'El destino Caja solo corresponde al método Efectivo del sistema',
      );
    }
    if (dto.isSystem && destinationType !== 'CASH_DRAWER') {
      throw new BadRequestException('El método del sistema debe conservar destino Caja');
    }
    if (dto.defaultAccountId && destinationType !== 'BANK_ACCOUNT') {
      throw new BadRequestException('La cuenta por defecto solo aplica a destino Cuenta bancaria');
    }
    if (dto.defaultWalletId && destinationType !== 'WALLET') {
      throw new BadRequestException('La billetera por defecto solo aplica a destino Billetera');
    }
    if (dto.defaultAccountId) {
      await this.bankAccountService.findById(dto.defaultAccountId, tenantId);
    }
    if (dto.defaultWalletId) {
      await this.walletService.findById(dto.defaultWalletId, tenantId);
    }
    const applyTransactionTax = dto.applyTransactionTax ?? false;
    const transactionTaxId = dto.transactionTaxId ?? null;
    if (applyTransactionTax && !transactionTaxId) {
      throw new BadRequestException(
        'Selecciona el impuesto de transacción para este medio de pago',
      );
    }
    if (applyTransactionTax && transactionTaxId) {
      const tax = await this.prisma.localizationTax.findFirst({
        where: {
          id: transactionTaxId,
          tenantId,
          isActive: true,
          type: 'TRANSACTION_TAX',
        },
        select: { id: true },
      });
      if (!tax) {
        throw new BadRequestException('El impuesto de transacción seleccionado no es válido');
      }
    }
    return {
      ...(dto.name !== undefined ? { name: dto.name } : {}),
      ...(dto.type !== undefined ? { type } : {}),
      ...(dto.destinationType !== undefined ? { destinationType } : {}),
      ...(dto.commissionRate !== undefined ? { commissionRate: dto.commissionRate } : {}),
      ...(dto.isActive !== undefined ? { isActive: dto.isActive } : {}),
      defaultAccountId: dto.defaultAccountId ?? null,
      defaultWalletId: dto.defaultWalletId ?? null,
      applyTransactionTax,
      transactionTaxId: applyTransactionTax ? transactionTaxId : null,
    };
  }
}
