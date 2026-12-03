# ADR-0020 — POS global change combination across available denominations

**Status**: Accepted
**Date**: 2026-11-28
**Context**: POS / Cash payments / Multi-currency change

## Question

When the exact cash change owed to a customer cannot be paid with the active
denominations in the cash drawer, how must the POS choose the bills to hand over
across currencies, and how must the difference be accounted for?

## Decision

Change rounding is generic across currencies. There are no hard-coded steps for
`VES`, `USD` or any other currency.

Usable denominations are active catalog entries in the open cash session:

- `available > 0` after applying cash movements; when the session has no opening
  count, the previous closed session's `CLOSING` counts are inherited as the
  baseline.
- `available = null` only when the cashier explicitly confirms manual
  availability.

For the opt-in mode `COMBINE_AVAILABLE_DENOMINATIONS`:

- Every usable denomination is converted to the document currency with the
  current exchange rate.
- The POS selects the combination that maximizes the delivered document amount
  without exceeding the exact change. This is a bounded knapsack over all
  currencies, not one independent calculation per currency.
- Raw change lines still cover the exact change in document currency
  (`sum(documentAmount) >= exactAmount`), so the debt is fully extinguished.
- Delivered amounts come only from `denominationBreakdown`; they must be positive,
  no greater than their raw line amounts, and no greater than the exact change.
- There is exactly one global adjustment:
  `roundingAdjustment = exactAmount - deliveredAmount`, in document currency.
  Per-currency adjustments and per-line `Paso` labels are removed.
- If no denomination is usable, the change drawer cannot be closed.

The API, not the client, validates the combination. A client-supplied adjustment
is never trusted. The client may send a suggested combination, but the API
recomputes document/base amounts from `line.amount`,
`line.denominationBreakdown` and the registered rates.

The adjustment is a non-taxable house gain. It does not modify the document
subtotal, VAT base, IGTF base, surcharge base or the debt extinguished by the
payment lines. It is recorded on the change cash movement and in the sale event
metadata as `roundingAdjustment`, `exactAmount` and `deliveredAmount`.
`roundingStep` is null in this mode.

The legacy mode `FLOOR_TO_MIN_AVAILABLE_DENOMINATION` remains accepted by the API
for backward compatibility: it computes one step and adjustment per currency.
New Web sales use `COMBINE_AVAILABLE_DENOMINATIONS`. Sales that send no mode keep
exact-change behavior.

Example: with `USD 1 ≈ 40 Bs` and an exact change of `100 Bs`, two `USD 1` bills
plus two `Bs 10` bills deliver exactly `100 Bs`. If only two `USD 1` bills are
available, they deliver `80 Bs` and the single global adjustment is `20 Bs`.

## Consequences

- Mixed-currency change uses all available bills together and usually produces a
  smaller adjustment than independent per-currency rounding.
- The customer never receives more cash than the exact change owed.
- The UI shows one document-currency adjustment and, as informational text, the
  smallest usable bill; it no longer shows a `Paso` per currency.
- Inherited `CLOSING` counts let a new cash session start with the previous
  shift's remaining bills without a fresh opening count.
- Existing sales using no mode or the legacy mode keep their previous behavior.
