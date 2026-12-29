-- 221 DIGITAL — Centre d'administration. Module additif : tables cc_* uniquement, aucune table existante modifiée.
-- Accès : rôle service_role seulement (serveur). RLS active sans politique + droits retirés à anon/authenticated.
create table public.cc_admins (
  id uuid primary key default gen_random_uuid(),
  singleton boolean not null default true unique check (singleton),
  identifier text not null check (identifier ~ '^[a-z0-9._-]{3,40}$'),
  code_hash text not null, totp_vault uuid, totp_enabled boolean not null default false,
  recovery text[] not null default '{}', session_hours int not null default 12 check (session_hours between 1 and 72),
  created_at timestamptz not null default now(), updated_at timestamptz not null default now());
create table public.cc_admin_sessions (
  id uuid primary key default gen_random_uuid(), admin_id uuid not null references public.cc_admins(id) on delete cascade,
  token_hash text not null unique, ip text, ua text, created_at timestamptz not null default now(), last_seen timestamptz not null default now(),
  expires_at timestamptz not null, reauth_at timestamptz not null default now(), revoked_at timestamptz);
create table public.cc_projects (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique check (slug ~ '^[a-z0-9-]{2,60}$'), name text not null check (length(name) between 2 and 120),
  owner_name text not null default '', email text not null default '', phone text not null default '',
  username text not null unique check (username ~ '^[a-z0-9._-]{2,60}$'), access_hash text, access_set_at timestamptz,
  access_status text not null default 'active' check (access_status in ('active','blocked')),
  public_key text not null unique default 'b_' || encode(extensions.gen_random_bytes(12),'hex'),
  site_url text not null default '', manager_url text not null default '',
  status text not null default 'active' check (status in ('active','suspended','closed','archived')), status_reason text not null default '',
  plan text not null default '', price_xof int not null default 0 check (price_xof >= 0),
  period text not null default 'month' check (period in ('free','month','quarter','semester','year')),
  start_date date, next_due date, created_on date not null default current_date,
  github_owner text not null default '', github_repo text not null default '',
  db_kind text not null default 'none' check (db_kind in ('none','supabase','neon')), db_url text not null default '', db_public_key text not null default '',
  vercel_project text not null default '', vercel_team text not null default '', vercel_url text not null default '',
  notes text not null default '', settings jsonb not null default '{}', widget_seen timestamptz,
  created_at timestamptz not null default now(), updated_at timestamptz not null default now(), closed_at timestamptz);
create table public.cc_secrets (
  project_id uuid not null references public.cc_projects(id) on delete cascade, kind text not null check (kind in ('github','database','vercel')),
  vault_id uuid not null, hint text not null default '', updated_at timestamptz not null default now(), primary key (project_id, kind));
create table public.cc_payments (
  id uuid primary key default gen_random_uuid(), project_id uuid not null references public.cc_projects(id) on delete restrict,
  amount_xof int not null check (amount_xof > 0), paid_on date not null default current_date, method text not null default '', reference text not null default '',
  note text not null default '', plan text not null default '', prev_due date, new_due date, status text not null default 'paid' check (status in ('paid','cancelled')),
  cancel_reason text, idem text unique, created_at timestamptz not null default now());
create index on public.cc_payments(project_id, paid_on desc);
create table public.cc_client_sessions (
  id uuid primary key default gen_random_uuid(), project_id uuid not null references public.cc_projects(id) on delete cascade,
  token_hash text not null unique, handoff_hash text unique, handoff_exp timestamptz, parent uuid references public.cc_client_sessions(id) on delete cascade,
  source text not null default 'espace', ip text, ua text, created_at timestamptz not null default now(), last_seen timestamptz not null default now(),
  last_page text not null default '', expires_at timestamptz not null, ended_at timestamptz, revoked_at timestamptz);
create index on public.cc_client_sessions(project_id, last_seen desc);
create table public.cc_logins (
  id bigint generated always as identity primary key, scope text not null check (scope in ('admin','client')),
  project_id uuid references public.cc_projects(id) on delete cascade, identifier text not null default '', ok boolean not null, reason text not null default '',
  ip text, ua text, created_at timestamptz not null default now());
