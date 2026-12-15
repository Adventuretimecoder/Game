-- Project Snowfall · Phase 1 core schema
create extension if not exists citext;

-- ---------- settings
create table public.system_settings (
  key text primary key,
  value jsonb not null,
  updated_at timestamptz not null default now()
);
insert into public.system_settings(key, value) values
  ('starting_coins', '500'),
  ('chat_max_len', '120'),
  ('chat_rate', '{"burst":5,"window_s":10,"min_gap_ms":800}'),
  ('maintenance', 'false');

-- ---------- rooms
create table public.rooms (
  id text primary key,
  name text not null,
  capacity int not null default 60 check (capacity > 0),
  description text not null default '',
  enabled boolean not null default true
);
insert into public.rooms(id, name, capacity, description) values
  ('town_square','Town Square',80,'The heart of Snowfall Island.'),
  ('cocoa_cafe','Cocoa Café',40,'Warm up by the fire with a mug of cocoa.'),
  ('boutique','Snowflake Boutique',40,'The latest outfits for every Pip.'),
  ('ski_village','Ski Village',60,'Lifts, a lodge and the Sled Race.'),
  ('dock','Dock',50,'Boats, waves and the Fishing Pier.');

-- ---------- profiles
create table public.profiles (
  id uuid primary key references auth.users on delete cascade,
  username citext not null unique check (username ~ '^[A-Za-z0-9_]{3,16}$'),
  color text not null default 'sky' check (color in ('sky','berry','mint','sunny','grape','bubblegum','tangerine','lagoon','midnight','cocoa')),
  equipped jsonb not null default '{}'::jsonb,
  bio text not null default '' check (char_length(bio) <= 200),
  status_message text not null default '' check (char_length(status_message) <= 60),
  last_room text references public.rooms(id),
  created_at timestamptz not null default now(),
  last_seen timestamptz
);
create table public.reserved_names (name citext primary key);
insert into public.reserved_names values ('admin'),('administrator'),('staff'),('moderator'),('mod'),('support'),('snowfall'),('system'),('owner'),('official');

-- ---------- items & inventory
create table public.items (
  id text primary key,
  name text not null,
  slot text not null check (slot in ('head','face','neck','feet','pet','furniture','badge')),
  rarity text not null check (rarity in ('common','uncommon','rare','epic','legendary','mythic','limited')),
  price int check (price is null or price >= 0),
  tradable boolean not null default true,
  in_shop boolean not null default false,
  retired boolean not null default false,
  description text not null default ''
);
insert into public.items(id,name,slot,rarity,price,in_shop,description) values
  ('beanie_green','Green Knit Beanie','head','common',100,true,'A cozy knit beanie with a pom.'),
  ('beanie_blue','Blue Knit Beanie','head','common',100,true,'A cozy knit beanie with a pom.'),
  ('beanie_red','Red Knit Beanie','head','uncommon',180,true,'A cozy red beanie.'),
  ('party_hat','Party Hat','head','uncommon',220,true,'For every celebration.'),
  ('flower_crown','Flower Crown','head','rare',450,true,'Fresh spring flowers, somehow.'),
  ('headphones','Purple Headphones','head','rare',500,true,'Hear the island beat.'),
  ('crown_silver','Silver Crown','head','epic',1500,true,'Shiny and regal.'),
  ('crown_gold','Golden Crown','head','legendary',2400,false,'Extremely rare.'),
  ('glasses_round','Round Glasses','face','common',120,true,'Very scholarly.'),
  ('scarf_red','Red Striped Scarf','neck','common',120,true,'Warm and stripy.'),
  ('scarf_green','Green Striped Scarf','neck','common',120,true,'Warm and stripy.'),
  ('bow_tie','Purple Bow Tie','neck','uncommon',200,true,'Dapper.'),
  ('boots_brown','Brown Snow Boots','feet','common',150,true,'Laced and toasty.'),
  ('boots_blue','Blue Snow Boots','feet','uncommon',200,true,'Laced and toasty.');

create table public.inventory (
  id bigint generated always as identity primary key,
  owner_id uuid not null references public.profiles(id) on delete cascade,
  item_id text not null references public.items(id),
  acquired_at timestamptz not null default now(),
  source text not null,
  frozen boolean not null default false,
  frozen_reason text
);
create index inventory_owner_idx on public.inventory(owner_id);

