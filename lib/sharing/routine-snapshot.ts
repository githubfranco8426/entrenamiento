import { z } from "zod";

export { suggestClientTitle } from "./client-title";

/** Copia congelada de una rutina tal como se entregó al cliente. */
export const SharedSetSchema = z.object({
  repsMin: z.number().nullable(),
  repsMax: z.number().nullable(),
  rpe: z.number().nullable(),
  weightKg: z.number().nullable(),
  restSeconds: z.number().nullable(),
});

export const SharedExerciseSchema = z.object({
  name: z.string(),
  muscleGroup: z.string().nullable(),
  equipment: z.string().nullable(),
  thumbnailUrl: z.string().nullable(),
  videoUrl: z.string().nullable(),
  cues: z.array(z.string()),
  notes: z.string().nullable(),
  sets: z.array(SharedSetSchema),
});

export const RoutineSnapshotSchema = z.object({
  version: z.literal(1),
  title: z.string(),
  dayLabel: z.string().nullable(),
  exercises: z.array(SharedExerciseSchema),
});

export type RoutineSnapshot = z.infer<typeof RoutineSnapshotSchema>;
export type SharedSet = z.infer<typeof SharedSetSchema>;

interface SourceTargetSet {
  set_index: number;
  target_reps_min: number | null;
  target_reps_max: number | null;
  target_rpe: number | null;
  target_weight_kg: number | null;
  rest_seconds: number | null;
}

interface SourceRoutine {
  title: string;
  day_label: string | null;
  routine_exercises: Array<{
    order_index: number;
    notes: string | null;
    exercises: {
      name: string;
      muscle_group: string | null;
      equipment: string | null;
      thumbnail_url: string | null;
      video_url: string | null;
      cues: string[] | null;
    } | null;
    target_sets: SourceTargetSet[] | null;
  }> | null;
}

export function buildRoutineSnapshot(routine: SourceRoutine, clientTitle?: string): RoutineSnapshot {
  const exercises = [...(routine.routine_exercises ?? [])]
    .filter((re) => re.exercises)
    .sort((a, b) => a.order_index - b.order_index)
    .map((re) => ({
      name: re.exercises!.name,
      muscleGroup: re.exercises!.muscle_group,
      equipment: re.exercises!.equipment,
      thumbnailUrl: re.exercises!.thumbnail_url,
      videoUrl: re.exercises!.video_url,
      cues: re.exercises!.cues ?? [],
      notes: re.notes?.trim() ? re.notes.trim() : null,
      sets: [...(re.target_sets ?? [])]
        .sort((a, b) => a.set_index - b.set_index)
        .map((s) => ({
          repsMin: s.target_reps_min,
          repsMax: s.target_reps_max,
          rpe: s.target_rpe,
          weightKg: s.target_weight_kg,
          restSeconds: s.rest_seconds,
        })),
    }));
  return { version: 1, title: clientTitle?.trim() || routine.title, dayLabel: routine.day_label, exercises };
}

/** "3 × 8–10" o "3 series" si no hay reps programadas. */
export function setsSummary(sets: SharedSet[]): string {
  if (!sets.length) return "Sin series programadas";
  const first = sets[0];
  if (first.repsMin == null) return `${sets.length} ${sets.length === 1 ? "serie" : "series"}`;
  const reps = first.repsMax && first.repsMax !== first.repsMin ? `${first.repsMin}–${first.repsMax}` : `${first.repsMin}`;
  return `${sets.length} × ${reps}`;
}

export function loadSummary(sets: SharedSet[]): string | null {
  const loads = sets.map((s) => s.weightKg);
  if (loads.every((w) => w == null)) return null;
  if (loads.every((w) => w === loads[0])) return `${loads[0]} kg`;
  return loads.map((w, i) => `S${i + 1}: ${w == null ? "—" : `${w} kg`}`).join(" · ");
}

export function restSummary(sets: SharedSet[]): string | null {
  const rest = sets.find((s) => s.restSeconds != null)?.restSeconds;
  if (rest == null) return null;
  return rest >= 60 && rest % 60 === 0 ? `${rest / 60} min` : `${rest} s`;
}

/** Token de 32 bytes en base64url (43 caracteres): no adivinable. */
export function createShareToken(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(32));
  return Buffer.from(bytes).toString("base64url");
}

export const SHARE_TOKEN_PATTERN = /^[A-Za-z0-9_-]{43}$/;
