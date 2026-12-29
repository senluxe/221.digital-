-- 221 DIGITAL — Centre d'administration, 2e étape : santé détaillée, incidents, e-mails, modèles, campagnes, verrouillage. Additif.
alter table public.cc_checks alter column project_id drop not null, add column parts jsonb not null default '[]', add column pct int;
alter table public.cc_checks drop constraint cc_checks_target_check, drop constraint cc_checks_status_check;
alter table public.cc_checks add constraint cc_checks_target_check check (target in ('github','database','vercel','domain','server')), add constraint cc_checks_status_check check (status in ('ok','partial','problem','down','unconfigured'));
drop index public.cc_incidents_project_id_target_idx;
alter table public.cc_incidents alter column project_id drop not null, add column part text not null default '', add column feature text not null default '', add column error text not null default '',
  add column severity text not null default 'warning' check (severity in ('warning','critical')), add column status text not null default 'detected' check (status in ('detected','progress','resolved','unresolved')),
  add column note text not null default '', add column last_seen timestamptz not null default now(), add column hits int not null default 1;
create unique index cc_incidents_open on public.cc_incidents (coalesce(project_id, '00000000-0000-0000-0000-000000000000'::uuid), target, part) where closed_at is null;
alter table public.cc_notifications add column incident_id uuid references public.cc_incidents(id) on delete cascade;
-- fonctions réellement utilisées dans les gestionnaires (module 221) : dernier résultat connu
create table public.cc_signals (project_id uuid not null references public.cc_projects(id) on delete cascade, key text not null, label text not null, ok boolean not null, detail text not null default '', code int, updated_at timestamptz not null default now(), primary key (project_id, key));

create table public.cc_recipients (id uuid primary key default gen_random_uuid(), email text not null unique check (email ~ '^[^\s@]+@[^\s@]+\.[^\s@]+$'), active boolean not null default true, kinds text[] not null default '{}', created_at timestamptz not null default now());
create table public.cc_emails (
  id uuid primary key default gen_random_uuid(), recipient text not null, kind text not null, severity text not null default 'info', subject text not null, body text not null,
  status text not null default 'queued' check (status in ('queued','sent','delivered','bounced','failed')), attempts int not null default 0, next_try timestamptz not null default now(),
  provider_id text, error text not null default '', dedupe text unique, incident_id uuid references public.cc_incidents(id) on delete set null, created_at timestamptz not null default now(), sent_at timestamptz, checked_at timestamptz, delivered_at timestamptz);
create index on public.cc_emails (status, next_try);

create table public.cc_templates (
  id uuid primary key default gen_random_uuid(), name text not null check (length(name) between 1 and 80), category text not null check (category in ('Annonces','Tarifs','Maintenance','Nouveautés','Alertes','Félicitations','Commercial')),
  title text not null default '', body text not null default '', design jsonb not null default '{}', html text not null default '' check (length(html) <= 20000), css text not null default '' check (length(css) <= 20000),
  favorite boolean not null default false, builtin boolean not null default false, deleted_at timestamptz, created_at timestamptz not null default now(), updated_at timestamptz not null default now());
alter table public.cc_messages add column design jsonb not null default '{}', add column html text not null default '', add column css text not null default '', add column template_id uuid references public.cc_templates(id) on delete set null,
  add column targets uuid[], add column filters jsonb, add column lock text not null default 'none' check (lock in ('none','ack','paid','manual')), add column countdown_to timestamptz;
-- l'ancienne colonne project_id reste lue ; les nouvelles campagnes utilisent targets / filters
create table public.cc_runs (id bigint generated always as identity primary key, started_at timestamptz not null default now(), ended_at timestamptz, ok boolean, detail jsonb not null default '{}');
create index on public.cc_runs (started_at desc);

create function public.cc_run_begin() returns bigint language plpgsql set search_path = '' as $$
declare r bigint; begin perform pg_advisory_xact_lock(221001);
  if exists (select 1 from public.cc_runs where ended_at is null and started_at > now() - interval '4 minutes') then return null; end if;
  delete from public.cc_runs where started_at < now() - interval '14 days';
  delete from public.cc_checks where created_at < now() - interval '30 days';
  insert into public.cc_runs default values returning id into r; return r; end $$;
create function public.cc_email_claim(p_limit int) returns setof public.cc_emails language sql set search_path = '' as $$
  update public.cc_emails set attempts = attempts + 1, next_try = now() + (array[2,5,15,60,180,720])[least(attempts + 1, 6)] * interval '1 minute'
  where id in (select id from public.cc_emails where status = 'queued' and next_try <= now() order by created_at limit p_limit for update skip locked) returning * $$;
