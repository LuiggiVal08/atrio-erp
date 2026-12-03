# [ARCHIVED] Evaluación de flujo (histórico)

> **Estado:** ARCHIVADO / SOLO LECTURA. No usar como fuente de verdad.  
> **Fuente canónica actual:** [`../flows/flujo-maestro.md`](../flows/flujo-maestro.md) y [`../flows/auditoria-flujo-maestro.md`](../flows/auditoria-flujo-maestro.md).  
> **Motivo:** evaluación inicial; su contenido fue refinado/auditado en el flujo maestro.

---

El flujo completo de registro en el ERP sigue un orden lógico de dependencias: primero se configura la estructura física y financiera, luego los maestros (clasificación, terceros y catálogo híbrido) y finalmente las operaciones transaccionales que los conectan.

---

## Fase 1: Estructura Física, Financiera y Tesorería

### 1. Monedas y Tasas de Cambio

- **Moneda Base y Referencia (`Tenant`):** `baseCurrency` (moneda contable/fiscal del país, ej. `VES`, `COP`, `USD`), `referenceCurrency` (moneda donde viven los precios maestros, ej. `USD` o igual a `baseCurrency`), `enabledCurrencies[]`.
- **Tasa de Cambio (`CurrencyRate`):** `fromCurrency`, `toCurrency`, `rate` (tasa oficial), `effectiveDate`, `source` (`OFFICIAL` | `MANUAL`), `createdBy`.

### 2. Sucursales, Almacenes y Cajas

- **Sucursal (`Branch`):** `code`, `name`, `address`, `phone`, `managerUserId` (encargado responsable), `referenceCurrencyOverride?` (ej. `COP` en frontera), `acceptedCurrencies[]`, `isActive`.
- **Almacén (`Warehouse`):** `branchId` (sucursal a la que pertenece), `code`, `name`, `type` (`MAIN` / principal, `POS_STORE` / tienda, `PRODUCTION` / taller o cocina, `TRANSIT`), `isDefault`, `isActive`.
- **Caja Física (`CashRegister`):** `branchId`, `code`, `name`, `isActive`.
- **Catálogo de Denominaciones (`CashDenomination`):** `currency`, `value` (ej. `100`, `20`, `5`, `1`), `label`, `type` (`BILL` | `COIN`), `sortOrder`, `isActive`.

### 3. Cuentas, Billeteras y Métodos de Pago

- **Cuenta Bancaria / Billetera (`BankAccount` / `Wallet`):** `name`, `type` (`BANK` | `WALLET` | `CRYPTO`), `currency`, `accountNumber / address`, `branchId?` (opcional si es global o por sede), `currentBalance`, `isActive`.
- **Método de Pago (`PaymentMethod`):** `name` (ej. _Efectivo USD_, _Punto de Venta_, _Pago Móvil BDV_, _Zelle_), `paymentType` (`CASH` | `CARD_POS` | `TRANSFER` | `DIGITAL`), `currency`, `targetAccountId?` (cuenta o billetera donde cae el dinero, nulo si es gaveta de caja), `surchargePercent` (recargo %, ej. `0` o `3`), `applyIgtf` (booleano), `isActive`.

---

## Fase 2: Clasificación y Maestros del Catálogo

### 4. Categorías y Marcas

- **Categoría (`Category`):** `name`, `slug`, `parentId?` (para subcategorías, ej. _Herramientas > Eléctricas_ o _Panadería > Salados_), `defaultTaxId?`, `isActive`.
- **Marca (`Brand`):** `name`, `code?`, `logoUrl?`, `isActive`. _(Aplica a productos físicos; en servicios o elaborados propios puede ser la marca de la casa o quedar vacío)._

### 5. Terceros (Proveedores y Clientes)

- **Tercero (`Partner`):** `roles[]` (`CUSTOMER`, `SUPPLIER`, o ambos), `documentType` (`RIF`, `NIT`, `CI`, `DNI`, `PASSPORT`), `documentNumber`, `legalName`, `tradeName?`, `email`, `phone`, `address`, `defaultCurrency?`, `priceListId?` (ej. cliente mayorista), `creditLimit?`, `paymentTermsDays?`, `isActive`.

### 6. Catálogo Unificado (Productos, Insumos, Elaborados y Servicios)

Todos se registran en la entidad maestra `Product`, variando los campos habilitados según su comportamiento:

