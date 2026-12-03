# Auditoría de inventario — seguimiento de correcciones

Fecha: 2026-11-14. Alcance: todos los archivos de `apps/web/src/modules/inventory`, rutas activas, contratos API e integraciones relevantes con compras, ventas, organización, empleo y localización.

Este documento responde una pregunta: **qué se encontró, qué se corregirá y qué está realmente verificado**. Se conserva el trabajo previo sin commit. No se ejecutan migraciones sobre bases de datos compartidas ni se crean commits sin autorización específica.

## Estado y criterio de cierre

- `[ ]` OPEN: pendiente. `IN PROGRESS`: implementación en curso, todavía no validada.
- `[x]` VALIDATED/CLOSED: código revisado y pruebas pertinentes aprobadas; los cambios visuales requieren comprobación en navegador.
- Una capacidad no implementada no se marca resuelta por documentarla ni por añadir un estado o botón.
- Los bugs demostrados por código se distinguen de reproducciones en navegador y de brechas funcionales.
- Los límites deliberados de ADR-0012 no son bugs: stock por bin exige decisión arquitectónica antes de cambiar su granularidad.

## Línea base

- [x] Leer módulo completo y contratos relevantes, sin modificar código durante la auditoría.
- [x] Documentar todos los hallazgos antes de iniciar correcciones.
- Web: TypeScript correcto; 83 pruebas unitarias de inventario aprobadas.
- API: 731 pruebas unitarias aprobadas en 116 suites.
- Playwright inventario: 6 aprobadas y 7 fallidas. Fallos: selectores antiguos, generación de barcode ausente y formulario de almacén vacío.
- Reproducción adicional: HTTP 403 en low-stock muestra indicador verde «Sin alertas de reposición».
- Las pruebas de navegador utilizan API simulada. No se validaron migraciones desplegadas ni operaciones contra una base real.

## P0 — aislamiento e integridad

- [x] **INV-001 — Tenant en operaciones de inventario por ID.** VALIDATED. `InventoryController` deriva el tenant efectivo del usuario (`tenantId(user)`) en cada ruta y los servicios validan pertenencia antes de leer o escribir. Regresiones aprobadas: producto ajeno → 404 sin `updateProduct` (`inventory-integrity.spec.ts`), transferencias (`transfer.service.spec.ts`), puntos de reposición (`reorder-point.service.spec.ts`), almacenes/sucursales/ubicaciones (`warehouse.service.spec.ts`, `branch.service.spec.ts`, `storage-location.service.spec.ts`) y barcode (`prisma-inventory.repository.product.spec.ts`).
- [x] **INV-002 — Tenant en empleados y terceros.** VALIDATED. `EmployeeTenantGuard` compara `:tenantId` con el tenant autenticado y valida empleado, departamento, cargo, asignación, relación, contrato y acuerdo por ID; las rutas Partner/legacy validan tenant efectivo y rechazan contactos hijos ajenos antes de mutar. `partner-corrections.spec.ts` cubre URL distinta, Partner ajeno y lecturas/escrituras legacy foráneas sin llamadas de escritura.
- [x] **INV-003 — Cambio de empresa y sesión.** VALIDATED. `setAuth`, `switchTenant` y `logout` cancelan consultas, limpian la caché, sincronizan `localStorage['x-tenant-id']` con `useTenantStore` y descartan respuestas de un cambio anterior. El interceptor prioriza el tenant activo del store. `auth-session.spec.ts` (5 pruebas) cubre cambio, carrera de respuestas, fallo y limpieza.
- [x] **INV-004 — Ajustes atómicos.** VALIDATED. El ajuste usa `adjustStockAtomic` dentro de una transacción interactiva con descuento condicionado (`updateMany` con cantidad suficiente) y rollback de saldo, lote y movimiento. `stock.service.spec.ts` y `prisma-inventory.repository.stock.spec.ts` cubren salida insuficiente sin lectura/escritura separada, rollback de lote y saldos antes/después. Concurrencia real en PostgreSQL no ejecutada en esta validación.
- [x] **INV-005 — Idempotencia de movimientos e integración.** VALIDATED. Cada movimiento lleva `operationId` estable y los handlers de compras, devoluciones de cliente/proveedor y recepción reutilizan identidades `operationId + lineId`; repetir el evento no vuelve a modificar saldo. `stock-event-handler.spec.ts` cubre replay de recepción y devoluciones, y `stock.service.spec.ts` verifica el paso de actor/operación.
- [x] **INV-006 — Disponibilidad y metadatos de lotes.** VALIDATED. Las salidas con lote exigen lote existente y cantidad suficiente; una salida no asignada se rechaza si hay lotes rastreados, y los campos omitidos conservan serie/caducidad. `prisma-inventory.repository.stock.spec.ts` cubre rollback por lote ausente/insuficiente, metadatos preservados y consumo no asignado bloqueado.
- [x] **INV-007 — Traslado de lotes y trazabilidad.** VALIDATED. `dispatchTransfer` descuenta el origen y `receiveTransfer` incrementa el destino en transacciones separadas; ambos conservan lote/serie/caducidad en destino y registran movimientos con actor y saldos antes/después. `prisma-inventory.repository.transfer.spec.ts` cubre traslado con lote, recepción parcial, faltantes, rollback y rechazo por cantidad no cubierta.
- [x] **INV-008 — Contrato de cantidades y tipo.** VALIDATED. DTO admite cantidades fraccionarias positivas y finitas, enumera entrada/salida y valida caducidad ISO; schema web alineado. Regresiones de API (`inventory-integrity.spec.ts`) y registro/conteo fraccionario en navegador (`stock-operations.spec.ts`) aprobados.
- [x] **INV-009 — Recepción de compra desde UI.** VALIDATED. `PurchaseOrderDetailView` captura cantidad recibida por línea, envía `lineId/productId/warehouseId/quantity` y un `operationId` estable; el reintento tras error incierto reutiliza exactamente el mismo lote (persistido en localStorage) y la tabla de líneas muestra ordenado/recibido/pendiente. `purchase-receipt.spec.ts` **5/5** en Chromium: recepción completa, actualización única de stock en el mock, moneda separada de unidades y layout móvil sin scroll horizontal.
- [x] **INV-010 — Recepción parcial incremental.** VALIDATED. Recibir 3 y luego 2 genera dos lotes con IDs distintos; una línea omitida no se recibe; el estado pasa a `partial` y luego `received`. Errores 400 conservan edición y generan un nuevo `operationId`; errores 5xx bloquean el formulario y reintentan el lote guardado incluso tras recargar. `purchase-receipt.spec.ts` casos «partial and omitted», «validation error» y «uncertain error» aprobados.
- [x] **INV-011 — Devoluciones y compensaciones.** VALIDATED. Proveedor descuenta una sola vez al aprobar (`approved`); cliente suma stock una sola vez al aprobar y ya no vuelve a emitir al completar ni al repetir la aprobación. Cada línea lleva `operationId` + `lineId` estables y referencia `sales_return`/`purchase_return`, de modo que un reintento del handler no duplica movimientos. El destino de la devolución de cliente se persiste explícitamente (`sellable_stock` o `quarantine`); la mercancía no vendible no altera stock. Cancelar un documento no revierte stock sin un contrato de dominio aprobado. `sales-return.service.spec.ts` y `stock-event-handler.spec.ts` cubren replay, completado sin doble emisión e identidades de operación.

## P1 — operación física y reposición

