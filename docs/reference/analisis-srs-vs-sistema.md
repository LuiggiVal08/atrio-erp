# Análisis de cumplimiento: Atrio ERP vs. SRS de referencia

**Fecha:** 2026-12-03
**Objeto de evaluación:** el sistema implementado (código de `apps/api`, `apps/web` y `packages/`), contrastado contra `docs/SRS.md`.
**Método:** revisión del modelo de datos (`apps/api/prisma/schema.prisma`, 120 modelos), de los módulos de dominio/aplicación/infraestructura, de las máquinas de estado, de los servicios de aplicación y de las rutas HTTP. **No se evaluaron documentos de especificación, planes ni tickets**; solo lo que existe en ejecución.
**Fuera de alcance:** calidad de UI, cobertura de tests y documentación de producto.

---

## Leyenda

| Símbolo | Significado |
|---|---|
| ✅ | Implementado y alineado con el SRS |
| 🟡 | Implementado parcialmente (existe la base, falta parte del requisito) |
| ❌ | Ausente |
| ➕ | Excede el SRS (capacidad no pedida o más profunda) |

---

## 1. Resumen ejecutivo

Atrio ERP **no es una implementación literal del SRS**. Es un ERP operativo de **retail/POS con foco Venezuela–Colombia**, construido por vertical slices y con un modelo de datos que evolucionó en dos oleadas:

1. **Oleada "documento genérico + POS"**, que usa `Document`/`DocumentLine` con `Decimal` y máquinas de estado, y es la que realmente opera la venta.
2. **Oleada "módulos de negocio específicos"** (`SalesOrder`, `SalesInvoice`, `PurchaseOrder`, `PurchaseInvoice`, caja, bancos, wallets), con mucha funcionalidad pero con **tipos monetarios `Float`** en varias tablas.

El sistema cubre con solidez la **operación diaria** (inventario multi-almacén, recepción de compras, three-way matching, caja/tesorería multimoneda, POS, devoluciones, fiscal VE/CO) y en varias áreas **excede** al SRS (IGTF, cierre ciego de caja, denominaciones, comisiones, nómina, producción, empleo). Sin embargo, **le faltan capacidades estructurales que el SRS considera principios**: contabilidad por movimientos (libro mayor), tercero unificado con rol de empleado, límites de crédito/aprobación, campos personalizados, requisiciones/cotizaciones, costos landed, conciliación bancaria, valuación FIFO y precisión decimal uniforme.

**Veredicto global:** 🟡 **Parcial**. La capa operativa es madura y en varios frentes superior al SRS; la capa "ERP de gestión/contabilidad" está incompleta respecto del plano maestro.

---

## 2. Correspondencia general de módulos

| SRS | Módulo en el sistema | Estado |
|---|---|---|
| 3.1 CORE (multi-tenant, seguridad) | `modules/tenant`, `modules/auth`, `modules/rbac`, `modules/organization`, middleware/guards | 🟡 orientado a tenant+sucursal, sin capa "empresa" |
| 3.2 PARTNERS | `core/business-partners` + `modules/client-vendor` (legacy) | 🟡 tercero unificado sin rol empleado ni riesgo |
| 3.3 CATALOG | `modules/inventory` (productos, precios), `modules/purchasing` (precios proveedor) | ✅ mayormente; UoM y bundles parciales |
| 3.4 INVENTORY | `modules/inventory`, `modules/production` | 🟡 falta FIFO y conteo cíclico formal |
| 3.5 PURCHASING | `modules/purchasing` | 🟡 falta requisición/cotización y landed cost |
| 3.6 SALES | `modules/sales`, `modules/pos` | 🟡 flujo simplificado; sin oportunidad/cotización/entrega/reserva |
| 3.7 FINANCE | `modules/cash-payments`, `modules/localization`, `modules/purchasing` (AP) | 🟡 falta conciliación y aging AR/AP formal |
| 3.8 FISCAL | `modules/fiscal`, `packages/core-accounting`, `packages/l10n_ve`, `packages/l10n_co` | ✅/➕ fuerte en VE/CO; estados fiscales incompletos |

---

## 3. Principios arquitectónicos (Sección 2 del SRS)

### 3.1 Aislamiento multi-tenant / multi-empresa / multi-sucursal

- **Tenant:** ✅ prácticamente todas las tablas operativas llevan `tenantId` y hay `TenantScopeMiddleware` (`apps/api/src/common/middleware/tenant-scope.middleware.ts`), `TenantAccessGuard` y `ModuleEnabledGuard`.
- **Sucursal (`branchId`):** ✅ existe `Branch` y entidades como `Warehouse`, `CashRegister`, `CashRegister`→`Branch`, `BranchCurrency`.
- **Empresa (`companyId`):** ❌ **no existe** una entidad `Company` separada de `Tenant`. El `Tenant` es a la vez organización y razón social (`legalName`, `taxId` en `schema.prisma:606-609`).
- **Diferencia vs. SRS:** el SRS modela `tenantId → companyId → branchId`. Atrio modela `tenantId → branchId`. Una empresa = un tenant.
  - **Por qué:** el producto nació como SaaS de una razón social por tenant; añadir multi-empresa dentro del tenant es una decisión de arquitectura pendiente, no un olvido de UI.
  - **Impacto:** no se puede operar un holding con varias razones sociales bajo un mismo tenant ni consolidar reportes entre empresas.