- **Campos Comunes a todos:**
- `sku` (código interno), `barcode?` (escaneado o generado), `name`, `description?`, `categoryId`, `brandId?`, `inventoryBehavior` (`RESALE` | `INPUT` | `ELABORATED` | `SERVICE`), `unitOfMeasure` (`UND`, `KG`, `LT`, `MT`, `SERV`), `costPrice` (puede iniciar en `0`), `unitPrice` (precio maestro en `referenceCurrency`), `taxId` (impuesto aplicable en servidor), `isSellable` (booleano: `true` por defecto en `RESALE`/`ELABORATED`/`SERVICE`; opcional `true/false` en `INPUT` si también se revende), `isActive`.

- **Variaciones por Comportamiento:**
- **Caso A — Reventa (`RESALE`):** Habilita `blockOnNoStock` (booleano), `minStock`, `maxStock`, `purchaseUnit`, `conversionFactor` (ej. caja de 12 unidades). Mueve inventario estricto.
- **Caso B — Materia Prima / Insumo (`INPUT`):** Habilita `minStock`, `purchaseUnit`, `conversionFactor`, `isSellable` (si se marca `true`, aparece en POS/ventas para revenderlo tal cual; si es `false`, solo aparece en compras y salidas de producción).
- **Caso C — Elaborado / Manufacturado (`ELABORATED`):** Oculta unidad de compra a proveedor (`purchaseUnit`); usa stock _soft_ (descuenta si hay stock cargado por tanda, pero permite vender en `0` sin negativo).
- **Caso D — Servicio Prestado (`SERVICE`):** Oculta almacén, stock mínimo, `blockOnNoStock` y `brandId` (opcional); `costPrice` representa mano de obra o costo directo estimado. _(Los servicios recibidos como luz/internet van en un registro separado `ServiceBill` con `providerName`, `branchId`, `period`, `amount`, `dueDate`)._

### 7. Listas de Precios

- **Lista de Precios (`PriceList`):** `name` (ej. _Detal_, _Mayorista_, _Distribuidor_), `currency`, `branchId?`, `isDefault`, `isActive`.
- **Ítem de Lista (`PriceListItem`):** `priceListId`, `productId`, `minQuantity` (ej. desde 1 unidad o desde 12), `price` (o `discountPercent` sobre el precio maestro).

---

## Fase 3: Flujos Transaccionales y Conexión entre Módulos

### 8. Compra a Proveedores (`PurchaseInvoice` / Recepción)

- **Cabecera:** `supplierId`, `branchId`, `warehouseId` (almacén destino), `invoiceNumber`, `issueDate`, `currency`, `exchangeRate` (tasa oficial vigente, sin tasa manual), `status` (`DRAFT` | `POSTED`).
- **Líneas (`PurchaseLine`):** `productId` (solo ítems físicos: `RESALE`, `INPUT`, `ELABORATED`), `quantity`, `purchaseUnit`, `unitCost`, `taxAmount`, `lineTotal`.
- **Efecto al confirmar (`POSTED`):**

1. Suma stock en `StockLevel(warehouseId, productId)` aplicando `conversionFactor`.
2. Genera `StockMovement` tipo `IN` con costo unitario.
3. Actualiza `Product.costPrice` y registra `ProductCostHistory`.
4. Genera cuenta por pagar o ejecuta el pago (`PaymentLine[]`) descontando de `BankAccount`, `Wallet` o `CashSession` abierta.

### 9. Consumo Interno y Entrada de Tandas (`ProductionEntry`)

- **Cabecera:** `branchId`, `warehouseId`, `kind` (`CONSUMPTION` | `OUTPUT`), `date`, `notes / batchCode`, `operationId` (idempotencia), `status` (`DRAFT` | `POSTED`).
- **Líneas:**
- Si `kind = CONSUMPTION` (ej. bajar 1 bulto de harina o 1 pote de tinta a taller): `productId` (`INPUT`), `quantity`, `unitCostSnapshot`. **Efecto:** resta stock (`OUT`) y registra el costo consumido del período.
- Si `kind = OUTPUT` (ej. salieron 100 panes del horno): `productId` (`ELABORATED`), `quantity`, `lotNumber?`. **Efecto:** suma stock (`IN`) disponible para mostrador.

### 10. Traslados entre Almacenes / Sucursales (`StockTransfer`)

