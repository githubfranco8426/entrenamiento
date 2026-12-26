import Link from "next/link";
import { AlertTriangleIcon, ArrowRightIcon } from "lucide-react";
import { cn } from "@/lib/utils";

const ZONE_COPY = {
  precaucion: {
    bar: "bg-tertiary",
    text: "text-tertiary",
    title: "Semana más pesada que lo habitual",
    message:
      "Tu carga de esta semana está bastante por encima de tu promedio. Presta atención a señales de fatiga antes de seguir subiendo peso.",
  },
  riesgo: {
    bar: "bg-destructive",
    text: "text-destructive",
    title: "Semana mucho más pesada que lo habitual",
    message:
      "Estás haciendo mucho más que en las últimas semanas, y eso puede aumentar el riesgo de lesión. Considera hacer menos series o adelantar la semana de descarga.",
  },
} as const;

export function AcwrAlert({ zone }: { zone: "precaucion" | "riesgo" }) {
  const copy = ZONE_COPY[zone];
  return (
    <Link
      href="/data"
      className="relative flex items-center gap-3 overflow-hidden rounded-lg border border-border bg-card p-4 hover:bg-muted/40"
    >
      <div className={cn("absolute inset-y-0 left-0 w-1", copy.bar)} />
      <AlertTriangleIcon className={cn("size-5 shrink-0", copy.text)} />
      <div className="min-w-0 flex-1">
        <p className={cn("font-heading text-sm font-bold", copy.text)}>
          {copy.title}
        </p>
        <p className="mt-0.5 text-sm text-muted-foreground">{copy.message}</p>
      </div>
      <ArrowRightIcon className="size-4 shrink-0 text-muted-foreground" />
    </Link>
  );
}
