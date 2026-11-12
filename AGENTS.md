<!-- BEGIN:nextjs-agent-rules -->

# This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

# Contexto de Arquitectura — App Entrenamiento

- **Ruta en PC potente (`DESKTOP-CV0UN4E` / `100.107.213.74`):** `C:/Users/PC/Desktop/Archivos Claude/App entrenamiento`
- **Repo GitHub:** `https://github.com/githubfranco8426/entrenamiento` (`main`)
- **Producción (Vercel):** `https://entrenamiento-kappa.vercel.app`
- **Entorno:** `.env.local` contiene credenciales de Supabase (`NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`), `GEMINI_API_KEY`, `GEMINI_MODEL` y `CRON_SECRET`.

## Módulos Principales
- **Sincronización Offline (`lib/offline/` + `app/api/workouts/[id]/sync`):** Cola en IndexedDB para registrar series sin perder datos y sincronización idempotente por `(workout_exercise_id, set_number)`.
- **Cargas Objetivo (`lib/training/target-load.ts`):** `targetLoadLabel()` formatea cargas homogéneas o por serie (`S1..Sn`).
- **Autorregulación RPE (`lib/autoregulation/`):** Tabla RTS RPE + e1RM con tope de ±10% por sesión y redondeo a `plateIncrementKg`.
- **Check-in Diario Unificado (`app/api/readiness` + `app/api/correctivos`):**
  - `readiness_logs`: sueño, estrés, dolor muscular, energía y turno rotativo 4x4 (`dia1_diurno`, `dia2_nocturno`, `dia3_post_nocturno`, `dia4_libre`).
  - `readiness_clinical`: dolor lumbar (EVA 0-10), rigidez matutina, irradiación, horas sentado.
  - `corrective_logs`: adherencia a rutina de control lumbar.
- **Motor IA de Periodización (`lib/ai/` + `app/api/ai/`):**
  - `lib/ai/context-builder.ts` arma `PeriodizationContext`.
  - `lib/ai/client.ts` invoca Gemini validando con `PeriodizationDecisionSchema` (Zod).
  - `app/api/ai/runs/[id]/approve/route.ts` activa el siguiente microciclo/mesociclo y actualiza `target_sets` in-place sobre las rutinas existentes (`microcycle_id = null`).
