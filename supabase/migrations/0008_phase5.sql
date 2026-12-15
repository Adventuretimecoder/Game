-- phase5 (applied 20261215221227)
insert into public.system_settings(key, value) values ('ai', '{"enabled":true,"model":"openai/gpt-4o-mini","max_tokens":700}') on conflict do nothing;

-- ---------- tickets: error logs, tags, merge, saved replies
alter table public.tickets add column client_log jsonb, add column device jsonb, add column merged_into bigint references public.tickets(id);
drop function if exists public.create_ticket(text, text, text, text, text, text);
create or replace function public.create_ticket(p_category text, p_subject text, p_body text, p_trade text default null, p_report text default null, p_item text default null, p_log jsonb default null, p_device jsonb default null)
returns text language plpgsql security definer set search_path = public as $$
declare v_uid uuid := auth.uid(); v_id bigint; v_code text; v_pri text := 'normal';
begin
  if v_uid is null then raise exception 'Not signed in'; end if;
  if (select count(*) from tickets where user_id = v_uid and created_at > now() - interval '1 day') >= 5 then raise exception 'You have opened several tickets today. Please reply to an open one instead.'; end if;
  if p_category in ('account_security','missing_items','missing_currency') then v_pri := 'high'; end if;
  if p_log is not null and (jsonb_typeof(p_log) <> 'array' or length(p_log::text) > 60000) then p_log := null; end if;
  insert into tickets(user_id, category, subject, priority, trade_ref, report_ref, item_ref, client_log, device, tags)
    values (v_uid, p_category, btrim(p_subject), v_pri, nullif(btrim(p_trade), ''), nullif(btrim(p_report), ''), nullif(btrim(p_item), ''), p_log, p_device,
            case when p_log is not null and jsonb_array_length(p_log) > 0 then array['has-error-log'] else '{}' end)
    returning id, code into v_id, v_code;
  insert into ticket_messages(ticket_id, author, body) values (v_id, v_uid, btrim(p_body));
  insert into ticket_events(ticket_id, actor, event, detail) values (v_id, v_uid, 'opened', case when p_log is not null then jsonb_array_length(p_log) || ' log entries attached' end);
  return v_code;
end $$;
create table public.saved_replies (id bigint generated always as identity primary key, title text not null, body text not null, created_by uuid, created_at timestamptz not null default now());
insert into public.saved_replies(title, body) values
 ('Need more details', 'Thanks for reaching out! Could you tell us roughly when this happened, who else was there, and send a screenshot if you have one?'),
 ('Item under review', 'We found the trade and placed the item on hold while our team reviews it. We will update you here as soon as we finish.'),
 ('Bug logged', 'Thanks for the bug report and the error log! Our developers have it now. You can keep playing; we will reply here when it is fixed.'),
 ('Account safety', 'For your safety we have signed your account out everywhere. Please reset your password using "Forgot password" and never share it with anyone, including staff.'),
 ('Resolved', 'This should be sorted now! If anything still looks wrong, just reply here and we will take another look.');
alter table public.saved_replies enable row level security;
create or replace function public.staff_saved_replies() returns jsonb language plpgsql stable security definer set search_path = public as $$
begin perform _need('tickets.view'); return coalesce((select jsonb_agg(jsonb_build_object('id', id, 'title', title, 'body', body) order by title) from saved_replies), '[]'::jsonb); end $$;
create or replace function public.staff_saved_reply_save(p_title text, p_body text) returns void language plpgsql security definer set search_path = public as $$
begin perform _need('tickets.assign'); insert into saved_replies(title, body, created_by) values (btrim(p_title), btrim(p_body), auth.uid()); perform _audit('support.saved_reply_add', null, p_title, 'saved reply'); end $$;
create or replace function public.staff_ticket_tags(p_id bigint, p_tags text[]) returns void language plpgsql security definer set search_path = public as $$
begin perform _need('tickets.view'); update tickets set tags = (select coalesce(array_agg(distinct lower(btrim(t))), '{}') from unnest(p_tags) t where btrim(t) <> ''), updated_at = now() where id = p_id;
  insert into ticket_events(ticket_id, actor, event, detail) values (p_id, auth.uid(), 'tags', array_to_string(p_tags, ', ')); end $$;
