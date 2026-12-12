-- Sondaggi negli eventi: quando l'organizzatore (o un admin) crea un sondaggio,
-- arriva una notifica a tutti i partecipanti dell'evento (tocco = apre la chat evento).
create or replace function public.create_activity_poll(p_activity_id uuid, p_question text, p_options text[])
returns uuid language plpgsql security definer set search_path = public, pg_temp
as $$
declare
  v_options text[];
  v_question text := btrim(regexp_replace(coalesce(p_question, ''), '\s+', ' ', 'g'));
  v_creator uuid;
  v_id uuid;
  v_author text;
  v_recipient uuid;
begin
  select a.creator_id into v_creator from public.activities a where a.id = p_activity_id;
  if not found then
    raise exception 'Evento non trovato.';
  end if;
  if auth.uid() is null or not (public.is_current_user_admin() or v_creator = auth.uid()) then
    raise exception 'Solo l''organizzatore può creare un sondaggio.';
  end if;
  select coalesce(array_agg(btrim(o) order by ord), '{}') into v_options
  from unnest(coalesce(p_options, '{}')) with ordinality as t(o, ord)
  where btrim(coalesce(o, '')) <> '';
  if char_length(v_question) < 3 or char_length(v_question) > 140 then
    raise exception 'La domanda deve avere da 3 a 140 caratteri.';
  end if;
  if cardinality(v_options) < 2 or cardinality(v_options) > 5 then
    raise exception 'Inserisci da 2 a 5 risposte.';
  end if;
  if exists (select 1 from unnest(v_options) o where char_length(o) > 80) then
    raise exception 'Ogni risposta può avere al massimo 80 caratteri.';
  end if;
  if (select count(distinct lower(o)) from unnest(v_options) o) < cardinality(v_options) then
    raise exception 'Le risposte devono essere diverse tra loro.';
  end if;
  if (select count(*) from public.activity_polls ap where ap.created_by = auth.uid() and ap.created_at > now() - interval '1 day') >= 10 then
    raise exception 'Hai creato troppi sondaggi oggi. Riprova domani.';
  end if;
  insert into public.activity_polls (activity_id, created_by, question, options)
  values (p_activity_id, auth.uid(), v_question, v_options)
  returning activity_polls.id into v_id;

  -- Nome di chi crea: un admin che non è nell'evento compare come "Bajuju" (come in chat).
  if v_creator = auth.uid() or public.is_activity_participant(p_activity_id, auth.uid()) then
    select coalesce(nullif(btrim(pr.nickname), ''), 'L''organizzatore') into v_author
    from public.profiles pr where pr.id = auth.uid();
  end if;
  v_author := coalesce(v_author, 'Bajuju');

  -- Destinatari: partecipanti e organizzatore, tranne chi ha creato il sondaggio.
  for v_recipient in
    select distinct u.user_id from (
      select ap.user_id from public.activity_participants ap
      where ap.activity_id = p_activity_id and ap.status in ('partecipo', 'interessato')
      union
      select v_creator
    ) u
    where u.user_id is not null and u.user_id <> auth.uid()
  loop
    begin
      perform private.bajuju_send_notification(
        v_recipient,
        'activity_poll',
        v_author || ' ha creato un sondaggio',
        'Rispondi al sondaggio: ' || v_question,
        jsonb_build_object('screen', 'experience', 'activityId', p_activity_id::text, 'section', 'chat', 'pollId', v_id::text)
      );
    exception when others then
      null; -- una notifica non riuscita non deve bloccare il sondaggio
    end;
  end loop;

  return v_id;
end;
$$;

revoke all on function public.create_activity_poll(uuid, text, text[]) from public, anon;
grant execute on function public.create_activity_poll(uuid, text, text[]) to authenticated;
