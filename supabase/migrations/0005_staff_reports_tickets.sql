-- staff_reports_tickets (applied 20261215214259)
-- ---------- staff, roles, permissions
create table public.permissions (id text primary key, description text not null);
insert into public.permissions values
 ('tickets.view','See support tickets'),('tickets.reply','Reply to tickets and notify players'),('tickets.assign','Assign and reassign tickets'),
 ('reports.view','See reports and chat evidence'),('reports.act','Change report status and add notes'),
 ('mod.warn','Send warnings and reminders'),('mod.chat_restrict','Restrict chat'),('mod.trade_restrict','Restrict trading'),('mod.room_restrict','Restrict room access'),
 ('mod.suspend','Temporary suspensions'),('mod.perm_suspend','Permanent suspensions'),('mod.lift','Lift or reverse moderation actions'),
 ('users.view','Look up players, inventories and history'),('account.security','Password resets, revoke sessions, security history'),
 ('items.freeze','Freeze and unfreeze items'),('trades.view','See trades and trade alerts'),('trades.reverse','Reverse completed trades'),
 ('economy.adjust','Adjust coins and grant items'),('audit.view','Read the audit log'),('staff.manage','Manage staff and roles'),
 ('settings.manage','Change game settings'),('events.manage','Create and publish events'),('appeals.review','Review appeals'),('ai.manage','Configure the AI assistant');
create table public.roles (id text primary key, name text not null, rank int not null default 0, description text not null default '');
insert into public.roles values ('owner','Owner',100,'Everything'),('admin','Administrator',90,''),('senior_mod','Senior Moderator',70,''),('moderator','Moderator',60,''),
 ('junior_mod','Junior Moderator',50,''),('support_manager','Support Manager',65,''),('support_agent','Support Agent',40,''),('event_manager','Event Manager',30,''),
 ('economy_manager','Economy Manager',55,''),('developer','Developer',35,'');
create table public.role_permissions (role_id text references public.roles(id) on delete cascade, perm text references public.permissions(id) on delete cascade, primary key (role_id, perm));
insert into public.role_permissions select 'owner', id from public.permissions;
insert into public.role_permissions select 'admin', id from public.permissions where id <> 'staff.manage' or true;
insert into public.role_permissions select 'senior_mod', unnest(array['tickets.view','tickets.reply','reports.view','reports.act','mod.warn','mod.chat_restrict','mod.trade_restrict','mod.room_restrict','mod.suspend','mod.lift','users.view','items.freeze','trades.view','audit.view','appeals.review']);
insert into public.role_permissions select 'moderator', unnest(array['tickets.view','tickets.reply','reports.view','reports.act','mod.warn','mod.chat_restrict','mod.trade_restrict','mod.room_restrict','users.view','items.freeze','trades.view']);
insert into public.role_permissions select 'junior_mod', unnest(array['tickets.view','reports.view','reports.act','mod.warn','mod.chat_restrict','users.view']);
insert into public.role_permissions select 'support_manager', unnest(array['tickets.view','tickets.reply','tickets.assign','users.view','account.security','items.freeze','trades.view','audit.view','reports.view']);
insert into public.role_permissions select 'support_agent', unnest(array['tickets.view','tickets.reply','users.view','trades.view']);
insert into public.role_permissions select 'event_manager', unnest(array['events.manage','users.view']);
insert into public.role_permissions select 'economy_manager', unnest(array['economy.adjust','trades.view','trades.reverse','items.freeze','users.view']);
insert into public.role_permissions select 'developer', unnest(array['tickets.view','audit.view','settings.manage','ai.manage','users.view']);
create table public.staff (
  user_id uuid primary key references public.profiles(id) on delete cascade,
  role_id text not null references public.roles(id), display_name text not null, active boolean not null default true,
  created_at timestamptz not null default now(), created_by uuid);
create table public.temp_grants (id bigint generated always as identity primary key, user_id uuid not null references public.staff(user_id) on delete cascade,
  perm text not null references public.permissions(id), expires_at timestamptz not null, granted_by uuid not null, reason text not null, created_at timestamptz not null default now());