create or replace function public.staff_ticket_merge(p_from bigint, p_into bigint) returns void language plpgsql security definer set search_path = public as $$
declare a tickets; b tickets;
begin
  perform _need('tickets.assign');
  select * into a from tickets where id = p_from for update; select * into b from tickets where id = p_into for update;
  if a.id is null or b.id is null or a.id = b.id then raise exception 'Pick two different tickets'; end if;
  if a.user_id <> b.user_id then raise exception 'Only tickets from the same player can be merged'; end if;
  insert into ticket_messages(ticket_id, author, is_staff, internal, body, created_at) select p_into, author, is_staff, internal, '[from ' || a.code || '] ' || body, created_at from ticket_messages where ticket_id = p_from;
  update tickets set status = 'closed', merged_into = p_into, updated_at = now() where id = p_from;
  update tickets set updated_at = now(), client_log = coalesce(b.client_log, a.client_log) where id = p_into;
  insert into ticket_events(ticket_id, actor, event, detail) values (p_into, auth.uid(), 'merged', a.code || ' merged in'), (p_from, auth.uid(), 'merged', 'merged into ' || b.code);
  perform _audit('support.merge', a.user_id, a.code || '->' || b.code, 'merge');
end $$;
create or replace function public.staff_ticket_log(p_id bigint) returns jsonb language plpgsql stable security definer set search_path = public as $$
begin perform _need('tickets.view'); return (select jsonb_build_object('log', coalesce(client_log, '[]'::jsonb), 'device', device) from tickets where id = p_id); end $$;
create or replace function public.staff_hide_message(p_msg bigint, p_reason text, p_report bigint default null) returns void language plpgsql security definer set search_path = public as $$
declare m chat_messages;
begin
  perform _need('mod.warn');
  select * into m from chat_messages where id = p_msg for update; if not found then raise exception 'Message not found'; end if;
  update chat_messages set status = 'hidden' where id = p_msg;
  insert into moderation_actions(user_id, staff_id, kind, reason, report_id) values (m.user_id, auth.uid(), 'remove_content', p_reason || ' (message ' || p_msg || ')', p_report);
  perform _audit('mod.remove_content', m.user_id, 'msg-' || p_msg, p_reason, jsonb_build_object('body', m.body), jsonb_build_object('status', 'hidden'), null, p_report);
end $$;
create or replace function public.staff_report_claim(p_id bigint) returns void language plpgsql security definer set search_path = public as $$
begin perform _need('reports.act');
  update reports set assigned_to = auth.uid(), status = case when status = 'new' then 'investigating' else status end, updated_at = now() where id = p_id;
  insert into report_events(report_id, actor, event) values (p_id, auth.uid(), 'claimed'); end $$;

-- ---------- appeals
create table public.appeals (
  id bigint generated always as identity primary key, code text generated always as ('AP-' || (id + 300)::text) stored unique,
  user_id uuid not null references public.profiles(id) on delete cascade, action_id bigint not null references public.moderation_actions(id),
  body text not null check (char_length(body) between 10 and 2000),
  status text not null default 'pending' check (status in ('pending','info_requested','escalated','upheld','reduced','reversed')),
  reviewer uuid, decision_note text, created_at timestamptz not null default now(), decided_at timestamptz);
alter table public.appeals enable row level security;
create or replace function public.get_my_actions() returns jsonb language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(jsonb_build_object('code', a.code, 'kind', a.kind, 'reason', a.reason, 'policy', a.policy_ref, 'hours', a.hours, 'at', a.created_at, 'reversed', a.reversed_at is not null,
    'appeal', (select jsonb_build_object('code', p.code, 'status', p.status, 'note', p.decision_note) from appeals p where p.action_id = a.id order by p.id desc limit 1)) order by a.created_at desc), '[]'::jsonb)
  from moderation_actions a where a.user_id = auth.uid() and a.kind in ('warn','chat_restrict','trade_restrict','room_restrict','suspend','perm_suspend','remove_content');
$$;
create or replace function public.create_appeal(p_action_code text, p_body text) returns text language plpgsql security definer set search_path = public as $$
declare a moderation_actions; v_code text;
begin
  select * into a from moderation_actions where code = upper(btrim(p_action_code)) and user_id = auth.uid();
  if not found then raise exception 'Action not found'; end if;
  if a.reversed_at is not null then raise exception 'This action was already lifted'; end if;
  if exists (select 1 from appeals where action_id = a.id) then raise exception 'You already appealed this action'; end if;
  insert into appeals(user_id, action_id, body) values (auth.uid(), a.id, btrim(p_body)) returning code into v_code;
  return v_code;
