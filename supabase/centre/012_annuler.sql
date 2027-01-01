-- Annule 012. Les copies déjà rangées dans « centre-infra » sont à vider avant, depuis l'administration. Aucune infrastructure externe n'est touchée.
do $$ begin if exists (select 1 from pg_extension where extname = 'pg_cron') then execute $c$select cron.unschedule(jobid) from cron.job where jobname = 'centre-infra'$c$; end if; end $$;
drop table if exists public.cc_infra_copies, public.cc_infra_journal, public.cc_transfert_etapes, public.cc_transferts, public.cc_regles, public.cc_infra, public.cc_orgs cascade;
drop function if exists public.cc_infra_cle(), public.cc_transfert_prendre(uuid, int), public.cc_call_infra(), public.cc_infra_gone();
delete from public.cc_migrations where name = '012_infrastructure.sql';
