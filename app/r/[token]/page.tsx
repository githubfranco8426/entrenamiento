import type { Metadata } from "next";
import { headers } from "next/headers";
import { notFound } from "next/navigation";
import { format } from "date-fns";
import { es } from "date-fns/locale";
import { TimerIcon } from "lucide-react";
import { createClient } from "@supabase/supabase-js";
import { z } from "zod";
import type { Database } from "@/lib/types/database";
import { AppLogo } from "@/components/app-logo";
import { ExerciseVideo } from "@/components/exercises/exercise-video";
import { isSafeMediaUrl } from "@/lib/media/video";
import {
  RoutineSnapshotSchema,
  SHARE_TOKEN_PATTERN,
  loadSummary,
  restSummary,
  setsSummary,
} from "@/lib/sharing/routine-snapshot";

export const dynamic = "force-dynamic";
export const metadata: Metadata = {
  title: "Tu rutina de entrenamiento",
  robots: { index: false, follow: false },
  referrer: "no-referrer",
};

// Las vistas previas de WhatsApp/Telegram/etc. abren el enlace: no contarlas como apertura.
const PREVIEW_BOT = /whatsapp|facebookexternalhit|telegrambot|twitterbot|slackbot|discordbot|bot\b|crawler|spider/i;

const SharedLinkSchema = z.object({
  client_name: z.string().nullable(),
  message: z.string().nullable(),
  created_at: z.string(),
  snapshot: RoutineSnapshotSchema,
});

export default async function SharedRoutinePage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  if (!SHARE_TOKEN_PATTERN.test(token)) notFound();

  // Cliente anónimo sin cookies: la función SQL valida el token y solo expone la copia entregada.
  const supabase = createClient<Database>(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const userAgent = (await headers()).get("user-agent") ?? "";
  const { data } = await supabase.rpc("get_shared_routine", { p_token: token, p_count_view: !PREVIEW_BOT.test(userAgent) });

  const parsed = SharedLinkSchema.safeParse(data);
  if (!parsed.success) notFound();
  const link = parsed.data;
  const routine = link.snapshot;

  const usesRpe = routine.exercises.some((e) => e.sets.some((s) => s.rpe != null));

  return (
    <main className="mx-auto flex w-full max-w-2xl flex-col gap-6 px-4 py-8 sm:px-6">
      <header className="flex flex-col gap-3">
        <div className="flex items-center gap-2.5 text-sm text-muted-foreground">
          <AppLogo className="size-8" />
          <span>Rutina preparada {link.client_name ? `para ${link.client_name}` : "para ti"} · {format(new Date(link.created_at), "d 'de' MMMM yyyy", { locale: es })}</span>
        </div>
        <div>
          {routine.dayLabel && <p className="text-sm font-medium text-primary">{routine.dayLabel}</p>}
          <h1 className="font-heading text-3xl font-bold tracking-tight">{routine.title}</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            {routine.exercises.length} ejercicios · {routine.exercises.reduce((n, e) => n + e.sets.length, 0)} series
          </p>
        </div>
        {link.message && (
          <p className="whitespace-pre-line rounded-xl border border-primary/20 bg-primary/5 p-4 text-sm leading-relaxed">{link.message}</p>
        )}
      </header>

      <ol className="flex flex-col gap-3">
        {routine.exercises.map((exercise, i) => {
          const load = loadSummary(exercise.sets);
          const rest = restSummary(exercise.sets);
          const rpe = exercise.sets.find((s) => s.rpe != null)?.rpe;
          return (
            <li key={i} className="overflow-hidden rounded-2xl border border-border bg-card">
              {exercise.thumbnailUrl && isSafeMediaUrl(exercise.thumbnailUrl) && (
                // eslint-disable-next-line @next/next/no-img-element -- imagen subida o enlazada por el entrenador
                <img src={exercise.thumbnailUrl} alt={`Técnica: ${exercise.name}`} loading={i < 2 ? "eager" : "lazy"} className="max-h-80 w-full bg-muted object-contain" />
              )}
              <div className="p-4">
                <div className="flex items-start gap-3">
                  <span className="flex size-7 shrink-0 items-center justify-center rounded-full bg-primary/10 text-sm font-semibold text-primary">{i + 1}</span>
                  <div className="min-w-0 flex-1">
                    <h2 className="font-semibold leading-snug">{exercise.name}</h2>
                    <p className="mt-1 text-lg font-semibold tabular-nums">{setsSummary(exercise.sets)}</p>
                    <div className="mt-1 flex flex-wrap gap-x-3 gap-y-1 text-sm text-muted-foreground">
                      {load && <span>Carga: <span className="font-medium text-foreground">{load}</span></span>}
                      {rpe != null && <span>RPE {rpe}</span>}
                      {rest && <span className="inline-flex items-center gap-1"><TimerIcon className="size-3.5" />Descanso {rest}</span>}
                    </div>
                  </div>
                </div>
                {(exercise.notes || exercise.cues.length > 0 || exercise.videoUrl) && (
                  <div className="mt-3 flex flex-col gap-3 border-t border-border pt-3 text-sm">
                    {exercise.notes && <p className="whitespace-pre-line">{exercise.notes}</p>}
                    {exercise.cues.length > 0 && (
                      <ul className="list-disc space-y-0.5 pl-5 text-muted-foreground">
                        {exercise.cues.map((cue, j) => <li key={j}>{cue}</li>)}
                      </ul>
                    )}
                    <ExerciseVideo url={exercise.videoUrl} title={exercise.name} />
                  </div>
                )}
              </div>
            </li>
          );
        })}
      </ol>

      {usesRpe && (
        <p className="text-sm text-muted-foreground">
          <span className="font-medium text-foreground">RPE</span> es qué tan exigente se siente la serie, del 1 al 10. RPE 8 = te quedan unas 2 repeticiones antes de no poder más.
        </p>
      )}
      <p className="text-xs text-muted-foreground">Si sientes dolor durante un ejercicio, detente y avísame antes de seguir.</p>
    </main>
  );
}
