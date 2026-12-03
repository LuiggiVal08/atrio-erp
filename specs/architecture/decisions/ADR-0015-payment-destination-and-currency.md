# ADR-0015 — Payment Destination, Currency Ownership and Mixed Multi-Currency Payments

**Status**: Accepted
**Date**: 2026-11-20
**Context**: Cash & Payments / POS / Localization / Purchasing

## Question

Where does the currency of a payment live, and where does the money physically land, when one obligation is settled with several instruments in several currencies?

## Decision

### 1. Currency ownership

Currency is **not an attribute of the payment method**. A single `PaymentMethod` named `Efectivo` is valid for VES, USD, EUR, COP or any other currency.

Currency lives in:

- the destination that holds the money: `CashRegister` (physical drawers, one sub-balance per currency), `BankAccount` (one currency per bank statement) or `Wallet` (one currency per platform balance);
- every payment line, as the currency in which the money actually moved.

`PaymentMethod.currency` is deprecated: it stays in the database only for backwards compatibility, is no longer written by the API or the web forms, and must not be used for validation or conversion.

### 2. Destination types

A payment method declares the **kind** of destination it can use; the concrete destination is chosen when the payment is recorded, not when the method is created.

| `destinationType` | Concrete destination | Examples | What is configured when creating the method |
| --- | --- | --- | --- |
| `CASH_DRAWER` | open `CashRegister` / `PosSession` | Efectivo | Name, type, commission. No bank, no wallet, no fixed currency. |
| `BANK_ACCOUNT` | `BankAccount` | Pago Móvil, Punto de Venta, Transferencia | Name, type, commission, `BANK_ACCOUNT`. No specific bank. |
| `WALLET` | `Wallet` | PayPal, Zelle, Zinli | Name, type, commission, `WALLET`. No specific wallet. |

There is exactly one `Efectivo` method per tenant. `Pago Móvil` is not duplicated as "Pago Móvil BDV" and "Pago Móvil Banesco": the method is created once and the account (BDV VES, Banesco VES, Banesco USD) is selected per payment line.

A `Wallet` is a separate entity from `BankAccount` because its balance is a platform statement, not a bank statement, and its reconciliation rules differ. Both are destinations with one currency each.

### 3. Payment lines

A multi-payment is a set of payment lines attached to one obligation. Each line stores, independently:

- `paymentMethodId` (or the legacy `paymentMethod` string during migration);
- `destinationType` + `destinationId` resolved at payment time;
- `currency` + `amount`: the real money movement (e.g. `545.00 VES`);
- `currencyRateId` + `exchangeRate`: the registered rate used, frozen on the line;
- `baseAmount`: the amount converted to the tenant base currency;
- `appliedDocumentAmount`: the part of the obligation covered by the line (e.g. `10.00 USD` of a `50.00 USD` invoice).

`baseAmount` and `appliedDocumentAmount` are different fields: the first is accounting translation, the second is debt extinction. They are only numerically equal when the obligation is denominated in the tenant base currency.

### 4. Exchange rate

The rate is taken from `currency_rates` (tenant, `from`, `to`, date), resolved **server-side** and frozen into the payment line. The UI autofills it from that table. A cashier may override it only by supplying `rateReason`; without a registered rate, or with an unjustified override, the payment line is rejected. A rate is never reconstructed later: historical amounts are immutable.

### 5. Cash closing

The close of a `PosSession` reports, without mixing them:

- physical cash per currency (`CASH_DRAWER`), counted by denomination where applicable;
- digital inflow/outflow per currency, broken down by method and by concrete `BankAccount` / `Wallet`;
- an optional consolidated equivalent using the rate frozen on each line.

Cash reconciliation uses only physical cash. Digital totals are informative but still per currency and per destination.

## Consequences

