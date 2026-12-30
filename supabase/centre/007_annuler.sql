-- Retour arrière de la 7e étape : à lancer seulement si l'ancienne version du serveur est remise en ligne. Les clés de services enregistrées sont effacées avec leurs comptes.
delete from public.cc_accounts;
drop table if exists public.cc_reminders, public.cc_quota_points, public.cc_resources, public.cc_accounts;
drop function if exists public.cc_own_usage(), public.cc_code_set(uuid, text), public.cc_code_get(uuid), public.cc_account_gone();
-- La vue et les colonnes ajoutées aux projets sont ignorées par l'ancienne version : elles restent en place pour ne perdre aucune donnée.
