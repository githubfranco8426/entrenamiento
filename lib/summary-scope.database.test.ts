import { PGlite } from "@electric-sql/pglite";
import { existsSync, readFileSync } from "node:fs";
import { it, expect } from "vitest";

it("limits coach summary to its explicit fields even after schema additions", async () => {
  const db = new PGlite();
  try {
    await db.exec(`create role anon; create role authenticated;
      create function is_active_coach_of(uuid) returns boolean language sql as $$ select current_setting('test.allowed', true) = 'yes' $$;
      create table routines(id uuid, user_id uuid, title text, day_label text);
      create table workouts(id uuid, user_id uuid, routine_id uuid, started_at timestamptz, ended_at timestamptz);
      create table set_logs(user_id uuid, completed_at timestamptz);
      create table readiness_logs(user_id uuid, log_date date, energy_level integer, sleep_hours numeric, muscle_soreness integer, notes text, future_secret text);
      create table body_metrics(user_id uuid, log_date date, weight_kg numeric, notes text, future_secret text);`);
    await db.exec(readFileSync("supabase/migrations/0005_get_athlete_summary_rpc.sql", "utf8"));
    const migration = "supabase/migrations/20261110130000_coach_summary_scope.sql";
    if (existsSync(migration)) await db.exec(readFileSync(migration, "utf8"));
    const athlete = crypto.randomUUID();
    await db.query("insert into readiness_logs values ($1,'2026-01-01',4,7,2,'private','future')", [athlete]);
    await db.query("insert into body_metrics values ($1,'2026-01-01',80,'private','future')", [athlete]);
    await expect(db.query("select get_athlete_summary($1)", [athlete])).rejects.toThrow("No autorizado");
    await db.exec("set test.allowed = 'yes'");
    const empty = (await db.query<{ summary: Record<string, unknown> }>("select get_athlete_summary($1) summary", [crypto.randomUUID()])).rows[0].summary;
    expect(empty).toEqual({ recentWorkouts: [], latestReadiness: null, latestBodyMetric: null, routineCount: 0, weekSetCount: 0 });
    const row = (await db.query<{ summary: Record<string, unknown> }>("select get_athlete_summary($1) summary", [athlete])).rows[0].summary;
    expect(row.latestReadiness).toEqual({ log_date: "2026-01-01", energy_level: 4, sleep_hours: 7, muscle_soreness: 2 });
    expect(row.latestBodyMetric).toEqual({ log_date: "2026-01-01", weight_kg: 80 });
    await db.exec("set test.allowed = 'no'");
    await expect(db.query("select get_athlete_summary($1)", [athlete])).rejects.toThrow("No autorizado");
  } finally { await db.close(); }
}, 30000);
