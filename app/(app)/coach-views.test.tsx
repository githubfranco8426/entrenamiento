import { describe, it, expect, vi } from "vitest";
import { CoachRequests } from "@/components/coach/coach-requests";
import { RevokeLinkButton } from "@/components/coach/coach-link-actions";
const state = vi.hoisted(() => ({ user: { id: "me", email: "me@example.test" } as {id:string;email:string}|null }));
vi.mock("@/lib/supabase/get-authenticated-user", () => ({ getAuthenticatedUser: async () => state.user }));
vi.mock("@/lib/supabase/admin", () => ({ createAdminClient: () => ({storage:{from:()=>({createSignedUrl:async()=>({data:null})})}}) }));
const links = [
 {id:"incoming-pending", coach_id:"other", athlete_id:"me", coach_email:"coach@example.test", athlete_email:"me@example.test", status:"pending"},
 {id:"outgoing-pending", coach_id:"me", athlete_id:"other", coach_email:"me@example.test", athlete_email:"athlete@example.test", status:"pending"},
 {id:"incoming-active", coach_id:"other", athlete_id:"me", coach_email:"coach@example.test", athlete_email:"me@example.test", status:"active"},
 {id:"outgoing-active", coach_id:"me", athlete_id:"other", coach_email:"me@example.test", athlete_email:"athlete@example.test", status:"active"},
];
vi.mock("@/lib/supabase/server", () => ({createClient: async () => ({from: (table:string) => {
 let rows = table === "coach_athlete_links" ? [...links] : [];
 const q = {select:()=>q, eq:(k:string,v:string)=>{rows=rows.filter((r)=>r[k as keyof typeof r]===v);return q},not:()=>q,order:()=>q,limit:()=>q,maybeSingle:()=>Promise.resolve({data:null}),then:(resolve:(value:unknown)=>void)=>Promise.resolve({data:rows}).then(resolve)}; return q;
}})}));
import SettingsPage from "./settings/page";
import CoachPage from "./coach/page";
type ElementNode = { type?: unknown; props: { children?: unknown; linkId?: string; links: {id:string}[] } };
function nodes(node: unknown): ElementNode[] { if (Array.isArray(node)) return node.flatMap(nodes); if (!node || typeof node !== "object") return []; const n = node as ElementNode; return [n, ...nodes(n.props?.children)]; }
describe("coach link views", () => {
 it("shows only incoming pending requests to the athlete", async () => {
  const tree=await SettingsPage(); const request=nodes(tree).find(n=>n.type===CoachRequests);
  expect(request?.props.links.map((l:{id:string})=>l.id)).toEqual(["incoming-pending"]);
 });
 it("shows only outgoing links to the coach", async () => {
  const tree=await CoachPage(); const all=nodes(tree);
  const ids=all.filter(n=>n.type===RevokeLinkButton).map(n=>n.props.linkId);
  expect(ids).toEqual(["outgoing-active","outgoing-pending"]);
 });
 it("lets the athlete revoke an incoming active link", async () => {
  const tree=await SettingsPage(); const action=nodes(tree).find(n=>n.type===RevokeLinkButton && n.props.linkId==="incoming-active");
  expect(action).toBeDefined();
 });
});
