# Flujo maestro de registro y operación — Documento único de la verdad (v1)

> **Estado:** fuente única de referencia para auditar el sistema.
> `docs/archive/flujo-a-evaluar.md` queda **congelado en solo lectura** como registro histórico: no se edita ni se sobrescribe.
> Aquí cada regla está **cerrada**. Lo que no se implementa en v1 aparece en §17 con sus nombres de campo reservados, para no perderlo por límites de contexto.
> Convenciones: enumeraciones en MAYÚSCULAS; `campo?` = opcional; `Tenant` = empresa; `documentCurrency` = moneda del documento.

---

## 0. Reglas globales

1. **Moneda de trabajo.** Los precios maestros viven en `referenceCurrency`; los costos en `costCurrency = referenceCurrency`; `documentCurrency = baseCurrency`, salvo que la sucursal tenga `referenceCurrencyOverride?`, que en ese caso manda.
2. **Conversión.** Toda conversión guarda `fromCurrency`, `toCurrency`, `exchangeRate`, `rateSource`, `rateSnapshotAt` y `createdBy`. Un documento emitido conserva sus snapshots y **nunca se reconvierte**.
3. **Snapshots.** Toda línea con impacto fiscal o de inventario guarda `productId`, `inventoryBehavior`, `unitPriceSnapshot`, `costSnapshot`, `taxId`, `taxCode`, `taxRateSnapshot` y `exchangeRateSnapshot`.
4. **Redondeo.** `ROUND_HALF_UP` a los decimales de `documentCurrency`, **por línea**. El impuesto se calcula sobre la base ya redondeada. Los totales son suma de líneas redondeadas. Si una conversión deja residual, se imputa `±1` unidad mínima a la línea de mayor monto (`roundingResidualAppliedTo?`).
5. **Idempotencia.** `operationId` obligatorio en compras, producción/consumo, traslados, conversión de pedido, facturas y anticipos. Restricción `UNIQUE(tenantId, operationType, operationId)`. Repetir la operación devuelve el resultado original; reusar el id con otro payload devuelve `409`. Las claves `PaymentLine.idempotencyKey`, `CashMovement.idempotencyKey` y `OutboxEvent.dedupeKey` son capa secundaria y no sustituyen `operationId`.
6. **Auditoría y borrado.** Todo `POSTED` lleva `createdBy`, `postedBy`, `postedAt`. Los maestros usan borrado lógico (`isActive = false`): ninguno se elimina físicamente. Los documentos se corrigen con notas, nunca se editan.
7. **Precedencia fiscal.** `Product.taxId > Category.defaultTaxId > TaxRegime.defaultTaxId`. Se resuelve al crear el producto y se guarda como snapshot; no se rehereda al facturar.
8. **Concurrencia.** Máximo una `CashSession` abierta por `cashRegisterId` y por `openedByUserId`; la numeración fiscal se asigna dentro de la transacción con constraint único.

---

# Fase 1 — Estructura física, financiera, tesorería y localización fiscal

## 1. Monedas, decimales y tasas de cambio

**`Currency`** (maestro nuevo, necesario para multi‑país): `code`, `decimals`, `symbol?`, `rounding = ROUND_HALF_UP`, `isActive`.
Regla: `CLP` y `COP` = `0` decimales; `VES`, `USD`, `EUR`, `MXN`, `ARS` = `2`. Ningún porcentaje ni decimal se quema en código.

**`Tenant`:** `baseCurrency`, `referenceCurrency`, `enabledCurrencies[]`, `pricingRateSource` (`OFFICIAL` por defecto), `vatRecoveryBehavior` (`RECOVERABLE` | `PART_OF_COST`).

**`CurrencyRate`:** `fromCurrency`, `toCurrency`, `rate`, `inverseRate` (derivado `1 / rate`), `effectiveAt` (fecha + hora), `validFrom`, `validTo?`, `source` (`OFFICIAL` | `MARKET` | `CRYPTO` | `MANUAL`), `approvedByUserId?` (obligatorio si `MANUAL`), `createdBy`, `isActive`. Soporte bidireccional: `USD→VES` y `VES→USD` se resuelven con inversión auditada, no con dos tasas contradictorias.

**Regla cerrada: qué tasa se usa dónde.**

| Operación | Tasa aplicada | `source` | Detalle |
|---|---|---|---|
| Compra — valorización de stock | Vigente a `issueDate`, `currency → referenceCurrency` | `OFFICIAL` por defecto | Fija el costo; nunca se usa una tasa manual para valorizar inventario |
| Pago de compra en divisa (`PaymentLine`) | Tasa al momento del pago | Declarada en `PaymentMethod.rateSource?` | `MANUAL` exige `approvedByUserId?`; **no altera** el costo del producto |
| Venta / POS (`unitPrice` → `documentCurrency`) | Vigente al `postedAt` | `Tenant.pricingRateSource`, override `Branch.pricingRateSource?` | Se guarda `exchangeRateSnapshot` en cabecera y línea |
| Cobro en divisa | Tasa del `PaymentLine` | Igual al pago | Se convierte a `documentCurrency` para el total |
| Vuelto (`isChange = true`) | Tasa del `PaymentLine` que lo origina | Igual al pago | Salida de gaveta en `changeCurrency` con su `exchangeRateApplied` |
| Traslado entre sedes | `exchangeRateSnapshot` solo para reportes | `OFFICIAL` | **No recalcula costo**: el `unitCostSnapshot` viaja desde el origen |

