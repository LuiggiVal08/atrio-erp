# ADR-0014 — Purchase Invoice Lifecycle and Purchase Order Closing

**Status**: Accepted
**Date**: 2026-11-19
**Amended**: 2026-12-02 (supplier pricing, currency acceptance and receipt limits)
**Context**: Purchasing / Accounts Payable (CXP)

## Decision

A purchase order may be billed by **multiple partial purchase invoices**. Each
`PurchaseInvoice` is an aggregate in the Purchasing bounded context and
references one `PurchaseOrder`; the existing `IPurchasingRepository` and
`PURCHASING_REPOSITORY` token are extended instead of creating a parallel
repository.

The invoice does **not** change physical stock. Stock was already moved by
receiving and returns. Cash moves only when an invoice payment is recorded.

### Purchase order lifecycle

The purchase order lifecycle is extended explicitly:

```
received ──all received quantity invoiced──> invoiced ──commercial/fiscal/payment cycle resolved──> closed
```

- `received` was previously terminal. This ADR supersedes that rule.
- `invoiced` is **not** terminal. For inventory lines, all ordered quantity
  must have been received and every net received quantity must be covered by
  approved invoices. Non-inventory lines can be invoiced without a stock
  receipt. Payment or administrative closing may still be pending.
- `closed` is terminal. It is reached only when:
  - all approved invoices are `paid`, `closed`, or resolved by an approved
    credit note;
  - `paidAmount + creditedAmount` covers every approved invoice balance;
  - no open purchase return or unresolved supplier credit remains;
  - required fiscal events and audit records were emitted.
- No other transition is added from `closed`. Adding one requires a new ADR.

### Purchase invoice lifecycle

Invoice status is governed by an explicit state machine:

```
draft ──submit──> pending
pending ──reject_for_correction──> draft
pending ──approve(match passed)──> matched
matched ──pay(partial)──> partially_paid
partially_paid ──pay(partial)──> partially_paid
matched ──pay(full)──> paid
partially_paid ──pay(full)──> paid
paid ──close──> closed
draft ──cancel──> cancelled
pending ──cancel──> cancelled
```

- `closed` and `cancelled` are terminal.
- Cancelling an invoice after `matched` requires an approved supplier credit
  note; a direct cancel is not allowed because it would reverse a recognized
  tax credit without an audit fact.
- The state machine defines only transition legality. Business rules,
  side effects, transaction boundaries and event publication live in the
  aggregate, use case and repository.

### Three-way match

Approval requires a successful PO ↔ Receipt ↔ Invoice match.

For each invoice line:

1. **Quantity**: cumulative invoiced quantity per purchase order line must be
   less than or equal to the net received quantity (`received - damaged`).
   Under-invoicing is allowed for partial invoices; over-invoicing blocks
   approval.
2. **Price**: unit price variance against the purchase order line is allowed
   up to `purchasing.invoicePriceTolerancePct` from tenant settings (default
   `1%`). A larger variance blocks approval unless a user with
   `purchasing:invoice:approve-variance` records a `priceVarianceReason`.
3. **Taxes and withholdings**: tax type, base, percentage and withholding flag
   must match the frozen purchase order fiscal snapshot. A variance blocks
   approval unless a user with `purchasing:invoice:approve-variance` records a
   `taxVarianceReason`.

A blocked match is persisted as `matchStatus: 'blocked'` with machine-readable
`matchDetails`; it is not a separate document status. The invoice remains
`pending` and cannot be approved until the mismatch is corrected or an
authorized variance is recorded. Every block and override emits an audit event.

### Supplier prices, units and invoice currency

- The active price-list revision for the supplier and product is the default
  purchase price. The order snapshots its revision, purchase unit, conversion
  factor, currency and unit price. Later catalog changes do not alter an
  existing order.
- If no active supplier price exists, the buyer may enter a quoted price only
  with a quote reference or override reason. Historical product cost is
  reference information, not a supplier price.
- Inventory receipts convert the ordered purchase unit to the product base
  unit using the factor frozen on the order line. They do not read a potentially
  changed product conversion factor.
- An invoice in a currency different from the order currency requires
  recorded supplier acceptance and actor/time audit data. Its totals and
  variances are compared in the shared base currency using the official
  exchange-rate snapshots frozen on each document.
- A purchase return cannot exceed the net received quantity on its referenced
  order line, less quantities already returned. Stock movements convert the
  return with the same frozen order-line factor.

### Fiscal snapshot

`PurchaseInvoice` freezes, at creation/registration time:

- supplier tax identifier, country, type and fiscal condition;
- currency, exchange rate, base currency and base total;
- per-line taxes and withholdings;
- credit fiscal amount and taxable bases;
- purchase order and receipt line references used by the match.