create index on public.cc_logins(scope, created_at desc); create index on public.cc_logins(project_id, created_at desc);
create table public.cc_visits (
  id bigint generated always as identity primary key, project_id uuid not null references public.cc_projects(id) on delete cascade,
  visitor text not null, path text not null default '/', created_at timestamptz not null default now());
create index on public.cc_visits(project_id, created_at);
create table public.cc_messages (
  id uuid primary key default gen_random_uuid(), project_id uuid references public.cc_projects(id) on delete cascade,
  title text not null check (length(title) between 1 and 160), body text not null check (length(body) between 1 and 4000),
  kind text not null default 'info' check (kind in ('info','payment','alert','maintenance','news')),
  mode text not null default 'now' check (mode in ('now','scheduled','daily','every_10_days','each_login','on_signup','before_due','overdue')),
  start_at timestamptz not null default now(), end_at timestamptz, days_before int not null default 7 check (days_before between 1 and 60),
  stop_when_paid boolean not null default false, active boolean not null default true, deleted_at timestamptz, idem text unique,
  created_at timestamptz not null default now(), updated_at timestamptz not null default now());
create table public.cc_deliveries (
  id uuid primary key default gen_random_uuid(), message_id uuid not null references public.cc_messages(id) on delete cascade,
  project_id uuid not null references public.cc_projects(id) on delete cascade, occurrence text not null,
  created_at timestamptz not null default now(), shown_at timestamptz, shown_count int not null default 0, dismissed_at timestamptz,
  unique (message_id, project_id, occurrence));
create index on public.cc_deliveries(project_id, created_at desc);
create table public.cc_notes (
  id uuid primary key default gen_random_uuid(), project_id uuid references public.cc_projects(id) on delete set null,
  title text not null default '', body text not null default '', category text not null default 'Général', priority text not null default 'normal' check (priority in ('low','normal','high')),
  note_date date not null default current_date, pinned boolean not null default false, deleted_at timestamptz,
  created_at timestamptz not null default now(), updated_at timestamptz not null default now());
create table public.cc_checks (
  id bigint generated always as identity primary key, run_id uuid not null, project_id uuid not null references public.cc_projects(id) on delete cascade,
  target text not null check (target in ('github','database','vercel','domain')), status text not null check (status in ('ok','problem','down','unconfigured')),
  latency int, detail text not null default '', data jsonb not null default '{}', created_at timestamptz not null default now());
create index on public.cc_checks(project_id, target, created_at desc);
create table public.cc_incidents (
  id uuid primary key default gen_random_uuid(), project_id uuid not null references public.cc_projects(id) on delete cascade, target text not null,
  detail text not null default '', opened_at timestamptz not null default now(), closed_at timestamptz);
create unique index on public.cc_incidents(project_id, target) where closed_at is null;
create table public.cc_files (
  id uuid primary key default gen_random_uuid(), project_id uuid references public.cc_projects(id) on delete cascade, name text not null, mime text not null,
  size int not null, path text not null unique, caption text not null default '', ready boolean not null default false, created_at timestamptz not null default now());
create table public.cc_comments (
  id uuid primary key default gen_random_uuid(), project_id uuid not null references public.cc_projects(id) on delete cascade, body text not null check (length(body) between 1 and 4000), created_at timestamptz not null default now());
create table public.cc_requests (
  id uuid primary key default gen_random_uuid(), project_id uuid not null references public.cc_projects(id) on delete cascade, subject text not null check (length(subject) between 1 and 160),
  body text not null check (length(body) between 1 and 4000), status text not null default 'new' check (status in ('new','progress','done')), reply text not null default '', replied_at timestamptz,
  created_at timestamptz not null default now(), updated_at timestamptz not null default now());
create table public.cc_notifications (
  id uuid primary key default gen_random_uuid(), kind text not null, severity text not null default 'info' check (severity in ('info','success','warning','critical')), title text not null, body text not null default '',
  project_id uuid references public.cc_projects(id) on delete cascade, dedupe text unique, read_at timestamptz, created_at timestamptz not null default now());
create table public.cc_audit (
  id bigint generated always as identity primary key, actor text not null, action text not null, project_id uuid, project_name text not null default '', detail jsonb not null default '{}', ip text, created_at timestamptz not null default now());