create or replace function public.has_perm(p_perm text) returns boolean language sql stable security definer set search_path = public as $$
  select exists(select 1 from staff s join role_permissions rp on rp.role_id = s.role_id where s.user_id = auth.uid() and s.active and rp.perm = p_perm)
      or exists(select 1 from temp_grants g join staff s on s.user_id = g.user_id where g.user_id = auth.uid() and s.active and g.perm = p_perm and g.expires_at > now());
$$;
create or replace function public._need(p_perm text) returns void language plpgsql stable security definer set search_path = public as $$
begin if not has_perm(p_perm) then raise exception 'Permission denied: %', p_perm using errcode = '42501'; end if; end $$;

-- ---------- append-only audit log
create table public.audit_log (
  id bigint generated always as identity primary key, staff_id uuid, action text not null, target_user uuid, target_ref text,
  reason text, before jsonb, after jsonb, ticket_id bigint, report_id bigint, approved_by uuid, result text not null default 'ok',
  created_at timestamptz not null default now());
create index audit_time_idx on public.audit_log(created_at desc);
create index audit_target_idx on public.audit_log(target_user);
create or replace function public._audit_immutable() returns trigger language plpgsql as $$ begin raise exception 'The audit log cannot be changed'; end $$;
create trigger audit_no_update before update or delete on public.audit_log for each row execute function public._audit_immutable();
create or replace function public._audit(p_action text, p_target uuid, p_ref text, p_reason text, p_before jsonb default null, p_after jsonb default null, p_ticket bigint default null, p_report bigint default null, p_result text default 'ok')
returns bigint language sql security definer set search_path = public as $$
  insert into audit_log(staff_id, action, target_user, target_ref, reason, before, after, ticket_id, report_id, result) values (auth.uid(), p_action, p_target, p_ref, p_reason, p_before, p_after, p_ticket, p_report, p_result) returning id;
$$;

-- ---------- notifications to players
create table public.notifications (id bigint generated always as identity primary key, user_id uuid not null references public.profiles(id) on delete cascade,
  kind text not null, title text not null, body text not null default '', ref text, read boolean not null default false, created_at timestamptz not null default now());
create index notif_user_idx on public.notifications(user_id, created_at desc);
alter table public.notifications enable row level security;
create policy notif_own on public.notifications for select to authenticated using (user_id = auth.uid());
alter publication supabase_realtime add table public.notifications;
create or replace function public._notify(p_user uuid, p_kind text, p_title text, p_body text, p_ref text default null) returns void language sql security definer set search_path = public as $$
  insert into notifications(user_id, kind, title, body, ref) values (p_user, p_kind, p_title, p_body, p_ref);
$$;
create or replace function public.get_notifications() returns setof public.notifications language sql stable security definer set search_path = public as $$
  select * from notifications where user_id = auth.uid() order by created_at desc limit 40;
$$;
create or replace function public.mark_notifications_read() returns void language sql security definer set search_path = public as $$
  update notifications set read = true where user_id = auth.uid() and not read;
$$;

-- ---------- reports
create table public.reports (
  id bigint generated always as identity primary key,
  code text generated always as ('R-' || (id + 2200)::text) stored unique,
  reporter uuid references public.profiles(id) on delete set null, reported uuid not null references public.profiles(id) on delete cascade,
  category text not null check (category in ('bullying','scam','spam','name','room','cheating','personal_info','other')),
  details text not null default '' check (char_length(details) <= 500), room_id text, trade_id bigint references public.trades(id),
  message_ids bigint[] not null default '{}', evidence jsonb not null default '{}'::jsonb,
  severity text not null default 'low' check (severity in ('low','medium','high','urgent')), severity_reasons jsonb not null default '[]'::jsonb,
  status text not null default 'new' check (status in ('new','open','investigating','awaiting_info','escalated','resolved','dismissed')),
  assigned_to uuid references public.staff(user_id), resolution text, case_id bigint,
  created_at timestamptz not null default now(), updated_at timestamptz not null default now(), due_at timestamptz);
create index reports_status_idx on public.reports(status, created_at desc);
create index reports_reported_idx on public.reports(reported, created_at desc);
create table public.report_notes (id bigint generated always as identity primary key, report_id bigint not null references public.reports(id) on delete cascade,
  staff_id uuid not null, body text not null, created_at timestamptz not null default now());
create table public.report_events (id bigint generated always as identity primary key, report_id bigint not null references public.reports(id) on delete cascade,
  actor uuid, event text not null, detail text, created_at timestamptz not null default now());
