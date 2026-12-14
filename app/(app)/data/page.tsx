import { createClient } from "@/lib/supabase/server";
import { latestWeightByExercise } from "@/lib/analytics/latest-weights";
import { getRoutineScope } from "@/lib/training/routine-scope";
import { estimateOneRepMax, repsInReserve } from "@/lib/autoregulation/rpe-tables";
import { computeAcwr, computeMonotony, type DailyLoad } from "@/lib/analytics/acwr";
import { Card, CardHeader, CardTitle, CardDescription, CardContent } from "@/components/ui/card";
import { WeightChart } from "@/components/data/weight-chart";
import { ProgressionChart } from "@/components/data/progression-chart";
import { LoadMatrix, type LoadMatrixSession } from "@/components/data/load-matrix";
import { AcwrCard } from "@/components/data/acwr-card";
import { ProgressPhotoGallery } from "@/components/data/progress-photo-gallery";
import { PlanVsActual, type PlanVsActualRow } from "@/components/data/plan-vs-actual";
import { ReadinessTrendCard } from "@/components/data/readiness-trend-card";

export default async function DataPage() {
  const supabase = await createClient();
  const routineScope = getRoutineScope(supabase);
  const twentyEightDaysAgo = new Date();
  twentyEightDaysAgo.setDate(twentyEightDaysAgo.getDate() - 27);
  twentyEightDaysAgo.setHours(0, 0, 0, 0);

  const [{ data: bodyMetrics }, { data: history }, { data: recentSets }, { data: photoRows }, { data: activeMeso }, { data: liveRoutines }, { data: readinessLogs }] = await Promise.all([
    supabase
      .from("body_metrics")
      .select("log_date, weight_kg, body_fat_pct")
      .not("weight_kg", "is", null)
      .order("log_date", { ascending: false })
      .limit(90),
    supabase
      .from("workout_exercises")
      .select(
        "exercise_id, exercises(name), set_logs(weight_kg, reps, rpe_actual), workouts!inner(started_at, ended_at)",
      )
      .not("workouts.ended_at", "is", null)
      .order("started_at", { referencedTable: "workouts", ascending: true })
      .limit(400),
    supabase
      .from("set_logs")
      .select("weight_kg, reps, completed_at")
      .not("weight_kg", "is", null)
      .not("reps", "is", null)
      .gte("completed_at", twentyEightDaysAgo.toISOString())
      .limit(2000),
    supabase
      .from("body_metrics")
      .select("log_date, photo_path, weight_kg, body_fat_pct")
      .not("photo_path", "is", null)
      .order("log_date", { ascending: false })
      .limit(60),
    supabase.from("mesocycles").select("*, microcycles(*)").eq("status", "active").maybeSingle(),
    routineScope.then((scope) => supabase
      .from("routines")
      .select(
        "day_label, title, routine_exercises(exercise_id, exercises(name), target_sets(target_weight_kg, target_reps_min, target_reps_max))",
      )
      .or(scope)),
    supabase
      .from("readiness_logs")
      .select("log_date, sleep_hours, energy_level, muscle_soreness")
      .order("log_date", { ascending: false })
      .limit(7),
  ]);

  const activeMicro = (activeMeso?.microcycles ?? []).find((m) => m.status === "active");

  const planRowsBase: Array<Omit<PlanVsActualRow, "lastLoggedKg"> & { exerciseId: string }> = [];
  for (const r of liveRoutines ?? []) {
    for (const re of r.routine_exercises ?? []) {
      const t = re.target_sets?.[0];
      if (!t || t.target_weight_kg == null) continue;
      planRowsBase.push({
        dayLabel: r.day_label ?? r.title,
        exerciseId: re.exercise_id,
        exerciseName: re.exercises?.name ?? "Ejercicio",
        targetWeightKg: t.target_weight_kg,
        targetRepsMin: t.target_reps_min,
        targetRepsMax: t.target_reps_max,
      });
    }
  }

  const uniqueExerciseIds = [...new Set(planRowsBase.map((p) => p.exerciseId))];
  const photoPaths = (photoRows ?? []).map((row) => row.photo_path).filter((path): path is string => path != null);
  const [{ data: latestSets }, { data: signedPhotos }] = await Promise.all([
    uniqueExerciseIds.length
      ? supabase.from("workout_exercises").select("exercise_id, set_logs(weight_kg, completed_at)")
        .in("exercise_id", uniqueExerciseIds)
        .not("set_logs.weight_kg", "is", null)
        .order("completed_at", { referencedTable: "set_logs", ascending: false })
        .limit(1, { referencedTable: "set_logs" })
      : Promise.resolve({ data: [] }),
    photoPaths.length
      ? supabase.storage.from("progress-photos").createSignedUrls(photoPaths, 60 * 60)
      : Promise.resolve({ data: [] }),
  ]);
  const lastLoggedByExercise = latestWeightByExercise(latestSets ?? []);
  const planVsActualRows: PlanVsActualRow[] = planRowsBase.map((p) => ({
    dayLabel: p.dayLabel,
    exerciseName: p.exerciseName,
    targetWeightKg: p.targetWeightKg,
    targetRepsMin: p.targetRepsMin,
    targetRepsMax: p.targetRepsMax,
    lastLoggedKg: lastLoggedByExercise.get(p.exerciseId) ?? null,
  }));
  const signedByPath = new Map((signedPhotos ?? []).map((photo) => [photo.path, photo.signedUrl]));
  const photos = (photoRows ?? []).map((row) => ({
    date: row.log_date,
    weightKg: row.weight_kg,
    bodyFatPct: row.body_fat_pct,
    url: signedByPath.get(row.photo_path) ?? null,
  }));

  const loadByDay = new Map<string, number>();
  for (const s of recentSets ?? []) {
    const day = s.completed_at.slice(0, 10);
    const load = (s.weight_kg ?? 0) * (s.reps ?? 0);
    loadByDay.set(day, (loadByDay.get(day) ?? 0) + load);
  }
  const dailyLoads: DailyLoad[] = Array.from({ length: 28 }, (_, i) => {
    const d = new Date();
    d.setDate(d.getDate() - (27 - i));
    const key = d.toISOString().slice(0, 10);
    return { date: key, load: loadByDay.get(key) ?? 0 };
  });
  const acwr = computeAcwr(dailyLoads);
  const monotony = computeMonotony(dailyLoads);

  const chronologicalBodyMetrics = (bodyMetrics ?? []).slice().reverse();
  const weightPoints = chronologicalBodyMetrics
    .filter((m) => m.weight_kg != null)
    .map((m) => ({ date: m.log_date, weightKg: m.weight_kg as number }));

  const latestWeight = weightPoints.at(-1) ?? null;
  const firstWeight = weightPoints[0] ?? null;
  const weightDelta =
    latestWeight && firstWeight ? Math.round((latestWeight.weightKg - firstWeight.weightKg) * 10) / 10 : null;

  const latestBodyMetric = chronologicalBodyMetrics.filter((m) => m.body_fat_pct != null).at(-1) ?? null;
  const bodyFatPct = latestBodyMetric?.body_fat_pct ?? null;
  const leanMassKg =
    latestWeight && bodyFatPct != null ? Math.round(latestWeight.weightKg * (1 - bodyFatPct / 100) * 10) / 10 : null;

  type ExerciseProgress = {
    name: string;
    points: { date: string; weightKg: number }[];
    sessions: LoadMatrixSession[];
  };
  const progressByExercise = new Map<string, ExerciseProgress>();
  for (const row of history ?? []) {
    const sets = (row.set_logs ?? []).filter((s): s is { weight_kg: number; reps: number | null; rpe_actual: number | null } => s.weight_kg != null);
    if (sets.length === 0 || !row.workouts) continue;
    const best = sets.reduce((a, b) => (b.weight_kg > a.weight_kg ? b : a));
    const entry = progressByExercise.get(row.exercise_id) ?? {
      name: row.exercises?.name ?? "Ejercicio",
      points: [],
      sessions: [],
    };
    entry.points.push({ date: row.workouts.started_at, weightKg: best.weight_kg });
    entry.sessions.push({
      date: row.workouts.started_at,
      weightKg: best.weight_kg,
      reps: best.reps,
      rir: best.rpe_actual != null ? Math.round(repsInReserve(best.rpe_actual)) : null,
      estimatedOneRepMaxKg:
        best.reps != null && best.rpe_actual != null
          ? Math.round(estimateOneRepMax(best.weight_kg, best.reps, best.rpe_actual))
          : null,
    });
    progressByExercise.set(row.exercise_id, entry);
  }

  const topExercises = [...progressByExercise.values()]
    .filter((e) => e.points.length >= 2)
    .sort((a, b) => b.points.length - a.points.length)
    .slice(0, 4);

  return (
    <div className="flex flex-col gap-6">
      <div>
        <p className="font-mono text-xs font-semibold uppercase tracking-[0.2em] text-primary">Mission Control</p>
        <h1 className="font-heading text-xl font-bold">Data</h1>
        <p className="text-sm text-muted-foreground">Readiness, peso corporal y progresión de cargas.</p>
      </div>

      <div className="grid gap-6 xl:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle className="text-sm font-semibold uppercase tracking-wide">Readiness (últimos 7 días)</CardTitle>
            <CardDescription>Promedio de sueño, energía y dolor muscular reportados en el check-in diario.</CardDescription>
          </CardHeader>
          <CardContent>
            <ReadinessTrendCard logs={readinessLogs ?? []} />
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="text-sm font-semibold uppercase tracking-wide">Peso corporal</CardTitle>
            {latestWeight && (
              <CardDescription className="font-mono text-lg text-foreground">
                {latestWeight.weightKg} kg
                {weightDelta != null && (
                  <span className={weightDelta <= 0 ? "text-secondary" : "text-destructive"}>
                    {" "}
                    ({weightDelta > 0 ? "+" : ""}
                    {weightDelta} kg)
                  </span>
                )}
              </CardDescription>
            )}
          </CardHeader>
          <CardContent className="flex flex-col gap-4">
            <WeightChart points={weightPoints} />
            {(bodyFatPct != null || leanMassKg != null) && (
              <div className="grid grid-cols-2 gap-3">
                {bodyFatPct != null && (
                  <div className="rounded-lg border border-border bg-card p-3">
                    <p className="font-mono text-[10px] uppercase tracking-widest text-muted-foreground">% Grasa</p>
                    <p className="font-mono text-lg text-secondary">{bodyFatPct}%</p>
                  </div>
                )}
                {leanMassKg != null && (
                  <div className="rounded-lg border border-border bg-card p-3">
                    <p className="font-mono text-[10px] uppercase tracking-widest text-muted-foreground">Masa magra</p>
                    <p className="font-mono text-lg text-primary">{leanMassKg} kg</p>
                  </div>
                )}
              </div>
            )}
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="text-sm font-semibold uppercase tracking-wide">Carga de entrenamiento (ACWR)</CardTitle>
          <CardDescription>Relación entre tu carga reciente (7 días) y tu carga habitual (4 semanas).</CardDescription>
        </CardHeader>
        <CardContent>
          <AcwrCard
            acuteLoad={acwr.acuteLoad}
            chronicLoad={acwr.chronicLoad}
            ratio={acwr.ratio}
            zone={acwr.zone}
            dailyLoads={dailyLoads}
            monotony={monotony.monotony}
            strain={monotony.strain}
            monotonyZone={monotony.zone}
          />
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="text-sm font-semibold uppercase tracking-wide">Plan vs. Real</CardTitle>
          <CardDescription>Objetivo de esta semana vs. tu último registro, por ejercicio.</CardDescription>
        </CardHeader>
        <CardContent>
          <PlanVsActual rows={planVsActualRows} weekNumber={activeMicro?.week_number ?? null} />
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="text-sm font-semibold uppercase tracking-wide">Progression Analytics</CardTitle>
          <CardDescription>Carga máxima por sesión, ejercicios con más historial.</CardDescription>
        </CardHeader>
        <CardContent className="grid gap-6 lg:grid-cols-2">
          {topExercises.length === 0 && (
            <p className="text-sm text-muted-foreground">
              Todavía no hay suficiente historial. Necesitás al menos 2 sesiones registradas del mismo
              ejercicio para ver su progresión acá.
            </p>
          )}
          {topExercises.map((ex) => (
            <div key={ex.name} className="flex flex-col gap-2 rounded-xl border border-border bg-muted/20 p-3 sm:p-4">
              <p className="font-mono text-xs uppercase tracking-widest text-secondary">{ex.name}</p>
              <ProgressionChart points={ex.points} />
              <LoadMatrix sessions={ex.sessions.slice(-4)} />
            </div>
          ))}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="text-sm font-semibold uppercase tracking-wide">Progreso visual</CardTitle>
          <CardDescription>Fotos de progreso — súbelas desde el panel junto con tu peso del día.</CardDescription>
        </CardHeader>
        <CardContent>
          <ProgressPhotoGallery photos={photos} />
        </CardContent>
      </Card>
    </div>
  );
}
