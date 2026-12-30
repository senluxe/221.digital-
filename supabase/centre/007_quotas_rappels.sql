-- 221 DIGITAL — 7e étape : tokens et quotas, rappels programmés, date de fin et rappels des projets, code consultable chiffré, logos. Additif : aucune donnée supprimée.

-- ---------- comptes des services externes : la clé est dans le coffre chiffré, seule sa fin est visible ----------
create table public.cc_accounts (
  id uuid primary key default gen_random_uuid(), provider text not null check (provider in ('supabase','neon','vercel','github','resend','blob','autre')),
  label text not null check (length(label) between 1 and 80), vault_id uuid, hint text not null default '', builtin text unique check (builtin in ('base','blob','resend')),
  plan text not null default '', plan_auto boolean not null default true, limits jsonb not null default '{}', active boolean not null default true,
  renew_on date, amount numeric(12,2), currency text not null default 'USD' check (currency ~ '^[A-Z]{3}$'), note text not null default '' check (length(note) <= 500),
  status text not null default 'attente' check (status in ('attente','actif','indisponible')), error text not null default '', info jsonb not null default '{}',
  synced_at timestamptz, tried_at timestamptz, created_at timestamptz not null default now(), updated_at timestamptz not null default now());
create table public.cc_resources (
  id uuid primary key default gen_random_uuid(), account_id uuid not null references public.cc_accounts(id) on delete cascade, ext_id text not null, name text not null default '', kind text not null default 'projet' check (kind in ('compte','projet')),
  status text not null default 'actif' check (status in ('actif','inactif','indisponible')), detail text not null default '', url text not null default '', metrics jsonb not null default '[]', levels jsonb not null default '{}',
  project_id uuid references public.cc_projects(id) on delete set null, link_manual boolean not null default false, seen_at timestamptz not null default now(), created_at timestamptz not null default now(), unique (account_id, ext_id));
create index on public.cc_resources (project_id);
create table public.cc_quota_points (resource_id uuid not null references public.cc_resources(id) on delete cascade, k text not null, jour date not null default current_date, used double precision not null, lim double precision, primary key (resource_id, k, jour));
create function public.cc_account_gone() returns trigger language plpgsql security definer set search_path = '' as $$ begin if old.vault_id is not null then delete from vault.secrets where id = old.vault_id; end if; return old; end $$;
create trigger cc_account_gone after delete on public.cc_accounts for each row execute function public.cc_account_gone();
-- la base de 221 Digital se mesure elle-même : taille réelle et fichiers réels
create function public.cc_own_usage() returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare f bigint; n bigint; begin
  begin execute 'select coalesce(sum((metadata->>''size'')::bigint), 0), count(*) from storage.objects' into f, n; exception when undefined_table or invalid_schema_name or undefined_column then f := null; n := null; end;
  return jsonb_build_object('base', pg_database_size(current_database()), 'fichiers', f, 'nombre', n, 'connexions', (select count(*) from pg_stat_activity where datname = current_database())); end $$;
insert into public.cc_accounts (provider, label, builtin, plan, plan_auto) values ('supabase', 'Base de 221 Digital', 'base', 'free', false), ('blob', 'Fichiers du site 221 Digital', 'blob', 'hobby', false);

-- ---------- rappels personnalisés ----------
create table public.cc_reminders (
  id uuid primary key default gen_random_uuid(), title text not null check (length(title) between 1 and 160), body text not null default '' check (length(body) <= 4000),
  kind text not null default 'libre' check (kind in ('libre','renouvellement','depense')), project_id uuid references public.cc_projects(id) on delete cascade, account_id uuid references public.cc_accounts(id) on delete cascade, amount text not null default '' check (length(amount) <= 60),
  start_at timestamptz not null, rule jsonb not null default '{}', end_at timestamptz, next_at timestamptz, last_at timestamptz, sent int not null default 0,
  active boolean not null default true, by_mail boolean not null default true, emails text[] not null default '{}', created_at timestamptz not null default now(), updated_at timestamptz not null default now());
create index on public.cc_reminders (next_at) where active and next_at is not null;
create index on public.cc_reminders (project_id); create index on public.cc_reminders (account_id);

