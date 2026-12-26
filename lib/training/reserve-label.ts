/** RPE en palabras: cuántas repeticiones conviene dejar sin hacer (RIR). */
export function reserveLabel(rpe: number): string {
  const reserve = Math.max(0, Math.round((10 - rpe) * 10) / 10);
  if (reserve === 0) return "hasta el máximo";
  return `guarda ${String(reserve).replace(".", ",")} ${reserve === 1 ? "rep" : "reps"}`;
}