**Extensión aceptada (A-1):** en compras, `PartnerPaymentCurrency` puede fijar la política por proveedor/divisa (`settlementMode`, `rateBasis`, `appliesIgtf`, `requiresRateReason`) con vigencia. `appliesIgtf` se mapea a `PaymentMethod.applyTransactionTax` del mismo modo que en POS; no crea una segunda base imponible. El cambio de moneda base del tenant (B-1) es una migración controlada y auditada que no reescribe documentos.

## 2. Impuestos (maestro integrado en la Fase 1)

**`Tax`:** `code` (ej. `IVA-16`, `IVA-CO-19`, `IVA-ES-21`, `IGV-18`, `IGTF-3`, `EXENTO`), `name`, `taxType` (`VAT` | `TRANSACTION_TAX` | `RETENTION` | `OTHER`), `rate`, `calculationBase` (`LINE_NET` | `SUBTOTAL` | `CURRENCY_PAYMENT`), `liability` (`GRAVADO` | `EXENTO` | `NO_SUJETO`), `exemptReason?`, `isIncludedInPrice`, `validFrom`, `validTo?`, `taxRegimeId?` (`null` = nacional), `isActive`.
`isExempt` se mantiene como campo **derivado** de `liability = EXENTO`. `NO_SUJETO` existe para España/México y **no se mezcla** con `EXENTO`. Cambiar una alícuota crea una nueva vigencia; nunca se pisa la anterior.

**`TaxRegime`:** `code`, `countryCode`, `name`, `defaultTaxId?`, `isActive`. Modela península vs Canarias, provincia/estado para IIBB, etc.

**Impuesto por método de pago/divisa — criterio único:** `PaymentMethod.applyTransactionTax` + `PaymentMethod.transactionTaxId`. **No existe `applyIgtf`** (eliminado; `igtfTotal` es solo el nombre visible en VES de `transactionTaxTotal`). La `Tax` con `taxType = TRANSACTION_TAX` usa `calculationBase = CURRENCY_PAYMENT`: grava únicamente la porción pagada en divisa, queda fuera de la base de IVA, no genera IVA y no recibe IVA, y se convierte a `documentCurrency` con la tasa del `PaymentLine`.

**Extensión aceptada (A-1):** cuando `PartnerPaymentCurrency.appliesIgtf = true`, se aplica la misma regla de `TRANSACTION_TAX` sobre la porción pagada en divisa; la política por proveedor solo decide cuándo se devenga, no altera la base de IVA ni la tasa valorización de inventario.

**Retenciones:** `WithholdingLine` con `taxId` (`RETENTION`), `taxableBase`, `amount`, `agentPartnerId`, `certificateNumber?`. Se registra en compras y en cobros cuando `Partner.isRetentionAgent` aplique. `InvoiceTaxDetail.isWithholding` se admite como representación de detalle de `WithholdingLine` mientras se completa la migración al modelo dedicado.

## 3. Sucursales, almacenes, cajas y denominaciones

**`Branch`:** `code`, `name`, `address` (texto de despliegue derivado), `phone`, `managerUserId`, `referenceCurrencyOverride?`, `acceptedCurrencies[]`, `taxRegimeId`, `timezone`, `fiscalCutoffTime`, `pricingRateSource?`, `isActive`.

**`Warehouse`:** `branchId`, `code`, `name`, `type` (`MAIN` | `POS_STORE` | `PRODUCTION` | `TRANSIT`), `isDefault`, `isActive`.

**`CashRegister`:** `branchId`, `code`, `name`, `isActive`.

**`CashDenomination`:** `currency`, `value`, `label`, `type` (`BILL` | `COIN`), `sortOrder`, `validFrom?`, `validTo?`, `isActive`. La vigencia permite redenominaciones (VES) sin borrar el catálogo anterior.

## 4. Cuentas, billeteras y métodos de pago

**`BankAccount` / `Wallet`:** `name`, `type` (`BANK` | `WALLET` | `CRYPTO`), `currency`, `accountNumber / address`, `branchId?` (global o por sede), `currentBalance`, `isActive`.

**`PaymentMethod`:** `name` (_Efectivo USD_, _Punto de Venta_, _Pago Móvil BDV_, _Zelle_), `paymentType` (`CASH` | `CARD_POS` | `TRANSFER` | `DIGITAL`), `currency`, `targetAccountId?` (null = gaveta de caja), `surchargePercent`, `applyTransactionTax`, `transactionTaxId?`, `rateSource?`, `authorizationRequired?`, `isActive`. Las cuotas de `EmployeeLoan` son préstamos de nómina y no cuentan como cuotas/MSI del motor de caja (B-4).

---

# Fase 2 — Clasificación y maestros del catálogo

## 5. Categorías y marcas

**`Category`:** `name`, `slug`, `parentId?`, `defaultTaxId?`, `minMarginPercent?`, `isActive` (ej. _Herramientas > Eléctricas_, _Panadería > Salados_).
**`Brand`:** `name`, `code?`, `logoUrl?`, `isActive`. Opcional en elaborados y servicios; en ellos puede ser la marca de la casa.

## 6. Terceros y documentos fiscales

**`CountryDocumentType`:** `countryCode`, `documentType`, `label`, `validationRegex?`, `isActive`. Tipos soportados: `RIF`, `NIT`, `RUC`, `RUT`, `CUIT`, `CUIL`, `RFC`, `NIF`, `CIF`, `NIE`, `CI`, `DNI`, `PASSPORT`. Cada tercero declara `countryCode` + `documentType` + `documentNumber` y se valida contra este maestro (dígito verificador de RUT, longitud de CUIT/RFC, prefijo de RIF, etc.).

