# Plan de implementación — Cierre de brechas SRS (Atrio ERP)

**Base auditada:** `develop` = `origin/develop` = `e5e903708` (sincronizado).  
**Alcance:** cerrar brechas SRS §2–§6 contra evidencia de código (no docs).  
**Restricción vigente:** otra sesión puede estar modificando la landing page; no tocar landing. Ejecución en rama nueva desde `develop` por frente (Git flow obligatorio).

## 1) Reglas operativas de ejecución (obligatorias)

1. **Misma sesión (`sessionID`) para correcciones dentro de un frente; sesión nueva solo al cambiar de frente o de arquitectura.** El coordinador conserva el `sessionID` del implementador por frente y lo reusa para fixes/reviews del mismo alcance.
2. **Arquitectura prescrita por escrito antes del primer intento** (sin “descubrir” diseño dentro del subagent). Antes de codificar: modelo de datos/contratos, invariantes, transiciones de estado, eventos, migración/compatibilidad, archivos objetivo y criterio de aceptación.
3. **Compuertas escalonadas.** El implementador corre `tsc` + `oxfmt --check` del diff + specs del módulo afectado. La suite completa (`tests/unit` + `tests/contract` según aplique) y `code-reviewer` quedan para el **cierre del frente** (no en cada micro-iteración).
4. **Paralelismo de solo lectura.** `code-scout` mapea el frente siguiente mientras el frente actual cierra; **un solo frente tocando código** a la vez.
5. **Reporte con evidencia en disco.** Cada entrega incluye: `git diff --stat`, salida literal de comandos ejecutados (typecheck/lint/format/tests), y bloqueos pendientes. No se reporta “pasó” sin salida.
6. **Asignación por tipo de trabajo.** `coder-fast` habilitado para trabajo mecánico de **RNF-03** (DTOs/servicios/serialización/formateo/escala decimal mecánica). `tdd-guide`/`general` siguen para lógica de dominio, invariantes, transiciones y tests de comportamiento.

Reglas de higiene: sin commits directos a `develop/main`; un PR por propósito; no mezclar fixes no relacionados; para cambios API/runtime verificar build+tests+runtime compose/health cuando corresponda (sin reiniciar servicios salvo autorización).

## 2) Matriz de subagentes

| Subagent | Rol | Cuándo | Entregable |
|---|---|---|---|
| `code-scout` (read-only) | Mapa de impacto y evidencia `path:line` | Antes de cada frente y en paralelo (solo lectura) | Archivos/símbolos/riesgos, sin editar |
| `planner` | Arquitectura prescrita por frente | Antes del primer intento en frentes medianos/grandes | Diseño, invariantes, migración, pruebas, rollout |
| `general` | Implementación lógica dominio/use-cases | Reglas de negocio, transacciones, eventos, flujos | Código + tests del módulo + evidencia |
| `coder-fast` | Mecánica repetitiva acotada | RNF-03 DTO/serialización/formato, renombres mecánicos | Diff acotado + typecheck/format del diff |
| `tdd-guide` | Tests/TDD comportamiento | Antes/después de lógica de dominio | Specs failing→passing, cobertura |
| `code-reviewer` | Revisión calidad/bugs | **Solo al cierre del frente**, gates verdes | Hallazgos por severidad + veredicto |
| `security-reviewer` | Seguridad/permisos/secretos | Auth, RBAC, pagos, endpoints sensibles, fiscal/PII | Hallazgos + mitigación |

Coordinación: definir frente, pedir arquitectura escrita, delegar, conservar `sessionID` por frente, revisar evidencia, evitar solape de frentes con código.

## 3) Registro de brechas SRS (snapshot 2026-07-08, base e5e903708)