- **Cabecera:** `fromBranchId`, `fromWarehouseId`, `toBranchId`, `toWarehouseId`, `requestedBy`, `status` (`DRAFT` | `IN_TRANSIT` | `RECEIVED`).
- **Líneas:** `productId`, `quantitySent`, `quantityReceived`.
- **Efecto:** Resta en almacén origen (`TRANSFER_OUT`) y suma en almacén destino (`TRANSFER_IN`) manteniendo trazabilidad en kardex.

### 11. Cotizaciones y Pedidos (`SalesOrder`)

- **Cabecera:** `customerId`, `branchId`, `warehouseId`, `priceListId`, `orderType` (`QUOTE` / cotización | `ORDER` / pedido), `deliveryDate?`, `status` (`DRAFT` | `CONFIRMED` | `CONVERTED` | `CANCELLED`), `notes` (especificaciones de trabajo, talla, color o entrega).
- **Líneas (`SalesOrderLine`):** `productId` (acepta `RESALE`, `ELABORATED`, `INPUT` vendible y `SERVICE` mezclados), `quantity`, `unitPrice`, `discount`, `taxRate`.
- **Efecto:** Si pasa a `CONFIRMED` en un pedido, compromete/reserva disponibilidad sin emitir aún documento fiscal ni exigir pago total (puede recibir un anticipo). Con un clic se convierte en **Venta / Factura**.

### 12. Apertura de Caja, Venta / Facturación y Arqueo Ciego

- **Apertura (`CashSession`):** `cashRegisterId`, `openedByUserId`, `openedAt`, `openingBalances[]` (`currency`, `amount`), `openingDenominations[]?` (`denominationId`, `quantity`), `status = OPEN`.
- **Venta / Factura (`Document` + `SalesInvoice`):**
- **Cabecera:** `documentNumber`, `branchId`, `warehouseId`, `cashSessionId?`, `customerId?`, `sourceOrderId?` (si viene de pedido), `documentCurrency` (`baseCurrency`), `referenceCurrency`, `exchangeRate`, `subtotal`, `taxTotal`, `surchargeTotal`, `igtfTotal`, `grandTotal`.
- **Líneas (`DocumentLine`):** `productId`, `inventoryBehavior`, `quantity`, `unitPrice`, `taxAmount`, `lineTotal`.
- **Líneas de Pago (`PaymentLine`):** `paymentMethodId`, `paymentType`, `currency`, `amountPaid`, `exchangeRateApplied`, `surchargeAmount`, `igtfAmount`, `isChange` (booleano para vueltos en otra moneda).
- **Efecto transaccional:** Descuenta stock según comportamiento (`RESALE` estricto, `ELABORATED` soft sin bajar de 0, `SERVICE` sin stock), suma ingresos y resta vueltos en `CashSession` (si es efectivo en gaveta) o abona en `BankAccount`/`Wallet`.

- **Cierre Ciego (`CashSession` → `CLOSED`):**
- **Conteo (`CashDenominationCount`):** `cashSessionId`, `currency`, `denominationId`, `quantity` (sin ver el esperado previamente).
- **Resultado:** El sistema calcula `countedAmount` vs. `expectedAmount` (apertura + movimientos netos en efectivo por moneda), evalúa `difference` contra `closeTolerance`, exige `justificationNote` si hay descuadre y bloquea la sesión.

---

### Mapa de Conexión entre Entidades

```text
[Tenant / Sucursal / Almacén] ──► Define monedas, tasas, responsable y stock físico
         │
         ├──► [Categoría + Marca] ──► [Catálogo Unificado: Product]
         │                                  │
         │        ┌─────────────────────────┼─────────────────────────┐
         │        ▼                         ▼                         ▼
         │  [Compras (+Stock)]      [Producción / Consumo]     [Listas de Precios]
         │        │                         │                         │
         │        └────────────┬────────────┴─────────────────────────┘
         │                     ▼
         │          [Cotización / Pedido (SalesOrder)]
         │                     │ (Convierte o vende directo en POS)
         │                     ▼
         └──► [Caja / Cuentas / Métodos Pago] ◄──► [Factura / Venta (Document + SalesInvoice)]
                                                             │
                                                             ▼
                                                  [Arqueo Ciego + Kardex]

```

¡Tienes toda la razón! Para que el ERP sea verdaderamente multi-país (Venezuela, Colombia, Chile, Ecuador, México, Argentina, España) y no tenga porcentajes quemados en código, **los impuestos deben ser un maestro configurable** conectado al catálogo, a las sucursales, a los métodos de pago y a las facturas.

Aquí tienes el flujo completo de **configuración y registro de impuestos** y cómo se inserta en cada operación:

