-- Gruppi grandi (più di 10 iscritti oltre al proprietario) passati a Bajuju quando il proprietario
-- elimina il gruppo o il proprio account: restano attivi ma nascosti dalla lista Gruppi finché un Admin non li rimostra.
alter table public.groups add column if not exists hidden_from_list boolean not null default false;

create or replace function private.bajuju_transfer_owned_groups_to_admin()
 returns trigger
 language plpgsql
 security definer
 set search_path to 'public', 'pg_temp'
as $function$
declare
  admin_id uuid;
  should_transfer boolean := false;
begin
  -- Il trigger scatta solo su eliminazione o aggiornamento del profilo.
  if tg_op <> 'UPDATE' then
    should_transfer := true;
  else
    should_transfer := (
      (coalesce(old.is_deleted, false) = false and coalesce(new.is_deleted, false) = true)
      or (old.deletion_requested_at is null and new.deletion_requested_at is not null)
    );
  end if;

  if not should_transfer then
    return coalesce(new, old);
  end if;

  admin_id := public.bajuju_main_admin_id();
  if admin_id is null then
    raise exception 'Admin principale Bajuju non trovato: impossibile trasferire i gruppi.';
  end if;

  if admin_id <> old.id then
    update public.groups g
    set owner_id = admin_id,
        transferred_to_bajuju_at = now(),
        hidden_from_list = g.hidden_from_list or (
          select count(*) from public.group_members m
          where m.group_id = g.id and m.user_id <> old.id
        ) > 10,
        updated_at = now()
    where g.owner_id = old.id;
  end if;

  return coalesce(new, old);
end;
$function$;

create or replace function public.bajuju_groups_guard_owner_update()
 returns trigger
 language plpgsql
 set search_path to 'public', 'pg_temp'
as $function$
declare
  viewer_id uuid := (select auth.uid());
begin
  if viewer_id is null then
    return new;
  end if;

  -- Passaggio a Bajuju fatto da public.bajuju_owner_delete_group.
  if current_setting('bajuju.owner_handover', true) = 'on' then
    return new;
  end if;

  if public.is_current_user_admin() then
    return new;
  end if;

  if current_setting('bajuju.colors_change', true) = 'on'
     and (to_jsonb(new) - 'color_primary' - 'color_secondary' - 'logo_url' - 'updated_at')
         = (to_jsonb(old) - 'color_primary' - 'color_secondary' - 'logo_url' - 'updated_at') then
    return new;
  end if;

  if old.owner_id = viewer_id then
    if new.owner_id is distinct from old.owner_id
      or new.created_by is distinct from old.created_by
      or new.status is distinct from old.status
      or new.transferred_to_bajuju_at is distinct from old.transferred_to_bajuju_at
      or new.hidden_from_list is distinct from old.hidden_from_list
      or new.review_note is distinct from old.review_note
      or new.reviewed_at is distinct from old.reviewed_at
      or new.reviewed_by is distinct from old.reviewed_by
      or new.created_at is distinct from old.created_at
    then
      raise exception 'Lo stato del gruppo può essere modificato solo da Bajuju.';
    end if;

    -- Il nome resta modificabile anche dopo l'approvazione: bajuju_groups_prepare_name
    -- rifiuta i nomi uguali o troppo simili a quelli di altri gruppi.
    if old.status not in ('pending', 'rejected') then
      if new.city is distinct from old.city
        or new.province is distinct from old.province
        or new.category is distinct from old.category
        or new.latitude is distinct from old.latitude
        or new.longitude is distinct from old.longitude
      then
        raise exception 'Dopo l’approvazione puoi modificare nome, copertina e descrizione. Per gli altri dati contatta Bajuju.';
      end if;
    end if;

    return new;
  end if;

  raise exception 'Non puoi modificare questo gruppo.';
end;
$function$;

create or replace function private.bajuju_groups_discovery(p_viewer_id uuid, p_limit integer default 60, p_owner_id uuid default null::uuid, p_search text default null::text)
 returns table(id uuid, name text, description text, city text, province text, category text, cover_url text, owner_id uuid, member_count bigint, joined_by_me boolean, latitude double precision, longitude double precision, distance_km double precision, created_at timestamp with time zone)
 language sql
 stable security definer
 set search_path to 'public', 'pg_temp'