create function public.cc_incident_open(p_project uuid, p_target text, p_part text, p_feature text, p_error text, p_severity text) returns jsonb language plpgsql set search_path = '' as $$
declare i public.cc_incidents; begin
  perform pg_advisory_xact_lock(hashtext(coalesce(p_project::text, 'plateforme') || p_target || p_part));
  select * into i from public.cc_incidents where project_id is not distinct from p_project and target = p_target and part = p_part and closed_at is null;
  if found then update public.cc_incidents set last_seen = now(), hits = hits + 1, error = p_error, detail = p_error where id = i.id; return jsonb_build_object('new', false, 'id', i.id); end if;
  insert into public.cc_incidents (project_id, target, part, feature, error, detail, severity) values (p_project, p_target, p_part, p_feature, p_error, p_error, p_severity) returning * into i;
  return jsonb_build_object('new', true, 'id', i.id, 'opened_at', i.opened_at); end $$;

create or replace view public.cc_shops with (security_invoker = true) as
select p.id, p.slug, p.name, p.owner_name, p.email, p.phone, p.username, (p.access_hash is not null) has_code, p.access_set_at, p.access_status, p.public_key, p.site_url, p.manager_url,
  p.status, p.status_reason, p.plan, p.price_xof, p.period, p.start_date, p.next_due, p.created_on, p.github_owner, p.github_repo, p.db_kind, p.db_url, p.db_public_key,
  p.vercel_project, p.vercel_team, p.vercel_url, p.notes, p.settings, p.widget_seen, p.created_at, p.updated_at, p.closed_at,
  case when p.status in ('closed','archived') then 'resilie' when p.status = 'suspended' then 'suspendu' when p.period = 'free' or p.price_xof = 0 then 'gratuit'
       when p.next_due < current_date then 'retard' when p.next_due is null or p.next_due <= current_date + 7 or pay.last_paid is null then 'attente' else 'paye' end sub_status,
  p.next_due - current_date days_left, pay.last_paid, coalesce(pay.total, 0)::bigint paid_total, coalesce(pay.n, 0)::int paid_count,
  case when p.status in ('active','suspended') and p.period <> 'free' then public.cc_missed(p.next_due, p.period) * p.price_xof::bigint else 0 end late_amount,
  coalesce(ses.online, 0)::int online, ses.last_login, ses.last_seen,
  (select coalesce(jsonb_object_agg(k.kind, jsonb_build_object('hint', k.hint, 'updated_at', k.updated_at)), '{}') from public.cc_secrets k where k.project_id = p.id) secrets,
  (select coalesce(jsonb_object_agg(c.target, jsonb_build_object('status', c.status, 'detail', c.detail, 'latency', c.latency, 'data', c.data, 'at', c.created_at, 'parts', c.parts, 'pct', c.pct)), '{}')
     from (select distinct on (target) * from public.cc_checks where project_id = p.id order by target, created_at desc) c) health,
  (select count(*)::int from public.cc_incidents i where i.project_id = p.id and i.closed_at is null) open_incidents
from public.cc_projects p
left join lateral (select max(paid_on) last_paid, sum(amount_xof) total, count(*) n from public.cc_payments where project_id = p.id and status = 'paid') pay on true
left join lateral (select count(distinct coalesce(parent, id)) filter (where last_seen > now() - interval '90 seconds' and ended_at is null and revoked_at is null and expires_at > now()) online, max(created_at) filter (where parent is null) last_login, max(last_seen) last_seen
  from public.cc_client_sessions where project_id = p.id) ses on true;

-- Adresse privée et code de première ouverture : seules des empreintes sont conservées pour le code
insert into public.cc_settings (key, value) values ('gate', jsonb_build_object('path', translate(encode(extensions.gen_random_bytes(12), 'base64'), '+/=', 'xyz'))) on conflict do nothing;
create function public.cc_first_code() returns text language plpgsql security definer set search_path = '' as $$
declare c text; b bytea := extensions.gen_random_bytes(20); a text := 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; begin
  if exists (select 1 from public.cc_admins) then raise exception 'Le compte propriétaire existe déjà.'; end if;
  c := (select string_agg(substr(a, get_byte(b, i) % 32 + 1, 1) || case when i in (4, 9, 14) then '-' else '' end, '' order by i) from generate_series(0, 19) i);
  insert into public.cc_settings (key, value) values ('first', jsonb_build_object('hash', encode(extensions.digest(c, 'sha256'), 'hex'), 'until', now() + interval '7 days'))
    on conflict (key) do update set value = excluded.value, updated_at = now(); return c; end $$;

do $$ declare t text; f record; begin
  for t in select tablename from pg_tables where schemaname = 'public' and tablename like 'cc\_%' loop
    execute format('alter table public.%I enable row level security', t); execute format('revoke all on public.%I from anon, authenticated, public', t); execute format('grant select, insert, update, delete on public.%I to service_role', t); end loop;
  revoke all on public.cc_shops from anon, authenticated, public; grant select on public.cc_shops to service_role;
  for f in select p.oid::regprocedure sig from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'public' and p.proname like 'cc\_%' loop
    execute format('revoke all on function %s from public, anon, authenticated', f.sig); execute format('grant execute on function %s to service_role', f.sig); end loop;
  revoke execute on function public.cc_first_code() from service_role; end $$;
