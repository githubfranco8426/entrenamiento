import { NextResponse } from "next/server";
import { isSafeMediaUrl } from "@/lib/media/video";
import { createClient } from "@/lib/supabase/server";
import { getAuthenticatedUser } from "@/lib/supabase/get-authenticated-user";

export async function GET(request: Request) {
  const supabase = await createClient();
  const { searchParams } = new URL(request.url);
  const search = searchParams.get("q");

  let query = supabase.from("exercises").select("*").order("name");
  if (search) query = query.ilike("name", `%${search}%`);

  const { data, error } = await query;
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ exercises: data });
}

export async function POST(request: Request) {
  const supabase = await createClient();
  const user = await getAuthenticatedUser(supabase);
  if (!user) return NextResponse.json({ error: "No autenticado" }, { status: 401 });

  const body = await request.json();
  const { name, muscleGroup, equipment, thumbnailUrl, videoUrl } = body as {
    name: string;
    muscleGroup?: string;
    equipment?: string;
    thumbnailUrl?: string;
    videoUrl?: string;
  };
  for (const url of [thumbnailUrl, videoUrl]) {
    if (url && !isSafeMediaUrl(url)) {
      return NextResponse.json({ error: "El enlace debe empezar con https://" }, { status: 400 });
    }
  }

  const { data, error } = await supabase
    .from("exercises")
    .insert({
      user_id: user.id,
      name,
      muscle_group: muscleGroup ?? null,
      equipment: equipment ?? null,
      thumbnail_url: thumbnailUrl ?? null,
      video_url: videoUrl ?? null,
      is_custom: true,
    })
    .select()
    .single();

  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ exercise: data }, { status: 201 });
}