as $function$
  with viewer as (
    select np.latitude, np.longitude
    from public.notification_preferences np
    where np.user_id = p_viewer_id
    limit 1
  ), ranked as (
    select
      g.id,
      g.name,
      g.description,
      g.city,
      g.province,
      g.category,
      g.cover_url,
      g.owner_id,
      count(gm.user_id)::bigint as member_count,
      coalesce(bool_or(gm.user_id = p_viewer_id), false) as joined_by_me,
      g.latitude,
      g.longitude,
      case
        when v.latitude is not null and v.longitude is not null
          and g.latitude is not null and g.longitude is not null
        then 6371.0 * 2.0 * asin(
          least(1.0, sqrt(
            power(sin(radians(g.latitude - v.latitude) / 2.0), 2)
            + cos(radians(v.latitude)) * cos(radians(g.latitude))
            * power(sin(radians(g.longitude - v.longitude) / 2.0), 2)
          ))
        )
        else null
      end as distance_km,
      g.created_at
    from public.groups g
    left join public.group_members gm on gm.group_id = g.id
    left join viewer v on true
    where p_viewer_id = (select auth.uid())
      and g.status = 'active'
      and (
        coalesce(g.hidden_from_list, false) = false
        or exists (
          select 1 from public.group_members me
          where me.group_id = g.id and me.user_id = p_viewer_id
        )
      )
      and (p_owner_id is null or g.owner_id = p_owner_id)
      and (
        nullif(btrim(coalesce(p_search, '')), '') is null
        or g.name ilike ('%' || btrim(p_search) || '%')
        or coalesce(g.category, '') ilike ('%' || btrim(p_search) || '%')
        or coalesce(g.description, '') ilike ('%' || btrim(p_search) || '%')
        or coalesce(g.city, '') ilike ('%' || btrim(p_search) || '%')
        or coalesce(g.province, '') ilike ('%' || btrim(p_search) || '%')
      )
    group by g.id, v.latitude, v.longitude
  )
  select
    r.id, r.name, r.description, r.city, r.province, r.category, r.cover_url,
    r.owner_id, r.member_count, r.joined_by_me, r.latitude, r.longitude,
    r.distance_km, r.created_at
  from ranked r
  order by r.distance_km asc nulls last, r.created_at desc
  limit greatest(1, least(coalesce(p_limit, 60), 100));
$function$;


-- Il proprietario elimina il proprio gruppo (menù ··· della pagina gruppo).
-- Più di 10 iscritti oltre a lui: il gruppo passa all'admin principale Bajuju, nascosto dalla
-- lista Gruppi, e il proprietario ne esce. Altrimenti il gruppo viene eliminato.
create or replace function public.bajuju_owner_delete_group(p_group_id uuid)
 returns text
 language plpgsql
 security definer
 set search_path to 'public', 'pg_temp'
as $function$
declare
  viewer_id uuid := (select auth.uid());
  g public.groups%rowtype;
  admin_id uuid;
  other_members integer;
begin
  if viewer_id is null then
    raise exception 'Accedi per eliminare il gruppo.';
  end if;

  select * into g from public.groups where id = p_group_id for update;
  if not found then
    raise exception 'Gruppo non trovato.';
  end if;
  if g.owner_id is distinct from viewer_id then
    raise exception 'Solo il proprietario può eliminare il gruppo.';
  end if;

  select count(*) into other_members
  from public.group_members m
  where m.group_id = g.id and m.user_id <> viewer_id;

  if other_members > 10 and g.status = 'active' then
    admin_id := public.bajuju_main_admin_id();
    if admin_id is null or admin_id = viewer_id then
      raise exception 'Non è possibile passare il gruppo a Bajuju in questo momento.';
    end if;

    perform set_config('bajuju.owner_handover', 'on', true);
    update public.groups
       set owner_id = admin_id,
           transferred_to_bajuju_at = now(),
           hidden_from_list = true,
           updated_at = now()
     where id = g.id;
    perform set_config('bajuju.owner_handover', 'off', true);

    delete from public.group_members where group_id = g.id and user_id = viewer_id;
    return 'transferred';
  end if;

  delete from public.groups where id = g.id;
  return 'deleted';
end;
$function$;

revoke all on function public.bajuju_owner_delete_group(uuid) from public, anon;
grant execute on function public.bajuju_owner_delete_group(uuid) to authenticated;
