-- Messaggio fissato in chat evento: uno per evento, lo fissa l'organizzatore (solo suoi messaggi) o un admin.
create table if not exists public.activity_pinned_messages (
  activity_id uuid primary key references public.activities(id) on delete cascade,
  message_id uuid not null references public.activity_messages(id) on delete cascade,
  pinned_by uuid not null,
  pinned_at timestamptz not null default now()
);

alter table public.activity_pinned_messages enable row level security;

-- Lo vede chi può vedere il messaggio (stesse regole RLS di activity_messages).
drop policy if exists activity_pinned_messages_select on public.activity_pinned_messages;
create policy activity_pinned_messages_select on public.activity_pinned_messages
  for select to authenticated
  using (exists (select 1 from public.activity_messages m where m.id = message_id));

grant select on public.activity_pinned_messages to authenticated;

create or replace function public.bajuju_set_pinned_message(p_activity_id uuid, p_message_id uuid)
returns void
language plpgsql
security definer
set search_path to 'public'
as $$
declare
  v_uid uuid := auth.uid();
  v_is_admin boolean := public.is_current_user_admin();
  v_creator uuid;
  v_sender uuid;
begin
  if v_uid is null then
    raise exception 'not_authenticated';
  end if;
  select creator_id into v_creator from public.activities where id = p_activity_id;
  if not found then
    raise exception 'Evento non trovato.';
  end if;
  if not v_is_admin and v_creator is distinct from v_uid then
    raise exception 'Solo l''organizzatore può fissare un messaggio.';
  end if;

  if p_message_id is null then
    delete from public.activity_pinned_messages where activity_id = p_activity_id;
    return;
  end if;

  select sender_id into v_sender
  from public.activity_messages
  where id = p_message_id and activity_id = p_activity_id and deleted_at is null;
  if not found then
    raise exception 'Messaggio non trovato.';
  end if;
  if not v_is_admin and v_sender is distinct from v_uid then
    raise exception 'Puoi fissare solo i tuoi messaggi.';
  end if;

  insert into public.activity_pinned_messages (activity_id, message_id, pinned_by, pinned_at)
  values (p_activity_id, p_message_id, v_uid, now())
  on conflict (activity_id) do update
    set message_id = excluded.message_id, pinned_by = excluded.pinned_by, pinned_at = now();
end;
$$;

revoke all on function public.bajuju_set_pinned_message(uuid, uuid) from public, anon;
grant execute on function public.bajuju_set_pinned_message(uuid, uuid) to authenticated;

do $$ begin
  alter publication supabase_realtime add table public.activity_pinned_messages;
exception when duplicate_object then null;
end $$;
