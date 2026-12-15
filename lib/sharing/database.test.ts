import { PGlite } from "@electric-sql/pglite";
import { readFileSync } from "node:fs";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

let db: PGlite;
const owner = crypto.randomUUID(), other = crypto.randomUUID();
let routineId = "";
const token = "a".repeat(43);

beforeAll(async () => {
  db = new PGlite();
  await db.exec(`create schema auth; create table auth.users(id uuid primary key); create role authenticated; create role anon; create role service_role bypassrls;
    create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid $$;
    grant usage on schema auth,public to authenticated,anon; alter default privileges in schema public grant all on tables to authenticated, anon;`);
  await db.exec(readFileSync("supabase/migrations/0001_initial_schema.sql", "utf8"));
  await db.exec(readFileSync("supabase/migrations/20261206120000_routine_share_links.sql", "utf8"));
  await db.query("insert into auth.users values($1),($2)", [owner, other]);
  routineId = (await db.query<{ id: string }>("insert into routines(user_id,title) values($1,'Día A') returning id", [owner])).rows[0].id;
  await db.query("insert into routine_share_links(owner_id,routine_id,token,snapshot) values($1,$2,$3,'{}')", [owner, routineId, token]);
}, 30000);
afterAll(async () => { await db?.close(); });

async function as(role: "authenticated" | "anon", user: string | null, fn: () => Promise<void>) {
  await db.exec("begin");
  try {
    await db.exec(`set local role ${role}`);
    await db.query("select set_config('request.jwt.claim.sub',$1,true)", [user ?? ""]);
    await fn();
  } finally { await db.exec("rollback"); }
}

describe("routine share links", () => {
  it("lets only the owner see and revoke a link", () => as("authenticated", other, async () => {
    expect((await db.query("select * from routine_share_links")).rows).toHaveLength(0);
    const updated = await db.query("update routine_share_links set revoked_at=now() returning id");
    expect(updated.rows).toHaveLength(0);
  }));

  it("blocks anonymous access, so public reads must go through the server", () => as("anon", null, async () => {
    await expect(db.query("select * from routine_share_links")).rejects.toThrow();
  }));

  it("rejects links created for another owner or with short tokens", () => as("authenticated", other, async () => {
    await db.exec("savepoint a");
    await expect(db.query("insert into routine_share_links(owner_id,token,snapshot) values($1,$2,'{}')", [owner, "b".repeat(43)])).rejects.toThrow();
    await db.exec("rollback to savepoint a");
    await expect(db.query("insert into routine_share_links(owner_id,token,snapshot) values($1,'short','{}')", [other])).rejects.toThrow();
  }));

  it("serves the snapshot by token to anonymous visitors without exposing ownership", () => as("anon", null, async () => {
    const res = (await db.query<{ r: Record<string, unknown> | null }>("select get_shared_routine($1) as r", [token])).rows[0].r;
    expect(res).toMatchObject({ snapshot: {} });
    expect(res).not.toHaveProperty("owner_id");
    expect(res).not.toHaveProperty("routine_id");
    expect((await db.query<{ r: unknown }>("select get_shared_routine($1) as r", ["z".repeat(43)])).rows[0].r).toBeNull();
  }));

  it("counts real opens, skips previews and stops serving revoked links", async () => {
    await db.query("select get_shared_routine($1, false)", [token]);
    await db.query("select get_shared_routine($1)", [token]);
    expect((await db.query<{ view_count: number }>("select view_count from routine_share_links where token=$1", [token])).rows[0].view_count).toBe(1);
    await db.query("update routine_share_links set revoked_at=now() where token=$1", [token]);
    expect((await db.query<{ r: unknown }>("select get_shared_routine($1) as r", [token])).rows[0].r).toBeNull();
    await db.query("update routine_share_links set revoked_at=null where token=$1", [token]);
  });

  it("keeps the delivered snapshot when the source routine is deleted", async () => {
    await db.query("delete from routines where id=$1", [routineId]);
    const rows = (await db.query<{ routine_id: string | null }>("select routine_id from routine_share_links where token=$1", [token])).rows;
    expect(rows).toHaveLength(1);
    expect(rows[0].routine_id).toBeNull();
  });
});
