import "server-only";
import { subDays, differenceInCalendarDays } from "date-fns";
import { createClient } from "@/lib/supabase/server";
import type {
  AiTriggerType,
  Database,
} from "@/lib/types/database";
import type {
  DailyReadiness,
  ExercisePerformance,
  NextPlannedWeek,
  PeriodizationContext,
  RoutineTargetSnapshot,
} from "@/lib/ai/prompt";

type SupabaseServerClient = Awaited<ReturnType<typeof createClient>>;

/** Junta todo lo que necesita el motor de IA para el mesociclo/microciclo activo del usuario. */
export async function buildPeriodizationContext(
  supabase: SupabaseServerClient,
  triggerType: AiTriggerType,
): Promise<{ context: PeriodizationContext; mesocycleId: string | null } | { error: string }> {
  const { data: mesocycle } = await supabase
    .from("mesocycles")
    .select("*, macrocycles(goal)")
    .eq("status", "active")
    .order("order_index", { ascending: false })
    .limit(1)
    .maybeSingle();

  if (!mesocycle) {
    return { error: "No hay un mesociclo activo — crea uno antes de generar un plan con IA." };
  }

  const { data: microcycle } = await supabase
    .from("microcycles")
    .select("*")
    .eq("mesocycle_id", mesocycle.id)
    .eq("status", "active")
    .order("week_number", { ascending: false })
    .limit(1)
    .maybeSingle();

  const nextWeek = await findNextPlannedWeek(supabase, mesocycle, microcycle?.week_number ?? 0);

  const { data: settings } = await supabase
    .from("user_settings")
    .select("*")
    .maybeSingle();

  const { data: bodyMetrics } = await supabase
    .from("body_metrics")
    .select("log_date, weight_kg")
    .order("log_date", { ascending: false })
    .limit(30);

  const latestWeight = bodyMetrics?.[0]?.weight_kg ?? null;
  const trend7d = averageWeightSince(bodyMetrics, 7);
  const trend28d = averageWeightSince(bodyMetrics, 28);

  const { data: readinessRows } = await supabase
    .from("readiness_logs")
    .select("*")
    .order("log_date", { ascending: false })
    .limit(14);

  const recentReadiness: DailyReadiness[] = (readinessRows ?? []).map((r) => ({
    date: r.log_date,
    shiftType: r.shift_type,
    trained: r.will_train,
    sleepHours: r.sleep_hours,
    sleepQuality: r.sleep_quality,
    stressLevel: r.stress_level,
    muscleSoreness: r.muscle_soreness,
    energyLevel: r.energy_level,
  }));

  // Las rutinas del microciclo activo son las que la IA generó y aprobó antes. Si todavía
  // no hay ninguna (primera vez, o el usuario entrena con rutinas propias sin microciclo
  // asignado), usamos esas rutinas "sueltas" como base — si no, la IA arma la propuesta
  // sin ver los pesos/series reales que el atleta está levantando.
  const { data: microcycleRoutines } = await supabase
    .from("routines")
    .select("*, routine_exercises(*, exercises(name), target_sets(*))")
    .eq("microcycle_id", microcycle?.id ?? "__none__");

  let routines = microcycleRoutines;
  if (!routines || routines.length === 0) {
    const { data: standaloneRoutines } = await supabase
      .from("routines")
      .select("*, routine_exercises(*, exercises(name), target_sets(*))")
      .is("microcycle_id", null);
    routines = standaloneRoutines;
  }

  const currentTargets: RoutineTargetSnapshot[] = (routines ?? []).map((r) => ({
    dayLabel: r.day_label ?? r.title,
    exercises: (r.routine_exercises ?? []).map((re) => ({
      exerciseName: re.exercises?.name ?? "desconocido",
      targetSets: re.target_sets?.length ?? 0,
      targetRepsMin: re.target_sets?.[0]?.target_reps_min ?? null,
      targetRepsMax: re.target_sets?.[0]?.target_reps_max ?? null,
      targetRpe: re.target_sets?.[0]?.target_rpe ?? null,
      targetWeightKg: re.target_sets?.[0]?.target_weight_kg ?? null,
    })),
  }));

  const exercisePerformance = await buildExercisePerformance(supabase, routines ?? []);

  const context: PeriodizationContext = {
    triggerType,
    athlete: {
      goal: settings?.goal ?? mesocycle.macrocycles?.goal ?? "recomposición corporal",
      experienceYears: settings?.experience_years ?? 3,
      bodyWeightKg: latestWeight,
      bodyWeightTrend7d: trend7d,
      bodyWeightTrend28d: trend28d,
      injuryHistory: settings?.injury_history ?? null,
      medicalNotes: settings?.medical_notes ?? null,
    },
    mesocycle: {
      name: mesocycle.name,
      phase: mesocycle.phase,
      weekNumber: microcycle?.week_number ?? 1,
      plannedWeeks: mesocycle.planned_weeks,
    },
    nextWeek,
    currentTargets,
    recentReadiness,
    exercisePerformance,
  };

  return { context, mesocycleId: mesocycle.id };
}

