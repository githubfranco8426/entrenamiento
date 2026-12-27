import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import { cn } from "@/lib/utils";
import { Card, CardHeader, CardTitle, CardDescription, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Separator } from "@/components/ui/separator";
import { MacrocycleForm } from "@/components/program/macrocycle-form";
import { MesocycleForm } from "@/components/program/mesocycle-form";
import { ActivateMesocycleButton } from "@/components/program/activate-mesocycle-button";
import { advanceMicrocycle, applyWeekFiveDeload } from "./actions";

const PHASE_LABELS: Record<string, string> = {
  acumulacion: "Acumulación",
  intensificacion: "Intensificación",
  deload: "Descarga",
  realizacion: "Realización",
};

const STATUS_LABELS: Record<string, string> = { active: "En curso", planned: "Pendiente", completed: "Terminado" };

const STATUS_VARIANT: Record<string, "default" | "secondary" | "outline"> = {
  active: "default",
  planned: "outline",
  completed: "outline",
};

export default async function ProgramPage() {
  const supabase = await createClient();
  const { data: macrocycles } = await supabase
    .from("macrocycles")
    .select("*, mesocycles(*, microcycles(*))")
    .order("start_date", { ascending: false });

  return (
    <div className="flex flex-col gap-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="font-heading text-2xl font-extrabold">Plan de entrenamiento</h1>
          <p className="text-sm text-muted-foreground">Tus bloques de entrenamiento y en qué semana vas.</p>
        </div>
        <MacrocycleForm />
      </div>

      {(macrocycles ?? []).length === 0 && (
        <p className="text-sm text-muted-foreground">
          Todavía no tienes un plan. Crea el primero para que la app pueda proponerte las próximas semanas.
        </p>
      )}

      {(macrocycles ?? []).map((macro) => {
        const mesocycles = [...(macro.mesocycles ?? [])].sort((a, b) => a.order_index - b.order_index);
        return (
          <Card key={macro.id}>
            <CardHeader>
              <CardTitle>{macro.name}</CardTitle>
              {macro.goal && <CardDescription>{macro.goal}</CardDescription>}
            </CardHeader>
            <CardContent className="flex flex-col gap-3">
              {mesocycles.length === 0 && (
                <p className="text-sm text-muted-foreground">Este plan todavía no tiene bloques.</p>
              )}
              {mesocycles.map((meso, i) => {
                const activeMicro = (meso.microcycles ?? []).find((m) => m.status === "active");
                const weekNumber = activeMicro?.week_number ?? 0;
                const progressPct = Math.min(100, (weekNumber / meso.planned_weeks) * 100);
                const isActive = meso.status === "active";
                return (
                  <div key={meso.id}>
                    {i > 0 && <Separator className="my-3" />}
                    <div
                      className={cn(
                        "flex flex-col gap-2 rounded-lg p-3",
                        isActive && "bg-accent/40 ring-1 ring-primary/30",
                      )}
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div>
                          <p className="font-mono text-xs text-secondary">
                            {PHASE_LABELS[meso.phase] ?? meso.phase}
                            {activeMicro?.is_deload && " · Descarga"}
                          </p>
                          <p className="text-sm font-medium">{meso.name}</p>
                        </div>
                        <div className="flex items-center gap-2">
                          <Badge variant={STATUS_VARIANT[meso.status] ?? "outline"}>{STATUS_LABELS[meso.status] ?? meso.status}</Badge>
                          {meso.status === "planned" && <ActivateMesocycleButton mesocycleId={meso.id} />}
                          {isActive && activeMicro && (
                            <div className="flex items-center gap-2">
                              {activeMicro.week_number === 5 && !activeMicro.is_deload && (
                                <form action={applyWeekFiveDeload}>
                                  <input type="hidden" name="mesocycleId" value={meso.id} />
                                  <Button type="submit" size="sm" variant="secondary">
                                    Hacer esta semana más suave
                                  </Button>
                                </form>
                              )}
                              <form action={advanceMicrocycle}>
                                <input type="hidden" name="mesocycleId" value={meso.id} />
                                <Button type="submit" size="sm" variant="outline" disabled={activeMicro.week_number >= meso.planned_weeks}>
                                  {activeMicro.week_number >= meso.planned_weeks
                                    ? "Última semana"
                                    : `Pasar a semana ${activeMicro.week_number + 1}`}
                                </Button>
                              </form>
                            </div>
                          )}
                        </div>
                      </div>
                      {isActive && (
                        <div className="flex flex-col gap-1">
                          <div className="flex items-center justify-between font-mono text-xs text-muted-foreground">
                            <span>Semana {weekNumber} de {meso.planned_weeks}</span>
                            <span>{Math.round(progressPct)}%</span>
                          </div>
                          <div className="h-1.5 w-full overflow-hidden rounded-full bg-muted">
                            <div
                              className="h-full rounded-full bg-primary"
                              style={{ width: `${Math.max(4, progressPct)}%` }}
                            />
                          </div>
                        </div>
                      )}
                      {isActive && <div className="flex flex-wrap gap-2">{[...(meso.microcycles ?? [])].sort((a,b) => a.week_number-b.week_number).map((w) => <Link className="text-xs underline underline-offset-2" key={w.id} href={`/routines?week=${w.id}`}>Ver semana {w.week_number}{w.is_deload ? " · descarga" : ""}</Link>)}</div>}
                      {!isActive && (
                        <p className="font-mono text-xs text-muted-foreground">
                          {meso.planned_weeks} semanas
                        </p>
                      )}
                    </div>
                  </div>
                );
              })}
              <div className="flex justify-end pt-1">
                <MesocycleForm macrocycleId={macro.id} nextOrderIndex={mesocycles.length} />
              </div>
            </CardContent>
          </Card>
        );
      })}
    </div>
  );
}