create index on public.cc_audit(created_at desc);
create table public.cc_errors (id bigint generated always as identity primary key, source text not null, message text not null, created_at timestamptz not null default now());
create table public.cc_settings (key text primary key, value jsonb not null, updated_at timestamptz not null default now());

create function public.cc_audit_lock() returns trigger language plpgsql set search_path = '' as $$ begin raise exception 'Journal d''audit non modifiable.'; end $$;
create trigger cc_audit_lock before update or delete on public.cc_audit for each row execute function public.cc_audit_lock();

create function public.cc_step(p text) returns interval language sql immutable set search_path = '' as $$
  select case p when 'month' then interval '1 month' when 'quarter' then interval '3 months' when 'semester' then interval '6 months' when 'year' then interval '1 year' end $$;
create function public.cc_missed(p_due date, p text) returns int language plpgsql stable set search_path = '' as $$
declare n int := 0; s interval := public.cc_step(p);
begin if p_due is null or s is null then return 0; end if;
  while (p_due + s * n)::date < current_date and n < 240 loop n := n + 1; end loop; return n; end $$;

create view public.cc_shops with (security_invoker = true) as
select p.id, p.slug, p.name, p.owner_name, p.email, p.phone, p.username, (p.access_hash is not null) has_code, p.access_set_at, p.access_status, p.public_key, p.site_url, p.manager_url,
  p.status, p.status_reason, p.plan, p.price_xof, p.period, p.start_date, p.next_due, p.created_on, p.github_owner, p.github_repo, p.db_kind, p.db_url, p.db_public_key,
  p.vercel_project, p.vercel_team, p.vercel_url, p.notes, p.settings, p.widget_seen, p.created_at, p.updated_at, p.closed_at,
  case when p.status in ('closed','archived') then 'resilie' when p.status = 'suspended' then 'suspendu' when p.period = 'free' or p.price_xof = 0 then 'gratuit'
       when p.next_due < current_date then 'retard' when p.next_due is null or p.next_due <= current_date + 7 or pay.last_paid is null then 'attente' else 'paye' end sub_status,
  p.next_due - current_date days_left, pay.last_paid, coalesce(pay.total, 0)::bigint paid_total, coalesce(pay.n, 0)::int paid_count,
  case when p.status in ('active','suspended') and p.period <> 'free' then public.cc_missed(p.next_due, p.period) * p.price_xof::bigint else 0 end late_amount,
  coalesce(ses.online, 0)::int online, ses.last_login, ses.last_seen,
  (select coalesce(jsonb_object_agg(k.kind, jsonb_build_object('hint', k.hint, 'updated_at', k.updated_at)), '{}') from public.cc_secrets k where k.project_id = p.id) secrets,
  (select coalesce(jsonb_object_agg(c.target, jsonb_build_object('status', c.status, 'detail', c.detail, 'latency', c.latency, 'data', c.data, 'at', c.created_at)), '{}')
     from (select distinct on (target) * from public.cc_checks where project_id = p.id order by target, created_at desc) c) health
from public.cc_projects p
left join lateral (select max(paid_on) last_paid, sum(amount_xof) total, count(*) n from public.cc_payments where project_id = p.id and status = 'paid') pay on true
left join lateral (select count(distinct coalesce(parent, id)) filter (where last_seen > now() - interval '90 seconds' and ended_at is null and revoked_at is null and expires_at > now()) online, max(created_at) filter (where parent is null) last_login, max(last_seen) last_seen
  from public.cc_client_sessions where project_id = p.id) ses on true;

-- Secrets : chiffrés par Supabase Vault, lisibles uniquement par le serveur
create function public.cc_vault_put(p_old uuid, p_name text, p_value text) returns uuid language plpgsql security definer set search_path = '' as $$
begin if p_old is not null then delete from vault.secrets where id = p_old; end if;
  return vault.create_secret(p_value, p_name || ':' || gen_random_uuid(), '221 Digital — centre'); end $$;
