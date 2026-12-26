export type VideoSource =
  | { kind: "file"; src: string }
  | { kind: "youtube"; src: string }
  | { kind: "external"; src: string };

const VIDEO_FILE = /\.(mp4|webm|mov|m4v)$/i;
const YOUTUBE_ID = /^[\w-]{11}$/;

function youtubeId(url: URL): string | null {
  const host = url.hostname.replace(/^(www|m)\./, "");
  const parts = url.pathname.split("/").filter(Boolean);
  let id: string | null | undefined = null;
  if (host === "youtu.be") id = parts[0];
  else if (host === "youtube.com" || host === "youtube-nocookie.com") {
    id = ["shorts", "embed", "live"].includes(parts[0]) ? parts[1] : url.searchParams.get("v");
  }
  return id && YOUTUBE_ID.test(id) ? id : null;
}

/** Solo links http(s): evita guardar `javascript:` u otros esquemas que luego se usan como href o src. */
export function isWebUrl(value: string): boolean {
  try {
    return ["https:", "http:"].includes(new URL(value).protocol);
  } catch {
    return false;
  }
}

/** Decide cómo reproducir un link de ejecución. Devuelve null si no es un link web válido. */
export function resolveVideoSource(raw: string | null | undefined): VideoSource | null {
  if (!raw || !isWebUrl(raw)) return null;
  const url = new URL(raw);

  const id = youtubeId(url);
  if (id) {
    return {
      kind: "youtube",
      src: `https://www.youtube-nocookie.com/embed/${id}?autoplay=1&mute=1&loop=1&playlist=${id}&playsinline=1&rel=0`,
    };
  }
  if (VIDEO_FILE.test(url.pathname)) return { kind: "file", src: url.href };
  return { kind: "external", src: url.href };
}