**`Partner`:** `roles[]` (`CUSTOMER`, `SUPPLIER` o ambos), `countryCode`, `documentType`, `documentNumber`, `legalName`, `tradeName?`, `email`, `phone`, `addressLine1`, `addressLine2?`, `city`, `regionCode?`, `postalCode?`, `address` (derivado, para compatibilidad), `defaultCurrency?`, `priceListId?`, `creditLimit?`, `paymentTermsDays?`, `taxCondition` (`ORDINARIO` | `CONTRIBUYENTE_ESPECIAL` | `EXENTO` | `EXTRANJERO` | `CONSUMIDOR_FINAL`), `isRetentionAgent`, `defaultDocumentType?`, `isActive`. `PartnerTaxRegime` (`FORMAL` | `ORDINARY` | `SPECIAL` | `PUBLIC`) se mantiene como alias de `taxCondition` y se mapea a sus valores canónicos (A-3).

`regionCode?` es obligatorio en la práctica para IIBB por provincia (Argentina) o región (España/México).

## 7. Catálogo unificado (productos, insumos, elaborados y servicios)

Todo se registra en **`Product`** y cambian los campos habilitados según `inventoryBehavior`.

**Campos comunes:** `sku`, `barcode?`, `name`, `description?`, `categoryId`, `brandId?`, `inventoryBehavior` (`RESALE` | `INPUT` | `ELABORATED` | `SERVICE`), `unitOfMeasure` (`UND` | `KG` | `LT` | `MT` | `SERV`), `costPrice` (puede iniciar en `0`), `costCurrency = referenceCurrency`, `unitPrice` (en `referenceCurrency`), `taxId`, `isIncludedInPrice?` (override del impuesto), `minMarginPercent?` (override de categoría), `isSellable`, `isActive`, `valuationMethod` (fijo `WEIGHTED_AVERAGE` en v1).

**Valoración de costo — regla cerrada.** `costPrice` se actualiza por **promedio ponderado** sobre el costo neto, **siempre en la `unitOfMeasure` base del producto**:
`qtyRecibidaBase = quantity * conversionFactor`; `unitCostNetoBase = unitCostNeto / conversionFactor` (si `purchaseUnit != unitOfMeasure`; si no, `conversionFactor = 1`).
`costPrice = (qtyActual * costPrice + qtyRecibidaBase * unitCostNetoBase) / (qtyActual + qtyRecibidaBase)`, redondeado a los decimales de `costCurrency`.
Regla crítica: si se compra una caja de 12 (`purchaseUnit`, `conversionFactor = 12`) y el producto se controla en unidad (`unitOfMeasure = UND`), el costo neto de la caja se divide entre 12 **antes** de actualizar el promedio. Nunca se mezclan unidades de compra con unidades base.
`unitCostNeto` excluye el IVA recuperable si `vatRecoveryBehavior = RECOVERABLE`; lo incluye si `PART_OF_COST`. `ProductCostHistory` guarda `averageCost` **y** `lastCost`; `lastCost` es informativo y **no** valoriza. El último costo queda descartado como método de valoración en v1 para evitar picos artificiales en panadería/taller.

**Motivos de kardex — lista cerrada** (`StockMovement.reason`): `PURCHASE_IN`, `PRODUCTION_OUTPUT`, `PRODUCTION_CONSUMPTION`, `SHRINKAGE`, `SALE_RESALE`, `SALE_ELABORATED`, `SALE_INPUT`, `TRANSFER_OUT`, `TRANSFER_IN`, `ADJUSTMENT_IN`, `ADJUSTMENT_OUT`.

**Caso A — Reventa (`RESALE`):** `blockOnNoStock`, `minStock`, `maxStock`, `purchaseUnit`, `conversionFactor` (ej. caja de 12). Stock estricto; salida `SALE_RESALE`.

**Caso B — Insumo (`INPUT`):** `minStock`, `purchaseUnit`, `conversionFactor`, **`inputBehavior`** (`SOLO_CONSUMO` | `SOLO_VENTA` | `AMBOS`). `isSellable` es derivado: `false` para `SOLO_CONSUMO`, `true` para `SOLO_VENTA` y `AMBOS`. Movimientos: `PRODUCTION_CONSUMPTION`, `SALE_INPUT` y `SHRINKAGE`. Así se cubre explícitamente el insumo que se consume **y** se revende tal cual, sin perder el campo `isSellable` del flujo original.

**Caso C — Elaborado / manufacturado (`ELABORATED`):** sin `purchaseUnit`; stock **soft** (descuenta si hay tanda cargada, permite vender en `0` sin negativo). La salida de horno/taller (`OUTPUT`) fija `unitCostSnapshot`; salida `SALE_ELABORATED`. Sin BOM rígido (ver §10).

**Caso D — Servicio (`SERVICE`):** oculta almacén, `minStock`, `blockOnNoStock`, `brandId?` opcional; `costPrice` = mano de obra o costo directo estimado; sin movimiento de inventario; se puede mezclar con bienes en un pedido. `pricingMode` (`FIJO` | `POR_HORA` | `POR_UNIDAD`) con `rate?` opcional: en `POR_HORA`, la `quantity` de `SalesOrderLine` / `DocumentLine` representa las horas y `unitPrice = rate`. Regla de límite: se soporta tarifa fija o por hora/unidad **sin timesheet ni control de horas**; si el flujo diario de caja/venta no lo exige, basta `FIJO`. Los servicios recibidos (luz, internet) van en **`ServiceBill`**: `providerName`, `branchId`, `period`, `amount`, `dueDate`, como subsistema separado del POS.

