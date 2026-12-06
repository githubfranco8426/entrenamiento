# Progresión resuelta — Meso 1 (Romper Estancamiento, 01-sep al 05-oct-2026)

Fuente: `Analisis_Entrenamiento_2026-08.md`, sección 6. Ese documento define la progresión en
una tabla de 4 columnas (Semana 1 / Semana 2 / Semana 3 "pico" / Semana 4 "deload"), pero la
sección 8 del mismo documento — y el mesociclo ya cargado en la app — usan **5 semanas reales**
(4 de carga + 1 deload en semana 5). Este archivo resuelve esa inconsistencia: Semana 3 = pico
de la tabla, Semana 4 = se mantiene el pico una semana más, Semana 5 = columna "deload" de la
tabla original.

Microciclos reales (mesociclo `1945a3d1-fb1a-4b17-841d-8e3793ae2dfb`):
- Semana 1: 01–07 sep — completada
- Semana 2: 08–14 sep — activa (ya aplicada, ver conversación previa)
- Semana 3: 15–21 sep — planificada
- Semana 4: 22–28 sep — planificada
- Semana 5 (deload): 29 sep–05 oct — planificada

## Semana 3 (pico) — aplicar a partir del 15-sep

| Rutina / Ejercicio | routine_exercise_id | Peso actual (S2) | Nuevo (S3) | Sets×Reps | RIR |
|---|---|---|---|---|---|
| Día A / Press de Banca (Barra) | `02c0f8e5-af4a-4170-abd9-e84021874dfb` | 75 kg | **77.5 kg** | 4×8 | 1-2 |
| Día A / Press de Banca Inclinado (Mancuerna) | `3bded941-62cc-480c-9c88-dfd825b44b7a` | 25 kg | **27.5 kg** | 3×8 | 1-2 |
| Día B / Sentadilla Búlgara (Mancuerna) | `e603c4db-43c1-413b-9ff7-a2f30b5dec9a` | 25 kg | **27.5 kg** | 3×8 | 1-2 |
| Día B / Peso Muerto (Mancuerna) | `986f161c-4897-438d-9aa9-5908bce725c1` | 25 kg | **27.5 kg** | 4×8 | 1-2 |
| Día C / Peso Muerto (Mancuerna) | `7bd027b4-c2f2-4490-85de-4911c303aacb` | 25 kg | **27.5 kg** | 4×8 | 1-2 |
| Día C / Jalón al Pecho (Cable) | `3fbedd54-8367-4220-a3b1-9a5eeca08a4b` | 57.5 kg | **60 kg** | 4×8 | 1-2 |
| Casa—Tracción / Remo con Mancuerna | `9765e9a2-708d-4f4f-8c02-18b88593d142` | 24 kg | **26 kg** | 3×8 | 1-2 |
| Día B / Extensión de Pierna | `1daf3a40-18aa-40ff-a48f-ddca38b01846` | 70 kg | **72.5 kg** | 4×8-10 | 1-2 |

Nota: los sets/reps también bajan levemente en semana pico (ej. 4×10 → 4×8) según la sección 6
del documento — no es solo un cambio de kg, también hay que actualizar `target_reps_min/max`.

## Semana 4 — mantener el pico (sin valor propio en el documento original)

Repetir exactamente los valores de Semana 3 (misma tabla de arriba). Es una semana de
"sostener el pico" antes del deload ganado en semana 5. Si en la práctica el RIR real baja
de 1 (o aparece dolor articular persistente), preferir repetir semana 3 sin nuevo intento en
vez de forzar otro incremento — el documento no pide subir más acá.

## Semana 5 (deload) — aplicar a partir del 29-sep

| Rutina / Ejercicio | routine_exercise_id | Peso pico (S3/S4) | Deload (S5) | Sets×Reps | RIR |
|---|---|---|---|---|---|
| Día A / Press de Banca (Barra) | `02c0f8e5-af4a-4170-abd9-e84021874dfb` | 77.5 kg | **55 kg** | 3×8 | 4 |
| Día A / Press de Banca Inclinado (Mancuerna) | `3bded941-62cc-480c-9c88-dfd825b44b7a` | 27.5 kg | **15 kg** | 2×10 | 4 |
| Día B / Sentadilla Búlgara (Mancuerna) | `e603c4db-43c1-413b-9ff7-a2f30b5dec9a` | 27.5 kg | **15 kg** | 2×10 | 4 |
| Día B / Peso Muerto (Mancuerna) | `986f161c-4897-438d-9aa9-5908bce725c1` | 27.5 kg | **17.5 kg** | 3×10 | 4 |
| Día C / Peso Muerto (Mancuerna) | `7bd027b4-c2f2-4490-85de-4911c303aacb` | 27.5 kg | **17.5 kg** | 3×10 | 4 |
| Día C / Jalón al Pecho (Cable) | `3fbedd54-8367-4220-a3b1-9a5eeca08a4b` | 60 kg | **40 kg** | 3×12 | 4 |
| Casa—Tracción / Remo con Mancuerna | `9765e9a2-708d-4f4f-8c02-18b88593d142` | 26 kg | **16 kg** | 3×10 | 4 |
| Día B / Extensión de Pierna | `1daf3a40-18aa-40ff-a48f-ddca38b01846` | 72.5 kg | **45 kg** | 3×12 | 4 |

No tocados en ninguna semana (ya personalizados más allá del documento, o sin dato de
progresión propio): Prensa de Piernas (reemplaza Sentadilla por lumbalgia), Extensión de
Tríceps en Polea y Elevación Lateral (protocolo myo-rep custom), Curl de Piernas Sentado,
Remo en Base Rotativa, Press Militar, Tirón a la Cara, Curl Predicador, Remo con Mancuerna
de Casa—Pierna (20kg, distinto del de Casa—Tracción), Plancha (bodyweight — solo baja a
2×30seg en semana deload).
