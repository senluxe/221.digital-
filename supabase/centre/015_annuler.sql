-- Retour arrière de la 15e étape. Supprime les relevés de consommation et le journal des domaines ; les fiches des domaines restent.
drop table if exists public.cc_optims, public.cc_domaine_journal, public.cc_conso, public.cc_conso_suivi; drop function if exists public.cc_conso_ajouter(text, uuid, timestamptz, timestamptz, jsonb), public.cc_conso_facturer(text, uuid, date, jsonb, jsonb);
alter table public.cc_domains drop column if exists fournisseur, drop column if exists synced_at, drop column if exists paye_le, drop column if exists paye_exp, drop column if exists auto_voulu;
delete from public.cc_migrations where name = '015_controle.sql';
