import { BadRequestException } from '@nestjs/common';
import { productionEntryStateMachine, ProductionEntryStatus } from './production-entry-state-machine';

export enum ProductionEntryKind {
  CONSUMPTION = 'CONSUMPTION',
  OUTPUT = 'OUTPUT',
}

export interface ProductionEntryLineData {
  id: string;
  productId: string;
  quantity: number;
  unitCost: number;
}

export interface ProductionEntryData {
  id: string;
  tenantId: string;
  warehouseId: string;
  kind: ProductionEntryKind;
  status: ProductionEntryStatus;
  notes: string | null;
  operationKey: string | null;
  lines: ProductionEntryLineData[];
  postedAt?: Date | null;
  postedById?: string | null;
  createdAt?: Date;
  updatedAt?: Date;
}

export class ProductionEntry {
  constructor(public readonly props: ProductionEntryData) {
    this.assertValidLines();
  }

  static create(props: ProductionEntryData) {
    return new ProductionEntry(props);
  }

  get id() { return this.props.id; }
  get tenantId() { return this.props.tenantId; }
  get status() { return this.props.status; }
  get kind() { return this.props.kind; }
  get lines() { return this.props.lines; }

  assertCanPost() {
    productionEntryStateMachine.assertValidTransition(this.status, 'POSTED');
  }

  assertCanCancel() {
    productionEntryStateMachine.assertValidTransition(this.status, 'CANCELLED');
  }

  private assertValidLines() {
    if (!this.props.lines.length) throw new BadRequestException('Production entry requires at least one line');
    for (const line of this.props.lines) {
      if (!Number.isFinite(line.quantity) || line.quantity <= 0) {
        throw new BadRequestException('Production entry quantities must be positive and finite');
      }
      if (!Number.isFinite(line.unitCost) || line.unitCost < 0) {
        throw new BadRequestException('Production entry unit cost must be zero or positive');
      }
    }
  }
}
