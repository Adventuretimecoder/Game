-- staff_rpcs (applied 20261215220222)
create table public.moderation_actions (
  id bigint generated always as identity primary key, code text generated always as ('MA-' || (id + 9000)::text) stored unique,
  user_id uuid not null references public.profiles(id) on delete cascade, staff_id uuid not null,
  kind text not null check (kind in ('warn','reminder','chat_restrict','trade_restrict','room_restrict','suspend','perm_suspend','freeze_item','unfreeze_item','remove_content','note')),
  hours int, reason text not null, policy_ref text, report_id bigint references public.reports(id), ticket_id bigint references public.tickets(id),
  restriction_id bigint references public.restrictions(id), created_at timestamptz not null default now(),
  reversed_at timestamptz, reversed_by uuid, reverse_reason text);
create index modact_user_idx on public.moderation_actions(user_id, created_at desc);
create table public.staff_notes (id bigint generated always as identity primary key, user_id uuid not null references public.profiles(id) on delete cascade,
  staff_id uuid not null, body text not null, ticket_id bigint, report_id bigint, created_at timestamptz not null default now());
alter table public.moderation_actions enable row level security; alter table public.staff_notes enable row level security;

create or replace function public.staff_me() returns jsonb language sql stable security definer set search_path = public as $$
  select jsonb_build_object('user_id', s.user_id, 'display_name', s.display_name, 'role', s.role_id, 'role_name', r.name,
    'perms', coalesce((select jsonb_agg(distinct perm) from (select perm from role_permissions where role_id = s.role_id union select perm from temp_grants where user_id = s.user_id and expires_at > now()) x), '[]'::jsonb))
  from staff s join roles r on r.id = s.role_id where s.user_id = auth.uid() and s.active;
$$;
create or replace function public._uname(p uuid) returns text language sql stable security definer set search_path = public as $$ select username::text from profiles where id = p $$;
create or replace function public._sname(p uuid) returns text language sql stable security definer set search_path = public as $$ select coalesce((select display_name from staff where user_id = p), (select username::text from profiles where id = p), 'System') $$;

create or replace function public.staff_dashboard() returns jsonb language plpgsql stable security definer set search_path = public as $$
begin
  if staff_me() is null then raise exception 'Staff only'; end if;
  return jsonb_build_object(
    'tickets_open', (select count(*) from tickets where status not in ('resolved','closed')),
    'tickets_unassigned', (select count(*) from tickets where status not in ('resolved','closed') and assigned_to is null),
    'tickets_mine', (select count(*) from tickets where status not in ('resolved','closed') and assigned_to = auth.uid()),
    'tickets_urgent', (select count(*) from tickets where status not in ('resolved','closed') and priority in ('urgent','high')),
    'reports_open', (select count(*) from reports where status not in ('resolved','dismissed')),
    'reports_unassigned', (select count(*) from reports where status not in ('resolved','dismissed') and assigned_to is null),
    'reports_urgent', (select count(*) from reports where status not in ('resolved','dismissed') and severity in ('urgent','high')),
    'reports_overdue', (select count(*) from reports where status not in ('resolved','dismissed') and due_at < now()),
    'alerts_open', (select count(*) from trade_alerts where status = 'open'),
    'active_restrictions', (select count(*) from restrictions where lifted_at is null and (ends_at is null or ends_at > now())),
    'avg_report_hours_7d', (select round(avg(extract(epoch from updated_at - created_at)) / 3600, 1) from reports where status in ('resolved','dismissed') and updated_at > now() - interval '7 days'),
    'avg_first_response_hours_7d', (select round(avg(extract(epoch from first_response_at - created_at)) / 3600, 1) from tickets where first_response_at > now() - interval '7 days'),
    'players_total', (select count(*) from profiles), 'players_active_24h', (select count(*) from profiles where last_seen > now() - interval '1 day'),
    'auto_filter_today', (select count(*) from chat_moderation_events where created_at > date_trunc('day', now())),
    'staff_activity', coalesce((select jsonb_agg(x) from (select _sname(staff_id) who, action, target_ref, created_at from audit_log order by id desc limit 12) x), '[]'::jsonb));
end $$;

create or replace function public.staff_search(p_q text) returns jsonb language plpgsql stable security definer set search_path = public as $$
declare q text := btrim(p_q); out jsonb := '[]'::jsonb;
begin
  if staff_me() is null then raise exception 'Staff only'; end if;
  if has_perm('users.view') then out := out || coalesce((select jsonb_agg(jsonb_build_object('type','player','id',id,'label',username,'sub','joined ' || to_char(created_at,'Mon DD, YYYY'))) from (select * from profiles where username ilike q || '%' or id::text = q limit 10) p), '[]'::jsonb); end if;
  if has_perm('tickets.view') then out := out || coalesce((select jsonb_agg(jsonb_build_object('type','ticket','id',id,'label',code,'sub',subject)) from tickets where code = upper(q)), '[]'::jsonb); end if;
  if has_perm('reports.view') then out := out || coalesce((select jsonb_agg(jsonb_build_object('type','report','id',id,'label',code,'sub',category || ' · ' || _uname(reported))) from reports where code = upper(q)), '[]'::jsonb); end if;
  if has_perm('trades.view') then out := out || coalesce((select jsonb_agg(jsonb_build_object('type','trade','id',id,'label',code,'sub',_uname(a) || ' ⇄ ' || _uname(b) || ' · ' || status)) from trades where code = upper(q)), '[]'::jsonb); end if;
  if has_perm('users.view') and upper(q) ~ '^IT-\d+$' then out := out || coalesce((select jsonb_agg(jsonb_build_object('type','item','id',i.id,'label','IT-' || i.id,'sub',it.name || ' · owned by ' || _uname(i.owner_id))) from inventory i join items it on it.id = i.item_id where i.id = substr(q, 4)::bigint), '[]'::jsonb); end if;
  return out;
