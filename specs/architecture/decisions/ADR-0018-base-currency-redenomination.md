# ADR-0018 — Base currency re-denomination

**Status**: Accepted — pricing semantics superseded by ADR-0019
**Date**: 2026-11-24
**Context**: Localization / Catalog / Inventory / POS / Audit

## Question

What happens to stored monetary values when a tenant changes its base currency?

## Decision

Master-data amounts that have no currency column are denominated in the tenant
base currency. Changing the base currency is therefore a re-denomination, not a
label swap. The API must resolve a rate from the old base to the new base, show
a preview, and convert those master amounts in one transaction.

The rate is resolved in this order:

1. a direct `oldBase -> newBase` rate registered in `currency_rates`;
2. the inverse of a registered `newBase -> oldBase` rate;
3. a cross rate through a pivot currency, normally the reference currency
   effective before the change: `oldToNew = oldToPivot / newToPivot`.

Only rates no older than seven days are accepted. If no rate can be resolved,
the change is rejected with a message pointing to the currency-rate screen.

A reference currency inherited from the base is stored as `null`. When the
operator wants a single-currency setup, the conversion still uses the previous
reference as pivot; clearing the reference is a separate action shown in the
confirmation dialog.

Re-denominated master data:

- `Product.unitPrice`
- `Product.costPrice`
- `ProductCostHistory.unitCost`
- `ProductSupplier.unitCost`
- `ProductSupplier.lastCost`

Not re-denominated:

- documents, payment lines, cash movements and balances, which already freeze
  `currency`, `currencyRateId`, `exchangeRate` and `baseAmount`;
- `PriceListItem.unitPrice`, because `PriceList.currency` is explicit;
- fixed `LocalizationTax.rate`, which requires jurisdiction review;
- `ProductionEntryLine.unitCost`, which belongs to an internal document;
- HR salary fields, which are handled in a later slice.

Every change writes a `CurrencyBaseChange` audit row with the old and new base,
pivot, effective rate, all rate usages and per-table affected counts. The client
must send `expectedBase` and an explicit confirmation; a stale `expectedBase`
produces a conflict so the conversion cannot be applied twice.

## Consequences

- Catalog prices keep their economic value across a base-currency change.
- Historical documents remain immutable and auditable per ADR-0015.
- POS conversion from base to reference keeps working until the reference is
  explicitly cleared; afterwards POS shows the new base directly.
- `COP` uses two decimal digits, matching the values operators enter in product
  forms and preserving amounts such as `8.50` and `5.10`.
