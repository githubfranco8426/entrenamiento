"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { fetchWithAuthRetry } from "@/lib/supabase/fetch-with-auth-retry";
import { uploadExerciseMedia, videoFileError } from "@/lib/exercises/media-upload";
import { ImagePlusIcon } from "lucide-react";

interface ExerciseMediaDialogProps {
  exerciseId: string;
  exerciseName: string;
  initialThumbnailUrl: string | null;
  initialVideoUrl: string | null;
}

export function ExerciseMediaDialog(props: ExerciseMediaDialogProps) {
  const [open, setOpen] = useState(false);

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger
        render={
          <Button variant="ghost" size="icon-sm">
            <ImagePlusIcon />
            <span className="sr-only">Agregar foto y video</span>
          </Button>
        }
      />
      <DialogContent className="max-h-[90dvh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="pr-8 leading-snug">{props.exerciseName}</DialogTitle>
          <DialogDescription>Sube una foto y un video de la ejecución, o pega un link.</DialogDescription>
        </DialogHeader>
        <MediaForm {...props} onSaved={() => setOpen(false)} />
      </DialogContent>
    </Dialog>
  );
}

function MediaForm({
  exerciseId,
  initialThumbnailUrl,
  initialVideoUrl,
  onSaved,
}: ExerciseMediaDialogProps & { onSaved: () => void }) {
  const router = useRouter();
  const [saving, setSaving] = useState(false);
  const [photoFile, setPhotoFile] = useState<File | null>(null);
  const [videoFile, setVideoFile] = useState<File | null>(null);
  const [thumbnailUrl, setThumbnailUrl] = useState(initialThumbnailUrl ?? "");
  const [videoUrl, setVideoUrl] = useState(initialVideoUrl ?? "");

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    const videoError = videoFile && videoFileError(videoFile);
    if (videoError) {
      toast.error(videoError);
      return;
    }
    setSaving(true);
    try {
      // Se sube recién al guardar: cancelar no deja archivos sueltos.
      const photo = photoFile ? await uploadExerciseMedia("photo", exerciseId, photoFile) : thumbnailUrl.trim() || null;
      const video = videoFile ? await uploadExerciseMedia("video", exerciseId, videoFile) : videoUrl.trim() || null;
      const res = await fetchWithAuthRetry(`/api/exercises/${exerciseId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ thumbnailUrl: photo, videoUrl: video }),
      });
      if (!res.ok) {
        const { error } = await res.json().catch(() => ({ error: "No se pudo guardar" }));
        throw new Error(error);
      }
      toast.success("Ejercicio actualizado");
      onSaved();
      router.refresh();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "No se pudo guardar");
    } finally {
      setSaving(false);
    }
  }

  return (
    <form onSubmit={handleSubmit} className="flex flex-col gap-5">
      <MediaField
        id="photo"
        label="Foto (miniatura)"
        accept="image/*"
        file={photoFile}
        onFile={setPhotoFile}
        url={thumbnailUrl}
        onUrl={setThumbnailUrl}
        placeholder="o pega el link de una imagen"
      />
      <MediaField
        id="video"
        label="Video de ejecución"
        accept="video/mp4,video/quicktime,video/webm"
        file={videoFile}
        onFile={setVideoFile}
        url={videoUrl}
        onUrl={setVideoUrl}
        placeholder="o pega un link de YouTube"
      />
      <DialogFooter>
        <Button type="submit" disabled={saving}>
          {saving ? "Guardando..." : "Guardar"}
        </Button>
      </DialogFooter>
    </form>
  );
}

function MediaField({
  id,
  label,
  accept,
  file,
  onFile,
  url,
  onUrl,
  placeholder,
}: {
  id: "photo" | "video";
  label: string;
  accept: string;
  file: File | null;
  onFile: (file: File | null) => void;
  url: string;
  onUrl: (url: string) => void;
  placeholder: string;
}) {
  return (
    <div className="flex flex-col gap-2">
      <Label htmlFor={`${id}-file`}>{label}</Label>
      {file && <FilePreview key={`${file.name}-${file.lastModified}`} kind={id} file={file} />}
      <Input id={`${id}-file`} type="file" accept={accept} onChange={(e) => onFile(e.target.files?.[0] ?? null)} />
      {!file && (
        <Input
          type="url"
          inputMode="url"
          aria-label={`Link: ${label}`}
          placeholder={placeholder}
          value={url}
          onChange={(e) => onUrl(e.target.value)}
        />
      )}
    </div>
  );
}

function FilePreview({ kind, file }: { kind: "photo" | "video"; file: File }) {
  const [src, setSrc] = useState<string>();

  useEffect(() => {
    const objectUrl = URL.createObjectURL(file);
    // eslint-disable-next-line react-hooks/set-state-in-effect -- la URL temporal solo existe en el navegador y se libera al desmontar
    setSrc(objectUrl);
    return () => URL.revokeObjectURL(objectUrl);
  }, [file]);

  if (!src) return null;
  const className = "max-h-56 w-full rounded-lg bg-muted object-contain";
  return kind === "photo" ? (
    // eslint-disable-next-line @next/next/no-img-element -- vista previa local
    <img src={src} alt="Vista previa" className={className} />
  ) : (
    <video src={src} className={className} muted playsInline controls />
  );
}