/**
 * La semana que se activará al aprobar, tal como está planificada (puede ser descarga o el inicio
 * del próximo mesociclo). Sin esto la IA solo veía "semana 4 de 5" y no sabía que la semana 5 era
 * de descarga, así que proponía cargas de semana fuerte y sus dayLabel no calzaban con las rutinas.
 */
async function findNextPlannedWeek(
  supabase: SupabaseServerClient,
  mesocycle: { id: string; name: string; phase: NextPlannedWeek["phase"]; macrocycle_id: string; order_index: number },
  currentWeekNumber: number,
): Promise<NextPlannedWeek | null> {
  const { data: sameMeso } = await supabase
    .from("microcycles")
    .select("id, week_number, start_date, end_date, is_deload")
    .eq("mesocycle_id", mesocycle.id)
    .eq("status", "planned")
    .gt("week_number", currentWeekNumber)
    .order("week_number", { ascending: true })
    .limit(1)
    .maybeSingle();

  let micro = sameMeso;
  let meso: { name: string; phase: NextPlannedWeek["phase"] } = mesocycle;
  let startsNewMesocycle = false;

  if (!micro) {
    const { data: nextMeso } = await supabase
      .from("mesocycles")
      .select("id, name, phase")
      .eq("macrocycle_id", mesocycle.macrocycle_id)
      .eq("status", "planned")
      .gt("order_index", mesocycle.order_index)
      .order("order_index", { ascending: true })
      .limit(1)
      .maybeSingle();
    if (!nextMeso) return null;

    const { data: firstMicro } = await supabase
      .from("microcycles")
      .select("id, week_number, start_date, end_date, is_deload")
      .eq("mesocycle_id", nextMeso.id)
      .order("week_number", { ascending: true })
      .limit(1)
      .maybeSingle();
    if (!firstMicro) return null;

    micro = firstMicro;
    meso = nextMeso;
    startsNewMesocycle = true;
  }

  const { data: routines } = await supabase
    .from("routines")
    .select("day_label, title")
    .eq("microcycle_id", micro.id)
    .order("order_index", { ascending: true });

  return {
    mesocycleName: meso.name,
    phase: meso.phase,
    weekNumber: micro.week_number,
    startDate: micro.start_date,
    endDate: micro.end_date,
    isDeload: micro.is_deload || meso.phase === "deload",
    startsNewMesocycle,
    dayLabels: (routines ?? []).map((r) => r.day_label ?? r.title),
  };
}

function averageWeightSince(
  rows: Array<{ log_date: string; weight_kg: number | null }> | null,
  days: number,
): number | null {
  if (!rows) return null;
  const cutoff = subDays(new Date(), days);
  const inWindow = rows.filter(
    (r) => r.weight_kg !== null && differenceInCalendarDays(new Date(r.log_date), cutoff) >= 0,
  );
  if (inWindow.length === 0) return null;
  const sum = inWindow.reduce((acc, r) => acc + (r.weight_kg ?? 0), 0);
  return Math.round((sum / inWindow.length) * 10) / 10;
}

type RoutineWithNested = Database["public"]["Tables"]["routines"]["Row"] & {
  routine_exercises: Array<
    Database["public"]["Tables"]["routine_exercises"]["Row"] & {
      exercises: { name: string } | null;
      target_sets: Database["public"]["Tables"]["target_sets"]["Row"][];
    }
  >;
};

async function buildExercisePerformance(
  supabase: SupabaseServerClient,
  routines: RoutineWithNested[],
): Promise<ExercisePerformance[]> {
  const results: ExercisePerformance[] = [];

  for (const routine of routines) {
    for (const re of routine.routine_exercises ?? []) {
      const targetSet = re.target_sets?.[0];

      const { data: loggedSets } = await supabase
        .from("set_logs")
        .select("weight_kg, reps, rpe_actual, completed_at, workout_exercises!inner(exercise_id)")
        .eq("workout_exercises.exercise_id", re.exercise_id)
        .order("completed_at", { ascending: false })
        .limit(6);

      const { data: suggestions } = await supabase
        .from("autoregulation_suggestions")
        .select("suggested_weight_kg, rationale, set_logs!inner(workout_exercises!inner(exercise_id))")
        .eq("set_logs.workout_exercises.exercise_id", re.exercise_id)
        .order("created_at", { ascending: false })
        .limit(3);

      results.push({
        exerciseName: re.exercises?.name ?? "desconocido",
        targetRepsMin: targetSet?.target_reps_min ?? null,
        targetRepsMax: targetSet?.target_reps_max ?? null,
        targetRpe: targetSet?.target_rpe ?? null,
        targetWeightKg: targetSet?.target_weight_kg ?? null,
        loggedSets: (loggedSets ?? []).map((s) => ({
          date: s.completed_at,
          weightKg: s.weight_kg,
          reps: s.reps,
          rpeActual: s.rpe_actual,
        })),
        autoregulationSuggestions: (suggestions ?? []).map((s) => ({
          suggestedWeightKg: s.suggested_weight_kg,
          rationale: s.rationale,
        })),
      });
    }
  }

  return results;
}
