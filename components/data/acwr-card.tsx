"use client";

import { BarChart, Bar, XAxis, ResponsiveContainer, ReferenceLine } from "recharts";
import { format } from "date-fns";
import { ACWR_ZONE_LABELS, MONOTONY_ZONE_LABELS, type AcwrZone, type MonotonyZone } from "@/lib/analytics/acwr";
import { cn } from "@/lib/utils";

const ZONE_STYLES: Record<AcwrZone, string> = {
  undertraining: "bg-secondary/15 text-secondary",
  optimo: "bg-primary/15 text-primary",
  precaucion: "bg-tertiary/15 text-tertiary",
  riesgo: "bg-destructive/15 text-destructive",
};

const ZONE_HINTS: Record<AcwrZone, string> = {
  undertraining: "Esta semana entrenaste menos que de costumbre. Es normal en una semana de descarga.",
  optimo: "Tu semana está en línea con lo que vienes haciendo.",
  precaucion: "Subiste bastante respecto a tus últimas semanas. Fíjate en cómo te recuperas.",
  riesgo: "Subiste mucho de golpe. Considera hacer menos series esta semana.",
};

export function AcwrCard({
  acuteLoad,
  chronicLoad,
  ratio,
  zone,
  dailyLoads,
  monotony,
  strain,
  monotonyZone,
}: {
  acuteLoad: number;
  chronicLoad: number;
  ratio: number | null;
  zone: AcwrZone | null;
  dailyLoads: { date: string; load: number }[];
  monotony?: number | null;
  strain?: number | null;
  monotonyZone?: MonotonyZone | null;
}) {
  const chartData = dailyLoads.map((d) => ({ ...d, label: format(new Date(d.date), "dd/MM") }));

  return (
    <div className="flex flex-col gap-4">
      {ratio == null || !zone ? (
        <p className="text-sm text-muted-foreground">
          Todavía no hay suficiente historial para comparar. Necesitas algunos días de entreno en las últimas 4
          semanas.
        </p>
      ) : (
        <div className="flex flex-col gap-1.5 rounded-lg bg-muted/60 p-3">
          <span className={cn("w-fit rounded-full px-2.5 py-1 text-sm font-semibold", ZONE_STYLES[zone])}>
            {ACWR_ZONE_LABELS[zone]}
          </span>
          <p className="text-sm text-muted-foreground">{ZONE_HINTS[zone]}</p>
        </div>
      )}

      <div className="h-32 w-full">
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={chartData} margin={{ top: 8, right: 8, left: -16, bottom: 0 }}>
            <XAxis dataKey="label" stroke="var(--muted-foreground)" fontSize={12} tickLine={false} axisLine={false} interval={3} />
            <ReferenceLine x={chartData[chartData.length - 7]?.label} stroke="var(--border)" strokeDasharray="3 3" />
            <Bar dataKey="load" radius={[2, 2, 0, 0]} fill="var(--chart-1)" />
          </BarChart>
        </ResponsiveContainer>
      </div>
      <p className="text-center text-xs text-muted-foreground">
        Kilos movidos por día en las últimas 4 semanas. La línea punteada marca los últimos 7 días.
      </p>

      {ratio != null && (
        <details className="rounded-lg border border-border px-3 text-sm">
          <summary className="flex min-h-11 cursor-pointer items-center font-medium">Ver detalle técnico</summary>
          <dl className="flex flex-col gap-2 pb-3 text-muted-foreground">
            <Detail label="Relación de carga (ACWR)" value={ratio.toFixed(2)} />
            <Detail label="Carga de 7 días (aguda)" value={Math.round(acuteLoad).toLocaleString("es")} />
            <Detail label="Carga habitual (crónica)" value={Math.round(chronicLoad).toLocaleString("es")} />
            {monotony != null && monotonyZone && (
              <Detail label="Monotonía de Foster" value={`${monotony.toFixed(2)} · ${MONOTONY_ZONE_LABELS[monotonyZone]}`} />
            )}
            {strain != null && <Detail label="Strain" value={strain.toLocaleString("es")} />}
          </dl>
        </details>
      )}
    </div>
  );
}

function Detail({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex items-baseline justify-between gap-3">
      <dt>{label}</dt>
      <dd className="text-right font-medium text-foreground">{value}</dd>
    </div>
  );
}
