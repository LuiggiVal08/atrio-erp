# ADR-0022 — Country-Agnostic Fiscal Core Boundaries

**Status**: Accepted
**Date**: 2026-11-29
**Context**: Fiscal / Document engine / Venezuela and Colombia first slice

## Decision

Fiscal emission is a bounded capability separate from the commercial document
lifecycle. `Document` keeps `DocumentStatus` (`draft … paid/cancelled`). A new
`FiscalDocument` has its own status and a 1:1 relation to `Document`.

The canonical fiscal payload is a **frozen projection**, not a second source of
truth. A deterministic assembler builds it from `Document`, `DocumentLine`,
`SalesInvoice`, `InvoiceTaxDetail`, `WithholdingLine`, the tenant and the
recipient. `FiscalDocument` persists `canonicalPayload`, `canonicalHash`,
`schemaVersion`, `driverKey`, `idempotencyKey`, indexed result fields
(`fiscalNumber`, `cufe`, `controlNumber`, `qrPayload`), retry metadata and
driver-specific `metadata`. Later catalog, rate or partner changes never alter
an existing snapshot.

Variable or heavy driver output lives in `FiscalArtifact` (`kind`, `uri`,
`checksumSha256`, `content`, `metadata`), for example signed XML, DIAN response
payloads, printer responses and QR payloads. Polymorphic entity references and
JSONB-only storage are rejected: they lose foreign keys and indexed lookups.
`SalesInvoice.fiscalStatus`, `fiscalNumber`, `cufe`, `qrUrl` and `dianXml`
remain a compatibility read model; they are projectors, not writers.

Driver selection uses a composite key: country plus tenant modality. The
first-slice keys are `ve_imprenta`, `ve_maquina` and `co_dian`. Unconfigured
tenants fall back to the country default; an explicit key from another country
is rejected. Adding a country requires one mapping and one driver, never a
conditional in the core.

### Fiscal status (first slice)

```
DRAFT → SIGNING → SUBMITTED → AUTHORIZED
          ↘ FAILED ↗
```

`FAILED` is retryable (`FAILED → SIGNING`). `REJECTED`, `CONTINGENCY`,
`VOIDED` and every other terminal state are explicitly **out of scope**. They
require a separate ADR defining effects on inventory, cash registers,
documents, taxes, audit trail and domain events before any driver may use them.
The state machine only validates transition legality; business decisions stay
in use cases and drivers.

An external driver call is never made inside a database transaction. A submission
uses `idempotencyKey` with a unique constraint and optimistic status checks, then
writes status, artifacts and outbox events atomically. `fiscal.document.prepared`,
`fiscal.document.submitted`, `fiscal.document.authorized` and
`fiscal.document.failed` are published through the transactional outbox.

## Rationale

ADR-0003 requires the core to stay free of country legislation, while
ADR-0014 freezes fiscal data on transactional documents. Separating the fiscal
lifecycle from `DocumentStatus` prevents a printer outage or a DIAN rejection
from mutating commercial state. Typed tables preserve referential integrity and
make CUFE/number/status queries indexable; artifacts keep large and driver-owned
data out of hot columns.

## Consequences

### Positive
- Snapshots are immutable, reproducible and hash-verifiable.
- VE and CO drivers share one assembler, one state machine and one persistence model.
- Compatibility columns keep existing reads working during rollout.
- Retries and outbox events are auditable without dual writes.

### Negative
- An extra projection must stay in sync with `SalesInvoice` read-model columns.
- Real printer/DIAN adapters are not part of this slice; drivers depend on injected gateways.
- Terminal-state handling remains unavailable until its ADR is accepted.

## Verification

- Assembler is deterministic for equivalent numeric inputs and rejects schema drift.
- State machine rejects every transition not listed above.
- Resolver rejects cross-country driver keys and unsupported countries.
- Submission never calls a driver inside `$transaction`; outbox write and status change commit together.
