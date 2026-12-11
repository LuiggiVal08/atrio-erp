import { createHash } from 'node:crypto';

import { ConflictException, Injectable } from '@nestjs/common';

import { PrismaService } from '@/infrastructure/database/prisma.service';

export interface OperationIdClaim {
  tenantId: string;
  operationType: string;
  operationId: string;
  payloadHash: string;
}

@Injectable()
export class OperationIdempotencyService {
  constructor(private readonly prisma: PrismaService) {}

  static hashPayload(payload: unknown): string {
    return createHash('sha256')
      .update(JSON.stringify(payload ?? null))
      .digest('hex');
  }

  static parseResult<T>(resultRef: string | null): T | null {
    if (!resultRef || !resultRef.startsWith('{')) return null;
    try {
      return JSON.parse(resultRef) as T;
    } catch {
      return null;
    }
  }

  async claim(input: OperationIdClaim): Promise<{ replay: boolean; resultRef: string | null }> {
    const where = {
      tenantId_operationType_operationId: {
        tenantId: input.tenantId,
        operationType: input.operationType,
        operationId: input.operationId,
      },
    };
    const existing = await this.prisma.operationIdempotency.findUnique({ where });
    if (existing) {
      if (existing.payloadHash !== input.payloadHash) {
        throw new ConflictException('operationId was already used for a different payload');
      }
      return { replay: true, resultRef: existing.resultRef };
    }

    try {
      await this.prisma.operationIdempotency.create({
        data: {
          tenantId: input.tenantId,
          operationType: input.operationType,
          operationId: input.operationId,
          payloadHash: input.payloadHash,
          resultRef: null,
        },
      });
    } catch (error: any) {
      if (error?.code !== 'P2002') throw error;
      const raced = await this.prisma.operationIdempotency.findUnique({ where });
      if (!raced) throw error;
      if (raced.payloadHash !== input.payloadHash) {
        throw new ConflictException('operationId was already used for a different payload');
      }
      return { replay: true, resultRef: raced.resultRef };
    }

    return { replay: false, resultRef: null };
  }

  async release(input: OperationIdClaim): Promise<void> {
    await this.prisma.operationIdempotency.deleteMany({
      where: {
        tenantId: input.tenantId,
        operationType: input.operationType,
        operationId: input.operationId,
        payloadHash: input.payloadHash,
        resultRef: null,
      },
    });
  }

  async complete(input: OperationIdClaim, resultRef: string): Promise<void> {
    await this.prisma.operationIdempotency.update({
      where: {
        tenantId_operationType_operationId: {
          tenantId: input.tenantId,
          operationType: input.operationType,
          operationId: input.operationId,
        },
      },
      data: { resultRef },
    });
  }
}