end $$;
create or replace function public.staff_appeals(p_view text) returns jsonb language plpgsql stable security definer set search_path = public as $$
begin perform _need('appeals.review');
  return coalesce((select jsonb_agg(jsonb_build_object('id', p.id, 'code', p.code, 'player', _uname(p.user_id), 'action', a.code, 'kind', a.kind, 'status', p.status, 'at', p.created_at, 'by', _sname(a.staff_id)) order by p.created_at)
    from appeals p join moderation_actions a on a.id = p.action_id where case when p_view = 'closed' then p.status in ('upheld','reduced','reversed') else p.status in ('pending','info_requested','escalated') end), '[]'::jsonb); end $$;
create or replace function public.staff_appeal(p_id bigint) returns jsonb language plpgsql stable security definer set search_path = public as $$
begin perform _need('appeals.review');
  return (select to_jsonb(p) || jsonb_build_object('player', _uname(p.user_id), 'reviewer_name', _sname(p.reviewer),
    'action', jsonb_build_object('id', a.id, 'code', a.code, 'kind', a.kind, 'hours', a.hours, 'reason', a.reason, 'policy', a.policy_ref, 'by', _sname(a.staff_id), 'staff_id', a.staff_id, 'at', a.created_at, 'report_id', a.report_id,
      'report_code', (select code from reports where id = a.report_id), 'ends_at', (select ends_at from restrictions where id = a.restriction_id)),
    'previous', coalesce((select jsonb_agg(jsonb_build_object('code', x.code, 'status', x.status, 'at', x.created_at)) from appeals x where x.user_id = p.user_id and x.id <> p.id), '[]'::jsonb))
    from appeals p join moderation_actions a on a.id = p.action_id where p.id = p_id); end $$;
create or replace function public.staff_appeal_decide(p_id bigint, p_decision text, p_note text, p_new_hours int default null) returns void language plpgsql security definer set search_path = public as $$
declare p appeals; a moderation_actions;
begin
  perform _need('appeals.review');
  if btrim(coalesce(p_note,'')) = '' then raise exception 'Write a decision note'; end if;
  select * into p from appeals where id = p_id for update; select * into a from moderation_actions where id = p.action_id for update;
  if p.status in ('upheld','reduced','reversed') then raise exception 'Already decided'; end if;
  if a.staff_id = auth.uid() and p_decision in ('upheld','reduced','reversed') then raise exception 'Another staff member must review your own action'; end if;
  if p_decision = 'reversed' then
    update moderation_actions set reversed_at = now(), reversed_by = auth.uid(), reverse_reason = 'Appeal ' || p.code || ': ' || p_note where id = a.id;
    update restrictions set lifted_at = now(), lifted_by = auth.uid() where id = a.restriction_id and lifted_at is null;
  elsif p_decision = 'reduced' then
    if p_new_hours is null or p_new_hours < 1 then raise exception 'Give the new length in hours'; end if;
    update restrictions set ends_at = created_at + make_interval(hours => p_new_hours) where id = a.restriction_id;
  elsif p_decision not in ('upheld','info_requested','escalated') then raise exception 'Unknown decision'; end if;
  update appeals set status = p_decision, reviewer = auth.uid(), decision_note = p_note, decided_at = case when p_decision in ('upheld','reduced','reversed') then now() end where id = p_id;
  perform _audit('appeal.' || p_decision, p.user_id, p.code, p_note, jsonb_build_object('action', a.code), jsonb_build_object('hours', p_new_hours));
  perform _notify(p.user_id, 'appeal', 'Update on your appeal ' || p.code, case p_decision when 'reversed' then 'Your appeal was accepted and the action was removed. ' when 'reduced' then 'Your appeal was partly accepted and the action was shortened. '
    when 'upheld' then 'After review, the action stays in place. ' when 'info_requested' then 'Staff need more information. ' else 'Your appeal was passed to a senior reviewer. ' end || p_note, p.code);
end $$;

-- ---------- cases
create table public.cases (id bigint generated always as identity primary key, code text generated always as ('C-' || (id + 100)::text) stored unique,
  title text not null, summary text not null default '', status text not null default 'open' check (status in ('open','investigating','escalated','closed')),
  priority text not null default 'normal' check (priority in ('low','normal','high','urgent')), assigned_to uuid, findings text not null default '', resolution text,
  created_by uuid, created_at timestamptz not null default now(), updated_at timestamptz not null default now());