### 3.2 Trazabilidad documental (Document Flow)

- ✅ `Document` contiene `originalDocumentId`, `sourceOrderId` y `counterDocumentType` (`schema.prisma:295-297`); existen `sales_invoice → credit_note`, `purchase_order → purchase_invoice`, etc.
- ✅ No se borra historia: `Document` confirmado se anula/compensa mediante `create-counter-document.use-case.ts`; el borrado es lógico (`deletedAt`).
- 🟡 El "document flow" completo no atraviesa todos los módulos: `SalesOrder`/`SalesInvoice` tienen tablas propias y se vinculan al `Document` genérico, pero **no toda la cadena** (p. ej. despacho/entrega) está representada como documento enlazado.

### 3.3 Contabilidad e inventario basados en movimientos (Ledger append-only)

- **Inventario:** 🟡 `StockMovement`, `CashMovement`, `BankMovement`, `WalletMovement` son append-only. Pero el saldo vive **desnormalizado** en `Stock.quantity` (`schema.prisma:1114-1133`), `CashRegister.balance`, `BankAccount.balance`, `Wallet.balance` y se actualiza en el mismo movimiento.
  - **Diferencia:** el SRS pide saldos "calculados y proyectados" desde movimientos inmutables; Atrio mantiene el saldo como estado mutable (snapshot) y el movimiento como bitácora.
  - **Por qué:** rendimiento y consistencia transaccional en POS (lecturas O(1) por producto), a costa de no ser un ledger puro.
- **Contabilidad financiera:** ❌ **no hay libro mayor / plan de cuentas / asientos**. `packages/core-accounting` no es contabilidad: es un contrato fiscal (tipos de impuesto, retenciones, `FiscalStrategy`). No existe `JournalEntry`, `Account`, `CostCenter`.
  - **Por qué:** fase Alpha centrada en la venta; la proyección contable se dejó fuera.
  - **Impacto:** no se producen estados financieros (balance, estado de resultados) desde el sistema; el SRS lo presupone al hablar de "proyecciones contables".

### 3.4 Inmutabilidad de tarifas e historial

- ✅ **Compras:** `PriceRevision` con cadena `supersedes`/`supersededBy` (`schema.prisma:2084-2107`) y `PriceRevisionItem`; las líneas congelan `purchasePriceRevisionId` (`schema.prisma:372`).
- ✅ **Ventas:** `DocumentLine` congela `unitPriceSnapshot`, `exchangeRateSnapshot`, `costSnapshot`, `priceListId` (`schema.prisma:349-363`).
- ✅ **Costos:** `ProductCostHistory` append-only (`schema.prisma:981-997`).
- Observación: conviven campos `unitPrice` "vivos" y snapshots; la inmutabilidad real depende de que los servicios escriban el snapshot (lo hacen en compras/POS).

### 3.5 Desacoplamiento fiscal por adaptadores

- ✅/➕ Hay **drivers por país**: `co-dian.fiscal-driver.ts` (UBL, CUFE, XAdES-EPES, ZIP, SOAP), `ve-printer.fiscal-driver.ts`, `ve-agent-lan.gateway.ts`, y un registro de estrategias (`packages/core-accounting/src/fiscal-registry.ts`, `packages/l10n_ve`, `packages/l10n_co`).
- ✅ `Tenant.fiscalDriverKey` y `Tenant.country` seleccionan el adaptador (`schema.prisma:613,620`).
- **Esto excede el SRS**, que solo pide "conectores desacoplados por país".

---

## 4. Requisitos funcionales por módulo

### 4.1 CORE, multi-tenant y seguridad

| Requisito | Estado | Evidencia / diferencia |
|---|---|---|
| RF-CORE-01 Empresas, sucursales, almacenes, cajas por tenant | 🟡 | `Branch`, `Warehouse`, `CashRegister` existen. **Falta empresa** (ver 3.1). |
| RF-CORE-02 RBAC por empresa/sucursal + límites de aprobación | 🟡 | RBAC `module:entity:action` real (`prisma/seed.ts:36-75`, `RbacGuard`, `RequirePermission`). Roles actuales por tenant, **no por sucursal**. **No hay límites de aprobación por monto/descuento** (no existe campo en `Permission`/`Role`). |
| RF-CORE-03 Campos personalizados | ❌ | No hay `customFields`/atributos dinámicos en `Partner`, `Product` ni `Document` (búsqueda sin resultados). Solo `metadata` aislado (p. ej. `Contract.metadata`). |
| RF-CORE-04 Bitácora de auditoría | ✅ | `AuditLog` con `before/after`, `ipAddress`, `userAgent` (`schema.prisma:2490-2511`), `DocumentEvent`, `PartnerEvent`, `LoginHistory`. |

