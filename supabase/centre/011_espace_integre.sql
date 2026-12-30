-- 221 DIGITAL — 011 : plateformes à plusieurs comptes (TerangaResto) et fermeture des fonctions d'un ancien essai.
-- « compte » distingue les restaurateurs d'une même plateforme : aucun ne voit les messages d'un autre.
alter table public.cc_client_sessions add column if not exists compte text not null default '';
alter table public.cc_requests add column if not exists compte text not null default '';
-- Ancien essai (branche saas/fondations) : ses fonctions restent en place, mais plus personne ne peut les appeler depuis Internet. Rien en ligne ne les utilise.
do $$ declare f record; begin
  if not exists (select 1 from pg_namespace where nspname = 'private') then return; end if;
  for f in select p.oid::regprocedure n from pg_proc p join pg_namespace s on s.oid = p.pronamespace where s.nspname = 'public' and p.prosecdef and p.proname not like 'cc\_%'
    and (has_function_privilege('anon', p.oid, 'execute') or has_function_privilege('authenticated', p.oid, 'execute')) and not exists (select 1 from pg_depend d where d.objid = p.oid and d.deptype = 'e')
  loop execute format('revoke execute on function %s from public, anon, authenticated', f.n); end loop; end $$;
