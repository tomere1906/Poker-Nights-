-- Fix to 20261213100000_waivers.sql: the guard read the elements of `waivers`
-- before the shape check ran, so a JSON object (not a list) was refused with
-- 22023 ("cannot extract elements from an object") instead of the clear
-- 23514. It was refused either way; now it's checked first, with the same
-- error as every other invalid waiver. Nothing else changes.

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
    raise exception 'A waiver must be a small transfer (1-19) between two players of this table' using errcode = '23514';
  end if;
  if not private.waivers_valid(old.id, new.waivers) then
    raise exception 'A waiver must be a small transfer (1-19) between two players of this table' using errcode = '23514';
  end if;
  return new;
end;
$$;
revoke all on function private.guard_waivers() from public, anon, authenticated;
