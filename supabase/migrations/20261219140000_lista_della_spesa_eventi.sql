-- Lista della spesa ("chi porta cosa") negli eventi Cena.
-- L'organizzatore (o un admin) la attiva; partecipanti e organizzatore scrivono cosa portano,
-- anche più cose a testa. Non è una chat: solo righe "Nome porta ...".
-- Tutto passa dalle funzioni qui sotto: le tabelle non sono leggibili direttamente.

create table if not exists public.activity_bring_lists (
  activity_id uuid primary key references public.activities(id) on delete cascade,
  enabled boolean not null default true,
  updated_by uuid references public.profiles(id) on delete set null,
  updated_at timestamptz not null default now()
);

create table if not exists public.activity_bring_items (
  id uuid primary key default gen_random_uuid(),
  activity_id uuid not null references public.activities(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  item text not null,
  created_at timestamptz not null default now(),
  constraint activity_bring_items_item_length_chk check (char_length(btrim(item)) between 1 and 80)
);

create index if not exists activity_bring_items_activity_created_idx on public.activity_bring_items (activity_id, created_at);
create index if not exists activity_bring_items_user_id_idx on public.activity_bring_items (user_id);

alter table public.activity_bring_lists enable row level security;
alter table public.activity_bring_items enable row level security;
revoke all on table public.activity_bring_lists from anon, authenticated;
revoke all on table public.activity_bring_items from anon, authenticated;

-- Stato della lista + righe. Vede chi può votare i sondaggi (organizzatore e partecipanti) e gli admin.
create or replace function public.get_activity_bring_list(p_activity_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $$
declare
  v_uid uuid := auth.uid();
  v_is_admin boolean := public.is_current_user_admin();
  v_member boolean := private.bajuju_can_vote_activity_polls(p_activity_id);
  v_creator uuid;
  v_enabled boolean;
  v_can_manage boolean;
begin
  if v_uid is null or not (v_is_admin or v_member) then
    return jsonb_build_object('enabled', false, 'can_manage', false, 'can_add', false, 'items', '[]'::jsonb);
  end if;

  select a.creator_id into v_creator from public.activities a where a.id = p_activity_id;
  select bl.enabled into v_enabled from public.activity_bring_lists bl where bl.activity_id = p_activity_id;
  v_enabled := coalesce(v_enabled, false);
  v_can_manage := v_is_admin or v_creator = v_uid;

  return jsonb_build_object(
    'enabled', v_enabled,
    'can_manage', v_can_manage,
    'can_add', v_enabled and (v_is_admin or v_member),
    'items', case when not v_enabled then '[]'::jsonb else coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', bi.id,
        'user_id', bi.user_id,
        'nickname', coalesce(pr.nickname, 'Utente Bajuju'),
        'item', bi.item,
        'created_at', bi.created_at,
        'can_delete', (bi.user_id = v_uid or v_can_manage)
      ) order by bi.created_at)
      from public.activity_bring_items bi
      left join public.profiles pr on pr.id = bi.user_id
      where bi.activity_id = p_activity_id
    ), '[]'::jsonb) end
  );
end;
$$;

-- Attiva / disattiva la lista (solo organizzatore o admin). Disattivando, le righe restano salvate.
create or replace function public.set_activity_bring_list(p_activity_id uuid, p_enabled boolean)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_creator uuid;
begin
  select a.creator_id into v_creator from public.activities a where a.id = p_activity_id;
  if not found then
    raise exception 'Evento non trovato.';
  end if;
  if auth.uid() is null or not (public.is_current_user_admin() or v_creator = auth.uid()) then
    raise exception 'Solo l''organizzatore può attivare la lista della spesa.';
  end if;

  insert into public.activity_bring_lists (activity_id, enabled, updated_by, updated_at)
  values (p_activity_id, coalesce(p_enabled, false), auth.uid(), now())
  on conflict (activity_id) do update
    set enabled = excluded.enabled, updated_by = excluded.updated_by, updated_at = now();
end;
$$;

-- Scrive "porto ..." (più volte a testa, massimo 20 righe per persona per evento).
create or replace function public.add_activity_bring_item(p_activity_id uuid, p_item text)
returns uuid
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_item text := btrim(regexp_replace(coalesce(p_item, ''), '\s+', ' ', 'g'));
  v_id uuid;
begin
  if auth.uid() is null or not (public.is_current_user_admin() or private.bajuju_can_vote_activity_polls(p_activity_id)) then
    raise exception 'Solo chi partecipa può scrivere cosa porta.';
  end if;
  if not exists (
    select 1 from public.activity_bring_lists bl where bl.activity_id = p_activity_id and bl.enabled
  ) then
    raise exception 'La lista della spesa non è attiva per questo evento.';
  end if;
  if char_length(v_item) < 1 then
    raise exception 'Scrivi cosa porti.';
  end if;
  if char_length(v_item) > 80 then
    raise exception 'Massimo 80 caratteri.';
  end if;
  if (
    select count(*) from public.activity_bring_items bi
    where bi.activity_id = p_activity_id and bi.user_id = auth.uid()
  ) >= 20 then
    raise exception 'Hai già scritto 20 cose per questo evento.';
  end if;

  insert into public.activity_bring_items (activity_id, user_id, item)
  values (p_activity_id, auth.uid(), v_item)
  returning id into v_id;
  return v_id;
end;
$$;

-- Toglie una riga: la propria, oppure qualsiasi se organizzatore o admin.
create or replace function public.delete_activity_bring_item(p_item_id uuid)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_row public.activity_bring_items%rowtype;
  v_creator uuid;
begin
  select * into v_row from public.activity_bring_items bi where bi.id = p_item_id;
  if not found then
    return;
  end if;
  select a.creator_id into v_creator from public.activities a where a.id = v_row.activity_id;
  if auth.uid() is null or not (v_row.user_id = auth.uid() or v_creator = auth.uid() or public.is_current_user_admin()) then
    raise exception 'Puoi togliere solo quello che hai scritto tu.';
  end if;
  delete from public.activity_bring_items bi where bi.id = p_item_id;
end;
$$;

revoke all on function public.get_activity_bring_list(uuid) from public, anon;
revoke all on function public.set_activity_bring_list(uuid, boolean) from public, anon;
revoke all on function public.add_activity_bring_item(uuid, text) from public, anon;
revoke all on function public.delete_activity_bring_item(uuid) from public, anon;
grant execute on function public.get_activity_bring_list(uuid) to authenticated;
grant execute on function public.set_activity_bring_list(uuid, boolean) to authenticated;
grant execute on function public.add_activity_bring_item(uuid, text) to authenticated;
grant execute on function public.delete_activity_bring_item(uuid) to authenticated;
