/**
 * Quita los códigos internos del plan ("M3 · S3 · ") para proponer un título
 * que el cliente entienda: "M3 · S3 · Día A — Empuje" → "Día A — Empuje".
 */
export function suggestClientTitle(title: string): string {
  const clean = title.replace(/^\s*(?:[MS]\d+\s*[·\-|]\s*)+/i, "").trim();
  return clean || title.trim();
}