- [x] **INV-012 — Inventario inicial.** VALIDATED. Con saldo nulo, el ajuste permite elegir producto y almacén, exige motivo y crea el primer movimiento/saldo. `stock-operations.spec.ts` («registers the first fractional balance and refreshes its row») y el caso de reintento con el mismo `operationId` aprobados en navegador.
- [x] **INV-013 — Conteo físico y conciliación.** VALIDATED. El modo conteo envía la diferencia y `expectedQuantity`; el servidor rechaza un saldo obsoleto con conflicto, exige motivo y registra movimiento auditable. `stock-operations.spec.ts` cubre diferencia, conflicto 409, conteo sin cambios y salida insuficiente sin escritura.
- [x] **INV-014 — Despacho y recepción de traslado.** VALIDATED. Ciclo explícito `pending → in_transit → completed/cancelled` (ADR-0013) con `PATCH /transfers/:id/dispatch`, `/receive` y `/cancel`. La recepción admite cantidad parcial, calcula el faltante y solo cierra cuando se recibe el total o el operador confirma `closeShortage`; el faltante queda registrado sin convertirse en stock virtual. Lotes, serie y caducidad se conservan desde origen. `prisma-inventory.repository.transfer.spec.ts`, `transfer.service.spec.ts` y `stock-hooks.spec.tsx` cubren reserva, despacho, recepción parcial, cierre por faltante, cancelación, rechazo antes de despacho y lotes.
- [x] **INV-015 — Físico, comprometido y disponible.** VALIDATED. `Stock.committedQuantity` separa físico de comprometido; `available = quantity - committedQuantity` con invariantes DB `committedQuantity >= 0` y `quantity >= committedQuantity`. Los traslados pendientes reservan stock al crear y liberan al cancelar; el despacho consume físico y libera compromiso. Ventas rápidas y POS descuentan solo lo disponible mediante lectura de ambos campos, condición atómica y rechazo de venta concurrente; `adjustStockAtomic` protege el comprometido y el endpoint de saldo expone físico/comprometido/disponible. Evidencia: ADR-0013, `prisma-inventory.repository.stock.spec.ts`, `prisma-inventory.repository.transfer.spec.ts`, `quick-sale.service.spec.ts`, `pos-sale.service.spec.ts`, `stock.service.spec.ts` y `StockMovementsView.tsx`.
- [x] **INV-016 — Ubicación de producto.** VALIDATED dentro del límite de ADR-0012: stock por almacén, no por bin. El detalle comunica ese límite explícitamente y mantiene el árbol como estructura física; verificado en `warehouse-layout.spec.ts`. No se ha implementado ni se promete asignación de productos/lotes a bins.
- [x] **INV-017 — Reposición coherente y accionable.** VALIDATED. La UI lista cada faltante con producto, almacén, existencia, mínimo y cantidad sugerida. El umbral por almacén (`ReorderPoint`) prevalece sobre `minStock`/`maxStock` del producto en el resumen de almacén; la salud global sigue usando límites de producto. El operador es `<=` en salud y en `findLowStock`. Cubierto por `prisma-inventory.repository.low-stock.spec.ts` (umbral exacto) e `inventory-summary.service.spec.ts` (precedencia local).
- [x] **INV-018 — Invariantes de baja/reactivación.** VALIDATED. Crear ubicación exige padre activo del mismo almacén; desactivar/eliminar bloquea hijos activos; desactivar el almacén default y reactivar bajo una sucursal inactiva se rechazan. `storage-location.service.spec.ts`, `warehouse.service.spec.ts` e `inventory-integrity.spec.ts` cubren las invariantes antes de mutar.
- [x] **INV-019 — Generador de ubicaciones.** VALIDATED. El límite cuenta pasillos, estantes, niveles y bins; la generación corre en transacción serial con reintento ante conflicto de unicidad y reutiliza nodos existentes activos del tipo esperado. `storage-location.service.spec.ts` e `inventory-integrity.spec.ts` cubren el conteo total y el rechazo sin escritura.
- [x] **INV-020 — Precisión y agregación de unidades.** VALIDATED. API suma cantidades con aritmética decimal sin redondeo monetario; UI conserva decimales y etiqueta sumas mixtas sin conversión, sin contadores intermedios engañosos. Regresión de suma 1842.375001 aprobada en `inventory-summary.service.spec.ts`; cantidades 0.123456 y 640.125 y advertencia de unidades verificadas en navegador.
- [x] **INV-021 — Caché de operaciones físicas.** VALIDATED. Despachar, recibir y cancelar traslado invalidan transferencias, saldos, movimientos (global y por producto), inventario, producto, puntos de reposición y almacenes; los ajustes invalidan las mismas familias y los resúmenes se refrescan por prefijo. `stock-hooks.spec.tsx` y `stock-operations.spec.ts` verifican refresco tras operación.
- [x] **INV-022 — Caché de catálogo y refresco.** VALIDATED. Crear/editar/eliminar categoría invalida `categories`, `inventory` y `product`; el refresco de la lista espera en paralelo el resumen (`Promise.all` en `InventoryListView`). `category-hooks.spec.tsx` cubre la invalidación de categorías/productos y `inventory-summary.spec.tsx` el refresco por prefijo.
- [x] **INV-023 — Estados de lectura físicos.** VALIDATED. Low-stock, resumen, inventario, almacenes, sucursales, movimientos, árbol de ubicaciones y transferencias distinguen carga, vacío confirmado y error con reintento sin señales verdes falsas; las listas conservan datos visibles ante fallos de refresco. Evidencia: `ReorderPointListView.tsx`, `InventorySummaryCards.tsx`, `StorageLocationTree.tsx`, `TransferListView.tsx`, `reorder-point-low-stock.spec.tsx`, `stock-operations.spec.ts` y `transfer-read-state.spec.tsx` (403 sin lista vacía falsa).
- [x] **INV-024 — Estados de lectura de catálogo y auxiliares.** VALIDATED. `getReadErrorKind`/`ReadErrorAlert` distinguen 403, 404, desconexión y fallo desconocido; el botón de reintento se omite en 403. Se aplicó a listado de inventario, ficha de tercero, departamentos, empleados, tasas de cambio e impuestos; las listas conservan datos si ya existen y `ReadErrorAlert` se cubre en `tests/unit/core/read-error.spec.tsx`.
- [x] **INV-025 — Edición del almacén.** VALIDATED. Precarga nombre/código/sucursal, cancelar descarta cambios y reabrir recupera los datos reales. Guardar conserva código/sucursal; comprobado con bindings TanStack reales y Playwright en escritorio y móvil (`warehouse-branch.spec.tsx`, `warehouse-layout.spec.ts`).
- [x] **INV-026 — Historial completo consultable.** VALIDATED con API simulada. Filtros por producto, almacén, sucursal, búsqueda y fechas se aplican antes de paginar; total real, orden estable e identidades dadas de baja preservadas. DTO rechaza fechas/páginas/tipos inválidos. `prisma-inventory.repository.movements.spec.ts` cubre página 21 de 650 registros e identidades inactivas; Playwright verifica fechas/sucursal y reinicio de página al filtrar.
- [x] **INV-027 — Auditoría de estado anterior.** VALIDATED. El interceptor precarga el estado real antes de mutar mediante un mapa de modelos, resuelve `entityId` y `resource` de la ruta, redacta claves sensibles y nunca usa el body como `before`. Registra actor, tenant, recurso, acción, antes/después, IP y user-agent; `before` es `null` en CREATE y el estado persistido en UPDATE/DELETE. Cobertura: `audit.interceptor.spec.ts` (8 pruebas: estado previo real, redacción, tenant y GET ignorado), `audit.service.spec.ts` e integración `auto-audit.spec.ts` (CREATE consultable).

## P1/P2 — catálogo y medios