## 8. Listas de precios y precio por proveedor

**`PriceList` (identidad):** `id`, `tenantId`, `name` (_Detal_, _Mayorista_, _Distribuidor_), `type` (`purchase`), `vendorId`.
**`PriceRevision`:** `id`, `tenantId`, `priceListId`, `revisionNumber`, `currency`, `validFrom?`, `validTo?`, `isActive`, `supersedesId?`, `createdById?`, `createdAt`. La revisión vigente es la que no tiene sucesora; toda mutación inserta una revisión nueva (ADR-0010). El `validTo` histórico se deriva del `validFrom` de la revisión sucesora, sin UPDATE.
**`PriceRevisionItem`:** `revisionId`, `tenantId`, `productId`, `unitPrice` (precio en `purchaseUnit`), `purchaseUnit`, `conversionFactor`, `minQuantity?`, `baseUnitCost`. Regla: `baseUnitCost = unitPrice / conversionFactor`. No existen precios por lote.

**Regla cerrada de moneda y precedencia:** la moneda de la revisión vigente es autoritativa. Si `PriceRevision.currency != referenceCurrency`, el precio se convierte al facturar con la tasa de venta de §1 y se guarda el `unitPriceSnapshot` resultante en la línea. No se mezclan monedas dentro de una misma revisión. Si no hay revisión vigente aplicable, se usa `Product.unitPrice`. Las OC consumen `baseUnitCost`; `PriceRevisionItem.unitPrice` es solo el precio de presentación del proveedor.

**`SupplierProductPrice`** (registro ligero y **opcional** de precio de compra): `supplierId`, `productId`, `currency`, `unitCost` (expresado en el `purchaseUnit` del producto), `minQuantity?`, `validFrom`, `validTo?`, `lastPurchaseDate?`, `source` (`MANUAL` | `INVOICE`), `createdBy`, `isActive`.

Regla: sirve para comparar cotizaciones y saber cuánto suele cobrar un proveedor por ítem, moneda y vigencia; **no es obligatorio** para comprar. La `PurchaseInvoice` manda siempre: `PurchaseLine.unitCost` prevalece sobre cualquier precio referencial. Al confirmar una compra se actualiza `lastPurchaseDate?` y se puede proponer el precio para futuras cotizaciones (`source = INVOICE`). Precedencia solo para sugerencias: `SupplierProductPrice` vigente > `Product.costPrice`. Ninguno sustituye la valorización de §7.

**Cierre de diferencias B-2/B-3:** la `PriceList` actual con `type = purchase` y `vendorId` sigue siendo exclusivamente de compras; las listas de venta usan `SalesPriceList`/`SalesPriceListItem`. `ProductSupplier` evoluciona hacia `SupplierProductPrice` sin reutilizar su semántica de lista de ventas.

---

# Fase 3 — Flujos transaccionales

## 9. Compra a proveedores (`PurchaseInvoice`)

**Cabecera:** `supplierId`, `branchId`, `warehouseId`, `invoiceNumber`, `issueDate`, `currency`, `exchangeRate`, `rateSource`, `operationId`, `status` (`DRAFT` | `POSTED`), `exemptTotal`, `nonTaxableTotal`, `taxableBaseTotal`, `taxTotal`, `transactionTaxTotal`, `grandTotal`.
**Líneas (`PurchaseLine`):** `productId` (solo `RESALE`, `INPUT`, `ELABORATED`), `quantity`, `purchaseUnit`, `unitCost`, `taxId`, `taxRateSnapshot`, `taxableBase`, `taxAmount`, `lineTotal`.
**`WithholdingLine[]`** según §2.

**Efecto al `POSTED`:**
1. Suma stock en `StockLevel(warehouseId, productId)` aplicando `conversionFactor` (`PURCHASE_IN`).
2. Genera `StockMovement` con `unitCostSnapshot`.
3. Actualiza `Product.costPrice` por promedio ponderado y escribe `ProductCostHistory`.
4. Genera cuenta por pagar o ejecuta `PaymentLine[]` descontando de `BankAccount`, `Wallet` o `CashSession` abierta; la tasa del pago no modifica el costo valorizado.

## 10. Consumo interno, tandas y mermas (`ProductionEntry`)

**Cabecera:** `branchId`, `warehouseId`, `kind` (`CONSUMPTION` | `OUTPUT` | `SHRINKAGE`), `date`, `notes`, `batchCode?`, `operationId`, `status` (`DRAFT` | `POSTED`).

- **`CONSUMPTION`** (bajar 1 bulto de harina o 1 pote de tinta al taller): `productId` (`INPUT`), `quantity`, `unitCostSnapshot`. Resta stock (`PRODUCTION_CONSUMPTION`) e imputa el costo al período.
- **`OUTPUT`** (salieron 100 panes del horno): `productId` (`ELABORATED`), `quantity`, `lotNumber?` (código de tanda, no trazabilidad completa), `unitCostSnapshot`, `costEstimateSource` (`CONSUMPTION_WEIGHTED` | `PRODUCT_COST` | `MANUAL_ESTIMATE`), `approvedByUserId?` si es manual. Suma stock (`PRODUCTION_OUTPUT`).
- **`SHRINKAGE`** (harina derramada, tinta seca, pan descartado): `productId` (`INPUT`/`RESALE`/`ELABORATED`), `quantity`, `reasonNote` (obligatorio), `unitCostSnapshot = costPrice` vigente. Resta stock (`SHRINKAGE`) y no factura. Es ligero y se registra en el mismo flujo.