IGTF from foreign-currency payments (USD/EUR) is a buyer-side charge paid at
settlement time. It is not part of the purchase order fiscal snapshot, the
supplier payable, `taxRate`, or the invoice tax total. It is tracked through
the payment method and cash/bank movement and event metadata.

Later changes to tax catalogs, exchange rates or supplier master data never
mutate an existing invoice. Corrections require a new document or an approved
credit note.

### Payments and balances

- `paidAmount` is the sum of successful, idempotent payments applied to the
  invoice.
- `balance = total - paidAmount - creditedAmount`.
- Partial payments keep the invoice in `partially_paid`; the invoice becomes
  `paid` only when `balance` is zero.
- Overpayment is rejected.
- Payment uses `CashMovementService` in the same transaction as the invoice
  status update, with `referenceType: 'purchase-invoice'` and a stable
  idempotency key derived from invoice id and payment reference.
- A payment has exactly one destination: `cashRegisterId` for cash-register
  outflows or `bankAccountId` for bank-account outflows.
- Bank-backed payments use `registerPurchaseInvoiceBankOutflow`, persist a
  `BankMovement` with the same reference fields, and debit the selected active
  bank account with insufficient-balance protection. Their idempotency key
  includes the bank account id.
- `paymentMethod` is required on the payment request and is persisted on the
  cash or bank movement and payment event. It is used for IGTF traceability on
  USD/EUR payments.
- IGTF paid by the buyer does not change `paidAmount`, `creditedAmount`, or
  `balance`; it is outside the invoice payable and the PO fiscal snapshot.
- Cancellation before approval has no cash or tax effect.
- Credit notes after approval reduce `creditedAmount`, reverse the related tax
  credit and emit an audit event. Credit-note implementation is outside this
  phase; this ADR reserves its effect on balances.

### Integration effects

- **Inventory**: no stock movement on invoice creation, approval or payment.
- **Cash**: one outflow movement per recorded payment; no movement on approval.
- **Documents**: invoices use `DocumentType.purchase_invoice` and keep their
  immutable timeline in `document_events`.
- **Taxes**: credit fiscal is recognized on invoice approval and reversed by
  an approved credit note.
- **Audit**: price/tax variance overrides, approvals, payments, cancellations
  and closing are recorded with actor, timestamp and previous/new status.
- **Events**: `purchase.invoice.created`, `purchase.invoice.matched`,
  `purchase.invoice.approved`, `purchase.invoice.paid`,
  `purchase.invoice.closed`, `purchase.invoice.cancelled` are published through
  the transactional outbox.

## Rationale

Partial billing is normal in purchasing: a single order can be received once
and invoiced in several installments. Keeping `invoiced` separate from `closed`
preserves the commercial difference between "fully billed" and "fully
resolved".

Separating stock and cash effects prevents double accounting. Receiving owns
physical inventory; payment owns cash; invoicing owns the payable, tax credit
and three-way match.

Freezing fiscal data keeps posted invoices reproducible even when catalogs or
exchange rates change. Explicit state machines keep transition legality
testable without mixing it into business rules.

## Consequences

### Positive
- Partial invoices are first-class and cannot over-invoice received goods.
- Purchase order closure has an explicit, auditable gate.
- No duplicate stock movements or premature cash movements.
- Posted invoices remain immutable with respect to fiscal catalog changes.
- Existing repository, outbox, fiscal and cash services are reused.

### Negative
- The purchase order `received` state stops being terminal.
- Invoice and order state machines must be kept consistent.
- Tenant price tolerance and variance permissions must be seeded and tested.
- Credit-note reversal is specified here but implemented later.

## Verification

- Unit tests for invoice and purchase order state machines.
- Three-way match tests for quantity, price, tax variance and partial invoices.
- Payment tests for partial payment, full payment, overpayment rejection,
  idempotency, and `paymentMethod` metadata for IGTF traceability.
- Migration tests for new tables, enum value, indexes and PO fields.
- Repository contract tests for invoice persistence and outbox events.
- API typecheck, unit tests and contract tests in `apps/api`.
- Web typecheck, Vitest and build in `apps/web`.

## Alternatives considered

- **One invoice per purchase order**: rejected; it cannot model partial
  billing without ad hoc adjustments.
- **Move stock again when invoicing**: rejected; receiving already owns stock.
- **Create a second repository/token for CXP**: rejected; Fase 0.5 established
  one canonical purchasing repository.
- **Mutate fiscal snapshots from live catalogs**: rejected; it breaks audit and
  reproducibility.
- **Free-form status strings without a state machine**: rejected; transitions
  must be explicit and testable.