- [x] **INV-028 — Límites de stock nulos.** VALIDATED. El payload envía `0` para mínimo/reposición vacíos y `null` solo para máximo; los DTO rechazan `null` en campos obligatorios. `catalog-validation.spec.ts` e `inventory-integrity.spec.ts` cubren el contrato y `product-detail-edit.spec.tsx` el formulario.
- [x] **INV-029 — Validación de producto y conversión.** VALIDATED. `productFormSchema` valida creación/edición y el factor de conversión rechaza 0, negativos, NaN e infinito sin sustituirlos por 1. `catalog-validation.spec.ts` (14 pruebas) y `product-detail-edit.spec.tsx` aprobados.
- [x] **INV-030 — Barcode y generación interna.** VALIDATED. Los DTO limitan el barcode a ASCII imprimible compatible con CODE128; el endpoint interno genera EAN-13 con secuencia y reintento/conflicto recuperable, y la ficha/etiqueta permite generar e imprimir para un producto existente. `inventory-integrity.spec.ts`, `internal-barcode.spec.ts`, `prisma-inventory.repository.product.spec.ts` y `product-barcode-label.spec.tsx` aprobados.
- [x] **INV-031 — Imagen legacy.** VALIDATED. `toProduct` proyecta `imageUrl` y la ficha la usa como fallback cuando la galería está vacía; la galería la muestra como imagen legacy borrable sin migración destructiva. Regresión añadida en `prisma-inventory.repository.product.spec.ts` para `findProductById` y `updateProduct`.
- [x] **INV-032 — Galería y carga parcial.** VALIDATED. Picker y galería aceptan solo JPG/PNG/WebP/GIF ≤5 MB y explican los archivos omitidos; upload/delete muestran error recuperable. La API deduplica por checksum, persiste todos los registros en una transacción, limpia objetos subidos si falla y respeta el máximo de 3. `product-image.controller.spec.ts`, `product-image-picker.spec.tsx` y `product-image-gallery.spec.tsx` cubren formatos, deduplicación, rollback y feedback.
- [x] **INV-033 — Jerarquía de categorías.** VALIDATED. La edición envía `parentId: null` al quitar el padre; la API valida existencia y tenant del padre y rechaza ciclos/autorreferencias antes de escribir. `inventory-integrity.spec.ts` cubre ciclo rechazado y desvinculación con `null`; `product-category.service.spec.ts` cubre padre ajeno/inexistente.
- [x] **INV-034 — Unicidad de SKU por empresa.** VALIDATED. La migración `20261115000001_scope_product_sku_to_tenant` está aplicada en la base local controlada: reemplaza el índice global por `products_tenant_id_sku_key`. Política: el SKU no se reutiliza tras baja lógica; permanece reservado para preservar la trazabilidad histórica. `tests/integration/inventory/product-sku.spec.ts` **3/3**: duplicado en el mismo tenant → 409, mismo SKU en otro tenant → 201 y SKU de producto dado de baja → 409.
- [x] **INV-035 — Ordenamientos reales.** VALIDATED. Solo SKU, nombre, costo y precio se anuncian como ordenables; la API mapea esos campos (incluido `averageCost → costPrice`), ignora los no soportados y añade `id` como desempate estable. La agrupación no ofrece controles de orden. `prisma-inventory.repository.product.spec.ts` cubre los órdenes y el desempate.
- [x] **INV-036 — Historia de costo.** VALIDATED. Producto e historia se escriben en la misma transacción; solo se inserta una entrada cuando `costPrice` cambia realmente y cada entrada conserva `createdAt` como contexto temporal. `prisma-inventory.repository.product.spec.ts` verifica que enviar el mismo costo no crea historia y que un cambio sí la crea.
- [x] **INV-037 — Contexto multi-almacén del producto.** VALIDATED. El detalle lista existencias por almacén con su unidad y enlace al historial filtrado; carga, error con reintento y ausencia de stock se distinguen. `product-detail-edit.spec.tsx` verifica el desglose por almacén y su unidad.
- [x] **INV-038 — Moneda y unidad de precios.** VALIDATED. La ficha muestra moneda base de la empresa, unidad base, unidad de compra y factor; la etiqueta recibe la moneda base y la imprime. `product-barcode-label.spec.tsx` verifica el precio en `USD` y `product-detail-edit.spec.tsx` las unidades.
- [x] **INV-039 — Proveedor principal.** VALIDATED. Alta y edición exponen proveedor principal y referencia; la API valida en la misma transacción que el Partner sea `SUPPLIER`, esté activo, no esté borrado y pertenezca al tenant antes de crear/actualizar. `product-detail-edit.spec.tsx` verifica la visualización y `prisma-inventory.repository.product.spec.ts` el rechazo de un proveedor ausente/ajeno/inactivo antes de escribir.
- [x] **INV-040 — Controles según permisos.** VALIDATED. Categorías y marcas ocultan crear/editar/eliminar y carga de logo según `inventory:category:*` e `inventory:brand:*`; los formularios inline conservan manejo de errores del servidor. `catalog-permissions.spec.tsx` cubre lectores sin controles y la carga única de logo; el RBAC del servidor sigue siendo la autoridad.

## P1/P2 — vistas auxiliares aún activas

- [x] **INV-041 — Reutilizar organización al contratar.** VALIDATED. `EmployeeFormView` envía `departmentId`/`positionId` seleccionados y solo manda estructura nueva cuando el usuario la crea explícitamente; el hook ya no recrea departamento/cargo. `employee-fixes.spec.tsx` verifica una única llamada con IDs existentes sin propiedades `department`/`position`, y otra con estructura nueva explícita.
- [x] **INV-042 — Alta laboral atómica y recuperable.** VALIDATED. `EmployeeSetupService` valida referencias, fechas, salario y contrato dentro de una transacción `Serializable` con reintento e idempotencia por huella; la UI emite un solo `POST /tenants/:tenantId/employees/setup`. `employee-audit.spec.ts` (17 pruebas) y `employee-fixes.spec.tsx` cubren reintento con mismo ID, validación previa y ausencia de peticiones parciales.
- [x] **INV-043 — Compensación temporal.** VALIDATED. Editar el salario en una ficha existente crea un acuerdo versionado vía `POST /employment-relationships/:id/compensation/:agreementId/adjust` con fecha, moneda y motivo; el `PATCH` de identidad ya no envía `baseSalary`. `employee-fixes.spec.tsx` verifica el payload y que no se mute la identidad.
- [x] **INV-044 — Fecha de ingreso, moneda y detalle laboral.** VALIDATED. `hireDate` se envía en el `PATCH` y el hook invalida `['employee', id]` y `['employees']`; la moneda del acuerdo vigente alimenta el ajuste de compensación. `employee-fixes.spec.tsx` cubre persistencia, invalidación y moneda `EUR` del acuerdo.
- [x] **INV-045 — Ciclo laboral y contrato fijo.** VALIDATED. El contrato `FIXED_TERM` exige y envía fecha de fin, y el alta la valida en API. La baja de identidad (`DELETE` o `status: inactive`) emite `employee.deactivated`; `EmployeeLifecycleListener` termina las relaciones `PENDING/ACTIVE/SUSPENDED/ON_LEAVE` vía `ManageEmploymentUseCase` y cierra la asignación vigente con la misma fecha efectiva, filtrando tenant. La reactivación no reabre una relación `TERMINATED` (la máquina de estados solo permite `ARCHIVED`); una recontratación debe crear una relación nueva, sin inventar estados terminales. `employee.service.spec.ts` y `employee-lifecycle.listener.spec.ts` aprobadas.
- [x] **INV-046 — PATCH de proveedor sin pérdida de datos.** VALIDATED. `FichaTerceroView` envía email/teléfono general y móvil/identificación de cada contacto; los opcionales vaciados viajan como `null` explícito (borrado) y los omitidos no se tocan. El adaptador conserva metadata no enviada y aplica el contacto general al dueño. `ficha-tercero-view.spec.tsx` verifica el payload completo; `partner-corrections.spec.ts` cubre preservación y null explícito.
- [x] **INV-047 — Datos capturados de cliente.** VALIDATED. La API ya persistía identidad, contactos y dirección en el alta; ahora la ficha de proveedor también captura y muestra dirección fiscal, móvil e identificación, y el mapper de compatibilidad expone `address` desde Partner. `partner-corrections.spec.ts` verifica el mapeo; `ficha-tercero-view.spec.tsx` verifica persistencia y visualización.
- [x] **INV-048 — Paginación de terceros.** VALIDATED. `useClientsPage`/`useVendorsPage` envían `page`/`pageSize` y consumen `{data,total,page,pageSize}` del servidor; las listas navegan con el total real y reinician a la primera página al buscar o cambiar tamaño. `third-party-pagination.spec.tsx` verifica página 5 y total 145.
- [x] **INV-049 — Impuesto fijo y recuperación.** VALIDATED. `FiscalConfigView` divide por 100 solo cuando el tipo es porcentaje; un monto fijo se envía intacto y la lista lo muestra como importe sin `%`. El formulario limpia sus campos únicamente tras confirmar el guardado y conserva nombre/tasa mostrando el error del servidor si falla. `fiscal-config-view.spec.tsx` verifica ambos payloads y la retención ante fallo.
- [x] **INV-050 — Código de departamento.** VALIDATED. Se retiró el control ficticio de código de la vista, del schema y de los hooks; ya no se envía un campo que el DTO/modelo descartaban. El alta de departamento queda limitada a nombre, el contrato real de la API.
- [x] **INV-051 — Tasas y procedencia temporal.** VALIDATED. Cada tasa persiste `source` (`manual`/`sync`) y `provider`; la sincronización guarda el proveedor efectivo y la carga manual se identifica como tal. La lista muestra el proveedor por fila con «manual» como fallback y mantiene la confirmación que advierte sobre el reemplazo sin alterar documentos emitidos. Migración `20261115000003_currency_rate_provenance` aplicada. Evidencia: `currency-rate.service.spec.ts`, `exchange-rate-sync.service.spec.ts`, `currency-rate.entity.spec.ts`, `currency-rate-sync.spec.tsx` y `CurrencyRateListView.tsx`.

