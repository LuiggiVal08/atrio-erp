import { Module } from '@nestjs/common';
import { APP_INTERCEPTOR } from '@nestjs/core';
import { EventEmitterModule } from '@nestjs/event-emitter';

import { OperationIdempotencyService } from '@/common/idempotency/operation-idempotency.service';
import { PrismaService } from '@/infrastructure/database/prisma.service';
import { CurrencyRateService } from '@/modules/localization/application/currency-rate.service';
import { LocalizationModule } from '@/modules/localization/localization.module';

import { ApproveDocumentUseCase } from '../application/approve-document.use-case';
import { CreateCounterDocumentUseCase } from '../application/create-counter-document.use-case';
import { CreateDocumentUseCase } from '../application/create-document.use-case';
import { QueryDocumentUseCase } from '../application/query-document.use-case';
import { SubmitDocumentUseCase } from '../application/submit-document.use-case';
import { TransitionDocumentUseCase } from '../application/transition-document.use-case';
import { DocumentStateMachine } from '../domain/document-state-machine';
import { DocumentAuditInterceptor } from './document-audit.interceptor';
import { DocumentEventEmitter } from './document-event-emitter';
import { DocumentController } from './document.controller';
import { PrismaDocumentEventRepository } from './prisma-document-event.repository';
import { PrismaDocumentRepository } from './prisma-document.repository';

export const DOCUMENT_REPOSITORY = 'DOCUMENT_REPOSITORY';
export const DOCUMENT_EVENT_REPOSITORY = 'DOCUMENT_EVENT_REPOSITORY';
export const DOCUMENT_STATE_MACHINE = 'DOCUMENT_STATE_MACHINE';
export const DOCUMENT_EVENT_EMITTER = 'DOCUMENT_EVENT_EMITTER';

@Module({
  imports: [EventEmitterModule.forRoot(), LocalizationModule],
  controllers: [DocumentController],
  providers: [
    { provide: DOCUMENT_REPOSITORY, useClass: PrismaDocumentRepository },
    { provide: DOCUMENT_EVENT_REPOSITORY, useClass: PrismaDocumentEventRepository },
    { provide: DOCUMENT_STATE_MACHINE, useFactory: () => new DocumentStateMachine() },
    DocumentEventEmitter,
    { provide: DOCUMENT_EVENT_EMITTER, useExisting: DocumentEventEmitter },
    { provide: APP_INTERCEPTOR, useClass: DocumentAuditInterceptor },
    OperationIdempotencyService,
    {
      provide: CreateDocumentUseCase,
      useFactory: (repo: any) => new CreateDocumentUseCase(repo),
      inject: [DOCUMENT_REPOSITORY],
    },
    {
      provide: SubmitDocumentUseCase,
      useFactory: (repo: any, sm: any) => new SubmitDocumentUseCase(repo, sm),
      inject: [DOCUMENT_REPOSITORY, DOCUMENT_STATE_MACHINE],
    },
    {
      provide: ApproveDocumentUseCase,
      useFactory: (
        repo: any,
        sm: any,
        emitter: any,
        prisma: PrismaService,
        rates: CurrencyRateService,
      ) => new ApproveDocumentUseCase(repo, sm, emitter, prisma, rates),
      inject: [
        DOCUMENT_REPOSITORY,
        DOCUMENT_STATE_MACHINE,
        DOCUMENT_EVENT_EMITTER,
        PrismaService,
        CurrencyRateService,
      ],
    },
    {
      provide: CreateCounterDocumentUseCase,
      useFactory: (repo: any, sm: any, eventRepo: any, emitter: any, prisma: PrismaService) =>
        new CreateCounterDocumentUseCase(repo, sm, eventRepo, emitter, prisma),
      inject: [
        DOCUMENT_REPOSITORY,
        DOCUMENT_STATE_MACHINE,
        DOCUMENT_EVENT_REPOSITORY,
        DOCUMENT_EVENT_EMITTER,
        PrismaService,
      ],
    },
    {
      provide: TransitionDocumentUseCase,
      useFactory: (
        repo: any,
        sm: any,
        eventRepo: any,
        emitter: any,
        prisma: PrismaService,
        idempotency: OperationIdempotencyService,
      ) => new TransitionDocumentUseCase(repo, sm, eventRepo, emitter, prisma, idempotency),
      inject: [
        DOCUMENT_REPOSITORY,
        DOCUMENT_STATE_MACHINE,
        DOCUMENT_EVENT_REPOSITORY,
        DOCUMENT_EVENT_EMITTER,
        PrismaService,
        OperationIdempotencyService,
      ],
    },
    {
      provide: QueryDocumentUseCase,
      useFactory: (repo: any, eventRepo: any) => new QueryDocumentUseCase(repo, eventRepo),
      inject: [DOCUMENT_REPOSITORY, DOCUMENT_EVENT_REPOSITORY],
    },
  ],
  exports: [
    CreateDocumentUseCase,
    SubmitDocumentUseCase,
    ApproveDocumentUseCase,
    TransitionDocumentUseCase,
    CreateCounterDocumentUseCase,
  ],
})
export class DocumentModule {}
