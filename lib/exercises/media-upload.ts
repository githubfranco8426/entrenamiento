import { createClient } from "@/lib/supabase/client";

const BUCKET = "exercise-media";
const MAX_IMAGE_SIDE = 1280;
export const MAX_VIDEO_MB = 50;

const VIDEO_EXTENSIONS: Record<string, string> = {
  "video/mp4": "mp4",
  "video/quicktime": "mov",
  "video/webm": "webm",
};

/** Mensaje de error si el video no se puede subir, o null si está bien. */
export function videoFileError(file: { type: string; size: number }): string | null {
  if (!VIDEO_EXTENSIONS[file.type]) return "Formato no compatible. Usa un video MP4, MOV o WebM.";
  if (file.size > MAX_VIDEO_MB * 1024 * 1024) return `El video pesa más de ${MAX_VIDEO_MB} MB. Recórtalo e inténtalo de nuevo.`;
  return null;
}

/** Reduce la foto a 1280 px de lado mayor en JPEG para que cargue rápido en el celular. */
async function compressImage(file: File): Promise<Blob> {
  const bitmap = await createImageBitmap(file).catch(() => null);
  if (!bitmap) throw new Error("No se pudo leer la foto. Prueba con una imagen JPG o PNG.");
  const scale = Math.min(1, MAX_IMAGE_SIDE / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(bitmap.width * scale);
  canvas.height = Math.round(bitmap.height * scale);
  canvas.getContext("2d")?.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/jpeg", 0.85));
  if (!blob) throw new Error("No se pudo procesar la foto.");
  return blob;
}

/** Sube el archivo a la carpeta del usuario y devuelve su URL pública. */
export async function uploadExerciseMedia(kind: "photo" | "video", exerciseId: string, file: File): Promise<string> {
  const supabase = createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) throw new Error("Tu sesión expiró. Vuelve a entrar e inténtalo de nuevo.");

  const body = kind === "photo" ? await compressImage(file) : file;
  const extension = kind === "photo" ? "jpg" : VIDEO_EXTENSIONS[file.type];
  const path = `${user.id}/${exerciseId}/${crypto.randomUUID()}.${extension}`;
  const bucket = supabase.storage.from(BUCKET);
  const { error } = await bucket.upload(path, body, { contentType: body.type, cacheControl: "31536000" });
  if (error) throw new Error("No se pudo subir el archivo. Revisa tu conexión e inténtalo de nuevo.");
  return bucket.getPublicUrl(path).data.publicUrl;
}