## P2 — legado, accesibilidad y regresiones

- [x] **INV-052 — Código sin consumidores y duplicación.** VALIDATED. Se verificaron consumidores y se eliminaron `InventoryFormView`, `ProductImageUploader`, `CreditAlertBanner`, `ExchangeRateDisplay`, `useFiscalConfig`, `useSalaryHistory` y los stores auxiliares `fiscal-config-store`/`employee-store`, junto con sus tests exclusivos. `inventory-store` permanece porque lo consumen la lista y el kardex. Typecheck sin importaciones rotas.
- [x] **INV-053 — Claves de caché por tenant.** VALIDATED. Empleados, pagos, relaciones laborales, compensación, tasas de cambio, ficha de tercero, clientes, proveedores, medios de pago, cajas y almacenes comparten ahora claves con `activeTenantId`; las invalidaciones existentes siguen funcionando por prefijo. `tests/unit/core/tenant-query-keys.spec.tsx` verifica que cambiar de empresa no reutiliza la caché de clientes/almacenes.
- [x] **INV-054 — Teclado, feedback y carga.** VALIDATED. Las cabeceras ordenables son botones con `aria-sort` y foco visible; `VirtualGrid.spec.tsx` cubre foco y dirección. Las pestañas de almacén y movimientos implementan `tablist` con flechas/Home/End. Las listas y detalles de inventario usan `ModuleSkeleton`/`TableSkeleton` en carga inicial y conservan datos durante refetch.
- [x] **INV-055 — Pruebas E2E y regresiones.** VALIDATED. `npx playwright test tests/usability/inventory --retries=0 --reporter=list` pasa 24/24 en Chromium: sucursales, almacenes, cajón de producto, código interno, barcode, precisión fraccionaria, conteo físico, reintentos, errores de lectura, stale counts y foco móvil. Incluye selectores actuales de crear/inactivo y no debilita assertions.

## Secuencia de trabajo

1. Aislamiento, contexto tenant, atomicidad y contratos de API.
2. Recepción/devoluciones y trazabilidad de operaciones.
3. Formularios, consultas/caché, catálogo e imágenes; regresiones de navegador.
4. Vistas auxiliares y consistencia temporal de empleo/terceros/localización.
5. Flujos operativos faltantes, respetando ADR y verificando todos los consumidores.
6. Validación final: typecheck API/web, suites unitarias/contrato, pruebas de navegador y revisión de diff.

## Registro de validación

- 2026-11-14: auditoría estática completa, baseline de pruebas registrada y documento creado antes de implementar.
- 2026-11-14: IN PROGRESS — integridad API, catálogo, almacenes, recepción, empleo y terceros en implementación paralela. Contexto de sesión y hooks físicos: 9 regresiones unitarias aprobadas (5 sesión, 4 stock/caché/paginación); sin cierres en esa primera tanda.
- 2026-11-14: API dirigida: **47 suites / 449 pruebas aprobadas**, más `tsc --noEmit --incremental false`. Incluye inventario, terceros, alta laboral y compras; nuevas regresiones de rollback/cascada/generador, traslados con lotes y trazabilidad, historial paginado, barcode y precisión. Transacciones simuladas: **no prueban concurrencia real en PostgreSQL**.
- 2026-11-14: Web dirigida: **20 archivos aprobados y 1 fallido; 135 pruebas aprobadas y 5 fallidas**. Fallos pendientes en `employee-fixes.spec.tsx`: etiquetas/selectores del alta, contrato fijo/salario, fecha de ingreso/caché y compensación versionada. No se retiran ni debilitan esas pruebas. Typecheck web aprobado.
- 2026-11-14: Navegador Chromium: **21/21 aprobadas** — barcode 4, drawer de producto 4, stock 11, almacenes 2. Stock cubre primer saldo, reintento con mismo ID, conteo diferencial, conflicto 409, filtros servidor, error sin falso vacío, precisión, conteo sin cambios/salida insuficiente, datos conservados tras refetch fallido, móvil/teclado y cierre bloqueado durante guardado. Capturas de móvil revisadas; sin excepciones en el escenario móvil.
- 2026-11-14: Cierres acotados: INV-008, INV-016, INV-020, INV-025 e INV-026. INV-004/005/007/012/013/018/019/021/023/054 siguen en curso: hay regresiones aprobadas, pero faltan migración local del esquema nuevo, eventos idempotentes, concurrencia real, validación integral de referencias y cobertura de todos los consumidores. No se han desplegado migraciones, creado commits ni hecho push.
- 2026-11-14: Cierres de empleo: INV-041, INV-042, INV-043 e INV-044. `employee-fixes.spec.tsx` **6/6 aprobadas** tras asociar etiquetas a controles, validar contrato fijo/salario antes de emitir, reutilizar IDs de organización, enviar `hireDate`, invalidar lista+detalle y ajustar compensación versionada. Suite web completa: **50 archivos / 251 pruebas aprobadas**; typecheck web y API aprobados; `employee-audit.spec.ts` **17/17**. INV-045 queda parcial: fecha de fin de contrato fijo cubierta, baja de identidad aún no cierra empleo/asignación.