**Por qué de las diferencias:** RBAC y auditoría se resolvieron orientados al POS (acciones concretas: vender, anular, ver costos); los límites de aprobación por monto y los campos personalizados son features de "ERP enterprise" que aún no entraron.

---

### 4.2 Gestión de terceros (PARTNERS)

| Requisito | Estado | Evidencia / diferencia |
|---|---|---|
| RF-PAR-01 Entidad unificada (cliente/proveedor/empleado) | 🟡 | `Partner` con `PartnerRole[]` (`CUSTOMER, SUPPLIER, PROSPECT, DISTRIBUTOR, CARRIER, MANUFACTURER, CREDITOR`, `schema.prisma:2957-2965`). **No existe rol `EMPLOYEE`**: el empleado es un agregado separado (`Employee` + `EmploymentRelationship`). Además **coexisten** `Client`/`Vendor` legacy y `Partner` (módulos `client-vendor` y `business-partners`). |
| RF-PAR-02 Identificación y cumplimiento fiscal | ✅ | `Partner.taxIdValue/Country/Type`, `taxRegime`, `fiscalCondition`, `CountryDocumentType.validationRegex`, `PartnerAddress` con tipos FISCAL/BILLING/SHIPPING. Validación por país vía regex. |
| RF-PAR-03 Condiciones comerciales y riesgo | 🟡 | Hay `paymentTerms`, `defaultCurrency`, `PartnerPaymentCurrency`, `deliveryDays`. **No hay `creditLimit` ni bloqueo automático por mora/cupo**. |

**Por qué:** el modelo de terceros se está migrando (existe `PartnerMigrationMap/Review`). El rol de empleado se dejó deliberadamente fuera de `Partner` para no mezclar el dominio de Personas/Nómina con Comercial; el propio AGENTS.md registra esa decisión (Employment como contexto aparte). El crédito no se ha necesitado aún en la operación POS (venta de contado).

---

### 4.3 Catálogo, UoM y listas de precios (CATALOG)

| Requisito | Estado | Evidencia / diferencia |
|---|---|---|
| RF-CAT-01 Tipos de ítems (goods/service/bundle/interno) | 🟡 | `ProductInventoryBehavior` = `RESALE/INPUT/ELABORATED/SERVICE` (`schema.prisma:11-16`) + `isService`. **No hay `bundle`/kit/combo** como tipo de ítem. |
| RF-CAT-02 UoM con factores de conversión | 🟡 | `baseUnit`, `purchaseUnit`, `conversionFactor` (`schema.prisma:844-846`); en compras `PriceRevisionItem.purchaseUnit` + `conversionFactor`. Es **un** factor de compra→base; no hay modelo de UoM con múltiples conversiones (compra/almacenamiento/venta) por producto. |
| RF-CAT-03 Listas de precios de venta | ✅ | `SalesPriceList` (moneda, sucursal, `validFrom/To`, `isDefault`) y `SalesPriceListItem` con `minQuantity` (descuento por volumen) y vigencia (`schema.prisma:1811-1851`). |
| RF-CAT-04 Precios de proveedor con revisiones inmutables | ✅ | `PriceRevision`/`PriceRevisionItem` versionados; `SupplierProductPrice` con `unitCost`, `minQuantity`, `leadTime` (en `ProductSupplier`), `validFrom/To`; `SupplierPriceSource`. |

**Por qué:** el catálogo se modeló para retail (unidades y venta), no para manufactura con kits; los precios de proveedor sí alcanzaron el nivel enterprise.

---

### 4.4 Almacenes e inventario (INVENTORY)

| Requisito | Estado | Evidencia / diferencia |
|---|---|---|
| RF-INV-01 Multi-almacén y ubicaciones | ✅ | `Warehouse`, `StorageLocation` jerárquico con tipos `AISLE/SHELF/LEVEL/BIN` (`schema.prisma:1052-1080`); endpoints de generación masiva de ubicaciones. |
| RF-INV-02 Saldos diferenciados (onHand/reserved/inTransit/available) | 🟡 | `Stock.quantity` + `Stock.committedQuantity`; `available = quantity - committedQuantity` (`stock.service.ts:12-13`, `prisma-inventory.repository.ts:1158-1221`). **No hay saldo `inTransit`**: el tránsito se representa por estado del `StockTransfer`, no por una cuenta de stock. El "reservado" se usa para transferencias/producción; **el pedido de venta no reserva stock**. |
| RF-INV-03 Lotes/series, vencimiento, FEFO/FIFO | 🟡 | `StockLot` (lotNumber/serial/expiration/unitCost), `Stock.serialNumber`, `fefoEnabled` (`schema.prisma:999-1027,1114-1133`). La infraestructura existe, pero la **lógica de consumo FEFO/FIFO no está garantizada** (hay deuda registrada en `docs/lot-traceability-debt.md`). |
| RF-INV-04 Transferencias en dos pasos | ✅ | `StockTransfer` + endpoints `dispatch`, `receive`, `cancel`; `shortageQuantity`, `receivedQuantity`, en tránsito por estado (`schema.prisma:2662-2692`; `inventory.controller.ts`). |
| RF-INV-05 Conteos cíclicos y ajustes | 🟡 | Existe ajuste con motivo (`POST stock/:productId/:warehouseId/adjust`, `StockMovementReason.ADJUSTMENT_IN/OUT`). **No hay entidad de "conteo cíclico"** (toma física, comparación, documento de ajuste aprobado). |
| RF-INV-06 Costeo | 🟡 | `ProductValuationMethod` **solo** `WEIGHTED_AVERAGE` (`schema.prisma:56-58`); `ProductCostHistory` guarda costo promedio/último. **No hay FIFO** como método alternativo. |

