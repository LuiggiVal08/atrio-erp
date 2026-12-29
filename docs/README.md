# Documentación Atrio ERP — Fuente Única de Verdad

> **Regla:** este archivo es el mapa canónico. Si un documento no está indexado aquí, trátalo como histórico/no canónico hasta clasificarlo.  
> **No tocar como fuente comparativa:** `SRS.md` y `analisis-srs-vs-sistema.md` son el par requisito↔código; se actualizan solo con ese propósito.

## 1) Entradas rápidas (leer primero)

| Qué necesitas | Documento canónico | Estado |
|---|---|---|
| Visión/producto | [`../PRODUCT.md`](../PRODUCT.md) | Vigente |
| Diseño UI del producto | [`../DESIGN.md`](../DESIGN.md) | Vigente |
| Reglas de trabajo/agentes | [`../AGENTS.md`](../AGENTS.md) | Vigente |
| Arquitectura base | [`../specs/001-architecture/001-system-architecture.md`](../specs/001-architecture/001-system-architecture.md) + ADRs | Vigente |
| ADRs (decisiones) | [`../specs/architecture/decisions/`](../specs/architecture/decisions/) | Vigente (canónico) |
| Flujo operativo maestro | [`flows/flujo-maestro.md`](flows/flujo-maestro.md) | Vigente (contrato) |
| Auditoría del flujo maestro | [`flows/auditoria-flujo-maestro.md`](flows/auditoria-flujo-maestro.md) | Vigente (registro de cierre) |
| Validación E2E operativa | [`flows/e2e-operational-flow.md`](flows/e2e-operational-flow.md) | Snapshot vigente |
| Bitácora E2E | [`flows/flow-validation-log.md`](flows/flow-validation-log.md) | Log (append-only) |
| SRS (requisitos) | [`reference/SRS.md`](reference/SRS.md) | Referencia comparativa |
| Análisis SRS vs sistema | [`reference/analisis-srs-vs-sistema.md`](reference/analisis-srs-vs-sistema.md) | Referencia comparativa |
| Estado migración compras | [`status/purchasing-migration-status.md`](status/purchasing-migration-status.md) | Status (fecha en doc) |
| Deuda trazabilidad lotes | [`status/lot-traceability-debt.md`](status/lot-traceability-debt.md) | Deuda activa |
| Guía BYO de proveedores AI | [`reference/ai-provider-byo-guide.md`](reference/ai-provider-byo-guide.md) | Vigente |

## 2) Taxonomía

```
docs/
  README.md                  # ESTE ARCHIVO: índice canónico
  flows/                     # Flujos operativos y validaciones
  reference/                 # SRS/análisis y material de referencia comparativa
  status/                    # Estados de migración/deuda (con fecha)
  evidence/                  # Evidencia visual (screenshots)
  archive/                   # Histórico congelado/superseded (no usar como verdad actual)
specs/
  architecture/decisions/    # ADRs canónicos (ADR-0001+)
  001-architecture/          # Principios/estándares arquitectónicos
  ...                        # Specs por feature/iniciativa
design-system/
  atrio-erp/                 # Artefactos de design system (ver estado abajo)
PRODUCT.md                   # Visión/propósito/usuarios/principios
DESIGN.md                    # Diseño UI canónico del producto
AGENTS.md                    # Convenciones operativas para agentes
```

## 3) ADRs — ubicación canónica única

- **Canónico:** `specs/architecture/decisions/ADR-XXXX-*.md`
- **Histórico movido:** los ADR-0001..0008 antes en `docs/adr/` se consolidan aquí.
- **Regla:** no crear ADRs en `docs/adr/`. Si existe `docs/adr/`, es solo un puntero.

## 4) Flujos — cuál es la verdad

| Documento | Rol | Usar como verdad |
|---|---|---|
| `flows/flujo-maestro.md` | Contrato operativo único | **Sí** |
| `flows/auditoria-flujo-maestro.md` | Auditoría/cierre contra flujo maestro | Sí, como registro de cierre |
| `flows/e2e-operational-flow.md` | Runbook/gates E2E | Sí, como snapshot operativo |
| `flows/flow-validation-log.md` | Bitácora | Solo evidencia histórica |
| `archive/flujo-a-evaluar.md` | Evaluación congelada | **No** (histórico) |

## 5) Design system

| Documento | Estado | Nota |
|---|---|---|
| `../DESIGN.md` | **Canónico** | “Calm Control Room”, dark-first, tokens actuales del producto. |
| `../design-system/atrio-erp/MASTER.md` | **Superseded/Archivado** | Paleta azul/Fira “Analytics Dashboard” anterior; no usar para nuevas UIs. |
| `../design-system/atrio-erp/pages/*.md` | Referencia puntual | Usar solo si no contradice `DESIGN.md`; marcar al actualizar. |

## 6) Specs — cómo leerlas

- `specs/000-*`, `001-*`, `002-*`: fundamentos/charter/arquitectura/implementación.
- `specs/P-1-*`, `P-2-*`: product design y domain discovery.
- `specs/003-*` en adelante: iniciativas/features; **verificar estado real en código** antes de asumir implementación completa.
- `specs/*/tasks.md`, `plan.md`, `spec.md`: pueden ser históricos de una ola; contrastar con git/código.

## 7) Política de mantenimiento

- Todo doc de **status/deuda** debe tener fecha y owner/área.
- Todo doc **histórico** va a `docs/archive/` con cabecera `ARCHIVED`.
- No duplicar ADRs ni flujos “maestros”; enlazar al canónico.
- SRS/análisis SRS: no editar salvo actualización deliberada del par requisito↔código.
