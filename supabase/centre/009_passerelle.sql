-- 221 DIGITAL — 009 : ouverture des vrais gestionnaires depuis 221 Digital.
-- Un passage est un billet à usage unique (90 secondes). La session de la boutique y est chiffrée avec le billet lui-même, que la base ne connaît pas.
create table if not exists public.cc_passages (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.cc_projects(id) on delete cascade,
  session_id uuid not null references public.cc_client_sessions(id) on delete cascade,
  ticket_hash text not null unique,
  contenu text not null,
  expires_at timestamptz not null default now() + interval '90 seconds',
  created_at timestamptz not null default now()
);
create index if not exists cc_passages_fin on public.cc_passages(expires_at);
create index if not exists cc_passages_projet on public.cc_passages(project_id);
create index if not exists cc_passages_session on public.cc_passages(session_id);
alter table public.cc_passages enable row level security;
revoke all on public.cc_passages from anon, authenticated, public;
grant select, insert, update, delete on public.cc_passages to service_role;