**Por qué:** el inventario se optimizó para la operación (transferencias, ajustes, lotes en recepción). FIFO y conteo cíclico formal son features de mayor madurez contable; el tránsito se resolvió por estado del documento en lugar de una cuenta de stock separada.

---

### 4.5 Compras y abastecimiento (PURCHASING)

| Requisito | Estado | Evidencia / diferencia |
|---|---|---|
| RF-PUR-01 Flujo Requisición → Cotización → OC → Recepción → Factura → NC/ND | 🟡 | Existe `PurchaseOrder → recepción → PurchaseInvoice → créditos` (`purchasing.controller.ts`). **Faltan Requisición y Solicitud de Cotización**; solo hay `supplierQuoteReference` (texto) en la OC. |
| RF-PUR-02 Recepciones parciales y múltiples | ✅ | Estados `partial`, `received`; `receivedQuantity`, `damagedQuantity`, `receive/complete`, `delivery-classification.ts`. |
| RF-PUR-03 Three-way matching | ✅ | `three-way-match.service.ts` compara OC vs recepción vs factura en cantidad, precio, impuestos y retenciones; bloquea desviaciones y permite `purchasing:invoice:approve-variance`. Es **más estricto** que el SRS (incluye tax/withholding). |
| RF-PUR-04 Landed costs | ❌ | No hay flete/arancel/seguro prorrateado (búsqueda `landed|freight|flete|arancel` sin resultados). El costo de recepción se toma del precio/revisión. |

**Por qué:** el abastecimiento se implementó desde la orden de compra (no desde requisición), que es el punto de entrada del negocio actual. Los costos landed requieren un módulo de importación/costeo que aún no existe.

---

### 4.6 Ventas, CRM y facturación (SALES)

| Requisito | Estado | Evidencia / diferencia |
|---|---|---|
| RF-SAL-01 Flujo Oportunidad/Cotización → Pedido → Reserva → Despacho/Entrega → Factura → Devolución/NC | 🟡 | Existe `SalesOrder` (draft→pending_payment→paid→completed, `sales-order-status.ts`), `SalesInvoice`, `SalesReturn` con destino y `creditNoteId`. **Faltan**: oportunidad, cotización y **nota de entrega/despacho** como documento. El flujo real de venta ocurre en **POS** (`pos-sale.service.ts`), que sí crea `Document` + `SalesInvoice` + movimiento de stock + movimientos de caja. |
| RF-SAL-02 Stock y crédito al confirmar pedido | 🟡 | POS valida stock disponible y bloquea/limita según `blockOnNoStock` (`pos-sale.service.ts:517-562`, `quick-sale.service.ts:502-545`). **El pedido de venta no reserva stock** y **no valida cupo de crédito** (no existe límite de crédito). |
| RF-SAL-03 Facturación parcial y agrupada | ❌ | No se encontró facturación parcial por despacho ni consolidación de entregas; `SalesInvoice` se crea completa desde POS/CRUD. |
| RF-SAL-04 Devoluciones (RMA) | ✅ | `SalesReturn` con motivo, condición, destino (reingreso/merma), resolución, `creditNoteId`, reembolso (`schema.prisma:1939-1966`, `sales-return.service.ts`). |

**Por qué:** Atrio es **POS-first**. El flujo se redujo a "pedido/cobro/entrega implícita" porque el caso de uso dominante es venta de mostrador. Oportunidad/cotización pertenecen a un CRM que no se ha construido; la reserva de stock por pedido y la facturación parcial son necesarias recién al vender a crédito/por despacho.

---

### 4.7 Caja, bancos, multimoneda y AR/AP (FINANCE)

