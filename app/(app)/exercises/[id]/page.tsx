import { notFound } from "next/navigation";
import { ActivityIcon } from "lucide-react";
import { createClient } from "@/lib/supabase/server";
import { Card, CardHeader, CardTitle, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { ExerciseExecutionDialog } from "@/components/exercises/exercise-execution-dialog";
import { ExerciseBiomechanicsForm } from "@/components/exercises/exercise-biomechanics-form";
import { ExerciseMediaDialog } from "@/components/exercises/exercise-media-dialog";
import { DeleteButton } from "@/components/ui/delete-button";

export default async function ExerciseDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const supabase = await createClient();

  const { data: exercise, error } = await supabase.from("exercises").select("*").eq("id", id).single();
  if (error || !exercise) notFound();

  return (
    <div className="flex flex-col gap-6">
      <div className="flex items-start justify-between gap-3">
        <div className="flex items-center gap-4">
          <ExerciseExecutionDialog
            name={exercise.name}
            thumbnailUrl={exercise.thumbnail_url}
            videoUrl={exercise.video_url}
            cues={exercise.cues}
            className="size-16 rounded-xl"
          />
          <div className="flex flex-col gap-1">
            <h1 className="font-heading text-xl font-bold">{exercise.name}</h1>
            <div className="flex flex-wrap items-center gap-1.5">
              {exercise.muscle_group && <Badge variant="outline">{exercise.muscle_group}</Badge>}
              {exercise.equipment && <Badge variant="outline">{exercise.equipment}</Badge>}
            </div>
          </div>
        </div>
        <div className="flex shrink-0 items-center gap-1">
          <ExerciseMediaDialog
            exerciseId={exercise.id}
            exerciseName={exercise.name}
            initialThumbnailUrl={exercise.thumbnail_url}
            initialVideoUrl={exercise.video_url}
          />
          <DeleteButton
            endpoint={`/api/exercises/${exercise.id}`}
            confirmMessage={`¿Borrar "${exercise.name}"? Esta acción no se puede deshacer.`}
            successMessage="Ejercicio borrado"
          />
        </div>
      </div>

      {(exercise.cues?.length || exercise.biomechanics_notes) && (
        <Card>
          <CardHeader className="flex-row items-center gap-2">
            <ActivityIcon className="size-4 text-secondary" />
            <CardTitle>Análisis biomecánico</CardTitle>
          </CardHeader>
          <CardContent className="flex flex-col gap-4">
            {exercise.cues && exercise.cues.length > 0 && (
              <div className="flex flex-col gap-1.5">
                <p className="font-mono text-[11px] font-semibold uppercase tracking-widest text-muted-foreground">
                  Puntos clave de ejecución
                </p>
                <ul className="flex flex-col gap-1">
                  {exercise.cues.map((cue, i) => (
                    <li key={i} className="flex items-start gap-2 text-sm">
                      <span className="mt-1.5 size-1.5 shrink-0 rounded-full bg-primary" />
                      {cue}
                    </li>
                  ))}
                </ul>
              </div>
            )}
            {exercise.biomechanics_notes && (
              <div className="flex flex-col gap-1.5">
                <p className="font-mono text-[11px] font-semibold uppercase tracking-widest text-muted-foreground">
                  Notas biomecánicas
                </p>
                <p className="whitespace-pre-wrap text-sm">{exercise.biomechanics_notes}</p>
              </div>
            )}
          </CardContent>
        </Card>
      )}

      <Card>
        <CardHeader>
          <CardTitle>Editar detalle biomecánico</CardTitle>
        </CardHeader>
        <CardContent>
          <ExerciseBiomechanicsForm
            exerciseId={exercise.id}
            exerciseName={exercise.name}
            muscleGroup={exercise.muscle_group}
            equipment={exercise.equipment}
            initialCues={exercise.cues}
            initialNotes={exercise.biomechanics_notes}
          />
        </CardContent>
      </Card>
    </div>
  );
}