end $$;

create or replace function public.staff_tickets(p_view text) returns jsonb language plpgsql stable security definer set search_path = public as $$
begin
  perform _need('tickets.view');
  return coalesce((select jsonb_agg(x order by x.ord, x.updated_at desc) from (
    select t.id, t.code, t.subject, t.category, t.status, t.priority, t.updated_at, t.created_at, _uname(t.user_id) as player, _sname(t.assigned_to) as assigned,
      case t.priority when 'urgent' then 0 when 'high' then 1 when 'normal' then 2 else 3 end as ord
    from tickets t where case p_view
      when 'mine' then t.assigned_to = auth.uid() and t.status not in ('resolved','closed')
      when 'unassigned' then t.assigned_to is null and t.status not in ('resolved','closed')
      when 'urgent' then t.priority in ('urgent','high') and t.status not in ('resolved','closed')
      when 'waiting_player' then t.status = 'waiting_player' when 'waiting_staff' then t.status in ('waiting_staff','new','open')
      when 'escalated' then t.status = 'escalated' when 'closed' then t.status in ('resolved','closed') and t.updated_at > now() - interval '14 days'
      else t.status not in ('resolved','closed') end
    limit 200) x), '[]'::jsonb);
end $$;
create or replace function public.staff_ticket(p_id bigint) returns jsonb language plpgsql stable security definer set search_path = public as $$
declare t tickets;
begin
  perform _need('tickets.view');
  select * into t from tickets where id = p_id; if not found then raise exception 'Ticket not found'; end if;
  return to_jsonb(t) || jsonb_build_object('player', _uname(t.user_id), 'assigned', _sname(t.assigned_to),
    'player_info', jsonb_build_object('id', t.user_id, 'created_at', (select created_at from profiles where id = t.user_id), 'coins', (select coins from wallets where user_id = t.user_id),
       'restrictions', (select count(*) from restrictions where user_id = t.user_id and lifted_at is null and (ends_at is null or ends_at > now())),
       'tickets', (select count(*) from tickets where user_id = t.user_id), 'warnings', (select count(*) from moderation_actions where user_id = t.user_id and kind = 'warn' and reversed_at is null)),
    'messages', coalesce((select jsonb_agg(jsonb_build_object('id', m.id, 'name', case when m.is_staff then _sname(m.author) else _uname(m.author) end, 'staff', m.is_staff, 'internal', m.internal, 'body', m.body, 'at', m.created_at) order by m.created_at) from ticket_messages m where m.ticket_id = t.id), '[]'::jsonb),
    'events', coalesce((select jsonb_agg(jsonb_build_object('who', _sname(e.actor), 'event', e.event, 'detail', e.detail, 'at', e.created_at) order by e.created_at) from ticket_events e where e.ticket_id = t.id), '[]'::jsonb),
    'other_tickets', coalesce((select jsonb_agg(jsonb_build_object('id', id, 'code', code, 'subject', subject, 'status', status)) from tickets where user_id = t.user_id and id <> t.id), '[]'::jsonb));
end $$;
create or replace function public.staff_ticket_reply(p_id bigint, p_body text, p_internal boolean, p_status text default null) returns void language plpgsql security definer set search_path = public as $$
declare t tickets;
begin
  perform _need(case when p_internal then 'tickets.view' else 'tickets.reply' end);
  select * into t from tickets where id = p_id for update; if not found then raise exception 'Ticket not found'; end if;
  if btrim(coalesce(p_body,'')) = '' then raise exception 'Empty message'; end if;
  insert into ticket_messages(ticket_id, author, is_staff, internal, body) values (p_id, auth.uid(), true, p_internal, btrim(p_body));
  update tickets set status = coalesce(p_status, case when p_internal then status else 'waiting_player' end), updated_at = now(),
    first_response_at = case when not p_internal then coalesce(first_response_at, now()) else first_response_at end,
    assigned_to = coalesce(assigned_to, auth.uid()), resolved_at = case when p_status in ('resolved','closed') then now() else resolved_at end where id = p_id;
  insert into ticket_events(ticket_id, actor, event, detail) values (p_id, auth.uid(), case when p_internal then 'internal_note' else 'replied' end, p_status);
  if not p_internal then perform _notify(t.user_id, 'ticket', 'Support replied to ' || t.code, left(btrim(p_body), 140), t.code); end if;
