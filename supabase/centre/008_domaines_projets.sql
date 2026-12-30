-- 221 DIGITAL — 8e étape : domaines et fournisseurs, activité du jour, identifiants des clients, constats vérifiés sur les projets. Additif : aucune donnée supprimée.

-- ---------- fournisseurs de noms de domaine ----------
create table public.cc_registrars (
  id uuid primary key default gen_random_uuid(), name text not null check (length(name) between 1 and 60), logo text not null default '' check (length(logo) <= 90000), site text not null default '', panel text not null default '',
  note text not null default '' check (length(note) <= 400), builtin text unique check (builtin in ('hostinger','vercel')), created_at timestamptz not null default now());
create unique index on public.cc_registrars (lower(name));
insert into public.cc_registrars (name, builtin, site, panel, note) values
 ('Hostinger', 'hostinger', 'https://www.hostinger.com', 'https://hpanel.hostinger.com/domains', 'Renouvellement et prix visibles dans hPanel, rubrique Domaines.'),
 ('Vercel', 'vercel', 'https://vercel.com/domains', 'https://vercel.com/dashboard/domains', 'Domaines achetés chez Vercel. Leur bureau d’enregistrement technique apparaît souvent sous le nom Name.com.');

-- ---------- domaines : une fiche de suivi, jamais reliée à une suppression chez le fournisseur ----------
create table public.cc_domains (
  id uuid primary key default gen_random_uuid(), name text not null unique check (name = lower(name) and name ~ '^([a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z0-9-]{2,63}$'),
  project_id uuid references public.cc_projects(id) on delete set null, registrar_id uuid references public.cc_registrars(id) on delete restrict,
  status text not null default 'actif' check (status in ('actif','attente','suspendu','transfert','expire','a_verifier')), expires_on date,
  price numeric(12,2) check (price >= 0), currency text not null default 'XOF' check (currency ~ '^[A-Z]{3}$'), auto_renew boolean, note text not null default '' check (length(note) <= 4000),
  alerts jsonb not null default '{}', registry jsonb not null default '{}', checked_at timestamptz, archived_at timestamptz,
  created_at timestamptz not null default now(), updated_at timestamptz not null default now());
create index on public.cc_domains (project_id); create index on public.cc_domains (registrar_id); create index on public.cc_domains (expires_on) where archived_at is null;

-- ---------- projets : hébergement, identifiant affiché, mode d'accès, constats datés ----------
alter table public.cc_projects drop constraint if exists cc_projects_db_kind_check;
alter table public.cc_projects add constraint cc_projects_db_kind_check check (db_kind in ('none','supabase','neon','blob','shopify','autre','inconnu'));
alter table public.cc_projects
  add column hosting text not null default '' check (hosting in ('','vercel','hostinger','shopify','netlify','autre')),
  add column login_name text not null default '' check (length(login_name) <= 80), add column login_key text unique check (login_key ~ '^[a-z0-9-]{2,60}$'),
  add column access_mode text not null default 'centre' check (access_mode in ('centre','existant','interne')),
  add column access_locked boolean not null default false, add column access_temp boolean not null default false,
  add column facts jsonb not null default '[]';

