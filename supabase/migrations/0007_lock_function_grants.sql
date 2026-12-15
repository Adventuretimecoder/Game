-- lock_function_grants (applied 20261215220831)
revoke execute on all functions in schema public from public, anon, authenticated;
grant execute on function public.username_available(text) to anon, authenticated;
grant execute on function public.handle_new_user() to supabase_auth_admin;
do $$ declare f text; allowed text[] := array[
  'get_me','get_my_inventory','set_avatar','get_avatars','get_room_chat','send_chat','daily_status','claim_daily','get_shop','buy_item',
  'trade_request','trade_respond','trade_set_offer','trade_lock','trade_confirm','trade_cancel','trade_finalize','get_trade','get_my_trades',
  'start_game','finish_game','get_leaderboard','friend_request','friend_respond','friend_remove','get_friends','block_user','unblock_user','get_blocks','heartbeat','set_last_room',
  'get_notifications','mark_notifications_read','create_report','get_my_reports','get_recent_trade_with','create_ticket','get_my_tickets','get_my_ticket','reply_my_ticket','close_my_ticket','has_perm'];
begin
  for f in select p.oid::regprocedure::text from pg_proc p join pg_namespace n on n.oid = p.pronamespace
           where n.nspname = 'public' and (p.proname = any(allowed) or p.proname like 'staff\_%') loop
    execute 'grant execute on function ' || f || ' to authenticated';
  end loop;
end $$;
alter function public._audit_immutable() set search_path = public;
alter default privileges in schema public revoke execute on functions from public;
alter default privileges for role postgres in schema public revoke execute on functions from public, anon, authenticated;;
