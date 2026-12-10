-- Sondaggi negli eventi: li crea l'organizzatore (o un admin), una domanda e da 2 a 5 risposte.
-- Votano i partecipanti (e l'organizzatore), un voto per persona modificabile finché è aperto.
-- Tutto passa dalle funzioni qui sotto: le tabelle non sono leggibili direttamente.

create table if not exists public.activity_polls (
  id uuid primary key default gen_random_uuid(),
  activity_id uuid not null references public.activities(id) on delete cascade,
  created_by uuid not null references public.profiles(id) on delete cascade,
  question text not null,
  options text[] not null,
  closed_at timestamptz,
  created_at timestamptz not null default now(),
  constraint activity_polls_question_length_chk check (char_length(btrim(question)) between 3 and 140),
  constraint activity_polls_options_count_chk check (cardinality(options) between 2 and 5)
);

create index if not exists activity_polls_activity_created_idx on public.activity_polls (activity_id, created_at desc);
create index if not exists activity_polls_created_by_idx on public.activity_polls (created_by);

create table if not exists public.activity_poll_votes (
  poll_id uuid not null references public.activity_polls(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  option_index smallint not null check (option_index between 0 and 4),
  updated_at timestamptz not null default now(),
  primary key (poll_id, user_id)
);

create index if not exists activity_poll_votes_user_id_idx on public.activity_poll_votes (user_id);

alter table public.activity_polls enable row level security;
alter table public.activity_poll_votes enable row level security;
revoke all on table public.activity_polls from anon, authenticated;
revoke all on table public.activity_poll_votes from anon, authenticated;

-- Può votare: organizzatore o partecipante (partecipo/interessato).
create or replace function private.bajuju_can_vote_activity_polls(p_activity_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select auth.uid() is not null and exists (
    select 1 from public.activities a
    where a.id = p_activity_id
      and (a.creator_id = auth.uid() or public.is_activity_participant(a.id, auth.uid()))
  );
$$;

revoke all on function private.bajuju_can_vote_activity_polls(uuid) from public, anon, authenticated;

create or replace function public.get_activity_polls(p_activity_id uuid)
returns table (
  id uuid,
  question text,
  options text[],
  created_by uuid,
  creator_nickname text,
  closed_at timestamptz,
  created_at timestamptz,
  vote_counts integer[],
  total_votes integer,
  my_vote integer,
  can_manage boolean,
  can_vote boolean
)
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $$
declare
  v_is_admin boolean := public.is_current_user_admin();
  v_can_vote boolean := private.bajuju_can_vote_activity_polls(p_activity_id);
  v_creator uuid;
begin
  if auth.uid() is null or not (v_is_admin or v_can_vote) then
    return;
  end if;

  select a.creator_id into v_creator from public.activities a where a.id = p_activity_id;

  return query
  select
    ap.id,
    ap.question,
    ap.options,
    ap.created_by,
    coalesce(pr.nickname, 'Utente Bajuju')::text,
    ap.closed_at,
    ap.created_at,
    array(
      select count(v.user_id)::integer
      from generate_series(0, cardinality(ap.options) - 1) as idx
      left join public.activity_poll_votes v on v.poll_id = ap.id and v.option_index = idx
      group by idx
      order by idx
    ),
    (select count(*)::integer from public.activity_poll_votes v where v.poll_id = ap.id),
    (select v.option_index::integer from public.activity_poll_votes v where v.poll_id = ap.id and v.user_id = auth.uid()),
    (v_is_admin or ap.created_by = auth.uid() or v_creator = auth.uid()),
    v_can_vote
  from public.activity_polls ap
  left join public.profiles pr on pr.id = ap.created_by
  where ap.activity_id = p_activity_id
  order by (ap.closed_at is null) desc, ap.created_at desc
  limit 20;
end;
$$;

create or replace function public.create_activity_poll(p_activity_id uuid, p_question text, p_options text[])
returns uuid
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_options text[];
  v_question text := btrim(regexp_replace(coalesce(p_question, ''), '\s+', ' ', 'g'));
  v_creator uuid;
  v_id uuid;
begin
  select a.creator_id into v_creator from public.activities a where a.id = p_activity_id;
  if not found then
    raise exception 'Evento non trovato.';
  end if;
  if auth.uid() is null or not (public.is_current_user_admin() or v_creator = auth.uid()) then
    raise exception 'Solo l''organizzatore può creare un sondaggio.';
  end if;

  select coalesce(array_agg(btrim(o) order by ord), '{}')
    into v_options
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
  if (
    select count(*) from public.activity_polls ap
    where ap.created_by = auth.uid() and ap.created_at > now() - interval '1 day'
  ) >= 10 then
    raise exception 'Hai creato troppi sondaggi oggi. Riprova domani.';
  end if;

  insert into public.activity_polls (activity_id, created_by, question, options)
  values (p_activity_id, auth.uid(), v_question, v_options)
  returning activity_polls.id into v_id;

  return v_id;
end;
$$;

create or replace function public.vote_activity_poll(p_poll_id uuid, p_option_index integer)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_poll public.activity_polls%rowtype;
begin
  select * into v_poll from public.activity_polls ap where ap.id = p_poll_id;

  if not found or not private.bajuju_can_vote_activity_polls(v_poll.activity_id) then
    raise exception 'Devi partecipare all''evento per votare.';
  end if;
  if v_poll.closed_at is not null then
    raise exception 'Il sondaggio è chiuso.';
  end if;
  if p_option_index is null or p_option_index < 0 or p_option_index >= cardinality(v_poll.options) then
    raise exception 'Risposta non valida.';
  end if;

  insert into public.activity_poll_votes (poll_id, user_id, option_index)
  values (p_poll_id, auth.uid(), p_option_index)
  on conflict (poll_id, user_id)
  do update set option_index = excluded.option_index, updated_at = now();
end;
$$;

create or replace function public.manage_activity_poll(p_poll_id uuid, p_action text)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_poll public.activity_polls%rowtype;
  v_creator uuid;
begin
  select * into v_poll from public.activity_polls ap where ap.id = p_poll_id;
  if not found then
    raise exception 'Sondaggio non trovato.';
  end if;

  select a.creator_id into v_creator from public.activities a where a.id = v_poll.activity_id;

  if auth.uid() is null or not (
    public.is_current_user_admin() or v_poll.created_by = auth.uid() or v_creator = auth.uid()
  ) then
    raise exception 'Non puoi gestire questo sondaggio.';
  end if;

  if p_action = 'close' then
    update public.activity_polls set closed_at = coalesce(closed_at, now()) where id = p_poll_id;
  elsif p_action = 'delete' then
    delete from public.activity_polls where id = p_poll_id;
  else
    raise exception 'Azione non valida.';
  end if;
end;
$$;

revoke all on function public.get_activity_polls(uuid) from public, anon;
revoke all on function public.create_activity_poll(uuid, text, text[]) from public, anon;
revoke all on function public.vote_activity_poll(uuid, integer) from public, anon;
revoke all on function public.manage_activity_poll(uuid, text) from public, anon;
grant execute on function public.get_activity_polls(uuid) to authenticated;
grant execute on function public.create_activity_poll(uuid, text, text[]) to authenticated;
grant execute on function public.vote_activity_poll(uuid, integer) to authenticated;
grant execute on function public.manage_activity_poll(uuid, text) to authenticated;