| Área / RF | Estado | Brecha real (resumen) | Evidencia base |
|---|---|---|---|
| P-2 multi-tenant/org | PARCIAL | No existe `companyId`; `branchId` no universal | `schema.prisma:622,1051,1104,1540` |
| P-2 trazabilidad documental | NO_ENCONTRADO | No `sourceDocumentId/source_document_id` | búsqueda schema = 0 |
| P-2 ledger append-only | PARCIAL | Movimientos existen, pero saldos materializados | `StockMovement:1157+`, `Stock.quantity`, `CashRegister.balance` |
| P-2 historial precios | PARCIAL | Revisiones/costos existen; inmutabilidad end-to-end no garantizada | `ProductCostHistory:1003`, `PriceList*` |
| P-2 fiscal desacoplado | PARCIAL | Drivers existen; ciclo estados no calza SRS | `modules/fiscal/**`, `FiscalDocument:3325-3379` |
| RF-CORE-01 estructura org | PARCIAL | Falta `Company/companyId` | Tenant/Branch/Warehouse/CashRegister |
| RF-CORE-02 RBAC granular | PARCIAL | Faltan límites aprobación y alcance por sucursal/empresa | `modules/rbac/**` |
| RF-CORE-03 atributos dinámicos | NO_ENCONTRADO | Sin custom fields/atributos por tenant | búsqueda = 0 |
| RF-CORE-04 auditoría | PARCIAL | AuditLog before/after/ip/ua; cobertura depende de interceptor/model map | `audit.service.ts`, `audit.interceptor.ts`, `AuditLog:2557` |
| RF-PAR-01 partner unificado | IMPLEMENTADO (modelo) | Convivencia legacy/partner por validar | `Partner/PartnerRole:3070-3138` |
| RF-PAR-02 taxId/direcciones | PARCIAL | Formato/reglas retención end-to-end incompleta | `@@unique taxId`, `PartnerAddress:3178` |
| RF-PAR-03 crédito/mora | NO_ENCONTRADO/PARCIAL | No `creditLimit` real, no bloqueo mora/cupo | `paymentTerms/defaultCurrency` sí; `creditLimit` solo i18n/hardcode 0 |
| RF-CAT-01 tipos ítem | PARCIAL | Falta goods/bundle/activos explícitos | `isService/inventoryBehavior` |
| RF-CAT-02 UoM | PARCIAL | No separación compra/almacenamiento/venta completa | `unitOfMeasure/baseUnit/purchaseUnit/conversionFactor` |
| RF-CAT-03 listas precio venta | PARCIAL | Falta segmento y prioridad explícita | `SalesPriceList/Item:1874+` |
| RF-CAT-04 precios proveedor inmutables | PARCIAL | Inmutabilidad no forzada | `PriceList/PriceListItem` |
| RF-INV-01 multi-almacén | IMPLEMENTADO | — | `Warehouse/StorageLocation/Stock` |
| RF-INV-02 saldos | PARCIAL | `available`/`inTransit` no consolidados como modelo SRS | `Stock.quantity/committedQuantity` |
| RF-INV-03 lotes/series/FEFO-FIFO | PARCIAL | Algoritmo FEFO/FIFO no evidenciado | `StockLot/fefoEnabled` |
| RF-INV-04 transferencias 2 pasos | IMPLEMENTADO | — | `StockTransfer:2729+` |
| RF-INV-05 conteos cíclicos | PARCIAL | No conteo cíclico formal/motivo obligatorio dedicado | `adjustStock` |
| RF-INV-06 costeo | NO_ENCONTRADO | Solo weighted average; no FIFO; no por almacén/moneda base | `ProductValuationMethod` |
| RF-PUR-01 flujo compras | PARCIAL | Faltan Requisición y RFQ | PO/recepción/factura/nota crédito existen |
| RF-PUR-02 recepciones parciales | IMPLEMENTADO | — | `prisma-purchasing.repository.ts:649-733` |
| RF-PUR-03 three-way match | IMPLEMENTADO | — | `three-way-match.service.ts:206-316` |
| RF-PUR-04 landed costs | PARCIAL | Promedio ponderado sí; landed costs prorrateados explícitos no | recepción recalcula costo |
| RF-SAL-01 flujo ventas | PARCIAL | Faltan cotización/oportunidad, despacho/nota entrega, reserva integrada | sales order/invoice/return |
| RF-SAL-02 stock/crédito pedido | NO_ENCONTRADO | Sin reserva automática ni validación cupo crédito en pedido | POS reserva aislada |
| RF-SAL-03 facturación parcial/agrupada | PARCIAL | No flujo explícito parcial/agrupado | `sales-invoice.service.ts` |
| RF-SAL-04 devoluciones/RMA | IMPLEMENTADO | Cuarentena como ubicación dedicada no evidenciada | `sales-return.service.ts:187-271` |
| §4 estados documentos | PARCIAL | No calza SRS (faltan CONFIRMED/OPEN/PARTIALLY_*/COMPLETED/VOIDED uniformes) | `DocumentStatus:251-261`, sales/purchase state machines |
| RF-FIN-01 multi-moneda | PARCIAL | Falta diferencias cambiarias realizadas explícitas | `CurrencyRate`, `exchangeRate` |
| RF-FIN-02 tesorería | PARCIAL | No companyId | `CashRegister/BankAccount/Wallet/PaymentMethod` |
| RF-FIN-03 pagos mixtos/parciales/anticipos | PARCIAL | Aplicación cross-documento completa por validar | `PaymentLine`, servicios de pago |
| RF-FIN-04 transferencias/conciliación | NO_ENCONTRADO | Sin conciliación bancaria ni transferencia intercuenta con conversión formal | movimientos existen |
| RF-FIN-05 CxC/CxP aging | PARCIAL | Falta programación pagos/estado cuenta completo | `Receivable:1938` |
| RF-FIS-01 impuestos configurables | PARCIAL | Cobertura país/producto/tercero no completa | `LocalizationTax/TaxRegime/WithholdingLine` |
| RF-FIS-02 ciclo fiscal | PARCIAL | Estados no calzan SRS | `FiscalDocumentStatus=DRAFT/SIGNING/SUBMITTED/AUTHORIZED/FAILED` |
| RF-FIS-03 reintentos idempotentes | PARCIAL | Idempotencia sí; cola/retry robusto no evidenciado | fiscal use-cases + repo/gateway |
| RNF-01 idempotencia | PARCIAL | No universal en confirmaciones/movimientos/pagos | POS/fiscal/pagos/returns sí |
| RNF-02 ACID/concurrencia | PARCIAL | Tx+Serializable+FOR UPDATE en puntos; falta `version` optimista | varias transacciones |
| RNF-03 precisión decimal | PARCIAL | Escalas mixtas; falta normalización SRS | `@db.Decimal` mixto 14/15/18 |
| RNF-04 eventos dominio | IMPLEMENTADO (base) | Cobertura completa por verificar | `EventEmitter2/@OnEvent` |
| RNF-05 paginación/índices | PARCIAL | No uniforme | índices parciales |
| Regla 6.1 no borrar historia | PARCIAL | `delete/deleteMany` en varios módulos (clasificar config vs transaccional) | Document soft-delete sí |
| Regla 6.2 precio congelado | PARCIAL | Snapshots presentes; cobertura por flujo a validar | snapshots en líneas |
| Regla 6.3 hecho físico/financiero | PARCIAL | Separación existe en compras; no generalizada | recepción vs factura; stock vs pagos |

