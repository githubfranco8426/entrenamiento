import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { getAuthenticatedUser } from "@/lib/supabase/get-authenticated-user";
import { PeriodizationDecisionSchema } from "@/lib/ai/schema";
import { findNextInSamePlan, findNextMesocycle } from "@/lib/training/next-mesocycle";
import { titleForWeek } from "@/lib/training/week-title";

type SupabaseServerClient = Awaited<ReturnType<typeof createClient>>;

type ExerciseTarget = {
  exerciseName: string;
  targetSets: number;
  targetRepRangeMin: number;
  targetRepRangeMax: number;
  targetRpe: number;
  targetWeightKg: number | null;
  notes: string | null;
};

export async function POST(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id: runId } = await params;
  const supabase = await createClient();
  const user = await getAuthenticatedUser(supabase);
  if (!user) return NextResponse.json({ error: "No autenticado" }, { status: 401 });

  const { data: run, error: runError } = await supabase
    .from("ai_periodization_runs")
    .select("*")
    .eq("id", runId)
    .single();

  if (runError || !run) return NextResponse.json({ error: "Propuesta no encontrada" }, { status: 404 });
  if (run.status !== "pending_review") {
    return NextResponse.json(
      { error: `Esta propuesta ya está en estado '${run.status}'` },
      { status: 409 },
    );
  }

  const parseResult = PeriodizationDecisionSchema.safeParse(run.raw_output);
  if (!parseResult.success) {
    return NextResponse.json({ error: "La propuesta guardada no tiene un formato válido" }, { status: 422 });
  }
  const decision = parseResult.data;

  const { data: currentMesocycle } = await supabase
    .from("mesocycles")
    .select("*")
    .eq("id", run.mesocycle_id ?? "")
    .single();

  if (!currentMesocycle) {
    return NextResponse.json({ error: "No se encontró el mesociclo asociado" }, { status: 404 });
  }

  // Una propuesta vieja de un bloque ya cerrado activaría el bloque siguiente antes de tiempo.
  if (currentMesocycle.status !== "active") {
    return NextResponse.json(
      { error: "Esta propuesta es de un bloque que ya terminó. Recházala y usa la más reciente." },
      { status: 409 },
    );
  }

  const { data: currentMicrocycle } = await supabase
    .from("microcycles")
    .select("*")
    .eq("mesocycle_id", currentMesocycle.id)
    .eq("status", "active")
    .order("week_number", { ascending: false })
    .limit(1)
    .maybeSingle();

  let nextMicrocycle;
  let nextMesocycleToActivate: string | undefined;
  let nextPhase: string | null = currentMesocycle.phase ?? null;

  // Si quedan semanas planificadas en este mesociclo y la IA no pidió cambiar de fase, se activa la
  // siguiente. Si no queda ninguna, se pasa al próximo mesociclo planificado aunque la IA no lo haya
  // marcado: es la semana que el contexto le describió (nextWeek) y la que el atleta tiene cargada.
  const { data: plannedInMeso } = await supabase
    .from("microcycles")
    .select("*")
    .eq("mesocycle_id", currentMesocycle.id)
    .eq("status", "planned")
    .gt("week_number", currentMicrocycle?.week_number ?? 0)
    .order("week_number", { ascending: true })
    .limit(1)
    .maybeSingle();

  const wantsTransition = decision.phaseTransition.shouldTransition && Boolean(decision.phaseTransition.toPhase);

  // Con semanas pendientes en este bloque solo se puede adelantar el cambio dentro del mismo plan.
  // Al plan siguiente se pasa únicamente cuando este bloque ya no tiene semanas.
  const nextMesocycle = plannedInMeso
    ? wantsTransition
      ? await findNextInSamePlan(supabase, currentMesocycle)
      : null
    : await findNextMesocycle(supabase, currentMesocycle);

  if (nextMesocycle || !plannedInMeso) {
    // Los bloques y sus semanas se planifican de antemano: se activa el que ya existe con
    // status='planned' en vez de crear uno nuevo.
    if (!nextMesocycle) {
      return NextResponse.json(
        {
          error:
            "No hay un próximo mesociclo planificado (status='planned') para activar. Crea uno en Programa antes de aprobar esta transición de fase.",
        },
        { status: 409 },
      );
    }

    const { data: firstMicro } = await supabase
      .from("microcycles")
      .select("*")
      .eq("mesocycle_id", nextMesocycle.id)
      .order("week_number", { ascending: true })
      .limit(1)
      .maybeSingle();

    if (!firstMicro) {
      return NextResponse.json(
        { error: "El próximo mesociclo no tiene microciclos planificados." },
        { status: 409 },
      );
    }

    nextMesocycleToActivate = nextMesocycle.id;
    nextPhase = nextMesocycle.phase ?? null;
    nextMicrocycle = firstMicro;
  } else {
    // Activar el próximo microciclo ya planificado dentro del mismo mesociclo (no crear uno nuevo).
    nextMicrocycle = plannedInMeso;
  }

  // Las escrituras son independientes: un error posterior puede dejar cambios parciales.
  if (currentMicrocycle) {
    const { error } = await supabase.from("microcycles").update({ status: "completed" }).eq("id", currentMicrocycle.id);
    if (error) return NextResponse.json({ error: `No se pudo completar el microciclo: ${error.message}` }, { status: 500 });
  }
  if (nextMesocycleToActivate) {
    const { error: completeError } = await supabase.from("mesocycles").update({ status: "completed" }).eq("id", currentMesocycle.id);
    if (completeError) return NextResponse.json({ error: `No se pudo completar el mesociclo; pueden existir cambios parciales: ${completeError.message}` }, { status: 500 });
    const { error: activateError } = await supabase.from("mesocycles").update({ status: "active" }).eq("id", nextMesocycleToActivate);
    if (activateError) return NextResponse.json({ error: `No se pudo activar el mesociclo; pueden existir cambios parciales: ${activateError.message}` }, { status: 500 });
  }
  const { error: activateError } = await supabase.from("microcycles").update({ status: "active" }).eq("id", nextMicrocycle.id);
  if (activateError) return NextResponse.json({ error: `No se pudo activar el microciclo; pueden existir cambios parciales: ${activateError.message}` }, { status: 500 });

  try {
    await applyTargetsToMicrocycle(supabase, user.id, {
      currentMicrocycleId: currentMicrocycle?.id ?? null,
      nextMicrocycle: { id: nextMicrocycle.id, week_number: nextMicrocycle.week_number },
      newMesocycle: Boolean(nextMesocycleToActivate),
      isDeload: Boolean(nextMicrocycle.is_deload) || nextPhase === "deload",
      targets: decision.nextMicrocycleTargets,
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Error desconocido aplicando las rutinas del microciclo";
    await supabase
      .from("ai_periodization_runs")
      .update({ status: "error", error_message: message, reviewed_at: new Date().toISOString() })
      .eq("id", runId);
    return NextResponse.json(
      { error: `El microciclo se activó pero falló al aplicar las rutinas: ${message}` },
      { status: 500 },
    );
  }

  const { data: updatedRun, error: updateError } = await supabase
    .from("ai_periodization_runs")
    .update({ status: "applied", applied_at: new Date().toISOString(), reviewed_at: new Date().toISOString() })
    .eq("id", runId)
    .select()
    .single();

  if (updateError) return NextResponse.json({ error: updateError.message }, { status: 500 });

  return NextResponse.json({ run: updatedRun, microcycle: nextMicrocycle });
}

type RoutineSnapshot = {
  id: string;
  title: string;
  day_label: string | null;
  order_index: number;
  created_at: string;
  routine_exercises: Array<{
    id: string;
    exercise_id: string;
    order_index: number;
    notes: string | null;
    exercises: { name: string } | null;
    target_sets: Array<{
      set_index: number;
      set_type: string;
      target_reps_min: number | null;
      target_reps_max: number | null;
      target_rpe: number | null;
      target_weight_kg: number | null;
      rest_seconds: number | null;
    }>;
  }>;
};

const ROUTINE_SNAPSHOT_SELECT =
  "id, title, day_label, order_index, created_at, routine_exercises(id, exercise_id, order_index, notes, exercises(name), target_sets(set_index, set_type, target_reps_min, target_reps_max, target_rpe, target_weight_kg, rest_seconds))";

const normalize = (value: string | null | undefined) => (value ?? "").trim().toLowerCase();

async function loadRoutines(supabase: SupabaseServerClient, microcycleId: string | null): Promise<RoutineSnapshot[]> {
  const base = supabase.from("routines").select(ROUTINE_SNAPSHOT_SELECT);
  const { data, error } = await (microcycleId ? base.eq("microcycle_id", microcycleId) : base.is("microcycle_id", null));
  if (error) throw new Error(`No se pudieron leer las rutinas: ${error.message}`);
  return (data ?? []) as unknown as RoutineSnapshot[];
}

/** Copia una rutina (ejercicios + series objetivo) al microciclo indicado. */
async function cloneRoutineIntoMicrocycle(
  supabase: SupabaseServerClient,
  userId: string,
  source: RoutineSnapshot,
  microcycle: { id: string; week_number: number },
  newMesocycle: boolean,
): Promise<RoutineSnapshot> {
  const title = titleForWeek(source.title, microcycle.week_number, newMesocycle);
  const { data: routine, error } = await supabase
    .from("routines")
    .insert({
      user_id: userId,
      title,
      day_label: source.day_label,
      order_index: source.order_index,
      microcycle_id: microcycle.id,
    })
    .select("id, created_at")
    .single();
  if (error || !routine) throw new Error(`No se pudo copiar la rutina "${title}": ${error?.message ?? "error desconocido"}`);

  const clonedExercises: RoutineSnapshot["routine_exercises"] = [];
  for (const re of [...source.routine_exercises].sort((a, b) => a.order_index - b.order_index)) {
    const { data: newRe, error: reError } = await supabase
      .from("routine_exercises")
      .insert({ user_id: userId, routine_id: routine.id, exercise_id: re.exercise_id, order_index: re.order_index, notes: re.notes })
      .select("id")
      .single();
    if (reError || !newRe) {
      throw new Error(`No se pudo copiar "${re.exercises?.name ?? "ejercicio"}": ${reError?.message ?? "error desconocido"}`);
    }
    if (re.target_sets.length > 0) {
      const { error: setsError } = await supabase.from("target_sets").insert(
        re.target_sets.map((set) => ({ ...set, set_type: set.set_type as never, user_id: userId, routine_exercise_id: newRe.id })),
      );
      if (setsError) throw new Error(`No se pudieron copiar las series de "${re.exercises?.name ?? "ejercicio"}": ${setsError.message}`);
    }
    clonedExercises.push({ ...re, id: newRe.id });
  }

  return { ...source, id: routine.id, title, created_at: routine.created_at, routine_exercises: clonedExercises };
}

/**
 * Aplica las cargas aprobadas al microciclo que se activa.
 *
 * Cada semana tiene sus propias rutinas ("M3 · S2 · Día A — Empuje", microcycle_id = semana). Al
 * aprobar se copian las rutinas de la semana que termina a la nueva semana y recién ahí se ajustan
 * sus target_sets: el historial de cada semana queda intacto y la app muestra solo las rutinas de
 * la semana activa. Si el usuario no usa rutinas por semana, se ajustan en el lugar las rutinas
 * sueltas (microcycle_id null), eligiendo la más reciente cuando hay varias con el mismo day_label.
 *
 * Antes se buscaba por day_label con maybeSingle(): con duplicados la consulta fallaba, el error se
 * ignoraba y se creaba otra rutina suelta ("Push", "Legs"…) en cada aprobación.
 */
async function applyTargetsToMicrocycle(
  supabase: SupabaseServerClient,
  userId: string,
  args: {
    currentMicrocycleId: string | null;
    nextMicrocycle: { id: string; week_number: number };
    newMesocycle: boolean;
    isDeload: boolean;
    targets: Array<{ dayLabel: string; exercises: ExerciseTarget[] }>;
  },
) {
  let routines = await loadRoutines(supabase, args.nextMicrocycle.id);
  let scopeMicrocycleId: string | null = args.nextMicrocycle.id;

  // Una semana de descarga o mantenimiento que ya tiene sus rutinas cargadas se respeta tal cual:
  // la propuesta de la IA queda guardada en el run, pero no pisa series ni cargas armadas a mano.
  if (args.isDeload && routines.length > 0) return;

  if (routines.length === 0 && args.currentMicrocycleId) {
    const source = await loadRoutines(supabase, args.currentMicrocycleId);
    for (const routine of source) {
      routines.push(await cloneRoutineIntoMicrocycle(supabase, userId, routine, args.nextMicrocycle, args.newMesocycle));
    }
  }

  if (routines.length === 0) {
    routines = await loadRoutines(supabase, null);
    scopeMicrocycleId = null;
  }

  const targets = args.isDeload ? args.targets.map(capForDeload) : args.targets;

  for (const routineTarget of targets) {
    const routine = routines
      .filter((r) => normalize(r.day_label) === normalize(routineTarget.dayLabel))
      .sort((a, b) => b.created_at.localeCompare(a.created_at))[0];

    if (!routine) {
      const { data: newRoutine, error: routineError } = await supabase
        .from("routines")
        .insert({
          user_id: userId,
          title: routineTarget.dayLabel,
          day_label: routineTarget.dayLabel,
          order_index: 99,
          microcycle_id: scopeMicrocycleId,
        })
        .select("id")
        .single();
      if (routineError || !newRoutine) {
        throw new Error(
          `No se pudo crear la rutina "${routineTarget.dayLabel}": ${routineError?.message ?? "error desconocido"}`,
        );
      }
      for (const [exIndex, exTarget] of routineTarget.exercises.entries()) {
        await createRoutineExercise(supabase, userId, newRoutine.id, exIndex, exTarget);
      }
      continue;
    }

    let nextOrderIndex =
      routine.routine_exercises.length > 0 ? Math.max(...routine.routine_exercises.map((re) => re.order_index)) + 1 : 0;

    for (const exTarget of routineTarget.exercises) {
      const match = routine.routine_exercises.find(
        (re) => normalize(re.exercises?.name) === normalize(exTarget.exerciseName),
      );
      if (match) {
        // En descarga nunca se agregan series respecto de la semana copiada.
        const target = args.isDeload
          ? { ...exTarget, targetSets: Math.min(exTarget.targetSets, Math.max(1, match.target_sets.length)) }
          : exTarget;
        await reconcileTargetSets(supabase, userId, match.id, target);
      } else {
        await createRoutineExercise(supabase, userId, routine.id, nextOrderIndex, exTarget);
        nextOrderIndex += 1;
      }
    }
  }
}

const DELOAD_MAX_RPE = 7;

/** Tope de seguridad para semanas de descarga: RPE como máximo 7 aunque la IA proponga más. */
function capForDeload(routineTarget: { dayLabel: string; exercises: ExerciseTarget[] }) {
  return {
    ...routineTarget,
    exercises: routineTarget.exercises.map((ex) => ({ ...ex, targetRpe: Math.min(ex.targetRpe, DELOAD_MAX_RPE) })),
  };
}

async function createRoutineExercise(
  supabase: SupabaseServerClient,
  userId: string,
  routineId: string,
  orderIndex: number,
  exTarget: ExerciseTarget,
) {
  const exerciseId = await findOrCreateExerciseByName(supabase, userId, exTarget.exerciseName);

  const { data: routineExercise, error: routineExerciseError } = await supabase
    .from("routine_exercises")
    .insert({
      user_id: userId,
      routine_id: routineId,
      exercise_id: exerciseId,
      order_index: orderIndex,
      notes: exTarget.notes,
    })
    .select("id")
    .single();

  if (routineExerciseError || !routineExercise) {
    throw new Error(
      `No se pudo agregar "${exTarget.exerciseName}" a la rutina: ${routineExerciseError?.message ?? "error desconocido"}`,
    );
  }

  const sets = Array.from({ length: exTarget.targetSets }, (_, setIndex) => ({
    user_id: userId,
    routine_exercise_id: routineExercise.id,
    set_index: setIndex,
    set_type: "normal" as const,
    target_reps_min: exTarget.targetRepRangeMin,
    target_reps_max: exTarget.targetRepRangeMax,
    target_rpe: exTarget.targetRpe,
    target_weight_kg: exTarget.targetWeightKg,
  }));

  if (sets.length > 0) {
    const { error: setsError } = await supabase.from("target_sets").insert(sets);
    if (setsError) {
      throw new Error(`No se pudieron guardar las series de "${exTarget.exerciseName}": ${setsError.message}`);
    }
  }
}

/** Ajusta la cantidad de sets (borra/inserta) y actualiza reps/RPE/peso de un ejercicio existente. */
async function reconcileTargetSets(
  supabase: SupabaseServerClient,
  userId: string,
  routineExerciseId: string,
  exTarget: ExerciseTarget,
) {
  const { data: existingSets, error: existingSetsError } = await supabase
    .from("target_sets")
    .select("id, set_index")
    .eq("routine_exercise_id", routineExerciseId)
    .order("set_index", { ascending: true });

  if (existingSetsError) {
    throw new Error(`No se pudieron leer las series existentes: ${existingSetsError.message}`);
  }

  const current = existingSets ?? [];

  if (current.length > exTarget.targetSets) {
    const toDelete = current.slice(exTarget.targetSets).map((s) => s.id);
    const { error: deleteError } = await supabase.from("target_sets").delete().in("id", toDelete);
    if (deleteError) {
      throw new Error(`No se pudieron quitar series sobrantes de "${exTarget.exerciseName}": ${deleteError.message}`);
    }
  } else if (current.length < exTarget.targetSets) {
    const newRows = Array.from({ length: exTarget.targetSets - current.length }, (_, i) => ({
      user_id: userId,
      routine_exercise_id: routineExerciseId,
      set_index: current.length + i,
      set_type: "normal" as const,
      target_reps_min: exTarget.targetRepRangeMin,
      target_reps_max: exTarget.targetRepRangeMax,
      target_rpe: exTarget.targetRpe,
      target_weight_kg: exTarget.targetWeightKg,
    }));
    const { error: insertError } = await supabase.from("target_sets").insert(newRows);
    if (insertError) {
      throw new Error(`No se pudieron agregar series nuevas de "${exTarget.exerciseName}": ${insertError.message}`);
    }
  }

  const { error: updateError } = await supabase
    .from("target_sets")
    .update({
      target_reps_min: exTarget.targetRepRangeMin,
      target_reps_max: exTarget.targetRepRangeMax,
      target_rpe: exTarget.targetRpe,
      target_weight_kg: exTarget.targetWeightKg,
    })
    .eq("routine_exercise_id", routineExerciseId);

  if (updateError) {
    throw new Error(`No se pudieron actualizar las series de "${exTarget.exerciseName}": ${updateError.message}`);
  }
}

async function findOrCreateExerciseByName(
  supabase: SupabaseServerClient,
  userId: string,
  name: string,
): Promise<string> {
  const { data: existing, error: existingError } = await supabase
    .from("exercises")
    .select("id")
    .eq("user_id", userId)
    .ilike("name", name)
    .order("created_at", { ascending: true })
    .limit(1)
    .maybeSingle();

  if (existingError) {
    throw new Error(`No se pudo buscar el ejercicio "${name}": ${existingError.message}`);
  }
  if (existing) return existing.id;

  const { data: created, error: createError } = await supabase
    .from("exercises")
    .insert({ user_id: userId, name, is_custom: true })
    .select("id")
    .single();

  if (createError || !created) {
    throw new Error(`No se pudo crear el ejercicio "${name}": ${createError?.message ?? "error desconocido"}`);
  }

  return created.id;
}
