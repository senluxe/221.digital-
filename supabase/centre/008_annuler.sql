-- Retour arrière de la 8e étape : à lancer seulement si l'ancienne version du serveur est remise en ligne. Rien n'est changé chez les fournisseurs de domaines.
-- Les fiches de domaines sont copiées avant d'être retirées ; les colonnes ajoutées aux projets et la vue restent, l'ancienne version les ignore.
create table if not exists public.cc_domains_copie as select d.*, r.name fournisseur from public.cc_domains d left join public.cc_registrars r on r.id = d.registrar_id;
alter table public.cc_domains_copie enable row level security; revoke all on public.cc_domains_copie from anon, authenticated, public;
