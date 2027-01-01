import { DocumentStateMachine } from '../../../src/modules/document-engine/domain/document-state-machine';
import { DocumentStatus } from '../../../src/modules/document-engine/domain/document.entity';

describe('DocumentStateMachine Voided Transitions', () => {
  let stateMachine: DocumentStateMachine;

  beforeEach(() => {
    stateMachine = new DocumentStateMachine();
  });

  it('should allow PENDING_APPROVAL → PENDING_FISCAL transition (submit_fiscal)', () => {
    expect(
      stateMachine.canTransition(DocumentStatus.PENDING_APPROVAL, DocumentStatus.PENDING_FISCAL),
    ).toBe(true);
  });

  it('should allow PENDING_FISCAL → APPROVED transition (fiscal_approved)', () => {
    expect(stateMachine.canTransition(DocumentStatus.PENDING_FISCAL, DocumentStatus.APPROVED)).toBe(
      true,
    );
  });

  it('should allow PENDING_FISCAL → CANCELLED transition (cancel)', () => {
    expect(
      stateMachine.canTransition(DocumentStatus.PENDING_FISCAL, DocumentStatus.CANCELLED),
    ).toBe(true);
  });

  it('should allow APPROVED → POSTED transition (post)', () => {
    expect(stateMachine.canTransition(DocumentStatus.APPROVED, DocumentStatus.POSTED)).toBe(true);
  });

  it('should allow APPROVED → PAID transition (pay)', () => {
    expect(stateMachine.canTransition(DocumentStatus.APPROVED, DocumentStatus.PAID)).toBe(true);
  });

  it('should allow APPROVED → CANCELLED transition (cancel)', () => {
    expect(stateMachine.canTransition(DocumentStatus.APPROVED, DocumentStatus.CANCELLED)).toBe(
      true,
    );
  });

  it('should allow POSTED → PAID transition (pay)', () => {
    expect(stateMachine.canTransition(DocumentStatus.POSTED, DocumentStatus.PAID)).toBe(true);
  });

  it('should allow POSTED → VOIDED transition (void)', () => {
    expect(stateMachine.canTransition(DocumentStatus.POSTED, DocumentStatus.VOIDED)).toBe(true);
  });

  it('VOIDED is terminal - should not allow any outgoing transitions', () => {
    const outgoingTransitions = [
      DocumentStatus.DRAFT,
      DocumentStatus.PENDING_APPROVAL,
      DocumentStatus.PENDING_FISCAL,
      DocumentStatus.APPROVED,
      DocumentStatus.POSTED,
      DocumentStatus.DELIVERED,
      DocumentStatus.PAID,
      DocumentStatus.CANCELLED,
    ];

    for (const target of outgoingTransitions) {
      expect(stateMachine.canTransition(DocumentStatus.VOIDED, target)).toBe(false);
    }
  });

  it('should return correct action for PENDING_APPROVAL → PENDING_FISCAL', () => {
    const action = stateMachine.getAction(
      DocumentStatus.PENDING_APPROVAL,
      DocumentStatus.PENDING_FISCAL,
    );
    expect(action).toBe('submit_fiscal');
  });

  it('should return correct action for PENDING_FISCAL → APPROVED', () => {
    const action = stateMachine.getAction(DocumentStatus.PENDING_FISCAL, DocumentStatus.APPROVED);
    expect(action).toBe('fiscal_approved');
  });

  it('should return correct action for APPROVED → POSTED', () => {
    const action = stateMachine.getAction(DocumentStatus.APPROVED, DocumentStatus.POSTED);
    expect(action).toBe('post');
  });

  it('should return correct action for POSTED → VOIDED', () => {
    const action = stateMachine.getAction(DocumentStatus.POSTED, DocumentStatus.VOIDED);
    expect(action).toBe('void');
  });

  it('should return valid next statuses including VOIDED from PENDING_APPROVAL', () => {
    const next = stateMachine.getValidNextStatuses(DocumentStatus.PENDING_APPROVAL);
    expect(next).toContain(DocumentStatus.PENDING_FISCAL);
    expect(next).toContain(DocumentStatus.CANCELLED);
  });

  it('should return valid next statuses including VOIDED from POSTED', () => {
    const next = stateMachine.getValidNextStatuses(DocumentStatus.POSTED);
    expect(next).toContain(DocumentStatus.PAID);
    expect(next).toContain(DocumentStatus.VOIDED);
  });

  it('should not allow VOIDED → any status transition', () => {
    expect(stateMachine.canTransition(DocumentStatus.VOIDED, DocumentStatus.APPROVED)).toBe(false);
    expect(stateMachine.canTransition(DocumentStatus.VOIDED, DocumentStatus.PAID)).toBe(false);
    expect(stateMachine.canTransition(DocumentStatus.VOIDED, DocumentStatus.CANCELLED)).toBe(false);
  });
});
