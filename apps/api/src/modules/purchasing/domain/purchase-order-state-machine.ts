import { createStateMachine } from '@/common/state-machine/state-machine';

export type PurchaseOrderLifecycleStatus =
  | 'draft'
  | 'pending'
  | 'issued'
  | 'approved'
  | 'in_transit'
  | 'partial'
  | 'received'
  | 'invoiced'
  | 'closed'
  | 'cancelled';

export const purchaseOrderStateMachine = createStateMachine<PurchaseOrderLifecycleStatus>({
  draft: ['pending', 'issued', 'cancelled'],
  pending: ['issued', 'approved', 'cancelled'],
  issued: ['approved', 'cancelled'],
  approved: ['in_transit', 'partial', 'received', 'invoiced', 'cancelled'],
  in_transit: ['partial', 'received', 'invoiced', 'cancelled'],
  partial: ['received', 'invoiced', 'cancelled'],
  received: ['invoiced'],
  invoiced: ['closed'],
  closed: [],
  cancelled: [],
});