end $$;
create or replace function public.staff_ticket_update(p_id bigint, p_status text, p_priority text, p_assign uuid, p_tags text[]) returns void language plpgsql security definer set search_path = public as $$
declare t tickets;
begin
  perform _need('tickets.view');
  select * into t from tickets where id = p_id for update; if not found then raise exception 'Ticket not found'; end if;
  if p_assign is distinct from t.assigned_to and p_assign is distinct from auth.uid() then perform _need('tickets.assign'); end if;
  if p_assign is not null and not exists (select 1 from staff where user_id = p_assign and active) then raise exception 'Not a staff member'; end if;
  update tickets set status = coalesce(p_status, status), priority = coalesce(p_priority, priority), assigned_to = p_assign, tags = coalesce(p_tags, tags), updated_at = now(),
    resolved_at = case when p_status in ('resolved','closed') then now() else resolved_at end where id = p_id;
  insert into ticket_events(ticket_id, actor, event, detail) values (p_id, auth.uid(), 'updated', concat_ws(' · ', 'status ' || p_status, 'priority ' || p_priority, 'assigned ' || _sname(p_assign)));
  if p_status = 'resolved' and t.status <> 'resolved' then perform _notify(t.user_id, 'ticket', t.code || ' was resolved', 'Open Help to see the answer or reply if you still need help.', t.code); end if;
end $$;
create or replace function public._tlog(p_ticket bigint, p_what text) returns void language sql security definer set search_path = public as $$
  insert into ticket_events(ticket_id, actor, event, detail) select p_ticket, auth.uid(), 'quick_action', p_what where p_ticket is not null;
$$;

create or replace function public.staff_inventory(p_user uuid, p_ticket bigint default null) returns jsonb language plpgsql security definer set search_path = public as $$
begin
  perform _need('users.view'); perform _tlog(p_ticket, 'Inspected inventory of ' || _uname(p_user));
  return coalesce((select jsonb_agg(jsonb_build_object('inv_id', i.id, 'item_id', it.id, 'name', it.name, 'rarity', it.rarity, 'frozen', i.frozen, 'frozen_reason', i.frozen_reason, 'source', i.source, 'acquired_at', i.acquired_at) order by i.acquired_at desc)
    from inventory i join items it on it.id = i.item_id where i.owner_id = p_user), '[]'::jsonb);
end $$;
create or replace function public.staff_item_history(p_inv bigint, p_ticket bigint default null) returns jsonb language plpgsql security definer set search_path = public as $$
begin
  perform _need('users.view'); perform _tlog(p_ticket, 'Ownership history of IT-' || p_inv);
  return jsonb_build_object('item', (select jsonb_build_object('inv_id', i.id, 'name', it.name, 'rarity', it.rarity, 'owner', _uname(i.owner_id), 'frozen', i.frozen) from inventory i join items it on it.id = i.item_id where i.id = p_inv),
    'history', coalesce((select jsonb_agg(jsonb_build_object('from', _uname(from_user), 'to', _uname(to_user), 'reason', reason, 'ref', ref, 'staff', _sname(staff_id), 'at', created_at) order by created_at) from item_history where inventory_id = p_inv), '[]'::jsonb));
end $$;
create or replace function public.staff_find_item(p_user uuid, p_query text, p_ticket bigint default null) returns jsonb language plpgsql security definer set search_path = public as $$
begin
  perform _need('users.view'); perform _tlog(p_ticket, 'Searched for "' || p_query || '" owned by ' || _uname(p_user));
  return coalesce((select jsonb_agg(distinct jsonb_build_object('inv_id', i.id, 'name', it.name, 'now_owner', _uname(i.owner_id), 'still_theirs', i.owner_id = p_user, 'frozen', i.frozen))
    from item_history h join inventory i on i.id = h.inventory_id join items it on it.id = i.item_id
    where (h.to_user = p_user or h.from_user = p_user) and (it.name ilike '%' || p_query || '%' or it.id ilike '%' || p_query || '%')), '[]'::jsonb);
end $$;
create or replace function public.staff_freeze_item(p_inv bigint, p_freeze boolean, p_reason text, p_ticket bigint default null, p_report bigint default null) returns void language plpgsql security definer set search_path = public as $$
declare i inventory;
begin
  perform _need('items.freeze');
  if btrim(coalesce(p_reason,'')) = '' then raise exception 'A reason is required'; end if;
  select * into i from inventory where id = p_inv for update; if not found then raise exception 'Item not found'; end if;
  update inventory set frozen = p_freeze, frozen_reason = case when p_freeze then p_reason end where id = p_inv;
  insert into moderation_actions(user_id, staff_id, kind, reason, ticket_id, report_id) values (i.owner_id, auth.uid(), case when p_freeze then 'freeze_item' else 'unfreeze_item' end, p_reason || ' (IT-' || p_inv || ')', p_ticket, p_report);
  perform _audit(case when p_freeze then 'item.freeze' else 'item.unfreeze' end, i.owner_id, 'IT-' || p_inv, p_reason, jsonb_build_object('frozen', i.frozen), jsonb_build_object('frozen', p_freeze), p_ticket, p_report);
  perform _tlog(p_ticket, (case when p_freeze then 'Froze' else 'Unfroze' end) || ' IT-' || p_inv);
