"use client";

import { useState, useEffect, useRef } from "react";
import { useRouter } from "next/navigation";
import { differenceInMinutes } from "date-fns";
import { toast } from "sonner";
import { cn } from "@/lib/utils";
import { repsInReserve } from "@/lib/autoregulation/rpe-tables";
import type { SessionPayload, SessionRecord, SetLog, TargetSet, WorkoutData } from "@/lib/workouts/model";
import { nextSetIndex } from "@/lib/workouts/model";
import { enqueue } from "@/lib/workouts/sync";
import { changeSession } from "@/lib/workouts/storage";
import { localDateTime } from "@/lib/utils/local-date";
import { useSetDraft } from "./persisted-session";
import { fetchWithAuthRetry } from "@/lib/supabase/fetch-with-auth-retry";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Card, CardHeader, CardTitle, CardDescription, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { ExerciseExecutionDialog } from "@/components/exercises/exercise-execution-dialog";
import { LoadSuggestionCard } from "@/components/workouts/load-suggestion-card";
import type { LoadSuggestion } from "@/lib/training/next-load";
import { WorkoutSummary } from "@/components/workouts/workout-summary";
import { useRestTimer } from "@/components/workouts/rest-timer-context";
import { useActiveWorkout } from "@/components/workouts/active-workout-context";
import { CheckIcon, PlusIcon, XIcon, MinusIcon, PencilIcon, TrashIcon, ClockIcon, RotateCcwIcon, ActivityIcon, AlertTriangleIcon, ListChecksIcon, TimerResetIcon } from "lucide-react";

const SET_TYPE_LABELS: Record<string, string> = { myo: "+ Myo-reps", dropset: "Dropset", failure: "Al fallo", warmup: "Calentamiento" };
interface Block {
  key: string;
  exerciseId: string;
  exerciseName: string;
  plateIncrementKg: number;
  thumbnailUrl: string | null;
  videoUrl: string | null;
  routineExerciseId: string | null;
  notes: string | null;
  cues: string[] | null;
  biomechanicsNotes: string | null;
  targetSets: TargetSet[];
  loggedSets: SetLog[];
}

function buildInitialBlocks(workout: WorkoutData): Block[] {
  const blocks: Block[] = [];
  const routineExercises = [...(workout.routines?.routine_exercises ?? [])].sort(
    (a, b) => a.order_index - b.order_index,
  );

  for (const re of routineExercises) {
    if (!re.exercises) continue;
    const matchingWe = workout.workout_exercises.find((we) => we.routine_exercise_id === re.id);
    blocks.push({
      key: re.id,
      exerciseId: re.exercise_id,
      exerciseName: re.exercises.name,
      plateIncrementKg: re.exercises.plate_increment_kg,
      thumbnailUrl: re.exercises.thumbnail_url,
      videoUrl: re.exercises.video_url,
      routineExerciseId: re.id,
      notes: re.notes,
      cues: re.exercises.cues ?? null,
      biomechanicsNotes: re.exercises.biomechanics_notes ?? null,
      targetSets: [...re.target_sets].sort((a, b) => a.set_index - b.set_index),
      loggedSets: [...(matchingWe?.set_logs ?? [])].sort((a, b) => a.set_index - b.set_index),
    });
  }

  for (const we of workout.workout_exercises) {
    if (we.routine_exercise_id) continue;
    if (!we.exercises) continue;
    blocks.push({
      key: we.exercise_id,
      exerciseId: we.exercise_id,
      exerciseName: we.exercises.name,
      plateIncrementKg: we.exercises.plate_increment_kg,
      thumbnailUrl: we.exercises.thumbnail_url,
      videoUrl: we.exercises.video_url,
      routineExerciseId: null,
      notes: null,
      cues: we.exercises.cues ?? null,
      biomechanicsNotes: we.exercises.biomechanics_notes ?? null,
      targetSets: [],
      loggedSets: [...we.set_logs].sort((a, b) => a.set_index - b.set_index),
    });
  }

  return blocks;
}

