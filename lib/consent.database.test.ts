import { PGlite } from "@electric-sql/pglite";
import { existsSync, readFileSync } from "node:fs";
import { beforeAll, afterAll, it, expect } from "vitest";

const coach = crypto.randomUUID(), athlete = crypto.randomUUID(), stranger = crypto.randomUUID();
const migration = "supabase/migrations/20261110120000_coach_consent.sql";
let db: PGlite;
beforeAll(async () => {
  db = new PGlite();
  await db.exec(`create schema auth; create table auth.users(id uuid primary key, email text);
    create role authenticated; create role anon; create role service_role bypassrls;
    create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
    grant usage on schema auth, public to authenticated, anon, service_role;
    alter default privileges in schema public grant all on tables to authenticated, anon, service_role;`);
  await db.exec(readFileSync("supabase/migrations/0004_coach_athlete_links.sql", "utf8"));
  if (existsSync(migration)) await db.exec(readFileSync(migration, "utf8"));
  await db.query("insert into auth.users(id) values ($1), ($2), ($3)", [coach, athlete, stranger]);
}, 30000);
afterAll(async () => { await db?.close(); });
async function role(id: string) {
  await db.exec("set local role authenticated");
  await db.query("select set_config('request.jwt.claim.sub',$1,true)", [id]);
}
async function denied(sql: string, params: unknown[] = []) {
  await db.exec("savepoint denied");
  try { await expect(db.query(sql, params)).rejects.toThrow(); }
  finally { await db.exec("rollback to savepoint denied"); }
}
it("requires athlete consent and prevents impersonation and reactivation after revocation", async () => {
  await db.exec("begin");
  try {
    await role(coach);
    await denied("insert into coach_athlete_links(coach_id,athlete_id,status,accepted_at) values ($1,$2,'active',now())", [coach, athlete]);
    await db.query("insert into coach_athlete_links(coach_id,athlete_id,status) values ($1,$2,'pending')", [coach, athlete]);
    expect((await db.query<{ allowed: boolean }>("select is_active_coach_of($1) allowed", [athlete])).rows[0].allowed).toBe(false);
    await denied("update coach_athlete_links set status='active',accepted_at=now() where coach_id=$1", [coach]);
    await denied("update coach_athlete_links set athlete_id=$1 where coach_id=$2", [stranger, coach]);
    await role(athlete);
    await denied("update coach_athlete_links set coach_id=$1 where athlete_id=$2", [stranger, athlete]);
    await db.query("update coach_athlete_links set status='active',accepted_at=now() where athlete_id=$1", [athlete]);
    await role(coach);
    expect((await db.query<{ allowed: boolean }>("select is_active_coach_of($1) allowed", [athlete])).rows[0].allowed).toBe(true);
    await role(athlete);
    await db.query("update coach_athlete_links set status='revoked' where athlete_id=$1", [athlete]);
    await denied("update coach_athlete_links set status='active',accepted_at=now() where athlete_id=$1", [athlete]);
    await role(coach);
    expect((await db.query<{ allowed: boolean }>("select is_active_coach_of($1) allowed", [athlete])).rows[0].allowed).toBe(false);
    await denied("update coach_athlete_links set status='active',accepted_at=now() where coach_id=$1", [coach]);
    await db.query("insert into coach_athlete_links(coach_id,athlete_id,status,invited_at) values ($1,$2,'pending',now()) on conflict(coach_id,athlete_id) do update set status=excluded.status,invited_at=excluded.invited_at", [coach, athlete]);
    await role(athlete);
    await db.query("update coach_athlete_links set status='active',accepted_at=now() where athlete_id=$1", [athlete]);
    await role(coach);
    expect((await db.query<{ allowed: boolean }>("select is_active_coach_of($1) allowed", [athlete])).rows[0].allowed).toBe(true);
  } finally { await db.exec("rollback"); }
});
