import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { getAuthenticatedUser } from "@/lib/supabase/get-authenticated-user";

const NO_STORE = { "Cache-Control": "private, no-store" };

/** Revoca el enlace: la página pública deja de mostrar la rutina. */
export async function DELETE(request: Request, { params }: { params: Promise<{ id: string }> }) {
  if (request.headers.get("origin") !== new URL(request.url).origin) {
    return NextResponse.json({ error: "Origen no permitido" }, { status: 403, headers: NO_STORE });
  }
  const { id } = await params;
  const supabase = await createClient();
  if (!(await getAuthenticatedUser(supabase))) return NextResponse.json({ error: "No autenticado" }, { status: 401, headers: NO_STORE });
  const { data, error } = await supabase
    .from("routine_share_links")
    .update({ revoked_at: new Date().toISOString() })
    .eq("id", id)
    .is("revoked_at", null)
    .select("id")
    .maybeSingle();
  if (error) return NextResponse.json({ error: error.message }, { status: 500, headers: NO_STORE });
  if (!data) return NextResponse.json({ error: "Enlace no encontrado o ya revocado" }, { status: 404, headers: NO_STORE });
  return NextResponse.json({ ok: true }, { headers: NO_STORE });
}
