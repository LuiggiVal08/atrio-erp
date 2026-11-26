# Validación E2E del flujo operativo de Atrio ERP

Este documento responde una sola pregunta: **¿cómo comprobamos que el flujo operativo completo funciona de extremo a extremo?**

Bitácora de ejecución: [`flow-validation-log.md`](./flow-validation-log.md).

## Baseline

- Rama: `feat/purchasing-migration`, HEAD `48a41fa`.
- Working tree con 395 entradas locales (268 modificadas, 123 sin trackear, 4 borradas). La validación se hace sobre **ese árbol**, no sobre HEAD limpio.
- La implementación del flujo vive en gran parte en archivos sin commitear (sesiones de caja, producción, servicios, notificaciones, migraciones). No borrar.
- Candidatos de limpieza pendientes de decisión: `temp/` (imágenes sin referencias en código/specs) y archivos `*:Zone.Identifier` (metadatos de Windows). `apps/web/public/img/**` y `public/logos/logotipo.svg` **sí** se usan en `LandingPage.tsx`.

## Flujo y criterios de aceptación

### 1. Configuración base

1. El tenant define `baseCurrency` (contable/fiscal) y `referenceCurrency` (precios). Las monedas habilitadas se gestionan con `TenantCurrency`; la moneda base no puede desactivarse.
2. Las sucursales se crean con encargado y heredan monedas/referencia del tenant; permiten override (p. ej. `COP` o `BRL` en una sede fronteriza) y restricción de monedas aceptadas en taquilla.
3. Las tasas oficiales se registran por par y vigencia (`USD→VES`, `EUR→VES`, `COP→VES`, `BRL→VES`). "Al cambio" usa la tasa vigente al momento de la operación; `manualRate` exige `rateReason` y está prohibida en facturas de proveedor.
4. El catálogo `CashDenomination` tiene denominaciones activas, valor y orden por moneda en efectivo; alimenta las cuadrículas de conteo.

**Aceptación:** resolver moneda efectiva tenant → sucursal → operación; rechazar moneda desactivada y tasa manual sin motivo; el conteo ofrece solo denominaciones activas de la moneda correcta.

### 2. Cuentas, cajas y métodos de pago tipados

1. `BankAccount` y `Wallet` por moneda y sucursal/tesorería.
2. `CashRegister` por sucursal (1:N), con código, nombre, estado activo y monedas heredadas.
3. Métodos de pago con tipo `CASH` / `TRANSFER` / `CARD_POS` / `DIGITAL`, destino (gaveta, cuenta o billetera) y recargo configurado. Al cobrar/pagar se elige primero el tipo y solo se muestran métodos de ese tipo disponibles para la moneda/sucursal.

**Aceptación:** el filtro por tipo y moneda es excluyente; el recargo se calcula en servidor; un método sin destino válido no se puede usar.

### 3. Terceros y catálogo híbrido

1. `Partner` con roles (proveedor/cliente), datos fiscales, contacto y moneda habitual.
2. Productos/servicios con `barcode` (escaneo o asignación), `costPrice` que puede empezar en 0, `unitPrice` en la moneda de referencia/lista, impuesto calculado en servidor y `inventoryBehavior`:
   - `RESALE`: stock estricto, `blockOnNoStock`.
   - `INSUMO` (INPUT): entra por compra, sale por consumo, oculto en venta directa.
   - `ELABORADO`: stock soft, permite vender a 0.
   - `SERVICIO`: sin stock; se cobra y tributa en POS. Los servicios recibidos van al módulo de servicios/egresos.

**Aceptación:** escaneo encuentra el ítem; insumos no entran al carrito de venta; elaborados a 0 sí; el impuesto no se calcula en el cliente.

### 4. Compras, traslados y consumos

1. `PurchaseInvoice` con proveedor, almacén destino y líneas que actualizan stock y costo. Pago mixto: gaveta vinculada a sesión abierta con saldo suficiente, tesorería externa (`cashSessionId = null`), cuenta o billetera. IGTF sobre el monto pagado en divisa.
2. Traslados con compromiso/despacho/recepción trazables entre sedes o almacenes.
3. `ProductionEntry`: `CONSUMPTION` de insumos sin receta rígida; `OUTPUT` de elaborados por tanda con lote/referencia.

**Aceptación:** pago insuficiente en gaveta se rechaza; IGTF no entra a la base imponible; consumos y entradas son idempotentes y revierten atómicamente.

### 5. Jornada de caja y POS

