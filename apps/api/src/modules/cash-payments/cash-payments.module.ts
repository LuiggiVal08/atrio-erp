import { Module } from '@nestjs/common';
import { LocalizationModule } from '@/modules/localization/localization.module';
import { CashPaymentsController } from './infrastructure/cash-payments.controller';
import { PrismaCashPaymentsRepository } from './infrastructure/prisma-cash-payments.repository';
import { CashRegisterService } from './application/cash-register.service';
import { CashMovementService } from './application/cash-movement.service';
import { CashMovementEventHandler } from './application/cash-movement-event-handler';
import { BankAccountService } from './application/bank-account.service';
import { PaymentDestinationService } from './application/payment-destination.service';
import { PaymentRateService } from './application/payment-rate.service';
import { WalletService } from './application/wallet.service';
import { CashBalanceService } from './application/cash-balance.service';
import { CashDenominationService } from './application/cash-denomination.service';
import { CashSessionService } from './application/cash-session.service';
import { PaymentLineService } from './application/payment-line.service';
import { DestinationSummaryService } from './application/destination-summary.service';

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
