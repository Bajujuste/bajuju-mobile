-- Togliere una riga della lista della spesa: la riga resta salvata ma viene segnata come tolta
-- (tabella activity_bring_removed). get/add ignorano le righe tolte. Applicata il 2026-12-19.
create table if not exists public.activity_bring_removed (
  item_id uuid primary key references public.activity_bring_items(id) on delete cascade,
  removed_by uuid references public.profiles(id) on delete set null,
  removed_at timestamptz not null default now()
);
alter table public.activity_bring_removed enable row level security;
revoke all on table public.activity_bring_removed from anon, authenticated;

create or replace function public.remove_activity_bring_item(p_item_id uuid)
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
  insert into public.activity_bring_removed (item_id, removed_by) values (p_item_id, auth.uid())
  on conflict (item_id) do nothing;
end;
$$;
revoke all on function public.remove_activity_bring_item(uuid) from public, anon;
grant execute on function public.remove_activity_bring_item(uuid) to authenticated;

-- get_activity_bring_list e add_activity_bring_item: rifatte uguali alla migrazione precedente
-- con in più "and not exists (select 1 from public.activity_bring_removed r where r.item_id = bi.id)".