create table public.case_links (case_id bigint not null references public.cases(id) on delete cascade, kind text not null check (kind in ('report','player','trade','ticket','item')), ref text not null, note text, added_by uuid, created_at timestamptz not null default now(), primary key (case_id, kind, ref));
alter table public.cases enable row level security; alter table public.case_links enable row level security;
create or replace function public.staff_cases() returns jsonb language plpgsql stable security definer set search_path = public as $$
begin perform _need('reports.view'); return coalesce((select jsonb_agg(jsonb_build_object('id', id, 'code', code, 'title', title, 'status', status, 'priority', priority, 'assigned', _sname(assigned_to), 'links', (select count(*) from case_links where case_id = c.id), 'updated_at', updated_at) order by status = 'closed', updated_at desc) from cases c), '[]'::jsonb); end $$;
create or replace function public.staff_case(p_id bigint) returns jsonb language plpgsql stable security definer set search_path = public as $$
begin perform _need('reports.view'); return (select to_jsonb(c) || jsonb_build_object('assigned', _sname(assigned_to), 'links', coalesce((select jsonb_agg(jsonb_build_object('kind', kind, 'ref', ref, 'note', note, 'by', _sname(added_by), 'at', created_at) order by created_at) from case_links where case_id = c.id), '[]'::jsonb),
  'timeline', coalesce((select jsonb_agg(jsonb_build_object('at', created_at, 'who', _sname(staff_id), 'action', action, 'reason', reason) order by id) from audit_log where target_ref = c.code), '[]'::jsonb)) from cases c where id = p_id); end $$;
create or replace function public.staff_case_create(p_title text, p_summary text, p_kind text default null, p_ref text default null) returns bigint language plpgsql security definer set search_path = public as $$
declare v_id bigint; v_code text;
begin perform _need('reports.act');
  insert into cases(title, summary, created_by, assigned_to) values (btrim(p_title), coalesce(p_summary, ''), auth.uid(), auth.uid()) returning id, code into v_id, v_code;
  if p_kind is not null then insert into case_links(case_id, kind, ref, added_by) values (v_id, p_kind, p_ref, auth.uid()); end if;
  perform _audit('case.create', null, v_code, p_title); return v_id; end $$;
create or replace function public.staff_case_link(p_id bigint, p_kind text, p_ref text, p_note text default null) returns void language plpgsql security definer set search_path = public as $$
begin perform _need('reports.act'); insert into case_links(case_id, kind, ref, note, added_by) values (p_id, p_kind, upper(btrim(p_ref)), p_note, auth.uid()) on conflict do nothing;
  update cases set updated_at = now() where id = p_id; perform _audit('case.link', null, (select code from cases where id = p_id), p_kind || ' ' || p_ref);
  if p_kind = 'report' then update reports set case_id = p_id where code = upper(btrim(p_ref)); end if; end $$;
create or replace function public.staff_case_update(p_id bigint, p_status text, p_priority text, p_findings text, p_resolution text) returns void language plpgsql security definer set search_path = public as $$
begin perform _need('reports.act');
  update cases set status = coalesce(p_status, status), priority = coalesce(p_priority, priority), findings = coalesce(p_findings, findings), resolution = coalesce(p_resolution, resolution), updated_at = now() where id = p_id;
  perform _audit('case.update', null, (select code from cases where id = p_id), concat_ws(' · ', p_status, p_resolution)); end $$;

-- ---------- staff management (roles editor)
create or replace function public.staff_set_role_perm(p_role text, p_perm text, p_on boolean) returns void language plpgsql security definer set search_path = public as $$
begin perform _need('staff.manage');
  if p_role = 'owner' then raise exception 'The Owner role always has everything'; end if;
  if p_on and not has_perm(p_perm) then raise exception 'You cannot hand out a permission you do not have'; end if;
  if (select rank from roles where id = p_role) >= (select r.rank from staff s join roles r on r.id = s.role_id where s.user_id = auth.uid()) then raise exception 'You can only edit roles below your own'; end if;
  if p_on then insert into role_permissions values (p_role, p_perm) on conflict do nothing; else delete from role_permissions where role_id = p_role and perm = p_perm; end if;
  perform _audit('staff.role_perm', null, p_role, p_perm, null, jsonb_build_object('on', p_on)); end $$;