create function public.cc_vault_get(p_id uuid) returns text language sql stable security definer set search_path = '' as $$ select decrypted_secret from vault.decrypted_secrets where id = p_id $$;
create function public.cc_vault_del(p_id uuid) returns void language sql security definer set search_path = '' as $$ delete from vault.secrets where id = p_id $$;
create function public.cc_secret_set(p_project uuid, p_kind text, p_value text, p_hint text) returns void language plpgsql security definer set search_path = '' as $$
declare o uuid; begin
  select vault_id into o from public.cc_secrets where project_id = p_project and kind = p_kind;
  insert into public.cc_secrets(project_id, kind, vault_id, hint) values (p_project, p_kind, public.cc_vault_put(o, 'cc:' || p_project || ':' || p_kind, p_value), p_hint)
  on conflict (project_id, kind) do update set vault_id = excluded.vault_id, hint = excluded.hint, updated_at = now(); end $$;
create function public.cc_secret_get(p_project uuid, p_kind text) returns text language sql stable security definer set search_path = '' as $$
  select public.cc_vault_get(vault_id) from public.cc_secrets where project_id = p_project and kind = p_kind $$;
create function public.cc_secret_gone() returns trigger language plpgsql security definer set search_path = '' as $$ begin delete from vault.secrets where id = old.vault_id; return old; end $$;
create trigger cc_secret_gone after delete on public.cc_secrets for each row execute function public.cc_secret_gone();

create function public.cc_pay(p_project uuid, p_amount int, p_on date, p_method text, p_ref text, p_note text, p_periods int, p_idem text) returns jsonb language plpgsql set search_path = '' as $$
declare s public.cc_projects; d date; r public.cc_payments;
begin
  select * into r from public.cc_payments where idem = p_idem; if found then return to_jsonb(r); end if;
  select * into s from public.cc_projects where id = p_project for update; if not found then raise exception 'Boutique introuvable.'; end if;
  d := s.next_due;
  if s.period <> 'free' and p_periods > 0 then d := (coalesce(s.next_due, s.start_date, p_on) + public.cc_step(s.period) * p_periods)::date; end if;
  insert into public.cc_payments(project_id, amount_xof, paid_on, method, reference, note, plan, prev_due, new_due, idem)
    values (p_project, p_amount, p_on, p_method, p_ref, p_note, s.plan, s.next_due, d, p_idem) returning * into r;
  update public.cc_projects set next_due = d, updated_at = now() where id = p_project;
  return to_jsonb(r); end $$;
create function public.cc_pay_cancel(p_id uuid, p_reason text) returns jsonb language plpgsql set search_path = '' as $$
declare r public.cc_payments; back boolean := false;
begin
  select * into r from public.cc_payments where id = p_id for update; if not found or r.status = 'cancelled' then raise exception 'Paiement introuvable ou déjà annulé.'; end if;
  update public.cc_payments set status = 'cancelled', cancel_reason = p_reason where id = p_id;
  if r.new_due is distinct from r.prev_due then update public.cc_projects set next_due = r.prev_due, updated_at = now() where id = r.project_id and next_due = r.new_due; back := found; end if;
  return jsonb_build_object('project_id', r.project_id, 'amount', r.amount_xof, 'due_restored', back); end $$;

create function public.cc_dashboard() returns jsonb language sql stable set search_path = '' as $$
with s as (select * from public.cc_shops), m as (select generate_series(date_trunc('month', now()) - interval '11 months', date_trunc('month', now()), interval '1 month') mo)
select jsonb_build_object(
 'total', (select count(*) from s where status <> 'archived'), 'active', (select count(*) from s where status = 'active'), 'suspended', (select count(*) from s where status = 'suspended'),
 'archived', (select count(*) from s where status in ('closed','archived')), 'new_today', (select count(*) from s where created_at >= current_date),
 'online', (select count(*) from s where online > 0), 'online_users', (select coalesce(sum(online), 0) from s),
 'clients', (select count(distinct coalesce(nullif(lower(email), ''), nullif(lower(owner_name), ''), id::text)) from s where status in ('active','suspended')),
 'received', (select coalesce(sum(amount_xof), 0) from public.cc_payments where status = 'paid'),
 'pending', (select coalesce(sum(price_xof), 0) from s where status = 'active' and period <> 'free' and next_due between current_date and current_date + 30),
 'late', (select coalesce(sum(late_amount), 0) from s where status in ('active','suspended')), 'late_count', (select count(*) from s where sub_status = 'retard'),
 'rev_month', (select coalesce(sum(amount_xof), 0) from public.cc_payments where status = 'paid' and paid_on >= date_trunc('month', now())),
 'rev_year', (select coalesce(sum(amount_xof), 0) from public.cc_payments where status = 'paid' and paid_on >= date_trunc('year', now())),
 'visits_today', (select count(*) from public.cc_visits where created_at >= current_date), 'visitors_today', (select count(distinct (project_id, visitor)) from public.cc_visits where created_at >= current_date),
 'unread', (select count(*) from public.cc_notifications where read_at is null), 'requests', (select count(*) from public.cc_requests where status <> 'done'),
 'incidents', (select count(*) from public.cc_incidents where closed_at is null),
 'months', (select jsonb_agg(jsonb_build_object('m', to_char(mo, 'YYYY-MM'),
    'signups', (select count(*) from public.cc_projects where date_trunc('month', created_on) = mo),
    'revenue', (select coalesce(sum(amount_xof), 0) from public.cc_payments where status = 'paid' and date_trunc('month', paid_on) = mo)) order by mo) from m),
 'by_status', (select coalesce(jsonb_object_agg(sub_status, n), '{}') from (select sub_status, count(*) n from s where status <> 'archived' group by 1) x)) $$;