- 2026-11-14: Cierres de recepción: INV-009 e INV-010. Se sustituyó el botón que enviaba líneas vacías por captura por línea con validación (positiva, ≤ pendiente, 4 decimales), `operationId` por lote y reintento idempotente persistido entre recargas. `purchase-receipt.spec.ts` **5/5** en Chromium; suite web **50 archivos / 251 pruebas** y typecheck web aprobados.
- 2026-11-16: Cierre de los cinco pendientes (INV-014, INV-015, INV-027, INV-034 e INV-051). Se aplicaron en la base local controlada las migraciones de compromiso/tránsito, procedencia de tasas, recurso de auditoría y una reparación aditiva para `stock_movements.operation_key` y `stock_transfers.lot_number`. API unitaria **127 suites / 890 pruebas** aprobadas; contratos **21 suites / 49 pruebas** aprobadas ejecutados dentro de la red Docker; integración nueva `product-sku.spec.ts` **3/3** y `auto-audit.spec.ts` **1/1**; web **59 archivos / 269 pruebas** aprobadas. Typecheck API limpio; typecheck web solo conserva dos imports sin uso ajenos en `DashboardView.tsx`. `stock-events.spec.ts` sigue siendo flaky por comprobar stock inmediatamente después de eventos asíncronos; T093 aísla la comprobación y los casos unitarios cubren la escritura.

Los checks se actualizarán con la prueba y el resultado específico; no con la intención de implementación.

## 2026-11-17 — Backlog web posterior a INV-055

Estado de esta sección: **RESUELTO** (2026-11-17, 20/20 WEB cerrados). Rutas relativas a `/home/egraterol/projects/atrio-erp/`.
No reabre INV-001…INV-055: esos ítems están VALIDATED. Regla: registrar primero, ejecutar build/typecheck/tests solo al implementar cada tarea.
Verificación final 2026-11-17: `npm run typecheck` OK; `npm run build` OK; `npx vitest --run` → 71 archivos / 329 tests OK.
Decisiones: WEB-002 usa `destinationWarehouseId` y deja que el schema rechace `quantity <= 0`; WEB-003 consume `sku`/`supplierId` en `PurchaseOrderFormView` (sin línea de orden porque no hay DTO de líneas); WEB-017 elimina `KardexRow` e integra `BrandLogo` en `BrandListView`; WEB-018 cierra sin lazy/guards (requiere ADR global); WEB-019 mueve 10 vistas + 5 hooks a `hr`/`localization`/`client-vendor`; WEB-020 unifica label/asterisco/error en shared form.

### Contexto ya resuelto (no volver a buscar)

- Router real del módulo: `apps/web/src/modules/inventory/index.tsx:18-36`. Monta 11 vistas: `products`, `:id`, `warehouses`, `warehouses/:id`, `branches`, `branches/:id`, `stock`, `categories`, `brands`, `transfers`, `reorder-points`; redirects en `:20-22`; nav en `:42-51`. No hay `lazy`/`Suspense` en ningún módulo de `apps/web/src/modules/**`.
- Las 10 vistas "fuera del router" **no están huérfanas**; sus dueños reales son:
  - `apps/web/src/modules/hr/index.tsx:2-6,15-20` → `DepartmentListView`, `EmployeeListView`, `EmployeeFormView`, `EmployeeDetailView`, `EmployeeWorkspaceLayout`.
  - `apps/web/src/modules/localization/index.tsx:3-4,11-12` → `FiscalConfigView`, `CurrencyRateListView`.
  - `apps/web/src/modules/client-vendor/index.tsx:2-4,10,20,34` → `ClientListView`, `VendorListView`, `FichaTerceroView`.
  No mover ni borrar sin decidir antes el cambio de propiedad de carpeta.
- Store del módulo: `apps/web/src/modules/inventory/store/inventory-store.ts` — solo `filter`, `sortColumn`, `sortDirection`, `page`, `pageSize` y setters; sin datos de servidor ni persistencia. INV-052 lo conserva deliberadamente.
- Helpers de formulario: `apps/web/src/shared/form/index.ts`, `apply-server-errors.ts:66-118` (`clearServerErrors`, `applyServerErrors`, `resolveServerErrorMessage`), `styles.ts:1-2` (`controlClass`). Binds en `form-input.tsx`, `form-select.tsx`, `form-combobox.tsx`, `form-field.tsx`, etc.
- Schemas: `apps/web/src/shared/validation/{product,stock-adjustment,transfer,warehouse,storage-location,reorder-point,employee-form,client,vendor,ficha-tercero,branch,category,brand,currency-rate,tax}.ts`.
- Cliente HTTP: `apps/web/src/shared/lib/api/client.ts:8-12,36-42` (axios, `baseURL`, interceptor de tenant). No fija `Content-Type`.
- Token de error canónico: `text-error`, definido por `--color-error` en `apps/web/src/styles/globals.css:27`. No existe `--color-danger`/`text-danger`.
- Claves de caché que deben mantenerse: `['inventory','list',...]` (`hooks/useInventoryList.ts:39`), `['inventory','products','all',...]` (`:63`), `['inventory','summary',tenantId]` (`useInventorySummary.ts:27`), `['product', id, tenantId]` (`useProduct.ts:10`), `['product-images', id, tenantId]` (`useProductImage.ts:20`), `['warehouses', tenantId, 'summary', id]` (`useWarehouses.ts:63`), `['stock-balances', tenantId]` (`useStockMovements.ts:71`), `['departments', tenantId]` (`useDepartments.ts:18`).
- Selector reactivo de tenant ya usado en el módulo: `useTenantStore((state) => state.activeTenantId)` (p. ej. `useProductImage.ts:18`, `useCreateWarehouse.ts:7`). El antipatrón `getState()` solo aparece en 2 lugares: `useDepartments.ts:12` y `EmployeeListView.tsx:14`.
- Tests existentes donde conviene apoyarse:
  - `apps/web/tests/unit/inventory/transfer-read-state.spec.tsx`
  - `apps/web/tests/unit/inventory/product-image-gallery.spec.tsx`
  - `apps/web/tests/unit/inventory/product-image-picker.spec.tsx`
  - `apps/web/tests/unit/inventory/product-detail-edit.spec.tsx`
  - `apps/web/tests/unit/inventory/create-errors.spec.tsx`
  - `apps/web/tests/unit/inventory/employee-fixes.spec.tsx`
  - `apps/web/tests/unit/inventory/reorder-point.spec.tsx`
  - `apps/web/tests/unit/inventory/reorder-point-low-stock.spec.tsx`
  - `apps/web/tests/unit/inventory/stock-hooks.spec.tsx`
  - `apps/web/tests/unit/inventory/warehouse-branch.spec.tsx`
  - `apps/web/tests/unit/inventory/catalog-form-validation.spec.tsx`
  - `apps/web/tests/unit/core/tenant-query-keys.spec.tsx`
  - `apps/web/tests/unit/purchases/purchase-order-form.spec.tsx`
  - `apps/web/tests/usability/inventory/stock-operations.spec.ts`
- Comandos de verificación (no ejecutados al registrar):
  - `cd apps/web && npm run typecheck`
  - `cd apps/web && npx vitest --run tests/unit/inventory`
  - `cd apps/web && npx vitest --run tests/unit/core/tenant-query-keys.spec.tsx`
  - `cd apps/web && npx playwright test tests/usability/inventory --retries=0 --reporter=list`
  - No existe `package.json` en la raíz del repo; trabajar desde `apps/web`.

### No hacer / ya validado (evita retrabajo)