create table public.item_history (
  id bigint generated always as identity primary key,
  inventory_id bigint not null references public.inventory(id) on delete cascade,
  from_user uuid,
  to_user uuid,
  reason text not null,
  ref text,
  staff_id uuid,
  created_at timestamptz not null default now()
);
create index item_history_inv_idx on public.item_history(inventory_id);

-- ---------- currency
create table public.wallets (
  user_id uuid primary key references public.profiles(id) on delete cascade,
  coins bigint not null default 0 check (coins >= 0),
  frozen boolean not null default false,
  updated_at timestamptz not null default now()
);
create table public.coin_ledger (
  id bigint generated always as identity primary key,
  user_id uuid not null references public.profiles(id) on delete cascade,
  delta bigint not null,
  balance_after bigint not null,
  reason text not null,
  ref text,
  staff_id uuid,
  created_at timestamptz not null default now()
);
create index coin_ledger_user_idx on public.coin_ledger(user_id, created_at desc);

-- internal helpers (never callable by clients)
create or replace function public._add_coins(p_user uuid, p_delta bigint, p_reason text, p_ref text default null, p_staff uuid default null)
returns bigint language plpgsql security definer set search_path = public as $$
declare v_bal bigint;
begin
  update wallets set coins = coins + p_delta, updated_at = now()
   where user_id = p_user returning coins into v_bal;
  if v_bal is null then raise exception 'wallet missing'; end if;
  insert into coin_ledger(user_id, delta, balance_after, reason, ref, staff_id) values (p_user, p_delta, v_bal, p_reason, p_ref, p_staff);
  return v_bal;
end $$;

create or replace function public._grant_item(p_user uuid, p_item text, p_source text, p_ref text default null, p_staff uuid default null)
returns bigint language plpgsql security definer set search_path = public as $$
declare v_id bigint;
begin
  insert into inventory(owner_id, item_id, source) values (p_user, p_item, p_source) returning id into v_id;
  insert into item_history(inventory_id, from_user, to_user, reason, ref, staff_id) values (v_id, null, p_user, p_source, p_ref, p_staff);
  return v_id;
end $$;

-- ---------- restrictions (filled by moderation in Phase 4; enforced from Phase 1)
create table public.restrictions (
  id bigint generated always as identity primary key,
  user_id uuid not null references public.profiles(id) on delete cascade,
  kind text not null check (kind in ('chat','trade','suspend','room')),
  ends_at timestamptz,
  reason text not null,
  action_id bigint,
  created_by uuid,
  created_at timestamptz not null default now(),
  lifted_at timestamptz,
  lifted_by uuid
);
create index restrictions_user_idx on public.restrictions(user_id) where lifted_at is null;

create or replace function public.is_restricted(p_user uuid, p_kind text)
returns boolean language sql stable security definer set search_path = public as $$
  select exists(select 1 from restrictions where user_id = p_user and lifted_at is null
                and (kind = p_kind or kind = 'suspend') and (ends_at is null or ends_at > now()));
$$;

-- ---------- chat
create table public.chat_messages (
  id bigint generated always as identity primary key,
  room_id text not null references public.rooms(id),
  user_id uuid not null references public.profiles(id) on delete cascade,
  body text not null,
  status text not null default 'visible' check (status in ('visible','hidden')),
  created_at timestamptz not null default now()
);
create index chat_room_time_idx on public.chat_messages(room_id, created_at desc);
create index chat_user_time_idx on public.chat_messages(user_id, created_at desc);

create table public.chat_filter (
  term text primary key,
  action text not null check (action in ('mask','block')),
  severity int not null default 1
);
insert into public.chat_filter(term, action, severity) values
  ('damn','mask',1),('crap','mask',1),('stupid','mask',1),('idiot','mask',2),('dumb','mask',1),('loser','mask',2),
  ('shut up','mask',1),('kys','block',3),('kill yourself','block',3),('hate you','block',2),('nobody likes you','block',2),
  ('send nudes','block',3),('whats your address','block',3),('what''s your address','block',3),('snapchat','block',2),('discord','block',2),('instagram','block',2);

create table public.chat_moderation_events (
  id bigint generated always as identity primary key,
  user_id uuid not null references public.profiles(id) on delete cascade,
  room_id text,
  body text not null,
  rule text not null,
  message_id bigint,
  created_at timestamptz not null default now()
);

create or replace function public.send_chat(p_room text, p_body text)
returns public.chat_messages language plpgsql security definer set search_path = public as $$
declare
  v_uid uuid := auth.uid();
  v_body text := btrim(regexp_replace(coalesce(p_body,''), '\s+', ' ', 'g'));
  v_rate jsonb := (select value from system_settings where key = 'chat_rate');
  v_max int := (select value::int from system_settings where key = 'chat_max_len');
  v_last timestamptz; v_cnt int; r record; v_row chat_messages;
