-- Retour arrière du module (efface aussi ses données) : à lancer seulement volontairement.
delete from public.cc_secrets; delete from vault.secrets where name like 'cc:%';
drop view if exists public.cc_shops;
do $$ declare r record; begin
  for r in select tablename t from pg_tables where schemaname='public' and tablename like 'cc\_%' loop execute format('drop table public.%I cascade', r.t); end loop;
  for r in select p.oid::regprocedure s from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='public' and p.proname like 'cc\_%' loop execute format('drop function %s cascade', r.s); end loop; end $$;
