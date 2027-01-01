-- 221 DIGITAL — 012 : centre de transfert intégral. Organisations, inventaire, copies chiffrées, transferts suivis étape par étape, règles automatiques.
-- Additif : aucune table existante n'est vidée ni remplacée. Aucune de ces tables ne contient de clé, de jeton ni de valeur secrète.

alter table public.cc_accounts drop constraint if exists cc_accounts_provider_check;
alter table public.cc_accounts add constraint cc_accounts_provider_check check (provider in ('supabase','neon','vercel','github','resend','blob','cloudflare','hostinger','autre'));

create table public.cc_orgs (
  id uuid primary key default gen_random_uuid(), account_id uuid not null references public.cc_accounts(id) on delete cascade, provider text not null, ext_id text not null, slug text not null default '', name text not null default '',
  genre text not null default 'equipe' check (genre in ('compte','equipe')), plan text not null default '', payant boolean not null default false,
  etat text not null default 'actif' check (etat in ('actif','suspendu','indisponible')), detail text not null default '', url text not null default '',
  role text not null default 'aucun' check (role in ('aucun','principal','secondaire','secours')), prio int not null default 0, droits jsonb not null default '{}', projets int not null default 0,
  panne_depuis timestamptz, seen_at timestamptz, created_at timestamptz not null default now(), unique (provider, ext_id));
create index on public.cc_orgs (account_id);

create table public.cc_infra (
  id uuid primary key default gen_random_uuid(), org_id uuid not null references public.cc_orgs(id) on delete cascade, provider text not null, genre text not null check (genre in ('depot','site','base','domaine')), ext_id text not null, name text not null default '',
  etat text not null default 'actif' check (etat in ('actif','inactif','indisponible')), detail text not null default '', url text not null default '', data jsonb not null default '{}', liens jsonb not null default '[]', services text[] not null default '{}', coffre uuid, coffre_noms text[] not null default '{}',
  project_id uuid references public.cc_projects(id) on delete set null, seen_at timestamptz not null default now(), created_at timestamptz not null default now(), unique (org_id, ext_id));
create index on public.cc_infra (project_id);
create function public.cc_infra_gone() returns trigger language plpgsql security definer set search_path = '' as $$ begin if old.coffre is not null then delete from vault.secrets where id = old.coffre; end if; return old; end $$;
create trigger cc_infra_gone after delete on public.cc_infra for each row execute function public.cc_infra_gone();

create table public.cc_regles (
  id uuid primary key default gen_random_uuid(), name text not null check (length(name) between 1 and 120), active boolean not null default false,
  cond jsonb not null, action text not null check (action in ('alerter','verifier','sauvegarder','preparer','transferer')), portee jsonb not null default '{}', destinations jsonb not null default '{}', accords jsonb not null default '{}', mode text not null default 'auto' check (mode in ('auto','deplacer','copier')),
  minutes int not null default 15 check (minutes between 5 and 10080), etat jsonb not null default '{}', vue_at timestamptz, declenchee_at timestamptz, created_at timestamptz not null default now(), updated_at timestamptz not null default now());

create table public.cc_transferts (
  id uuid primary key default gen_random_uuid(), titre text not null, genre text not null default 'transfert' check (genre in ('transfert','sauvegarde','restauration','controle','preparation')), origine text not null default 'manuel' check (origine in ('manuel','regle')), regle_id uuid references public.cc_regles(id) on delete set null, motif text not null default '',
  etat text not null default 'pret' check (etat in ('pret','accord','en_cours','action','echec','a_valider','termine','annule','retour','revenu')), mode text not null default 'auto', plan jsonb not null default '{}', correspondances jsonb not null default '{}', a_faire jsonb not null default '[]',
  total int not null default 0, faites int not null default 0, bail timestamptz, suite_at timestamptz, erreur text not null default '', created_at timestamptz not null default now(), debut_at timestamptz, fin_at timestamptz, updated_at timestamptz not null default now());
create index on public.cc_transferts (suite_at) where etat in ('en_cours','retour');

create table public.cc_transfert_etapes (
  id uuid primary key default gen_random_uuid(), transfert_id uuid not null references public.cc_transferts(id) on delete cascade, n int not null, genre text not null, libelle text not null, infra_id uuid, infra_nom text not null default '', provider text not null default '',
  etat text not null default 'attente' check (etat in ('attente','en_cours','fait','echec','action','ignore')), essais int not null default 0, detail text not null default '', data jsonb not null default '{}', lien text not null default '', debut_at timestamptz, fin_at timestamptz, unique (transfert_id, n));

