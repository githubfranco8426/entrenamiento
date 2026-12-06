import { NextResponse } from "next/server";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { getAuthenticatedUser } from "@/lib/supabase/get-authenticated-user";
import { buildRoutineSnapshot, createShareToken } from "@/lib/sharing/routine-snapshot";

const BodySchema = z.object({
  clientName: z.string().trim().max(120).optional(),
  title: z.string().trim().max(120).optional(),
  message: z.string().trim().max(1000).optional(),
});

const NO_STORE = { "Cache-Control": "private, no-store" };

export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const supabase = await createClient();
  if (!(await getAuthenticatedUser(supabase))) return NextResponse.json({ error: "No autenticado" }, { status: 401, headers: NO_STORE });
  const { data, error } = await supabase
    .from("routine_share_links")
    .select("id, token, client_name, title:snapshot->>title, view_count, last_viewed_at, revoked_at, created_at")
    .eq("routine_id", id)
    .order("created_at", { ascending: false });
  if (error) return NextResponse.json({ error: error.message }, { status: 500, headers: NO_STORE });
  return NextResponse.json({ links: data }, { headers: NO_STORE });
}

export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  if (request.headers.get("origin") !== new URL(request.url).origin) {
    return NextResponse.json({ error: "Origen no permitido" }, { status: 403, headers: NO_STORE });
  }
  const { id } = await params;
  const parsed = BodySchema.safeParse(await request.json().catch(() => ({})));
  if (!parsed.success) return NextResponse.json({ error: "Datos inválidos" }, { status: 400, headers: NO_STORE });

  const supabase = await createClient();
  const user = await getAuthenticatedUser(supabase);
  if (!user) return NextResponse.json({ error: "No autenticado" }, { status: 401, headers: NO_STORE });

  // RLS limita la lectura a rutinas del usuario: una rutina ajena da 404.
  const { data: routine, error } = await supabase
    .from("routines")
    .select("title, day_label, routine_exercises(order_index, notes, exercises(name, muscle_group, equipment, thumbnail_url, video_url, cues), target_sets(set_index, target_reps_min, target_reps_max, target_rpe, target_weight_kg, rest_seconds))")
    .eq("id", id)
    .maybeSingle();
  if (error || !routine) return NextResponse.json({ error: "Rutina no encontrada" }, { status: 404, headers: NO_STORE });

  const snapshot = buildRoutineSnapshot(routine, parsed.data.title);
  if (!snapshot.exercises.length) {
    return NextResponse.json({ error: "La rutina no tiene ejercicios para compartir" }, { status: 400, headers: NO_STORE });
  }

  const { data: link, error: insertError } = await supabase
    .from("routine_share_links")
    .insert({
      owner_id: user.id,
      routine_id: id,
      token: createShareToken(),
      client_name: parsed.data.clientName || null,
      message: parsed.data.message || null,
      snapshot,
    })
    .select("id, token, client_name, title:snapshot->>title, view_count, last_viewed_at, revoked_at, created_at")
    .single();
  if (insertError) return NextResponse.json({ error: insertError.message }, { status: 500, headers: NO_STORE });
  return NextResponse.json({ link }, { status: 201, headers: NO_STORE });
}
