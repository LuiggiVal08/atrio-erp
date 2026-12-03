# ADR-0019 — Reference-currency pricing with base-currency invoices

**Status**: Accepted
**Date**: 2026-11-25
**Context**: Localization / Catalog / Inventory / POS / Fiscal documents

## Question

When a tenant quotes prices in a foreign reference currency, which currency owns
the master price and which currency must the fiscal invoice use?

## Decision

The tenant `baseCurrency` is the official currency for accounting and fiscal
documents. All posted `Document`, `SalesOrder`, `SalesInvoice`, tax bases and
base amounts are denominated in `baseCurrency`.

The effective `referenceCurrency` — tenant-level or branch-level
`pricing.currency` — is the quote currency: `USD`, `EUR`, `COP`, `BRL` or any
enabled currency. `Product.unitPrice`, `Product.costPrice`,
`ProductCostHistory.unitCost`, `ProductSupplier.unitCost` and
`ProductSupplier.lastCost` are stored in that quote currency. When the quote
currency equals `baseCurrency`, they are simply base-currency amounts.

The UI shows the quote amount as the primary price. It shows an equivalent in
`baseCurrency` only when the two currencies differ. The quote amount is stable:
a rate change recalculates the base equivalent, not the stored price.

At sale time the API converts quote unit prices to `baseCurrency` with the
registered quote-to-base rate and freezes that rate on the document and payment
lines. Payments may be tendered in any enabled currency; debt extinction, IGTF
and change follow ADR-0015. `Document.currency`, `SalesOrder.currency` and
`SalesInvoice.currency` are always `baseCurrency`.

ADR-0018 remains valid for genuine base-currency re-denomination. It must not be
used to convert reference-denominated catalog prices into the base currency.
The 2026-11-25 demo normalization from `USD` to `VES` is reversed with the
inverse rate and a compensating audit row.

## Consequences

- Venezuela: the cashier sees `USD 8.50` with `≈ Bs. 7.841,79`; the invoice is
  posted in `VES` at the rate used for that sale.
- Colombia with `COP` as base and reference shows one currency and no equivalent.
- Changing an exchange rate never rewrites master prices.
- Historical documents and cash movements keep their frozen rate and amounts.
- Catalog, POS search, checkout and receipt must all use the same effective
  reference currency from `resolveReferenceCurrency`.