**Regla cerrada de costo de la tanda sin BOM:**
`unitCostSnapshot = Σ (cantidad consumida en UOM base × unitCostNetoBase de cada INPUT imputado a la tanda) ÷ unidades producidas de la tanda`.
Es el **costo unitario real del lote**, no el promedio de los precios unitarios de los insumos (promediar harina con tinta daría un número incorrecto). Si no hay consumo imputado, se usa el `costPrice` vigente del elaborado (`PRODUCT_COST`); si es la primera tanda y aún no hay costo, `MANUAL_ESTIMATE` con aprobación. No se exige receta, rendimiento fijo ni orden de producción.

**Cierre de C-1:** `ProductionEntryStatus.CANCELLED` se conserva solo desde `DRAFT`, según ADR-0017; `POSTED` es terminal y cualquier reversión posterior requiere un ADR nuevo. No es una excepción del maestro.

## 11. Traslados entre almacenes / sucursales (`StockTransfer`)

**Cabecera:** `fromBranchId`, `fromWarehouseId`, `toBranchId`, `toWarehouseId`, `requestedBy`, `operationId`, `exchangeRateSnapshot` (solo reporte), `status` (`DRAFT` | `IN_TRANSIT` | `RECEIVED`).
**Líneas:** `productId`, `quantitySent`, `quantityReceived`, `unitCostSnapshot`.

**Efecto:** resta en origen (`TRANSFER_OUT`) y suma en destino (`TRANSFER_IN`) con kardex completo. El `unitCostSnapshot` se copia del origen en `referenceCurrency`: el traslado **no genera ganancia ni pérdida** y no se recalcula por moneda distinta entre sedes.

## 12. Cotizaciones, pedidos y anticipos (`SalesOrder`)

**Cabecera:** `customerId`, `branchId`, `warehouseId`, `priceListId`, `orderType` (`QUOTE` | `ORDER`), `deliveryDate?`, `validUntil?`, `status` (`DRAFT` | `CONFIRMED` | `CONVERTED` | `CANCELLED`), `notes` (especificaciones de trabajo, talla, color, entrega), `operationId`.
**Líneas (`SalesOrderLine`):** `productId` (mezcla `RESALE`, `ELABORATED`, `INPUT` con `SOLO_VENTA`/`AMBOS` y `SERVICE`), `quantity`, `unitPrice`, `discount`, `taxRate`, desglose estimado (`taxId`, `taxableAmount`, `taxAmount`), `priceOverrideReason?` y `approvedByUserId?` (obligatorios si el precio se aparta del vigente).

Al confirmar un `ORDER` se reserva disponibilidad **sin emitir documento fiscal ni exigir pago total**.

**Regla cerrada de precio y margen en pedidos:** el precio de línea parte del `PriceListItem` vigente (o de `Product.unitPrice`). En trabajos a medida (sublimación, pedidos especiales) se puede **sobreescribir**, dejando `priceOverrideReason?` y aprobación según la política del tenant. Validación en servidor, al confirmar el pedido y al facturar: `unitPrice >= costPrice` por defecto; si aplica `minMarginPercent?` (precedencia `Product.minMarginPercent? > Category.minMarginPercent? > sin control`), se exige `unitPrice >= costPrice / (1 - minMarginPercent / 100)` (margen calculado sobre el precio de venta). Vender por debajo del costo requiere `approvedByUserId?` y `priceOverrideReason?`.

**`AdvancePayment`:** `id`, `orderId`, `paymentMethodId`, `currency`, `amount`, `exchangeRateApplied`, `date`, `operationId`, `appliedToDocumentId?`, `status` (`PENDING` | `APPLIED` | `REFUNDED`). Un clic convierte el pedido en factura y los anticipos se descuentan como `advanceAppliedTotal`.

## 13. Facturación y venta / POS (`Document` + `SalesInvoice`)

**`DocumentSequence`:** `tenantId`, `branchId?`, `documentType`, `series`, `prefix`, `nextNumber`, `digits`, `fiscalYear?`, `status` (`ACTIVE` | `CLOSED`). Asignación atómica bajo transacción con `UNIQUE(tenantId, documentType, series, number)`.

**Documento — cabecera:** `documentNumber`, `documentType` (`FACTURA` | `NOTA_DE_CREDITO` | `NOTA_DE_DEBITO` | `NOTA_DE_ENTREGA`), `series`, `controlNumber / folio / timbreFiscal?`, `emissionStatus` (`DRAFT` | `AUTHORIZED` | `EMITTED` | `VOIDED`), `branchId`, `warehouseId`, `cashSessionId?`, `customerId?`, `sourceOrderId?`, `operationId`, `documentCurrency`, `referenceCurrency`, `exchangeRate`, `rateSource`, `subtotal`, `exemptTotal`, `nonTaxableTotal`, `taxableBaseTotal`, `taxTotal`, `surchargeTotal`, `transactionTaxTotal` (`igtfTotal` en VES), `roundingAdjustment?`, `grandTotal`, `advanceAppliedTotal`, `receivableTotal`.

