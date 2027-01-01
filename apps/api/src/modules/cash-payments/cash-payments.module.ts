import { Module } from '@nestjs/common';

import { OperationIdempotencyService } from '@/common/idempotency/operation-idempotency.service';
import { LocalizationModule } from '@/modules/localization/localization.module';

import { BankAccountService } from './application/bank-account.service';
import { CashBalanceService } from './application/cash-balance.service';
import { CashDenominationService } from './application/cash-denomination.service';
import { CashMovementEventHandler } from './application/cash-movement-event-handler';
import { CashMovementService } from './application/cash-movement.service';
import { CashRegisterService } from './application/cash-register.service';
import { CashSessionService } from './application/cash-session.service';
import { DestinationSummaryService } from './application/destination-summary.service';
import { PaymentDestinationService } from './application/payment-destination.service';
import { PaymentLineService } from './application/payment-line.service';
import { PaymentRateService } from './application/payment-rate.service';
import { WalletService } from './application/wallet.service';
import { CashPaymentsController } from './infrastructure/cash-payments.controller';
import { PrismaCashPaymentsRepository } from './infrastructure/prisma-cash-payments.repository';

@Module({
  imports: [LocalizationModule],
  controllers: [CashPaymentsController],
  providers: [
    CashRegisterService,
    CashMovementService,
    CashMovementEventHandler,
    BankAccountService,
    PaymentDestinationService,
    PaymentRateService,
    WalletService,
    CashBalanceService,
    CashDenominationService,
    CashSessionService,
    PaymentLineService,
    DestinationSummaryService,
    OperationIdempotencyService,
    { provide: 'CashPaymentsRepository', useClass: PrismaCashPaymentsRepository },
    PrismaCashPaymentsRepository,
  ],
  exports: [
    'CashPaymentsRepository',
    CashMovementService,
    PaymentDestinationService,
    PaymentRateService,
    WalletService,
    CashBalanceService,
    CashDenominationService,
    CashSessionService,
    PaymentLineService,
    DestinationSummaryService,
  ],
})
export class CashPaymentsModule {}
