import { Module } from '@nestjs/common';

import { CheckFiscalDocumentStatusUseCase } from './application/check-fiscal-document-status.use-case';
import { FiscalProcessorService } from './application/fiscal-processor.service';
import { PrepareFiscalDocumentUseCase } from './application/prepare-fiscal-document.use-case';
import { SubmitFiscalDocumentUseCase } from './application/submit-fiscal-document.use-case';
import { FISCAL_DOCUMENT_REPOSITORY } from './domain/fiscal-document.repository.interface';
import { FiscalDriverRegistry } from './domain/fiscal-driver.interface';
import { FiscalService } from './domain/fiscal.service';
import {
  CoDianFiscalDriver,
  type DianGateway,
} from './infrastructure/drivers/co-dian.fiscal-driver';
import { DianGatewayService } from './infrastructure/drivers/dian/dian-gateway.service';
import { loadDianConfigFromEnv } from './infrastructure/drivers/dian/dian.config';
import type { DianSigner } from './infrastructure/drivers/dian/dian.types';
import { NoopDianSigner } from './infrastructure/drivers/dian/noop.dian-signer';
import { XadesEpesSigner } from './infrastructure/drivers/dian/xades-epes-signer';
import { VeAgentLanGateway } from './infrastructure/drivers/ve-agent-lan.gateway';
import { VeFiscalPrinterDriver } from './infrastructure/drivers/ve-printer.fiscal-driver';
import { FiscalController } from './infrastructure/fiscal.controller';
import { PrismaFiscalDocumentRepository } from './infrastructure/prisma-fiscal-document.repository';

export const VE_PRINT_GATEWAY = 'VePrintGateway';
export const DIAN_GATEWAY = 'DianGateway';
export const DIAN_SIGNER = 'DianSigner';

function buildDianSignerFromEnv(env = process.env): DianSigner {
  const cert = env.DIAN_CERT_PEM;
  const key = env.DIAN_PRIVATE_KEY_PEM;
  if (cert && key) {
    return new XadesEpesSigner({
      certificatePem: cert.replace(/\\n/g, '\n'),
      privateKeyPem: key.replace(/\\n/g, '\n'),
      privateKeyPassphrase: env.DIAN_PRIVATE_KEY_PASSPHRASE,
      policyId: env.DIAN_POLICY_ID,
      policyHash: env.DIAN_POLICY_HASH,
      policyHashAlgorithm: env.DIAN_POLICY_HASH_ALGORITHM,
    });
  }
  return new NoopDianSigner();
}

@Module({
  controllers: [FiscalController],
  providers: [
    FiscalService,
    FiscalProcessorService,
    PrepareFiscalDocumentUseCase,
    SubmitFiscalDocumentUseCase,
    CheckFiscalDocumentStatusUseCase,
    { provide: FISCAL_DOCUMENT_REPOSITORY, useClass: PrismaFiscalDocumentRepository },
    { provide: VE_PRINT_GATEWAY, useClass: VeAgentLanGateway },
    { provide: DIAN_SIGNER, useFactory: () => buildDianSignerFromEnv() },
    {
      provide: DIAN_GATEWAY,
      useFactory: (signer: DianSigner) => new DianGatewayService(loadDianConfigFromEnv(), signer),
      inject: [DIAN_SIGNER],
    },
    {
      provide: FiscalDriverRegistry,
      useFactory: (veGateway: VeAgentLanGateway, dianGateway: DianGateway) => {
        const registry = new FiscalDriverRegistry();
        registry.register(new VeFiscalPrinterDriver('ve_imprenta', veGateway));
        registry.register(new VeFiscalPrinterDriver('ve_maquina', veGateway));
        registry.register(new CoDianFiscalDriver(dianGateway));
        return registry;
      },
      inject: [VE_PRINT_GATEWAY, DIAN_GATEWAY],
    },
  ],
  exports: [
    FiscalService,
    FiscalProcessorService,
    FiscalDriverRegistry,
    DIAN_GATEWAY,
    DIAN_SIGNER,
    CheckFiscalDocumentStatusUseCase,
  ],
})
export class FiscalModule {}