---

### 1. Configuración Maestra de Impuestos (Fase 1 — Localización Fiscal)

#### A. Catálogo de Impuestos (`Tax` / `TaxRate`)

Se configura por empresa (`Tenant`) y puede tener reglas por país o sucursal:

- **Campos de registro:**
- `code` (ej. `IVA-16`, `IVA-8`, `EXENTO`, `IGTF-3`, `IVA-CO-19`, `IVA-ES-21`, `IGV-18`)
- `name` (ej. _IVA General 16%_, _IVA Reducido 8%_, _Exento_, _IGTF Divisas 3%_)
- `taxType` (`VAT` / IVA | `TRANSACTION_TAX` / IGTF | `RETENTION` / Retención | `OTHER`)
- `rate` (porcentaje numérico, ej. `16.00`, `8.00`, `0.00`, `3.00`)
- `calculationBase` (`LINE_NET` / sobre la base imponible de la línea | `CURRENCY_PAYMENT` / sobre el monto pagado en moneda extranjera | `SUBTOTAL`)
- `isIncludedInPrice` (booleano: `false` = se suma al precio base; `true` = el precio maestro ya trae el impuesto incluido y el sistema lo desglosa)
- `isExempt` (booleano para discriminar base exenta vs. base gravada en factura)
- `isActive`

#### B. Reglas de Impuesto por Método de Pago / Divisa (Ej. IGTF)

- En el **Método de Pago (`PaymentMethod`)** o en la **Configuración Fiscal del Tenant/Sucursal**:
- `applyTransactionTax` (booleano) + `transactionTaxId` (ej. `IGTF-3`).
- **Regla clave:** Aplica únicamente sobre la **porción pagada con ese método/divisa** y se calcula **fuera de la base imponible del IVA** (nunca se cobra IVA sobre el IGTF ni IGTF sobre el IVA si la ley local lo excluye, o según la regla definida en `calculationBase`).

---

### 2. Conexión con el Catálogo y Terceros (Fase 2)

- **En Categoría (`Category`):** `defaultTaxId` (para que al crear productos dentro de una categoría ya hereden su impuesto por defecto).
- **En Producto / Servicio (`Product`):**
- `taxId` (impuesto que grava ese bien o servicio: ej. un pan puede ser `EXENTO`, un taladro o servicio de peluquería `IVA-16`).
- `isTaxIncluded` (hereda o define si el `unitPrice` ya incluye IVA).

- **En Terceros (`Partner` — Clientes y Proveedores):**
- `taxCondition` (`ORDINARIO`, `CONTRIBUYENTE_ESPECIAL`, `EXENTO`, `EXTRANJERO`, `CONSUMIDOR_FINAL`).
- `isRetentionAgent` (booleano: útil para registrar retenciones de IVA/ISLR en compras o cobros cuando aplique).

---

### 3. Cómo actúa el Impuesto en cada Transacción (Fase 3)

#### A. En Compras a Proveedores (`PurchaseInvoice`)

- **Por cada línea (`PurchaseLine`):**
- `taxId`, `taxRateSnapshot`, `taxableBase` (base imponible), `taxAmount` (crédito fiscal).

- **En cabecera de Compra:**
- Desglosa `exemptTotal` (total exento), `taxableBaseTotal` (base imponible), `taxTotal` (total IVA), `igtfTotal` (si se pagó en divisa y el proveedor lo facturó) y `grandTotal`.

- **Nota sobre costo:** El `costPrice` del producto se actualiza con el **costo neto sin IVA recuperable** (salvo que el tenant sea no contribuyente/exento y el impuesto forme parte del costo).

#### B. En Cotizaciones y Pedidos (`SalesOrder`)

- Calcula y muestra el desglose estimado por línea (`taxId`, `taxRate`, `taxAmount`) para que el cliente vea desde la cotización cuánto es base imponible, cuánto es exento y cuánto es impuesto.

#### C. En Ventas / Facturación POS (`Document` + `SalesInvoice`)

- **Cálculo 100% en Servidor (nunca confía en el frontend):**

1. Para cada línea (`DocumentLine`), el servidor toma el `taxId` del `Product` (y si hay `priceListId`, calcula sobre el precio de esa lista), guardando el snapshot fiscal inmutable: `taxId`, `taxCode`, `taxRateSnapshot`, `taxableAmount`, `taxAmount`.
2. En cabecera del `Document` / `SalesInvoice` separa:

