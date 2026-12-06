export const EXERCISE_MEDIA_BUCKET = "exercise-media";

/** Solo enlaces http(s): evita guardar `javascript:` u otros esquemas que luego se renderizan como href/src. */
export function isSafeMediaUrl(value: string): boolean {
  try {
    const url = new URL(value);
    return url.protocol === "https:" || url.protocol === "http:";
  } catch {
    return false;
  }
}

/** ID de YouTube desde watch?v=, youtu.be/, /shorts/, /embed/ o /live/. */
export function youtubeId(value: string): string | null {
  if (!isSafeMediaUrl(value)) return null;
  const url = new URL(value);
  const host = url.hostname.replace(/^www\.|^m\./, "");
  let id: string | null = null;
  if (host === "youtu.be") id = url.pathname.slice(1).split("/")[0];
  else if (host === "youtube.com" || host === "youtube-nocookie.com") {
    id = url.searchParams.get("v") ?? url.pathname.match(/^\/(?:shorts|embed|live)\/([^/?#]+)/)?.[1] ?? null;
  }
  return id && /^[A-Za-z0-9_-]{6,20}$/.test(id) ? id : null;
}

/** Archivo de video reproducible con <video> (subido a la app o enlace directo). */
export function isDirectVideo(value: string): boolean {
  if (!isSafeMediaUrl(value)) return false;
  const { pathname } = new URL(value);
  return /\.(mp4|mov|webm|m4v)$/i.test(pathname);
}

export type VideoEmbed =
  | { kind: "youtube"; id: string }
  | { kind: "file"; src: string }
  | { kind: "link"; href: string };

export function videoEmbed(value: string | null | undefined): VideoEmbed | null {
  if (!value || !isSafeMediaUrl(value)) return null;
  const id = youtubeId(value);
  if (id) return { kind: "youtube", id };
  if (isDirectVideo(value)) return { kind: "file", src: value };
  return { kind: "link", href: value };
}

/** Ruta dentro del bucket a partir de su URL pública, o null si no es de la app. */
export function storagePathFromPublicUrl(value: string | null | undefined): string | null {
  if (!value) return null;
  const marker = `/storage/v1/object/public/${EXERCISE_MEDIA_BUCKET}/`;
  const at = value.indexOf(marker);
  return at === -1 ? null : decodeURIComponent(value.slice(at + marker.length));
}
