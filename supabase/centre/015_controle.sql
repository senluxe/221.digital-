-- 221 DIGITAL — 15e étape : centre de contrôle. Consommation réelle par site et par page, domaines synchronisés, optimisations. Additif : aucune donnée supprimée.

-- ---------- consommation : une ligne par jour, projet, page et mesure ----------
-- source « releve » : somme de fenêtres courtes lues en continu chez le fournisseur ; « facture » : lignes de facturation du fournisseur
create table public.cc_conso (
  org text not null, projet text not null default '', nom text not null default '', jour date not null, route text not null default '', mesure text not null, source text not null check (source in ('releve','facture')),
  valeur double precision not null default 0, maj timestamptz not null default now(), primary key (org, projet, jour, route, mesure, source));
create index on public.cc_conso (jour); create index on public.cc_conso (projet, jour);
-- où en est la lecture continue de chaque espace ; une fenêtre perdue est comptée, jamais comblée
create table public.cc_conso_suivi (org text primary key, account_id uuid references public.cc_accounts(id) on delete cascade, jusqua timestamptz, depuis timestamptz not null default now(), facture_at timestamptz, trous_s bigint not null default 0, erreur text not null default '', forme jsonb not null default '{}', maj timestamptz not null default now());
-- ajoute une fenêtre une seule fois : la borne « jusqua » avance dans la même transaction
create function public.cc_conso_ajouter(p_org text, p_compte uuid, p_de timestamptz, p_a timestamptz, p_lignes jsonb) returns boolean language plpgsql security definer set search_path = '' as $$
declare j timestamptz; begin
  insert into public.cc_conso_suivi (org, account_id) values (p_org, p_compte) on conflict (org) do nothing;
  select jusqua into j from public.cc_conso_suivi where org = p_org for update; if j is not null and j > p_de then return false; end if;
  insert into public.cc_conso (org, projet, nom, jour, route, mesure, source, valeur)
    select p_org, x.projet, max(x.nom), (p_a at time zone 'UTC')::date, x.route, x.mesure, 'releve', sum(x.valeur) from jsonb_to_recordset(p_lignes) x(projet text, nom text, route text, mesure text, valeur double precision) where x.valeur is not null group by x.projet, x.route, x.mesure
    on conflict (org, projet, jour, route, mesure, source) do update set valeur = public.cc_conso.valeur + excluded.valeur, nom = case when excluded.nom <> '' then excluded.nom else public.cc_conso.nom end, maj = now();
  update public.cc_conso_suivi set jusqua = p_a, account_id = p_compte, trous_s = trous_s + case when j is null then 0 else greatest(0, extract(epoch from p_de - j))::bigint end, erreur = '', maj = now() where org = p_org; return true; end $$;
-- lignes de facturation : remplacées à chaque lecture, car le fournisseur les complète au fil de la journée
create function public.cc_conso_facturer(p_org text, p_compte uuid, p_de date, p_lignes jsonb, p_forme jsonb) returns void language plpgsql security definer set search_path = '' as $$ begin
  insert into public.cc_conso_suivi (org, account_id) values (p_org, p_compte) on conflict (org) do nothing; delete from public.cc_conso where org = p_org and source = 'facture' and jour >= p_de;
  insert into public.cc_conso (org, projet, nom, jour, route, mesure, source, valeur) select p_org, x.projet, max(x.nom), x.jour, '', x.mesure, 'facture', sum(x.valeur) from jsonb_to_recordset(p_lignes) x(projet text, nom text, jour date, mesure text, valeur double precision) where x.valeur is not null group by x.projet, x.jour, x.mesure
    on conflict (org, projet, jour, route, mesure, source) do update set valeur = excluded.valeur, maj = now();
  update public.cc_conso_suivi set facture_at = now(), forme = p_forme, maj = now() where org = p_org; end $$;

-- ---------- domaines : ce que disent les fournisseurs, à part de la fiche ----------
alter table public.cc_domains add column fournisseur jsonb not null default '{}', add column synced_at timestamptz, add column paye_le date, add column paye_exp date, add column auto_voulu boolean;
create table public.cc_domaine_journal (id bigint generated always as identity primary key, domaine text not null, genre text not null, texte text not null default '', ok boolean not null default true, detail jsonb not null default '{}', created_at timestamptz not null default now());
create index on public.cc_domaine_journal (domaine, created_at desc);

-- ---------- optimisations : constat, mesure avant, mesure après ----------
create table public.cc_optims (
  id uuid primary key default gen_random_uuid(), cle text not null unique, projet text not null default '', site text not null default '', titre text not null, constat text not null default '', effet text not null default '', risque text not null default '',
  etat text not null default 'constat' check (etat in ('constat','prete','proposee','publiee','verifiee','annulee','ecartee')), recette text not null default '', avant jsonb not null default '{}', apres jsonb not null default '{}', lien text not null default '', erreur text not null default '',
  publiee_at timestamptz, created_at timestamptz not null default now(), updated_at timestamptz not null default now());

do $$ declare t text; f record; begin
  foreach t in array array['cc_conso','cc_conso_suivi','cc_domaine_journal','cc_optims'] loop execute format('alter table public.%I enable row level security', t); execute format('revoke all on public.%I from anon, authenticated, public', t); execute format('grant select, insert, update, delete on public.%I to service_role', t); end loop;
  for f in select p.oid::regprocedure sig from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'public' and p.proname in ('cc_conso_ajouter','cc_conso_facturer') loop execute format('revoke all on function %s from public, anon, authenticated', f.sig); execute format('grant execute on function %s to service_role', f.sig); end loop; end $$;
