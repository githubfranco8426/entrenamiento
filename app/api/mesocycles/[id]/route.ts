import { NextResponse } from "next/server";
import { addDays, formatISO } from "date-fns";
import { createClient } from "@/lib/supabase/server";
import { getAuthenticatedUser } from "@/lib/supabase/get-authenticated-user";

export async function PATCH(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const supabase = await createClient();
  const user = await getAuthenticatedUser(supabase);
  if (!user) return NextResponse.json({ error: "No autenticado" }, { status: 401 });

  const body = await request.json().catch(() => ({}));
  if (!body.activate) {
    return NextResponse.json({ error: "Nada que actualizar" }, { status: 400 });
  }

  const { data: target, error: targetError } = await supabase
    .from("mesocycles")
    .select("id, status")
    .eq("id", id)
    .eq("user_id", user.id)
    .maybeSingle();
  if (targetError) return NextResponse.json({ error: targetError.message }, { status: 500 });
  if (!target) return NextResponse.json({ error: "No encontré ese bloque" }, { status: 404 });
  if (target.status === "completed") {
    return NextResponse.json({ error: "Ese bloque ya terminó" }, { status: 409 });
  }

  // Todo lo que se lee va antes de escribir, para no dejar cambios a medias si una lectura falla.
  const { data: weeks, error: weeksError } = await supabase
    .from("microcycles")
    .select("id, week_number, status")
    .eq("mesocycle_id", id)
    .eq("user_id", user.id)
    .order("week_number", { ascending: true });
  if (weeksError) return NextResponse.json({ error: weeksError.message }, { status: 500 });

  const { data: activeMesocycles, error: activeError } = await supabase
    .from("mesocycles")
    .select("id")
    .eq("user_id", user.id)
    .eq("status", "active");
  if (activeError) return NextResponse.json({ error: activeError.message }, { status: 500 });

  // Solo puede haber un bloque activo: se cierra el anterior junto con su semana en curso.
  const previousIds = (activeMesocycles ?? []).map((m) => m.id).filter((activeId) => activeId !== id);
  if (previousIds.length > 0) {
    const { error: closeWeekError } = await supabase
      .from("microcycles")
      .update({ status: "completed" })
      .in("mesocycle_id", previousIds)
      .eq("user_id", user.id)
      .eq("status", "active");
    if (closeWeekError) return NextResponse.json({ error: closeWeekError.message }, { status: 500 });
    const { error: closeError } = await supabase
      .from("mesocycles")
      .update({ status: "completed" })
      .in("id", previousIds)
      .eq("user_id", user.id);
    if (closeError) return NextResponse.json({ error: closeError.message }, { status: 500 });
  }

  const { data: mesocycle, error } = await supabase
    .from("mesocycles")
    .update({ status: "active" })
    .eq("id", id)
    .eq("user_id", user.id)
    .select()
    .single();
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });

  if (!(weeks ?? []).some((w) => w.status === "active")) {
    // Si el bloque ya tiene semanas planificadas (con sus rutinas), se usa la primera.
    const planned = (weeks ?? []).find((w) => w.status === "planned");
    const startDate = new Date();
    const { error: microError } = planned
      ? await supabase.from("microcycles").update({ status: "active" }).eq("id", planned.id).eq("user_id", user.id)
      : await supabase.from("microcycles").insert({
          user_id: user.id,
          mesocycle_id: id,
          week_number: 1,
          start_date: formatISO(startDate, { representation: "date" }),
          end_date: formatISO(addDays(startDate, 6), { representation: "date" }),
          status: "active",
        });
    if (microError) return NextResponse.json({ error: microError.message }, { status: 500 });
  }

  return NextResponse.json({ mesocycle });
}
