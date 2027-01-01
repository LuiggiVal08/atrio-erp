import { DocumentStateMachine } from '../../../src/modules/document-engine/domain/document-state-machine';
import { DocumentStatus } from '../../../src/modules/document-engine/domain/document.entity';

describe('DocumentStateMachine', () => {
  let stateMachine: DocumentStateMachine;

  beforeEach(() => {
    stateMachine = new DocumentStateMachine();
  });

  it('should allow valid transitions', () => {
    expect(stateMachine.canTransition(DocumentStatus.DRAFT, DocumentStatus.PENDING_APPROVAL)).toBe(
      true,
    );
    expect(
      stateMachine.canTransition(DocumentStatus.PENDING_APPROVAL, DocumentStatus.APPROVED),
    ).toBe(true);
    expect(stateMachine.canTransition(DocumentStatus.APPROVED, DocumentStatus.DELIVERED)).toBe(
      true,
    );
    expect(stateMachine.canTransition(DocumentStatus.APPROVED, DocumentStatus.PAID)).toBe(true);
    expect(stateMachine.canTransition(DocumentStatus.APPROVED, DocumentStatus.CANCELLED)).toBe(
      true,
    );
    expect(stateMachine.canTransition(DocumentStatus.DELIVERED, DocumentStatus.PAID)).toBe(true);
    expect(stateMachine.canTransition(DocumentStatus.PAID, DocumentStatus.CANCELLED)).toBe(true);
    expect(stateMachine.canTransition(DocumentStatus.PENDING_APPROVAL, DocumentStatus.DRAFT)).toBe(
      true,
    );
    expect(stateMachine.canTransition(DocumentStatus.DRAFT, DocumentStatus.CANCELLED)).toBe(true);
    expect(
      stateMachine.canTransition(DocumentStatus.PENDING_APPROVAL, DocumentStatus.CANCELLED),
    ).toBe(true);
  });

  it('should reject invalid transitions', () => {
    expect(stateMachine.canTransition(DocumentStatus.DRAFT, DocumentStatus.DELIVERED)).toBe(false);
    expect(stateMachine.canTransition(DocumentStatus.DRAFT, DocumentStatus.PAID)).toBe(false);
    expect(stateMachine.canTransition(DocumentStatus.DRAFT, DocumentStatus.APPROVED)).toBe(false);
  });

  it('should throw on invalid transition', () => {
    expect(() => {
      stateMachine.transition(DocumentStatus.DRAFT, DocumentStatus.DELIVERED);
    }).toThrow(/Invalid transition/);
  });

  it('should not throw on valid transition', () => {
    expect(() => {
      stateMachine.transition(DocumentStatus.DRAFT, DocumentStatus.PENDING_APPROVAL);
    }).not.toThrow();
  });

  it('should return valid next statuses', () => {
    const next = stateMachine.getValidNextStatuses(DocumentStatus.DRAFT);
    // Base transitions: PENDING_APPROVAL, CANCELLED
    // With F6 (pending_fiscal, posted, voided): also VOIDED
    const baseExpected = [DocumentStatus.PENDING_APPROVAL, DocumentStatus.CANCELLED];
    expect(next).toEqual(expect.arrayContaining(baseExpected));
    // If VOIDED exists in enum (F6 feature), it should also be present
    // Use type-safe check with optional chaining via bracket notation
    const voidedValue = DocumentStatus['VOIDED' as keyof typeof DocumentStatus];
    if (voidedValue) {
      expect(next).toContain(voidedValue);
    }
  });

  it('should return action for a transition', () => {
    const action = stateMachine.getAction(DocumentStatus.DRAFT, DocumentStatus.PENDING_APPROVAL);
    expect(action).toBe('submit');
  });

  it('should return undefined for invalid transition action', () => {
    const action = stateMachine.getAction(DocumentStatus.DRAFT, DocumentStatus.APPROVED);
    expect(action).toBeUndefined();
  });

  it('should list all transitions', () => {
    const transitions = stateMachine.getTransitions();
    // Base: 10 transitions. With F6 states: 20 transitions.
    // Both are valid depending on which features are merged.
    expect([10, 20]).toContain(transitions.length);
  });
});