end $$;
create or replace function public.staff_trade(p_code text, p_ticket bigint default null) returns jsonb language plpgsql security definer set search_path = public as $$
declare v_id bigint := (select id from trades where code = upper(btrim(p_code)));
begin
  perform _need('trades.view'); if v_id is null then raise exception 'Trade not found'; end if;
  perform _tlog(p_ticket, 'Opened trade ' || upper(p_code));
  return get_trade_for_staff(v_id);
end $$;
create or replace function public.staff_user_trades(p_user uuid) returns jsonb language plpgsql stable security definer set search_path = public as $$
begin
  perform _need('trades.view');
  return coalesce((select jsonb_agg(jsonb_build_object('code', t.code, 'status', t.status, 'with', _uname(case when t.a = p_user then t.b else t.a end), 'at', t.created_at,
     'gave', (select count(*) from trade_items where trade_id = t.id and from_user = p_user), 'got', (select count(*) from trade_items where trade_id = t.id and from_user <> p_user)) order by t.created_at desc)
    from (select * from trades where p_user in (a, b) order by created_at desc limit 40) t), '[]'::jsonb);
end $$;
create or replace function public.staff_reverse_trade(p_code text, p_reason text, p_ticket bigint default null) returns text language plpgsql security definer set search_path = public as $$
declare t trades; r record; v_back int := 0; v_skip int := 0;
begin
  perform _need('trades.reverse');
  if btrim(coalesce(p_reason,'')) = '' then raise exception 'A reason is required'; end if;
  select * into t from trades where code = upper(btrim(p_code)) for update;
  if not found or t.status <> 'completed' then raise exception 'Only completed trades can be reversed'; end if;
  perform 1 from inventory where id in (select inventory_id from trade_items where trade_id = t.id) for update;
  for r in select ti.inventory_id, ti.from_user, i.owner_id from trade_items ti join inventory i on i.id = ti.inventory_id where ti.trade_id = t.id loop
    if r.owner_id = (case when r.from_user = t.a then t.b else t.a end) then
      update inventory set owner_id = r.from_user where id = r.inventory_id;
      insert into item_history(inventory_id, from_user, to_user, reason, ref, staff_id) values (r.inventory_id, r.owner_id, r.from_user, 'trade_reversal', t.code, auth.uid());
      v_back := v_back + 1;
    else
      v_skip := v_skip + 1;
    end if;
  end loop;
  if t.a_coins > 0 and (select coins from wallets where user_id = t.b) >= t.a_coins then perform _add_coins(t.b, -t.a_coins, 'trade_reversal', t.code, auth.uid()); perform _add_coins(t.a, t.a_coins, 'trade_reversal', t.code, auth.uid()); end if;
  if t.b_coins > 0 and (select coins from wallets where user_id = t.a) >= t.b_coins then perform _add_coins(t.a, -t.b_coins, 'trade_reversal', t.code, auth.uid()); perform _add_coins(t.b, t.b_coins, 'trade_reversal', t.code, auth.uid()); end if;
  insert into trade_events(trade_id, user_id, event, detail) values (t.id, auth.uid(), 'reversed', jsonb_build_object('reason', p_reason, 'returned', v_back, 'skipped', v_skip));
  perform _audit('trade.reverse', t.a, t.code, p_reason, null, jsonb_build_object('items_returned', v_back, 'items_skipped', v_skip), p_ticket);
  perform _tlog(p_ticket, 'Reversed ' || t.code || ' (' || v_back || ' returned, ' || v_skip || ' skipped)');
  perform _notify(t.a, 'trade', 'A trade was reversed by staff', t.code || ' was reversed after a review.', t.code);
  perform _notify(t.b, 'trade', 'A trade was reversed by staff', t.code || ' was reversed after a review.', t.code);
  return format('%s item(s) returned, %s skipped (no longer owned by the receiver)', v_back, v_skip);
end $$;
create or replace function public.staff_revoke_sessions(p_user uuid, p_reason text, p_ticket bigint default null) returns void language plpgsql security definer set search_path = public, auth as $$
begin
  perform _need('account.security');
  if btrim(coalesce(p_reason,'')) = '' then raise exception 'A reason is required'; end if;
  delete from auth.refresh_tokens where user_id = p_user::text;
  delete from auth.sessions where user_id = p_user;
  perform _audit('account.revoke_sessions', p_user, null, p_reason, null, null, p_ticket);
  perform _tlog(p_ticket, 'Revoked all sessions for ' || _uname(p_user));
end $$;
create or replace function public.staff_security_history(p_user uuid, p_ticket bigint default null) returns jsonb language plpgsql security definer set search_path = public, auth as $$
begin
  perform _need('account.security'); perform _tlog(p_ticket, 'Viewed security history of ' || _uname(p_user));
  perform _audit('account.view_security', p_user, null, 'viewed security history', null, null, p_ticket);
  return jsonb_build_object('email_confirmed', (select email_confirmed_at is not null from auth.users where id = p_user), 'last_sign_in', (select last_sign_in_at from auth.users where id = p_user),
    'events', coalesce((select jsonb_agg(jsonb_build_object('action', payload->>'action', 'at', created_at) order by created_at desc) from (select * from auth.audit_log_entries where payload->>'actor_id' = p_user::text order by created_at desc limit 20) a), '[]'::jsonb));
