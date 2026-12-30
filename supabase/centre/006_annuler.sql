-- Retour arrière de la 6e étape : à lancer seulement si l'ancienne version du serveur est remise en ligne. Les projets en corbeille redeviennent archivés.
update public.cc_templates set deleted_at = null where builtin and deleted_at is not null and not (design ? 'v');
delete from public.cc_templates where builtin and design ? 'v';
update public.cc_messages set active = false, mode = 'daily' where mode in ('recurring','inactive','incident');
update public.cc_notes set priority = 'high' where priority = 'urgent';
drop table if exists public.cc_actions, public.cc_usage, public.cc_images;
drop function if exists public.cc_beat(uuid, text, boolean), public.cc_activity(date, date, uuid, text), public.cc_project_purge(uuid), public.cc_campaigns();
-- Les colonnes ajoutées sont ignorées par l'ancienne version : elles restent en place pour ne perdre aucune donnée.
