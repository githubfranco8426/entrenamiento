"use client";

import { useRef, useState, type ReactElement } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { ImagePlusIcon, UploadIcon, VideoIcon, XIcon } from "lucide-react";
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
import { createClient } from "@/lib/supabase/client";
import { fetchWithAuthRetry } from "@/lib/supabase/fetch-with-auth-retry";
import { EXERCISE_MEDIA_BUCKET, isSafeMediaUrl, storagePathFromPublicUrl, videoEmbed } from "@/lib/media/video";
import { ExerciseVideo } from "@/components/exercises/exercise-video";

interface ExerciseMediaDialogProps {
  exerciseId: string;
  exerciseName: string;
  initialThumbnailUrl: string | null;
  initialVideoUrl: string | null;
  /** Elemento que abre el diálogo; por defecto, un botón con ícono. */
  trigger?: ReactElement;
}

const MAX_VIDEO_MB = 50;
const MAX_IMAGE_SIDE = 1280;

/** Reduce la foto a 1280 px de lado mayor en JPEG: carga rápido en el celular del cliente. */
async function compressImage(file: File): Promise<Blob> {
  const bitmap = await createImageBitmap(file).catch(() => null);
  if (!bitmap) return file;
  const scale = Math.min(1, MAX_IMAGE_SIDE / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(bitmap.width * scale);
  canvas.height = Math.round(bitmap.height * scale);
  canvas.getContext("2d")?.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  return new Promise((resolve) => canvas.toBlob((blob) => resolve(blob ?? file), "image/jpeg", 0.85));
}

export function ExerciseMediaDialog({
  exerciseId,
  exerciseName,
  initialThumbnailUrl,
  initialVideoUrl,
  trigger,
}: ExerciseMediaDialogProps) {
  const router = useRouter();
  const photoInput = useRef<HTMLInputElement>(null);
  const videoInput = useRef<HTMLInputElement>(null);
  const [open, setOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState<"photo" | "video" | null>(null);
  const [thumbnailUrl, setThumbnailUrl] = useState(initialThumbnailUrl ?? "");
  const [videoUrl, setVideoUrl] = useState(initialVideoUrl ?? "");
  // Archivos subidos en esta edición: si no se guardan, se borran al cerrar.
  const [pendingUploads, setPendingUploads] = useState<string[]>([]);

  async function upload(kind: "photo" | "video", file: File) {
    if (kind === "video" && file.size > MAX_VIDEO_MB * 1024 * 1024) {
      toast.error(`El video pesa más de ${MAX_VIDEO_MB} MB. Recórtalo o súbelo a YouTube y pega el enlace.`);
      return;
    }
    setUploading(kind);
    try {
      const supabase = createClient();
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) throw new Error("No autenticado");
      const body = kind === "photo" ? await compressImage(file) : file;
      const ext = kind === "photo" ? (body.type === "image/jpeg" ? "jpg" : file.name.split(".").pop() ?? "jpg") : (file.name.split(".").pop() ?? "mp4").toLowerCase();
      const path = `${user.id}/${exerciseId}/${crypto.randomUUID()}.${ext}`;
      const { error } = await supabase.storage
        .from(EXERCISE_MEDIA_BUCKET)
        .upload(path, body, { contentType: body.type || file.type, cacheControl: "31536000" });
      if (error) throw error;
      const { data } = supabase.storage.from(EXERCISE_MEDIA_BUCKET).getPublicUrl(path);
      setPendingUploads((prev) => [...prev, path]);
      if (kind === "photo") setThumbnailUrl(data.publicUrl);
      else setVideoUrl(data.publicUrl);
      toast.success(kind === "photo" ? "Foto lista" : "Video listo");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "No se pudo subir el archivo");
    } finally {
      setUploading(null);
    }
  }

  async function removeFromStorage(paths: string[]) {
    if (!paths.length) return;
    await createClient().storage.from(EXERCISE_MEDIA_BUCKET).remove(paths);
  }

  async function handleOpenChange(next: boolean) {
    if (!next && pendingUploads.length) {
      // Cerrar sin guardar: descartar lo subido y volver a lo que había.
      void removeFromStorage(pendingUploads);
      setPendingUploads([]);
      setThumbnailUrl(initialThumbnailUrl ?? "");
      setVideoUrl(initialVideoUrl ?? "");
    }
    setOpen(next);
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    const photo = thumbnailUrl.trim() || null;
    const video = videoUrl.trim() || null;
    if ((photo && !isSafeMediaUrl(photo)) || (video && !isSafeMediaUrl(video))) {
      toast.error("El enlace debe empezar con https://");
      return;
    }
    setSaving(true);
    const res = await fetchWithAuthRetry(`/api/exercises/${exerciseId}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ thumbnailUrl: photo, videoUrl: video }),
    });
    setSaving(false);
    if (!res.ok) {
      const { error } = await res.json().catch(() => ({ error: "Error desconocido" }));
      toast.error(error);
      return;
    }
    // Lo reemplazado ya no se usa en el ejercicio. Las rutinas ya compartidas
    // guardan su propia copia del enlace, así que solo se borra lo subido y
    // descartado en esta misma edición.
    const kept = new Set([photo, video].map(storagePathFromPublicUrl).filter(Boolean));
    void removeFromStorage(pendingUploads.filter((p) => !kept.has(p)));
    setPendingUploads([]);
    toast.success("Ejercicio actualizado");
    setOpen(false);
    router.refresh();
  }

  const embed = videoEmbed(videoUrl.trim());

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogTrigger
        render={
          trigger ?? (
            <Button variant="ghost" size="icon-sm">
              <ImagePlusIcon />
              <span className="sr-only">Agregar foto y video</span>
            </Button>
          )
        }
      />
      <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{exerciseName}</DialogTitle>
          <DialogDescription>
            Sube una foto y un video de la técnica, o pega un enlace (YouTube, Instagram…). Tus clientes los verán en la rutina que les compartas.
          </DialogDescription>
        </DialogHeader>
        <form onSubmit={handleSubmit} className="flex flex-col gap-5">
          <section className="flex flex-col gap-2">
            <Label htmlFor={`photo-url-${exerciseId}`}>Foto</Label>
            {thumbnailUrl && isSafeMediaUrl(thumbnailUrl) && (
              <div className="relative">
                {/* eslint-disable-next-line @next/next/no-img-element -- vista previa de URL arbitraria */}
                <img src={thumbnailUrl} alt="" className="aspect-video w-full rounded-xl border object-cover" />
                <Button type="button" size="icon-sm" variant="secondary" className="absolute top-2 right-2" onClick={() => setThumbnailUrl("")} aria-label="Quitar foto">
                  <XIcon />
                </Button>
              </div>
            )}
            <input ref={photoInput} type="file" accept="image/*" className="hidden" onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ""; if (f) void upload("photo", f); }} />
            <Button type="button" variant="outline" disabled={uploading !== null} onClick={() => photoInput.current?.click()}>
              <UploadIcon />
              {uploading === "photo" ? "Subiendo foto…" : thumbnailUrl ? "Cambiar foto" : "Subir foto"}
            </Button>
            <Input id={`photo-url-${exerciseId}`} type="url" inputMode="url" placeholder="o pega el enlace de una imagen" value={thumbnailUrl} onChange={(e) => setThumbnailUrl(e.target.value)} />
          </section>

          <section className="flex flex-col gap-2">
            <Label htmlFor={`video-url-${exerciseId}`}>Video de la técnica</Label>
            {embed && (
              <div className="relative">
                <ExerciseVideo url={videoUrl.trim()} title={exerciseName} />
                <Button type="button" size="icon-sm" variant="secondary" className="absolute top-2 right-2" onClick={() => setVideoUrl("")} aria-label="Quitar video">
                  <XIcon />
                </Button>
              </div>
            )}
            <input ref={videoInput} type="file" accept="video/mp4,video/quicktime,video/webm" className="hidden" onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ""; if (f) void upload("video", f); }} />
            <Button type="button" variant="outline" disabled={uploading !== null} onClick={() => videoInput.current?.click()}>
              <VideoIcon />
              {uploading === "video" ? "Subiendo video…" : videoUrl ? "Cambiar video" : `Subir video (máx. ${MAX_VIDEO_MB} MB)`}
            </Button>
            <Input id={`video-url-${exerciseId}`} type="url" inputMode="url" placeholder="o pega un enlace de YouTube" value={videoUrl} onChange={(e) => setVideoUrl(e.target.value)} />
          </section>

          <DialogFooter>
            <Button type="submit" disabled={saving || uploading !== null}>
              {saving ? "Guardando…" : "Guardar"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