**`DocumentLine`:** `productId`, `inventoryBehavior`, `quantity`, `unitPriceSnapshot`, `taxId`, `taxCode`, `taxRateSnapshot`, `isIncludedInPriceSnapshot`, `liability`, `taxableAmount`, `taxAmount`, `costSnapshot`, `exchangeRateSnapshot`, `priceOverrideReason?`, `approvedByUserId?`, `marginCheckPassed`, `lineTotal`. El override de precio y el resultado de la validación de margen de §12 viajan al documento y quedan inmutables.

**`PaymentLine`:** `paymentMethodId`, `paymentType`, `currency`, `amountPaid`, `exchangeRateApplied`, `rateSource`, `surchargeAmount`, `transactionTaxAmount`, `isChange`, `changeCurrency?`, `authorizationCode?`. Las líneas con `isChange = true` **no cuentan como cobro**: salen de la gaveta en `changeCurrency`.

**Regla cerrada de totales (reemplaza la suma simple anterior):**

- `isIncludedInPrice = false`: `base = ROUND(qty * unitPriceSnapshot)`; `taxAmount = ROUND(base * taxRateSnapshot / 100)`; `lineTotal = base + taxAmount`.
- `isIncludedInPrice = true`: `lineTotal = ROUND(qty * unitPriceSnapshot)` (el precio ya trae el impuesto); `base = ROUND(lineTotal / (1 + taxRateSnapshot / 100))`; `taxAmount = lineTotal - base`. **El impuesto no se vuelve a sumar.**
- `liability = EXENTO` → `taxAmount = 0`, su base va a `exemptTotal`; `NO_SUJETO` → `taxAmount = 0`, su base va a `nonTaxableTotal`.
- `subtotal` = Σ `lineTotal` (incluye impuesto solo cuando `isIncludedInPrice = true`).
- `surchargeTotal` = Σ recargos financieros de `PaymentLine`.
- `transactionTaxTotal` = Σ `PaymentLine.transactionTaxAmount` convertido a `documentCurrency`; fuera de la base de IVA, no genera ni recibe IVA.
- **`grandTotal = Σ lineTotal + surchargeTotal + transactionTaxTotal + roundingAdjustment`.**
- `taxableBaseTotal`, `exemptTotal`, `nonTaxableTotal` y `taxTotal` son **desgloses informativos derivados de líneas**, no sumandos. La fórmula antigua queda eliminada porque duplicaba el impuesto con precios con IVA incluido.
- `paidTotal` = Σ `PaymentLine.amountPaid` convertido (excluyendo `isChange`). `receivableTotal = grandTotal - paidTotal - advanceAppliedTotal`; si es `> 0`, genera `Receivable`.

**Cierre de D-1 (matiz acordado):** el recargo de `PaymentMethod.commissionRate` se desglosa en `surchargeTotal`, incrementa el total cobrado y se persiste en el `Document`; no entra en `taxableBaseTotal`, no genera ni recibe IVA y no se suma dos veces (ADR-0016 y ADR-0017).

**`Receivable`:** `customerId`, `documentId`, `originalAmount`, `currency`, `dueDate`, `paymentTermsDays`, `balance`, `status` (`OPEN` | `PARTIAL` | `PAID` | `OVERDUE`). Con `creditLimit` / `paymentTermsDays` del tercero, la venta a crédito queda así cubierta.

**Efecto transaccional:** descuenta stock según comportamiento (`RESALE` estricto con `SALE_RESALE`; `ELABORATED` soft sin bajar de 0 con `SALE_ELABORATED`; `AMBOS`/`SOLO_VENTA` de `INPUT` con `SALE_INPUT`; `SERVICE` sin stock); suma ingresos y resta vueltos en `CashSession` o abona en `BankAccount`/`Wallet`. Inmutabilidad fiscal: conserva `taxRateSnapshot`, `exchangeRate` y montos aunque cambie la ley al día siguiente.

## 14. Caja, arqueo ciego y movimientos

**Apertura (`CashSession`):** `cashRegisterId`, `openedByUserId`, `openedAt`, `openingBalances[]` (`currency`, `amount`), `openingDenominations[]?` (`denominationId`, `quantity`), `status = OPEN`.

**`CashMovement`** (fuera de ventas/compras): `cashSessionId`, `type` (`DROP` / sangría, `TOP_UP` / reintegro, `PETTY_CASH_EXPENSE`), `currency`, `amount`, `reason`, `approvedByUserId?`, `createdBy`, `createdAt`.

**Cierre ciego:** **`CashDenominationCount`** (`cashSessionId`, `currency`, `denominationId`, `quantity`) se captura **sin ver el esperado**. El sistema calcula `countedAmount` vs `expectedAmount` (apertura + movimientos netos en efectivo por moneda), evalúa `difference` contra `closeTolerance`, exige `justificationNote` y `approvedByUserId` si excede la tolerancia, y bloquea la sesión hasta resolverlo (`CLOSED`).

## 15. Ciclo documental (fase inmediata)

`FACTURA`, `NOTA_DE_CREDITO`, `NOTA_DE_DEBITO` y `NOTA_DE_ENTREGA` comparten `DocumentSequence`. Las notas y anulaciones revierten stock, `Receivable` y efectivo según corresponda, referenciando el documento original (`sourceDocumentId?`) **sin editarlo**. Quedan definidas aquí para no perder el ciclo, aunque su activación sea la fase inmediata posterior al corte inicial.

---

## 16. Mapa de conexión

