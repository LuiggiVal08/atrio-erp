# Especificación de Requisitos de Software (SRS) — Sistema ERP Unificado (Referencia para Atrio ERP)

## 1. Propósito y Alcance

Este documento define los requisitos funcionales, no funcionales, reglas de negocio y el modelo conceptual de un sistema ERP empresarial unificado, consolidando las mejores prácticas de **SAP ERP**, **Acumatica**, **Dolibarr**, **Krayin** y **kivitendo**. Sirve como plano maestro de referencia para diseñar y escalar **Atrio ERP** con una arquitectura modular, multi-tenant, multi-moneda y adaptable a distintos marcos fiscales.

---

## 2. Principios Arquitectónicos y de Dominio

- **Aislamiento Multi-Tenant y Multi-Empresa:** Todo dato operativo pertenece a un `tenantId` (organización) y opcionalmente a una `companyId` (razón social) y `branchId` (sucursal/punto de operación).
- **Trazabilidad Documental (Document Flow):** Ningún documento operativo borra ni sobrescribe el anterior; las transiciones generan documentos enlazados mediante referencias origen-destino (`sourceDocumentId`).
- **Contabilidad e Inventario Basados en Movimientos (Ledger Append-Only):** Los saldos de inventario y cuentas financieras no se editan directamente; se calculan y proyectan a partir de movimientos inmutables (`IN`, `OUT`, `TRANSFER`, `ADJUSTMENT`, `DEBIT`, `CREDIT`).
- **Inmutabilidad de Tarifas e Historial:** Los precios, listas de proveedores y documentos confirmados conservan revisiones históricas para garantizar auditoría exacta a cualquier fecha pasada.
- **Desacoplamiento Fiscal por Adaptadores:** El núcleo calcula bases imponibles, descuentos e impuestos; la emisión fiscal (impresoras fiscales, facturación electrónica, firmas y numeración legal) se ejecuta mediante conectores desacoplados por país.

---

## 3. Requisitos Funcionales por Módulo

### 3.1. Núcleo, Multi-Tenant y Seguridad (`CORE`)

- **RF-CORE-01 (Estructura Organizacional):** Permitir gestionar múltiples empresas, sucursales, almacenes y cajas por tenant.
- **RF-CORE-02 (Control de Acceso Granular - RBAC):** Definir roles por empresa/sucursal con permisos a nivel de módulo, acción (crear, aprobar, anular, ver costos) y límites de aprobación (ej. monto máximo de descuento o compra).
- **RF-CORE-03 (Campos Personalizados y Atributos):** Soportar atributos dinámicos configurables por tenant sobre terceros, productos y documentos sin modificar el esquema base.
- **RF-CORE-04 (Bitácora de Auditoría):** Registrar usuario, fecha/hora, IP, entidad, acción y valores antes/después en toda operación crítica (confirmación, anulación, ajuste de inventario, cambio de precios).

### 3.2. Gestión de Terceros (`PARTNERS` — Clientes, Proveedores, Empleados)

- **RF-PAR-01 (Entidad Unificada):** Un mismo tercero puede actuar simultáneamente como cliente, proveedor o empleado mediante indicadores de rol (`isCustomer`, `isSupplier`, `isEmployee`).
- **RF-PAR-02 (Identificación y Cumplimiento Fiscal):** Validar formato y unicidad de identificador fiscal (`taxId` / RIF / NIT), régimen tributario, condición frente a retenciones y múltiples direcciones (fiscal, entrega, cobro).
- **RF-PAR-03 (Condiciones Comerciales y Riesgo):** Configurar moneda preferida, lista de precios asignada, plazo de crédito (`paymentTerms`), límite de crédito y bloqueo automático por mora o exceso de cupo.

### 3.3. Catálogo, Unidades de Medida y Listas de Precios (`CATALOG`)

- **RF-CAT-01 (Tipos de Ítems):** Soportar bienes inventariables (`goods`), servicios (`service`), kits/combos (`bundle`) y activos/insumos internos.
- **RF-CAT-02 (Unidades de Medida - UoM):** Definir una unidad base por producto y factores de conversión explícitos para compra, almacenamiento y venta (ej. 1 Caja = 24 Unidades; 1 Saco = 50 Kg).
- **RF-CAT-03 (Listas de Precios de Venta):** Permitir múltiples tarifarios por moneda, sucursal o segmento de cliente, con vigencia (`validFrom`, `validTo`), descuentos por volumen y prioridad de aplicación.
- **RF-CAT-04 (Listas de Precios de Proveedores con Revisiones Inmutables):** Registrar los costos pactados por proveedor, código de fabricante, tiempo de entrega (`leadTime`) y cantidad mínima de compra. Cada actualización crea una nueva revisión versionada sin alterar cotizaciones u órdenes previas.

