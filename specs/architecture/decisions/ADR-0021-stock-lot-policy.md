# ADR-0021 — Stock Lot Selection, Valuation and Unit Basis

**Status**: Accepted
**Date**: 2026-11-28
**Context**: Inventory / Purchase receipts / POS

## Decision

Stock and `StockLot` quantities are stored in the product base unit of measure.
A purchase line quantity is expressed in the purchase unit and is converted to
base units before it is posted to stock:

```
baseQuantity = netReceivedPurchaseQuantity * conversionFactor
baseUnitCost = purchaseUnitCost / conversionFactor
```

`conversionFactor` must be positive. `StockLot.receivedQuantity` keeps the
original purchase-unit quantity for audit; `conversionFactor` and `unitCost`
snapshot the purchase basis. `StockLot.quantity` is always a base-unit balance.

### Lot selection

POS sales consume tracked stock using FEFO:

1. select lots with positive quantity for the tenant, product and warehouse;
2. order by expiration date, then creation time;
3. decrement the earliest expiring lots first;
4. reject the sale if concurrent updates prevent allocating the required
   quantity from tracked lots.

This ADR accepts the existing FEFO implementation as the default policy. Manual
sale-by-specific-lot allocation remains a separate UI capability and does not
change this default.

### Valuation

`Product.costPrice` remains the weighted-average cost in the base unit. Lot
`unitCost` is provenance and may be displayed for audit. No lot-specific
consumption valuation is introduced here; changing the cost of goods sold to a
lot-specific rule requires a separate ADR covering accounting, documents,
audit and events.

### Transfers and returns

A transfer moves lot identity and provenance: dispatch snapshots the source lot
identity, and receipt copies the source lot purchase provenance into the
destination lot. Purchase and sales returns may carry `lotNumber`,
`serialNumber` and `expirationDate`; the stock movement consumes the identified
lot instead of an anonymous balance.

Lot expiration states shown in the UI (`ACTIVE`, `EXPIRING`, `EXPIRED`,
`NO_EXPIRATION`) are derived from expiration date and horizon. They are not
persisted statuses and do not create terminal lot states.

## Rationale

Purchase receipts already converted unit cost to the base unit before updating
CPP. Posting the purchase-unit quantity to stock and lots mixed two unit bases
and made stock balances inconsistent with costing. FEFO is the only automatic
allocation rule implemented and tested; documenting it prevents ad-hoc sale
selection from changing stock valuation semantics.

## Consequences

### Positive
- Stock, lots and costing share one unit basis.
- Lot provenance remains auditable in the original purchase unit.
- FEFO behavior is explicit and ADR-backed.
- Transfers and returns preserve lot identity across movements.

### Negative
- Existing integrations that posted purchase-unit quantities to stock must move
  to base-unit quantities.
- Lot-level accounting valuation remains deferred.
- Manual lot selection is still not exposed outside inventory/POS internals.

## Alternatives considered

- **Keep purchase-unit stock quantities**: rejected; inconsistent with CPP and
  `flujo-maestro.md`.
- **Lot-specific FIFO/LIFO costing now**: rejected; accounting impact requires a
  separate ADR.
- **Persist lot states**: rejected; derived status is sufficient and avoids new
  terminal states.
