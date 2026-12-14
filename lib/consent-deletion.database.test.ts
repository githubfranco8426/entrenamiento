import { PGlite } from '@electric-sql/pglite';
import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';

it.each(['coach', 'athlete'])('account deletion removes links and identifying consent evidence for %s', async (which) => {
  const db = new PGlite();
  const coach = crypto.randomUUID(), athlete = crypto.randomUUID(), other = crypto.randomUUID();
  try {
    await db.exec(`create schema auth; create table auth.users(id uuid primary key, email text);
      create role authenticated; create role anon; create role service_role bypassrls;
      create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
      grant usage on schema auth, public to authenticated, anon, service_role;
      alter default privileges in schema public grant all on tables to authenticated, anon, service_role;`);
    await db.exec(readFileSync('supabase/migrations/0004_coach_athlete_links.sql', 'utf8'));
    await db.query("insert into auth.users values ($1,'coach@example.com'),($2,'athlete@example.com'),($3,'other@example.com')", [coach, athlete, other]);
    await db.query("insert into coach_athlete_links(coach_id,athlete_id,status,coach_email,athlete_email) values ($1,$2,'active','coach@example.com','athlete@example.com'),($3,$2,'pending','other@example.com','athlete@example.com')", [coach,athlete,other]);
    await db.exec(readFileSync('supabase/migrations/20261110120000_coach_consent.sql', 'utf8'));
    const deleted = which === 'coach' ? coach : athlete;
    const email = `${which}@example.com`;
    await db.query('delete from auth.users where id=$1', [deleted]);
    const links = await db.query('select * from coach_athlete_links where coach_id=$1 or athlete_id=$1', [deleted]);
    expect(links.rows).toHaveLength(0);
    const audit = await db.query('select * from coach_consent_audit where coach_id=$1 or athlete_id=$1 or actor_id=$1 or coach_email=$2 or athlete_email=$2', [deleted,email]);
    expect(audit.rows).toHaveLength(0);
    if (which === 'coach') expect((await db.query('select * from coach_consent_audit')).rows.length).toBeGreaterThan(0);
  } finally { await db.close(); }
}, 30000);
