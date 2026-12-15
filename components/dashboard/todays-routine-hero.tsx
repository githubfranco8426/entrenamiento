import Link from "next/link";
import { StartWorkoutButton } from "@/components/dashboard/start-workout-button";
import { targetLoadLabel } from "@/lib/training/target-load";

interface TargetSet {
  set_index: number;
  target_reps_min: number | null;
  target_reps_max: number | null;
  target_rpe: number | null;
  target_weight_kg: number | null;
}
interface RoutineExercise {
  exercise_id: string;
  order_index: number;
  notes: string | null;
  exercises: { name: string; thumbnail_url: string | null } | null;
  target_sets: TargetSet[];
}
interface Routine {
  id: string;
  title: string;
  day_label: string | null;
  routine_exercises: RoutineExercise[];
}

export function TodaysRoutineHero({ routine, daysSinceLastTrained, workout }: {
  routine: Routine;
  daysSinceLastTrained: number | null;
  workout?: { id: string; ended_at: string | null };
}) {
  const exercises = [...routine.routine_exercises].sort((a, b) => a.order_index - b.order_index);
  const totalSets = exercises.reduce((sum, re) => sum + re.target_sets.length, 0);
  const rpes = exercises.flatMap((re) => re.target_sets.map((s) => s.target_rpe).filter((r): r is number => r != null));
  const avgRpe = rpes.length ? rpes.reduce((sum, rpe) => sum + rpe, 0) / rpes.length : null;
  const estimatedMinutes = totalSets ? Math.round(totalSets * 2.5) : null;

  const meta = [estimatedMinutes ? `~${estimatedMinutes} min` : null, avgRpe == null ? null : `RIR ${(10 - avgRpe).toFixed(1).replace(".0", "")}`]
    .filter(Boolean)
    .join(" · ");

  return (
    <section className="overflow-hidden rounded-[1.375rem] border border-border bg-card">
      <div className="grid md:grid-cols-2">
        <div className="flex min-w-0 flex-col gap-4 p-5 sm:p-6 md:border-r md:border-border">
          <div className="flex items-center justify-between gap-2">
            <p className="text-[11px] font-bold uppercase tracking-[0.14em] text-primary">Entrenamiento de hoy</p>
            <span className="text-xs text-muted-foreground">{workout ? (workout.ended_at ? "Finalizado" : "En curso") : "Sugerencia para hoy"}</span>
          </div>
          <div>
            <h2 className="font-heading text-4xl font-extrabold uppercase leading-none tracking-wide text-foreground">{routine.title}</h2>
            <p className="mt-2 text-sm text-muted-foreground">
              {[`${exercises.length} ejercicio${exercises.length === 1 ? "" : "s"}`, `${totalSets} series`, meta].filter(Boolean).join(" · ")}
            </p>
            {daysSinceLastTrained != null && <p className="mt-1 text-xs text-muted-foreground">Última sesión hace {daysSinceLastTrained} día{daysSinceLastTrained === 1 ? "" : "s"}</p>}
          </div>
          {workout ? (
            <Link href={`/workouts/${workout.id}`} className="mt-auto flex h-14 items-center justify-center rounded-2xl bg-primary px-4 font-heading text-xl font-extrabold uppercase tracking-wider text-primary-foreground hover:bg-primary/90">
              {workout.ended_at ? "Ver sesión realizada" : "Continuar entrenamiento"}
            </Link>
          ) : (
            <StartWorkoutButton routineId={routine.id} size="lg" className="mt-auto h-14 w-full gap-2 rounded-2xl font-heading text-xl font-extrabold uppercase tracking-wider" label="Iniciar entrenamiento" />
          )}
        </div>
        <div className="min-w-0 border-t border-border px-5 pb-3 pt-1 sm:px-6 md:border-t-0 md:pt-5">
          <p className="sr-only">Ejercicios y cargas objetivo</p>
          <ul className="flex flex-col">
            {exercises.map((re, i) => {
              const first = [...re.target_sets].sort((a, b) => a.set_index - b.set_index)[0];
              const reps = first?.target_reps_min != null ? `${first.target_reps_min}${first.target_reps_max != null && first.target_reps_max !== first.target_reps_min ? `–${first.target_reps_max}` : ""}` : "—";
              return (
                <li key={`${re.exercise_id}-${i}`} className="flex items-baseline justify-between gap-3 border-b border-border py-3 last:border-b-0">
                  <p className="min-w-0 flex-1 text-[15px] font-medium">{re.exercises?.name ?? "Ejercicio"}</p>
                  <p className="max-w-[55%] text-right font-heading text-lg font-bold leading-tight">
                    {targetLoadLabel(re.target_sets)} <span className="text-[15px] font-semibold text-muted-foreground">{re.target_sets.length}×{reps}</span>
                  </p>
                </li>
              );
            })}
          </ul>
          {!exercises.length && <p className="py-3 text-sm text-muted-foreground">Sin ejercicios programados.</p>}
        </div>
      </div>
    </section>
  );
}
