-- 221 DIGITAL — 5e étape : images des projets, interventions, sauvegardes, diagnostic. Additif.
create table public.cc_covers (project_id uuid primary key references public.cc_projects(id) on delete cascade, mime text not null check (mime in ('image/webp','image/jpeg','image/png')), data text not null check (length(data) <= 400000), updated_at timestamptz not null default now());
create table public.cc_maintenance (
  id uuid primary key default gen_random_uuid(), project_id uuid references public.cc_projects(id) on delete set null, title text not null check (length(title) between 1 and 160),
  kind text not null default 'intervention' check (kind in ('intervention','mise_a_jour','correction','controle','migration')), status text not null default 'planned' check (status in ('planned','progress','done','cancelled')),
  detail text not null default '' check (length(detail) <= 4000), starts_at timestamptz not null default now(), ended_at timestamptz, created_at timestamptz not null default now(), updated_at timestamptz not null default now());
create index on public.cc_maintenance (starts_at desc);
create table public.cc_backups (id uuid primary key default gen_random_uuid(), kind text not null check (kind in ('auto','manuelle')), counts jsonb not null default '{}', size int not null default 0, sha text not null, data jsonb not null, created_at timestamptz not null default now());
create index on public.cc_backups (created_at desc);
create function public.cc_diag() returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare j jsonb := '[]'; begin
  if to_regclass('cron.job') is not null then execute $q$ select coalesce(jsonb_agg(jsonb_build_object('nom', b.jobname, 'rythme', b.schedule, 'actif', b.active, 'dernier', (select jsonb_build_object('statut', d.status, 'debut', d.start_time) from cron.job_run_details d where d.jobid = b.jobid order by d.runid desc limit 1)) order by b.jobname), '[]') from cron.job b where b.jobname like 'centre-%' $q$ into j; end if;
  return jsonb_build_object('taille', pg_database_size(current_database()), 'version', split_part(current_setting('server_version'), ' ', 1), 'connexions', (select count(*) from pg_stat_activity where datname = current_database()), 'connexions_max', current_setting('max_connections')::int,
    'demarrage', pg_postmaster_start_time(), 'taches', j,
    'tables', (select coalesce(jsonb_agg(jsonb_build_object('nom', c.relname, 'lignes', greatest(c.reltuples, 0)::bigint, 'taille', pg_total_relation_size(c.oid), 'rls', c.relrowsecurity, 'ouverte', has_table_privilege('anon', c.oid, 'select') or has_table_privilege('authenticated', c.oid, 'select')) order by pg_total_relation_size(c.oid) desc), '[]')
      from pg_class c join pg_namespace n on n.oid = c.relnamespace where n.nspname = 'public' and c.relkind = 'r' and c.relname like 'cc\_%'),
    'fichiers', (select jsonb_build_object('nombre', count(*), 'taille', coalesce(sum(size), 0)) from public.cc_files where ready)); end $$;
do $$ declare t text; begin
  foreach t in array array['cc_covers','cc_maintenance','cc_backups'] loop execute format('alter table public.%I enable row level security', t); execute format('revoke all on public.%I from anon, authenticated, public', t); execute format('grant select, insert, update, delete on public.%I to service_role', t); end loop; end $$;
revoke all on function public.cc_diag() from public, anon, authenticated; grant execute on function public.cc_diag() to service_role;
