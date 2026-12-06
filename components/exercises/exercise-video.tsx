import { PlayCircleIcon } from "lucide-react";
import { videoEmbed } from "@/lib/media/video";
import { cn } from "@/lib/utils";

/** Video de técnica: YouTube embebido, archivo subido reproducible o enlace externo. */
export function ExerciseVideo({ url, title, className }: { url: string | null | undefined; title: string; className?: string }) {
  const embed = videoEmbed(url);
  if (!embed) return null;

  if (embed.kind === "youtube") {
    return (
      <iframe
        src={`https://www.youtube-nocookie.com/embed/${embed.id}?rel=0&modestbranding=1&playsinline=1`}
        title={`Video: ${title}`}
        loading="lazy"
        allow="accelerometer; encrypted-media; gyroscope; picture-in-picture"
        allowFullScreen
        referrerPolicy="strict-origin-when-cross-origin"
        className={cn("aspect-video w-full rounded-xl border bg-black", className)}
      />
    );
  }

  if (embed.kind === "file") {
    return (
      <video
        src={embed.src}
        controls
        playsInline
        preload="metadata"
        className={cn("aspect-video w-full rounded-xl border bg-black object-contain", className)}
      >
        <a href={embed.src}>Ver video</a>
      </video>
    );
  }

  return (
    <a
      href={embed.href}
      target="_blank"
      rel="noopener noreferrer"
      className={cn("inline-flex min-h-11 items-center gap-1.5 self-start font-medium text-primary underline-offset-4 hover:underline", className)}
    >
      <PlayCircleIcon className="size-4" />
      Ver cómo se hace
    </a>
  );
}