- `productFormSchema` **ya valida** `minStock <= maxStock` y `reorderPoint <= maxStock` en `apps/web/src/shared/validation/product.ts:26-32`. No añadir otra validación.
- `useFichaTercero.ts:55-56` usa `/client-vendor/{clients|vendors}` de forma intencional (legacy adapter, INV-046/INV-047). No migrar sin ADR.
- `components/KardexRow.tsx` no tiene consumidores fuera de su definición. `components/BrandLogo.tsx` solo es importado por `apps/web/tests/unit/inventory/BrandLogo.spec.tsx:3`.
- `ProductImagePicker.tsx:19-23` **ya** revoca sus object URLs; copiar ese patrón, no inventar otro.
- INV-025 validó la precarga de edición de almacén (`WarehouseDetailView.tsx:76-78` usa `form.reset(initialValues)` dentro de `useEffect`). No reescribir ese flujo.
- No introducir guards/lazy solo en inventory sin decisión global: ningún otro módulo lo hace.

### P0 — correcciones funcionales

- [x] **WEB-001 — Tenant reactivo en departamentos y lista de empleados.**
  - Archivos: `apps/web/src/modules/inventory/hooks/useDepartments.ts:11-13,16,29`; `apps/web/src/modules/inventory/views/EmployeeListView.tsx:9,14-15`.
  - Evidencia: `return useTenantStore.getState().activeTenantId;` y `const tenantId = useTenantStore.getState().activeTenantId;`.
  - Acción: sustituir ambos por `useTenantStore((state) => state.activeTenantId)`.
  - Aceptación: al cambiar de empresa, `queryKey` cambia y no se emiten peticiones con el tenant anterior.
  - Verificación: `npx vitest --run tests/unit/core/tenant-query-keys.spec.tsx` y nueva aserción en `tests/unit/inventory/employee-fixes.spec.tsx`.

- [x] **WEB-002 — Reposición → traslado: origen, cantidad y parámetros.**
  - Archivos: `apps/web/src/modules/inventory/views/ReorderPointListView.tsx:143-155`; `apps/web/src/modules/inventory/views/TransferListView.tsx:30-35,51-57,271-282,294-296`.
  - Evidencia: `params.set('warehouseId', alert.warehouseId)` (`:149`) es el almacén con falta (origen), pero `TransferListView.tsx:278` lo lee como `destinationWarehouseId`; `quantity: preselection.quantity || '1'` (`:56`) convierte `0` en `1`.
  - Acción: enviar/leer `fromWarehouseId` (aceptar `warehouseId` como alias legacy solo hacia origen); dejar destino vacío para que lo elija el operador; usar `params.get('quantity') ?? ''` sin `|| '1'` y dejar que `transferFormSchema` rechace `0`/vacío.
  - Aceptación: `?productId=p&warehouseId=w&quantity=2` abre el drawer con producto, **origen** `w` y cantidad `2`; `quantity=0` muestra `Ingresa una cantidad mayor que cero`.
  - Verificación: ampliar `tests/unit/inventory/transfer-read-state.spec.tsx` y `tests/unit/inventory/reorder-point.spec.tsx`; regresión en `tests/usability/inventory/stock-operations.spec.ts`.

- [x] **WEB-003 — Contrato fantasma `/purchasing/new?sku=&supplierId=`.**
  - Archivos: `apps/web/src/modules/inventory/views/ReorderPointListView.tsx:145-154`; `apps/web/src/modules/purchases/views/PurchaseOrderFormView.tsx`; `apps/web/src/modules/purchases/index.tsx:15` (ruta `new` → `PurchaseOrderFormView`).
  - Evidencia: el emisor setea `sku` (`:146`) y `supplierId` (`:151-153`); el receptor no usa `useSearchParams`.
  - Acción: decidir y aplicar una: consumir `supplierId`/`sku` en `PurchaseOrderFormView` para precargar proveedor/producto, o eliminar ambos parámetros del emisor. No dejar parámetros sin consumidor.
  - Aceptación: no hay query params emitidos que ningún receptor lea.
  - Verificación: `npx vitest --run tests/unit/purchases/purchase-order-form.spec.tsx`.

- [x] **WEB-004 — Fuga de object URLs en la galería de producto.**
  - Archivos: `apps/web/src/modules/inventory/components/ProductImageGallery.tsx:1,45,72-83,96-117`; patrón a copiar: `apps/web/src/modules/inventory/components/ProductImagePicker.tsx:19-23`.
  - Evidencia: `URL.createObjectURL(file)` en `:80`; revoke solo en `removePending` (`:97`) y tras upload exitoso (`:111`). No hay `useEffect` de limpieza al desmontar.
  - Acción: añadir `useEffect` con cleanup que revocaría todas las URLs de `pendingImages` al unmount (usar ref para evitar closure obsoleto).
  - Aceptación: test con spy donde, tras `unmount()`, `revokeObjectURL` se llama una vez por preview pendiente.
  - Verificación: ampliar `tests/unit/inventory/product-image-gallery.spec.tsx`.

- [x] **WEB-005 — Invalidación asimétrica de imágenes de producto.**
  - Archivo: `apps/web/src/modules/inventory/hooks/useProductImage.ts:17-85` (mutaciones en `:30-45`, `:47-62`, `:64-74`, `:76-86`).
  - Evidencia: `useUploadProductImage`/`useDeleteProductImage` invalidan solo `['product', id]`; `useUploadProductImages`/`useDeleteProductImageById` invalidan solo `['product-images', id]`.
  - Acción: las 4 mutaciones debeninvalidar `['product', id]`, `['product-images', id]` e `['inventory']`; usar `tenantId` del store en las claves para alinear con `['product-images', id, tenantId]`.
  - Aceptación: upload o borrado por cualquiera de los 4 endpoints refresca galería, ficha y lista.
  - Verificación: `tests/unit/inventory/product-image-gallery.spec.tsx` y `tests/unit/inventory/product-detail-edit.spec.tsx`.

- [x] **WEB-006 — Invalidación incompleta al crear producto/almacén.**
  - Archivos: `apps/web/src/modules/inventory/hooks/useCreateProduct.ts:11-13`; `apps/web/src/modules/inventory/hooks/useCreateWarehouse.ts:13-16`.
  - Comparar: `useUpdateProduct.ts:12-14` y `useUpdateWarehouse.ts:19-22`.
  - Acción: crear producto debe invalidar todas las variantes de `['inventory', ...]` y `['product']`; crear almacén debe añadir `['warehouses', tenantId, 'summary', id]`, `['stock-balances']` e `['inventory']`.
  - Aceptación: después de crear, lista/resumen/saldos muestran el nuevo registro sin recargar.
  - Verificación: `tests/unit/inventory/create-errors.spec.tsx`, `warehouse-branch.spec.tsx`, `stock-hooks.spec.tsx`.

- [x] **WEB-007 — Mutaciones de ubicación no refrescan cabecera de almacén.**
  - Archivo: `apps/web/src/modules/inventory/hooks/useStorageLocations.ts:44-99` (4 `onSuccess` en `:54-56,66-68,83-85,96-98`).
  - Evidencia: solo invalidan `locationsKey(tenantId, warehouseId)`; la vista/detail usa `['warehouses', tenantId, 'summary', id]` (`useWarehouses.ts:63`).
  - Acción: añadir invalidación de `['warehouses', tenantId]` y de la clave `summary` del almacén en las 4 mutaciones.
  - Aceptación: crear/generar/editar/borrar ubicación actualiza el resumen y el árbol sin navegar.
  - Verificación: `tests/unit/inventory/warehouse-branch.spec.tsx` y `tests/usability/inventory/warehouse-layout.spec.ts`.

