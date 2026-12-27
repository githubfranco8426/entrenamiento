import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/types/database";
import type { WorkoutData } from "@/lib/workouts/model";
import { suggestLoad, type LoadSuggestion } from "@/lib/training/next-load";

/**
 * Sugerencias por ejercicio de la rutina, comparando con la última sesión del mismo bloque.
 * Al empezar un bloque el plan cambia rangos y pesos a propósito, por eso no se mira el anterior.
 */
export async function getLoadSuggestions(
  supabase: SupabaseClient<Database>,
  workout: WorkoutData & { microcycle_id: string | null },
): Promise<Record<string, LoadSuggestion>> {
  const routineExercises = workout.routines?.routine_exercises ?? [];
  if (workout.ended_at || !workout.microcycle_id || routineExercises.length === 0) return {};

  const { data: week } = await supabase
    .from("microcycles")
    .select("is_deload, mesocycle_id, mesocycles(phase)")
    .eq("id", workout.microcycle_id)
    .maybeSingle();
  if (!week || week.is_deload || week.mesocycles?.phase === "deload") return {};

  const { data: weeks } = await supabase
    .from("microcycles")
    .select("id")
    .eq("mesocycle_id", week.mesocycle_id)
    .eq("is_deload", false);

  const { data: history, error } = await supabase
    .from("workout_exercises")
    .select(
      "exercise_id, workouts!inner(started_at), routine_exercises(target_sets(set_type, target_reps_min, target_reps_max, target_rpe, target_weight_kg)), set_logs(set_type, weight_kg, reps, rpe_actual)",
    )
    .eq("user_id", workout.user_id)
    .in("exercise_id", routineExercises.map((re) => re.exercise_id))
    .in("workouts.microcycle_id", (weeks ?? []).map((w) => w.id))
    .not("workouts.ended_at", "is", null)
    .lt("workouts.started_at", workout.started_at);
  // La sugerencia es una ayuda: si no se puede calcular, el entreno se abre igual.
  if (error) return {};

  const latest = new Map<string, NonNullable<typeof history>[number]>();
  for (const row of history ?? []) {
    if (!row.workouts || row.set_logs.length === 0) continue;
    const current = latest.get(row.exercise_id);
    if (!current?.workouts || Date.parse(row.workouts.started_at) > Date.parse(current.workouts.started_at)) {
      latest.set(row.exercise_id, row);
    }
  }

  const suggestions: Record<string, LoadSuggestion> = {};
  for (const re of routineExercises) {
    const last = latest.get(re.exercise_id);
    if (!last || !re.exercises) continue;
    const suggestion = suggestLoad(
      { name: re.exercises.name, plateIncrementKg: Number(re.exercises.plate_increment_kg) },
      [...re.target_sets].sort((a, b) => a.set_index - b.set_index),
      { targets: last.routine_exercises?.target_sets ?? [], sets: last.set_logs },
    );
    if (suggestion) suggestions[re.id] = suggestion;
  }
  return suggestions;
}
