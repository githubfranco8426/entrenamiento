import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/types/database";

type Mesocycle = Database["public"]["Tables"]["mesocycles"]["Row"];
type CurrentMesocycle = Pick<Mesocycle, "macrocycle_id" | "order_index" | "user_id">;

/** Próximo bloque planificado dentro del mismo plan (macrociclo). */
export async function findNextInSamePlan(
  supabase: SupabaseClient<Database>,
  current: CurrentMesocycle,
): Promise<Mesocycle | null> {
  const { data, error } = await supabase
    .from("mesocycles")
    .select("*")
    .eq("user_id", current.user_id)
    .eq("macrocycle_id", current.macrocycle_id)
    .eq("status", "planned")
    .gt("order_index", current.order_index)
    .order("order_index", { ascending: true })
    .limit(1)
    .maybeSingle();
  if (error) throw new Error(`No se pudo buscar el próximo bloque: ${error.message}`);
  return data;
}

/**
 * Próximo bloque planificado: primero en el mismo plan y, si ya no quedan, el primero del plan
 * siguiente por fecha (p. ej. de "Sep-Dic 2026" a "Hipertrofia 2027"). Se filtra por usuario
 * porque el cron usa el service role, que no pasa por RLS.
 */
export async function findNextMesocycle(
  supabase: SupabaseClient<Database>,
  current: CurrentMesocycle,
): Promise<Mesocycle | null> {
  const samePlan = await findNextInSamePlan(supabase, current);
  if (samePlan) return samePlan;

  const { data: currentPlan, error: planError } = await supabase
    .from("macrocycles")
    .select("start_date")
    .eq("id", current.macrocycle_id)
    .maybeSingle();
  if (planError) throw new Error(`No se pudo leer el plan actual: ${planError.message}`);
  if (!currentPlan) return null;

  const { data: laterPlans, error: laterError } = await supabase
    .from("macrocycles")
    .select("id")
    .eq("user_id", current.user_id)
    .gt("start_date", currentPlan.start_date)
    .order("start_date", { ascending: true });
  if (laterError) throw new Error(`No se pudieron leer los planes siguientes: ${laterError.message}`);

  for (const plan of laterPlans ?? []) {
    const next = await findNextInSamePlan(supabase, { ...current, macrocycle_id: plan.id, order_index: -1 });
    if (next) return next;
  }
  return null;
}
