# Plan de mejoras — App Entrenamiento (6 dic 2026)

Base: revisión del código (`main` @ 1edd146 + cambios sin commitear), los diseños Stitch en `design/stitch-redesign/` y la pantalla de login en móvil (375 px). "Hoy" revisado en vivo con sesión iniciada (375 px). La sesión en vivo todavía no se revisó en pantalla: no se inició un entreno para no crear datos.

## Diagnóstico corto

- **Demasiadas secciones.** 10 entradas de menú (Hoy, Calendario, Rutinas, Correctivos, Plan, Rendimiento, Nutrición, IA, Coach, Ajustes). En móvil caben 4 y el resto queda escondido en "Más".
- **"Hoy" hace de todo.** El dashboard lanza 12 consultas y muestra check-in, métricas corporales, rutina del día, actividad semanal, volumen, estancamiento, ACWR, revisión IA, nutrición y últimos entrenos. Falta jerarquía: no queda claro qué hacer primero.
- **Texto de relleno en el login.** "Motor neuronal v2.4 · Listo", botón de FaceID que no funciona (solo muestra "todavía no disponible"), etiquetas como "+0.25 RIR" y "DUP/AUTO". Suena a demo, no a herramienta tuya.
- **Sesión en vivo pesada.** `workout-session.tsx` tiene 947 líneas y 13 estados. Es la pantalla que más usas y la más difícil de mejorar sin romper nada.
- **Trabajo a medio cerrar.** Consentimiento de coach sin commitear (2 migraciones, 8 archivos modificados, 11 tests nuevos). 3 tests fallan en `lib/consent-deletion.database.test.ts`.
- **README genérico** de create-next-app. La documentación real vive en `AGENTS.md`.

## Avance (6 dic)

- ✅ Tests de borrado de cuenta arreglados: al borrar un usuario se eliminan sus vínculos coach/atleta y su rastro en la auditoría (trigger en `auth.users`, dentro de `20261110120000_coach_consent.sql`). Suite completa: 91/91.
- ✅ Login sin relleno: fuera "Motor neuronal v2.4", el FaceID falso, las tarjetas de "capacidades" y la frase final.
- ✅ Barra lateral y cabecera móvil muestran el día del turno 4x4 (p. ej. "Día 2 · Nocturno · entreno antes").
- ✅ Textos pasados de voseo argentino a tú (revisá → revisa, podés → puedes, etc.) en toda la app.
- ⏳ Pendiente: commit/PR y aplicar migraciones de coach en Supabase.

## Hallazgos en "Hoy" (en vivo)

- Orden actual: saludo → sesión programada → semana (L–D) → check-in → … → alerta de estancamiento → nutrición → **propuesta IA completa en texto** (varias pantallas de scroll).
- La alerta de estancamiento incluye **Plancha (1 kg, 5 sesiones)**: es isométrico, no debería contar como estancamiento por carga.
- Hay una propuesta de progresión IA pendiente del 06/12 03:23 — Meso 3, Semana 3, Intensificación. El plan sí está al día.

## Fase 0 — Ordenar la casa (antes de rediseñar)

1. Arreglar los 3 tests de borrado de cuenta en `consent-deletion.database.test.ts`.
2. Commitear el trabajo de coach/consentimiento en su propia rama + PR, y aplicar las migraciones en Supabase.
3. Reemplazar el README con lo esencial: cómo levantar (`launch.json` → `app-entrenamiento-dev`, puerto 3221), variables de entorno y módulos.

**Listo cuando:** `npm test` en verde y el árbol de git limpio.

## Fase 1 — Limpieza visual rápida (1 sesión)

1. Login: quitar "Motor neuronal v2.4", el botón falso de FaceID y las etiquetas técnicas. Dejar logo, email, contraseña, "¿Olvidaste tu contraseña?". Si quieres biometría de verdad, va en Fase 5 con passkeys (WebAuthn).
2. Barra lateral: sacar el subtítulo "Precision Athleticism" o cambiarlo por algo útil (semana del meso actual, p. ej. "Meso 2 · Semana 3").
3. Revisar etiquetas en mayúsculas y monoespaciadas: dejarlas solo para cifras (kg, RIR, reps).
4. Pasar el skill `/unslop` por login, Hoy y la sesión en vivo, siguiendo la paleta cobalto que ya existe.

