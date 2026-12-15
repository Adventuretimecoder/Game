-- minigames_social (applied 20261215213920)
insert into public.system_settings(key, value) values
  ('minigame_daily_coin_cap', '1500'),
  ('minigames', '{"fishing":{"min_s":55,"max_s":400,"max_score":40,"coins_per_point":5,"max_coins":200},"sled":{"min_s":40,"max_s":400,"max_score":80,"coins_per_point":3,"finish_bonus":25,"max_coins":250}}'),
  ('max_friends', '200');

create table public.game_sessions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  game text not null check (game in ('fishing','sled')),
  seed int not null, started_at timestamptz not null default now(), finished_at timestamptz,
  score int, coins int, valid boolean, reason text);
create index game_sessions_user_idx on public.game_sessions(user_id, started_at desc);
create table public.game_scores (user_id uuid not null references public.profiles(id) on delete cascade, game text not null, best int not null, plays int not null default 1, updated_at timestamptz not null default now(), primary key (user_id, game));
alter table public.game_sessions enable row level security;
alter table public.game_scores enable row level security;
create policy gs_own on public.game_sessions for select to authenticated using (user_id = auth.uid());

create or replace function public.start_game(p_game text) returns jsonb language plpgsql security definer set search_path = public as $$
declare v_uid uuid := auth.uid(); v_id uuid; v_seed int := floor(random() * 2000000000)::int;
begin
  if v_uid is null then raise exception 'Not signed in'; end if;
  if is_restricted(v_uid, 'suspend') then raise exception 'Account suspended'; end if;
  if p_game not in ('fishing','sled') then raise exception 'Unknown game'; end if;
  if exists (select 1 from game_sessions where user_id = v_uid and started_at > now() - interval '8 seconds') then raise exception 'Starting too fast'; end if;
  update game_sessions set finished_at = now(), valid = false, reason = 'abandoned' where user_id = v_uid and finished_at is null;
  insert into game_sessions(user_id, game, seed) values (v_uid, p_game, v_seed) returning id into v_id;
  return jsonb_build_object('session', v_id, 'seed', v_seed);
end $$;

create or replace function public.finish_game(p_session uuid, p_score int, p_finished boolean default true) returns jsonb language plpgsql security definer set search_path = public as $$
declare v_uid uuid := auth.uid(); s game_sessions; cfg jsonb; v_secs numeric; v_coins int := 0; v_today int; v_cap int := (select value::int from system_settings where key = 'minigame_daily_coin_cap'); v_reason text; v_best int;
begin
  select * into s from game_sessions where id = p_session and user_id = v_uid for update;
  if not found or s.finished_at is not null then raise exception 'Game session not found'; end if;
  cfg := (select value->s.game from system_settings where key = 'minigames');
  v_secs := extract(epoch from now() - s.started_at);
  p_score := greatest(0, coalesce(p_score, 0));
  if v_secs < (cfg->>'min_s')::numeric and p_finished then v_reason := 'finished too fast'; end if;
  if v_secs > (cfg->>'max_s')::numeric then v_reason := 'session too old'; end if;
  if p_score > (cfg->>'max_score')::int then v_reason := 'score not possible'; end if;
  if v_reason is null then
    v_coins := p_score * (cfg->>'coins_per_point')::int + case when p_finished then coalesce((cfg->>'finish_bonus')::int, 0) else 0 end;
    v_coins := least(v_coins, (cfg->>'max_coins')::int);
    select coalesce(sum(coins), 0) into v_today from game_sessions where user_id = v_uid and valid and finished_at > date_trunc('day', now());
    v_coins := greatest(0, least(v_coins, v_cap - v_today));
    if v_coins > 0 then perform _add_coins(v_uid, v_coins, 'minigame:' || s.game, s.id::text); end if;
    insert into game_scores(user_id, game, best) values (v_uid, s.game, p_score)
      on conflict (user_id, game) do update set best = greatest(game_scores.best, excluded.best), plays = game_scores.plays + 1, updated_at = now();
  end if;
  update game_sessions set finished_at = now(), score = p_score, coins = v_coins, valid = v_reason is null, reason = v_reason where id = s.id;
  select best into v_best from game_scores where user_id = v_uid and game = s.game;
  return jsonb_build_object('coins', v_coins, 'valid', v_reason is null, 'reason', v_reason, 'best', coalesce(v_best, 0), 'capped', v_reason is null and v_coins = 0 and p_score > 0);
end $$;

create or replace function public.get_leaderboard(p_game text) returns table(rank int, username text, best int, is_me boolean)
language sql stable security definer set search_path = public as $$
  select (row_number() over (order by g.best desc, g.updated_at))::int, p.username::text, g.best, g.user_id = auth.uid()
  from game_scores g join profiles p on p.id = g.user_id
  where g.game = p_game and not exists (select 1 from restrictions r where r.user_id = g.user_id and r.kind = 'suspend' and r.lifted_at is null and (r.ends_at is null or r.ends_at > now()))
  order by g.best desc, g.updated_at limit 10;
$$;