create table public.cc_infra_journal (
  id bigint generated always as identity primary key, transfert_id uuid references public.cc_transferts(id) on delete cascade, regle_id uuid, niveau text not null default 'info' check (niveau in ('info','ok','attention','erreur')), message text not null, created_at timestamptz not null default now());
create index on public.cc_infra_journal (transfert_id, id); create index on public.cc_infra_journal (created_at desc);

-- copies de sécurité : le contenu est chiffré avant d'être rangé, la clé est dans le coffre
create table public.cc_infra_copies (
  id uuid primary key default gen_random_uuid(), infra_id uuid references public.cc_infra(id) on delete set null, transfert_id uuid references public.cc_transferts(id) on delete set null, provider text not null, genre text not null, name text not null, org text not null default '', ext_id text not null default '',
  etat text not null default 'en_cours' check (etat in ('en_cours','complete','partielle','echec')), taille bigint not null default 0, morceaux int not null default 0, sha text not null default '', resume jsonb not null default '{}', detail text not null default '', created_at timestamptz not null default now(), fin_at timestamptz);
create index on public.cc_infra_copies (infra_id, created_at desc);
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types) values ('centre-infra', 'centre-infra', false, 10485760, array['application/octet-stream']) on conflict (id) do nothing;

do $$ begin if not exists (select 1 from vault.secrets where name = 'cc:infra') then perform vault.create_secret(encode(extensions.gen_random_bytes(32), 'hex'), 'cc:infra', '221 Digital — copies chiffrées'); end if; end $$;
create function public.cc_infra_cle() returns text language sql stable security definer set search_path = '' as $$ select decrypted_secret from vault.decrypted_secrets where name = 'cc:infra' $$;
-- un seul serveur à la fois avance un transfert
create function public.cc_transfert_prendre(p_id uuid, p_secondes int) returns setof public.cc_transferts language sql security definer set search_path = '' as $$
  update public.cc_transferts set bail = now() + make_interval(secs => p_secondes) where id = p_id and etat in ('en_cours','retour') and (bail is null or bail < now()) returning * $$;
-- appel du serveur : chaque minute s'il y a un transfert en attente de suite, sinon toutes les 5 minutes pour la surveillance
create function public.cc_call_infra() returns void language plpgsql security definer set search_path = '' as $$
declare k text; u text; begin
  if extract(minute from now())::int % 5 <> 1 and not exists (select 1 from public.cc_transferts where etat in ('en_cours','retour') and (bail is null or bail < now()) and coalesce(suite_at, now()) <= now()) then return; end if;
  select decrypted_secret into k from vault.decrypted_secrets where name = 'cc:cron'; select value->>'url' into u from public.cc_settings where key = 'platform'; if k is null or u is null then return; end if;
  perform net.http_post(url := u || '/api/infra', body := '{}'::jsonb, headers := jsonb_build_object('Content-Type', 'application/json', 'X-Tache', k), timeout_milliseconds := 5000); end $$;

do $$ declare t text; f record; begin
  foreach t in array array['cc_orgs','cc_infra','cc_regles','cc_transferts','cc_transfert_etapes','cc_infra_journal','cc_infra_copies'] loop execute format('alter table public.%I enable row level security', t); execute format('revoke all on public.%I from anon, authenticated, public', t); execute format('grant select, insert, update, delete on public.%I to service_role', t); end loop;
  for f in select p.oid::regprocedure sig from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'public' and p.proname in ('cc_infra_cle','cc_transfert_prendre','cc_call_infra','cc_infra_gone') loop
    execute format('revoke all on function %s from public, anon, authenticated', f.sig); execute format('grant execute on function %s to service_role', f.sig); end loop;
  if exists (select 1 from pg_extension where extname = 'pg_cron') and exists (select 1 from pg_proc where proname = 'cc_call_tick') then execute $c$select cron.schedule('centre-infra', '* * * * *', 'select public.cc_call_infra()')$c$; end if; end $$;

-- trois règles prêtes à l'emploi, éteintes : rien ne se déclenche avant que vous les allumiez
insert into public.cc_regles (name, cond, action, minutes) values
  ('Contrôle quotidien', '{"type":"calendrier","freq":"jour","heure":6}', 'verifier', 15),
  ('Sauvegarde hebdomadaire', '{"type":"calendrier","freq":"semaine","jour":0,"heure":3}', 'sauvegarder', 15),
  ('Un quota approche de sa limite', '{"type":"quota","seuil":90}', 'preparer', 15);
