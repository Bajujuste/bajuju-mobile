-- Sondaggi negli eventi: chi ha creato il sondaggio (e organizzatore/admin) vede chi ha votato e cosa.
create or replace function public.get_activity_poll_voters(p_poll_id uuid)
returns table (user_id uuid, nickname text, avatar_url text, option_index integer)
language plpgsql stable security definer set search_path = public, pg_temp
as $$
declare
  v_poll public.activity_polls%rowtype;
  v_creator uuid;
begin
  select * into v_poll from public.activity_polls ap where ap.id = p_poll_id;
  if not found or auth.uid() is null then
    return;
  end if;
  select a.creator_id into v_creator from public.activities a where a.id = v_poll.activity_id;
  if not (public.is_current_user_admin() or v_poll.created_by = auth.uid() or v_creator = auth.uid()) then
    return;
  end if;
  return query
  select v.user_id, coalesce(nullif(btrim(pr.nickname), ''), 'Utente Bajuju')::text, pr.avatar_url::text, v.option_index::integer
  from public.activity_poll_votes v
  left join public.profiles pr on pr.id = v.user_id
  where v.poll_id = p_poll_id
  order by v.option_index, v.updated_at;
end;
$$;

revoke all on function public.get_activity_poll_voters(uuid) from public, anon;
grant execute on function public.get_activity_poll_voters(uuid) to authenticated;
