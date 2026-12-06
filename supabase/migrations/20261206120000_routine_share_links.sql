-- Enlaces para entregar una rutina a un cliente sin que tenga cuenta.
-- Se guarda una copia (snapshot) de la rutina al momento de compartir: los
-- cambios posteriores al plan propio (aprobaciones IA, progresión semanal)
-- no alteran lo que ya se entregó al cliente.
create table public.routine_share_links (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users(id) on delete cascade default auth.uid(),
  routine_id uuid references public.routines(id) on delete set null,
  token text not null unique check (length(token) >= 32),
  client_name text check (client_name is null or length(client_name) <= 120),
  message text check (message is null or length(message) <= 1000),
  snapshot jsonb not null,
  view_count integer not null default 0,
  last_viewed_at timestamptz,
  revoked_at timestamptz,
  created_at timestamptz not null default now()
);
create index routine_share_links_owner_idx on public.routine_share_links(owner_id, created_at desc);

alter table public.routine_share_links enable row level security;

-- Solo el dueño ve y gestiona sus enlaces. La lectura pública por token se
-- hace en el servidor con service role (app/r/[token]), nunca desde el cliente.
create policy "owner reads share links" on public.routine_share_links
  for select to authenticated using (owner_id = auth.uid());
create policy "owner creates share links" on public.routine_share_links
  for insert to authenticated with check (owner_id = auth.uid());
create policy "owner revokes share links" on public.routine_share_links
  for update to authenticated using (owner_id = auth.uid()) with check (owner_id = auth.uid());

revoke all on public.routine_share_links from anon;

-- Lectura pública por token sin service role: devuelve solo la copia
-- entregada (nunca owner_id ni routine_id) y suma la apertura.
create function public.get_shared_routine(p_token text, p_count_view boolean default true)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare link record;
begin
  if p_token is null or length(p_token) < 32 then
    return null;
  end if;
  select id, client_name, message, snapshot, created_at into link
  from public.routine_share_links
  where token = p_token and revoked_at is null;
  if not found then
    return null;
  end if;
  if p_count_view then
    update public.routine_share_links
    set view_count = view_count + 1, last_viewed_at = now()
    where id = link.id;
  end if;
  return jsonb_build_object(
    'client_name', link.client_name,
    'message', link.message,
    'snapshot', link.snapshot,
    'created_at', link.created_at
  );
end $$;
revoke all on function public.get_shared_routine(text, boolean) from public;
grant execute on function public.get_shared_routine(text, boolean) to anon, authenticated;