end $$;
create or replace function public.staff_email_for_reset(p_user uuid, p_reason text, p_ticket bigint default null) returns text language plpgsql security definer set search_path = public, auth as $$
begin
  perform _need('account.security');
  if btrim(coalesce(p_reason,'')) = '' then raise exception 'A reason is required'; end if;
  perform _audit('account.password_reset', p_user, null, p_reason, null, null, p_ticket);
  perform _tlog(p_ticket, 'Sent password reset to ' || _uname(p_user));
  return (select email from auth.users where id = p_user);
end $$;
create or replace function public.staff_note(p_user uuid, p_body text, p_ticket bigint default null, p_report bigint default null) returns void language plpgsql security definer set search_path = public as $$
begin
  perform _need('users.view');
  insert into staff_notes(user_id, staff_id, body, ticket_id, report_id) values (p_user, auth.uid(), btrim(p_body), p_ticket, p_report);
  perform _tlog(p_ticket, 'Added account note');
end $$;
create or replace function public.staff_notify(p_user uuid, p_title text, p_body text, p_ticket bigint default null) returns void language plpgsql security definer set search_path = public as $$
begin
  perform _need('tickets.reply'); perform _notify(p_user, 'staff', p_title, p_body);
  perform _audit('player.notify', p_user, null, p_title, null, null, p_ticket); perform _tlog(p_ticket, 'Sent notification: ' || p_title);
end $$;
create or replace function public.staff_adjust_coins(p_user uuid, p_delta bigint, p_reason text, p_ticket bigint default null) returns bigint language plpgsql security definer set search_path = public as $$
declare v_before bigint; v_after bigint;
begin
  perform _need('economy.adjust');
  if btrim(coalesce(p_reason,'')) = '' then raise exception 'A reason is required'; end if;
  if abs(p_delta) > 5000 and (select role_id from staff where user_id = auth.uid()) <> 'owner' then raise exception 'Changes over 5,000 coins need the Owner'; end if;
  select coins into v_before from wallets where user_id = p_user for update;
  v_after := _add_coins(p_user, p_delta, 'staff_adjustment', p_reason, auth.uid());
  perform _audit('economy.adjust_coins', p_user, null, p_reason, jsonb_build_object('coins', v_before), jsonb_build_object('coins', v_after), p_ticket);
  perform _tlog(p_ticket, format('Adjusted coins by %s', p_delta));
  return v_after;
end $$;
create or replace function public.staff_ledger(p_user uuid) returns jsonb language plpgsql stable security definer set search_path = public as $$
begin perform _need('users.view');
  return coalesce((select jsonb_agg(jsonb_build_object('delta', delta, 'balance', balance_after, 'reason', reason, 'ref', ref, 'staff', _sname(staff_id), 'at', created_at) order by id desc) from (select * from coin_ledger where user_id = p_user order by id desc limit 50) x), '[]'::jsonb);
end $$;

create or replace function public.staff_mod_action(p_user uuid, p_kind text, p_hours int, p_reason text, p_policy text default null, p_report bigint default null, p_ticket bigint default null) returns text language plpgsql security definer set search_path = public as $$
declare v_perm text; v_rid bigint; v_aid bigint; v_code text; v_rkind text; v_title text; v_body text;
begin
  v_perm := case p_kind when 'warn' then 'mod.warn' when 'reminder' then 'mod.warn' when 'chat_restrict' then 'mod.chat_restrict' when 'trade_restrict' then 'mod.trade_restrict'
    when 'room_restrict' then 'mod.room_restrict' when 'suspend' then 'mod.suspend' when 'perm_suspend' then 'mod.perm_suspend' else null end;
  if v_perm is null then raise exception 'Unknown action'; end if;
  perform _need(v_perm);
  if btrim(coalesce(p_reason,'')) = '' then raise exception 'A reason is required'; end if;
  if exists (select 1 from staff where user_id = p_user) and (select rank from roles r join staff s on s.role_id = r.id where s.user_id = p_user) >= (select rank from roles r join staff s on s.role_id = r.id where s.user_id = auth.uid()) then
    raise exception 'You cannot take action on staff of the same or higher rank'; end if;
  if p_kind = 'suspend' and (p_hours is null or p_hours < 1 or p_hours > 720) then raise exception 'Suspensions must be 1–720 hours'; end if;
  if p_kind in ('chat_restrict','trade_restrict','room_restrict') and (p_hours is null or p_hours < 1 or p_hours > 2160) then raise exception 'Restrictions must be 1–2160 hours'; end if;
  v_rkind := case p_kind when 'chat_restrict' then 'chat' when 'trade_restrict' then 'trade' when 'room_restrict' then 'room' when 'suspend' then 'suspend' when 'perm_suspend' then 'suspend' end;
  if v_rkind is not null then
    insert into restrictions(user_id, kind, ends_at, reason, created_by) values (p_user, v_rkind, case when p_kind = 'perm_suspend' then null else now() + make_interval(hours => p_hours) end, p_reason, auth.uid()) returning id into v_rid;
  end if;
  insert into moderation_actions(user_id, staff_id, kind, hours, reason, policy_ref, report_id, ticket_id, restriction_id) values (p_user, auth.uid(), p_kind, p_hours, p_reason, p_policy, p_report, p_ticket, v_rid) returning id, code into v_aid, v_code;
  update restrictions set action_id = v_aid where id = v_rid;
  v_title := case p_kind when 'warn' then 'Warning from Snowfall staff' when 'reminder' then 'A friendly reminder' when 'chat_restrict' then 'Your chat is paused'
    when 'trade_restrict' then 'Your trading is paused' when 'room_restrict' then 'Some rooms are paused for you' else 'Your account is suspended' end;
  v_body := coalesce(p_policy || ': ', '') || p_reason || case when p_hours is not null and p_kind <> 'perm_suspend' then format(' (for %s hours)', p_hours) else '' end || case when p_kind not in ('reminder') then ' You can appeal from Help.' else '' end;
  perform _notify(p_user, 'moderation', v_title, v_body, v_code);
  perform _audit('mod.' || p_kind, p_user, v_code, p_reason, null, jsonb_build_object('hours', p_hours, 'policy', p_policy), p_ticket, p_report);
  if p_report is not null then insert into report_events(report_id, actor, event, detail) values (p_report, auth.uid(), 'action', v_code || ' ' || p_kind || coalesce(' ' || p_hours || 'h', '')); end if;
  perform _tlog(p_ticket, 'Moderation ' || v_code || ' ' || p_kind);
  if p_kind in ('suspend','perm_suspend') then delete from auth.refresh_tokens where user_id = p_user::text; end if;
  return v_code;
