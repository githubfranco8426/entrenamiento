/**
 * "M3 · S2 · Día A — Empuje" → "M3 · S3 · Día A — Empuje" (o "M4 · S1 · …" al cambiar de mesociclo).
 * Los títulos sin ese prefijo se mantienen tal cual.
 */
export function titleForWeek(title: string, weekNumber: number, newMesocycle: boolean): string {
  const match = title.match(/^M(\d+) · S\d+ · (.*)$/);
  if (!match) return title;
  const meso = Number(match[1]) + (newMesocycle ? 1 : 0);
  return `M${meso} · S${weekNumber} · ${match[2]}`;
}