begin
  if v_uid is null then raise exception 'Not signed in'; end if;
  if not exists (select 1 from rooms where id = p_room and enabled) then raise exception 'Unknown room'; end if;
  if char_length(v_body) = 0 then raise exception 'Empty message'; end if;
  if char_length(v_body) > v_max then raise exception 'Message is too long'; end if;
  if is_restricted(v_uid, 'chat') then raise exception 'Your chat is restricted right now'; end if;
  select max(created_at), count(*) filter (where created_at > now() - make_interval(secs => (v_rate->>'window_s')::int))
    into v_last, v_cnt from chat_messages where user_id = v_uid and created_at > now() - interval '1 minute';
  if v_last is not null and v_last > now() - make_interval(secs => (v_rate->>'min_gap_ms')::numeric / 1000) then raise exception 'Slow down a little!'; end if;
  if v_cnt >= (v_rate->>'burst')::int then raise exception 'Slow down a little!'; end if;
  -- links and personal info
  if v_body ~* '(https?://|www\.|\.(com|net|org|gg|io|xyz|ly)\M)' then
    insert into chat_moderation_events(user_id, room_id, body, rule) values (v_uid, p_room, v_body, 'link');
    raise exception 'Links are not allowed in chat';
  end if;
  if v_body ~ '\d{3}[\s.-]?\d{3}[\s.-]?\d{4}' or v_body ~* '[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}' then
    insert into chat_moderation_events(user_id, room_id, body, rule) values (v_uid, p_room, v_body, 'personal_info');
    raise exception 'Keep personal info private!';
  end if;
  for r in select * from chat_filter loop
    if v_body ~* ('\m' || regexp_replace(r.term, '([.^$*+?()\[\]{}|\\])', '\\\1', 'g') || '\M') then
      if r.action = 'block' then
        insert into chat_moderation_events(user_id, room_id, body, rule) values (v_uid, p_room, v_body, 'filter:' || r.term);
        raise exception 'That message is not allowed';
      else
        v_body := regexp_replace(v_body, '\m' || r.term || '\M', repeat('*', char_length(r.term)), 'gi');
      end if;
    end if;
  end loop;
  insert into chat_messages(room_id, user_id, body) values (p_room, v_uid, v_body) returning * into v_row;
  update profiles set last_room = p_room, last_seen = now() where id = v_uid;
  return v_row;
end $$;

-- ---------- signup trigger
create or replace function public.handle_new_user()
returns trigger language plpgsql security definer set search_path = public as $$
declare v_name text := coalesce(new.raw_user_meta_data->>'username', 'pip' || substr(new.id::text, 1, 8));
        v_color text := coalesce(new.raw_user_meta_data->>'color', 'sky');
        v_inv bigint; v_start int := (select value::int from system_settings where key = 'starting_coins');
begin
  if exists (select 1 from reserved_names where name = v_name::citext) then raise exception 'That username is reserved'; end if;
  if v_color not in ('sky','berry','mint','sunny','grape','bubblegum','tangerine','lagoon','midnight','cocoa') then v_color := 'sky'; end if;
  insert into profiles(id, username, color) values (new.id, v_name, v_color);
  insert into wallets(user_id, coins) values (new.id, 0);
  perform _add_coins(new.id, v_start, 'starting_coins');
  v_inv := _grant_item(new.id, 'beanie_green', 'starter_gift');
  update profiles set equipped = jsonb_build_object('head', v_inv) where id = new.id;
  return new;
end $$;
create trigger on_auth_user_created after insert on auth.users for each row execute function public.handle_new_user();

-- ---------- player RPCs
create or replace function public.username_available(p_name text)
returns boolean language sql stable security definer set search_path = public as $$
  select p_name ~ '^[A-Za-z0-9_]{3,16}$'
     and not exists (select 1 from profiles where username = p_name::citext)
     and not exists (select 1 from reserved_names where name = p_name::citext);
$$;

create or replace function public.get_me()
returns jsonb language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'id', p.id, 'username', p.username, 'color', p.color, 'equipped', p.equipped, 'created_at', p.created_at,
    'coins', w.coins,
    'restrictions', coalesce((select jsonb_agg(jsonb_build_object('kind', kind, 'ends_at', ends_at, 'reason', reason))
                              from restrictions where user_id = p.id and lifted_at is null and (ends_at is null or ends_at > now())), '[]'::jsonb))
  from profiles p join wallets w on w.user_id = p.id where p.id = auth.uid();
