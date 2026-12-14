import { PGlite } from "@electric-sql/pglite";
import { readFileSync } from "node:fs";
import { afterAll, beforeAll, expect, it } from "vitest";

let db: PGlite;
const user = crypto.randomUUID(), macro = crypto.randomUUID(), meso = crypto.randomUUID();
const micro = crypto.randomUUID(), routine = crypto.randomUUID(), exercise = crypto.randomUUID();
const routineExercise = crypto.randomUUID(), target = crypto.randomUUID(), workout = crypto.randomUUID();
beforeAll(async () => {
  db = new PGlite();
  await db.exec(`create schema auth; create table auth.users(id uuid primary key);
    create role authenticated; create role anon;
    create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
    grant usage on schema auth, public to authenticated;
    alter default privileges in schema public grant all on tables to authenticated;`);
  await db.exec(readFileSync("supabase/migrations/0001_initial_schema.sql", "utf8"));
  await db.exec(readFileSync("supabase/migrations/20261019141631_reliable_workout_sync.sql", "utf8"));
  await db.query("insert into auth.users(id) values ($1)", [user]);
  await db.query("insert into macrocycles(id,user_id,name,start_date) values ($1,$2,'m',current_date)", [macro,user]);
  await db.query("insert into mesocycles(id,user_id,macrocycle_id,name,phase,order_index,planned_weeks,status) values ($1,$2,$3,'m','acumulacion',1,4,'active')", [meso,user,macro]);
  await db.query("insert into microcycles(id,user_id,mesocycle_id,week_number,start_date,end_date,status) values ($1,$2,$3,1,current_date,current_date,'active')", [micro,user,meso]);
  await db.query("insert into routines(id,user_id,title) values ($1,$2,'A')", [routine,user]);
  await db.query("insert into exercises(id,user_id,name) values ($1,$2,'press')", [exercise,user]);
  await db.query("insert into routine_exercises(id,user_id,routine_id,exercise_id,order_index) values ($1,$2,$3,$4,0)", [routineExercise,user,routine,exercise]);
  await db.query("insert into target_sets(id,user_id,routine_exercise_id,set_index) values ($1,$2,$3,0)", [target,user,routineExercise]);
  await db.query("insert into workouts(id,user_id,routine_id) values ($1,$2,$3)", [workout,user,routine]);
  await db.exec("set role authenticated");
  await db.query("select set_config('request.jwt.claim.sub',$1,false)", [user]);
}, 30000);
afterAll(async () => { await db?.close(); });

it("demonstrates that independent writes leave a completed microcycle after a later failed write", async () => {
  await db.query("update microcycles set status='completed' where id=$1", [micro]);
  await expect(db.query("update target_sets set target_rpe=11 where id=$1", [target])).rejects.toThrow();
  const result = await db.query<{ status: string }>("select status from microcycles where id=$1", [micro]);
  expect(result.rows[0].status).toBe("completed");
});

it("demonstrates that deleting a target breaks a queued offline log", async () => {
  await db.query("delete from target_sets where id=$1", [target]);
  const operation = { id: crypto.randomUUID(), expectedRevision: 0, action: {
    kind: "log", setId: crypto.randomUUID(), exerciseId: exercise, routineExerciseId: routineExercise,
    targetSetId: target, setIndex: 0, completedAt: new Date().toISOString(), weightKg: 50, reps: 8, rpeActual: 7,
  }};
  await expect(db.query("select sync_workout($1,$2::jsonb)", [workout, JSON.stringify(operation)])).rejects.toThrow("Objetivo fuera del ejercicio");
});
