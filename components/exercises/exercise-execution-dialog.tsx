"use client";

import { useState } from "react";
import { ExternalLinkIcon, PlayIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { ExerciseThumbnail } from "@/components/exercises/exercise-thumbnail";
import { resolveVideoSource } from "@/lib/exercises/video-source";
import { cn } from "@/lib/utils";

interface ExecutionProps {
  name: string;
  thumbnailUrl: string | null | undefined;
  videoUrl: string | null | undefined;
}

/** Miniatura del ejercicio: si hay imagen o video, al tocarla muestra la ejecución sin salir de la pantalla. */
export function ExerciseExecutionDialog({
  name,
  thumbnailUrl,
  videoUrl,
  cues,
  className,
}: ExecutionProps & { cues?: string[] | null; className?: string }) {
  const hasVideo = resolveVideoSource(videoUrl) != null;

  if (!thumbnailUrl && !hasVideo) {
    return <ExerciseThumbnail src={null} alt={name} className={className} />;
  }

  return (
    <Dialog>
      <DialogTrigger
        render={
          <button
            type="button"
            aria-label={`Ver ejecución de ${name}`}
            className="relative shrink-0 rounded-lg outline-none focus-visible:ring-2 focus-visible:ring-ring"
          />
        }
      >
        <ExerciseThumbnail src={thumbnailUrl} alt="" className={className} />
        {hasVideo && (
          <span className="absolute -right-1 -bottom-1 flex size-5 items-center justify-center rounded-full bg-primary text-primary-foreground">
            <PlayIcon className="size-3 fill-current" />
          </span>
        )}
      </DialogTrigger>
      <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-xl">
        <DialogHeader>
          <DialogTitle className="pr-8 leading-snug">{name}</DialogTitle>
          <DialogDescription className="sr-only">Ejecución y puntos clave del ejercicio</DialogDescription>
        </DialogHeader>
        <ExecutionMedia name={name} thumbnailUrl={thumbnailUrl} videoUrl={videoUrl} />
        {cues && cues.length > 0 && (
          <ul className="flex flex-col gap-1.5">
            {cues.map((cue, i) => (
              <li key={i} className="flex items-start gap-2 text-sm">
                <span className="mt-1.5 size-1.5 shrink-0 rounded-full bg-primary" />
                {cue}
              </li>
            ))}
          </ul>
        )}
      </DialogContent>
    </Dialog>
  );
}

export function ExecutionMedia({ name, thumbnailUrl, videoUrl }: ExecutionProps) {
  const [failed, setFailed] = useState(false);
  const source = resolveVideoSource(videoUrl);
  const frame = "w-full rounded-lg bg-muted";

  if (source?.kind === "file" && !failed) {
    return (
      <video
        src={source.src}
        poster={thumbnailUrl ?? undefined}
        aria-label={`Ejecución de ${name}`}
        className={cn(frame, "max-h-[60dvh] object-contain")}
        autoPlay
        loop
        muted
        playsInline
        controls
        onError={() => setFailed(true)}
      />
    );
  }

  if (source?.kind === "youtube") {
    return (
      <iframe
        src={source.src}
        title={`Ejecución de ${name}`}
        className={cn(frame, "aspect-video border-0")}
        allow="autoplay; encrypted-media; picture-in-picture; fullscreen"
        referrerPolicy="strict-origin-when-cross-origin"
        allowFullScreen
      />
    );
  }

  return (
    <div className="flex flex-col gap-3">
      {thumbnailUrl && (
        // eslint-disable-next-line @next/next/no-img-element -- URL arbitraria, sin dominio fijo para next/image
        <img src={thumbnailUrl} alt={`Ejecución de ${name}`} className={cn(frame, "max-h-[60dvh] object-contain")} />
      )}
      {failed && (
        <p className="text-sm text-muted-foreground">
          No se pudo cargar el video. Revisa tu conexión e inténtalo de nuevo.
        </p>
      )}
      {source?.kind === "external" && (
        <Button variant="outline" render={<a href={source.src} target="_blank" rel="noreferrer" />} nativeButton={false}>
          <ExternalLinkIcon />
          Abrir video
        </Button>
      )}
    </div>
  );
}