alter table public.reports enable row level security;
alter table public.report_notes enable row level security;
alter table public.report_events enable row level security;

create or replace function public.create_report(p_reported uuid, p_category text, p_details text, p_message_ids bigint[], p_trade_id bigint default null, p_room text default null)
returns text language plpgsql security definer set search_path = public as $$
declare v_uid uuid := auth.uid(); v_id bigint; v_code text; v_reasons jsonb := '[]'::jsonb; v_score int := 0; v_ev jsonb := '{}'::jsonb; v_prior int; v_t trades; v_sev text;
begin
  if v_uid is null or v_uid = p_reported then raise exception 'Not allowed'; end if;
  if not exists (select 1 from profiles where id = p_reported) then raise exception 'Player not found'; end if;
  if (select count(*) from reports where reporter = v_uid and created_at > now() - interval '1 day') >= 15 then raise exception 'You have sent a lot of reports today. Staff will look at them soon.'; end if;
  if exists (select 1 from reports where reporter = v_uid and reported = p_reported and created_at > now() - interval '10 minutes') then raise exception 'You already reported this player just now.'; end if;
  p_message_ids := coalesce(p_message_ids, '{}');
  -- preserve evidence: chosen messages (must be by the reported player) plus 10 messages either side
  select coalesce(jsonb_agg(jsonb_build_object('id', c.id, 'user', p.username, 'user_id', c.user_id, 'body', c.body, 'at', c.created_at, 'reported', c.id = any(p_message_ids)) order by c.created_at), '[]'::jsonb)
    into v_ev
    from chat_messages c join profiles p on p.id = c.user_id
    where c.room_id = coalesce(p_room, (select room_id from chat_messages where id = p_message_ids[1]))
      and c.created_at between coalesce((select min(created_at) from chat_messages where id = any(p_message_ids)), now() - interval '5 minutes') - interval '3 minutes'
                           and coalesce((select max(created_at) from chat_messages where id = any(p_message_ids)), now()) + interval '3 minutes';
  v_ev := jsonb_build_object('chat', v_ev);
  if exists (select 1 from chat_messages where id = any(p_message_ids) and user_id <> p_reported) then raise exception 'Only pick messages from the player you are reporting'; end if;
  if p_trade_id is not null then
    select * into v_t from trades where id = p_trade_id and v_uid in (a, b) and p_reported in (a, b);
    if not found then p_trade_id := null; else
      v_ev := v_ev || jsonb_build_object('trade', get_trade_for_staff(p_trade_id));
      if (v_t.a = p_reported and not exists (select 1 from trade_items where trade_id = v_t.id and from_user = p_reported) and v_t.a_coins = 0)
       or (v_t.b = p_reported and not exists (select 1 from trade_items where trade_id = v_t.id and from_user = p_reported) and v_t.b_coins = 0) then
        v_reasons := v_reasons || '"One-sided trade: reported player gave nothing"'; v_score := v_score + 3; end if;
    end if;
  end if;
  if p_category in ('personal_info','bullying') then v_score := v_score + 2; v_reasons := v_reasons || to_jsonb('Category: ' || p_category); end if;
  if p_category = 'scam' then v_score := v_score + 1; end if;
  select count(*) into v_prior from reports where reported = p_reported and created_at > now() - interval '7 days';
  if v_prior >= 1 then v_score := v_score + least(v_prior, 3); v_reasons := v_reasons || to_jsonb(v_prior || ' other report(s) on this player in 7 days'); end if;
  if (select created_at from profiles where id = p_reported) > now() - interval '7 days' then v_score := v_score + 1; v_reasons := v_reasons || '"Reported account is under 7 days old"'; end if;
  if exists (select 1 from chat_moderation_events where user_id = p_reported and created_at > now() - interval '1 day') then v_score := v_score + 1; v_reasons := v_reasons || '"Chat filter blocked this player in the last day"'; end if;
  v_sev := case when v_score >= 6 then 'urgent' when v_score >= 4 then 'high' when v_score >= 2 then 'medium' else 'low' end;
  insert into reports(reporter, reported, category, details, room_id, trade_id, message_ids, evidence, severity, severity_reasons, due_at)
    values (v_uid, p_reported, p_category, left(coalesce(p_details, ''), 500), p_room, p_trade_id, p_message_ids, v_ev, v_sev, v_reasons,
            now() + case v_sev when 'urgent' then interval '1 hour' when 'high' then interval '4 hours' when 'medium' then interval '24 hours' else interval '72 hours' end)
    returning id, code into v_id, v_code;
  insert into report_events(report_id, actor, event, detail) values (v_id, v_uid, 'filed', array_length(p_message_ids, 1) || ' message(s) selected');
  insert into report_events(report_id, event, detail) values (v_id, 'auto_severity', v_sev);
  return v_code;
