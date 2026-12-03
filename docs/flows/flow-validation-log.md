# Log de validación del flujo operativo (ub-mode)

## 2026-11-24 — Paso 0: baseline

| # | Acción | Razón |
|---|---|---|
| 0.1 | Lectura de la skill `ub-mode` y de `README.md` | Fijar reglas de trabajo antes de tocar código |
| 0.2 | Exploración de implementación y de tests (agentes de solo lectura) | Saber qué existe y dónde están las lagunas |
| 0.3 | `git status --short --branch` + `git log -1` | Registrar rama (`feat/purchasing-migration`), HEAD (`48a41fa`) y cambios locales |
| 0.4 | Clasificación de 395 entradas del working tree (268 M, 123 ??, 4 D) | Decidir qué es seguro limpiar |
| 0.5 | Búsqueda de referencias a `temp/`, `public/img/`, `logotipo.svg` | Confirmar que `public/img` y el logo sí se usan; `temp/` no |
| 0.6 | Sin borrar nada; candidatos `temp/` y `*:Zone.Identifier` quedan pendientes de decisión | Regla ub-mode: trabajo sin commitear espera decisión |

| 0.7 | Crear `docs/flows/flow-validation-log.md` | Registrar cada acción y su razón, requisito de ub-mode |
| 0.8 | Crear `docs/flows/e2e-operational-flow.md` con el flujo, criterios de aceptación, mapa de tests, lagunas, comandos y gates | Fijar el contexto antes de tocar tests o código |
| 0.9 | Guardar memoria `e2e-operational-flow-checklist` apuntando a ambos archivos | Evitar pérdida de contexto entre sesiones |

| 0.10 | Fijar memoria con prioridad 4 | Que aparezca primero en recalls futuros |

## Paso 2 — Auditoría y tests

| # | Acción | Razón |
|---|---|---|
| 2.1 | Revisar cobertura API/Web con agentes de solo lectura | Contrastar el flujo con los tests existentes |
| 2.2 | Escribir `tests/unit/pos/pos.controller.spec.ts` | Cubrir el vuelto multimoneda desde la frontera HTTP |
| 2.3 | Ejecutar ese test: falló con "Expected changeCurrency VES / Received sin la propiedad" | confirmar el bug exacto antes de tocar código |
| 2.4 | Crear `tests/unit/cash-payments/cash-denomination.service.spec.ts` (7 tests) | El catálogo/conteo de denominaciones no tenía spec |
| 2.5 | Añadir test de IGTF en `quick-sale.service.spec.ts` | Asegurar que el IGTF de la tasa llega a la línea de pago |
| 2.6 | Añadir tests de concurrencia (caja/usuario) y tolerancia exacta en `cash-session.service.spec.ts` | Cubrir reglas explícitas del flujo que solo tenía parcialmente |

## Paso 3 — Revisión de código

| # | Acción | Razón |
|---|---|---|
| 3.1 | Confirmar que `QuickSaleDto.changeCurrency` existía pero el controlador no lo reenviaba | Bloqueante real del vuelto en otra moneda |
| 3.2 | Fix mínimo: reenviar `changeCurrency` en `pos.controller.ts:78` | Una decisión, un lugar |
| 3.3 | Test en verde | Verificar que el fix resuelve el fallo esperado |
| 3.4 | IGTF: `PaymentRateService` ya lo calcula y QuickSale lo persiste; test añadido | No requería cambio de código |
| 3.5 | Denominaciones y concurrencia: código ya válido; tests añadidos | No requería cambio de código |
| 3.6 | Deuda no bloqueante (sin cambio): filtro por tipo de pago solo en opciones avanzadas, sin flujo de aprobación de diferencias, `InvoiceTaxDetail` no se escribe en QuickSale, capability matrix desactualizada | "Arreglar solo bloqueantes" según decisión del usuario |

## Paso 4 — Gates

| # | Acción | Razón | Resultado |
|---|---|---|---|
| 4.1 | `npm run typecheck` en API y Web | Validar tipos tras los cambios | OK |
| 4.2 | `npm run build` en API y Web | Validar compilación | OK |
| 4.3 | `npm test -- --runInBand --silent` desde el host | Primer intento de suite API | Los contract tests colgaban en `createTestApp()`: Redis no está publicado en el host |
| 4.4 | Regenerar Prisma Client dentro del contenedor API | El contenedor tenía client viejo (`referenceCurrency`, `resource` desconocidos) y la API devolvía 500 | OK; health 200 |
| 4.5 | Ejecutar la suite API dentro de `docker compose exec api` | El contenedor resuelve `REDIS_HOST=redis` | 175 suites / 1171 tests en verde (unit + contract) |
| 4.6 | `npm run test:migrations` dentro del contenedor | Validar migraciones | 72/73; fallo `rollback.spec.ts` por ruta `/specs/003-business-partners/migration-status.md` no montada en el contenedor (entorno, no código) |
| 4.7 | `npx vitest --run --reporter=dot` en Web | Suite unitaria Web | 1 fallo ajeno al flujo: `Editar empleados > ... opción 'Ventas'`; no tocado por decisión "solo bloqueantes" |
| 4.8 | Añadir `MINIO_ENDPOINT=minio` y credenciales al override de Docker | `GET /inventory/brands` daba 500 porque la API usaba `localhost:9000` dentro del contenedor | OK; listado de marcas 200 |

## Paso 5 — Playwright (mocks + API real)

| # | Acción | Razón | Resultado |
|---|---|---|---|
| 5.1 | `npx playwright test tests/usability/keyboard --retries=0` | Capa con mocks y teclado | 34/34 |
| 5.2 | Primer intento de specs de flujo real | Detectar lagunas de entorno y de tests | 3 fallos: form de marca escribía antes del `reset` de datos; los specs híbridos entraban a `/pos` sin turno y el shell redirigía a `/cash/registers` |
| 5.3 | Esperar a que carguen las listas antes de escribir y abrir turno por API en los specs híbridos | Eliminar carreras y dependencia de sesión previa | los 2 specs híbridos pasan |
| 5.4 | Verificar altas por API y esperar la respuesta de guardado en el spec de onboarding | Evitar depender de paginación y de mutaciones asíncronas | el spec de onboarding pasa |
| 5.5 | `npx playwright test --retries=0 --reporter=list` (suite completa) | Regresión final completa | 66/66 en verde |

## Estado final

- Flujo validado con API real y UI: altas, caja, POS, IGTF/vueltos, inventario, producción, compras y cierre de sesiones previas.
- Sin commits ni push.
- Deuda/no bloqueantes: filtro de pago en opciones avanzadas, aprobación de diferencias de caja, `InvoiceTaxDetail` en QuickSale, capability matrix, test de empleados "Ventas", ruta `/specs` en contenedor.

## Paso 6 — Cierre y decisiones

| # | Acción | Razón | Resultado |
|---|---|---|---|
| 6.1 | Generar 10 screenshots del flujo con Playwright contra API real | Evidencia visual de la sesión manual asistida | `docs/evidence/*.png` + `docs/evidence/README.md` |
| 6.2 | Conservar `temp/` y `*:Zone.Identifier` | Decisión del usuario | Sin borrados adicionales |
| 6.3 | No commitear | Decisión del usuario | Cambios permanecen en el working tree |

## Pendiente

- Ninguno para esta sesión. Los no bloqueantes quedan documentados en `docs/flows/e2e-operational-flow.md`.