1. `CashSession` → `OPEN`: máximo una sesión abierta por caja **y** por usuario; fondo inicial por moneda con desglose opcional.
2. POS: carrito mixto (`RESALE`, `ELABORADO`, `SERVICIO`), total en moneda de referencia de la sucursal y equivalente informativo con tasa oficial solo si difiere de la base. Servidor calcula subtotal, impuestos y recargos.
3. Cobro mixto y vuelto multimoneda: pagar `20 USD` una venta de `15 USD` y devolver vuelto en `VES` suma `+20 USD` y resta `-X VES` de la gaveta, validando saldo. IGTF se calcula sobre el pago en divisa, incluso si la factura está en otra divisa. `Document`, `DocumentLine`, `SalesInvoice`, líneas de pago y movimientos se persisten en la misma transacción.
4. Movimientos: `DROP`/`WITHDRAWAL`, `TOP_UP`/`DEPOSIT`, `PETTY_CASH_EXPENSE` con motivo y validación de saldo.
5. Cierre ciego: conteo por denominación **sin ver el saldo esperado**; comparar `countedAmount` vs `expectedAmount` (apertura + movimientos netos), aplicar `cash.closeTolerance`, exigir nota si excede y marcar para revisión. Detalle de sesión con 3 bloques: cabecera, efectivo físico por moneda con desglose, y resumen digital separado.

**Aceptación:** no se puede abrir segunda sesión; el vuelto nunca deja saldo negativo; diferencia = tolerancia cierra sin nota, diferencia > tolerancia la exige; el detalle separa efectivo de digital.

## Mapa de pruebas (verificado)

- API unidades: `currency-config.service.spec.ts`, `currency-rate.service.spec.ts`, `cash-session.service.spec.ts`, `payment-rate.service.spec.ts`, `payment-destination.service.spec.ts`, `payment-line.service.spec.ts`, `quick-sale.service.spec.ts`, `quick-sale-surcharge.spec.ts`, `purchase-invoice.service.spec.ts`, `purchasing-fiscal.service.spec.ts`, `production-entry.service.spec.ts`.
- API integración/migraciones: `tests/integration/business-partners/partner.repository.spec.ts`, `tests/migrations/hybrid-product-behaviors.spec.ts`, `tests/migrations/purchase-invoices.spec.ts`.
- Web unit: `tests/unit/pos/*`, `tests/unit/cash/*`, `tests/unit/shared/currency.spec.ts`, `tests/unit/purchases/*`.
- Web E2E (Playwright, `testDir: ./tests/usability`): `full-user-onboarding-sale.spec.ts`, `hybrid-product-flow.spec.ts`, `purchase-receipt.spec.ts`, `keyboard/*`. Config en `apps/web/playwright.config.ts` (chromium, baseURL `http://localhost:5173`, webServer `npm run dev`, sin `storageState`: auth se siembra por `addInitScript`/UI login).

### Lagunas a cubrir si bloquean el flujo

1. RESUELTO: IGTF en POS cubierto en `quick-sale.service.spec.ts`.
2. RESUELTO: `changeCurrency` se reenvía en `apps/api/src/modules/pos/infrastructure/pos.controller.ts:78`.
3. RESUELTO: `cash-denomination.service.ts` tiene spec dedicada; `submitCounts` cubierto en `cash-session.service.spec.ts`.
4. RESUELTO: concurrencia de sesión y tolerancia exacta cubiertas en `cash-session.service.spec.ts`.
5. Wallet y métodos de pago sin spec de servicio; recargo no se verifica hasta totales del documento.
6. Servicios auxiliares no instalados: `crapper`, `dryer`, `mutator` (se sustituye por cobertura Jest + revisión, y se registra la limitación).

## Comandos

```bash
# API
cd apps/api && npm run typecheck && npm test && npm run test:all && npm run test:migrations

# Web
cd apps/web && npm run typecheck && npx vitest --run && npm run build

# Playwright (capa mocks y capa API real)
cd apps/web && npx playwright test tests/usability --retries=0 --reporter=list
```

## Gates

1. Documento + memoria persistentes y enlazados.
2. Test rojo por cada bloqueante, verificado antes del fix.
3. Código revisado: solo bloqueantes corregidos; el resto va a deuda.
4. Typecheck, tests y build en verde.
5. Playwright automatizado (mocks + API real) y sesión manual con screenshots.
6. Log completo y reporte final; sin commits sin autorización explícita.

## Estado final (2026-11-24)

- API: 175 suites / 1171 tests en verde (unit + contract ejecutados dentro del contenedor), typecheck y build OK.
- Web: typecheck y build OK; Playwright 66/66 en verde (mocks + API real). Queda 1 fallo unitario ajeno al flujo en permisos de empleados (`Ventas`).
- Migraciones: 72/73; el fallo restante es de ruta `/specs` no montada dentro del contenedor.
- Exitoso el flujo completo de usuario desde UI y API: altas de marca/categoría/cuenta/método/caja/producto, stock, venta POS con el nuevo método, cierre y verificación de inventario.
- Exitoso el flujo híbrido: producción, POS mixto, persistencia fiscal y bloqueo de insumos.
- Evidencia visual en `docs/evidence/` (10 screenshots generados con Playwright contra API real).
- Decisiones del usuario: conservar `temp/` y `*:Zone.Identifier`; no commitear. Sin pendientes de ejecución.