-- ---------- friends & blocks
create table public.friend_requests (
  from_user uuid not null references public.profiles(id) on delete cascade,
  to_user uuid not null references public.profiles(id) on delete cascade,
  status text not null default 'pending' check (status in ('pending','accepted','declined')),
  created_at timestamptz not null default now(), responded_at timestamptz,
  primary key (from_user, to_user), check (from_user <> to_user));
alter table public.friend_requests enable row level security;
create policy fr_party on public.friend_requests for select to authenticated using (auth.uid() in (from_user, to_user));
alter publication supabase_realtime add table public.friend_requests;

create or replace function public.friend_request(p_to uuid) returns text language plpgsql security definer set search_path = public as $$
declare v_uid uuid := auth.uid(); v_rev friend_requests;
begin
  if v_uid is null or v_uid = p_to then raise exception 'Not allowed'; end if;
  if is_blocked_between(v_uid, p_to) then raise exception 'You cannot add this player'; end if;
  if (select count(*) from friend_requests where status = 'accepted' and v_uid in (from_user, to_user)) >= (select value::int from system_settings where key = 'max_friends') then raise exception 'Your friend list is full'; end if;
  if (select count(*) from friend_requests where from_user = v_uid and created_at > now() - interval '10 minutes') >= 20 then raise exception 'Too many requests, try later'; end if;
  select * into v_rev from friend_requests where from_user = p_to and to_user = v_uid;
  if found and v_rev.status = 'pending' then
    update friend_requests set status = 'accepted', responded_at = now() where from_user = p_to and to_user = v_uid; return 'accepted';
  end if;
  if exists (select 1 from friend_requests where status = 'accepted' and ((from_user = v_uid and to_user = p_to) or (from_user = p_to and to_user = v_uid))) then return 'already'; end if;
  insert into friend_requests(from_user, to_user) values (v_uid, p_to)
    on conflict (from_user, to_user) do update set status = 'pending', created_at = now(), responded_at = null where friend_requests.status = 'declined';
  return 'sent';
end $$;
create or replace function public.friend_respond(p_from uuid, p_accept boolean) returns void language plpgsql security definer set search_path = public as $$
begin
  update friend_requests set status = case when p_accept then 'accepted' else 'declined' end, responded_at = now()
   where from_user = p_from and to_user = auth.uid() and status = 'pending';
end $$;
create or replace function public.friend_remove(p_other uuid) returns void language sql security definer set search_path = public as $$
  delete from friend_requests where (from_user = auth.uid() and to_user = p_other) or (from_user = p_other and to_user = auth.uid());
$$;
create or replace function public.get_friends() returns table(id uuid, username text, color text, state text, last_room text, online boolean)
language sql stable security definer set search_path = public as $$
  select p.id, p.username::text, p.color,
    case when f.status = 'accepted' then 'friend' when f.to_user = auth.uid() then 'incoming' else 'outgoing' end,
    case when f.status = 'accepted' then p.last_room end, coalesce(f.status = 'accepted' and p.last_seen > now() - interval '5 minutes', false)
  from friend_requests f join profiles p on p.id = case when f.from_user = auth.uid() then f.to_user else f.from_user end
  where auth.uid() in (f.from_user, f.to_user) and f.status in ('accepted','pending')
  order by 4, 6 desc, 2;
$$;
create or replace function public.block_user(p_id uuid) returns void language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() = p_id then raise exception 'Not allowed'; end if;
  insert into blocks(user_id, blocked_id) values (auth.uid(), p_id) on conflict do nothing;
  delete from friend_requests where (from_user = auth.uid() and to_user = p_id) or (from_user = p_id and to_user = auth.uid());
  update trades set status = 'cancelled', cancelled_by = auth.uid(), updated_at = now() where status in ('requested','open') and ((a = auth.uid() and b = p_id) or (a = p_id and b = auth.uid()));
end $$;
create or replace function public.unblock_user(p_id uuid) returns void language sql security definer set search_path = public as $$
  delete from blocks where user_id = auth.uid() and blocked_id = p_id;
$$;
create or replace function public.get_blocks() returns table(id uuid, username text) language sql stable security definer set search_path = public as $$
  select p.id, p.username::text from blocks b join profiles p on p.id = b.blocked_id where b.user_id = auth.uid();
$$;
create or replace function public.heartbeat() returns void language sql security definer set search_path = public as $$
  update profiles set last_seen = now() where id = auth.uid();
$$;
create or replace function public.set_last_room(p_room text) returns void language sql security definer set search_path = public as $$
  update profiles set last_room = p_room, last_seen = now() where id = auth.uid() and exists (select 1 from rooms where id = p_room);
$$;

grant execute on function public.start_game(text), public.finish_game(uuid, int, boolean), public.get_leaderboard(text),
  public.friend_request(uuid), public.friend_respond(uuid, boolean), public.friend_remove(uuid), public.get_friends(),
  public.block_user(uuid), public.unblock_user(uuid), public.get_blocks(), public.heartbeat(), public.set_last_room(text) to authenticated;;
