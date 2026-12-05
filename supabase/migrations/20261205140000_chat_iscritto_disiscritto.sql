-- Nuvolette in chat evento: "<Nome> si è iscritto all’evento" (verde) e
-- "<Nome> si è disiscritto" (rossa). Il messaggio parte dal database quando
-- cambia la partecipazione; l'app lo riconosce dal segno invisibile U+2063
-- all'inizio del testo e lo disegna come nuvoletta colorata.
create or replace function private.bajuju_chat_join_leave_message()
returns trigger
language plpgsql
security definer
set search_path to 'pg_catalog', 'public', 'pg_temp'
as $function$
declare
  v_marker constant text := chr(8291); -- U+2063 invisibile
  v_caller uuid := auth.uid();
  v_user uuid;
  v_activity uuid;
  v_was boolean := false;
  v_is boolean := false;
  v_text text;
  v_name text;
  a record;
begin
  if tg_op in ('UPDATE', 'DELETE') then
    v_was := coalesce(old.status::text in ('partecipo', 'accepted'), false);
    v_user := old.user_id;
    v_activity := old.activity_id;
  end if;
  if tg_op in ('INSERT', 'UPDATE') then
    v_is := coalesce(new.status::text in ('partecipo', 'accepted'), false);
    v_user := new.user_id;
    v_activity := new.activity_id;
  end if;

  if v_is = v_was or v_user is null then
    return null;
  end if;

  -- Uscita: solo se è la persona stessa a uscire (la rimozione da parte
  -- dell'organizzatore/admin scrive già il suo messaggio).
  if not v_is and (v_caller is null or v_caller <> v_user) then
    return null;
  end if;

  select ac.id, ac.creator_id, ac.is_flash, ac.deleted_at, ac.status,
         ac.activity_date, ac.activity_time
    into a
  from public.activities ac where ac.id = v_activity;

  if a.id is null or a.creator_id = v_user or coalesce(a.is_flash, false)
     or a.deleted_at is not null
     or a.status::text in ('annullata','eliminata','bloccata','archiviata','conclusa','deleted') then
    return null;
  end if;

  select nullif(btrim(p.nickname), '') into v_name
  from public.profiles p where p.id = v_user;
  if not found then
    return null; -- account in cancellazione
  end if;
  v_name := left(coalesce(v_name, 'Un partecipante'), 60);

  v_text := v_marker || v_name ||
    case when v_is then ' si è iscritto all’evento' else ' si è disiscritto' end;

  begin
    insert into public.activity_messages (activity_id, sender_id, message)
    values (v_activity, v_user, v_text);
  exception when others then
    raise warning 'Bajuju: messaggio iscrizione/uscita non scritto (SQLSTATE %)', SQLSTATE;
  end;

  return null;
end;
$function$;

drop trigger if exists bajuju_chat_join_leave_message_trg on public.activity_participants;
create trigger bajuju_chat_join_leave_message_trg
after insert or update of status or delete on public.activity_participants
for each row execute function private.bajuju_chat_join_leave_message();
