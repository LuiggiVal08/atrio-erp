import { createStateMachine } from '@/common/state-machine/state-machine';

export type ProductionEntryStatus = 'DRAFT' | 'POSTED' | 'CANCELLED';

export const productionEntryStateMachine = createStateMachine<ProductionEntryStatus>({
  DRAFT: ['POSTED', 'CANCELLED'],
  POSTED: [],
  CANCELLED: [],
});