$$;

create or replace function public.get_my_inventory()
returns table(inv_id bigint, item_id text, name text, slot text, rarity text, tradable boolean, frozen boolean, acquired_at timestamptz)
language sql stable security definer set search_path = public as $$
  select i.id, it.id, it.name, it.slot, it.rarity, it.tradable, i.frozen, i.acquired_at
  from inventory i join items it on it.id = i.item_id where i.owner_id = auth.uid() order by i.acquired_at desc;
$$;

create or replace function public.set_avatar(p_color text, p_equipped jsonb)
returns jsonb language plpgsql security definer set search_path = public as $$
declare v_uid uuid := auth.uid(); k text; v text; v_slot text; v_clean jsonb := '{}'::jsonb;
begin
  if v_uid is null then raise exception 'Not signed in'; end if;
  if p_color not in ('sky','berry','mint','sunny','grape','bubblegum','tangerine','lagoon','midnight','cocoa') then raise exception 'Unknown color'; end if;
  for k, v in select * from jsonb_each_text(coalesce(p_equipped, '{}'::jsonb)) loop
    if v is null or v = '' then continue; end if;
    select it.slot into v_slot from inventory i join items it on it.id = i.item_id where i.id = v::bigint and i.owner_id = v_uid;
    if v_slot is null then raise exception 'You do not own that item'; end if;
    if v_slot <> k then raise exception 'That item does not go there'; end if;
    v_clean := v_clean || jsonb_build_object(k, v::bigint);
  end loop;
  update profiles set color = p_color, equipped = v_clean where id = v_uid;
  return get_me();
end $$;

-- public avatar look for rendering other players (server-truth, not client-sent)
create or replace function public.get_avatars(p_ids uuid[])
returns table(id uuid, username text, color text, items text[])
language sql stable security definer set search_path = public as $$
  select p.id, p.username::text, p.color,
    coalesce(array(select i.item_id from jsonb_each_text(p.equipped) e join inventory i on i.id = e.value::bigint and i.owner_id = p.id), '{}')
  from profiles p where p.id = any(p_ids);
$$;

create or replace function public.get_room_chat(p_room text)
returns table(id bigint, user_id uuid, username text, body text, created_at timestamptz)
language sql stable security definer set search_path = public as $$
  select c.id, c.user_id, p.username::text, c.body, c.created_at from chat_messages c join profiles p on p.id = c.user_id
  where c.room_id = p_room and c.status = 'visible' and c.created_at > now() - interval '10 minutes'
  order by c.created_at desc limit 30;
$$;

-- ---------- RLS: everything locked; reads via policies, writes only via RPCs
alter table public.system_settings enable row level security;
alter table public.rooms enable row level security;
alter table public.profiles enable row level security;
alter table public.reserved_names enable row level security;
alter table public.items enable row level security;
alter table public.inventory enable row level security;
alter table public.item_history enable row level security;
alter table public.wallets enable row level security;
alter table public.coin_ledger enable row level security;
alter table public.restrictions enable row level security;
alter table public.chat_messages enable row level security;
alter table public.chat_filter enable row level security;
alter table public.chat_moderation_events enable row level security;

create policy rooms_read on public.rooms for select to authenticated using (true);
create policy items_read on public.items for select to authenticated, anon using (true);
create policy profiles_read on public.profiles for select to authenticated using (true);
create policy inventory_own on public.inventory for select to authenticated using (owner_id = auth.uid());
create policy wallet_own on public.wallets for select to authenticated using (user_id = auth.uid());
create policy ledger_own on public.coin_ledger for select to authenticated using (user_id = auth.uid());
create policy chat_read on public.chat_messages for select to authenticated using (status = 'visible');

-- function privileges
revoke execute on all functions in schema public from public, anon, authenticated;
grant execute on function public.username_available(text) to anon, authenticated;
grant execute on function public.handle_new_user() to supabase_auth_admin;
grant execute on function public.get_me(), public.get_my_inventory(), public.set_avatar(text, jsonb),
  public.get_avatars(uuid[]), public.get_room_chat(text), public.send_chat(text, text) to authenticated;
alter default privileges in schema public revoke execute on functions from public, anon, authenticated;

-- realtime: chat inserts are pushed to clients (RLS applies)
alter publication supabase_realtime add table public.chat_messages;
