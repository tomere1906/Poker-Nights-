-- "🤝 לוותר": a waiver may now be up to 20 ₪ inclusive (was 1..19), as the
-- user decided after trying it. Replaces the two functions of
-- 20261213100000_waivers.sql / 20261213110000_waivers_shape.sql; nothing else changes.

create or replace function private.waivers_valid(p_table uuid, p_waivers jsonb)
returns boolean
language sql stable security definer set search_path = ''
as $$
  select coalesce(bool_and(
           jsonb_typeof(w) = 'object'
           and jsonb_typeof(w -> 'amount') = 'number'
           and (w ->> 'amount') ~ '^[0-9]+$'
           and (w ->> 'amount')::integer between 1 and 20
           and (w ->> 'from') ~ '^[0-9a-f-]{36}$'
           and (w ->> 'to') ~ '^[0-9a-f-]{36}$'
           and (w ->> 'from') <> (w ->> 'to')
           and exists (select 1 from public.table_players p where p.id = (w ->> 'from')::uuid and p.table_id = p_table)
           and exists (select 1 from public.table_players p where p.id = (w ->> 'to')::uuid and p.table_id = p_table)
         ), true)
  from jsonb_array_elements(p_waivers) w;
$$;
revoke all on function private.waivers_valid(uuid, jsonb) from public, anon, authenticated;

create or replace function private.guard_waivers()
returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  if tg_op = 'INSERT' then
    if new.waivers <> '[]'::jsonb then
      raise exception 'A new table has no waivers' using errcode = '23514';
    end if;
    return new;
  end if;
  if new.waivers is not distinct from old.waivers then
    return new;
  end if;
  if not private.can_manage_table(old.id) then
    raise exception 'Only the table managers can waive transfers' using errcode = '42501';
  end if;
  if old.status = 'ended' then
    raise exception 'The game has ended; reopen it to make changes' using errcode = '42501';
  end if;
  if jsonb_typeof(new.waivers) is distinct from 'array' then
    raise exception 'A waiver must be a small transfer (1-20) between two players of this table' using errcode = '23514';
  end if;
  if not private.waivers_valid(old.id, new.waivers) then
    raise exception 'A waiver must be a small transfer (1-20) between two players of this table' using errcode = '23514';
  end if;
  return new;
end;
$$;
revoke all on function private.guard_waivers() from public, anon, authenticated;