## 4) Frentes de implementación (ordenado por dependencia/riesgo)

Regla: 1 frente con código activo. `code-scout` puede mapear el siguiente en paralelo (read-only).

### Frente 0 — Decisiones bloqueantes (ADR/spec, sin código)
- **Objetivo:** cerrar decisiones que rompen invariantes si se implementan a ciegas.
- **ADRs requeridos:** companyId (Company vs Tenant); sourceDocumentId (Document + constraints + backfill); mapeo estados SRS §4 ↔ estados actuales; política de borrado (transaccional vs config); crédito cliente (creditLimit/currency/terms/blockReason + evento).
- **Subagentes:** `planner` (sesión nueva por ADR-pack) + `code-scout` mapa de impacto.
- **Salida:** ADRs en `specs/architecture/decisions/` + checklist de migración.

### Frente 1 — RNF-03 Normalización Decimal (mecánico)
- **Arquitectura prescrita antes de codear:** tabla normalización por tipo (money/qty/rate/tax pct/cost), regla redondeo, migración expand/contract, sin cambio semántico.
- **Subagentes:** `code-scout` mapea; `coder-fast` mecánica DTO/serialización/formato; `tdd-guide` tests precisión/redondeo; `code-reviewer` cierre.
- **Compuertas:** `tsc` + `oxfmt --check` diff + specs módulos tocados; cierre suite objetivo + review.

### Frente 2 — RNF-01/02 Confiabilidad transaccional
- **Arquitectura prescrita:** matriz operaciones con idempotency key; patrón claim/complete/release; `version` optimista + 409 donde aplique; retry seguro.
- **Subagentes:** `planner`; `general`; `tdd-guide`; `code-reviewer` + `security-reviewer`.
- **Riesgo:** alto (pagos/stock).

