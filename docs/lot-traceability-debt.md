# Lot traceability debt

Status: 2026-11-28

## Shipped
- Purchase receipts create one tracked `StockLot` per received line.
- Lot provenance snapshots supplier, purchase order, line, operation, unit cost, currency, conversion factor and received quantity in the purchase unit.
- Optional lot number, serial number and expiration date can be entered in the goods receipt UI.
- Generated lot number `RECV-<operationId>-<lineId>` is used when no lot number is supplied.
- Stock and lot quantities are stored in the product base unit; receipts convert net purchase quantity with `conversionFactor` (ADR-0021).
- FEFO POS consumption is an accepted default policy (ADR-0021).
- Stock-lot list/detail API supports tenant-scoped filters, FEFO ordering, provenance and recent movements.
- Inventory stock view exposes lot list, expiration status, provenance and lot movements.
- Transfers copy source lot provenance to the destination lot.
- Purchase and sales returns can carry lot number, serial and expiration date; stock movements consume the identified lot.

## Open
- Lot-specific costing: `costPrice` still uses weighted average across warehouses; lot `unitCost` is informational until a costing ADR defines consumption valuation.
- Sale-by-specific-lot UI and manual lot allocation are not exposed.
- Lot states (quarantine/expired/blocked) are derived, not persisted; no terminal state was added.
- Lot number uniqueness is global per product+warehouse; generated receipts cannot collide, but manual reuse accumulates into the first lot's provenance.
- Cost over base unit assumes the historical base-unit CPP is correct; no migration recalculates legacy balances.
