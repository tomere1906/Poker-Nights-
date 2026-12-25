-- "🃏 יומן ידיים", sharing:
--   1. "🎯 מי שהיה ביד": a new visibility, 'hand': the players who were in the
--      hand (their seat id is in setup.inHand) see it. Guests have no account,
--      so this reaches only players who signed in.
--   2. "🙈 בלי הקלפים": the author shares a hand without the cards (theirs and
--      the ones they knew of others). Hiding them on the screen isn't enough,
--      since a shared row can be read as it is. So the shared row keeps a copy
--      of the steps without any cards (cards_hidden = true, enforced by a
--      check), and the full steps go to hand_secrets, which only the author
--      can read.
-- Additive: the live version doesn't use hand logs at all.

-- 1. Who was in the hand: does the viewer have a seat whose id is in it?
create function private.seat_in_hand(p_table uuid, p_in_hand jsonb)
returns boolean
language sql stable security definer set search_path = ''
as $$
  select jsonb_typeof(p_in_hand) = 'array'
     and exists (
       select 1 from public.table_players tp
       where tp.table_id = p_table
         and tp.user_id = (select auth.uid())
         and p_in_hand ? tp.id::text
     );
$$;
revoke all on function private.seat_in_hand(uuid, jsonb) from public, anon;
grant execute on function private.seat_in_hand(uuid, jsonb) to authenticated;

alter table public.hand_logs drop constraint hand_logs_visibility;
alter table public.hand_logs add constraint hand_logs_visibility
  check (visibility in ('private', 'table', 'person', 'hand'));

drop policy "hands: the author, the table or the one person read" on public.hand_logs;
create policy "hands: the author, the table, the one person or the hand's players read" on public.hand_logs
  for select to authenticated
  using (
    created_by = (select auth.uid())
    or (visibility = 'table' and private.is_in_table(table_id))
    or (visibility = 'person' and shared_with = (select auth.uid()) and private.is_in_table(table_id))
    or (visibility = 'hand' and private.seat_in_hand(table_id, setup -> 'inHand'))
  );

-- 2. Shared without the cards.
alter table public.hand_logs add column cards_hidden boolean not null default false;
alter table public.hand_logs add constraint hand_logs_no_cards_when_hidden check (
  not cards_hidden
  or not jsonb_path_exists(events, '$[*] ? ((@.t == "mine" || @.t == "shown") && exists(@.cards))')
);
grant insert (cards_hidden) on public.hand_logs to authenticated;
grant update (cards_hidden) on public.hand_logs to authenticated;

create table public.hand_secrets (
  hand_id uuid primary key references public.hand_logs (id) on delete cascade,
  created_by uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  events jsonb not null constraint hand_secrets_events check (jsonb_typeof(events) = 'array' and octet_length(events::text) <= 50000)
);
create index hand_secrets_created_by_idx on public.hand_secrets (created_by);

alter table public.hand_secrets enable row level security;

-- Only the author of the hand, for their own hands.
create policy "hand secrets: the author reads" on public.hand_secrets
  for select to authenticated
  using (created_by = (select auth.uid()));

create policy "hand secrets: the author adds, for their own hand" on public.hand_secrets
  for insert to authenticated
  with check (
    created_by = (select auth.uid())
    and exists (select 1 from public.hand_logs h where h.id = hand_id and h.created_by = (select auth.uid()))
  );

create policy "hand secrets: the author changes" on public.hand_secrets
  for update to authenticated
  using (created_by = (select auth.uid()))
  with check (created_by = (select auth.uid()));

create policy "hand secrets: the author deletes" on public.hand_secrets
  for delete to authenticated
  using (created_by = (select auth.uid()));

revoke all on public.hand_secrets from public, anon, authenticated;
grant select, delete on public.hand_secrets to authenticated;
grant insert (hand_id, events) on public.hand_secrets to authenticated;
grant update (events) on public.hand_secrets to authenticated;