```text
[Tenant / Monedas + Tasas + Impuestos + TaxRegime]
        │
        ├──► [Sucursal / Almacén / Caja / Denominaciones] ──► stock físico y zona fiscal
        │
        ├──► [Categoría + Marca] ──► [Catálogo: RESALE | INPUT | ELABORATED | SERVICE]
        │                                  │
        │        ┌─────────────────────────┼─────────────────────────┐
        │        ▼                         ▼                         ▼
        │  [Compras (+Stock, precio proveedor)]   [Consumo / Tandas / Mermas]   [Listas de Precios]
        │        │                         │                         │
        │        └────────────┬────────────┴─────────────────────────┘
        │                     ▼
        │        [Cotización / Pedido + Anticipos + Margen]
        │                     │ (convierte o vende directo en POS)
        │                     ▼
        └──► [Caja / Cuentas / Métodos Pago] ◄──► [Factura + DocumentSequence + Impuestos]
                                                              │
                                                              ▼
                                     [Arqueo Ciego + Kardex + CxP/CxC + Notas]
```

---

## 17. Fuera de alcance / fases futuras (preservado, no olvidado)

- **Timbrado electrónico por país** (DIAN, SII, SRI, CFDI/PAC, ARCA/AFIP, Veri\*factu): solo se conservan los campos genéricos `series`, `controlNumber`, `folio`, `timbreFiscal`, `emissionStatus`.
- **Comercio exterior / aduanas:** `hsCode`, `incoterms`, aranceles.
- **Variantes matriciales y trazabilidad completa:** campos reservados `variantId`, `batchId`, `expirationDate`, `serialNumber`, `fefoEnabled?` en `StockLevel` / `DocumentLine`. En v1, talla y color se capturan en `SalesOrder.notes`; `lotNumber?` de `OUTPUT` es solo código de tanda. **No se implementa FEFO** para no inflar el inventario diario de retail, gastronomía ligera y talleres. La metadata ligera ya presente en `StockLot` y `StockTransfer` (A-5/E-1) se conserva como trazabilidad de traslado/código de tanda, sin activar FEFO ni reabrir BOM.
- **Cuotas / meses sin intereses** (Argentina, México): campos reservados `installmentsEnabled?`, `installmentCount?`, `installmentInterestPercent?`, `installmentPlanId?` en `PaymentMethod`. Extensión futura / campo opcional: **no se complejiza el motor de caja al contado** en esta pasada.
- **Timesheet / control de horas:** fuera de v1. `SERVICE.pricingMode = POR_HORA` solo captura `quantity` de horas en la línea de venta con `rate?`; no hay módulo de registro de horas por empleado ni aprobación de jornada.
- **Contabilidad completa:** plan de cuentas, asientos de diario, conciliación bancaria, consignación, propinas, agenda de citas.
- **BOM rígido, órdenes de producción, WIP y rutas:** descartado por decisión de diseño; el rendimiento variable (tinta por color, tela por talla, harina por bulto) se atiende con `ProductionEntry` liviano.
- **Servicios recibidos:** `ServiceBill` ya está definido en §7 como subsistema separado; su conexión puntual a egresos/impuestos es futura y no mezcla el catálogo POS.

---

## 18. Registro de decisiones cerradas (para auditoría)

| # | Decisión | Regla | § |
|---|---|---|---|
| 1 | Decimales | Por `Currency`, `ROUND_HALF_UP`, redondeo por línea | 0, 1 |
| 2 | Tasa por operación | Tabla única: compra `OFFICIAL`, pago/cobro/vuelto según `PaymentLine`, traslado solo reporte | 1 |
| 3 | Tasas manuales | Permitidas con `approvedByUserId?`; nunca valorizan inventario | 1, 2 |
| 4 | Vigencia de impuestos | `validFrom` / `validTo?`; cambio = nueva vigencia | 2 |
| 5 | Impuesto de divisa | `applyTransactionTax` + `transactionTaxId`; `applyIgtf` eliminado | 2 |
| 6 | Precedencia fiscal | `Product.taxId > Category.defaultTaxId > TaxRegime.defaultTaxId` | 0, 2 |
| 7 | Exento vs no sujeto | `liability` con tres valores; `isExempt` derivado | 2 |
| 8 | Precio con IVA incluido | Se desglosa, no se suma dos veces | 13 |
| 9 | Fórmula de totales | `Σ lineTotal + surcharge + transactionTax + rounding`; desgloses no son sumandos | 13 |
| 10 | Costo valorizado | Promedio ponderado en `referenceCurrency`; `lastCost` informativo | 7 |
| 11 | Costo de tanda | Σ insumos imputados en UOM base ÷ unidades producidas; fallback `PRODUCT_COST` / `MANUAL_ESTIMATE` | 7, 10 |
| 12 | Insumo vendible | `inputBehavior` `SOLO_CONSUMO` / `SOLO_VENTA` / `AMBOS` + `SALE_INPUT` vs `PRODUCTION_CONSUMPTION` | 7 |
| 13 | Mermas | `SHRINKAGE` activo en v1; trazabilidad FEFO futura | 10, 17 |
| 14 | Moneda de lista | La lista manda; conversión con tasa de venta y snapshot | 8 |
| 15 | Numeración fiscal | `DocumentSequence` atómico y único por serie | 13 |
| 16 | Documentos de terceros | Lista por país con validación + dirección estructurada | 6 |
| 17 | Anticipos y crédito | `AdvancePayment` y `Receivable` modelados | 12, 13 |
| 18 | Retenciones | `WithholdingLine` en compras y cobros | 2, 9 |
| 19 | Idempotencia | `operationId` en las 6 operaciones de impacto | 0 |
| 20 | Zona fiscal por sede | `TaxRegime` + `timezone` + `fiscalCutoffTime` en `Branch` | 2, 3 |
| 21 | Cuotas / MSI | Reservado, fuera de v1 | 17 |
| 22 | BOM / lotes / variantes | Descartado o diferido con campos reservados | 17 |
| 23 | Costo unitario del elaborado | Suma de insumos imputados ÷ unidades producidas; nunca promedio de precios unitarios | 10 |
| 24 | Conversión a UOM base | `unitCostNetoBase = unitCostNeto / conversionFactor` antes de promediar | 7 |
| 25 | Precio por proveedor | `SupplierProductPrice` ligero y referencial; la factura manda | 8 |
| 26 | Override de precio y margen | Razón + aprobación; `unitPrice >= costPrice` y `minMarginPercent?` validados en servidor | 5, 7, 12, 13 |
| 27 | Servicios por hora | `pricingMode` `FIJO`/`POR_HORA`/`POR_UNIDAD`, sin timesheet | 7, 17 |

