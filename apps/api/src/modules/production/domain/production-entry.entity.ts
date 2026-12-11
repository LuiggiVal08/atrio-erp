import { BadRequestException } from '@nestjs/common';

import {
  productionEntryStateMachine,
  ProductionEntryStatus,
} from './production-entry-state-machine';

export enum ProductionEntryKind {
  CONSUMPTION = 'CONSUMPTION',
  OUTPUT = 'OUTPUT',
  SHRINKAGE = 'SHRINKAGE',
}

export type ProductionCostEstimateSource =
  | 'CONSUMPTION_WEIGHTED'
  | 'PRODUCT_COST'
  | 'MANUAL_ESTIMATE';

export interface ProductionEntryLineData {
  id: string;
  productId: string;
  quantity: number;
  unitCost: number;
  costEstimateSource?: ProductionCostEstimateSource | null;
  approvedByUserId?: string | null;
}

export interface ProductionEntryData {
  id: string;
  tenantId: string;
  warehouseId: string;
  kind: ProductionEntryKind;
  status: ProductionEntryStatus;
  notes: string | null;
  batchCode?: string | null;
  reasonNote?: string | null;
  operationKey: string | null;
  lines: ProductionEntryLineData[];
  postedAt?: Date | null;
  postedById?: string | null;
  createdAt?: Date;
  updatedAt?: Date;
}

export function calculateOutputUnitCost(
  inputs: Array<{ quantity: number; unitCost: number }>,
  outputQuantity: number,
): number {
  if (!Number.isFinite(outputQuantity) || outputQuantity <= 0) {
    throw new BadRequestException('Produced quantity must be positive and finite');
  }
  const total = inputs.reduce((sum, input) => sum + input.quantity * input.unitCost, 0);
  return Math.round((total / outputQuantity) * 100) / 100;
}

export class ProductionEntry {
  constructor(public readonly props: ProductionEntryData) {
    this.assertValidLines();
  }

  static create(props: ProductionEntryData) {
    return new ProductionEntry(props);
  }

  get id() {
    return this.props.id;
  }
  get tenantId() {
    return this.props.tenantId;
  }
  get status() {
    return this.props.status;
  }
  get kind() {
    return this.props.kind;
  }
  get lines() {
    return this.props.lines;
  }

  assertCanPost() {
    productionEntryStateMachine.assertValidTransition(this.status, 'POSTED');
  }

  assertCanCancel() {
    productionEntryStateMachine.assertValidTransition(this.status, 'CANCELLED');
  }

  private assertValidLines() {
    if (!this.props.lines.length)
      throw new BadRequestException('Production entry requires at least one line');
    for (const line of this.props.lines) {
      if (!Number.isFinite(line.quantity) || line.quantity <= 0) {
        throw new BadRequestException('Production entry quantities must be positive and finite');
      }
      if (!Number.isFinite(line.unitCost) || line.unitCost < 0) {
        throw new BadRequestException('Production entry unit cost must be zero or positive');
      }
    }
    if (this.props.kind === ProductionEntryKind.SHRINKAGE && !this.props.reasonNote) {
      throw new BadRequestException('Shrinkage entries require a reason');
    }
  }
}