-- ---------- projets ----------
alter table public.cc_projects add column end_date date, add column reminders jsonb not null default '{}', add column access_vault uuid;
create function public.cc_project_gone() returns trigger language plpgsql security definer set search_path = '' as $$ begin if old.access_vault is not null then delete from vault.secrets where id = old.access_vault; end if; return old; end $$;
create trigger cc_project_gone after delete on public.cc_projects for each row execute function public.cc_project_gone();
-- le code n'est jamais renvoyé avec la fiche : seule cette fonction, réservée au serveur, le lit
create function public.cc_code_set(p_project uuid, p_value text) returns void language plpgsql security definer set search_path = '' as $$
declare o uuid; begin select access_vault into o from public.cc_projects where id = p_project for update; if not found then return; end if;
  update public.cc_projects set access_vault = public.cc_vault_put(o, 'cc:code:' || p_project, p_value) where id = p_project; end $$;
create function public.cc_code_get(p_project uuid) returns text language sql stable security definer set search_path = '' as $$ select public.cc_vault_get(access_vault) from public.cc_projects where id = p_project and access_vault is not null $$;

create or replace view public.cc_shops with (security_invoker = true) as
select p.id, p.slug, p.name, p.owner_name, p.email, p.phone, p.username, (p.access_hash is not null) has_code, p.access_set_at, p.access_status, p.public_key, p.site_url, p.manager_url,
  p.status, p.status_reason, p.plan, p.price_xof, p.period, p.start_date, p.next_due, p.created_on, p.github_owner, p.github_repo, p.db_kind, p.db_url, p.db_public_key,
  p.vercel_project, p.vercel_team, p.vercel_url, p.notes, p.settings, p.widget_seen, p.created_at, p.updated_at, p.closed_at,
  case when p.status in ('closed','archived') then 'resilie' when p.status = 'suspended' then 'suspendu' when p.period = 'free' or p.price_xof = 0 then 'gratuit'
       when p.next_due < current_date then 'retard' when p.next_due is null or p.next_due <= current_date + 7 or pay.last_paid is null then 'attente' else 'paye' end sub_status,
  p.next_due - current_date days_left, pay.last_paid, coalesce(pay.total, 0)::bigint paid_total, coalesce(pay.n, 0)::int paid_count,
  case when p.status in ('active','suspended') and p.period <> 'free' then public.cc_missed(p.next_due, p.period) * p.price_xof::bigint else 0 end late_amount,
  coalesce(onl.n, 0)::int online, lg.created_at last_login, ls.last_seen,
  (select coalesce(jsonb_object_agg(k.kind, jsonb_build_object('hint', k.hint, 'updated_at', k.updated_at)), '{}') from public.cc_secrets k where k.project_id = p.id) secrets,
  (select coalesce(jsonb_object_agg(c.target, jsonb_build_object('status', c.status, 'detail', c.detail, 'latency', c.latency, 'data', c.data, 'at', c.created_at, 'parts', c.parts, 'pct', c.pct)), '{}')
     from unnest(array['github','database','vercel','domain','server']) t(k) cross join lateral (select * from public.cc_checks where project_id = p.id and target = t.k order by created_at desc limit 1) c) health,
  (select count(*)::int from public.cc_incidents i where i.project_id = p.id and i.closed_at is null) open_incidents,
  coalesce(onl.a, 0)::int active_now, ls.left_at, p.end_date, p.reminders, (p.access_vault is not null) code_visible
from public.cc_projects p
left join lateral (select max(paid_on) last_paid, sum(amount_xof) total, count(*) n from public.cc_payments where project_id = p.id and status = 'paid') pay on true
left join lateral (select count(distinct coalesce(parent, id)) n, count(distinct coalesce(parent, id)) filter (where last_active > now() - interval '3 minutes') a from public.cc_client_sessions where project_id = p.id and last_seen > now() - interval '90 seconds' and left_at is null and ended_at is null and revoked_at is null and expires_at > now()) onl on true
left join lateral (select created_at from public.cc_client_sessions where project_id = p.id and parent is null order by created_at desc limit 1) lg on true
left join lateral (select last_seen, left_at from public.cc_client_sessions where project_id = p.id order by last_seen desc limit 1) ls on true
where p.deleted_at is null;

do $$ declare t text; f record; begin
  foreach t in array array['cc_accounts','cc_resources','cc_quota_points','cc_reminders'] loop execute format('alter table public.%I enable row level security', t); execute format('revoke all on public.%I from anon, authenticated, public', t); execute format('grant select, insert, update, delete on public.%I to service_role', t); end loop;
  revoke all on public.cc_shops from anon, authenticated, public; grant select on public.cc_shops to service_role;
  for f in select p.oid::regprocedure sig from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'public' and p.proname in ('cc_own_usage','cc_code_set','cc_code_get','cc_account_gone','cc_project_gone') loop
    execute format('revoke all on function %s from public, anon, authenticated', f.sig); execute format('grant execute on function %s to service_role', f.sig); end loop; end $$;
