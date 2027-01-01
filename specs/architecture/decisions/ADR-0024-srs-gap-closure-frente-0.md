# ADR-0024 — SRS Gap Closure (Frente 0): decisiones bloqueantes

**Status**: Proposed (pending review)  
**Date**: 2026-07-08  
**Context**: SRS §2–§6 gap closure (`specs/005-srs-gap-closure/plan.md`), base `e5e903708`  
**Depends on**: ADR-0010 (Identity Permanence), ADR-0007 (Transaction Boundaries and Events)

## Contexto

La auditoría SRS-vs-código (2026-07-08, evidencia en código) identificó brechas estructurales que no deben implementarse sin decisión previa porque afectan invariantes, migraciones y contratos: frontera organizacional (`companyId`), trazabilidad documental (`sourceDocumentId`), mapeo de estados SRS §4, política de borrado y control de crédito cliente.

Este ADR fija decisiones mínimas seguras para desbloquear los frentes 1-10. No implementa código.

## Decisión

### D1. Frontera organizacional: NO `companyId` en Fase SRS-closure

- **Decisión:** mantener `Tenant` como frontera de aislamiento y ownership de datos. No introducir `companyId` en entidades operativas en este ciclo.
- **Razón (código):** `Tenant` ya contiene identidad legal (`legalName`, `taxId`, `country`, `baseCurrency`, `settings`, `fiscalDriverKey`) (`apps/api/prisma/schema.prisma:622-700`). `Branch` y `Warehouse` ya modelan operación/sucursal (`:1104-1134`, `:1051-1063`). No hay `companyId` en schema/código.
- **Implicación SRS RF-CORE-01:** cubrir “multi-empresa” como evolución explícita posterior (ADR nuevo) solo si negocio lo exige; mientras tanto mapear empresa=tenant y sucursal=branch.
- **Regla:** cualquier FK organizacional nueva debe justificar por qué `tenantId` + `branchId` no alcanza. Prohibido duplicar frontera tenant con `companyId` nullable “por si acaso”.

### D2. Trazabilidad documental: reutilizar campos existentes, normalizar enlaces

- **Decisión:** no crear `sourceDocumentId` genérico ciego. Usar/normalizar enlaces existentes:
  - `Document.originalDocumentId` + `Document.counterDocumentType` para nota crédito/débito/reverso (`schema.prisma:303-355`, enum `CounterDocumentType`).
  - `Document.sourceOrderId` / `SalesInvoice.salesOrderId` / `PurchaseInvoice.purchaseOrderId` para enlace pedido→factura.
  - `DocumentEvent` como auditoría de transición (`schema.prisma:427-446`).
- **Brecha a cerrar en Frente 6:** agregar enlaces explícitos faltantes solo donde el flujo SRS lo requiera (p. ej. despacho/nota entrega/factura parcial agrupada), con FK/índice y constraint de mismo `tenantId`; preferir `sourceDocumentId` tipado por contexto o tabla de enlaces documentales si aparecen >1 relación por documento.
- **Invariante:** toda transición que genera documento compensatorio/derivado debe registrar origen y tipo en la misma transacción.

### D3. Estados SRS §4: mapeo canónico + adaptador backward-compatible

- **Decisión:** adoptar un mapeo canónico SRS y migrar por adaptador (sin romper estados persistidos).

Mapa inicial (Frente 6 implementa):

| SRS §4 | `DocumentStatus` actual | Acción |
|---|---|---|
| DRAFT | `draft` | mantener |
| PENDING_APPROVAL | `pending_approval` | mantener |
| CONFIRMED/OPEN | `approved` (+ `pending_fiscal` contextual) | mapear `approved` = confirmado/open; evaluar alias explícito en dominio |
| PARTIALLY_FULFILLED / PARTIALLY_PAID | (no existe) | agregar estados/flags por tipo de documento (no sobrecargar un único status global) |
| COMPLETED / PAID | `delivered`/`paid`/`posted` (según flujo) | normalizar por tipo: fulfillment vs payment |
| CANCELLED / VOIDED | `cancelled` | separar `voided` (sin impacto posterior) de `cancelled` compensado cuando aplique |

