-- economy_trading (applied 20261215213538)
insert into public.system_settings(key, value) values
  ('daily_reward', '{"base":100,"streak_bonus":20,"max_streak":7}'),
  ('trade_min_account_hours', '1'),
  ('trade_confirm_seconds', '5'),
  ('trade_requests_per_10min', '10'),
  ('shop_max_copies', '3'),
  ('rarity_value', '{"common":100,"uncommon":200,"rare":500,"epic":1500,"legendary":2500,"mythic":5000,"limited":4000}');

create table public.blocks (
  user_id uuid not null references public.profiles(id) on delete cascade,
  blocked_id uuid not null references public.profiles(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (user_id, blocked_id), check (user_id <> blocked_id));
alter table public.blocks enable row level security;
create policy blocks_own on public.blocks for select to authenticated using (user_id = auth.uid());
create or replace function public.is_blocked_between(a uuid, b uuid) returns boolean language sql stable security definer set search_path = public as $$
  select exists(select 1 from blocks where (user_id = a and blocked_id = b) or (user_id = b and blocked_id = a));
$$;

-- ---------- daily reward
create table public.daily_claims (user_id uuid not null references public.profiles(id) on delete cascade, day date not null, streak int not null, coins int not null, primary key (user_id, day));
alter table public.daily_claims enable row level security;
create policy daily_own on public.daily_claims for select to authenticated using (user_id = auth.uid());
create or replace function public.daily_status() returns jsonb language sql stable security definer set search_path = public as $$
  select jsonb_build_object('available', not exists(select 1 from daily_claims where user_id = auth.uid() and day = (now() at time zone 'utc')::date),
    'streak', coalesce((select streak from daily_claims where user_id = auth.uid() and day >= (now() at time zone 'utc')::date - 1 order by day desc limit 1), 0));
$$;
create or replace function public.claim_daily() returns jsonb language plpgsql security definer set search_path = public as $$
declare v_uid uuid := auth.uid(); v_today date := (now() at time zone 'utc')::date; v_prev int; v_streak int; v_cfg jsonb := (select value from system_settings where key = 'daily_reward'); v_coins int; v_bal bigint;
begin
  if v_uid is null then raise exception 'Not signed in'; end if;
  if is_restricted(v_uid, 'suspend') then raise exception 'Account suspended'; end if;
  select streak into v_prev from daily_claims where user_id = v_uid and day = v_today - 1;
  v_streak := least(coalesce(v_prev, 0) + 1, (v_cfg->>'max_streak')::int);
  v_coins := (v_cfg->>'base')::int + (v_streak - 1) * (v_cfg->>'streak_bonus')::int;
  insert into daily_claims(user_id, day, streak, coins) values (v_uid, v_today, v_streak, v_coins);
  v_bal := _add_coins(v_uid, v_coins, 'daily_reward', v_today::text);
  return jsonb_build_object('coins', v_coins, 'streak', v_streak, 'balance', v_bal);
exception when unique_violation then raise exception 'You already claimed today''s reward';
end $$;

-- ---------- shop
create or replace function public.get_shop() returns table(id text, name text, slot text, rarity text, price int, description text, owned int)
language sql stable security definer set search_path = public as $$
  select i.id, i.name, i.slot, i.rarity, i.price, i.description, (select count(*)::int from inventory v where v.owner_id = auth.uid() and v.item_id = i.id)
  from items i where i.in_shop and not i.retired and i.price is not null order by i.price;
$$;
create or replace function public.buy_item(p_item text) returns jsonb language plpgsql security definer set search_path = public as $$
declare v_uid uuid := auth.uid(); v_it items; v_have int; v_coins bigint; v_frozen boolean; v_inv bigint;
begin
  if v_uid is null then raise exception 'Not signed in'; end if;
  if is_restricted(v_uid, 'suspend') then raise exception 'Account suspended'; end if;
  select * into v_it from items where id = p_item and in_shop and not retired and price is not null;
  if not found then raise exception 'That item is not for sale'; end if;
  select coins, frozen into v_coins, v_frozen from wallets where user_id = v_uid for update;
  if v_frozen then raise exception 'Your coins are frozen. Please contact support.'; end if;
  if v_coins < v_it.price then raise exception 'Not enough Snow Coins'; end if;
  select count(*) into v_have from inventory where owner_id = v_uid and item_id = p_item;
  if v_have >= (select value::int from system_settings where key = 'shop_max_copies') then raise exception 'You already have the most copies allowed'; end if;
  perform _add_coins(v_uid, -v_it.price, 'shop_purchase', p_item);
  v_inv := _grant_item(v_uid, p_item, 'shop_purchase', null);
  return jsonb_build_object('inv_id', v_inv, 'balance', (select coins from wallets where user_id = v_uid));
end $$;

-- ---------- trading
create table public.trades (
  id bigint generated always as identity primary key,
  code text generated always as ('TR-' || (id + 58000)::text) stored,
  a uuid not null references public.profiles(id) on delete cascade,
  b uuid not null references public.profiles(id) on delete cascade,
  status text not null default 'requested' check (status in ('requested','open','confirming','completed','cancelled','declined','failed','expired')),
  a_coins bigint not null default 0 check (a_coins >= 0), b_coins bigint not null default 0 check (b_coins >= 0),
  a_locked boolean not null default false, b_locked boolean not null default false,
  a_locked_at timestamptz, b_locked_at timestamptz,
  a_confirmed boolean not null default false, b_confirmed boolean not null default false,
  confirm_at timestamptz, room_id text, fail_reason text, cancelled_by uuid,
  created_at timestamptz not null default now(), updated_at timestamptz not null default now(), completed_at timestamptz,
  check (a <> b));
create index trades_a_idx on public.trades(a, created_at desc);
create index trades_b_idx on public.trades(b, created_at desc);
create unique index trades_code_idx on public.trades(code);
create table public.trade_items (
  trade_id bigint not null references public.trades(id) on delete cascade,
  inventory_id bigint not null references public.inventory(id),
  from_user uuid not null,
  primary key (trade_id, inventory_id));
create table public.trade_events (
  id bigint generated always as identity primary key, trade_id bigint not null references public.trades(id) on delete cascade,
  user_id uuid, event text not null, detail jsonb, created_at timestamptz not null default now());
create table public.trade_alerts (
  id bigint generated always as identity primary key, trade_id bigint references public.trades(id), user_id uuid references public.profiles(id),
  kind text not null, reason text not null, status text not null default 'open' check (status in ('open','dismissed','escalated','investigating')),
  reviewed_by uuid, created_at timestamptz not null default now());
alter table public.trades enable row level security;
alter table public.trade_items enable row level security;
alter table public.trade_events enable row level security;
alter table public.trade_alerts enable row level security;
create policy trades_party on public.trades for select to authenticated using (auth.uid() in (a, b));
alter publication supabase_realtime add table public.trades;

create or replace function public._trade_value(p_items bigint[]) returns int language sql stable security definer set search_path = public as $$
  select coalesce(sum(coalesce(it.price, (select (value->>it.rarity)::int from system_settings where key = 'rarity_value'))), 0)::int
  from inventory i join items it on it.id = i.item_id where i.id = any(p_items);
$$;

create or replace function public._my_trade(p_trade bigint, p_for_update boolean default false) returns public.trades language plpgsql security definer set search_path = public as $$
declare t trades;
begin
  if p_for_update then select * into t from trades where id = p_trade for update; else select * into t from trades where id = p_trade; end if;
  if not found or auth.uid() not in (t.a, t.b) then raise exception 'Trade not found'; end if;
  return t;
end $$;

create or replace function public.trade_request(p_to uuid, p_room text default null) returns bigint language plpgsql security definer set search_path = public as $$
declare v_uid uuid := auth.uid(); v_id bigint; v_hours int := (select value::int from system_settings where key = 'trade_min_account_hours');
begin
  if v_uid is null then raise exception 'Not signed in'; end if;
  if v_uid = p_to then raise exception 'You cannot trade with yourself'; end if;
  if not exists (select 1 from profiles where id = p_to) then raise exception 'Player not found'; end if;
  if is_restricted(v_uid, 'trade') then raise exception 'Your trading is restricted right now'; end if;
  if is_restricted(p_to, 'trade') then raise exception 'That player cannot trade right now'; end if;
  if is_blocked_between(v_uid, p_to) then raise exception 'You cannot trade with this player'; end if;
  if (select created_at from profiles where id = v_uid) > now() - make_interval(hours => v_hours) then raise exception 'New accounts can trade after % hour(s)', v_hours; end if;
  if (select count(*) from trades where a = v_uid and created_at > now() - interval '10 minutes') >= (select value::int from system_settings where key = 'trade_requests_per_10min') then raise exception 'Too many trade requests. Try again soon.'; end if;
  update trades set status = 'expired', updated_at = now() where status in ('requested','open') and updated_at < now() - interval '15 minutes' and (a in (v_uid, p_to) or b in (v_uid, p_to));
  if exists (select 1 from trades where status in ('requested','open','confirming') and (a in (v_uid, p_to) or b in (v_uid, p_to))) then raise exception 'One of you is already in a trade'; end if;
  insert into trades(a, b, room_id) values (v_uid, p_to, p_room) returning id into v_id;
  insert into trade_events(trade_id, user_id, event) values (v_id, v_uid, 'requested');
  return v_id;
end $$;

create or replace function public.trade_respond(p_trade bigint, p_accept boolean) returns void language plpgsql security definer set search_path = public as $$
declare t trades := _my_trade(p_trade, true);
begin
  if t.b <> auth.uid() or t.status <> 'requested' then raise exception 'This trade request is no longer active'; end if;
  update trades set status = case when p_accept then 'open' else 'declined' end, updated_at = now() where id = p_trade;
  insert into trade_events(trade_id, user_id, event) values (p_trade, auth.uid(), case when p_accept then 'accepted' else 'declined' end);
end $$;

create or replace function public.trade_set_offer(p_trade bigint, p_items bigint[], p_coins bigint) returns void language plpgsql security definer set search_path = public as $$
declare v_uid uuid := auth.uid(); t trades := _my_trade(p_trade, true); v_side text; v_n int;
begin
  if t.status <> 'open' then raise exception 'This trade is not open'; end if;
  v_side := case when v_uid = t.a then 'a' else 'b' end;
  if (v_side = 'a' and t.a_locked) or (v_side = 'b' and t.b_locked) then raise exception 'Unlock is not possible. Cancel the trade to change your offer.'; end if;
  p_items := coalesce(p_items, '{}'); p_coins := coalesce(p_coins, 0);
  if p_coins < 0 or p_coins > (select coins from wallets where user_id = v_uid) then raise exception 'You do not have that many coins'; end if;
  if array_length(p_items, 1) > 9 then raise exception 'Up to 9 items per trade'; end if;
  select count(*) into v_n from inventory i join items it on it.id = i.item_id
    where i.id = any(p_items) and i.owner_id = v_uid and not i.frozen and it.tradable and not it.retired;
  if v_n <> coalesce(array_length(p_items, 1), 0) then raise exception 'Some of those items cannot be traded'; end if;
  if exists (select 1 from trade_items ti join trades x on x.id = ti.trade_id where ti.inventory_id = any(p_items) and x.id <> p_trade and x.status in ('open','confirming')) then raise exception 'An item is already in another trade'; end if;
  delete from trade_items where trade_id = p_trade and from_user = v_uid;
  insert into trade_items(trade_id, inventory_id, from_user) select p_trade, unnest(p_items), v_uid;
  -- any change resets both sides so nobody can swap items after the other locked
  update trades set a_coins = case when v_side = 'a' then p_coins else a_coins end, b_coins = case when v_side = 'b' then p_coins else b_coins end,
    a_locked = false, b_locked = false, a_confirmed = false, b_confirmed = false, updated_at = now() where id = p_trade;
  insert into trade_events(trade_id, user_id, event, detail) values (p_trade, v_uid, 'offer', jsonb_build_object('items', p_items, 'coins', p_coins));
end $$;

create or replace function public.trade_lock(p_trade bigint) returns void language plpgsql security definer set search_path = public as $$
declare v_uid uuid := auth.uid(); t trades := _my_trade(p_trade, true);
begin
  if t.status <> 'open' then raise exception 'This trade is not open'; end if;
  if v_uid = t.a then update trades set a_locked = true, a_locked_at = now(), updated_at = now() where id = p_trade;
  else update trades set b_locked = true, b_locked_at = now(), updated_at = now() where id = p_trade; end if;
  insert into trade_events(trade_id, user_id, event) values (p_trade, v_uid, 'locked');
end $$;

create or replace function public.trade_confirm(p_trade bigint) returns void language plpgsql security definer set search_path = public as $$
declare v_uid uuid := auth.uid(); t trades := _my_trade(p_trade, true);
begin
  if t.status <> 'open' then raise exception 'This trade is not open'; end if;
  if not (t.a_locked and t.b_locked) then raise exception 'Both players must lock first'; end if;
  if not exists (select 1 from trade_items where trade_id = p_trade) and t.a_coins = 0 and t.b_coins = 0 then raise exception 'The trade is empty'; end if;
  if v_uid = t.a then update trades set a_confirmed = true where id = p_trade; else update trades set b_confirmed = true where id = p_trade; end if;
  update trades set status = 'confirming', confirm_at = now() + make_interval(secs => (select value::int from system_settings where key = 'trade_confirm_seconds')), updated_at = now()
    where id = p_trade and a_confirmed and b_confirmed;
  insert into trade_events(trade_id, user_id, event) values (p_trade, v_uid, 'confirmed');
end $$;

create or replace function public.trade_cancel(p_trade bigint) returns void language plpgsql security definer set search_path = public as $$
declare t trades := _my_trade(p_trade, true);
begin
  if t.status in ('completed','cancelled','declined','failed','expired') then return; end if;
  update trades set status = 'cancelled', cancelled_by = auth.uid(), updated_at = now() where id = p_trade;
  insert into trade_events(trade_id, user_id, event) values (p_trade, auth.uid(), 'cancelled');
end $$;

create or replace function public.trade_finalize(p_trade bigint) returns text language plpgsql security definer set search_path = public as $$
declare t trades := _my_trade(p_trade, true); v_bad text; r record; a_items bigint[]; b_items bigint[]; va int; vb int;
begin
  if t.status = 'completed' then return 'completed'; end if;
  if t.status <> 'confirming' then raise exception 'This trade is not ready'; end if;
  if now() < t.confirm_at then raise exception 'Safety timer still running'; end if;
  perform 1 from wallets where user_id in (t.a, t.b) order by user_id for update;
  perform 1 from inventory where id in (select inventory_id from trade_items where trade_id = p_trade) order by id for update;
  select array_agg(inventory_id) filter (where from_user = t.a), array_agg(inventory_id) filter (where from_user = t.b) into a_items, b_items from trade_items where trade_id = p_trade;
  a_items := coalesce(a_items, '{}'); b_items := coalesce(b_items, '{}');
  if is_restricted(t.a, 'trade') or is_restricted(t.b, 'trade') then v_bad := 'A player is restricted from trading'; end if;
  if v_bad is null and exists (select 1 from trade_items ti join inventory i on i.id = ti.inventory_id join items it on it.id = i.item_id
     where ti.trade_id = p_trade and (i.owner_id <> ti.from_user or i.frozen or not it.tradable)) then v_bad := 'An item changed or was frozen'; end if;
  if v_bad is null and ((select coins from wallets where user_id = t.a) < t.a_coins or (select coins from wallets where user_id = t.b) < t.b_coins) then v_bad := 'Not enough coins'; end if;
  if v_bad is null and ((select frozen from wallets where user_id = t.a) and t.a_coins > 0 or (select frozen from wallets where user_id = t.b) and t.b_coins > 0) then v_bad := 'Coins are frozen'; end if;
  if v_bad is not null then
    update trades set status = 'failed', fail_reason = v_bad, updated_at = now() where id = p_trade;
    insert into trade_events(trade_id, event, detail) values (p_trade, 'failed', jsonb_build_object('reason', v_bad));
    return 'failed: ' || v_bad;
  end if;
  update inventory set owner_id = t.b where id = any(a_items);
  update inventory set owner_id = t.a where id = any(b_items);
  insert into item_history(inventory_id, from_user, to_user, reason, ref) select x, t.a, t.b, 'trade', t.code from unnest(a_items) x;
  insert into item_history(inventory_id, from_user, to_user, reason, ref) select x, t.b, t.a, 'trade', t.code from unnest(b_items) x;
  -- unequip anything that left its owner
  update profiles p set equipped = coalesce((select jsonb_object_agg(e.key, e.value) from jsonb_each(p.equipped) e where not ((e.value)::text::bigint = any(a_items || b_items))), '{}'::jsonb) where p.id in (t.a, t.b);
  if t.a_coins > 0 then perform _add_coins(t.a, -t.a_coins, 'trade', t.code); perform _add_coins(t.b, t.a_coins, 'trade', t.code); end if;
  if t.b_coins > 0 then perform _add_coins(t.b, -t.b_coins, 'trade', t.code); perform _add_coins(t.a, t.b_coins, 'trade', t.code); end if;
  update trades set status = 'completed', completed_at = now(), updated_at = now() where id = p_trade;
  insert into trade_events(trade_id, event) values (p_trade, 'completed');
  -- automated protection: flag for staff review, never auto-punish
  va := _trade_value(a_items) + t.a_coins; vb := _trade_value(b_items) + t.b_coins;
  if (va = 0 and vb >= 500) or (vb = 0 and va >= 500) then
    insert into trade_alerts(trade_id, user_id, kind, reason) values (p_trade, case when va = 0 then t.a else t.b end, 'one_sided', format('One-sided trade: %s value went one way, nothing came back', greatest(va, vb)));
  end if;
  if (select created_at from profiles where id = t.a) > now() - interval '3 days' and vb >= 1000 then
    insert into trade_alerts(trade_id, user_id, kind, reason) values (p_trade, t.a, 'new_account_high_value', format('Account under 3 days old received %s value', vb)); end if;
  if (select created_at from profiles where id = t.b) > now() - interval '3 days' and va >= 1000 then
    insert into trade_alerts(trade_id, user_id, kind, reason) values (p_trade, t.b, 'new_account_high_value', format('Account under 3 days old received %s value', va)); end if;
  if (select count(*) from trades where status = 'completed' and (a = t.a or b = t.a) and completed_at > now() - interval '1 hour') >= 15 then
    insert into trade_alerts(trade_id, user_id, kind, reason) values (p_trade, t.a, 'high_volume', '15+ trades in the last hour'); end if;
  return 'completed';
end $$;

create or replace function public.get_trade(p_trade bigint) returns jsonb language plpgsql stable security definer set search_path = public as $$
declare t trades := _my_trade(p_trade);
begin
  return jsonb_build_object('id', t.id, 'code', t.code, 'status', t.status, 'a', t.a, 'b', t.b,
    'a_name', (select username from profiles where id = t.a), 'b_name', (select username from profiles where id = t.b),
    'a_coins', t.a_coins, 'b_coins', t.b_coins, 'a_locked', t.a_locked, 'b_locked', t.b_locked, 'a_confirmed', t.a_confirmed, 'b_confirmed', t.b_confirmed,
    'confirm_at', t.confirm_at, 'fail_reason', t.fail_reason,
    'items', coalesce((select jsonb_agg(jsonb_build_object('inv_id', i.id, 'item_id', it.id, 'name', it.name, 'rarity', it.rarity, 'from', ti.from_user))
                        from trade_items ti join inventory i on i.id = ti.inventory_id join items it on it.id = i.item_id where ti.trade_id = t.id), '[]'::jsonb));
end $$;

create or replace function public.get_my_trades() returns table(id bigint, code text, status text, other text, created_at timestamptz, completed_at timestamptz)
language sql stable security definer set search_path = public as $$
  select t.id, t.code, t.status, (select username::text from profiles where id = case when t.a = auth.uid() then t.b else t.a end), t.created_at, t.completed_at
  from trades t where auth.uid() in (t.a, t.b) order by t.created_at desc limit 50;
$$;

revoke execute on all functions in schema public from public, anon, authenticated;
grant execute on function public.username_available(text) to anon, authenticated;
grant execute on function public.handle_new_user() to supabase_auth_admin;
grant execute on function public.get_me(), public.get_my_inventory(), public.set_avatar(text, jsonb), public.get_avatars(uuid[]), public.get_room_chat(text), public.send_chat(text, text),
  public.daily_status(), public.claim_daily(), public.get_shop(), public.buy_item(text),
  public.trade_request(uuid, text), public.trade_respond(bigint, boolean), public.trade_set_offer(bigint, bigint[], bigint), public.trade_lock(bigint),
  public.trade_confirm(bigint), public.trade_cancel(bigint), public.trade_finalize(bigint), public.get_trade(bigint), public.get_my_trades() to authenticated;;