grant usage on all sequences in schema public to service_role;

insert into public.cc_templates (name, category, title, body, design, builtin) values
('Annonce simple', 'Annonces', 'Une information pour vous', 'Bonjour {{boutique}}, voici une nouvelle importante concernant votre espace.', '{"format":"standard","position":"droite","bg":"#FFFFFF","fg":"#0E1526","accent":"#2F6BFF","logo":"221"}', true),
('Bandeau d''annonce', 'Annonces', 'À noter', 'Une information courte, visible en haut du gestionnaire.', '{"format":"bandeau","position":"haut","bg":"#0B1122","fg":"#FFFFFF","accent":"#19B7D8","logo":"221"}', true),
('Grande annonce', 'Annonces', 'Un message de 221 Digital', 'Bonjour {{boutique}}, prenez une minute pour lire ce message.', '{"format":"grand","position":"centre","bg":"#0B1122","fg":"#FFFFFF","accent":"#19B7D8","logo":"221"}', true),
('Rappel d''échéance', 'Tarifs', 'Votre abonnement arrive à échéance', 'Bonjour {{boutique}}, votre abonnement de {{montant}} arrive à échéance le {{echeance}}. Merci de prévoir son renouvellement.', '{"format":"standard","position":"droite","bg":"#FFFFFF","fg":"#0E1526","accent":"#D97A12","logo":"221"}', true),
('Paiement en retard', 'Tarifs', 'Votre abonnement est arrivé à échéance', 'Votre échéance du {{echeance}} n''est pas encore réglée. Merci de procéder au renouvellement de votre abonnement.', '{"format":"grand","position":"centre","bg":"#FFFFFF","fg":"#0E1526","accent":"#C32F3E","logo":"221"}', true),
('Évolution des tarifs', 'Tarifs', 'Nos tarifs évoluent', 'Bonjour {{boutique}}, voici les nouveaux tarifs et leur date d''application.', '{"format":"standard","position":"centre","bg":"#F4F7FF","fg":"#0E1526","accent":"#2F6BFF","logo":"221"}', true),
('Maintenance prévue', 'Maintenance', 'Maintenance programmée', 'Une intervention est prévue. Votre site reste en ligne, mais votre gestionnaire pourra être ralenti.', '{"format":"bandeau","position":"haut","bg":"#FDF0DC","fg":"#5E3A08","accent":"#D97A12","logo":""}', true),
('Maintenance en cours', 'Maintenance', 'Maintenance en cours', 'Nous intervenons en ce moment. Merci d''attendre la fin avant d''enregistrer vos modifications.', '{"format":"grand","position":"plein","bg":"#0B1122","fg":"#FFFFFF","accent":"#D97A12","logo":"221"}', true),
('Nouvelle fonction', 'Nouveautés', 'Du nouveau dans votre gestionnaire', 'Découvrez la nouvelle fonction disponible dès maintenant.', '{"format":"compact","position":"droite","bg":"#E9F8F4","fg":"#0B3B32","accent":"#0E9F93","logo":""}', true),
('Alerte importante', 'Alertes', 'Action nécessaire', 'Bonjour {{boutique}}, un point demande votre attention rapidement.', '{"format":"standard","position":"centre","bg":"#FFF4F5","fg":"#5B121B","accent":"#C32F3E","logo":"221"}', true),
('Bandeau d''alerte', 'Alertes', 'Attention', 'Un incident est en cours. Nous vous tenons informé ici.', '{"format":"bandeau","position":"haut","bg":"#C32F3E","fg":"#FFFFFF","accent":"#FFFFFF","logo":""}', true),
('Félicitations', 'Félicitations', 'Bravo {{boutique}} !', 'Votre boutique franchit une belle étape. Merci de votre confiance.', '{"format":"standard","position":"centre","bg":"#0E3B35","fg":"#FFFFFF","accent":"#6FE3B4","logo":"221"}', true),
('Bienvenue', 'Félicitations', 'Bienvenue chez 221 Digital', 'Bonjour {{boutique}}, votre espace est prêt. Écrivez-nous depuis ce menu dès que vous avez une question.', '{"format":"grand","position":"centre","bg":"#FFFFFF","fg":"#0E1526","accent":"#2F6BFF","logo":"221"}', true),
('Offre commerciale', 'Commercial', 'Une offre pour votre boutique', 'Bonjour {{boutique}}, profitez de cette proposition réservée à nos clients.', '{"format":"grand","position":"droite","bg":"#121A3A","fg":"#FFFFFF","accent":"#8A63F0","logo":"221"}', true),
('Offre discrète', 'Commercial', 'Une idée pour vous', 'Un service complémentaire peut vous faire gagner du temps.', '{"format":"compact","position":"gauche","bg":"#FFFFFF","fg":"#0E1526","accent":"#8A63F0","logo":""}', true);