- **Máquinas existentes:** `document-state-machine.ts` (default), `purchase-order-state-machine.ts`, `purchase-invoice-state-machine.ts`, `sales-order-status.ts` (sales usa DRAFT/PENDING_PAYMENT/PAID/COMPLETED/CANCELLED; no calza SRS).
- **Regla:** no introducir transición nueva en código sin tabla de mapeo + test de transición + migración de datos/compatibilidad.

### D4. Política de borrado (refuerza Regla 6.1 SRS)

- **Decisión:** clasificar entidades y forzar política.

| Clase | Política | Ejemplos |
|---|---|---|
| Transaccional/auditable | **Prohibido DELETE físico**; anular/compensar/soft-delete solo si no rompe historial | Document, DocumentLine, SalesOrder/Invoice/Return, PurchaseOrder/Invoice/Return, StockMovement, Cash/Bank/Wallet movements, PaymentLine, FiscalDocument, Receivable |
| Configuración/referencia | DELETE físico permitido con constraints y auditoría | ReportDefinition/DashboardWidget (hoy deleteMany), catálogos de config no transaccional |
| Asociación derivada | DELETE físico solo dentro de transacción de reemplazo controlado | PartnerCategory/Brand replacement, line taxes recalculadas |
| Idempotencia/operación técnica | DELETE por retención/TTL | OperationIdempotency cleanup |

- **Evidencia actual:** soft delete en Partner/User/Document/etc.; hard delete en reports, operation idempotency, taxes de líneas en tx, partner category/brand replace (`prisma-partner.repository.ts:234-285`, `prisma-reports.repository.ts:41-109`, `operation-idempotency.service.ts:73`).
- **Regla:** todo `deleteMany/delete` nuevo requiere justificar clase en PR; transaccionales deben usar transición de estado.

### D5. Crédito cliente (RF-PAR-03 / RF-SAL-02)

- **Decisión:** modelar crédito en `Partner` (no en `Client` legacy) como fuente canónica, con campos mínimos:
  - `creditLimitAmount` (Decimal, nullable = sin límite)
  - `creditLimitCurrency` (moneda del límite)
  - `paymentTerms` (ya existe)
  - `defaultCurrency` (ya existe)
  - `creditBlocked` / `creditBlockReason` / `creditBlockedAt` (o estado derivado por política)
- **Evaluación:** en confirmación de pedido/factura/checkout (sales/POS) validar: saldo vencido/CxC abierta (`Receivable.balance/status/dueDate`) + monto operación <= cupo disponible. Requiere transacción y punto único de dominio (servicio/policy).
- **Evidencia actual:** `Partner` tiene `paymentTerms/defaultCurrency` pero no límite; `Client` no tiene términos; no hay validación de cupo/mora (`schema.prisma:3070-3117,1262-1288`; grep creditLimit=0).
- **Dependencia:** Frente 2 (idempotencia/concurrencia) y Frente 6 (estados confirmación).

## Consecuencias

- Positivas: evita migración destructiva de frontera tenant; reutiliza trazabilidad ya existente; habilita implementación incremental por frente.
- Negativas/costos: SRS “multi-empresa” queda diferido (requiere ADR futuro); estados requieren capa de compatibilidad; crédito requiere diseño de cálculo de cupo y reglas de mora.

## Plan de ejecución (siguiente)

1. Frente 1 (RNF-03 decimal) — mecánico, sin romper decisiones D1-D5.
2. Frente 2 (idempotencia/concurrencia) — base para D5/D3.
3. Frente 6 (estados + trazabilidad) — implementa D2/D3.
4. Frente 4 (crédito Partner) — implementa D5.
5. Frente 3/5/7/8/9/10/11 según plan.

## No-go

- No agregar `companyId` sin ADR aprobado.
- No agregar `delete` físico a entidades transaccionales.
- No cambiar enums de estado persistidos sin mapeo backward-compatible y tests.