### Frente 3 — CORE/RBAC/Auditoría (RF-CORE-02/03/04)
- **Arquitectura prescrita:** approval limits (scope tenant/branch/company futuro), custom fields (EAV/JSONB tipado) decisión explícita, ampliar AuditInterceptor/model map.
- **Subagentes:** `planner`, `general`, `tdd-guide`, `security-reviewer` obligatorio.

### Frente 4 — Partners (RF-PAR-02/03)
- **Arquitectura prescrita:** creditLimit/currency/terms/blockReason; evaluación en pedido/factura; evento bloqueo; validación taxId por país.
- **Subagentes:** `code-scout`, `planner`, `general`, `tdd-guide`, `security-reviewer` si expone datos.
- **Dependencia:** Frente 2.

### Frente 5 — Catalog/Inventory (RF-CAT/INV)
- **5A** Catálogo (tipos/UoM/pricing/immutabilidad).
- **5B** Inventario saldos/reservas/FEFO-FIFO.
- **5C** Conteo cíclico/ajustes con motivo obligatorio.
- **5D** Costeo (weighted/FIFO) y landed costs reales.
- **Subagentes:** `planner` por subfrente; `general`+`tdd-guide`; `coder-fast` mecánica; `code-reviewer` cierre.

### Frente 6 — Document Engine / Estados §4 (transversal)
- **Arquitectura prescrita:** mapeo estado actual→SRS por tipo documento; transición backward-compatible; `sourceDocumentId` + constraints; reglas compensación.
- **Subagentes:** `planner` obligatorio, `general`, `tdd-guide`, `code-reviewer`.
- **Dependencia:** ADR estados + sourceDocumentId.

### Frente 7 — Purchasing (RF-PUR-01/04 gaps)
- Requisición/RFQ; landed costs prorrateados explícitos. Depende de 6 y 5D.

### Frente 8 — Sales (RF-SAL-01/02/03)
- Cotización/oportunidad, reserva+crédito en pedido, facturación parcial/agrupada. Depende de 4, 5B, 6.

### Frente 9 — Finance (RF-FIN-01/04/05)
- Diferencias cambiarias, conciliación, transferencias formales, CxP programación/estado cuenta. Depende de 2 y 1.

### Frente 10 — Fiscal (RF-FIS-01/02/03)
- Alineación estados, notRequired/rejected/voided, retry/cola robusta, configuración tributaria completa. Depende de 2 y 6.

### Frente 11 — Cierre de cumplimiento
- Auditoría final read-only, reviews, suite completa, matriz SRS final verde/justificada.

## 5) Secuencia recomendada (camino crítico)

1. Frente 0 (ADRs) → 2. Frente 1 (RNF-03) → 3. Frente 2 (idempotencia/concurrencia) → 4. Frente 6 (estados/sourceDocumentId) → 5. Frente 4 + 5A/5B → 6. Frente 7/8 → 7. Frente 9/10 → 8. Frente 11.

Paralelismo permitido (solo lectura): mientras Frente N cierra review, `code-scout` entrega mapa del Frente N+1.

## 6) Plantilla de encargo a subagent

- Frente, objetivo SRS/RF, `sessionID` (si corrección).
- Arquitectura prescrita / ADR aplicable / archivos permitidos.
- Restricciones: no tocar landing; no comandos destructivos; no `git diff` completo; usar graph tools/grep/read por rango.
- Compuertas requeridas y comandos exactos.
- Entrega: `git diff --stat`, salida literal, riesgos, pendientes.

## 7) Definición de Hecho (por frente)

- Arquitectura escrita previa registrada.
- Código limitado al alcance del frente.
- `tsc` OK (proyecto afectado).
- `oxfmt --check` del diff OK.
- Specs del módulo afectadas OK.
- Cierre de frente: suite acordada OK + `code-reviewer` sin hallazgos críticos abiertos (+ `security-reviewer` si aplica).
- Evidencia en disco pegada en el reporte.
- PR propio (Squash a `develop`) con Qué/Cómo/Verificación; sin mezclar frentes.

## 8) Estado de ejecución

- [x] Auditoría SRS vs código (evidencia en código, no docs) — 2026-07-08.
- [x] Plan consolidado con reglas operativas y asignación de subagentes.
- [ ] Frente 0: ADRs bloqueantes.
- [ ] Frente 1..11: implementación por frentes.
