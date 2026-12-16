-- live_ops (applied 20261216014700)
insert into public.permissions values ('mod.spectate','Watch a player''s public activity live and send session commands'),('admin.ops','Announcements, maintenance, rooms, chat filter') on conflict do nothing;
insert into public.role_permissions select r, 'mod.spectate' from unnest(array['owner','admin','senior_mod','moderator']) r on conflict do nothing;
insert into public.role_permissions select r, 'admin.ops' from unnest(array['owner','admin']) r on conflict do nothing;

-- maintenance blocks every player action server-side (staff exempt)
create or replace function public.is_restricted(p_user uuid, p_kind text)
returns boolean language sql stable security definer set search_path = public as $$
  select exists(select 1 from restrictions where user_id = p_user and lifted_at is null and (kind = p_kind or kind = 'suspend') and (ends_at is null or ends_at > now()))
      or ((select value::text from system_settings where key = 'maintenance') = 'true' and not exists (select 1 from staff where user_id = p_user and active));
$$;

create table public.session_commands (id bigint generated always as identity primary key, user_id uuid not null references public.profiles(id) on delete cascade,
  kind text not null check (kind in ('move_room','disconnect','message')), room_id text references public.rooms(id), message text, staff_id uuid not null, reason text not null, created_at timestamptz not null default now());
alter table public.session_commands enable row level security;
create policy cmd_own on public.session_commands for select to authenticated using (user_id = auth.uid());
alter publication supabase_realtime add table public.session_commands;

create table public.announcements (id bigint generated always as identity primary key, kind text not null check (kind in ('banner','maintenance','room_closed')),
  message text not null, room_id text references public.rooms(id), active boolean not null default true, created_by uuid, created_at timestamptz not null default now(), ended_at timestamptz);
alter table public.announcements enable row level security;
create policy ann_read on public.announcements for select to authenticated using (true);
alter publication supabase_realtime add table public.announcements;

create table public.spectate_log (id bigint generated always as identity primary key, staff_id uuid not null, user_id uuid not null, room_id text, reason text not null, kind text not null default 'watch', created_at timestamptz not null default now());
alter table public.spectate_log enable row level security;

create or replace function public.get_live_status() returns jsonb language sql stable security definer set search_path = public as $$
  select jsonb_build_object('maintenance', (select value::text = 'true' from system_settings where key = 'maintenance'), 'is_staff', exists(select 1 from staff where user_id = auth.uid() and active),
    'closed_rooms', coalesce((select jsonb_agg(id) from rooms where not enabled), '[]'::jsonb),
    'announcements', coalesce((select jsonb_agg(jsonb_build_object('id', id, 'kind', kind, 'message', message, 'room_id', room_id)) from announcements where active), '[]'::jsonb));
$$;

create or replace function public.staff_spectate_start(p_user uuid, p_reason text) returns jsonb language plpgsql security definer set search_path = public as $$
begin
  perform _need('mod.spectate');
  if btrim(coalesce(p_reason,'')) = '' then raise exception 'A reason is required'; end if;
  insert into spectate_log(staff_id, user_id, room_id, reason) values (auth.uid(), p_user, (select last_room from profiles where id = p_user), p_reason);
  perform _audit('mod.spectate', p_user, (select last_room from profiles where id = p_user), p_reason);
  return jsonb_build_object('room', (select last_room from profiles where id = p_user), 'username', _uname(p_user), 'online', (select last_seen > now() - interval '5 minutes' from profiles where id = p_user));
end $$;
create or replace function public.staff_where(p_user uuid) returns jsonb language plpgsql stable security definer set search_path = public as $$
begin perform _need('mod.spectate'); return (select jsonb_build_object('room', last_room, 'last_seen', last_seen) from profiles where id = p_user); end $$;
create or replace function public.staff_spectate_capture(p_user uuid, p_kind text, p_room text) returns void language plpgsql security definer set search_path = public as $$
begin perform _need('mod.spectate'); insert into spectate_log(staff_id, user_id, room_id, reason, kind) values (auth.uid(), p_user, p_room, 'capture', p_kind);
  perform _audit('mod.spectate_' || p_kind, p_user, p_room, 'saved a ' || p_kind || ' of the public room view'); end $$;
create or replace function public.staff_session_command(p_user uuid, p_kind text, p_room text, p_message text, p_reason text) returns void language plpgsql security definer set search_path = public as $$
begin
  perform _need('mod.spectate');
  if btrim(coalesce(p_reason,'')) = '' then raise exception 'A reason is required'; end if;
  if p_kind = 'disconnect' then perform _need('account.security'); delete from auth.refresh_tokens where user_id = p_user::text; end if;
  if exists (select 1 from staff s join roles r on r.id = s.role_id where s.user_id = p_user and r.rank >= (select r2.rank from staff s2 join roles r2 on r2.id = s2.role_id where s2.user_id = auth.uid())) then raise exception 'That person outranks you'; end if;
  insert into session_commands(user_id, kind, room_id, message, staff_id, reason) values (p_user, p_kind, p_room, p_message, auth.uid(), p_reason);
  perform _audit('session.' || p_kind, p_user, p_room, p_reason, null, jsonb_build_object('message', p_message));