**Nota Fase 0 (2026-11-25):** las 12 diferencias `A-1…E-1` quedan cerradas y sus extensiones aceptadas quedan integradas en las secciones anteriores. El detalle de la decisión por diferencia está en `docs/flows/auditoria-flujo-maestro.md`.

**Nota Fase 2 (2026-11-26):** las 12 decisiones que seguían en `NO` quedan implementadas en la API y verificadas con TDD. La precedencia fiscal (`6`, `7`) pasa por `TaxPolicyService` y se aplica en POS; la vigencia y el versionado de impuestos (`4`) usan `LocalizationTaxService.createTaxVersion`; la sede fiscal (`20`) valida `taxRegimeId`, `timezone` y `fiscalCutoffTime` en `Branch`. La producción registra `batchCode`, `reasonNote`, `costEstimateSource` y mermas `SHRINKAGE`, con cálculo de costo unitario por Σ insumos ÷ unidades y conversión de costo de compra a UOM base antes del promedio ponderado (`11`, `13`, `23`, `24`). Ventas incorpora `SalesPriceList`/`SalesPriceListItem`, `AdvancePayment`, `Receivable`, validación de margen con razón y aprobación, y `pricingMode`/`rate` para servicios (`14`, `17`, `26`, `27`). FEFO, BOM/variantes, MSI y retenciones dedicadas siguen diferidos según decisiones `21`, `22` y `18`.

**Nota Fase 3 (2026-11-26):** las decisiones `10`, `24`, `11`, `23`, `13`, `12`, `25`, `14` y `27` quedan cerradas en la API con TDD. La valorización convierte `unitCostNeto` a la UOM base con `conversionFactor` antes del promedio ponderado y persiste `averageCost`/`lastCost` (`10`, `24`). La producción calcula el costo de la tanda desde insumos `POSTED` con `batchCode`, usa `CONSUMPTION_WEIGHTED` con fallback `PRODUCT_COST`/`MANUAL_ESTIMATE`, y snapshota el costo vigente en mermas `SHRINKAGE` con motivo de kardex cerrado (`11`, `23`, `13`). `inputBehavior`/`isSellable` gobiernan la venta de insumos y separan `SALE_INPUT` de `PRODUCTION_CONSUMPTION` (`12`). `SupplierProductPrice` captura moneda, vigencia, `minQuantity`, `source`, `createdBy` y `lastPurchaseDate`, y la factura propaga precio de proveedor (`25`). POS aplica listas de venta activas y tarifas `POR_HORA` con `quantity` de horas (`14`, `27`). Se reservan `variantId`, `batchId`, `expirationDate`, `serialNumber` y `fefoEnabled` en stock y líneas de documento, conservando la metadata ligera de `StockLot`/`StockTransfer` sin activar FEFO ni reabrir BOM (`22`, `A-5`, `E-1`).

**Nota Fase 4 (2026-11-26):** las decisiones `1`, `2`, `3`, `5`, `16`, `18` y `19` pasan de `PARCIAL` a `OK`; `17` y `26` quedan `OK` con cableado completo. El maestro `Currency` con 35 monedas gobierna los decimales y `ROUND_HALF_UP` por línea (`1`); `Tenant.pricingRateSource`, `Branch.pricingRateSource` y `StockTransfer.exchangeRateSnapshot` hacen explícita la tasa por operación (`2`). Las tasas manuales de compra exigen motivo y aprobación (`3`), y el contrato de impuesto de divisa prohíbe `applyIgtf` con `appliesIgtf` configurado por proveedor/divisa (`5`). Los terceros validan `taxIdValue` contra `CountryDocumentType` por país/tipo con regex en servidor (`16`). Los anticipos alimentan CxC con `balance`/`status` (`17`); `WithholdingLine` y los campos de retención en `PaymentLine` cubren compras y cobros (`18`). `operationId` cubre recepción de compra, entrada de producción y traslado además de factura y POS (`19`). Las líneas de pedido validan margen en servidor, exigen razón + aprobación para vender bajo costo o margen mínimo y persisten snapshots (`26`). Verificación final: **176 suites / 1238 tests** API con `typecheck` y `build` OK; contratos HTTP **23 suites / 59 tests**, integración **14 suites / 62 tests** y e2e API **1 suite / 12 tests** ejecutados contra PostgreSQL/Redis en Docker; **111 archivos / 546 tests** Web con `build` (`tsc --noEmit && vite build`) OK y Playwright **66/66** pruebas de-usabilidad OK.