export function WorkoutSession({
  workout,
  allExercises,
  estimatedOneRepMaxByExercise,
  acwr,
  nextRoutineLabel,
  programLabel,
  loadSuggestions,
  record,
}: SessionPayload & { record: SessionRecord }) {
  const router = useRouter();
  const restTimer = useRestTimer();
  const { userId, sync } = useActiveWorkout();
  const blocks = buildInitialBlocks(workout);
  for (const id of record.extraExerciseIds) {
    if (blocks.some(b => b.exerciseId === id)) continue;
    const ex = allExercises.find(e => e.id === id);
    if (ex) blocks.push({ key: id, exerciseId: id, exerciseName: ex.name, plateIncrementKg: ex.plate_increment_kg, thumbnailUrl: ex.thumbnail_url, videoUrl: ex.video_url, routineExerciseId: null, notes: null, cues: ex.cues ?? null, biomechanicsNotes: ex.biomechanics_notes ?? null, targetSets: [], loggedSets: [] });
  }
  const [extraRowsByBlock, setExtraRowsByBlock] = useState<Record<string, number>>({});
  const ended = !!workout.ended_at;
  const endedAt = workout.ended_at;
  const [addExerciseId, setAddExerciseId] = useState("");
  const [finishing, setFinishing] = useState(false);
  const [cancelling, setCancelling] = useState(false);
  const [reopening, setReopening] = useState(false);
  const [finishDialogOpen, setFinishDialogOpen] = useState(() => typeof window !== "undefined" && new URLSearchParams(location.search).get("finish") === "1" && !ended);
  const [durationDialogOpen, setDurationDialogOpen] = useState(false);
  const [durationMinutes, setDurationMinutes] = useState(() => String(Math.max(1, Math.min(720, differenceInMinutes(new Date(), new Date(workout.started_at))))));
  const blockRefs = useRef<Record<string, HTMLDivElement | null>>({});
  const hasLoggedSets = blocks.some((b) => b.loggedSets.length > 0);


  async function addFreestyleExercise() {
    if (!addExerciseId) return;
    await changeSession(userId, workout.id, current => {
      if (current && !current.extraExerciseIds.includes(addExerciseId)) current.extraExerciseIds.push(addExerciseId);
      return current;
    }).catch(() => toast.error("No se pudo guardar el ejercicio."));
    setAddExerciseId("");
  }

  async function logSet(block: Block, weightKg: number, reps: number, rpeActual: number) {
    const target = block.targetSets[block.loggedSets.length] ?? null;
    const index = nextSetIndex(record, block.exerciseId, block.routineExerciseId);
    await enqueue(userId, workout.id, { kind: "log", setId: crypto.randomUUID(), exerciseId: block.exerciseId, routineExerciseId: block.routineExerciseId, targetSetId: target?.id ?? null, setIndex: index, completedAt: new Date().toISOString(), weightKg, reps, rpeActual }, block.key + ":" + index);
    restTimer.start(target?.rest_seconds ?? 90, block.exerciseName);
    void sync();
  }
  async function acceptSuggestion(block: Block, accepted: boolean) {
    await changeSession(userId, workout.id, current => {
      if (!current) return current;
      current.acceptedSuggestions = { ...current.acceptedSuggestions, [block.key]: accepted };
      // Los borradores de este ejercicio tapan el nuevo objetivo.
      for (const key of Object.keys(current.drafts)) if (key.startsWith(block.key + ":")) delete current.drafts[key];
      return current;
    }).catch(() => toast.error("No se pudo guardar tu elección."));
  }
  async function updateSet(block: Block, setLogId: string, weightKg: number, reps: number, rpeActual: number) {
    await enqueue(userId, workout.id, { kind: "edit", setId: setLogId, weightKg, reps, rpeActual }, "edit:" + setLogId);
    void sync();
  }
  async function deleteSet(block: Block, setLogId: string) {
    if (!window.confirm("¿Borrar esta serie?")) return;
    await enqueue(userId, workout.id, { kind: "delete", setId: setLogId });
    void sync();
  }
  async function cancelWorkout() {
    if (!window.confirm("¿Anular este entrenamiento? Se borrará junto con las series ya registradas.")) return;
    if (!navigator.onLine || record.queue.length) { toast.error("Sincroniza los cambios antes de anular la sesión."); return; }
    setCancelling(true);
    const res = await fetchWithAuthRetry(`/api/workouts/${workout.id}`, { method: "DELETE" });
    setCancelling(false);
    if (!res.ok) {
      const { error } = await res.json().catch(() => ({ error: "Error desconocido" }));
      toast.error(error);
      return;
    }
    restTimer.skip();
    await changeSession(userId, workout.id, () => undefined);
    toast.success("Entrenamiento anulado");
    router.push("/dashboard");
  }

  function setSuggestedDuration(end: Date) {
    const minutes = Math.max(1, differenceInMinutes(end, new Date(workout.started_at)));
    setDurationMinutes(String(minutes));
  }

  function openFinishDialog() {
    setSuggestedDuration(new Date());
    setFinishDialogOpen(true);
  }


  function openDurationDialog() {
    setSuggestedDuration(endedAt ? new Date(endedAt) : new Date());
    setDurationDialogOpen(true);
  }

  function reviewIncompleteSets() {
    const firstIncomplete = blocks.find((block) => block.loggedSets.length < block.targetSets.length);
    if (!firstIncomplete) return;
    setFinishDialogOpen(false);
    requestAnimationFrame(() => {
      blockRefs.current[firstIncomplete.key]?.scrollIntoView({ behavior: "smooth", block: "center" });
    });
  }


  async function finishWorkout() {
    const duration = Number(durationMinutes);
    if (!Number.isInteger(duration) || duration < 1 || duration > 720) { toast.error("Ingresa una duración entre 1 y 720 minutos"); return; }
    if (finishing) return;
    setFinishing(true);
    try {
      await enqueue(userId, workout.id, { kind: "finish", durationMinutes: duration });
      restTimer.skip();
      setFinishDialogOpen(false); setDurationDialogOpen(false);
      void sync();
    } catch (e) { toast.error(e instanceof Error ? e.message : "No se pudo guardar"); }
    finally { setFinishing(false); }
  }
  async function reopenWorkout() {
    if (record.queue.length) { toast.error("Sincroniza el cierre antes de reabrir."); return; }
    setReopening(true);
    try { await enqueue(userId, workout.id, { kind: "reopen" }); void sync(); }
    catch (e) { toast.error(e instanceof Error ? e.message : "No se pudo reabrir"); }
    finally { setReopening(false); }
  }

  const availableExercises = allExercises.filter((e) => !blocks.some((b) => b.exerciseId === e.id));
  const availableExerciseItems = Object.fromEntries(availableExercises.map((e) => [e.id, e.name]));
  const completedSetCount = blocks.reduce((total, block) => total + block.loggedSets.length, 0);
  const plannedSetCount = blocks.reduce((total, block) => total + block.targetSets.length, 0);
  const incompleteBlocks = blocks.filter((block) => block.loggedSets.length < block.targetSets.length);
  const missingSetCount = incompleteBlocks.reduce(
    (total, block) => total + (block.targetSets.length - block.loggedSets.length),
    0,
  );
  const activeBlockKey = !ended
    ? blocks.find((block) => block.loggedSets.length < block.targetSets.length)?.key ?? null
    : null;
  const progressPct = plannedSetCount > 0 ? Math.min(100, Math.round((completedSetCount / plannedSetCount) * 100)) : 0;

  return (
    <div className="flex flex-col gap-6">
      <section className="relative overflow-hidden rounded-2xl border border-border bg-card p-container-padding shadow-(--shadow-panel)">
        {!ended && <div className="absolute inset-x-0 top-0 h-1 bg-primary" />}
        <div className="flex flex-col gap-5 sm:flex-row sm:items-start sm:justify-between">
          <div className="min-w-0">
            <div className="mb-2 flex items-center gap-2">
              <span className={cn("size-2 rounded-full", ended ? "bg-muted-foreground" : "animate-pulse bg-primary")} />
              <p className="font-mono text-xs font-semibold text-primary">
                {ended ? "Sesión finalizada" : "Sesión en vivo"} · {workout.routines?.day_label ?? "Entreno libre"}
              </p>
            </div>
            <h1 className="font-heading text-2xl font-bold sm:text-3xl">
              {workout.routines?.title ?? "Entreno libre"}
            </h1>
            <p className="mt-1 font-mono text-xs text-muted-foreground">
              Inicio · {localDateTime(workout.started_at)}
            </p>
          </div>
          {ended ? (
            <div className="flex items-center gap-2">
              <Badge variant="secondary">Finalizado</Badge>
              <Button variant="outline" size="sm" onClick={openDurationDialog} className="gap-1.5">
                <TimerResetIcon className="size-3.5" />
                Corregir tiempo
              </Button>
              <Button variant="outline" size="sm" onClick={reopenWorkout} disabled={reopening} className="gap-1.5">
                <RotateCcwIcon className="size-3.5" />
                {reopening ? "Reabriendo..." : "Reabrir"}
              </Button>
            </div>
          ) : (
            <div className="flex items-center gap-2">
              <Button
                variant="outline"
                size="sm"
                onClick={cancelWorkout}
                disabled={cancelling || finishing}
                aria-label="Cancelar entrenamiento"
                title={hasLoggedSets ? "Anula el entrenamiento y borra las series ya registradas" : "Anula el entrenamiento"}
              >
                <XIcon className="size-3.5" />
                {cancelling ? "Anulando..." : "Cancelar"}
              </Button>
              <Button onClick={openFinishDialog} disabled={finishing || cancelling} className="font-semibold">
                {finishing ? "Finalizando..." : "Finalizar"}
              </Button>
            </div>
          )}
        </div>

        {!ended && (
          <div className="mt-5 grid gap-3 sm:grid-cols-[1.1fr_1fr]">
            <div className="rounded-xl bg-background/70 p-3.5 ring-1 ring-border">
              <div className="flex items-center justify-between gap-3">
                <span className="flex items-center gap-1.5 font-mono text-xs font-semibold text-muted-foreground">
                  <CheckIcon className="size-3.5 text-primary" /> Progreso
                </span>
                <span className="font-mono text-sm font-bold text-foreground">
                  {completedSetCount}/{plannedSetCount || "—"} <span className="text-xs font-normal text-muted-foreground">series</span>
                </span>
              </div>
              <div className="mt-3 h-2 overflow-hidden rounded-full bg-muted">
                <div className="h-full rounded-full bg-primary transition-[width] duration-500" style={{ width: `${progressPct}%` }} />
              </div>
            </div>
            <div className="flex items-center justify-between rounded-xl bg-primary/10 p-3.5 ring-1 ring-primary/20">
              <div>
                <p className="font-mono text-xs font-semibold text-primary">Tiempo activo</p>
                <p className="mt-1 text-xs text-muted-foreground">El cronómetro sigue aunque navegues.</p>
              </div>
              <WorkoutStopwatch startedAt={workout.started_at} />
            </div>
          </div>
        )}
      </section>

      {ended && endedAt && (
        <WorkoutSummary
          startedAt={workout.started_at}
          endedAt={endedAt}
          blocks={blocks.map((b) => ({
            exerciseName: b.exerciseName,
            loggedSets: b.loggedSets,
            estimatedOneRepMaxKg: estimatedOneRepMaxByExercise[b.exerciseId] ?? null,
          }))}
          acwr={acwr}
          nextRoutineLabel={nextRoutineLabel}
        />
      )}

      {programLabel && <p className="text-sm text-muted-foreground">{programLabel}</p>}
      {blocks.map((block) => (
        <div key={block.key} ref={(node) => { blockRefs.current[block.key] = node; }}>
          <ExerciseBlockCard
            block={block}
            nextLogIndex={nextSetIndex(record, block.exerciseId, block.routineExerciseId)}
            ended={ended}
            suggestion={loadSuggestions?.[block.key] ?? null}
            suggestionAccepted={record.acceptedSuggestions?.[block.key] ?? false}
            onSuggestionChange={(accepted) => void acceptSuggestion(block, accepted)}
            onLogSet={logSet}
            onUpdateSet={updateSet}
            onDeleteSet={deleteSet}
            estimatedOneRepMaxKg={estimatedOneRepMaxByExercise[block.exerciseId] ?? null}
            extraRows={extraRowsByBlock[block.key] ?? 0}
            isActive={block.key === activeBlockKey}
            onAddRow={() =>
              setExtraRowsByBlock((prev) => ({ ...prev, [block.key]: (prev[block.key] ?? 0) + 1 }))
            }
          />
        </div>
      ))}

      {!ended && (
        <Card>
          <CardHeader>
            <CardTitle>Agregar ejercicio</CardTitle>
          </CardHeader>
          <CardContent className="flex items-end gap-2">
            <Select
              items={availableExerciseItems}
              value={addExerciseId}
              onValueChange={(v) => setAddExerciseId(v ?? "")}
            >
              <SelectTrigger className="w-64">
                <SelectValue placeholder="Elige un ejercicio" />
              </SelectTrigger>
              <SelectContent>
                {availableExercises.map((ex) => (
                  <SelectItem key={ex.id} value={ex.id}>
                    {ex.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <Button type="button" variant="outline" onClick={addFreestyleExercise} disabled={!addExerciseId}>
              Agregar
            </Button>
          </CardContent>
        </Card>
      )}

      <Dialog open={finishDialogOpen} onOpenChange={setFinishDialogOpen}>
        <DialogContent className="border border-border bg-card p-5 sm:max-w-md">
          <DialogHeader className="pr-8">
            <div className="flex size-10 items-center justify-center rounded-xl bg-primary/10 text-primary">
              <CheckIcon className="size-5" />
            </div>
            <DialogTitle className="pt-1 text-xl font-bold">¿Finalizar entrenamiento?</DialogTitle>
            <DialogDescription>Revisa el tiempo real antes de guardar tu sesión.</DialogDescription>
          </DialogHeader>

          {missingSetCount > 0 ? (
            <div className="rounded-xl border border-destructive/30 bg-destructive/8 p-3.5">
              <div className="flex items-start gap-2.5">
                <AlertTriangleIcon className="mt-0.5 size-4 shrink-0 text-destructive" />
                <div>
                  <p className="text-sm font-semibold text-foreground">Quedan {missingSetCount} serie{missingSetCount === 1 ? "" : "s"} sin registrar</p>
                  <p className="mt-1 text-xs leading-5 text-muted-foreground">{incompleteBlocks.map((block) => block.exerciseName).join(" · ")}</p>
                </div>
              </div>
              <Button type="button" variant="outline" size="sm" onClick={reviewIncompleteSets} className="mt-3 w-full gap-1.5 border-destructive/35 text-foreground hover:bg-destructive/10">
                <ListChecksIcon className="size-3.5 text-destructive" />
                Revisar series pendientes
              </Button>
            </div>
          ) : (
            <div className="rounded-xl border border-primary/20 bg-primary/8 p-3 text-sm text-muted-foreground">
              Todo registrado: {completedSetCount} serie{completedSetCount === 1 ? "" : "s"} lista{completedSetCount === 1 ? "" : "s"} para guardar.
            </div>
          )}

          <DurationField value={durationMinutes} onChange={setDurationMinutes} />

          <DialogFooter className="-mx-5 -mb-5 bg-background/35">
            <Button type="button" variant="outline" onClick={() => setFinishDialogOpen(false)}>Seguir entrenando</Button>
            <Button type="button" variant={missingSetCount > 0 ? "destructive" : "default"} onClick={finishWorkout} disabled={finishing}>
              {finishing ? "Finalizando..." : missingSetCount > 0 ? "Finalizar igual" : "Sí, finalizar"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={durationDialogOpen} onOpenChange={setDurationDialogOpen}>
        <DialogContent className="border border-border bg-card p-5 sm:max-w-md">
          <DialogHeader className="pr-8">
            <div className="flex size-10 items-center justify-center rounded-xl bg-secondary/10 text-secondary"><TimerResetIcon className="size-5" /></div>
            <DialogTitle className="pt-1 text-xl font-bold">Corregir duración</DialogTitle>
            <DialogDescription>Actualiza solo el tiempo real; tus series y carga no cambian.</DialogDescription>
          </DialogHeader>
          <DurationField value={durationMinutes} onChange={setDurationMinutes} />
          <DialogFooter className="-mx-5 -mb-5 bg-background/35">
            <Button type="button" variant="outline" onClick={() => setDurationDialogOpen(false)}>Cancelar</Button>
            <Button type="button" onClick={finishWorkout} disabled={finishing}>{finishing ? "Guardando..." : "Guardar tiempo"}</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

function DurationField({ value, onChange }: { value: string; onChange: (value: string) => void }) {
  return (
    <label className="flex flex-col gap-2 rounded-xl border border-border bg-background/35 p-3.5">
      <span className="flex items-center gap-1.5 font-mono text-xs font-semibold text-primary"><ClockIcon className="size-3.5" /> Duración real</span>
      <div className="flex items-center gap-2">
        <Input type="number" min="1" max="720" step="1" inputMode="numeric" value={value} onChange={(event) => onChange(event.target.value)} className="h-12 font-mono text-lg font-bold" />
        <span className="pr-2 text-sm text-muted-foreground">minutos</span>
      </div>
      <span className="text-xs text-muted-foreground">Usa el tiempo que realmente entrenaste, aunque hayas dejado la sesión abierta.</span>
    </label>
  );
}

/** RIR por defecto cuando el set objetivo no define target_rpe (p. ej. ejercicios libres). */
const DEFAULT_TARGET_RIR = 2;

const RIR_OPTIONS = [
  { label: "0 a 1", sub: "Casi al máximo", value: 1 },
  { label: "2 a 3", sub: "Exigente", value: 2 },
  { label: "4 o más", sub: "Cómodo", value: 4 },
] as const;

function closestRirOption(rir: number): (typeof RIR_OPTIONS)[number]["value"] {
  let closest: (typeof RIR_OPTIONS)[number]["value"] = RIR_OPTIONS[0].value;
  for (const opt of RIR_OPTIONS) {
    if (Math.abs(opt.value - rir) < Math.abs(closest - rir)) closest = opt.value;
  }
  return closest;
}

const ROW_GRID = "grid grid-cols-[1.75rem_minmax(0,1fr)_minmax(0,1fr)_2.5rem_2.75rem] items-center gap-1 sm:grid-cols-[2.5rem_minmax(0,1fr)_minmax(0,1fr)_3.5rem_2.75rem] sm:gap-2";

function formatRest(seconds: number | null): string | null {
  if (!seconds) return null;
  if (seconds < 60) return `${seconds}s`;
  const min = Math.floor(seconds / 60);
  const rem = seconds % 60;
  return rem === 0 ? `${min} min` : `${min}:${String(rem).padStart(2, "0")} min`;
}


function formatElapsed(totalSeconds: number): string {
  const h = Math.floor(totalSeconds / 3600);
  const m = Math.floor((totalSeconds % 3600) / 60);
  const s = totalSeconds % 60;
  const mm = String(m).padStart(h > 0 ? 2 : 1, "0");
  const ss = String(s).padStart(2, "0");
  return h > 0 ? `${h}:${String(m).padStart(2, "0")}:${ss}` : `${mm}:${ss}`;
}

/** Cronómetro en vivo del entrenamiento completo — recalcula desde workout.started_at,
 * así que sobrevive a navegar a otra pantalla y volver (no depende de estado en memoria). */
function WorkoutStopwatch({ startedAt }: { startedAt: string }) {
  const startedAtMs = new Date(startedAt).getTime();
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    const interval = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(interval);
  }, []);

  const elapsedSeconds = Math.max(0, Math.floor((now - startedAtMs) / 1000));

  return (
    <span className="mt-0.5 flex items-center gap-1 font-mono text-sm font-semibold text-secondary">
      <ClockIcon className="size-3.5" />
      {formatElapsed(elapsedSeconds)}
    </span>
  );
}

function ExerciseBlockCard({
  block,
  nextLogIndex,
  ended,
  suggestion,
  suggestionAccepted,
  onSuggestionChange,
  onLogSet,
  onUpdateSet,
  onDeleteSet,
  estimatedOneRepMaxKg,
  extraRows,
  onAddRow,
  isActive,
}: {
  block: Block;
  nextLogIndex: number;
  ended: boolean;
  suggestion: LoadSuggestion | null;
  suggestionAccepted: boolean;
  onSuggestionChange: (accepted: boolean) => void;
  onLogSet: (block: Block, weightKg: number, reps: number, rpeActual: number) => Promise<void>;
  onUpdateSet: (block: Block, setLogId: string, weightKg: number, reps: number, rpeActual: number) => Promise<void>;
  onDeleteSet: (block: Block, setLogId: string) => Promise<void>;
  estimatedOneRepMaxKg: number | null;
  extraRows: number;
  onAddRow: () => void;
  isActive: boolean;
}) {
  const nextIndex = block.loggedSets.length;
  const accepted = suggestionAccepted ? suggestion : null;
  // Solo cambia lo que se muestra y se propone escribir: el plan guardado queda igual.
  const targetSets = accepted
    ? block.targetSets.map((t) =>
        t.set_type === "warmup" ? t : { ...t, target_weight_kg: accepted.weightKg, target_reps_max: accepted.reps },
      )
    : block.targetSets;
  const nextTarget = targetSets[nextIndex] ?? null;
  const allTargetsLogged = nextIndex >= block.targetSets.length;
  const rowCount = Math.max(block.targetSets.length, nextIndex + (ended ? 0 : 1)) + (allTargetsLogged ? extraRows : 0);

  const headerTarget = nextTarget ?? targetSets[0] ?? null;
  const targetRir = headerTarget?.target_rpe != null ? Math.round(repsInReserve(headerTarget.target_rpe)) : null;
  const restLabel = formatRest(headerTarget?.rest_seconds ?? null);

  return (
    <Card className={cn("overflow-hidden py-0 gap-0 transition-shadow", isActive && "ring-primary/45 shadow-md")}>
      <CardHeader className={cn("flex-row items-center justify-between gap-3 border-b border-border py-3", isActive ? "bg-primary/10" : "bg-muted/30")}>
        <div className="flex items-center gap-3">
          <ExerciseExecutionDialog
            name={block.exerciseName}
            thumbnailUrl={block.thumbnailUrl}
            videoUrl={block.videoUrl}
            cues={block.cues}
            className="size-11"
          />
          <div>
            <div className="flex items-center gap-2">
              <CardTitle className="text-base">{block.exerciseName}</CardTitle>
              {isActive && <Badge className="bg-primary text-primary-foreground">Ahora</Badge>}
              {nextTarget?.set_type && nextTarget.set_type !== "normal" && (
                <Badge className="bg-primary/15 text-primary">{SET_TYPE_LABELS[nextTarget.set_type] ?? nextTarget.set_type}</Badge>
              )}
            </div>
            {(targetRir != null || restLabel) && (
              <CardDescription className="font-mono text-xs">
                {targetRir != null && `Guarda ${targetRir} ${targetRir === 1 ? "rep" : "reps"} (RIR)`}
                {targetRir != null && restLabel && " · "}
                {restLabel && `Descanso ${restLabel}`}
              </CardDescription>
            )}
            <CardDescription className="mt-1 text-xs">
              {headerTarget?.target_weight_kg != null
                ? `Carga objetivo: ${headerTarget.target_weight_kg} kg`
                : "Sin carga programada"}
            </CardDescription>
          </div>
        </div>
        <div className="flex items-center gap-2">
          {estimatedOneRepMaxKg != null && (
            <span className="whitespace-nowrap rounded-md border border-border bg-card px-2 py-1 font-mono text-xs text-secondary">
              Máx. est. {estimatedOneRepMaxKg} kg
            </span>
          )}
        </div>
      </CardHeader>
      <CardContent className="flex flex-col gap-0 px-0 pb-0">
        {suggestion && !ended && (
          <LoadSuggestionCard suggestion={suggestion} accepted={suggestionAccepted} locked={nextIndex > 0} onChange={onSuggestionChange} />
        )}
        {((block.cues && block.cues.length > 0) || block.biomechanicsNotes) && (
          <div className="flex flex-col gap-1.5 border-b border-border bg-primary/5 px-3 py-2">
            <div className="flex items-center gap-1.5 font-mono text-xs font-semibold text-primary">
              <ActivityIcon className="size-3" /> Puntos clave
            </div>
            {block.cues && block.cues.length > 0 && (
              <ul className="flex flex-col gap-0.5">
                {block.cues.map((cue, i) => (
                  <li key={i} className="flex items-start gap-1.5 text-xs text-foreground">
                    <span className="mt-1 size-1 shrink-0 rounded-full bg-primary" />
                    {cue}
                  </li>
                ))}
              </ul>
            )}
            {block.biomechanicsNotes && (
              <p className="whitespace-pre-wrap text-xs text-muted-foreground">{block.biomechanicsNotes}</p>
            )}
          </div>
        )}
        {block.notes && (
          <details className="border-b border-border bg-secondary/10 px-3 py-2 text-xs text-secondary">
            <summary className="min-h-11 cursor-pointer py-3">Ver indicaciones de la rutina</summary>
            <p className="whitespace-pre-wrap pb-3">{block.notes}</p>
          </details>
        )}
        <div className={cn(ROW_GRID, "border-b border-border px-3 py-1.5 font-mono text-xs font-semibold text-muted-foreground")}>
          <span className="text-center">Serie</span>
          <span className="text-center">Kg</span>
          <span className="text-center">Reps</span>
          <span className="text-center">RIR</span>
          <span className="text-center">Ok</span>
        </div>

        {Array.from({ length: rowCount }, (_, i) => i).map((i) => {
          const loggedSet = block.loggedSets[i] ?? null;
          const targetSet = targetSets[i] ?? null;
          const status: "done" | "active" | "pending" = loggedSet ? "done" : i === nextIndex ? "active" : "pending";
          return (
            <SetRow
              key={loggedSet?.id ?? (block.key + ":" + nextLogIndex + ":" + i + (accepted ? ":subir" : ""))}
              index={loggedSet?.set_index ?? (i === nextIndex ? nextLogIndex : i)}
              draftKey={block.key + ":" + nextLogIndex}
              status={ended && status === "active" ? "pending" : status}
              loggedSet={loggedSet}
              targetSet={targetSet}
              weightStep={block.plateIncrementKg}
              editable={!ended}
              onSubmit={(weightKg, reps, rpeActual) => onLogSet(block, weightKg, reps, rpeActual)}
              onUpdate={(weightKg, reps, rpeActual) =>
                loggedSet ? onUpdateSet(block, loggedSet.id, weightKg, reps, rpeActual) : Promise.resolve()
              }
              onDelete={() => (loggedSet ? onDeleteSet(block, loggedSet.id) : Promise.resolve())}
            />
          );
        })}

        {!ended && allTargetsLogged && (
          <button
            type="button"
            onClick={onAddRow}
            className="flex items-center justify-center gap-1.5 border-b border-border py-2.5 font-mono text-xs font-medium text-muted-foreground hover:bg-muted hover:text-foreground"
          >
            <PlusIcon className="size-3.5" />
            Agregar serie
          </button>
        )}
      </CardContent>
    </Card>
  );
}

function SetRow({
  index,
  draftKey,
  status,
  loggedSet,
  targetSet,
  weightStep,
  editable,
  onSubmit,
  onUpdate,
  onDelete,
}: {
  index: number;
  draftKey: string;
  status: "done" | "active" | "pending";
  loggedSet: SetLog | null;
  targetSet: TargetSet | null;
  weightStep?: number | null;
  editable: boolean;
  onSubmit: (weightKg: number, reps: number, rpeActual: number) => Promise<void>;
  onUpdate: (weightKg: number, reps: number, rpeActual: number) => Promise<void>;
  onDelete: () => Promise<void>;
}) {
  const defaultWeight = targetSet?.target_weight_kg != null ? String(targetSet.target_weight_kg) : "";
  const defaultReps =
    targetSet?.target_reps_max != null
      ? String(targetSet.target_reps_max)
      : targetSet?.target_reps_min != null
        ? String(targetSet.target_reps_min)
        : "";
  const defaultRir = targetSet?.target_rpe != null ? String(Math.round(repsInReserve(targetSet.target_rpe))) : String(DEFAULT_TARGET_RIR);

  const { weight, setWeight, reps, setReps, rir, setRir } = useSetDraft(draftKey, { weight: defaultWeight, reps: defaultReps, rir: defaultRir });
  const [submitting, setSubmitting] = useState(false);
  const submittingRef = useRef(false);

  if (status === "done" && loggedSet) {
    return (
      <DoneSetRow
        index={index}
        loggedSet={loggedSet}
        editable={editable}
        onUpdate={onUpdate}
        onDelete={onDelete}
      />
    );
  }

  if (status === "pending") {
    return (
      <div className={cn(ROW_GRID, "border-b border-border/60 px-3 py-1.5 opacity-40")}>
        <span className="text-center font-mono text-sm text-muted-foreground">{index + 1}</span>
        <span className="text-center font-mono text-sm text-muted-foreground">{weight || "-"}</span>
        <span className="text-center font-mono text-sm text-muted-foreground">{reps || "-"}</span>
        <span className="text-center font-mono text-sm text-muted-foreground">{rir}</span>
        <span />
      </div>
    );
  }

  const repsValue = Number(reps) || 0;

  function stepReps(delta: number) {
    setReps(String(Math.max(1, repsValue + delta)));
  }

  function stepWeight(direction: 1 | -1) {
    const increment = weightStep && weightStep > 0 ? weightStep : 2.5;
    const current = Number(weight) || 0;
    const next = Math.max(0, Math.round((current + direction * increment) * 100) / 100);
    setWeight(String(next));
  }

  async function handleDone() {
    if (submittingRef.current) return;
    const w = Number(weight);
    const r = Number(reps);
    const rirValue = Number(rir);
    if (weight === "" || !Number.isFinite(w) || w < 0 || w > 9999 || !Number.isInteger(r) || r < 1 || r > 10000 || rir === "" || !Number.isFinite(rirValue) || rirValue < 0 || rirValue > 5) {
      toast.error("Completa kg, reps y RIR");
      return;
    }
    const rpeActual = Math.min(10, Math.max(5, 10 - rirValue));
    submittingRef.current = true;
    setSubmitting(true);
    try { await onSubmit(w, r, rpeActual); }
    catch (e) { toast.error(e instanceof Error ? e.message : "No se pudo guardar la serie"); }
    finally { submittingRef.current = false; setSubmitting(false); }
  }

  const selectedRirOption = rir !== "" ? closestRirOption(Number(rir)) : null;

  return (
    <div className="flex flex-col gap-4 border-b border-border bg-card p-4">
      <div className="flex items-center justify-between">
        <span className="text-xs font-bold text-primary">Serie {index + 1}</span>
        {targetSet?.target_weight_kg != null && (
          <span className="text-xs text-muted-foreground">Objetivo {targetSet.target_weight_kg} kg</span>
        )}
      </div>

      <div className="flex items-center justify-between gap-3">
        <button type="button" onClick={() => stepWeight(-1)} aria-label="Bajar carga" className="flex size-14 shrink-0 items-center justify-center rounded-full border border-input bg-muted text-foreground hover:bg-accent active:scale-90">
          <MinusIcon className="size-6" />
        </button>
        <label className="flex min-w-0 flex-col items-center">
          <input
            type="number"
            aria-label="Carga en kilogramos"
            min="0"
            step="0.5"
            inputMode="decimal"
            value={weight}
            onChange={(e) => setWeight(e.target.value)}
            placeholder={defaultWeight || "0"}
            className="h-16 w-full max-w-36 bg-transparent text-center font-heading text-6xl font-extrabold leading-none text-foreground outline-none [appearance:textfield] placeholder:text-muted-foreground focus:text-primary [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none"
          />
          <span className="text-xs text-muted-foreground">kg</span>
        </label>
        <button type="button" onClick={() => stepWeight(1)} aria-label="Subir carga" className="flex size-14 shrink-0 items-center justify-center rounded-full border border-input bg-muted text-foreground hover:bg-accent active:scale-90">
          <PlusIcon className="size-6" />
        </button>
      </div>

      {targetSet?.target_weight_kg == null && (
        <p className="text-xs text-muted-foreground">Sin carga programada. Ingresa los kg que usarás; registra 0 si no usas carga externa.</p>
      )}

      <div className="h-px bg-border" />

      <div className="flex items-center justify-between gap-3">
        <button
          type="button"
          onClick={() => stepReps(-1)}
          aria-label="Quitar una repetición"
          className="flex size-14 shrink-0 items-center justify-center rounded-full border border-input bg-muted text-foreground hover:bg-accent active:scale-90"
        >
          <MinusIcon className="size-6" />
        </button>
        <div className="flex flex-col items-center">
          <span className="font-heading text-6xl font-extrabold leading-none text-foreground">{reps || "-"}</span>
          <span className="text-xs text-muted-foreground">reps</span>
        </div>
        <button
          type="button"
          onClick={() => stepReps(1)}
          aria-label="Añadir una repetición"
          className="flex size-14 shrink-0 items-center justify-center rounded-full border border-input bg-muted text-foreground hover:bg-accent active:scale-90"
        >
          <PlusIcon className="size-6" />
        </button>
      </div>

      <div className="flex flex-col gap-2">
        <span className="text-xs text-muted-foreground">¿Cuántas te quedaban?</span>
        <div className="grid grid-cols-3 gap-2">
          {RIR_OPTIONS.map((opt) => (
            <button
              key={opt.value}
              type="button"
              aria-pressed={selectedRirOption === opt.value}
              onClick={() => setRir(String(opt.value))}
              className={cn(
                "flex min-h-14 flex-col items-center justify-center gap-0.5 rounded-xl border p-2 text-center transition-colors",
                selectedRirOption === opt.value ? "border-2 border-primary bg-primary/10" : "border-input bg-muted hover:bg-accent",
              )}
            >
              <span className={cn("font-heading text-lg font-bold leading-none", selectedRirOption === opt.value ? "text-primary" : "text-foreground")}>
                {opt.label}
              </span>
              <span className="text-xs text-muted-foreground">{opt.sub}</span>
            </button>
          ))}
        </div>
      </div>

      <Button
        type="button"
        onClick={handleDone}
        disabled={submitting}
        aria-label={`Registrar serie ${index + 1} (${reps || "-"} reps @ ${weight || "-"}kg)`}
        className="h-15 w-full gap-2 rounded-2xl font-heading text-2xl font-extrabold"
      >
        <CheckIcon className="size-6" strokeWidth={3} />
        Serie hecha
      </Button>
    </div>
  );
}

function DoneSetRow({
  index,
  loggedSet,
  editable,
  onUpdate,
  onDelete,
}: {
  index: number;
  loggedSet: SetLog;
  editable: boolean;
  onUpdate: (weightKg: number, reps: number, rpeActual: number) => Promise<void>;
  onDelete: () => Promise<void>;
}) {
  const [editing, setEditing] = useState(false);

  const doneRir = loggedSet.rpe_actual != null ? Math.round(repsInReserve(loggedSet.rpe_actual)) : null;
  const { weight, setWeight, reps, setReps, rir, setRir } = useSetDraft("edit:" + loggedSet.id, { weight: String(loggedSet.weight_kg ?? ""), reps: String(loggedSet.reps ?? ""), rir: String(doneRir ?? DEFAULT_TARGET_RIR) });
  const [saving, setSaving] = useState(false);

  if (!editing) {
    return (
      <div className={cn(ROW_GRID, "border-b border-border/60 px-3 py-1.5 font-mono text-sm text-muted-foreground")}>
        <span className="text-center">{index + 1}</span>
        <span className="text-center text-foreground">{loggedSet.weight_kg ?? "—"}</span>
        <span className="text-center text-foreground">{loggedSet.reps ?? "—"}</span>
        <span className="text-center">{doneRir ?? "—"}</span>
        {editable ? (
          <button
            type="button"
            onClick={() => {
              setWeight(String(loggedSet.weight_kg ?? ""));
              setReps(String(loggedSet.reps ?? ""));
              setRir(String(doneRir ?? DEFAULT_TARGET_RIR));
              setEditing(true);
            }}
            aria-label="Editar serie"
            className="flex size-8 items-center justify-center justify-self-center rounded-md bg-primary text-primary-foreground hover:bg-primary/80"
          >
            <PencilIcon className="size-4" />
          </button>
        ) : (
          <span className="flex justify-center">
            <span className="flex size-8 items-center justify-center rounded-md bg-primary text-primary-foreground">
              <CheckIcon className="size-4" />
            </span>
          </span>
        )}
      </div>
    );
  }

  async function handleSave() {
    const w = Number(weight);
    const r = Number(reps);
    const rirValue = Number(rir);
    if (weight === "" || !Number.isFinite(w) || w < 0 || w > 9999 || !Number.isInteger(r) || r < 1 || r > 10000 || rir === "" || !Number.isFinite(rirValue) || rirValue < 0 || rirValue > 5) {
      toast.error("Completa kg, reps y RIR");
      return;
    }
    const rpeActual = Math.min(10, Math.max(5, 10 - rirValue));
    setSaving(true);
    try { await onUpdate(w, r, rpeActual); setEditing(false); }
    catch (e) { toast.error(e instanceof Error ? e.message : "No se pudo guardar"); }
    finally { setSaving(false); }
  }

  async function handleDelete() {
    setSaving(true);
    try { await onDelete(); } catch (e) { toast.error(e instanceof Error ? e.message : "No se pudo borrar"); } finally { setSaving(false); }
  }

  return (
    <div className="flex flex-wrap items-center gap-2 border-b border-border/60 bg-secondary/5 px-3 py-2">
      <span className="w-6 text-center font-mono text-sm text-muted-foreground">{index + 1}</span>
      <input
        type="number"
        step="0.5"
        inputMode="decimal"
        value={weight}
        onChange={(e) => setWeight(e.target.value)}
        className="h-10 w-16 rounded-md border border-border bg-card text-center font-mono text-sm outline-none focus:border-primary focus:ring-1 focus:ring-primary"
      />
      <span className="font-mono text-xs text-muted-foreground">kg ×</span>
      <input
        type="number"
        inputMode="numeric"
        value={reps}
        onChange={(e) => setReps(e.target.value)}
        className="h-10 w-14 rounded-md border border-border bg-card text-center font-mono text-sm outline-none focus:border-primary focus:ring-1 focus:ring-primary"
      />
      <span className="font-mono text-xs text-muted-foreground">reps · RIR</span>
      <input
        type="number"
        min="0"
        max="5"
        inputMode="numeric"
        value={rir}
        onChange={(e) => setRir(e.target.value)}
        className="h-10 w-12 rounded-md border border-secondary/40 bg-secondary/10 text-center font-mono text-sm text-secondary outline-none focus:border-secondary focus:ring-1 focus:ring-secondary"
      />
      <div className="ml-auto flex items-center gap-1.5">
        <button
          type="button"
          onClick={handleDelete}
          disabled={saving}
          aria-label="Borrar serie"
          className="flex size-9 items-center justify-center rounded-md border border-destructive/40 text-destructive hover:bg-destructive/10 disabled:opacity-40"
        >
          <TrashIcon className="size-4" />
        </button>
        <button
          type="button"
          onClick={() => setEditing(false)}
          disabled={saving}
          aria-label="Cancelar"
          className="flex size-9 items-center justify-center rounded-md border border-border text-muted-foreground hover:bg-muted disabled:opacity-40"
        >
          <XIcon className="size-4" />
        </button>
        <button
          type="button"
          onClick={handleSave}
          disabled={saving}
          aria-label="Guardar"
          className="flex size-9 items-center justify-center rounded-md bg-primary text-primary-foreground hover:bg-primary/80 disabled:opacity-40"
        >
          <CheckIcon className="size-4" />
        </button>
      </div>
    </div>
  );
}