end $$;
create or replace function public.staff_spectate_log() returns jsonb language plpgsql stable security definer set search_path = public as $$
begin perform _need('audit.view'); return coalesce((select jsonb_agg(jsonb_build_object('at', created_at, 'staff', _sname(staff_id), 'player', _uname(user_id), 'room', room_id, 'kind', kind, 'reason', reason) order by id desc) from (select * from spectate_log order by id desc limit 100) x), '[]'::jsonb); end $$;

-- ops
create or replace function public.staff_ops() returns jsonb language plpgsql stable security definer set search_path = public as $$
begin perform _need('admin.ops');
  return jsonb_build_object('maintenance', (select value::text = 'true' from system_settings where key = 'maintenance'),
    'rooms', (select jsonb_agg(jsonb_build_object('id', id, 'name', name, 'enabled', enabled, 'capacity', capacity) order by name) from rooms),
    'announcements', coalesce((select jsonb_agg(jsonb_build_object('id', id, 'kind', kind, 'message', message, 'room', room_id, 'active', active, 'by', _sname(created_by), 'at', created_at) order by id desc) from (select * from announcements order by id desc limit 30) a), '[]'::jsonb),
    'filter', (select jsonb_agg(jsonb_build_object('term', term, 'action', action, 'severity', severity) order by term) from chat_filter),
    'chat_rate', (select value from system_settings where key = 'chat_rate')); end $$;
create or replace function public.staff_announce(p_kind text, p_message text, p_room text default null) returns void language plpgsql security definer set search_path = public as $$
begin perform _need('admin.ops');
  if p_kind = 'maintenance' then update system_settings set value = 'true', updated_at = now() where key = 'maintenance'; update announcements set active = false, ended_at = now() where kind = 'maintenance' and active; end if;
  if p_kind = 'room_closed' then update rooms set enabled = false where id = p_room; end if;
  insert into announcements(kind, message, room_id, created_by) values (p_kind, btrim(p_message), p_room, auth.uid());
  perform _audit('ops.' || p_kind, null, coalesce(p_room, 'all'), p_message); end $$;
create or replace function public.staff_announce_end(p_id bigint) returns void language plpgsql security definer set search_path = public as $$
declare a announcements;
begin perform _need('admin.ops');
  update announcements set active = false, ended_at = now() where id = p_id returning * into a;
  if a.kind = 'maintenance' then update system_settings set value = 'false', updated_at = now() where key = 'maintenance'; end if;
  if a.kind = 'room_closed' then update rooms set enabled = true where id = a.room_id; end if;
  perform _audit('ops.end_' || a.kind, null, coalesce(a.room_id, 'all'), a.message); end $$;
create or replace function public.staff_filter_set(p_term text, p_action text, p_severity int, p_delete boolean default false) returns void language plpgsql security definer set search_path = public as $$
begin perform _need('admin.ops');
  if p_delete then delete from chat_filter where term = lower(btrim(p_term));
  else insert into chat_filter(term, action, severity) values (lower(btrim(p_term)), p_action, coalesce(p_severity, 1)) on conflict (term) do update set action = excluded.action, severity = excluded.severity; end if;
  perform _audit('ops.chat_filter', null, p_term, case when p_delete then 'removed' else p_action end); end $$;
create or replace function public.staff_chat_rate_set(p_burst int, p_window int, p_gap int) returns void language plpgsql security definer set search_path = public as $$
begin perform _need('admin.ops');
  update system_settings set value = jsonb_build_object('burst', greatest(1, p_burst), 'window_s', greatest(1, p_window), 'min_gap_ms', greatest(0, p_gap)), updated_at = now() where key = 'chat_rate';
  perform _audit('ops.chat_rate', null, 'chat_rate', format('%s per %ss, gap %sms', p_burst, p_window, p_gap)); end $$;

grant execute on function public.get_live_status() to authenticated;
do $$ declare f text; begin
  for f in select p.oid::regprocedure::text from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname='public' and p.proname like 'staff\_%' loop execute 'grant execute on function ' || f || ' to authenticated'; end loop;
  for f in select p.oid::regprocedure::text from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname='public' and p.proname <> 'username_available' and not exists (select 1 from pg_depend d where d.objid = p.oid and d.deptype = 'e') loop
    execute 'revoke execute on function ' || f || ' from public, anon'; end loop;
end $$;;