- [x] **WEB-008 — `Content-Type: multipart/form-data` forzado en FormData.**
  - Archivos: `apps/web/src/modules/inventory/hooks/useBrands.ts:58-63`; `apps/web/src/modules/inventory/hooks/useProductImage.ts:33-38,50-55`; referencia `apps/web/src/shared/lib/api/client.ts:8-12`.
  - Acción: quitar la cabecera explícita en los 3 `api.post`; axios debe dejar que el navegador genere el boundary.
  - Aceptación: no se envía `Content-Type` manual en peticiones con `FormData`; upload real de logo/imágenes sigue funcionando.
  - Verificación: unitario de hooks + `tests/usability/inventory/product-barcode.spec.ts`.

### P1 — consistencia y UX

- [x] **WEB-009 — Sustituir `UNSAFE_LocationContext`.**
  - Archivo: `apps/web/src/modules/inventory/views/TransferListView.tsx:1-3,271-273`.
  - Evidencia: `import { UNSAFE_LocationContext } ...`; `useContext(UNSAFE_LocationContext)` con fallback a `window.location.search`.
  - Acción: usar `const [location] = useSearchParams()` (o `useLocation()`), como `StockMovementsView.tsx:2,27` y `WarehouseListView.tsx:3,27`.
  - Aceptación: sin imports `UNSAFE_*`; deep links siguen preseleccionando.
  - Verificación: `tests/unit/inventory/transfer-read-state.spec.tsx`.

- [x] **WEB-010 — Quitar foco por `setTimeout(80)`.**
  - Archivo: `apps/web/src/modules/inventory/views/TransferListView.tsx:85-91`.
  - Acción: usar `autoFocus` en el control `transfer-origin-warehouse` o un `ref` con focus en mount; eliminar el temporizador.
  - Aceptación: el foco cae en origen sin timers; no parpadeo.
  - Verificación: test de foco en `transfer-read-state.spec.tsx` y `tests/usability/inventory/stock-operations.spec.ts`.

- [x] **WEB-011 — Moneda obsoleta `VED` en alta de empleado.**
  - Archivo: `apps/web/src/modules/inventory/views/EmployeeFormView.tsx:44-48` (`{ value: 'VED', label: 'VED' }`).
  - Acción: cambiar a `VES` o derivar de `baseCurrency` con fallback `VES`, igual que `ProductDetailView.tsx:83`, `InventoryListView.tsx:44`, `StockMovementsView.tsx:46`.
  - Aceptación: el select no ofrece `VED`.
  - Verificación: `tests/unit/inventory/employee-fixes.spec.tsx`. Nota: mocks antiguos usan `VED` en `inventory-summary.spec.tsx:98`, `product-create-brand.spec.tsx:28`, `create-errors.spec.tsx:19` y `tests/usability/keyboard/helpers.ts:48`; no cambiar esos mocks salvo que el contrato cambie.

- [x] **WEB-012 — Unificar tokens de error.**
  - Archivos con `text-danger`: `apps/web/src/modules/inventory/views/ProductDetailView.tsx:249,250,318,434,523`.
  - Archivos con `text-red-500`: `apps/web/src/modules/inventory/views/EmployeeListView.tsx:110`; `ClientListView.tsx:228`; `DepartmentListView.tsx:100`; `FiscalConfigView.tsx:114`; **y el helper compartido** `apps/web/src/shared/form/form-field.tsx:38`.
  - Acción: reemplazar todos por `text-error` (token definido en `apps/web/src/styles/globals.css:27`). Corregir también el helper, o todos los formularios seguirán rojos con token distinto.
  - Aceptación: `grep -R "text-danger\|text-red-500" apps/web/src/modules/inventory apps/web/src/shared/form` devuelve 0.
  - Verificación: typecheck + tests unitarios de las vistas tocadas.

- [x] **WEB-013 — Consolidar `serverMessage()` local.**
  - Archivos: `apps/web/src/modules/inventory/views/BranchListView.tsx:31-39`; `BranchDetailView.tsx:21-29`; `BrandListView.tsx:21-29`.
  - Acción: usar `resolveServerErrorMessage(applyServerErrors(form, error), fallback)` de `apps/web/src/shared/form/apply-server-errors.ts:66-118`, o mover un único helper a `apps/web/src/shared/form/errors.ts`.
  - Aceptación: no hay 3 copias; errores por campo siguen mapeados y no se duplica el mensaje general.
  - Verificación: `tests/unit/inventory/create-errors.spec.tsx` y `fiscal-config-view.spec.tsx`.

- [x] **WEB-014 — Unificar precisión de cantidades (`step`).**
  - Archivos: `apps/web/src/modules/inventory/views/ProductDetailView.tsx:401,409,416,423` (`step="any"`); `InventoryListView.tsx:256-259` (`0.000001` / `0.01`); `components/StockAdjustmentForm.tsx:89` (`any`); `CurrencyRateListView.tsx:154-155` (`any`); `TransferListView.tsx:581` (`0.01`).
  - Contexto: INV-020 exige conservar decimales y la API suma con aritmética decimal; no redondear a 2 si el dato tiene 6.
  - Acción: definir un único valor por tipo de campo (precio/cantidad/tasa) y aplicarlo en alta y edición del mismo campo.
  - Aceptación: alta y edición de producto usan el mismo `step`; cantidades fraccionarias siguen entrando.
  - Verificación: `tests/unit/inventory/catalog-form-validation.spec.tsx` y `tests/usability/inventory/stock-operations.spec.ts`.

- [x] **WEB-015 — Invalidación de compensación sin consumidor.**
  - Archivo: `apps/web/src/modules/inventory/hooks/useEmployees.ts:238-273` (`useCurrentCompensation` en `:238-249`, `useAdjustCompensation` en `:251-273`).
  - Evidencia: `current-compensation` se consulta con `['current-compensation', relationshipId, tenantId]` (`:241`) pero se invalida sin tenant (`:269`); `employee-compensation-history` (`:270`) no tiene ningún `useQuery` en `apps/web/src` (búsqueda completa: 1 sola coincidencia).
  - Acción: incluir `tenantId` en ambas invalidaciones y, para `employee-compensation-history`, implementar el query o retirar la invalidación muerta.
  - Aceptación: cero claves invalidadas sin consumidor; cero invalidaciones multi-tenant imprecisas.
  - Verificación: `tests/unit/inventory/employee-fixes.spec.tsx`.

- [x] **WEB-016 — Limpiar parámetros de deep-link al cerrar el drawer de traslado.**
  - Archivo: `apps/web/src/modules/inventory/views/TransferListView.tsx:282,294-296,526,633-653`.
  - Evidencia: `closeForm = () => setShowForm(false)` no limpia la URL; `preselection` se recalcula de los params en cada render (`:271-280`), así que reabrir con `+` reaplica la preselección anterior.
  - Acción: al cerrar, limpiar `productId`/`warehouseId`/`fromWarehouseId`/`quantity` con `setSearchParams(..., { replace: true })`, salvo que se decida explícitamente conservar el deep-link.
  - Aceptación: cerrar y volver a abrir con `+` muestra formulario vacío.
  - Verificación: `tests/unit/inventory/transfer-read-state.spec.tsx`.

### P2 — deuda / decisión

- [x] **WEB-017 — Componentes huérfanos.**
  - `apps/web/src/modules/inventory/components/KardexRow.tsx`: sin consumidores; eliminar.
  - `apps/web/src/modules/inventory/components/BrandLogo.tsx`: solo lo usa `apps/web/tests/unit/inventory/BrandLogo.spec.tsx:3`. Decidir: integrarlo en `BrandListView.tsx:269-270` (donde hoy hay `<img>` directo con fallback ausente) o borrar componente + test. Recomendación: integrar.
  - Aceptación: no queda componente sin consumidor productivo.
  - RESUELTO 2026-11-17: `KardexRow.tsx` eliminado; `BrandLogo.tsx` integrado en `BrandListView.tsx`.

