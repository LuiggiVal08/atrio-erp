# ADR-0016 — POS Payment Method Surcharge

**Status**: Accepted
**Date**: 2026-11-23
**Context**: POS quick sale / Cash & Payments / Receipts

## Question

When a configured payment method has a commission rate, how is that surcharge charged, calculated, recorded and reconciled in a POS quick sale?

## Decision

1. **The surcharge is charged to the customer.** It is added to the amount payable and printed on the receipt as `Recargo método de pago`. The pre-surcharge obligation remains `subtotal + IVA`.
2. **The source of truth is `PaymentMethod.commissionRate` on the server.** The web may preview the surcharge for the cashier, but the quick-sale service recomputes it from the catalog and rejects a payment that does not cover the resulting total.
3. **Applies to every method with `commissionRate > 0`**, not only `CARD_POS`. A rate of `0` or `null` produces no surcharge.
4. **Calculation per payment line**: `surcharge = round2(lineBaseAmount × commissionRate)`. `lineBaseAmount` is the part of the obligation covered by that line, before surcharge. The line's `amount`/`baseAmount` stored in `payment_lines` and `cash_movements` is the **received** amount (`lineBaseAmount + surcharge`), while `appliedDocumentAmount` stays the **pre-surcharge debt extinguished**. This follows ADR-0015: real money movement and debt extinction are different fields.
5. **Fiscal treatment**: the surcharge is posted after tax and is **not included in `taxAmount`**. It increases the document `total` payable and is recorded in its own `surcharge_amount` / `surcharge_base_amount` columns for audit. If a jurisdiction requires taxing the surcharge, that is a separate ADR; this decision does not change tax calculation.
6. **Rounding**: half-up to 2 decimals per line, then summed. `documentToBaseRate` frozen on the line is used to express the surcharge in document currency for validation and change calculation.
7. **Mixed payments**: each line carries its own rate and surcharge. Cash never generates a surcharge unless its catalog method explicitly has a positive rate. Only cash may produce change; a non-cash line may not exceed its base-plus-surcharge portion.

## Consequences

- `POST /pos/quick-sale` keeps receiving `total` as the pre-surcharge obligation. The service returns `surchargeTotal`, `grandTotal` and the final `total`.
- The UI sends each allocation's `amount` as the **pre-surcharge base**; the cashier types the received amount, and the form divides by `(1 + commissionRate)` before submitting.
- `payment_lines` and `cash_movements` gain nullable `surcharge_amount` and `surcharge_base_amount` columns; historical rows remain `NULL`.
- Receipt and POS summary must show both the pre-surcharge total and the payable total.
- Backend validation error messages refer to the total including surcharge.

## Alternatives considered

- **Apply the surcharge only in the web client**: rejected because a manipulated payload could underpay the method configured rate.
- **Encode the surcharge in `paymentReference` / `description`**: rejected because it is not queryable or auditable.
- **Add the surcharge to `taxAmount`**: rejected because it is a payment instrument cost passed to the customer, not a tax; changing tax basis needs tax/legal review.
