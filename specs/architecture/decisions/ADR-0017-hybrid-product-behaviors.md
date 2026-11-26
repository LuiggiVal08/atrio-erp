# ADR-0017 — Hybrid product behaviors, light transformation and mixed POS invoices

**Status**: Accepted
**Date**: 2026-11-23
**Context**: Catalog / Inventory / Production / POS / Sales

## Decision

Atrio is a hybrid ERP: traditional resale and light transformation businesses use the
same `Product` catalog, the same POS cart and the same sales document. Product
behavior is an explicit, tenant-scoped discriminator:

| Behavior | Purchase | Internal movement | POS behavior | Stock movement |
|---|---|---|---|---|
| `RESALE` | `+stock` | none | Strict by default; `blockOnNoStock=false` warns and allows | purchase receipt, sale |
| `INPUT` | `+stock` | requisition/consumption when a bag, roll or pot is opened | Hidden from POS search; rejected by the sale API unless explicitly enabled later | `production_consumption` (`out`) |
| `ELABORATED` | none | optional batch/receipt output | Soft stock: decrement only the available quantity, allow sale at zero, never negative | `production_output` (`in`), sale (`out`) when available |
| `SERVICE` | none | none | Sellable like any product, no warehouse required | none |

`Product.inventoryBehavior` is the single source of truth. The legacy
`Product.isService` column is retained as a derived, deprecated mirror
(`behavior === SERVICE`) until every consumer is migrated. Changing a behavior
is a catalog configuration change recorded in the audit log; it never rewrites
historical documents or movements.

This ADR closes blueprint decision D-05: sellable services are products with
behavior `SERVICE`. The existing `Service`/`ServiceBill` aggregate remains
scoped to recurring service billing and collections; it is not exposed in the
POS cart. A sellable service that consumes materials records those materials
through a separate consumption requisition. There is no per-unit BOM, recipe,
routing, WIP or MRP in this decision: consumption varies by batch, size, color
and shift, and forcing an exact recipe would produce invented data.

`ProductionEntry` is an internal document with `CONSUMPTION` and `OUTPUT`
kinds. Its lifecycle is `draft -> posted`, with `cancelled` allowed only from
`draft`. `posted` is terminal; any transition out of it requires a new ADR.
Posting writes stock movements inside one serializable transaction using the
existing idempotent `operationKey` mechanism and snapshots the input unit cost
on each line. Finished-good `costPrice` stays manually configurable and is
already versioned in `product_cost_history`.

The POS quick-sale flow persists one `Document` of type `sales_invoice`, its
`DocumentLine` rows and the `SalesInvoice` aggregate in the same transaction as
the payment and cash effects. Prices and taxes are resolved server-side from
the catalog. The payment-instrument surcharge (ADR-0016) and IGTF (ADR-0015)
belong to payment and cash lines; they are not added to the taxable base or to
`taxAmount`, and the sale debt is extinguished only through
`appliedDocumentAmount`. Receipt totals are derived from the persisted
document plus the payment lines, so surcharge and totals are never duplicated.

## Implications

- **Inventory**: only `RESALE` and `INPUT` use strict stock; `ELABORATED` uses
  soft stock and never writes negative balances; `SERVICE` never touches
  stock. Reversing a posted production entry creates explicit inverse
  movements, never an update of historical movements.
- **Cash**: unchanged payment destinations and session rules. Services are
  collected through the POS document, not through `ServiceBill`. Surcharge and
  IGTF stay in payment/cash lines with their own fields.
- **Documents**: mixed carts produce one sales document with one line per
  catalog item; service lines have no `warehouseId`. Production entries are
  internal documents and do not generate fiscal sales documents.
- **Taxes**: line tax is derived from the product tax snapshot on the server.
  Internal consumption is not a sale; a jurisdiction-specific tax treatment
  for consumption requires local review before being added. Surcharge and IGTF
  are outside the taxable base per ADR-0015 and ADR-0016.
- **Audit**: behavior changes, production entry transitions, document creation
  and payment effects are recorded with tenant and actor context.
- **Events**: `production.entry.posted` is written to the outbox in the same
  transaction as the stock movements. POS document events continue to follow
  the document-engine contract and are emitted after commit.

## Consequences

- Hardware, appliance and grocery tenants keep the existing purchase -> stock ->
  sale flow with no production UI.
- Bakeries, coffee shops and sublimation shops can issue raw materials and
  register finished batches without declaring per-unit recipes.
- Mixed carts (resale + elaborated + service) are one checkout, one invoice and
  one cash collection.
- POS quick-sale becomes the canonical invoice producer; the legacy draft POS
  flow is aligned separately.

## Alternatives rejected

- Exact BOM/recipes per finished unit: rejected because real consumption is
  variable and would push users to invent quantities.
- A separate `serviceId` on sale lines: rejected because the unified catalog
  keeps one identity per sellable item and avoids polymorphic cart lines.
- Using `ServiceBill` as the POS service source: rejected because it is a
  periodic billing/collection aggregate with no sales document.
- Trusting client-computed totals and a hardcoded 16% tax: rejected because
  mixed items may have different tax snapshots.

## Compliance

State machines only model transition legality; invariants live in aggregates,
side effects in use cases and transactions in repositories. Terminal states in
this ADR are explicitly justified. No new feature spec is created: the change
is born from a real client need during Alpha-1 and is documented by extending
existing specs.