create function public.cc_stats(p_from date, p_to date, p_grain text, p_project uuid default null) returns jsonb language sql stable set search_path = '' as $$
with b as (select g::date d, (g + ('1 ' || p_grain)::interval)::date e from generate_series(date_trunc(p_grain, p_from::timestamp), p_to::timestamp, ('1 ' || p_grain)::interval) g),
 v as (select * from public.cc_visits where created_at >= date_trunc(p_grain, p_from::timestamp) and created_at < p_to + 1 and (p_project is null or project_id = p_project)),
 c as (select * from public.cc_client_sessions where parent is null and created_at >= date_trunc(p_grain, p_from::timestamp) and created_at < p_to + 1 and (p_project is null or project_id = p_project))
select jsonb_build_object(
 'series', (select coalesce(jsonb_agg(jsonb_build_object('d', d, 'visits', (select count(*) from v where v.created_at >= b.d and v.created_at < b.e), 'visitors', (select count(distinct (project_id, visitor)) from v where v.created_at >= b.d and v.created_at < b.e),
    'logins', (select count(*) from c where c.created_at >= b.d and c.created_at < b.e)) order by d), '[]') from b),
 'visits', (select count(*) from v), 'visitors', (select count(distinct (project_id, visitor)) from v), 'logins', (select count(*) from c),
 'avg_minutes', (select coalesce(round(avg(extract(epoch from last_seen - created_at)) / 60, 1), 0) from c),
 'shops', (select coalesce(jsonb_agg(to_jsonb(t) order by t.visits desc, t.logins desc), '[]') from (select p.id, p.name, (select count(*) from v where v.project_id = p.id) visits, (select count(distinct visitor) from v where v.project_id = p.id) visitors,
    (select count(*) from c where c.project_id = p.id) logins from public.cc_projects p where p.status <> 'archived' and (p_project is null or p.id = p_project)) t),
 'pages', (select coalesce(jsonb_agg(to_jsonb(t)), '[]') from (select path, count(*) n from v group by 1 order by 2 desc limit 8) t)) $$;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types) values ('centre-prive', 'centre-prive', false, 10485760,
  array['image/png','image/jpeg','image/webp','image/gif','application/pdf','text/plain','text/csv','application/vnd.openxmlformats-officedocument.wordprocessingml.document','application/vnd.openxmlformats-officedocument.spreadsheetml.sheet']) on conflict (id) do nothing;

do $$ declare t text; f record; begin
  for t in select tablename from pg_tables where schemaname = 'public' and tablename like 'cc\_%' loop
    execute format('alter table public.%I enable row level security', t); execute format('revoke all on public.%I from anon, authenticated, public', t); execute format('grant select, insert, update, delete on public.%I to service_role', t); end loop;
  revoke all on public.cc_shops from anon, authenticated, public; grant select on public.cc_shops to service_role;
  for f in select p.oid::regprocedure sig from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'public' and p.proname like 'cc\_%' loop
    execute format('revoke all on function %s from public, anon, authenticated', f.sig); execute format('grant execute on function %s to service_role', f.sig); end loop; end $$;
grant usage on all sequences in schema public to service_role;
