-- 221 DIGITAL — 010 : messages des clients, annonces, ajout simplifié d'un projet.
alter table public.cc_requests add column if not exists category text not null default 'message', add column if not exists read_at timestamptz, add column if not exists archived_at timestamptz, add column if not exists reply_seen_at timestamptz;
alter table public.cc_requests drop constraint if exists cc_requests_status_check;
update public.cc_requests set status = 'read' where status = 'progress';
alter table public.cc_requests add constraint cc_requests_status_check check (status in ('new','read','done')), add constraint cc_requests_category_check check (category in ('message','suggestion','assistance','remarque','amelioration'));
create index if not exists cc_requests_projet on public.cc_requests(project_id, created_at desc);
alter table public.cc_messages add column if not exists brouillon boolean not null default false;
alter table public.cc_messages drop constraint if exists cc_messages_kind_check;
alter table public.cc_messages add constraint cc_messages_kind_check check (kind in ('info','payment','alert','maintenance','news','offer','promo'));
-- Le compteur du menu ne compte que les messages non lus et non archivés.
do $$ declare d text := pg_get_functiondef('public.cc_dashboard()'::regprocedure); n text; begin
  n := replace(d, 'from public.cc_requests where status <> ''done''', 'from public.cc_requests where status = ''new'' and archived_at is null');
  if n = d then raise exception 'cc_dashboard : passage à modifier introuvable'; end if; execute n; end $$;
-- Adresses d'ouverture déjà rattachées au projet Vercel, attribuées une à une aux nouveaux projets.
insert into public.cc_settings(key, value) values ('passerelles', jsonb_build_object('hosts', (select jsonb_agg('boutique-221-' || lpad(n::text, 2, '0') || '-gestion.vercel.app') from generate_series(1, 12) n))) on conflict (key) do nothing;