create or replace view public.cc_shops with (security_invoker = true) as
select p.id, p.slug, p.name, p.owner_name, p.email, p.phone, p.username, (p.access_hash is not null) has_code, p.access_set_at, p.access_status, p.public_key, p.site_url, p.manager_url,
  p.status, p.status_reason, p.plan, p.price_xof, p.period, p.start_date, p.next_due, p.created_on, p.github_owner, p.github_repo, p.db_kind, p.db_url, p.db_public_key,
  p.vercel_project, p.vercel_team, p.vercel_url, p.notes, p.settings, p.widget_seen, p.created_at, p.updated_at, p.closed_at,
  case when p.status in ('closed','archived') then 'resilie' when p.status = 'suspended' then 'suspendu' when p.period = 'free' then 'gratuit' when p.price_xof = 0 then 'a_definir'
       when p.next_due < current_date then 'retard' when p.next_due is null or p.next_due <= current_date + 7 or pay.last_paid is null then 'attente' else 'paye' end sub_status,
  p.next_due - current_date days_left, pay.last_paid, coalesce(pay.total, 0)::bigint paid_total, coalesce(pay.n, 0)::int paid_count,
  case when p.status in ('active','suspended') and p.period <> 'free' then public.cc_missed(p.next_due, p.period) * p.price_xof::bigint else 0 end late_amount,
  coalesce(onl.n, 0)::int online, lg.created_at last_login, ls.last_seen,
  (select coalesce(jsonb_object_agg(k.kind, jsonb_build_object('hint', k.hint, 'updated_at', k.updated_at)), '{}') from public.cc_secrets k where k.project_id = p.id) secrets,
  (select coalesce(jsonb_object_agg(c.target, jsonb_build_object('status', c.status, 'detail', c.detail, 'latency', c.latency, 'data', c.data, 'at', c.created_at, 'parts', c.parts, 'pct', c.pct)), '{}')
     from unnest(array['github','database','vercel','domain','server']) t(k) cross join lateral (select * from public.cc_checks where project_id = p.id and target = t.k order by created_at desc limit 1) c) health,
  (select count(*)::int from public.cc_incidents i where i.project_id = p.id and i.closed_at is null) open_incidents,
  coalesce(onl.a, 0)::int active_now, ls.left_at, p.end_date, p.reminders, (p.access_vault is not null) code_visible, p.hosting, p.access_mode, p.login_name, p.access_locked, p.facts, p.access_temp,
  (select count(*)::int from public.cc_domains d where d.project_id = p.id and d.archived_at is null) domains
from public.cc_projects p
left join lateral (select max(paid_on) last_paid, sum(amount_xof) total, count(*) n from public.cc_payments where project_id = p.id and status = 'paid') pay on true
left join lateral (select count(distinct coalesce(parent, id)) n, count(distinct coalesce(parent, id)) filter (where last_active > now() - interval '3 minutes') a from public.cc_client_sessions where project_id = p.id and last_seen > now() - interval '90 seconds' and left_at is null and ended_at is null and revoked_at is null and expires_at > now()) onl on true
left join lateral (select created_at from public.cc_client_sessions where project_id = p.id and parent is null order by created_at desc limit 1) lg on true
left join lateral (select last_seen, left_at from public.cc_client_sessions where project_id = p.id order by last_seen desc limit 1) ls on true
where p.deleted_at is null;

-- ---------- une journée, heure par heure (heure de Dakar) : seulement ce qui est réellement enregistré ----------
create function public.cc_jour(p_jour date, p_project uuid default null) returns jsonb language sql stable set search_path = '' as $$
with b as (select p_jour::timestamp at time zone 'Africa/Dakar' a), t as (
  select 'visites' k, v.created_at at from public.cc_visits v, b where v.created_at >= b.a - interval '7 days' and v.created_at < b.a + interval '1 day' and (p_project is null or v.project_id = p_project)
  union all select 'connexions', s.created_at from public.cc_client_sessions s, b where s.parent is null and s.created_at >= b.a - interval '7 days' and s.created_at < b.a + interval '1 day' and (p_project is null or s.project_id = p_project)
  union all select 'actions', x.created_at from public.cc_actions x, b where x.created_at >= b.a - interval '7 days' and x.created_at < b.a + interval '1 day' and (p_project is null or x.project_id = p_project)
  union all select 'admin', x.created_at from public.cc_audit x, b where x.created_at >= b.a - interval '7 days' and x.created_at < b.a + interval '1 day' and (p_project is null or x.project_id = p_project)
  union all select 'incidents', i.opened_at from public.cc_incidents i, b where i.opened_at >= b.a - interval '7 days' and i.opened_at < b.a + interval '1 day' and (p_project is null or i.project_id = p_project)
  union all select 'projets', p.created_at from public.cc_projects p, b where p.deleted_at is null and p.created_at >= b.a - interval '7 days' and p.created_at < b.a + interval '1 day' and (p_project is null or p.id = p_project)),
 u as (select t.k, t.at, (t.at at time zone 'Africa/Dakar')::date j, extract(hour from t.at at time zone 'Africa/Dakar')::int h, (t.at at time zone 'Africa/Dakar')::time <= (now() at time zone 'Africa/Dakar')::time avant from t)
