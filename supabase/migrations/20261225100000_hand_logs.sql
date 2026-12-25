-- "🃏 יומן ידיים": hands recorded at an online table, kept online.
--
-- A hand is its setup and its list of steps (see src/lib/hand.js), stored as
-- JSON exactly as the app records them. Who sees it is the author's choice:
--   private: only the author ("🔒 רק אני", the default)
--   table:   everyone at that table ("👥 השולחן")
--   person:  the author and one other person from that table ("👤 אדם אחד")
--
-- Rules:
--   - Anyone at the table (manager or member) records hands there, also after
--     the game ended ("למחרת"). Only the author changes or deletes their hands.
--   - "person" must name someone who is at that table.
--   - Every change is the author's own: nothing here touches the game, the
--     results, the log or the stats.
-- Additive: the live version doesn't use any of this.

create table public.hand_logs (
  id uuid primary key default gen_random_uuid(),
  table_id uuid not null references public.poker_tables (id) on delete cascade,
  created_by uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  setup jsonb not null constraint hand_logs_setup check (jsonb_typeof(setup) = 'object' and octet_length(setup::text) <= 20000),
  events jsonb not null default '[]'::jsonb constraint hand_logs_events check (jsonb_typeof(events) = 'array' and octet_length(events::text) <= 50000),
  visibility text not null default 'private' constraint hand_logs_visibility check (visibility in ('private', 'table', 'person')),
  shared_with uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint hand_logs_person check ((visibility = 'person') = (shared_with is not null))
);

create index hand_logs_table_id_idx on public.hand_logs (table_id, created_at);
create index hand_logs_created_by_idx on public.hand_logs (created_by);
create index hand_logs_shared_with_idx on public.hand_logs (shared_with);

alter table public.hand_logs enable row level security;

-- Who may read a hand: its author; with "table", everyone at the table; with
-- "person", that person.
create policy "hands: the author, the table or the one person read" on public.hand_logs
  for select to authenticated
  using (
    created_by = (select auth.uid())
    or (visibility = 'table' and private.is_in_table(table_id))
    or (visibility = 'person' and shared_with = (select auth.uid()) and private.is_in_table(table_id))
  );

create policy "hands: anyone at the table records their own" on public.hand_logs
  for insert to authenticated
  with check (
    created_by = (select auth.uid())
    and private.is_in_table(table_id)
    and (shared_with is null or private.user_in_table(table_id, shared_with))
  );

create policy "hands: the author changes their own" on public.hand_logs
  for update to authenticated
  using (created_by = (select auth.uid()))
  with check (
    created_by = (select auth.uid())
    and (shared_with is null or private.user_in_table(table_id, shared_with))
  );

create policy "hands: the author deletes their own" on public.hand_logs
  for delete to authenticated
  using (created_by = (select auth.uid()));

revoke all on public.hand_logs from public, anon, authenticated;
grant select, delete on public.hand_logs to authenticated;
grant insert (table_id, setup, events, visibility, shared_with) on public.hand_logs to authenticated;
grant update (setup, events, visibility, shared_with) on public.hand_logs to authenticated;

-- updated_at follows every change.
create function private.touch_hand_log()
returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;
revoke all on function private.touch_hand_log() from public, anon, authenticated;

create trigger touch_hand_log before update on public.hand_logs
  for each row execute function private.touch_hand_log();