end $$;
create or replace function public.staff_lift_action(p_action bigint, p_reason text) returns void language plpgsql security definer set search_path = public as $$
declare a moderation_actions;
begin
  perform _need('mod.lift');
  if btrim(coalesce(p_reason,'')) = '' then raise exception 'A reason is required'; end if;
  select * into a from moderation_actions where id = p_action for update; if not found or a.reversed_at is not null then raise exception 'Action not found or already reversed'; end if;
  update moderation_actions set reversed_at = now(), reversed_by = auth.uid(), reverse_reason = p_reason where id = p_action;
  update restrictions set lifted_at = now(), lifted_by = auth.uid() where id = a.restriction_id and lifted_at is null;
  perform _notify(a.user_id, 'moderation', 'A moderation action was lifted', a.code || ' no longer applies.', a.code);
  perform _audit('mod.lift', a.user_id, a.code, p_reason, jsonb_build_object('kind', a.kind), jsonb_build_object('lifted', true));
end $$;
create or replace function public.staff_policy_suggestion(p_user uuid, p_category text) returns jsonb language plpgsql stable security definer set search_path = public as $$
declare n int; k text := case when p_category = 'scam' then 'trade_restrict' when p_category in ('room','name') then 'warn' else 'chat_restrict' end;
  rule text := case p_category when 'scam' then 'Rule 4.2 Trade scams' when 'bullying' then 'Rule 1.1 Be kind' when 'spam' then 'Rule 1.3 No spam' when 'personal_info' then 'Rule 2.1 Keep info private'
    when 'name' then 'Rule 3.1 Names' when 'room' then 'Rule 3.2 Rooms and outfits' when 'cheating' then 'Rule 5.1 Fair play' else 'Community rules' end;
begin
  perform _need('reports.view');
  select count(*) into n from moderation_actions where user_id = p_user and reversed_at is null and kind in ('warn','chat_restrict','trade_restrict','room_restrict','suspend');
  return jsonb_build_object('policy', rule, 'prior', n, 'step', n + 1,
    'kind', case when n = 0 then 'warn' when n <= 2 then k else 'suspend' end,
    'hours', case when n = 0 then null when n = 1 then 24 when n = 2 then 168 else 72 end,
    'text', case when n = 0 then 'No earlier actions, so step 1: a warning.' when n = 1 then '1 earlier action, so step 2: a 24-hour restriction.'
      when n = 2 then '2 earlier actions, so step 3: a 7-day restriction.' else format('%s earlier actions, so step 4: a 3-day suspension (needs Senior Mod).', n) end);
end $$;

create or replace function public.staff_reports(p_view text) returns jsonb language plpgsql stable security definer set search_path = public as $$
begin
  perform _need('reports.view');
  return coalesce((select jsonb_agg(x order by x.ord, x.created_at) from (
    select r.id, r.code, r.category, r.severity, r.status, r.created_at, r.due_at, _uname(r.reported) reported, _uname(r.reporter) reporter, _sname(r.assigned_to) assigned,
      case r.severity when 'urgent' then 0 when 'high' then 1 when 'medium' then 2 else 3 end ord
    from reports r where case p_view when 'mine' then r.assigned_to = auth.uid() and r.status not in ('resolved','dismissed')
      when 'unassigned' then r.assigned_to is null and r.status not in ('resolved','dismissed') when 'urgent' then r.severity in ('urgent','high') and r.status not in ('resolved','dismissed')
      when 'closed' then r.status in ('resolved','dismissed') and r.updated_at > now() - interval '14 days' else r.status not in ('resolved','dismissed') end limit 200) x), '[]'::jsonb);