| Requisito | Estado | Evidencia / diferencia |
|---|---|---|
| RF-FIN-01 Multimoneda con tasa histórica + diferencia cambiaria | 🟡 | Tasas históricas por documento y pago (`exchangeRate`, `CurrencyRate`, `rateFrozenAt`, `CurrencyBaseChange`). Hay **snapshots** de tasa. **No hay cálculo automático de diferencias cambiarias realizadas** como asiento/registro propio. |
| RF-FIN-02 Cuentas de tesorería (caja/banco/wallet) | ✅ | `CashRegister`, `BankAccount`, `Wallet`, cada uno con moneda y movimientos append-only; `PaymentMethod.destinationType`. Muy por encima del mínimo del SRS. |
| RF-FIN-03 Pagos mixtos, parciales y anticipos | ✅ | `PaymentLine` (múltiples métodos/destinos), `AdvancePayment` (PENDING/APPLIED/CANCELLED), pagos parciales en `PurchaseInvoice.paidAmount`, recargos/IGTF (`surchargeAmount`, `igtfAmount`). |
| RF-FIN-04 Transferencias y conciliación | 🟡 | Transferencias entre cajas/bancos/wallets y conversión de moneda ✅. **No hay conciliación contra estado de cuenta** (extracto) ni proceso de matching bancario. |
| RF-FIN-05 Cuentas por cobrar/pagar (aging, estados de cuenta) | 🟡 | **AR:** `Receivable` (OPEN/PARTIAL/PAID/CANCELLED, `dueDate`). **AP:** no hay entidad `Payable`; se infiere de `PurchaseInvoice.paidAmount/creditedAmount`. **No existe reporte de aging/antigüedad** dedicado (los `ReportType` son SALES/INVENTORY/CASH/CLIENTS/TAXES/PROFIT, `schema.prisma:267-274`). |

**Por qué:** la tesorería física (caja, denominaciones, cierre ciego, IGTF) fue prioritaria para operar el negocio venezolano. La conciliación bancaria y el aging son procesos de back-office que todavía no se automatizan.

#### 4.7.1 Reporte X y Reporte Z (corte de caja)

| Requisito | Estado | Evidencia / diferencia |
|---|---|---|
| Reporte X — cierre parcial (sin cerrar turno) | ❌ | No existe endpoint ni servicio de corte parcial. `GET /cash/sessions/:id` (`CashSessionService.getSummary`, `cash-session.service.ts:176`) devuelve un resumen **en vivo**, no un snapshot congelado ni reimprimible; en cierre ciego además oculta el esperado hasta enviar el conteo. |
| Reporte Z — cierre total / fiscal de caja | 🟡 | `close()` (`cash-session.service.ts:82-165`, `POST /cash/sessions/:id/close`, `cash-payments.controller.ts:274`) persiste `closingBalance`, `closingDifference`, `expectedByCurrency`, `countedByCurrency`, `differenceByCurrency`, `closingDenominations`, `hasDiscrepancy` y `requiresApproval`. Es el **dato** de un Z, pero no genera un documento Z formal: sin numeración/secuencia, sin identidad inmutable propia y sin vista imprimible dedicada. |
| Reimpresión / exportación del corte | ❌ | `CashAuditView.tsx:287` ejecuta `window.print()` sobre la vista actual e **ignora la sesión de la fila**; no hay reimpresión por sesión ni export PDF/CSV/XLSX (FR-003 de `specs/004-a-reportes/spec.md` no implementado). |
| Aprobación de descuadre | 🟡 | Solo se marca `requiresApproval`/`hasDiscrepancy`; no hay flujo de revisión/aprobación posterior al cierre. |

**Por qué:** la prioridad fue operar el turno (apertura, conteo ciego, cierre con diferencias, tolerancias, IGTF), no producir los comprobantes fiscales X/Z. El cierre quedó como mutación de estado (`PosSession` → `closed`) más que como documento con ciclo de vida propio. Esto coincide con `specs/000-system-blueprint.md:1207` ("Cierre Z y reporte X: objetivo, hoy no implementado").

**Matiz de diseño:** `close()` recalcula el esperado en el instante del cierre. Para un Z es correcto, pero un X parcial requiere un snapshot congelado con su tasa declarada; hoy `closingBalance` se guarda convertido a moneda base sin dejar explícita la tasa usada.

---

### 4.8 Motor de impuestos y adaptadores fiscales (FISCAL)

| Requisito | Estado | Evidencia / diferencia |
|---|---|---|
| RF-FIS-01 Configuración tributaria flexible | ✅/➕ | `LocalizationTax` (rate, tipo, liability GRAVADO/EXENTO/NO_SUJETO, base, vigencia, `supersededBy`), `TaxRegime`, `WithholdingLine`, `InvoiceTaxDetail` (IVA/RETE_IVA/RETE_FUENTE/RETE_ICA/IGTF). Retenciones y percepciones implementadas por país (`l10n_ve`, `l10n_co`). |
| RF-FIS-02 Ciclo de vida fiscal desacoplado | 🟡 | `FiscalDocument` con `fiscalNumber`, `cufe`, `controlNumber`, `qrPayload`, `canonicalPayload/hash`, `attempt`, `idempotencyKey` (`schema.prisma:3224-3257`). **Estados:** `DRAFT/SIGNING/SUBMITTED/AUTHORIZED/FAILED` (`fiscal-state-machine.ts:1-21`), en vez de `notRequired/pending/submitted/authorized/rejected/voided`. No hay `notRequired`, `REJECTED` explícito ni `VOIDED`. |
| RF-FIS-03 Tolerancia a fallos y reintentos | ✅ | `attempt`, `lastError`, `idempotencyKey` único, transacciones `Serializable`, `OutboxEvent` y procesador (`purchasing-outbox.processor.ts`, `prisma-fiscal-document.repository.ts:301`). |