select jsonb_build_object(
 'jour', p_jour, 'en_cours', p_jour = (now() at time zone 'Africa/Dakar')::date, 'heure', to_char(now() at time zone 'Africa/Dakar', 'HH24:MI'),
 'mesures', (select jsonb_object_agg(k.k, jsonb_build_object(
    'n', (select count(*) from u where u.k = k.k and u.j = p_jour), 'hier', (select count(*) from u where u.k = k.k and u.j = p_jour - 1), 'hier_meme_heure', (select count(*) from u where u.k = k.k and u.j = p_jour - 1 and u.avant),
    'semaine', (select count(*) from u where u.k = k.k and u.j = p_jour - 7), 'moyenne', (select round(count(*) / 7.0, 1) from u where u.k = k.k and u.j < p_jour))) from unnest(array['visites','connexions','actions','admin','incidents','projets']) k(k)),
 'visiteurs', (select count(distinct (v.project_id, v.visitor)) from public.cc_visits v, b where v.created_at >= b.a and v.created_at < b.a + interval '1 day' and (p_project is null or v.project_id = p_project)),
 'paiements', (select jsonb_build_object('n', count(*) filter (where y.paid_on = p_jour), 'total', coalesce(sum(y.amount_xof) filter (where y.paid_on = p_jour), 0), 'hier', count(*) filter (where y.paid_on = p_jour - 1), 'hier_total', coalesce(sum(y.amount_xof) filter (where y.paid_on = p_jour - 1), 0)) from public.cc_payments y where y.status = 'paid' and y.paid_on >= p_jour - 1 and y.paid_on <= p_jour and (p_project is null or y.project_id = p_project)),
 'heures', (select jsonb_agg(jsonb_build_object('h', g.h, 'visites', coalesce(x.v, 0), 'visites_hier', coalesce(x.vh, 0), 'connexions', coalesce(x.c, 0), 'connexions_hier', coalesce(x.ch, 0), 'evenements', coalesce(x.e, 0), 'evenements_hier', coalesce(x.eh, 0)) order by g.h) from generate_series(0, 23) g(h) left join (
    select u.h, count(*) filter (where u.k = 'visites' and u.j = p_jour) v, count(*) filter (where u.k = 'visites' and u.j = p_jour - 1) vh, count(*) filter (where u.k = 'connexions' and u.j = p_jour) c, count(*) filter (where u.k = 'connexions' and u.j = p_jour - 1) ch,
      count(*) filter (where u.k in ('actions','admin','incidents') and u.j = p_jour) e, count(*) filter (where u.k in ('actions','admin','incidents') and u.j = p_jour - 1) eh from u group by 1) x on x.h = g.h)) $$;

do $$ declare t text; begin
  foreach t in array array['cc_registrars','cc_domains'] loop execute format('alter table public.%I enable row level security', t); execute format('revoke all on public.%I from anon, authenticated, public', t); execute format('grant select, insert, update, delete on public.%I to service_role', t); end loop;
  revoke all on public.cc_shops from anon, authenticated, public; grant select on public.cc_shops to service_role;
  revoke all on function public.cc_jour(date, uuid) from public, anon, authenticated; grant execute on function public.cc_jour(date, uuid) to service_role; end $$;
