import { PGlite } from "@electric-sql/pglite";
import { readFileSync } from "node:fs";
import { expect, it } from "vitest";

it("repairs historical invitations and preserves acceptance evidence while requiring fresh consent", async () => {
  const db = new PGlite();
  const coach = crypto.randomUUID(), a = crypto.randomUUID(), b = crypto.randomUUID(), c = crypto.randomUUID();
  try {
    await db.exec(`create schema auth; create table auth.users(id uuid primary key, email text);
      create role authenticated; create role anon; create role service_role bypassrls;
      create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
      grant usage on schema auth, public to authenticated, anon, service_role;
      alter default privileges in schema public grant all on tables to authenticated, anon, service_role;`);
    await db.exec(readFileSync("supabase/migrations/0004_coach_athlete_links.sql", "utf8"));
    await db.query("insert into auth.users values ($1,'real@example.com'),($2,'a@example.com'),($3,'b@example.com'),($4,'c@example.com')", [coach,a,b,c]);
    await db.query("insert into coach_athlete_links(coach_id,athlete_id,status,coach_email,accepted_at) values ($1,$2,'active','fake@example.com','2020-01-01T00:00:00Z'),($1,$3,'pending','fake@example.com',null)", [coach,a,b]);
    await db.exec(readFileSync("supabase/migrations/20261110120000_coach_consent.sql", "utf8"));
    const rows = await db.query<{ athlete_id:string; status:string; coach_email:string; accepted_at:Date|null }>("select athlete_id,status,coach_email,accepted_at from coach_athlete_links order by athlete_id");
    const active = rows.rows.find(x => x.athlete_id === a)!;
    const pending = rows.rows.find(x => x.athlete_id === b)!;
    expect(active.status).toBe("revoked");
    expect(new Date(active.accepted_at!).toISOString()).toBe("2020-01-01T00:00:00.000Z");
    expect(pending.coach_email).toBe("real@example.com");
    await db.exec("begin; set local role authenticated");
    await db.query("select set_config('request.jwt.claim.sub',$1,true)",[coach]);
    await db.query("insert into coach_athlete_links(coach_id,athlete_id,status,coach_email) values ($1,$2,'pending','fake@example.com')", [coach,c]);
    const fresh = await db.query<{coach_email:string}>("select coach_email from coach_athlete_links where athlete_id=$1",[c]);
    expect(fresh.rows[0].coach_email).toBe("real@example.com");
    await db.query("update coach_athlete_links set coach_email='fake@example.com' where athlete_id=$1",[b]);
    const updated = await db.query<{coach_email:string}>("select coach_email from coach_athlete_links where athlete_id=$1",[b]);
    expect(updated.rows[0].coach_email).toBe("real@example.com");
    await db.query("update coach_athlete_links set status='pending' where athlete_id=$1",[a]);
    await db.query("select set_config('request.jwt.claim.sub',$1,true)",[a]);
    await db.query("update coach_athlete_links set status='active' where athlete_id=$1",[a]);
    const accepted = await db.query<{accepted_at:Date}>("select accepted_at from coach_athlete_links where athlete_id=$1",[a]);
    expect(new Date(accepted.rows[0].accepted_at).getTime()).toBeGreaterThan(new Date('2020-01-01').getTime());
    await db.query("update coach_athlete_links set status='revoked' where athlete_id=$1",[a]);
    const revoked = await db.query<{accepted_at:Date}>("select accepted_at from coach_athlete_links where athlete_id=$1",[a]);
    expect(revoked.rows[0].accepted_at).toEqual(accepted.rows[0].accepted_at);
    await db.exec("rollback");
  } finally { await db.close(); }
}, 30000);
