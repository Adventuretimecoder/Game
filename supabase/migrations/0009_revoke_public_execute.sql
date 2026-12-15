-- New functions get EXECUTE for PUBLIC by default. Run this after every migration that adds functions.
do $$ declare f text; begin
  for f in select p.oid::regprocedure::text from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname='public' and p.proname <> 'username_available' and not exists (select 1 from pg_depend d where d.objid = p.oid and d.deptype = 'e') loop
    execute 'revoke execute on function ' || f || ' from public, anon';
  end loop; end $$;
