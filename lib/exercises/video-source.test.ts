import { describe, expect, it } from "vitest";
import { resolveVideoSource } from "./video-source";

describe("resolveVideoSource", () => {
  it("reproduce archivos de video dentro de la app, incluso con parámetros", () => {
    expect(resolveVideoSource("https://x.supabase.co/a/press.mp4?v=2")).toEqual({
      kind: "file",
      src: "https://x.supabase.co/a/press.mp4?v=2",
    });
  });

  it.each([
    "https://www.youtube.com/watch?v=abcdefghijk&t=10",
    "https://m.youtube.com/watch?v=abcdefghijk",
    "https://youtu.be/abcdefghijk?si=x",
    "https://youtube.com/shorts/abcdefghijk",
  ])("inserta YouTube: %s", (url) => {
    const source = resolveVideoSource(url);
    expect(source?.kind).toBe("youtube");
    expect(source?.src).toContain("/embed/abcdefghijk?");
  });

  it("deja como link externo lo que no se puede insertar", () => {
    expect(resolveVideoSource("https://www.instagram.com/reel/abc/")?.kind).toBe("external");
    expect(resolveVideoSource("https://youtube.com/@canal")?.kind).toBe("external");
    expect(resolveVideoSource("https://youtube.com.falso.cl/watch?v=abcdefghijk")?.kind).toBe("external");
  });

  it("descarta valores vacíos o peligrosos", () => {
    expect(resolveVideoSource(null)).toBeNull();
    expect(resolveVideoSource("no es un link")).toBeNull();
    expect(resolveVideoSource("javascript:alert(1)")).toBeNull();
  });
});