create or replace function public.staff_upsert_member(p_username text, p_role text, p_display text, p_active boolean default true) returns void language plpgsql security definer set search_path = public as $$
declare v_uid uuid := (select id from profiles where username = btrim(p_username)::citext); v_my int := (select r.rank from staff s join roles r on r.id = s.role_id where s.user_id = auth.uid());
begin perform _need('staff.manage');
  if v_uid is null then raise exception 'No player with that username'; end if;
  if v_uid = auth.uid() then raise exception 'You cannot change your own staff role'; end if;
  if (select rank from roles where id = p_role) >= v_my then raise exception 'You can only assign roles below your own'; end if;
  if exists (select 1 from staff s join roles r on r.id = s.role_id where s.user_id = v_uid and r.rank >= v_my) then raise exception 'That person outranks you'; end if;
  insert into staff(user_id, role_id, display_name, active, created_by) values (v_uid, p_role, coalesce(nullif(btrim(p_display), ''), p_username), p_active, auth.uid())
    on conflict (user_id) do update set role_id = excluded.role_id, display_name = excluded.display_name, active = excluded.active;
  perform _audit('staff.member', v_uid, p_role, case when p_active then 'set role' else 'deactivated' end); end $$;
create or replace function public.staff_temp_grant(p_username text, p_perm text, p_hours int, p_reason text) returns void language plpgsql security definer set search_path = public as $$
declare v_uid uuid := (select id from profiles where username = btrim(p_username)::citext);
begin perform _need('staff.manage');
  if not exists (select 1 from staff where user_id = v_uid and active) then raise exception 'That player is not active staff'; end if;
  if not has_perm(p_perm) then raise exception 'You cannot grant a permission you do not have'; end if;
  if v_uid = auth.uid() then raise exception 'You cannot grant yourself permissions'; end if;
  if p_hours < 1 or p_hours > 168 then raise exception 'Grants last 1–168 hours'; end if;
  insert into temp_grants(user_id, perm, expires_at, granted_by, reason) values (v_uid, p_perm, now() + make_interval(hours => p_hours), auth.uid(), p_reason);
  perform _audit('staff.temp_grant', v_uid, p_perm, p_reason, null, jsonb_build_object('hours', p_hours)); end $$;
create or replace function public.staff_temp_grants() returns jsonb language plpgsql stable security definer set search_path = public as $$
begin if staff_me() is null then raise exception 'Staff only'; end if;
  return coalesce((select jsonb_agg(jsonb_build_object('who', _sname(user_id), 'perm', perm, 'expires_at', expires_at, 'by', _sname(granted_by), 'reason', reason)) from temp_grants where expires_at > now()), '[]'::jsonb); end $$;

-- ---------- events
create table public.events (id bigint generated always as identity primary key, name text not null, description text not null default '', room_id text references public.rooms(id),
  starts_at timestamptz not null, ends_at timestamptz not null, reward_item text references public.items(id), reward_coins int not null default 0 check (reward_coins between 0 and 5000),
  published boolean not null default false, created_by uuid, created_at timestamptz not null default now(), check (ends_at > starts_at));
create table public.event_participation (event_id bigint references public.events(id) on delete cascade, user_id uuid references public.profiles(id) on delete cascade, claimed_at timestamptz not null default now(), primary key (event_id, user_id));
alter table public.events enable row level security; alter table public.event_participation enable row level security;
create or replace function public.get_active_events() returns jsonb language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', e.id, 'name', e.name, 'description', e.description, 'room_id', e.room_id, 'ends_at', e.ends_at, 'reward_item', e.reward_item, 'reward_coins', e.reward_coins,
    'claimed', exists (select 1 from event_participation p where p.event_id = e.id and p.user_id = auth.uid()))), '[]'::jsonb)
  from events e where e.published and now() between e.starts_at and e.ends_at;
