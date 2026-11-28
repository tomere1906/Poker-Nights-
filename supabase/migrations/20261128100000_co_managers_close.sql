-- Co-managers run the whole night, also when the manager has left the table.
--
-- Real game: the manager lost, left, and made a friend co-manager, but the friend
-- couldn't choose who covers results that don't add up, nor close the table.
-- From now on a co-manager may also: end (close) and reopen the game, store the
-- transfers when closing, choose who covers a difference, change the rounding,
-- rename the table, change the buy-in mode and close the settling by hand.
--
-- Still ONLY the manager who opened the table: appointing/removing co-managers
-- (table_members policy, unchanged), changing the invite code, deleting the
-- table (poker_tables delete policy, unchanged), and nobody changes manager_id.
-- Everything else stays as it was: ended tables are locked, ending needs
-- balanced results and matching transfers, the adjustment player must sit at
-- the table. Plain members and strangers still can't update the table at all
-- (the update policy already requires private.can_manage_table).
--
-- Additive: replaces two functions and two policies, no data changes.

-- ---------------------------------------------------------------------------
-- Guard: as in 20261112100000_settling.sql, but the manager-only checks are now
-- only the invite code (and manager_id, for everyone).
-- ---------------------------------------------------------------------------
create or replace function private.guard_table_update()
returns trigger
language plpgsql set search_path = ''
as $$
begin
  if new.manager_id is distinct from old.manager_id then
    raise exception 'The table manager cannot be changed' using errcode = '42501';
  end if;
  if (select auth.uid()) is distinct from old.manager_id
     and new.invite_code is distinct from old.invite_code then
    raise exception 'Only the table manager can change the invite code' using errcode = '42501';
  end if;

  if new.status = 'ended' and old.status <> 'ended' then
    if not private.results_balanced(new.id) then
      raise exception 'Every player needs a final result, and the results must add up to 0' using errcode = '23514';
    end if;
    if not private.transfers_valid(new.id) then
      raise exception 'The transfers don''t match the results' using errcode = '23514';
    end if;
    new.ended_at := now();
    -- Who pays whom stays open ("פתוח להתחשבנות") while there are transfers to pay.
    new.settled_at := case when exists (select 1 from public.settlement_transfers t where t.table_id = new.id) then null else now() end;
    new.settled_manually := false;
  elsif old.status = 'ended' and new.status <> 'ended' then
    new.ended_at := null;
    new.settled_at := null;
    new.settled_manually := false;
  elsif old.status = 'ended' and (
    new.initial_buy_in, new.rebuy_amounts, new.rounding, new.chip_value, new.buy_in_mode, new.end_mode, new.invite_code, new.ended_at
  ) is distinct from (
    old.initial_buy_in, old.rebuy_amounts, old.rounding, old.chip_value, old.buy_in_mode, old.end_mode, old.invite_code, old.ended_at
  ) then
    raise exception 'The game has ended; reopen it to make changes' using errcode = '42501';
  end if;
  return new;
end;
$$;

-- ---------------------------------------------------------------------------
-- Who covers a difference: the manager or a co-manager; locked once ended; the
-- player must be a seat of this table (as in 20261113100000_adjust_choice.sql).
-- ---------------------------------------------------------------------------
create or replace function private.guard_adjust()
returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  if tg_op = 'UPDATE' then
    if (new.adjust_method, new.adjust_player) is not distinct from (old.adjust_method, old.adjust_player) then
      return new;
    end if;
    if not private.can_manage_table(old.id) then
      raise exception 'Only the table managers can choose who covers the difference' using errcode = '42501';
    end if;
    if old.status = 'ended' and new.status = 'ended' then
      raise exception 'The game has ended; reopen it to make changes' using errcode = '42501';
    end if;
  end if;
  if new.adjust_player is not null and not exists (
    select 1 from public.table_players p where p.id = new.adjust_player and p.table_id = new.id
  ) then
    raise exception 'The chosen player is not at this table' using errcode = '23514';
  end if;
  return new;
end;
$$;
revoke all on function private.guard_adjust() from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- Stored transfers: written by public.end_game (security invoker) as whoever
-- closes the table, so co-managers may store and clear them too, still only
-- while the table isn't ended (and the guard checks they match the results).
-- ---------------------------------------------------------------------------
drop policy "transfers: the manager stores them while closing" on public.settlement_transfers;
drop policy "transfers: the manager clears them while closing" on public.settlement_transfers;

create policy "transfers: managers store them while closing" on public.settlement_transfers
  for insert to authenticated
  with check (private.can_manage_table(table_id) and private.table_not_ended(table_id));

create policy "transfers: managers clear them while closing" on public.settlement_transfers
  for delete to authenticated
  using (private.can_manage_table(table_id) and private.table_not_ended(table_id));