end $$;
create or replace function public.get_my_reports() returns table(code text, category text, reported text, status text, created_at timestamptz)
language sql stable security definer set search_path = public as $$
  select r.code, r.category, p.username::text, case when r.status in ('resolved') then 'action_taken' when r.status = 'dismissed' then 'no_rule_broken' else 'reviewing' end, r.created_at
  from reports r join profiles p on p.id = r.reported where r.reporter = auth.uid() order by r.created_at desc limit 30;
$$;
create or replace function public.get_recent_trade_with(p_other uuid) returns bigint language sql stable security definer set search_path = public as $$
  select id from trades where ((a = auth.uid() and b = p_other) or (b = auth.uid() and a = p_other)) and created_at > now() - interval '2 days' order by created_at desc limit 1;
$$;
create or replace function public.get_trade_for_staff(p_trade bigint) returns jsonb language sql stable security definer set search_path = public as $$
  select jsonb_build_object('id', t.id, 'code', t.code, 'status', t.status, 'a', t.a, 'b', t.b,
    'a_name', (select username from profiles where id = t.a), 'b_name', (select username from profiles where id = t.b), 'a_coins', t.a_coins, 'b_coins', t.b_coins,
    'created_at', t.created_at, 'completed_at', t.completed_at, 'fail_reason', t.fail_reason,
    'items', coalesce((select jsonb_agg(jsonb_build_object('inv_id', i.id, 'item_id', it.id, 'name', it.name, 'rarity', it.rarity, 'from', ti.from_user, 'now_owner', (select username from profiles where id = i.owner_id), 'frozen', i.frozen))
       from trade_items ti join inventory i on i.id = ti.inventory_id join items it on it.id = i.item_id where ti.trade_id = t.id), '[]'::jsonb),
    'events', coalesce((select jsonb_agg(jsonb_build_object('event', e.event, 'user', (select username from profiles where id = e.user_id), 'at', e.created_at, 'detail', e.detail) order by e.created_at) from trade_events e where e.trade_id = t.id), '[]'::jsonb))
  from trades t where t.id = p_trade;
$$;

-- ---------- tickets
create table public.tickets (
  id bigint generated always as identity primary key, code text generated always as ('T-' || (id + 1000)::text) stored unique,
  user_id uuid not null references public.profiles(id) on delete cascade,
  category text not null check (category in ('account_access','account_security','trading','missing_items','missing_currency','purchase','appeal','bug','technical','player_report','other')),
  subject text not null check (char_length(subject) between 3 and 100),
  status text not null default 'new' check (status in ('new','open','waiting_player','waiting_staff','escalated','resolved','closed')),
  priority text not null default 'normal' check (priority in ('low','normal','high','urgent')),
  assigned_to uuid references public.staff(user_id), trade_ref text, report_ref text, item_ref text, tags text[] not null default '{}',
  created_at timestamptz not null default now(), updated_at timestamptz not null default now(), first_response_at timestamptz, resolved_at timestamptz, satisfaction int);
create index tickets_status_idx on public.tickets(status, updated_at desc);
create table public.ticket_messages (id bigint generated always as identity primary key, ticket_id bigint not null references public.tickets(id) on delete cascade,
  author uuid, is_staff boolean not null default false, internal boolean not null default false, body text not null check (char_length(body) between 1 and 4000), created_at timestamptz not null default now());
create table public.ticket_events (id bigint generated always as identity primary key, ticket_id bigint not null references public.tickets(id) on delete cascade,
  actor uuid, event text not null, detail text, created_at timestamptz not null default now());
