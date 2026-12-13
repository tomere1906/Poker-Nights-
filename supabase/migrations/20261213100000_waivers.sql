-- "🤝 לוותר": a small leftover transfer (under 20 ₪, e.g. 5 ₪ after covering a
-- counting mistake) can be waived on the settlement screen before closing.
-- The payer's result goes up by the amount and the receiver's goes down by
-- it, so the results still add up to 0 and that transfer disappears.
--
-- poker_tables.waivers: the waivers the managers chose, as a JSON array of
-- { "from": <seat>, "to": <seat>, "amount": 1..19 } (at most 20). The app
-- applies them to the results it sends to public.end_game (which still checks
-- they add up to 0 and match the stored transfers), so every manager sees them
-- live and the closed table can tell a waiver apart from a covered difference.
--
--   - Only the manager or a co-manager changes them, only while the game isn't
--     ended (kept when the table is reopened, like the adjust choice).
--   - Each waiver: two different seats of this table, a whole amount 1..19.
--   - Logged as waivers_changed (the new list, with names).
--   - results_adjusted (logged when the game ends) no longer counts a waiver
--     as part of covering a difference: private.result_changes takes the
--     waivers out of the stored results before comparing them to the typed ones.
--
-- Additive: the live version doesn't read or write this column (default '[]').

alter table public.poker_tables
  add column waivers jsonb not null default '[]'::jsonb
    constraint poker_tables_waivers_shape check (jsonb_typeof(waivers) = 'array' and jsonb_array_length(waivers) <= 20);

comment on column public.poker_tables.waivers is
  'Small transfers waived before closing: [{ from, to, amount 1..19 }] (seats of this table)';

-- Every element is { from, to, amount } with two different seats of this table
-- and a whole amount 1..19.
create function private.waivers_valid(p_table uuid, p_waivers jsonb)
returns boolean
language sql stable security definer set search_path = ''
as $$
  select coalesce(bool_and(
           jsonb_typeof(w) = 'object'
           and jsonb_typeof(w -> 'amount') = 'number'
           and (w ->> 'amount') ~ '^[0-9]+$'
           and (w ->> 'amount')::integer between 1 and 19
           and (w ->> 'from') ~ '^[0-9a-f-]{36}$'
           and (w ->> 'to') ~ '^[0-9a-f-]{36}$'
           and (w ->> 'from') <> (w ->> 'to')
           and exists (select 1 from public.table_players p where p.id = (w ->> 'from')::uuid and p.table_id = p_table)
           and exists (select 1 from public.table_players p where p.id = (w ->> 'to')::uuid and p.table_id = p_table)
         ), true)
  from jsonb_array_elements(p_waivers) w;
$$;
revoke all on function private.waivers_valid(uuid, jsonb) from public, anon, authenticated;

create function private.guard_waivers()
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
  if not private.waivers_valid(old.id, new.waivers) then
    raise exception 'A waiver must be a small transfer (1-19) between two players of this table' using errcode = '23514';
  end if;
  return new;
end;
$$;
revoke all on function private.guard_waivers() from public, anon, authenticated;

create trigger guard_waivers before insert or update on public.poker_tables
  for each row execute function private.guard_waivers();

-- waivers_changed: the new list, with the players' names.
create function private.log_waivers()
returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  if new.waivers is distinct from old.waivers then
    perform private.write_log(new.id, 'waivers_changed', jsonb_build_object('waivers', coalesce((
      select jsonb_agg(jsonb_build_object(
               'from', w ->> 'from', 'from_name', private.player_label((w ->> 'from')::uuid),
               'to', w ->> 'to', 'to_name', private.player_label((w ->> 'to')::uuid),
               'amount', (w ->> 'amount')::integer) order by n)
      from jsonb_array_elements(new.waivers) with ordinality as e(w, n)
    ), '[]'::jsonb)));
  end if;
  return null;
end;
$$;
revoke all on function private.log_waivers() from public, anon, authenticated;

create trigger log_waivers after update on public.poker_tables
  for each row execute function private.log_waivers();

-- Same as before, but the stored results are compared to the typed ones
-- without the waivers (a waiver isn't part of covering a difference).
create or replace function private.result_changes(p_table uuid)
returns table (gap integer, adjusted boolean, changes jsonb)
language sql stable security definer set search_path = ''
as $$
  with waived as (
    select (w ->> 'from')::uuid as from_id, (w ->> 'to')::uuid as to_id, (w ->> 'amount')::integer as amount
    from public.poker_tables t, jsonb_array_elements(t.waivers) w
    where t.id = p_table
  ),
  left_with as (
    select
      p.id,
      p.final_net
        - coalesce((select sum(w.amount) from waived w where w.from_id = p.id), 0)
        + coalesce((select sum(w.amount) from waived w where w.to_id = p.id), 0) as final_net,
      case when p.out_kind is not null then p.out_chips else p.final_value end as chips,
      coalesce((select sum(b.amount) from public.buy_ins b where b.player_id = p.id), 0) as bought,
      t.rounding
    from public.table_players p
    join public.poker_tables t on t.id = p.table_id
    where p.table_id = p_table
  ),
  typed as (
    select id, final_net, rounding, case when chips is null then 0 else chips - bought end as net
    from left_with
  ),
  moved as (
    select
      id,
      net,
      (final_net - net)::integer as amount,
      final_net - (sign(net) * round(abs(net)::numeric / rounding) * rounding)::integer as share
    from typed
  )
  select
    coalesce(sum(net), 0)::integer,
    coalesce(bool_or(share <> 0), false),
    coalesce(jsonb_agg(jsonb_build_object('player_id', id, 'name', private.player_label(id), 'amount', amount, 'share', share)
      order by amount, id) filter (where amount <> 0), '[]'::jsonb)
  from moved;
$$;
revoke all on function private.result_changes(uuid) from public, anon, authenticated;