### 3.4. Almacenes e Inventario (`INVENTORY`)

- **RF-INV-01 (Multi-Almacén y Ubicaciones):** Gestionar múltiples depósitos y ubicaciones internas (pasillo, estante, zona de recepción, zona de cuarentena).
- **RF-INV-02 (Saldos Diferenciados):** Distinguir en tiempo real entre existencia física (`onHand`), mercancía comprometida/reservada por pedidos (`reserved`), mercancía en tránsito (`inTransit`) y saldo disponible para venta (`available = onHand - reserved`).
- **RF-INV-03 (Trazabilidad por Lotes y Series):** Soportar seguimiento opcional por número de lote, fecha de vencimiento (FEFO/FIFO) y número de serie único por unidad.
- **RF-INV-04 (Transferencias entre Almacenes):** Ejecutar traslados en dos pasos (`Salida de Origen → En Tránsito → Recepción en Destino`), permitiendo registrar diferencias o mermas durante el transporte.
- **RF-INV-05 (Conteos Cíclicos y Ajustes):** Permitir tomas físicas de inventario, comparación contra saldo teórico y generación de ajustes aprobados con motivo obligatorio.
- **RF-INV-06 (Costeo de Inventario):** Calcular costo promedio ponderado (o FIFO) por almacén/empresa en moneda base con cada entrada valorizada.

### 3.5. Compras y Abastecimiento (`PURCHASING`)

- **RF-PUR-01 (Flujo Documental de Compras):** Soportar el ciclo completo: `Requisición → Solicitud de Cotización → Orden de Compra (OC) → Recepción de Mercancía → Factura de Proveedor → Nota de Crédito/Débito`.
- **RF-PUR-02 (Recepciones Parciales y Múltiples):** Permitir recibir una OC en varias entregas parciales, manteniendo el saldo pendiente por recibir hasta cerrar o cancelar el remanente.
- **RF-PUR-03 (Validación a Tres Vías - Three-Way Matching):** Contrastar cantidades y precios entre **Orden de Compra**, **Recepción Física** y **Factura del Proveedor**, alertando o bloqueando desviaciones fuera de tolerancia.
- **RF-PUR-04 (Costos Asociados / Landed Costs):** Prorratear fletes, aranceles y seguros sobre los productos recibidos para actualizar su costo real en almacén.

### 3.6. Ventas, CRM y Facturación (`SALES`)

- **RF-SAL-01 (Flujo Documental de Ventas):** Soportar el ciclo: `Oportunidad / Cotización → Pedido de Venta → Reserva de Stock → Despacho / Nota de Entrega → Factura de Venta → Devolución / Nota de Crédito`.
- **RF-SAL-02 (Control de Stock y Crédito en Pedido):** Validar disponibilidad de inventario (con opción de reserva automática) y cupo de crédito del cliente al confirmar un pedido.
- **RF-SAL-03 (Facturación Parcial y Agrupada):** Permitir facturar parcialmente un pedido según lo despachado, o consolidar múltiples notas de entrega de un mismo cliente en una sola factura.
- **RF-SAL-04 (Gestión de Devoluciones - RMA):** Procesar devoluciones vinculadas a una factura o entrega previa, definiendo si el ítem reingresa a stock vendible o pasa a merma/cuarentena, y emitiendo la nota de crédito correspondiente.

### 3.7. Caja, Bancos, Multi-Moneda y Cuentas por Cobrar/Pagar (`FINANCE`)

- **RF-FIN-01 (Multi-Moneda con Tasa Histórica):** Operar con moneda base contable y múltiples monedas transaccionales, registrando la tasa de cambio vigente al momento de cada documento y cada pago, y calculando automáticamente diferencias cambiarias realizadas.
- **RF-FIN-02 (Cuentas de Tesorería):** Administrar cajas físicas, cuentas bancarias y billeteras digitales, cada una vinculada a una moneda específica y empresa/sucursal.
- **RF-FIN-03 (Pagos Mixtos, Parciales y Anticipos):** Permitir liquidar una factura con múltiples métodos de pago (efectivo, transferencia, tarjeta, pasarela/crédito comercial), registrar abonos parciales y aplicar anticipos previos de clientes o proveedores.
- **RF-FIN-04 (Transferencias y Conciliación):** Registrar traspasos entre cajas/bancos (incluyendo conversión de moneda) y conciliar movimientos contra estados de cuenta.
- **RF-FIN-05 (Cuentas por Cobrar y Pagar):** Consultar antigüedad de saldos (_aging report_), estados de cuenta por tercero y programación de pagos a proveedores.