**Por qué:** el ciclo fiscal se modeló según el flujo técnico del proveedor (firma→envío→autorización), no con la nomenclatura del SRS. La anulación fiscal se maneja vía nota de crédito/documento compensatorio más que un estado `VOIDED` del `FiscalDocument`.

---

## 5. Máquinas de estado (Sección 4 del SRS)

El SRS exige una FSM estricta con `DRAFT` → `PENDING_APPROVAL` → `CONFIRMED/OPEN` → `PARTIALLY_*` → `COMPLETED/PAID` → `CANCELLED/VOIDED`.

- **Motor genérico:** ✅ `createStateMachine()` (`common/state-machine/state-machine.ts`) con `canTransition/assertValidTransition/getValidTransitions`, usado por módulos.
- **Documento genérico:** ✅ pero con nombres distintos: `draft/pending_approval/pending_fiscal/approved/posted/delivered/paid/cancelled` (`schema.prisma:251-260`, `document-state-machine.ts:13-24`).
- **Compra:** ✅ `purchaseOrderStateMachine` (`draft→pending→issued→approved→in_transit→partial→received→invoiced→closed/cancelled`) y `purchaseInvoiceStateMachine` (`draft→pending→matched→partially_paid→paid→closed/cancelled`). **Más granular** que el SRS.
- **Venta:** 🟡 `SalesOrderStatus` = `draft/pending_payment/paid/completed/cancelled` (`sales-order-status.ts`). **No contempla `confirmed`, `partially_fulfilled`, `delivered`, `invoiced`**, lo que evidencia el flujo simplificado de venta.
- **Fiscal:** 🟡 estados técnicos, no los del SRS (ver 4.8).

**Conclusión:** hay FSM real y testeable, pero **no una nomenclatura única** entre módulos. Cada agregado define su ciclo. Esto es una diferencia de diseño (autonomía por bounded context) más que un incumplimiento; el SRS asumía un ciclo homogéneo para todos los documentos.

---

## 6. Requisitos no funcionales (Sección 5 del SRS)

| Requisito | Estado | Evidencia / diferencia |
|---|---|---|
| RNF-01 Idempotencia (`idempotencyKey`) | 🟡 | `OperationIdempotency` + `OperationIdempotencyService` (`common/idempotency/operation-idempotency.service.ts`) usado en compras, producción y POS (`POS operationId`). Hay `idempotencyKey` único en `CashMovement`, `PaymentLine`, `BankMovement`, `WalletMovement`, `FiscalDocument`. **No está aplicado uniformemente** a toda confirmación/documento (p. ej. el CRUD de `sales` no pasa por idempotencia). |
| RNF-02 Integridad transaccional y concurrencia | ✅ | Uso extenso de transacciones **`Serializable`** (`purchase-invoice.service.ts:350,795`, `cash-movement.service.ts:158`, `prisma-inventory.repository.ts:778`) y `SELECT ... FOR UPDATE` en POS (`pos-sale.service.ts:517-518`). No hay campo `version` (optimista) pero se resuelve con bloqueo pesimista/serializable, que el SRS admite. |
| RNF-03 Precisión decimal | ❌ | **Mezcla crítica de `Float` y `Decimal`.** Usan `Decimal` correctamente: `Document`/`DocumentLine` (`schema.prisma:300-310,347-359`), `BankMovement`/`WalletMovement` (2785-2788,2830-2833), nómina y empleado. Usan **`Float`**: `Product.unitPrice/costPrice` (838-839), `SalesOrder` (1750-1752), `SalesInvoice` (1903-1905), `PurchaseOrder` (1974-1976), `PurchaseInvoice` (490-495), `CashRegister.balance` (1518), `CashMovement` (1560-1563), `PaymentLine` (1664-1666), `Stock.quantity` (1118-1119), `PriceRevisionItem` (2114), `SalesPriceListItem` (1839), `BankAccount/Wallet.balance` (2767,2811). **Incumple el SRS de forma transversal.** |
| RNF-04 Arquitectura orientada a eventos | 🟡 | `OutboxEvent` + procesador (transaccional) en compras/fiscal; `EventEmitter2` en proceso (POS, devoluciones, documento, empleado, nómina). **No hay bus/Outbox unificado** para todos los módulos; las "proyecciones contables" no existen porque no hay contabilidad. |
| RNF-05 Rendimiento y paginación con índices | ✅ | Índices compuestos `[tenantId, createdAt]`/`[tenantId, status]` en casi todas las tablas; paginación en listados; virtualización en web. |

---

## 7. Reglas de oro (Sección 6 del SRS)

1. **Nunca borrar historia:** 🟡 en el motor genérico de documentos (soft delete + documentos compensatorios). ⚠️ **Incumplimiento concreto en módulos específicos:** `SalesInvoiceService.delete()` llama a `prisma.salesInvoice.deleteMany` sin verificar estado (`prisma-sales.repository.ts:257-259`), y `PurchaseOrderService.delete()` solo bloquea `partial/received` pero hace borrado físico (`prisma-purchasing.repository.ts:239-241`). Es un riesgo de pérdida de historia documental.
2. **El precio vive en el documento:** ✅ vía snapshots (`unitPriceSnapshot`, `exchangeRateSnapshot`, `costSnapshot`, `purchasePriceRevisionId`).
3. **Separar hecho físico de hecho financiero:** ✅/🟡 recepción (`receivedQuantity`, `StockMovement`) y factura (`PurchaseInvoice`) son entidades distintas y se concilian por three-way matching. La separación existe; la conciliación contable formal no.