## Fase 2 — Navegación con 5 destinos

| Móvil (barra inferior) | Agrupa |
|---|---|
| **Hoy** | dashboard + check-in |
| **Entrenar** | Rutinas + sesión en vivo + Correctivos |
| **Plan** | Calendario + Plan (meso/micro) + IA |
| **Progreso** | Rendimiento + fotos + métricas corporales |
| **Más** | Nutrición, Coach, Ajustes |

En escritorio la barra lateral usa los mismos 5 grupos con subsecciones. Rutas actuales se mantienen (solo cambia el menú), así no se rompen enlaces.

## Fase 3 — "Hoy" según tu turno 4x4

La app ya sabe en qué día del turno estás (`shiftTypeForDate`). Usarlo para decidir **una** acción principal:

- **Día 1 (diurno, entreno noche) y Día 4 (libre):** tarjeta grande "Empezar Día X" con cargas objetivo.
- **Día 2 (nocturno, entreno antes):** igual, pero con aviso de hora límite y versión corta opcional.
- **Día 3 (post-nocturno):** sin entreno. Mostrar correctivos lumbares + check-in de recuperación.

Orden de la pantalla: 1) check-in (si falta) → 2) acción principal → 3) alertas solo si hay (ACWR, estancamiento, propuesta IA pendiente) → 4) resto colapsado. Volumen semanal, actividad y métricas corporales se van a **Progreso**. Meta: de ~10 bloques a 3–4 visibles sin scroll.

## Fase 4 — Sesión en vivo (la más importante)

1. Partir `workout-session.tsx` en piezas: lista de ejercicios, tarjeta de serie, registro de serie, resumen. Sin cambiar comportamiento; tests antes y después.
2. UX de gimnasio, una mano:
   - Peso y reps precargados con el objetivo; botones +/− grandes (incremento = `plateIncrementKg`).
   - Un toque para "Serie hecha como estaba planeada".
   - Descanso que arranca solo, vibración al terminar y pantalla siempre encendida (Wake Lock).
   - RPE/RIR con 4–5 botones, no con campo de texto.
3. Indicador claro de offline/sincronizando (la cola IndexedDB ya existe, falta mostrarla).

## Fase 5 — Funciones

1. **Propuesta IA compacta:** en Hoy mostrar solo el resumen ("+2,5 kg en 4 ejercicios, 1 se mantiene") con botón Aprobar/Rechazar; el detalle por ejercicio va en /ai.
1b. **Excluir isométricos** (plancha, holds) de la alerta de estancamiento o medirlos por tiempo.
2. **Cron de periodización:** se llama `weekly-periodization` pero corre todos los días a las 06:00 (`vercel.json`). Confirmar si es intencional.
3. **Hevy:** ya hay script `import:hevy` y el MCP de Hevy está conectado. Decidir si Hevy sigue en uso o si se importa el historial una vez y se deja.
4. **Nutrición conectada al turno:** el plan de comidas por turno ya existe (`MEAL_PLAN_BY_SHIFT`); mostrar solo la comida siguiente en Hoy.
5. **Passkeys** si quieres entrar sin contraseña.

## Fase 6 — Técnica y calidad

- Revisar tiempos de carga de Hoy en móvil (12 consultas en paralelo; mover lo que no se ve arriba a carga diferida).
- Accesibilidad: contraste de textos grises, tamaño táctil mínimo de 44 px, foco visible.
- Prueba end-to-end de la sesión en vivo offline → online.

## Orden recomendado

Fase 0 → 1 → 4 → 3 → 2 → 5 → 6. La sesión en vivo va antes que Hoy porque es donde más tiempo pasas con el teléfono en la mano.