end $$;
create or replace function public.staff_report(p_id bigint) returns jsonb language plpgsql stable security definer set search_path = public as $$
declare r reports;
begin
  perform _need('reports.view');
  select * into r from reports where id = p_id; if not found then raise exception 'Report not found'; end if;
  return to_jsonb(r) || jsonb_build_object('reported_name', _uname(r.reported), 'reporter_name', _uname(r.reporter), 'assigned', _sname(r.assigned_to),
    'reported_info', jsonb_build_object('id', r.reported, 'created_at', (select created_at from profiles where id = r.reported),
      'warnings', (select count(*) from moderation_actions where user_id = r.reported and kind = 'warn' and reversed_at is null),
      'active_restrictions', coalesce((select jsonb_agg(kind) from restrictions where user_id = r.reported and lifted_at is null and (ends_at is null or ends_at > now())), '[]'::jsonb),
      'trades', (select count(*) from trades where status = 'completed' and r.reported in (a, b)),
      'one_sided', (select count(*) from trades t where t.status = 'completed' and r.reported in (t.a, t.b) and not exists (select 1 from trade_items where trade_id = t.id and from_user = r.reported) and (case when t.a = r.reported then t.a_coins else t.b_coins end) = 0),
      'web', coalesce((select jsonb_agg(jsonb_build_object('name', _uname(case when t.a = r.reported then t.b else t.a end), 'one_sided', not exists (select 1 from trade_items where trade_id = t.id and from_user = r.reported))) from (select * from trades where status = 'completed' and r.reported in (a, b) order by completed_at desc limit 8) t), '[]'::jsonb)),
    'reporter_info', jsonb_build_object('filed', (select count(*) from reports where reporter = r.reporter), 'upheld', (select count(*) from reports where reporter = r.reporter and status = 'resolved'), 'dismissed', (select count(*) from reports where reporter = r.reporter and status = 'dismissed')),
    'related', coalesce((select jsonb_agg(jsonb_build_object('id', x.id, 'code', x.code, 'category', x.category, 'status', x.status, 'reporter', _uname(x.reporter), 'at', x.created_at) order by x.created_at desc) from reports x where x.reported = r.reported and x.id <> r.id and x.created_at > now() - interval '30 days'), '[]'::jsonb),
    'notes', coalesce((select jsonb_agg(jsonb_build_object('who', _sname(staff_id), 'body', body, 'at', created_at) order by created_at) from report_notes where report_id = r.id), '[]'::jsonb),
    'events', coalesce((select jsonb_agg(jsonb_build_object('who', _sname(actor), 'event', event, 'detail', detail, 'at', created_at) order by created_at) from report_events where report_id = r.id), '[]'::jsonb),
    'suggestion', staff_policy_suggestion(r.reported, r.category));
end $$;
create or replace function public.staff_report_update(p_id bigint, p_status text, p_assign uuid, p_resolution text default null) returns void language plpgsql security definer set search_path = public as $$
declare r reports;
begin
  perform _need('reports.act');
  select * into r from reports where id = p_id for update; if not found then raise exception 'Report not found'; end if;
  if p_status in ('resolved','dismissed') and btrim(coalesce(p_resolution, '')) = '' then raise exception 'Add a resolution note'; end if;
  update reports set status = coalesce(p_status, status), assigned_to = p_assign, resolution = coalesce(p_resolution, resolution), updated_at = now() where id = p_id;
  insert into report_events(report_id, actor, event, detail) values (p_id, auth.uid(), 'updated', concat_ws(' · ', 'status ' || p_status, 'assigned ' || _sname(p_assign), p_resolution));
  perform _audit('report.update', r.reported, r.code, coalesce(p_resolution, 'status change'), jsonb_build_object('status', r.status), jsonb_build_object('status', p_status), null, p_id);
  if p_status in ('resolved','dismissed') and r.status not in ('resolved','dismissed') and r.reporter is not null then
    perform _notify(r.reporter, 'report', 'Your report ' || r.code || ' was reviewed', case when p_status = 'resolved' then 'Thanks! Staff took action.' else 'Staff reviewed it and found no rule was broken.' end, r.code);
  end if;
end $$;
create or replace function public.staff_report_note(p_id bigint, p_body text) returns void language plpgsql security definer set search_path = public as $$
begin perform _need('reports.view'); insert into report_notes(report_id, staff_id, body) values (p_id, auth.uid(), btrim(p_body)); end $$;
create or replace function public.staff_trade_alerts(p_status text default 'open') returns jsonb language plpgsql stable security definer set search_path = public as $$
begin perform _need('trades.view');
  return coalesce((select jsonb_agg(jsonb_build_object('id', a.id, 'kind', a.kind, 'reason', a.reason, 'status', a.status, 'player', _uname(a.user_id), 'user_id', a.user_id, 'trade', (select code from trades where id = a.trade_id), 'at', a.created_at) order by a.created_at desc)
    from trade_alerts a where a.status = p_status or p_status = 'all'), '[]'::jsonb);
