import type { AcwrZone } from "@/lib/analytics/acwr";

const LOAD_WORDS: Record<AcwrZone, string> = { undertraining: "Suave", optimo: "Bien", precaucion: "Alta", riesgo: "Muy alta" };

export function DaySummaryRings({ energyLevel, trainedDays, totalDays, acwrZone }: {
  energyLevel: number | null;
  trainedDays: number;
  totalDays: number;
    acwrZone: AcwrZone | null;
}) {
  const metrics = [
    { label: "Energía", value: energyLevel ?? "—", unit: "/ 5", detail: "Cómo llegas hoy" },
    { label: "Esta semana", value: trainedDays, unit: `/ ${totalDays}`, detail: "Días entrenados" },
    { label: "Carga", value: acwrZone ? LOAD_WORDS[acwrZone] : "—", unit: "", detail: "Según tus últimas 4 semanas" },
  ];
  return (
    <section aria-label="Resumen de actividad" className="rounded-lg border border-border bg-card p-4 shadow-(--shadow-panel)">
      <p className="mb-3 text-xs font-semibold text-muted-foreground">Tu semana</p>
      <div className="grid grid-cols-3 gap-2 sm:gap-3">
        {metrics.map((m) => <div key={m.label} className="min-w-0 rounded-md bg-muted p-2.5 sm:p-3">
          <p className="text-xs font-medium text-secondary">{m.label}</p>
          <p className="my-2 flex flex-wrap items-baseline gap-1 text-xl font-semibold text-foreground">{m.value}<span className="text-xs font-normal text-muted-foreground">{m.unit}</span></p>
          <p className="text-xs leading-relaxed text-muted-foreground">{m.detail}</p>
        </div>)}
      </div>
    </section>
  );
}
