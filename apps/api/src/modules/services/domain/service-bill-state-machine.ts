import { createStateMachine } from '@/common/state-machine/state-machine';

import type { ServiceBillStatus } from './service.entity';

export const serviceBillStateMachine = createStateMachine<ServiceBillStatus>({
  PENDING: ['PAID'],
  PAID: [],
});