---

## 8. Diferencias y por qué existen (síntesis)

Las diferencias no son aleatorias; responden a cuatro causas:

1. **Producto POS-first vs. ERP genérico.** Atrio prioriza la venta de mostrador (misión Alpha-1: "100 ventas reales"). Por eso el flujo de venta es corto, hay caja/denominaciones/cierre ciego, comisiones y POS offline; y por eso faltan oportunidad, cotización, entrega y facturación parcial: son pasos de venta a crédito/despacho que el negocio actual no ejecuta.
2. **Localización profunda VE/CO.** `l10n_ve`/`l10n_co` (IGTF, SENIAT, DIAN, retenciones, UBL/CUFE/XAdES) exceden el SRS, que solo pide adaptadores. La contraparte es que el modelo fiscal se nombró según el proveedor, no según el SRS.
3. **Evolución en dos oleadas y deuda de migración.** Conviven `Client`/`Vendor` legacy y `Partner`; conviven `Document` (Decimal) y tablas de módulo (Float). La segunda oleada agregó velocidad y features, pero arrastró `Float` en dinero y duplicó caminos de venta (POS vs. módulo `sales`).
4. **Snapshot pragmático vs. ledger puro.** Saldos de stock/caja/banco se guardan como estado mutable para rendimiento, aunque los movimientos sean append-only. Es una decisión consciente que se aparta del principio ledger del SRS.

---

## 9. Qué le falta al sistema frente al SRS (priorizado)

### P0 — Correctitud financiera / principios del SRS

1. **Unificar precisión decimal (RNF-03).** Migrar a `Decimal(18,6)/(18,2)` todos los campos monetarios hoy `Float` (productos, ventas, compras, caja, bancos, wallets, stock). Es el mayor incumplimiento y el de mayor riesgo (errores de redondeo, descuadres).
2. **Libro mayor / contabilidad por movimientos.** Introducir `Account`, `JournalEntry`, `JournalLine`, plan de cuentas y proyección desde eventos (`DocumentPosted`, `StockMoved`, `PaymentRegistered`). Sin esto no hay estados financieros ni "proyecciones contables" (principio 3.3 del SRS).
3. **Tercero unificado con rol EMPLOYEE y riesgo de crédito.** Añadir `EMPLOYEE` a `PartnerRoleType` o un adaptador explícito, y campos `creditLimit`, `creditUsed`, bloqueo por mora/exceso (RF-PAR-01/03).
4. **Límites de aprobación en RBAC (RF-CORE-02).** Monto máximo de descuento/compra, umbral de aprobación por rol y por sucursal.
5. **Eliminar borrados físicos de documentos ("Nunca borrar historia").** `salesInvoice.delete` y `purchaseOrder.delete` ejecutan `DELETE`; deben migrar a anulación/soft-delete con guarda de estado.

### P1 — Funcionalidad de negocio faltante

6. **Requisición y Solicitud de Cotización** antes de la OC (RF-PUR-01).
7. **Landed costs** (flete/arancel/seguro prorrateado al costo) (RF-PUR-04).
8. **Flujo de venta completo:** oportunidad/cotización, reserva de stock por pedido, nota de entrega/despacho, facturación parcial y agrupada (RF-SAL-01/02/03).
9. **Valuación FIFO** como alternativa a promedio ponderado (RF-INV-06) y lógica FEFO/FIFO efectiva (RF-INV-03).
10. **Conteo cíclico formal** con documento de ajuste aprobado (RF-INV-05).
11. **Conciliación bancaria** y **aging AR/AP + estados de cuenta** (RF-FIN-04/05), incluyendo entidad `Payable`.
12. **Diferencias cambiarias realizadas** como registro/asiento (RF-FIN-01).
13. **Capa "empresa"** dentro del tenant (`Company`/`companyId`) (RF-CORE-01 / principio 2).
14. **Campos personalizados / atributos dinámicos** por tenant (RF-CORE-03).
15. **Reporte X (corte parcial reimprimible) y Reporte Z (documento de cierre fiscal de caja)** con numeración, snapshot inmutable, reimpresión y export (ver 4.7.1).

### P2 — Alineación y madurez

16. **Estados fiscales del SRS** (`notRequired`, `REJECTED`, `VOIDED`) o mapeo explícito desde los estados técnicos (RF-FIS-02).
17. **Homogeneizar el ciclo documental** o documentar formalmente la FSM por bounded context (Sección 4).
18. **Idempotencia uniforme** en todas las confirmaciones (RNF-01).
19. **Bus de eventos/Outbox unificado** y proyecciones (RNF-04).
20. **Bundles/kits** de producto y modelo UoM con múltiples conversiones (RF-CAT-01/02).
21. **Saldo `inTransit`** explícito (o documentar que el tránsito es por estado de documento) (RF-INV-02).
22. **Resolución de la doble vía** legacy `Client`/`Vendor` vs. `Partner` y `Document` vs. tablas de módulo.

