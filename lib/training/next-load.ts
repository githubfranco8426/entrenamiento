import { estimateOneRepMax, repsInReserve } from "@/lib/autoregulation/rpe-tables";

export interface TargetRange {
  set_type: string;
  target_reps_min: number | null;
  target_reps_max: number | null;
  target_rpe: number | null;
  target_weight_kg: number | null;
}

export interface PreviousSession {
  /** Series que pedía el plan esa vez (sin calentamiento). */
  targets: TargetRange[];
  sets: Array<{ set_type?: string; weight_kg: number | null; reps: number | null; rpe_actual: number | null }>;
}

/** weight: subir kg · reps: mismo peso y una repetición más · hold: repetir el peso ya logrado. */
export interface LoadSuggestion {
  kind: "weight" | "reps" | "hold";
  weightKg: number;
  reps: number;
  previousWeightKg: number;
}

const DEFAULT_RPE = 8;
/** Con este margen se sube aunque el plan pidiera menos esfuerzo del que se hizo. */
const EASY_RESERVE = 2;
/** Tope de repeticiones extra antes de dejar de proponer "una más". */
const MAX_EXTRA_REPS = 5;

const isLegPress = (name: string) => /prensa/i.test(name);
const hasFixedJumps = (name: string) => /pesa rusa|goblet|kettlebell/i.test(name);
const isAddedWeight = (name: string) => /peso a[nñ]adido/i.test(name);
const isTimed = (name: string) => /plancha/i.test(name);

/** El próximo peso disponible: 28 kg con saltos de 2,5 pasa a 30, no a 30,5. */
export function nextWeight(current: number, increment: number): number {
  return Math.round((Math.floor(current / increment + 1e-6) + 1) * increment * 100) / 100;
}

const workingTargets = (targets: TargetRange[]) => targets.filter((t) => t.set_type !== "warmup");

/**
 * Doble progresión: al completar el tope de repeticiones en todas las series se sube el peso y se
 * vuelve a la parte baja del rango. Si con el peso siguiente no se alcanzaría el mínimo del rango
 * (saltos grandes para ejercicios livianos), se propone una repetición más con el mismo peso.
 */
export function suggestLoad(
  exercise: { name: string; plateIncrementKg: number },
  today: TargetRange[],
  previous: PreviousSession,
): LoadSuggestion | null {
  if (isTimed(exercise.name)) return null;

  const plan = workingTargets(today);
  const lastPlan = workingTargets(previous.targets);
  const sets = previous.sets.filter((s) => s.set_type !== "warmup");
  if (plan.length === 0 || lastPlan.length === 0 || sets.length < lastPlan.length) return null;

  const first = plan[0];
  const repsMax = first.target_reps_max ?? first.target_reps_min;
  const repsMin = first.target_reps_min ?? first.target_reps_max;
  if (repsMax == null || repsMin == null) return null;

  const done = sets.flatMap((s) =>
    s.weight_kg != null && s.reps != null && s.rpe_actual != null
      ? [{ weight: s.weight_kg, reps: s.reps, rpe: s.rpe_actual }]
      : [],
  );
  if (done.length < sets.length) return null;

  const base = Math.max(...done.map((s) => s.weight));
  const added = isAddedWeight(exercise.name);
  if (base <= 0 && !added) return null;

  const lastMax = Math.max(...lastPlan.map((t) => t.target_reps_max ?? t.target_reps_min ?? 0));
  const lastRpe = Math.max(...lastPlan.map((t) => t.target_rpe ?? DEFAULT_RPE));
  const sameWeight = done.every((s) => s.weight === base);
  const completed =
    sameWeight &&
    done.every(
      (s) => s.reps >= Math.max(repsMax, lastMax) && (repsInReserve(s.rpe) >= EASY_RESERVE || s.rpe <= lastRpe),
    );
  const planned = Math.max(...plan.map((t) => t.target_weight_kg ?? 0));

  if (!completed) {
    // El plan no sabe que ya subiste: sin este aviso la semana siguiente volvería al peso anterior.
    const solid = sameWeight && done.every((s) => s.reps >= repsMin && s.rpe < 10);
    if (!solid || planned === 0 || base <= planned) return null;
    const reps = Math.min(repsMax, Math.min(...done.map((s) => s.reps)) + 1);
    return { kind: "hold", weightKg: base, reps, previousWeightKg: base };
  }

  const increment = isLegPress(exercise.name) ? 5 : exercise.plateIncrementKg > 0 ? exercise.plateIncrementKg : 2.5;
  const heavier = nextWeight(base, increment);
  // Si el plan ya pide ese peso o más, no hay nada que avisar.
  if (planned >= heavier) return null;

  if (!hasFixedJumps(exercise.name)) {
    // En fondos lastrados solo se anota el peso extra, así que el máximo estimado no sirve.
    if (added) return { kind: "weight", weightKg: heavier, reps: repsMin, previousWeightKg: base };
    const e1rm = Math.min(...done.map((s) => estimateOneRepMax(s.weight, s.reps, s.rpe)));
    const reserve = repsInReserve(first.target_rpe ?? DEFAULT_RPE);
    const expected = Math.floor(30 * (e1rm / heavier - 1) - reserve + 1e-6);
    if (expected >= repsMin) {
      return { kind: "weight", weightKg: heavier, reps: Math.min(expected, repsMax), previousWeightKg: base };
    }
  }

  const reps = Math.min(...done.map((s) => s.reps)) + 1;
  if (reps > repsMax + MAX_EXTRA_REPS) return null;
  return { kind: "reps", weightKg: base, reps, previousWeightKg: base };
}