alter table public.tickets enable row level security;
alter table public.ticket_messages enable row level security;
alter table public.ticket_events enable row level security;
create policy tickets_own on public.tickets for select to authenticated using (user_id = auth.uid());
alter publication supabase_realtime add table public.tickets;

create or replace function public.create_ticket(p_category text, p_subject text, p_body text, p_trade text default null, p_report text default null, p_item text default null)
returns text language plpgsql security definer set search_path = public as $$
declare v_uid uuid := auth.uid(); v_id bigint; v_code text; v_pri text := 'normal';
begin
  if v_uid is null then raise exception 'Not signed in'; end if;
  if (select count(*) from tickets where user_id = v_uid and created_at > now() - interval '1 day') >= 5 then raise exception 'You have opened several tickets today. Please reply to an open one instead.'; end if;
  if p_category in ('account_security','missing_items','missing_currency') then v_pri := 'high'; end if;
  insert into tickets(user_id, category, subject, priority, trade_ref, report_ref, item_ref) values (v_uid, p_category, btrim(p_subject), v_pri, nullif(btrim(p_trade), ''), nullif(btrim(p_report), ''), nullif(btrim(p_item), ''))
    returning id, code into v_id, v_code;
  insert into ticket_messages(ticket_id, author, body) values (v_id, v_uid, btrim(p_body));
  insert into ticket_events(ticket_id, actor, event) values (v_id, v_uid, 'opened');
  return v_code;
end $$;
create or replace function public.get_my_tickets() returns table(id bigint, code text, subject text, category text, status text, updated_at timestamptz)
language sql stable security definer set search_path = public as $$
  select id, code, subject, category, status, updated_at from tickets where user_id = auth.uid() order by updated_at desc limit 50;
$$;
create or replace function public.get_my_ticket(p_id bigint) returns jsonb language sql stable security definer set search_path = public as $$
  select jsonb_build_object('id', t.id, 'code', t.code, 'subject', t.subject, 'category', t.category, 'status', t.status, 'created_at', t.created_at,
    'messages', coalesce((select jsonb_agg(jsonb_build_object('mine', m.author = auth.uid(), 'staff', m.is_staff, 'name', case when m.is_staff then 'Snowfall Support · ' || coalesce((select display_name from staff where user_id = m.author), 'Staff') else 'You' end, 'body', m.body, 'at', m.created_at) order by m.created_at)
      from ticket_messages m where m.ticket_id = t.id and not m.internal), '[]'::jsonb))
  from tickets t where t.id = p_id and t.user_id = auth.uid();
$$;
create or replace function public.reply_my_ticket(p_id bigint, p_body text) returns void language plpgsql security definer set search_path = public as $$
begin
  if not exists (select 1 from tickets where id = p_id and user_id = auth.uid()) then raise exception 'Ticket not found'; end if;
  if (select status from tickets where id = p_id) = 'closed' and (select updated_at from tickets where id = p_id) < now() - interval '14 days' then raise exception 'This ticket is closed. Please open a new one.'; end if;
  insert into ticket_messages(ticket_id, author, body) values (p_id, auth.uid(), btrim(p_body));
  update tickets set status = 'waiting_staff', updated_at = now() where id = p_id;
  insert into ticket_events(ticket_id, actor, event) values (p_id, auth.uid(), 'player_replied');
end $$;
create or replace function public.close_my_ticket(p_id bigint, p_rating int default null) returns void language sql security definer set search_path = public as $$
  update tickets set status = 'closed', satisfaction = case when p_rating between 1 and 5 then p_rating else satisfaction end, updated_at = now() where id = p_id and user_id = auth.uid();
$$;

grant execute on function public.get_notifications(), public.mark_notifications_read(), public.create_report(uuid, text, text, bigint[], bigint, text), public.get_my_reports(),
  public.get_recent_trade_with(uuid), public.create_ticket(text, text, text, text, text, text), public.get_my_tickets(), public.get_my_ticket(bigint),
  public.reply_my_ticket(bigint, text), public.close_my_ticket(bigint, int), public.has_perm(text) to authenticated;
alter table public.permissions enable row level security; alter table public.roles enable row level security; alter table public.role_permissions enable row level security;
alter table public.staff enable row level security; alter table public.temp_grants enable row level security; alter table public.audit_log enable row level security;
revoke update, delete, truncate on public.audit_log from anon, authenticated;;
