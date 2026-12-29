-- Arrête les tâches. Pour retirer aussi les tables et données : 001_centre_annuler.sql.
select cron.unschedule('centre-taches'); select cron.unschedule('centre-veilleur');
drop function if exists public.cc_call_tick(), public.cc_watchdog(), public.cc_cron_ok(text); delete from vault.secrets where name = 'cc:cron';