end $$;
create or replace function public.staff_alert_update(p_id bigint, p_status text) returns void language plpgsql security definer set search_path = public as $$
begin perform _need('trades.view'); update trade_alerts set status = p_status, reviewed_by = auth.uid() where id = p_id; perform _audit('trade_alert.' || p_status, null, 'ALERT-' || p_id, 'alert review'); end $$;

create or replace function public.staff_user(p_user uuid) returns jsonb language plpgsql security definer set search_path = public as $$
begin
  perform _need('users.view');
  return (select jsonb_build_object('id', p.id, 'username', p.username, 'color', p.color, 'created_at', p.created_at, 'last_seen', p.last_seen, 'last_room', p.last_room, 'bio', p.bio,
    'coins', w.coins, 'wallet_frozen', w.frozen, 'staff_role', (select role_id from staff where user_id = p.id),
    'restrictions', coalesce((select jsonb_agg(jsonb_build_object('id', id, 'kind', kind, 'ends_at', ends_at, 'reason', reason, 'lifted_at', lifted_at, 'active', lifted_at is null and (ends_at is null or ends_at > now())) order by created_at desc) from restrictions where user_id = p.id), '[]'::jsonb),
    'actions', coalesce((select jsonb_agg(jsonb_build_object('id', id, 'code', code, 'kind', kind, 'hours', hours, 'reason', reason, 'policy', policy_ref, 'staff', _sname(staff_id), 'at', created_at, 'reversed', reversed_at is not null) order by created_at desc) from moderation_actions where user_id = p.id), '[]'::jsonb),
    'reports_against', coalesce((select jsonb_agg(jsonb_build_object('id', id, 'code', code, 'category', category, 'status', status, 'at', created_at) order by created_at desc) from reports where reported = p.id), '[]'::jsonb),
    'reports_filed', (select count(*) from reports where reporter = p.id),
    'tickets', coalesce((select jsonb_agg(jsonb_build_object('id', id, 'code', code, 'subject', subject, 'status', status) order by created_at desc) from tickets where user_id = p.id), '[]'::jsonb),
    'notes', coalesce((select jsonb_agg(jsonb_build_object('who', _sname(staff_id), 'body', body, 'at', created_at) order by created_at desc) from staff_notes where user_id = p.id), '[]'::jsonb),
    'filter_hits_7d', (select count(*) from chat_moderation_events where user_id = p.id and created_at > now() - interval '7 days'))
  from profiles p join wallets w on w.user_id = p.id where p.id = p_user);
end $$;
create or replace function public.staff_chat_context(p_room text, p_at timestamptz, p_minutes int default 5) returns jsonb language plpgsql security definer set search_path = public as $$
begin perform _need('reports.view'); perform _audit('chat.view_context', null, p_room, 'chat context ' || p_at::text);
  return coalesce((select jsonb_agg(jsonb_build_object('id', c.id, 'user', _uname(c.user_id), 'body', c.body, 'at', c.created_at, 'status', c.status) order by c.created_at)
    from chat_messages c where c.room_id = p_room and c.created_at between p_at - make_interval(mins => p_minutes) and p_at + make_interval(mins => p_minutes)), '[]'::jsonb);
end $$;
create or replace function public.staff_audit(p_action text default null, p_target text default null, p_limit int default 100) returns jsonb language plpgsql security definer set search_path = public as $$
begin
  perform _need('audit.view');
  perform _audit('audit.read', null, null, concat_ws(' ', 'filter', p_action, p_target));
  return coalesce((select jsonb_agg(jsonb_build_object('id', id, 'staff', _sname(staff_id), 'action', action, 'target', _uname(target_user), 'ref', target_ref, 'reason', reason, 'before', before, 'after', after, 'ticket', ticket_id, 'report', report_id, 'result', result, 'at', created_at) order by id desc)
    from (select * from audit_log where (p_action is null or action ilike p_action || '%') and (p_target is null or target_ref ilike '%' || p_target || '%' or target_user = (select id from profiles where username = p_target::citext)) order by id desc limit least(p_limit, 500)) x), '[]'::jsonb);
end $$;
create or replace function public.staff_roster() returns jsonb language plpgsql stable security definer set search_path = public as $$
begin if staff_me() is null then raise exception 'Staff only'; end if;
  return jsonb_build_object('staff', coalesce((select jsonb_agg(jsonb_build_object('user_id', user_id, 'name', display_name, 'role', role_id, 'active', active)) from staff), '[]'::jsonb),
    'roles', (select jsonb_agg(jsonb_build_object('id', id, 'name', name, 'rank', rank, 'perms', (select coalesce(jsonb_agg(perm), '[]'::jsonb) from role_permissions where role_id = roles.id)) order by rank desc) from roles),
    'permissions', (select jsonb_agg(jsonb_build_object('id', id, 'description', description)) from permissions));
end $$;

do $$ declare f text; begin
  for f in select p.oid::regprocedure::text from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'public' and p.proname like 'staff\_%' loop
    execute 'grant execute on function ' || f || ' to authenticated';
  end loop;
end $$;;