- `exemptTotal` (suma de líneas exentas)
- `taxableBaseTotal` (suma de bases imponibles gravadas, agrupable por alícuota: 16%, 8%, etc.)
- `taxTotal` (suma de impuestos de líneas)
- `surchargeTotal` (recargos financieros de métodos de pago, si los hay)
- `igtfTotal` (suma de impuestos por pago en divisa, calculado sobre los `PaymentLine` que lo disparen)
- `grandTotal` (`exemptTotal + taxableBaseTotal + taxTotal + surchargeTotal + igtfTotal`).

3. **Inmutabilidad fiscal:** Una vez emitida la factura, aunque mañana cambie la tasa del IVA del 16% al 18% o cambie la tasa cambiaria, el documento conserva `taxRateSnapshot`, `exchangeRate` y los montos exactos con los que fue emitido.

# Segunda parte, primera refinacion de puntos, aclaracion a los huecos anteriores

1. Lo que está mal o desubicado en su crítica (por no mirar el sistema ni las decisiones)
   Querer meter BOM / receta / orden de producción / WIP / rutas como "lo más grande que falta": Esto contradice directamente lo que definimos para panadería, cafetería y sublimación. En esos negocios el rendimiento no es exacto ni fijo por unidad (tinta según color, tela según talla, bultos de harina o sacos de café con consumo variable). Forzar BOM pesado y órdenes de producción rígidas es justo lo que habíamos decidido evitar para no trabar la operación real.

Decir que ServiceBill queda fuera de cuentas por pagar o impuestos: En el diseño previo de Atrio ya se había identificado que ServiceBill es un subsistema aparte para cobros/gastos recurrentes de la empresa y no debe mezclarse con el catálogo de venta en POS; si luego se conecta a egresos/impuestos es algo puntual, no un "gran vacío" del flujo de catálogo/ventas.

Tratar como "vacío" cosas que no se pidieron en el flujo: El flujo pedido era de operación comercial, inventario, compras, ventas/POS, caja, monedas, tasas y denominaciones —no un ERP contable completo con plan de cuentas, asientos de diario, conciliación bancaria, consignación, devoluciones, propinas ni agenda de citas. Meter todo eso de golpe infla el alcance y choca con la disciplina por fases/alcance acotado.

Decir que "hoy documentNumber es libre" o que "no hay idempotencia" como si fuera un fallo del flujo: Eso describe hipótesis sobre el código actual sin haberlo revisado (por ejemplo, en el flujo ya se mencionaba operationId o reglas de transacción, y en el código ya existen mecanismos propios que hay que verificar en el repo, no inventar en el aire).

2. Lo que sí está muy bien visto y conviene incorporar al flujo
   Aunque se excedió en alcance contable/industrial, su crítica sí detectó detalles finos de diseño que mejoran mucho el flujo antes de compararlo con el código:

Vigencia de tasas de impuesto (validFrom / validTo): Muy buen punto. Si mañana cambia el porcentaje de un impuesto en un país, no deberías pisar la tasa anterior a ciegas si quieres mantener historial de vigencias.

Moneda del costPrice y precedencia de listas de precios: El flujo decía que unitPrice vive en referenceCurrency y que PriceList tiene currency, pero faltaba dejar explícito en qué moneda se guarda costPrice y qué pasa si una lista de precios tiene una moneda distinta a la de referencia.

Vuelto y movimientos de caja (changeCurrency, sangrías / reintegros): En el flujo mencionamos pagos mixtos y vueltos en otra moneda, pero faltaba precisar en qué moneda se entrega el vuelto y cómo se llaman/registran explícitamente los retiros/sangrías e ingresos/reintegros de efectivo en la sesión de caja.

Decimales y redondeo por moneda: No todas las monedas usan 2 decimales (por ejemplo, CLP o COP suelen manejarse sin decimales en la práctica), y conviene dejar clara la regla de redondeo (por línea vs. total) para evitar centavos sueltos.

Incoherencias de redacción / nombres repetidos en el flujo:

En impuestos mencionamos applyIgtf y luego applyTransactionTax + transactionTaxId (conviene unificarlo en un solo criterio claro).

En grandTotal escribimos una suma simple (exemptTotal + taxableBaseTotal + taxTotal + surchargeTotal + igtfTotal), pero cuando el precio ya incluye el impuesto (isIncludedInPrice = true), el impuesto viene dentro del precio y no se suma dos veces.