### 3.8. Motor de Impuestos y Adaptadores Fiscales (`FISCAL`)

- **RF-FIS-01 (Configuración Tributaria Flexible):** Soportar múltiples alícuotas de impuestos (IVA general, reducido, exento, impuestos especiales), percepciones y retenciones configurables por país, producto y condición del tercero.
- **RF-FIS-02 (Ciclo de Vida Fiscal Desacoplado):** Cada documento fiscal mantiene un estado independiente (`notRequired`, `pending`, `submitted`, `authorized`, `rejected`, `voided`), almacenando folio/número de control, identificador único (ej. CUFE/UUID), sello/QR y respuesta del proveedor fiscal.
- **RF-FIS-03 (Tolerancia a Fallos y Reintentos):** Si el servicio fiscal externo o agente local (ej. impresora fiscal LAN o API tributaria) no está disponible, encolar el envío con idempotencia sin perder la integridad de la operación comercial.

---

## 4. Modelo de Estados de Documentos Transaccionales

Todo documento operativo (Orden de Compra, Pedido de Venta, Transferencia, Factura) debe regirse por una máquina de estados estricta:

1. **`DRAFT` (Borrador):** Editable libremente. No afecta inventario, saldos ni correlativos fiscales.
2. **`PENDING_APPROVAL` (Pendiente de Aprobación):** Opcional según reglas de umbral (monto, descuento o límite de crédito).
3. **`CONFIRMED` / `OPEN` (Confirmado):** Asigna numeración definitiva, compromete stock o cupo y habilita los pasos siguientes.
4. **`PARTIALLY_FULFILLED` / `PARTIALLY_PAID` (Parcial):** Se ha ejecutado o liquidado una fracción; mantiene saldo vivo pendiente.
5. **`COMPLETED` / `PAID` (Completado):** Ejecutado y liquidado al 100%. Documento cerrado.
6. **`CANCELLED` / `VOIDED` (Anulado):** Solo permitido directamente desde `DRAFT` o `CONFIRMED` sin movimientos posteriores; si ya tiene impacto físico o fiscal, exige documento compensatorio (Nota de Crédito / Reverso).

---

## 5. Requisitos No Funcionales

- **RNF-01 (Idempotencia):** Toda petición de confirmación de documento, movimiento de inventario o registro de pago debe aceptar una clave de idempotencia (`idempotencyKey`) para evitar duplicados por reintentos de red.
- **RNF-02 (Integridad Transaccional y Concurrencia):** Las actualizaciones de stock y saldos deben ejecutarse dentro de transacciones ACID con bloqueo optimista (`version`) o pesimista para evitar saldos negativos por concurrencia.
- **RNF-03 (Precisión Decimal):** Todos los montos monetarios, tasas de cambio y cantidades deben almacenarse con precisión decimal exacta (`DECIMAL(18,6)` para costos/tasas y `DECIMAL(18,2)` o `(18,4)` para totales), prohibiendo aritmética de punto flotante binario.
- **RNF-04 (Arquitectura Orientada a Eventos):** Los módulos se comunican mediante eventos de dominio internos (ej. `InvoiceConfirmed`, `StockMoved`, `PaymentRegistered`) para desacoplar notificaciones, proyecciones contables y conectores fiscales.
- **RNF-05 (Rendimiento y Paginación):** Consultas de catálogos, movimientos y reportes deben soportar paginación basada en cursor o página con índices compuestos por `(tenantId, createdAt)` y `(tenantId, status)`.

---

## 6. Reglas de Oro de Implementación

1. **Nunca borrar historia:** Un documento confirmado nunca se elimina con `DELETE`; se anula o se compensa.
2. **El precio vive en el documento:** Al confirmar una línea de compra o venta, el precio unitario, impuesto y tasa de cambio quedan congelados en el documento aunque el maestro de productos cambie después.
3. **Separar hecho físico de hecho financiero:** Que llegue mercancía (recepción) y que llegue la factura del proveedor son eventos distintos que pueden ocurrir en momentos diferentes y deben conciliarse.
