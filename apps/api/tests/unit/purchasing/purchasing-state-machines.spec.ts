import { purchaseInvoiceStateMachine } from '../../../src/modules/purchasing/domain/purchase-invoice-state-machine';
import { purchaseOrderStateMachine } from '../../../src/modules/purchasing/domain/purchase-order-state-machine';

describe('purchasing state machines', () => {
  it('moves a purchase invoice from pending through payment to closed', () => {
    expect(purchaseInvoiceStateMachine.canTransition('pending', 'matched')).toBe(true);
    expect(purchaseInvoiceStateMachine.canTransition('matched', 'partially_paid')).toBe(true);
    expect(purchaseInvoiceStateMachine.canTransition('partially_paid', 'paid')).toBe(true);
    expect(purchaseInvoiceStateMachine.canTransition('paid', 'closed')).toBe(true);
    expect(purchaseInvoiceStateMachine.canTransition('closed', 'paid')).toBe(false);
  });

  it('allows partially received orders to become invoiced and then closed', () => {
    expect(purchaseOrderStateMachine.canTransition('partial', 'invoiced')).toBe(true);
    expect(purchaseOrderStateMachine.canTransition('received', 'invoiced')).toBe(true);
    expect(purchaseOrderStateMachine.canTransition('invoiced', 'closed')).toBe(true);
    expect(purchaseOrderStateMachine.canTransition('closed', 'invoiced')).toBe(false);
  });

  it('keeps cancelled purchase invoices terminal', () => {
    expect(purchaseInvoiceStateMachine.getValidTransitions('cancelled')).toEqual([]);
  });
});