- No duplicate methods by currency or by bank.
- A bank or wallet payment must create its corresponding account movement; recording it only as a `CashMovement` is a compliance gap.
- `CashRegister.balance` and session closing need per-currency sub-balances; a single VES balance cannot represent a multi-currency drawer.
- Every payment line needs a valid destination compatible with its method and with the line currency.
- Existing rows with legacy `VED` currency are normalized to `VES` (migration `20261119000100_normalize_currency_ves`).

## Alternatives considered

- **Currency on `PaymentMethod`** (current schema/UI): forces duplicate methods and cannot represent one method receiving several currencies. Rejected.
- **`BankAccount` with `accountType = WALLET`**: avoids a table but conflates bank statements with platform balances. Rejected.
- **Single `FinancialAccount` with a discriminator**: equivalent but larger refactor of existing bank code. Deferred.

## Compliance matrix (2026-11-20 — implemented)

| Rule | Current state | Evidence |
| --- | --- | --- |
| Currency not on `PaymentMethod` | ✅ Column kept only for legacy rows; no API/UI writes it | `apps/api/src/modules/cash-payments/infrastructure/dto/cash-payments.dto.ts`, `apps/api/src/modules/cash-payments/infrastructure/prisma-cash-payments.repository.ts`, `apps/web/src/modules/cash/views/PaymentMethodListView.tsx` |
| `destinationType` / `destinationId` per line | ✅ Stored on `CashMovement` and resolved server-side | `apps/api/prisma/schema.prisma`, `apps/api/src/modules/cash-payments/application/payment-destination.service.ts`, `apps/api/src/modules/pos/application/quick-sale.service.ts` |
| `Wallet` entity | ✅ `Wallet` + `WalletMovement` with migration | `apps/api/prisma/schema.prisma`, `apps/api/prisma/migrations/20261120000100_payment_destination_and_wallets/migration.sql` |
| Destination chosen at payment time | ✅ POS selects concrete bank account / wallet per line | `apps/web/src/modules/pos/panels/PaymentPanel.tsx`, `apps/api/src/modules/cash-payments/application/payment-destination.service.ts` |
| Bank payments create bank movements | ✅ `BankMovement` per `BANK_ACCOUNT` line | `apps/api/src/modules/pos/application/quick-sale.service.ts` |
| Wallet payments create wallet movements | ✅ `WalletMovement` per `WALLET` line | `apps/api/src/modules/pos/application/quick-sale.service.ts` |
| Mixed method + mixed currency in one checkout | ✅ Supported | `apps/api/src/modules/pos/application/quick-sale.service.ts`, `apps/web/src/modules/pos/panels/PaymentPanel.tsx` |
| Rate from `currency_rates`, frozen per line | ✅ Server resolves/freeze, UI autofills, override requires reason | `apps/api/src/modules/cash-payments/application/payment-rate.service.ts`, `apps/web/src/modules/pos/panels/PaymentPanel.tsx` |
| `appliedDocumentAmount` distinct from `baseAmount` | ✅ Both stored; coverage uses `appliedDocumentAmount` | `apps/api/prisma/schema.prisma`, `apps/api/src/modules/pos/application/quick-sale.service.ts` |
| Physical cash per currency | ✅ Detail/close aggregation separated | `apps/api/src/modules/cash-payments/application/cash-register.service.ts`, `apps/web/src/modules/cash/components/AuditFormView.tsx` |
| Digital per currency and destination | ✅ `digitalByCurrency` + per-method payments with base amount | `apps/api/src/modules/cash-payments/application/cash-register.service.ts`, `apps/web/src/modules/cash/views/CashAuditView.tsx` |
| Complete close totals | ✅ No `take: 100` limit | `apps/api/src/modules/cash-payments/application/cash-register.service.ts` |
| Change reduces the physical drawer | ✅ Net cash increment and `out` movement | `apps/api/src/modules/pos/application/quick-sale.service.ts` |
| Per-currency drawer balance persisted | ⚠️ Aggregation is per currency, but `CashRegister.balance` remains a single VES number | `apps/api/prisma/schema.prisma` (`CashRegister.balance`) |