$$;
create or replace function public.claim_event_reward(p_event bigint) returns jsonb language plpgsql security definer set search_path = public as $$
declare e events;
begin
  select * into e from events where id = p_event and published and now() between starts_at and ends_at; if not found then raise exception 'This event is not running'; end if;
  if e.room_id is not null and (select last_room from profiles where id = auth.uid()) is distinct from e.room_id then raise exception 'Go to the event room to claim this!'; end if;
  insert into event_participation(event_id, user_id) values (p_event, auth.uid());
  if e.reward_coins > 0 then perform _add_coins(auth.uid(), e.reward_coins, 'event_reward', 'EV-' || e.id); end if;
  if e.reward_item is not null then perform _grant_item(auth.uid(), e.reward_item, 'event_reward', 'EV-' || e.id); end if;
  return jsonb_build_object('coins', e.reward_coins, 'item', e.reward_item);
exception when unique_violation then raise exception 'You already claimed this event reward';
end $$;
create or replace function public.staff_events() returns jsonb language plpgsql stable security definer set search_path = public as $$
begin if staff_me() is null then raise exception 'Staff only'; end if;
  return jsonb_build_object('events', coalesce((select jsonb_agg(to_jsonb(e) || jsonb_build_object('claims', (select count(*) from event_participation where event_id = e.id)) order by e.starts_at desc) from events e), '[]'::jsonb),
    'items', (select jsonb_agg(jsonb_build_object('id', id, 'name', name)) from items), 'rooms', (select jsonb_agg(jsonb_build_object('id', id, 'name', name)) from rooms)); end $$;
create or replace function public.staff_event_save(p_id bigint, p_name text, p_desc text, p_room text, p_start timestamptz, p_end timestamptz, p_item text, p_coins int, p_published boolean) returns bigint language plpgsql security definer set search_path = public as $$
declare v_id bigint := p_id;
begin perform _need('events.manage');
  if v_id is null then insert into events(name, description, room_id, starts_at, ends_at, reward_item, reward_coins, published, created_by) values (p_name, coalesce(p_desc,''), nullif(p_room,''), p_start, p_end, nullif(p_item,''), coalesce(p_coins,0), p_published, auth.uid()) returning id into v_id;
  else update events set name = p_name, description = coalesce(p_desc,''), room_id = nullif(p_room,''), starts_at = p_start, ends_at = p_end, reward_item = nullif(p_item,''), reward_coins = coalesce(p_coins,0), published = p_published where id = v_id; end if;
  perform _audit('event.save', null, 'EV-' || v_id, p_name, null, jsonb_build_object('published', p_published, 'coins', p_coins, 'item', p_item)); return v_id; end $$;

-- ---------- analytics (real data, date range in days)
create or replace function public.staff_analytics(p_days int default 14) returns jsonb language plpgsql stable security definer set search_path = public as $$
declare d0 date := current_date - greatest(1, least(p_days, 90)) + 1;
begin if staff_me() is null then raise exception 'Staff only'; end if;
  return jsonb_build_object('from', d0, 'to', current_date,
    'daily', (select jsonb_agg(jsonb_build_object('day', d,
       'signups', (select count(*) from profiles where created_at::date = d),
       'active', (select count(distinct user_id) from (select user_id from chat_messages where created_at::date = d union select user_id from coin_ledger where created_at::date = d union select user_id from game_sessions where started_at::date = d) x),
       'coins_in', (select coalesce(sum(delta), 0) from coin_ledger where created_at::date = d and delta > 0 and reason <> 'trade'),
       'coins_out', (select coalesce(-sum(delta), 0) from coin_ledger where created_at::date = d and delta < 0 and reason <> 'trade'),
       'trades', (select count(*) from trades where completed_at::date = d), 'reports', (select count(*) from reports where created_at::date = d),
       'reports_closed', (select count(*) from reports where status in ('resolved','dismissed') and updated_at::date = d), 'tickets', (select count(*) from tickets where created_at::date = d),
       'games', (select count(*) from game_sessions where started_at::date = d)) order by d) from generate_series(d0, current_date, interval '1 day') d),
    'ticket_categories', (select coalesce(jsonb_object_agg(category, n), '{}'::jsonb) from (select category, count(*) n from tickets where created_at::date >= d0 group by 1) x),
    'report_categories', (select coalesce(jsonb_object_agg(category, n), '{}'::jsonb) from (select category, count(*) n from reports where created_at::date >= d0 group by 1) x),
    'coin_sources', (select coalesce(jsonb_object_agg(reason, n), '{}'::jsonb) from (select reason, sum(delta) n from coin_ledger where created_at::date >= d0 and delta > 0 group by 1) x),
    'popular_rooms', (select coalesce(jsonb_object_agg(room_id, n), '{}'::jsonb) from (select room_id, count(*) n from chat_messages where created_at::date >= d0 group by 1) x),
    'action_kinds', (select coalesce(jsonb_object_agg(kind, n), '{}'::jsonb) from (select kind, count(*) n from moderation_actions where created_at::date >= d0 group by 1) x),
    'appeals', jsonb_build_object('submitted', (select count(*) from appeals where created_at::date >= d0), 'overturned', (select count(*) from appeals where status in ('reversed','reduced') and created_at::date >= d0)),
    'support', jsonb_build_object('avg_first_reply_h', (select round(avg(extract(epoch from first_response_at - created_at)) / 3600, 1) from tickets where created_at::date >= d0 and first_response_at is not null),
       'avg_resolve_h', (select round(avg(extract(epoch from resolved_at - created_at)) / 3600, 1) from tickets where created_at::date >= d0 and resolved_at is not null),
       'csat', (select round(avg(satisfaction), 2) from tickets where satisfaction is not null and created_at::date >= d0), 'reopened', (select count(*) from ticket_events where event = 'player_replied' and created_at::date >= d0)),
    'economy', jsonb_build_object('total_coins', (select sum(coins) from wallets), 'items_in_circulation', (select count(*) from inventory), 'rarity', (select jsonb_object_agg(rarity, n) from (select it.rarity, count(*) n from inventory i join items it on it.id = i.item_id group by 1) x))); end $$;

