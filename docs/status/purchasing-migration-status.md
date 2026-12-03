# Purchasing Migration — Estado de Ejecución

Leyenda: `[ ]` Pendiente · `[~]` En Progreso · `[x]` Completado

## Fase -1 — Baseline
- [x] Crear este tracker y commitear cambios preexistentes por dominio
- [x] Verificar baseline (typecheck/tests): API 131 suites/922 tests, Web 75 archivos/361 tests
- [x] Crear rama `feat/purchasing-migration`

## Fase 0 — Saneamiento
- [x] `VED` → `VES` global (defaults Prisma/seed, helpers API/Web, normalización en servicios/UI y migración de datos)
- [x] Unificar contrato de cambio de estado (`PATCH /orders/:id/status` → `transitionStatus`)
- [x] Validar rangos de `taxRate` / `discountRate` y moneda en DTO
- [x] Endurecer Zod en `apps/web/src/shared/validation/purchase-order.ts`

## Fase 0.5 — Refactorización de modelos duplicados (gate bloqueante)
- [x] Definir `IPurchasingRepository` única y un solo token DI (`PURCHASING_REPOSITORY`)
- [x] Eliminar ruta V2 (`PurchasingOrder` / `GoodsReceipt` / controller / DTO / repo) y sus tablas
- [x] Migrar `Vendor` a `Partner` (validado: `PartnerRole.SUPPLIER` + adaptadores de compatibilidad)
- [x] Agregar `created_by_id` / `updated_by_id` a `purchase_orders` y `purchase_returns`
- [x] Conservar `FOR UPDATE` + compare-and-increment + `operationId` en recepciones legacy
- [x] Tests de contrato del repositorio canónico (`tests/contract/purchasing/repository-contract.spec.ts`)

## Fase 1 — Cabecera y moneda
- [x] Columnas de tasa congelada (`exchange_rate`, `official_rate`, `rate_variance_pct`, `rate_source`, `rate_frozen_at`, `rate_reason`)
- [x] `AuditAction.RATE_EXCEPTION` + log AUDIT en la misma transacción de la orden
- [x] Validación de tasa oficial vs. manual con umbral por tenant (`purchasing.rateVarianceThresholdPct`)
- [x] UI de cabecera con moneda/tasa y badge de desvío fiscal

## Fase 2 — Líneas fiscales
- [x] `purchase_order_line_taxes` 1:N, UoM, descuento, nota
- [x] Motores fiscales VE/CO/ES/MX/AR/CL y retenciones
- [x] Líneas dentro de `useForm`/`useStore` (TanStack Form + Zod)
- [x] Feedback de SKU duplicado y totales derivados
- [x] Tests decimales/impuestos

## Fase 3 — Recepción y tránsito
- [x] CPP ponderado en la misma transacción
- [x] Outbox transaccional
- [x] Lock ordenado OC → líneas → stock y test de concurrencia
- [x] Recepción parcial / en tránsito / mermas
- [x] Stepper en detalle

## Post-F3 — Review de orden de compra
- [x] Auditar create form, DTO/schema, i18n y formatters
- [x] Aplicar correcciones de bugs, cabecera, líneas/catálogo, totales y acciones
- [x] Verificar gates y commitear por dominio

## Fase 4 — Factura de compra / CXP
- [x] `purchase_invoices` + líneas con auditoría
- [x] Three-way match, crédito fiscal, retenciones
- [x] `INVOICED` / `CLOSED`

## Checklist P0/P1 — Migración de compras
- [x] P0.1 Normalización global `VED` → `VES` (Fase 0)
- [x] P0.2 `taxRate` canónico derivado de `taxes[].percentage` con IGTF excluido del campo
- [x] P0.3 Persistencia de impuestos por línea cuando la OC nace desde documento preexistente
- [x] P0.4 Guía de recepción en DTO, modal y metadata del evento
- [x] P1.1 `tax_regime` estructurado en Partner/Vendor y consumido por el motor fiscal
- [x] P1.2 UI de cabecera de OC para moneda/tasa/impuestos
- [x] P1.3 IGTF en pago con `paymentMethod` y ajuste de ADR-0014

## Checklist P2 — Consolidación posterior
- [x] P2.1 Eliminar handler V2 huérfano (`purchasing.receiving.completed`) y contrato API obsoleto de `GoodsReceipt`
- [ ] P2.2 Unificar motores fiscales de compras/ventas bajo estrategia por país sin lógica legal en el core
- [ ] P2.3 Definir dominio de cuentas contables / asientos (requiere ADR)
- [x] P2.4 Adaptadores bancarios para pago de facturas de compra (IGTF/`paymentMethod`, idempotencia)

## Fase 5 — Requisiciones (diferible)
- [ ] `purchase_requisitions` con aprobación
- [ ] Origen desde `ReorderPoint`
