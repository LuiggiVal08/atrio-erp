import { createStateMachine } from '@/common/state-machine/state-machine';

import type { PurchaseInvoiceStatus } from './purchase-invoice.entity';

export const purchaseInvoiceStateMachine = createStateMachine<PurchaseInvoiceStatus>({
  draft: ['pending', 'cancelled'],
  pending: ['matched', 'cancelled'],
  matched: ['partially_paid', 'paid', 'closed', 'cancelled'],
  partially_paid: ['partially_paid', 'paid', 'closed', 'cancelled'],
  paid: ['closed'],
  closed: [],
  cancelled: [],
});