---

## 10. Lo que el sistema hace mejor que el SRS (➕)

- **Tesorería y POS:** cierre ciego, denominaciones, arqueo por moneda, tolerancias, IGTF, recargos por método de pago, sesiones de caja, métodos con destino configurable (caja/banco/wallet).
- **Fiscal real:** dos jurisdicciones implementadas de punta a punta (VE impresora/agente LAN; CO DIAN UBL 2.1 + CUFE + XAdES-EPES + ZIP/SOAP), con hash canónico e idempotencia.
- **Compras:** three-way matching con impuestos y retenciones, política de pagos a proveedor, FX de compras con umbral de varianza, métricas de entrega de proveedores.
- **Inventario:** transferencias en dos pasos con mermas, ubicaciones jerárquicas, producción (consumo/salida/merma), puntos de reorden y reposición.
- **Dominios extra:** Organización (posiciones/asignaciones), Empleo (relaciones/contratos/compensación temporal), Nómina, Servicios recurrentes — fuera del alcance del SRS pero ya operativos.

---

## 11. Conclusión

El sistema **cumple el "núcleo operativo" del SRS** (documento con estados, inventario multi-almacén, compras con recepción y matching, tesorería multimoneda, fiscal por adaptadores) y **sobresale en la operación retail y en localización VE/CO**. No cumple todavía los **pilares de ERP de gestión**: contabilidad por movimientos, tercero unificado con rol de empleado y riesgo, límites de aprobación, campos personalizados, requisiciones/cotizaciones, landed costs, conciliación, aging, FIFO y comprobantes de caja X/Z; y arrastra una **deuda de precisión decimal** que el SRS prohíbe explícitamente.

La brecha no es de capacidad técnica sino de **prioridad de producto**: Atrio se construyó para vender y cobrar bien hoy; el SRS describe un ERP consolidado de gestión. Cerrar P0 (decimal, libro mayor, tercero/riesgo, aprobaciones) acercaría al sistema al SRS sin perder su ventaja operativa.

---

## Anexo A — Evidencia de código consultada

| Tema | Archivo(s) |
|---|---|
| Modelo de datos (120 modelos) | `apps/api/prisma/schema.prisma` |
| FSM genérica | `apps/api/src/common/state-machine/state-machine.ts` |
| FSM documento / compra / factura compra / fiscal / venta | `document-engine/domain/document-state-machine.ts`, `purchasing/domain/purchase-order-state-machine.ts`, `purchasing/domain/purchase-invoice-state-machine.ts`, `fiscal/domain/fiscal-state-machine.ts`, `sales/domain/sales-order-status.ts` |
| Idempotencia | `apps/api/src/common/idempotency/operation-idempotency.service.ts` |
| Three-way matching | `apps/api/src/modules/purchasing/application/three-way-match.service.ts` |
| Transferencias/recepción | `apps/api/src/modules/inventory/application/transfer.service.ts`, `inventory/infrastructure/prisma-inventory.repository.ts` |
| POS (stock, caja, documento) | `apps/api/src/modules/pos/application/pos-sale.service.ts`, `quick-sale.service.ts` |
| Tesorería | `apps/api/src/modules/cash-payments/application/*.ts`, `infrastructure/cash-payments.controller.ts` |
| Caja: sesión/cierre y brecha X-Z | `cash-payments/application/cash-session.service.ts`, `cash-payments/application/cash-denomination.service.ts`, `apps/web/src/modules/cash/views/CashAuditView.tsx`, `CashSessionView.tsx` |
| Fiscal / drivers | `apps/api/src/modules/fiscal/**`, `packages/core-accounting/src/**`, `packages/l10n_ve/src/**`, `packages/l10n_co/src/**` |
| Partners | `apps/api/src/core/business-partners/**`, `modules/client-vendor/**` |
| RBAC / auditoría | `apps/api/prisma/seed.ts`, `common/auth/*`, `schema.prisma` (`AuditLog`, `LoginHistory`) |
| Contratos de contabilidad fiscal | `packages/core-accounting/src/types.ts`, `fiscal-strategy.interface.ts`, `fiscal-registry.ts` |

## Anexo B — Cómo reproducir la verificación

- Búsquedas de campos monetarios: `grep -nE "Float|Decimal" apps/api/prisma/schema.prisma`.
- Ausencias verificadas por búsqueda literal en `apps/api/src`: `customFields`, `creditLimit`, `landed|freight|flete`, `requisition`, `reconcil`, `aging`, `journal|ledger|chart.?of.?accounts`, `opportunit|quotation`.
- Servicios con `Serializable`: `grep -rn "isolationLevel" apps/api/src`.
- Uso de idempotencia: `grep -rn "OperationIdempotencyService\|idempotencyKey" apps/api/src/modules`.