-- ---------- AI assistant log + settings
create table public.ai_action_log (id bigint generated always as identity primary key, staff_id uuid, ticket_id bigint, request text not null, tool text not null, records text[],
  proposed jsonb, actual text, approval text not null default 'suggestion_only', model text, outcome text, created_at timestamptz not null default now());
alter table public.ai_action_log enable row level security;
create or replace function public.staff_ai_settings() returns jsonb language sql stable security definer set search_path = public as $$ select value from system_settings where key = 'ai' and staff_me() is not null; $$;
create or replace function public.staff_ai_settings_save(p jsonb) returns void language plpgsql security definer set search_path = public as $$
begin perform _need('ai.manage'); update system_settings set value = jsonb_build_object('enabled', coalesce((p->>'enabled')::boolean, false), 'model', coalesce(p->>'model', 'openai/gpt-4o-mini'), 'max_tokens', least(coalesce((p->>'max_tokens')::int, 700), 2000)), updated_at = now() where key = 'ai';
  perform _audit('ai.settings', null, 'ai', 'settings changed', null, p); end $$;
create or replace function public.staff_ai_log_add(p_ticket bigint, p_request text, p_tool text, p_records text[], p_proposed jsonb, p_model text, p_outcome text) returns void language plpgsql security definer set search_path = public as $$
begin perform _need('tickets.view'); insert into ai_action_log(staff_id, ticket_id, request, tool, records, proposed, model, outcome) values (auth.uid(), p_ticket, left(p_request, 2000), p_tool, p_records, p_proposed, p_model, p_outcome);
  if p_ticket is not null then insert into ticket_events(ticket_id, actor, event, detail) values (p_ticket, auth.uid(), 'ai_assist', p_tool || ': ' || p_outcome); end if; end $$;
create or replace function public.staff_ai_log() returns jsonb language plpgsql stable security definer set search_path = public as $$
begin perform _need('ai.manage'); return coalesce((select jsonb_agg(jsonb_build_object('at', created_at, 'who', _sname(staff_id), 'ticket', (select code from tickets where id = ticket_id), 'tool', tool, 'records', records, 'model', model, 'approval', approval, 'outcome', outcome) order by id desc) from (select * from ai_action_log order by id desc limit 100) x), '[]'::jsonb); end $$;

do $$ declare f text; allowed text[] := array['create_ticket','get_my_actions','create_appeal','get_active_events','claim_event_reward']; begin
  for f in select p.oid::regprocedure::text from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'public' and (p.proname = any(allowed) or p.proname like 'staff\_%') loop
    execute 'grant execute on function ' || f || ' to authenticated'; end loop;
  for f in select p.oid::regprocedure::text from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'public' and not (p.proname = any(allowed) or p.proname like 'staff\_%') and p.proname in ('get_my_actions') loop null; end loop;
end $$;
revoke execute on function public.create_ticket(text, text, text, text, text, text, jsonb, jsonb) from public, anon;;