- [x] **WEB-018 — Carga diferida y guards del router.**
  - Archivo: `apps/web/src/modules/inventory/index.tsx:1-34` importa 11 vistas de forma eager y no aplica guardas.
  - Restricción: ningún otro módulo usa `lazy`/`Suspense`; esto requiere decisión arquitectónica, no cambio aislado.
  - Acción: si se aprueba, aplicar patrón global; si no, cerrar explícitamente como "no aplica" y no reabrir.
  - RESUELTO 2026-11-17: no aplica en este lote; sin cambios en el router, requiere ADR global.

### Traza de las 3 categorías del reporte original

| Categoría del reporte | Estado en este backlog | Tareas |
|---|---|---|
| Fricción del Flujo de Reposición a Transferencia | Cubierta | WEB-002 (origen/cantidad/params), WEB-003 (contrato con compras), WEB-010 (foco), WEB-016 (params al cerrar) |
| Mezcla de Dominios | Faltaba como tarea explícita; añadida | WEB-019 |
| Inconsistencias de UI y Validación | Cubierta de forma dispersa; se refuerza con tarea explícita | WEB-011, WEB-012, WEB-013, WEB-014, WEB-015, WEB-020. La validación `min <= max` **no** se rehace: ya está en `apps/web/src/shared/validation/product.ts:26-32` |

### P1 adicional — reunificación de UI y validación

- [x] **WEB-020 — Marcadores `required` y labels divergentes.**
  - Archivos: `apps/web/src/modules/inventory/views/VendorListView.tsx:628-662` (`Field` local con `*` en `text-error` y `<p id={...}-error>` propio); `apps/web/src/shared/form/form-field.tsx:29-41` y `apps/web/src/shared/ui/FieldLabel.tsx:10-19` (canonical: `FieldLabel` + `FormField`); `ClientListView.tsx:113-145` y `EmployeeFormView.tsx:331-333,468` (labels hardcoded en español).
  - Evidencia: el mismo formulario usa dos implementaciones de label/asterisco y dos formatos de mensaje de error; los labels mezclan `t(...)` con texto fijo.
  - Acción: eliminar el `Field` local de `VendorListView` y usar `FormInput`/`FormField`/`FieldLabel`; pasar los labels hardcoded a claves i18n existentes (o añadirlas) sin cambiar el contrato API.
  - Aceptación: un solo componente dibuja label + `*` + error en el módulo; no hay labels literales nuevos.
  - Verificación: `npx vitest --run tests/unit/shared/form` y `tests/unit/inventory/create-errors.spec.tsx`.

### P2 adicional — propiedad de dominio

- [x] **WEB-019 — Mezcla de dominios: vistas y hooks de RRHH/localización/terceros dentro de `inventory`.**
  - Vistas a reubicar: `apps/web/src/modules/inventory/views/DepartmentListView.tsx`, `EmployeeListView.tsx`, `EmployeeFormView.tsx`, `EmployeeDetailView.tsx`, `EmployeeWorkspaceLayout.tsx`, `FiscalConfigView.tsx`, `CurrencyRateListView.tsx`, `ClientListView.tsx`, `VendorListView.tsx`, `FichaTerceroView.tsx`.
  - Hooks a reubicar: `apps/web/src/modules/inventory/hooks/useEmployees.ts`, `useDepartments.ts`, `useFichaTercero.ts`, `useCurrencyRates.ts`, `useTaxes.ts` (este último además se consume fuera: `apps/web/src/modules/cash/views/CashAuditView.tsx:13`, `apps/web/src/core/components/StatusBar.tsx:3`).
  - Consumidores a actualizar: `apps/web/src/modules/hr/index.tsx:2-6,15-20`; `apps/web/src/modules/localization/index.tsx:3-4,11-12`; `apps/web/src/modules/client-vendor/index.tsx:2-5,10,20,34`.
  - Tests a actualizar: `apps/web/tests/unit/inventory/employee-fixes.spec.tsx:8-9`, `create-errors.spec.tsx:7`, `ficha-tercero-view.spec.tsx:4`, `fiscal-config-view.spec.tsx:3`, `currency-rate-sync.spec.tsx:3`, `client-create.spec.tsx:4`, `tests/unit/modules/EmployeeWorkspaceLayout.spec.tsx:22`.
  - Acción: mover cada archivo a su módulo dueño (`modules/hr`, `modules/localization`, `modules/client-vendor`) y reescribir imports; o, si se decide conservar la co-ubicación, documentar la excepción y cerrar la tarea sin mover nada.
  - Aceptación: cero imports cruzados desde otros módulos hacia `modules/inventory/(views|hooks)` para código que no sea de inventario; typecheck limpio.
  - Verificación: `npm run typecheck` + `npx vitest --run tests/unit/inventory tests/unit/modules`.

### Orden de ejecución sugerido

1. WEB-001, WEB-002, WEB-003 (corrección de datos y tenant).
2. WEB-004…WEB-008 (ciclo de vida de imágenes, caché y multipart).
3. WEB-009…WEB-016 y WEB-020 (UX/formularios/validación).
4. WEB-017, WEB-018, WEB-019 (decisión de deuda y propiedad de dominio).
5. Verificación final: `npm run typecheck`, `vitest` de inventario + purchases + shared/form + modules, Playwright `tests/usability/inventory`, revisión de `git diff`.

## 2026-11-17 — Cierre de Compras v1 y seed operativo

Estado: **RESUELTO** (2026-11-17). Continúa WEB-003 sin crear specs nuevas: el contrato de líneas que antes no existía ahora sí existe y el deep link tiene consumidor real.

- [x] **PUR-001 — Contrato v1 de líneas en órdenes de compra.** `CreatePurchaseOrderLineDto` valida `productId`/`warehouseId` UUID, `quantity > 0` con 4 decimales, `unitCost >= 0` y `taxRate` 0..100. `PurchaseOrderService` deriva subtotal/impuesto/total desde líneas y valida tenant de producto y almacén; la ruta legacy sin `lines` queda intacta. Sin v2 ni migración.
- [x] **PUR-002 — Reposición → orden con líneas.** `ReorderPointListView` emite `sku`, `productId`, `supplierId`, `quantity` y `warehouseId`; `PurchaseOrderFormView` precarga proveedor/producto, agrega líneas editables, calcula totales y envía `lines`. `quantity=0` o inválido se normaliza a `1` en el form para cumplir `IsPositive`.
- [x] **PUR-003 — Seed ejecutado.** `npm run prisma:seed` aprobado: 5 proveedores (Partner + legacy Vendor), 12 productos con stock/lotes/proveedor principal y lista de precios de compras. No se modificó `apps/api/prisma/seed.ts`.
- [x] **PUR-004 — Dominios separados.** `client-vendor` conserva el alta/edición de proveedores y `purchases` la transacción; `supplierId` y `vendorId` son el mismo Partner. No se movió `useVendors` a `client-vendor`: el usuario lo difirió explícitamente.
- [x] **PUR-005 — Regresión de traslado estabilizada.** `transfer-read-state.spec.tsx` espera ahora el vaciado asíncrono de los query params tras crear; `TransferListView` sí los limpia. Sin cambiar el componente.

Verificación final 2026-11-17: API `npx tsc --noEmit --incremental false` OK y `npx jest --runInBand --silent` → **172 suites / 1076 tests OK** con Redis temporal en `127.0.0.1:6379` (contenedor levantado solo para la corrida y retirado después; sin Redis local la suite se cuelga en BullMQ). Web `npm run typecheck` OK, `npm run build` OK y `npx vitest --run` → **71 archivos / 333 tests OK**. `git diff --check` OK. Sin commit.
