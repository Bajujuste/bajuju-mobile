-- Messaggi vocali nelle chat (evento, Flash, gruppi, Chiedi a Bajuju). Solo aggiunte.
alter table public.activity_messages add column if not exists audio_url text, add column if not exists audio_duration_ms integer;
alter table public.group_messages add column if not exists audio_url text, add column if not exists audio_duration_ms integer;
alter table public.admin_private_messages add column if not exists audio_url text, add column if not exists audio_duration_ms integer;

alter table public.activity_messages add constraint activity_messages_audio_url_chk check (audio_url is null or audio_url like 'https://xwcbmsfsirggozpcskcz.supabase.co/storage/v1/object/public/chat-audio/%');
alter table public.group_messages add constraint group_messages_audio_url_chk check (audio_url is null or audio_url like 'https://xwcbmsfsirggozpcskcz.supabase.co/storage/v1/object/public/chat-audio/%');
alter table public.admin_private_messages add constraint admin_private_messages_audio_url_chk check (audio_url is null or audio_url like 'https://xwcbmsfsirggozpcskcz.supabase.co/storage/v1/object/public/chat-audio/%');

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('chat-audio', 'chat-audio', true, 6291456, array['audio/mp4','audio/m4a','audio/x-m4a','audio/aac','audio/mpeg'])
on conflict (id) do nothing;

create policy chat_audio_insert_own on storage.objects for insert to authenticated
  with check (bucket_id = 'chat-audio' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy chat_audio_select_public on storage.objects for select
  using (bucket_id = 'chat-audio');

-- Admin che manda un vocale come "Bajuju" dove non partecipa.
create or replace function public.bajuju_admin_send_voice_as_bajuju(p_chat text, p_scope_id uuid, p_audio_url text, p_audio_duration_ms integer default null)
returns uuid language plpgsql security definer set search_path to 'public', 'pg_temp' as $function$
declare
  v_bajuju uuid;
  v_audio text := nullif(btrim(coalesce(p_audio_url, '')), '');
  v_ms integer := case when p_audio_duration_ms between 0 and 600000 then p_audio_duration_ms else null end;
  v_id uuid;
begin
  if not public.is_current_user_admin() then
    raise exception 'Solo gli admin possono scrivere come Bajuju';
  end if;
  if v_audio is null or v_audio not like 'https://xwcbmsfsirggozpcskcz.supabase.co/storage/v1/object/public/chat-audio/' || auth.uid()::text || '/%' then
    raise exception 'Vocale non valido';
  end if;
  v_bajuju := public.bajuju_main_admin_id();
  if v_bajuju is null then
    raise exception 'Account Bajuju non trovato';
  end if;
  if p_chat = 'activity' then
    if not exists (select 1 from public.activities a where a.id = p_scope_id) then
      raise exception 'Evento non trovato';
    end if;
    insert into public.activity_messages (activity_id, sender_id, message, audio_url, audio_duration_ms)
    values (p_scope_id, v_bajuju, '🎤 Messaggio vocale', v_audio, v_ms)
    returning id into v_id;
  elsif p_chat = 'group' then
    if not exists (select 1 from public.groups g where g.id = p_scope_id and g.status = 'active') then
      raise exception 'Gruppo non trovato';
    end if;
    insert into public.group_messages (group_id, user_id, message, audio_url, audio_duration_ms)
    values (p_scope_id, v_bajuju, '🎤 Messaggio vocale', v_audio, v_ms)
    returning id into v_id;
  else
    raise exception 'Chat non valida';
  end if;
  return v_id;
end;
$function$;
revoke all on function public.bajuju_admin_send_voice_as_bajuju(text, uuid, text, integer) from public, anon;
grant execute on function public.bajuju_admin_send_voice_as_bajuju(text, uuid, text, integer) to authenticated;

-- Eliminare un proprio messaggio toglie anche il vocale.
create or replace function public.bajuju_delete_my_message(p_chat text, p_message_id uuid)
returns void language plpgsql security definer set search_path to 'public' as $function$
declare
  v_uid uuid := auth.uid();
  v_count integer := 0;
begin
  if v_uid is null then
    raise exception 'not_authenticated';
  end if;
  if p_chat = 'activity' then
    update public.activity_messages
    set message = 'Messaggio eliminato', image_url = null, audio_url = null, deleted_at = now()
    where id = p_message_id and sender_id = v_uid and deleted_at is null;
    get diagnostics v_count = row_count;
  elsif p_chat = 'group' then
    update public.group_messages
    set message = 'Messaggio eliminato', image_url = null, audio_url = null, deleted_at = now()
    where id = p_message_id and user_id = v_uid and deleted_at is null;
    get diagnostics v_count = row_count;
  else
    raise exception 'invalid_chat';
  end if;
  if v_count = 0 then
    raise exception 'message_not_found';
  end if;
end;
$function$;