La sección de impuestos quedó pegada al final en vez de integrada en las fases 1, 2 y 3.

3. Veredicto: ¿qué tan bien están las cosas?
   El núcleo del flujo está sólido y alineado a lo que necesitas: cubre estructura multi-sucursal/almacén, monedas y tasas, catálogo híbrido (RESALE, INPUT, ELABORATED, SERVICE), compras, pedidos vs. ventas/POS, impuestos y arqueo ciego por denominaciones sin caer en BOM rígido.

No hace falta reescribirlo entero ni convertirlo en un sistema contable/MRP gigante. Solo conviene limpiar las incoherencias internas del texto y sumar esos 5 puntos finos (vigencia de tasas, moneda de costPrice, moneda del vuelto y sangrías/reintegros, decimales/redondeo y regla de precio con impuesto incluido).

# tercera parte refinaciento de puntos, aclaracion a los huecos anteriores

1. Lo que sí debemos incorporar ya en docs/archive/flujo-a-evaluar.md (Pulido del Core)
   Monedas, tasas y decimales:

Entidad/configuración de moneda con decimals (ej. 0 para CLP/COP, 2 para VES/USD/EUR) y regla explícita de redondeo por línea vs. total.

CurrencyRate con effectiveAt (fecha + hora), validFrom/validTo, source ampliado (OFFICIAL, MARKET, CRYPTO, MANUAL + aprobación cuando sea manual) y soporte bidireccional/inversión (USD→VES y VES→USD).

Dejar explícita la moneda en la que vive costPrice (alineada a referenceCurrency o conversión auditada) y el método de valoración (promedio ponderado o último costo registrado).

Impuestos integrados y consistentes:

Integrar la sección de impuestos dentro de las Fases 1, 2 y 3 (eliminar el bloque pegado al final).

Añadir validFrom/validTo en TaxRate, regla de precedencia (Product.taxId > Category.defaultTaxId), motivos de exención y unificar applyTransactionTax + transactionTaxId (eliminando el booleano suelto applyIgtf).

Corregir la fórmula de grandTotal para contemplar tanto isIncludedInPrice = false (suma) como isIncludedInPrice = true (desglose de base e impuesto sin sumar dos veces), convirtiendo cualquier impuesto de divisa a documentCurrency.

Caja, vueltos y movimientos explícitos:

En PaymentLine, cuando isChange = true, registrar changeCurrency y exchangeRateApplied.

Explicitar los movimientos de caja fuera de ventas/compras (DROP / sangría, TOP_UP / reintegro, PETTY_CASH_EXPENSE), aprobación de descuadre (approvedByUserId cuando excede closeTolerance) y el bloqueo de concurrencia (1 sesión abierta por caja y 1 por usuario).

Terceros y documentos fiscales multi-país (estructura extensible):

Ampliar documentType en Partner (RIF, NIT, RUC, Rut, CUIT, CUIL, RFC, NIF, CIF, CI, DNI, PASSPORT), mantener taxCondition e isRetentionAgent dentro de Partner, y soportar retenciones en compras/cobros.

Estructurar el encabezado fiscal de documentos (documentType: Factura, Nota de Crédito, Nota de Débito, Nota de Entrega; series, controlNumber / folio / timbre fiscal y estado de emisión) dejando claro que las Notas de Crédito / Devoluciones / Anulaciones forman parte del ciclo documental (como fase inmediata si no están en el primer corte).

Catálogo híbrido e idempotencia transversal:

En ProductionEntry (OUTPUT), permitir registrar un unitCostSnapshot estimado/asignado al lote producido sin exigir BOM rígido.

En INPUT vendible (isSellable o modo CONSUMPTION_AND_SALE), distinguir en kardex SALE_INPUT vs. PRODUCTION_CONSUMPTION.

Extender operationId (idempotencia) a compras, traslados y ventas/facturas, no solo a ProductionEntry.

2. Lo que dejamos marcado como "Fuera de alcance / Fase futura" (para no inflar el MVP)
   Conectores específicos de timbrado electrónico por país (DIAN, SII, SRI, CFDI/PAC, ARCA/AFIP, Veri\*factu) — dejar solo los campos genéricos de serie/folio/sello externo en el modelo, sin implementar integraciones gubernamentales todavía.

Comercio exterior / aduanas (HS code, incoterms, aranceles), productos regulados complejos y variantes matriciales completas (mantener opciones/notas en pedido por ahora si aún no hay tabla de variantes en el sistema).
