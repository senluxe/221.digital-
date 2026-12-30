-- 221 DIGITAL — 6e étape : notes, activité des gestionnaires, corbeille des projets, programmation, destinataires, bibliothèque, vitesse. Aucune donnée supprimée.

-- ---------- notes ----------
alter table public.cc_notes drop constraint cc_notes_priority_check;
alter table public.cc_notes add constraint cc_notes_priority_check check (priority in ('low','normal','high','urgent')),
  add column due_at timestamptz, add column remind_at timestamptz, add column reminded_at timestamptz, add column archived_at timestamptz, add column color text not null default '' check (color = '' or color ~ '^c[1-6]$'),
  add column done boolean not null default false, add column rev int not null default 1;
create index on public.cc_notes (updated_at desc) where deleted_at is null;
create index on public.cc_notes (remind_at) where remind_at is not null and reminded_at is null and deleted_at is null;
create index on public.cc_notes (project_id);
alter table public.cc_files add column note_id uuid references public.cc_notes(id) on delete set null;
create index on public.cc_files (note_id) where note_id is not null; create index on public.cc_files (project_id);

-- ---------- corbeille des projets : la suppression est réversible ; l'historique des paiements est toujours conservé ----------
alter table public.cc_projects add column deleted_at timestamptz, add column trash jsonb not null default '{}';
alter table public.cc_payments add column project_name text not null default '';
alter table public.cc_payments alter column project_id drop not null; alter table public.cc_payments drop constraint cc_payments_project_id_fkey;
alter table public.cc_payments add constraint cc_payments_project_id_fkey foreign key (project_id) references public.cc_projects(id) on delete set null;
create function public.cc_project_purge(p_id uuid) returns void language plpgsql set search_path = '' as $$
declare n text; begin
  select name into n from public.cc_projects where id = p_id and deleted_at is not null for update; if not found then raise exception 'Placez d''abord ce projet dans la corbeille.'; end if;
  update public.cc_payments set project_name = n where project_id = p_id; delete from public.cc_projects where id = p_id; end $$;

-- ---------- activité des gestionnaires ----------
alter table public.cc_client_sessions add column last_active timestamptz, add column active_seconds int not null default 0, add column left_at timestamptz;
create index on public.cc_client_sessions (project_id, created_at desc) where parent is null;
create index on public.cc_client_sessions (created_at desc);
create table public.cc_actions (
  id bigint generated always as identity primary key, project_id uuid references public.cc_projects(id) on delete cascade, session_id uuid references public.cc_client_sessions(id) on delete set null,
  source text not null default 'module' check (source in ('module','declare','central','origine')), account text not null default '',
  kind text not null check (kind in ('ajout','modification','suppression','autre')), object text not null default '' check (length(object) <= 60), item text not null default '' check (length(item) <= 200),
  before jsonb, after jsonb, ok boolean not null default true, code int, page text not null default '', created_at timestamptz not null default now());
create index on public.cc_actions (created_at desc); create index on public.cc_actions (project_id, created_at desc);
create table public.cc_usage (project_id uuid not null references public.cc_projects(id) on delete cascade, jour date not null, heure smallint not null, page text not null, secondes int not null default 0, primary key (project_id, jour, heure, page));
create index on public.cc_usage (jour);
insert into public.cc_settings (key, value) values ('activite', jsonb_build_object('depuis', now())) on conflict (key) do nothing;

create function public.cc_beat(p_session uuid, p_page text, p_active boolean) returns void language plpgsql set search_path = '' as $$
declare s public.cc_client_sessions; d int; begin
  select * into s from public.cc_client_sessions where id = p_session for update; if not found then return; end if;
  d := case when p_active then least(60, greatest(0, extract(epoch from now() - s.last_seen)::int)) else 0 end;
  if extract(epoch from now() - s.last_seen) > 120 then d := 0; end if;
  update public.cc_client_sessions set last_seen = now(), left_at = null, last_page = left(p_page, 200), last_active = case when p_active then now() else last_active end, active_seconds = active_seconds + d where id = p_session;
  if s.parent is not null then update public.cc_client_sessions set last_seen = now(), left_at = null, last_active = case when p_active then now() else last_active end where id = s.parent; end if;
  if d > 0 then insert into public.cc_usage values (s.project_id, current_date, extract(hour from now()), left(p_page, 120), d) on conflict (project_id, jour, heure, page) do update set secondes = public.cc_usage.secondes + excluded.secondes; end if; end $$;

create function public.cc_activity(p_from date, p_to date, p_project uuid default null, p_kind text default null) returns jsonb language sql stable set search_path = '' as $$
with a as (select * from public.cc_actions where created_at >= p_from and created_at < p_to + 1 and (p_project is null or project_id = p_project) and (p_kind is null or kind = p_kind)),
 c as (select * from public.cc_client_sessions where parent is null and created_at >= p_from and created_at < p_to + 1 and (p_project is null or project_id = p_project)),
 u as (select * from public.cc_usage where jour between p_from and p_to and (p_project is null or project_id = p_project)),
 da as (select created_at::date d, count(*) filter (where kind = 'ajout') ajouts, count(*) filter (where kind = 'modification') modifications, count(*) filter (where kind = 'suppression') suppressions, count(*) filter (where kind = 'autre') autres from a where ok group by 1),
 dc as (select created_at::date d, count(*) n from c group by 1), du as (select jour d, sum(secondes) s from u group by 1)
select jsonb_build_object(
 'serie', (select jsonb_agg(jsonb_build_object('d', g::date, 'ajouts', coalesce(da.ajouts, 0), 'modifications', coalesce(da.modifications, 0), 'suppressions', coalesce(da.suppressions, 0), 'autres', coalesce(da.autres, 0), 'connexions', coalesce(dc.n, 0), 'minutes', round(coalesce(du.s, 0) / 60.0)) order by g)
   from generate_series(p_from::timestamp, p_to::timestamp, interval '1 day') g left join da on da.d = g::date left join dc on dc.d = g::date left join du on du.d = g::date),
 'boutiques', (select coalesce(jsonb_agg(to_jsonb(t)), '[]') from (select p.id, p.name, p.widget_seen, p.status, coalesce(x.ajouts, 0) ajouts, coalesce(x.produits, 0) produits, coalesce(x.modifications, 0) modifications, coalesce(x.suppressions, 0) suppressions, coalesce(x.echecs, 0) echecs, x.derniere, coalesce(y.n, 0) connexions, coalesce(z.s, 0) secondes
     from public.cc_projects p
     left join (select project_id, count(*) filter (where kind = 'ajout' and ok) ajouts, count(*) filter (where kind = 'ajout' and ok and object = 'produits') produits, count(*) filter (where kind = 'modification' and ok) modifications, count(*) filter (where kind = 'suppression' and ok) suppressions, count(*) filter (where not ok) echecs, max(created_at) derniere from a group by 1) x on x.project_id = p.id
     left join (select project_id, count(*) n from c group by 1) y on y.project_id = p.id left join (select project_id, sum(secondes) s from u group by 1) z on z.project_id = p.id
     where p.deleted_at is null and p.status in ('active','suspended') and (p_project is null or p.id = p_project)) t),
 'objets', (select coalesce(jsonb_agg(to_jsonb(t)), '[]') from (select object objet, count(*) n from a where ok and object <> '' group by 1 order by 2 desc limit 10) t),
 'pages', (select coalesce(jsonb_agg(to_jsonb(t)), '[]') from (select page, sum(secondes) s from u group by 1 order by 2 desc limit 10) t),
 'heures', (select coalesce(jsonb_agg(to_jsonb(t)), '[]') from (select extract(isodow from jour)::int j, heure h, sum(secondes) s from u group by 1, 2) t),
 'central', (select count(*) from a where project_id is null),
 'duree', (select coalesce(round(avg(active_seconds)), 0) from public.cc_client_sessions where created_at >= p_from and created_at < p_to + 1 and active_seconds > 0 and (p_project is null or project_id = p_project)),
 'depuis', (select value->>'depuis' from public.cc_settings where key = 'activite')) $$;

-- ---------- communication : programmation précise, nouvelles conditions, images ----------
alter table public.cc_messages drop constraint cc_messages_mode_check, drop constraint cc_messages_days_before_check;
alter table public.cc_messages add constraint cc_messages_mode_check check (mode in ('now','scheduled','recurring','daily','every_10_days','each_login','on_signup','before_due','overdue','inactive','incident')),
  add constraint cc_messages_days_before_check check (days_before between 1 and 365), add column rule jsonb not null default '{}', add column category text not null default '';
create index on public.cc_deliveries (created_at desc); create index on public.cc_deliveries (message_id);
create function public.cc_campaigns() returns jsonb language sql stable set search_path = '' as $$
select jsonb_build_object('messages', (select coalesce(jsonb_object_agg(message_id, jsonb_build_object('remis', n, 'vus', v, 'fermes', f, 'dernier', d)), '{}') from (select message_id, count(*) n, count(shown_at) v, count(dismissed_at) f, max(shown_at) d from public.cc_deliveries group by 1) t),
 'jours', (select coalesce(jsonb_agg(jsonb_build_object('d', g::date, 'remis', coalesce(r.n, 0), 'vus', coalesce(v.n, 0)) order by g), '[]') from generate_series(current_date - 29, current_date, interval '1 day') g
   left join (select created_at::date d, count(*) n from public.cc_deliveries where created_at >= current_date - 29 group by 1) r on r.d = g::date left join (select shown_at::date d, count(*) n from public.cc_deliveries where shown_at >= current_date - 29 group by 1) v on v.d = g::date)) $$;
create table public.cc_images (id uuid primary key default gen_random_uuid(), mime text not null check (mime in ('image/webp','image/jpeg','image/png')), data text not null check (length(data) <= 400000), created_at timestamptz not null default now());
alter table public.cc_templates drop constraint cc_templates_category_check;
alter table public.cc_templates add constraint cc_templates_category_check check (category in ('Annonces','Tarifs','Maintenance','Nouveautés','Alertes','Félicitations','Commercial','Compte à rebours','Minimaliste','Élégant'));

-- ---------- alertes : chaque adresse a son nom et ses choix ----------
alter table public.cc_recipients add column name text not null default '' check (length(name) <= 80), add column critical boolean not null default true;
do $$ begin if to_regprocedure('public.cc_watchdog()') is not null then
  execute replace(pg_get_functiondef('public.cc_watchdog()'::regprocedure), 'from public.cc_recipients where active loop', 'from public.cc_recipients where active and critical loop'); end if; end $$;

-- ---------- vitesse : dernier contrôle lu directement par l'index, sans trier tout l'historique ----------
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
  coalesce(onl.a, 0)::int active_now, ls.left_at
from public.cc_projects p
left join lateral (select max(paid_on) last_paid, sum(amount_xof) total, count(*) n from public.cc_payments where project_id = p.id and status = 'paid') pay on true
left join lateral (select count(distinct coalesce(parent, id)) n, count(distinct coalesce(parent, id)) filter (where last_active > now() - interval '3 minutes') a from public.cc_client_sessions where project_id = p.id and last_seen > now() - interval '90 seconds' and left_at is null and ended_at is null and revoked_at is null and expires_at > now()) onl on true
left join lateral (select created_at from public.cc_client_sessions where project_id = p.id and parent is null order by created_at desc limit 1) lg on true
left join lateral (select last_seen, left_at from public.cc_client_sessions where project_id = p.id order by last_seen desc limit 1) ls on true
where p.deleted_at is null;

-- statistiques : un seul passage par table au lieu d'une lecture par jour
create or replace function public.cc_stats(p_from date, p_to date, p_grain text, p_project uuid default null) returns jsonb language sql stable set search_path = '' as $$
with b as (select g::date d from generate_series(date_trunc(p_grain, p_from::timestamp), p_to::timestamp, ('1 ' || p_grain)::interval) g),
 v as (select date_trunc(p_grain, created_at)::date d, project_id, visitor, path from public.cc_visits where created_at >= date_trunc(p_grain, p_from::timestamp) and created_at < p_to + 1 and (p_project is null or project_id = p_project)),
 c as (select date_trunc(p_grain, created_at)::date d, project_id, created_at, last_seen, active_seconds from public.cc_client_sessions where parent is null and created_at >= date_trunc(p_grain, p_from::timestamp) and created_at < p_to + 1 and (p_project is null or project_id = p_project)),
 vd as (select d, count(*) n, count(distinct (project_id, visitor)) u from v group by 1), cd as (select d, count(*) n from c group by 1),
 vp as (select project_id, count(*) n, count(distinct visitor) u from v group by 1), cp as (select project_id, count(*) n from c group by 1)
select jsonb_build_object(
 'series', (select coalesce(jsonb_agg(jsonb_build_object('d', b.d, 'visits', coalesce(vd.n, 0), 'visitors', coalesce(vd.u, 0), 'logins', coalesce(cd.n, 0)) order by b.d), '[]') from b left join vd on vd.d = b.d left join cd on cd.d = b.d),
 'visits', (select count(*) from v), 'visitors', (select count(distinct (project_id, visitor)) from v), 'logins', (select count(*) from c),
 'avg_minutes', (select coalesce(round(avg(extract(epoch from last_seen - created_at)) / 60, 1), 0) from c),
 'shops', (select coalesce(jsonb_agg(to_jsonb(t) order by t.visits desc, t.logins desc), '[]') from (select p.id, p.name, coalesce(vp.n, 0) visits, coalesce(vp.u, 0) visitors, coalesce(cp.n, 0) logins from public.cc_projects p left join vp on vp.project_id = p.id left join cp on cp.project_id = p.id
    where p.status <> 'archived' and p.deleted_at is null and (p_project is null or p.id = p_project)) t),
 'pages', (select coalesce(jsonb_agg(to_jsonb(t)), '[]') from (select path, count(*) n from v group by 1 order by 2 desc limit 8) t)) $$;
create index if not exists cc_visits_created on public.cc_visits (created_at);

-- ---------- bibliothèque : les exemples jamais modifiés laissent la place aux nouveaux ----------
update public.cc_templates set deleted_at = now() where builtin and not favorite and deleted_at is null and updated_at = created_at;
insert into public.cc_templates (name, category, title, body, design, builtin) values
('Annonce illustrée', 'Annonces', 'Une nouvelle importante', 'Bonjour {{boutique}}, voici ce qui change dans votre espace cette semaine.', '{"format": "standard", "position": "centre", "bg": "#FFFFFF", "fg": "#0E1526", "accent": "#2F6BFF", "art": "megaphone", "place": "haut", "logo": "", "v": 6}', true),
('Bandeau encre', 'Annonces', 'À noter', 'Une information courte, visible en haut du gestionnaire.', '{"format": "bandeau", "position": "haut", "bg": "#0B1122", "bg2": "#16275C", "fg": "#FFFFFF", "accent": "#2BC4EC", "logo": "221", "v": 6}', true),
('Grande annonce 221', 'Annonces', 'Un message de 221 Digital', 'Bonjour {{boutique}}, prenez une minute pour lire ce message.', '{"format": "grand", "position": "centre", "bg": "#0B1122", "bg2": "#1B3A9C", "fg": "#FFFFFF", "accent": "#2BC4EC", "logo": "221", "police": "titre", "titre": "grand", "v": 6}', true),
('Annonce en deux colonnes', 'Annonces', 'Le programme du mois', 'Bonjour {{boutique}}, retrouvez les dates à retenir et préparez vos prochaines actions.', '{"format": "grand", "position": "centre", "bg": "#F4F7FF", "fg": "#0E1526", "accent": "#4B5BE6", "art": "calendrier", "place": "cote", "logo": "", "v": 6}', true),
('Message sobre', 'Minimaliste', 'Un mot pour vous', 'Bonjour {{boutique}}, ce message ne demande aucune action de votre part.', '{"format": "compact", "position": "droite", "bg": "#FFFFFF", "fg": "#0E1526", "accent": "#0E1526", "radius": 12, "logo": "", "v": 6}', true),
('Filet de couleur', 'Minimaliste', 'Information', 'Votre espace a été mis à jour. Vos données n’ont pas changé.', '{"format": "compact", "position": "droite", "bg": "#FFFFFF", "fg": "#0E1526", "accent": "#0C9A6B", "radius": 8, "bord": "fil", "logo": "", "v": 6}', true),
('Page blanche', 'Minimaliste', 'Une seule chose à retenir', 'Écrivez ici votre message essentiel, sans rien autour.', '{"format": "grand", "position": "centre", "bg": "#FFFFFF", "fg": "#0E1526", "accent": "#0E1526", "radius": 2, "align": "center", "police": "titre", "titre": "grand", "logo": "", "v": 6}', true),
('Invitation', 'Élégant', 'Vous êtes invité', 'Cher client, nous serions heureux de vous compter parmi nous.', '{"format": "grand", "position": "centre", "bg": "#FBF7EF", "fg": "#2B2418", "accent": "#A9822F", "radius": 6, "align": "center", "police": "classique", "bord": "double", "titre": "grand", "logo": "", "v": 6}', true),
('Nuit et or', 'Élégant', 'Avec nos remerciements', 'Bonjour {{boutique}}, merci pour votre confiance tout au long de l’année.', '{"format": "grand", "position": "centre", "bg": "#14110B", "bg2": "#2A2213", "fg": "#F6EBD2", "accent": "#D4AF61", "radius": 10, "align": "center", "police": "classique", "bord": "cadre", "logo": "", "v": 6}', true),
('Rappel d’échéance', 'Tarifs', 'Votre abonnement arrive à échéance', 'Bonjour {{boutique}}, votre abonnement de {{montant}} arrive à échéance le {{echeance}}. Merci de prévoir son renouvellement.', '{"format": "standard", "position": "droite", "bg": "#FFF8EC", "fg": "#3D2A08", "accent": "#D9731A", "art": "calendrier", "place": "icone", "logo": "", "v": 6}', true),
('Échéance avec compteur', 'Compte à rebours', 'Il reste peu de temps', 'Bonjour {{boutique}}, votre abonnement se termine le {{echeance}}.', '{"format": "standard", "position": "centre", "bg": "#FFFFFF", "fg": "#0E1526", "accent": "#D9731A", "art": "sablier", "place": "haut", "logo": "", "align": "center", "compte": 1, "cd": "pleins", "cdsrc": "echeance", "v": 6}', true),
('Paiement en retard', 'Tarifs', 'Votre règlement est attendu', 'Votre échéance du {{echeance}} n’est pas encore réglée. Merci de procéder au renouvellement de votre abonnement.', '{"format": "grand", "position": "centre", "bg": "#FFFFFF", "fg": "#0E1526", "accent": "#C22745", "art": "carte", "place": "cote-droit", "logo": "221", "v": 6}', true),
('Nouveaux tarifs', 'Tarifs', 'Nos tarifs évoluent', 'Bonjour {{boutique}}, voici les nouveaux tarifs et leur date d’application.', '{"format": "standard", "position": "centre", "bg": "#EEF1FF", "fg": "#1B2050", "accent": "#4B5BE6", "art": "graphique", "place": "haut", "logo": "", "v": 6}', true),
('Maintenance prévue', 'Maintenance', 'Maintenance programmée', 'Une intervention est prévue. Votre site reste en ligne.', '{"format": "bandeau", "position": "haut", "bg": "#FFE9C7", "fg": "#4F3003", "accent": "#B85C00", "art": "outils", "logo": "", "v": 6}', true),
('Maintenance avec compteur', 'Maintenance', 'Nous revenons très vite', 'Votre gestionnaire est en cours d’amélioration. Merci d’attendre la fin du compteur avant de modifier vos produits.', '{"format": "grand", "position": "plein", "bg": "#0B1122", "bg2": "#12305A", "fg": "#FFFFFF", "accent": "#F2A33A", "art": "outils", "place": "icone", "align": "center", "police": "titre", "titre": "grand", "logo": "", "compte": 1, "cd": "cercles", "cdfin": "masquer", "v": 6}', true),
('Interruption programmée', 'Compte à rebours', 'Interruption dans', 'Enregistrez votre travail avant la fin du compteur.', '{"format": "bandeau", "position": "haut", "bg": "#7A1330", "bg2": "#B52147", "fg": "#FFFFFF", "accent": "#FFD2DC", "logo": "", "compte": 1, "cdfin": "masquer", "v": 6}', true),
('Nouvelle fonction', 'Nouveautés', 'Du nouveau dans votre gestionnaire', 'Découvrez la nouvelle fonction disponible dès maintenant.', '{"format": "standard", "position": "droite", "bg": "#E6FAF4", "fg": "#0B3B32", "accent": "#0C9A6B", "art": "fusee", "place": "haut", "logo": "", "ruban": "Nouveau", "v": 6}', true),
('Lancement', 'Nouveautés', 'C’est en ligne', 'Bonjour {{boutique}}, votre nouvelle page est publiée. Prenez un instant pour la découvrir.', '{"format": "grand", "position": "centre", "bg": "#2B1766", "bg2": "#6D3BE0", "fg": "#FFFFFF", "accent": "#FFC94D", "art": "fusee", "place": "cote", "police": "titre", "titre": "grand", "logo": "", "v": 6}', true),
('Le conseil', 'Nouveautés', 'Le conseil de la semaine', 'Des photos claires sur fond uni aident vos clients à choisir plus vite.', '{"format": "compact", "position": "gauche", "bg": "#FFFBE6", "fg": "#3A3000", "accent": "#C99A00", "art": "idee", "place": "icone", "logo": "", "v": 6}', true),
('Alerte importante', 'Alertes', 'Action nécessaire', 'Bonjour {{boutique}}, un point demande votre attention rapidement.', '{"format": "standard", "position": "centre", "bg": "#FFFFFF", "fg": "#4A0D1B", "accent": "#D32F4C", "art": "alerte", "place": "icone", "bord": "fil", "logo": "", "v": 6}', true),
('Bandeau rouge', 'Alertes', 'Attention', 'Un incident est en cours. Nous vous tenons informé ici.', '{"format": "bandeau", "position": "haut", "bg": "#C22745", "fg": "#FFFFFF", "accent": "#FFFFFF", "art": "alerte", "logo": "", "v": 6}', true),
('Sécurité du compte', 'Alertes', 'Protégez votre accès', 'Ne partagez jamais votre code. 221 Digital ne vous le demandera pas par message.', '{"format": "standard", "position": "centre", "bg": "#0C2A3A", "bg2": "#0E4A5C", "fg": "#FFFFFF", "accent": "#38C6DE", "art": "bouclier", "place": "cote", "logo": "", "v": 6}', true),
('Félicitations', 'Félicitations', 'Bravo {{boutique}} !', 'Votre boutique franchit une belle étape. Merci de votre confiance.', '{"format": "grand", "position": "centre", "bg": "#073B2F", "bg2": "#0F7A5C", "fg": "#FFFFFF", "accent": "#FFD05C", "art": "coupe", "place": "haut", "align": "center", "police": "titre", "logo": "", "v": 6}', true),
('Bienvenue', 'Félicitations', 'Bienvenue chez 221 Digital', 'Bonjour {{boutique}}, votre espace est prêt. Écrivez-nous depuis ce menu dès que vous avez une question.', '{"format": "grand", "position": "centre", "bg": "#FFFFFF", "fg": "#0E1526", "accent": "#2F6BFF", "art": "boutique", "place": "cote-droit", "logo": "221", "v": 6}', true),
('Merci', 'Félicitations', 'Merci', 'Un an ensemble : merci {{proprietaire}} pour votre fidélité.', '{"format": "compact", "position": "droite", "bg": "#FFF0F5", "fg": "#4B1029", "accent": "#E0457B", "art": "coeur", "place": "icone", "logo": "", "v": 6}', true),
('Promotion avec compteur', 'Commercial', 'L’offre se termine bientôt', 'Bonjour {{boutique}}, profitez de cette proposition réservée à nos clients.', '{"format": "grand", "position": "centre", "bg": "#FFE14D", "fg": "#1C1600", "accent": "#1C1600", "art": "cadeau", "place": "cote", "police": "titre", "titre": "grand", "logo": "", "ruban": "Offre", "compte": 1, "cd": "pleins", "cdfin": "masquer", "v": 6}', true),
('Offre signature', 'Commercial', 'Une offre pour votre boutique', 'Bonjour {{boutique}}, découvrez un service choisi pour faire grandir vos ventes.', '{"format": "grand", "position": "droite", "bg": "#121A3A", "bg2": "#3A2380", "fg": "#FFFFFF", "accent": "#A98BFF", "art": "graphique", "place": "fond", "voile": 35, "logo": "221", "v": 6}', true),
('Idée discrète', 'Commercial', 'Une idée pour vous', 'Un service complémentaire peut vous faire gagner du temps.', '{"format": "compact", "position": "gauche", "bg": "#FFFFFF", "fg": "#0E1526", "accent": "#8B5CF6", "art": "livraison", "place": "haut", "logo": "", "v": 6}', true);

do $$ declare t text; f record; begin
  foreach t in array array['cc_actions','cc_usage','cc_images'] loop execute format('alter table public.%I enable row level security', t); execute format('revoke all on public.%I from anon, authenticated, public', t); execute format('grant select, insert, update, delete on public.%I to service_role', t); end loop;
  revoke all on public.cc_shops from anon, authenticated, public; grant select on public.cc_shops to service_role;
  for f in select p.oid::regprocedure sig from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'public' and p.proname in ('cc_project_purge','cc_beat','cc_activity','cc_stats','cc_campaigns') loop
    execute format('revoke all on function %s from public, anon, authenticated', f.sig); execute format('grant execute on function %s to service_role', f.sig); end loop; end $$;
grant usage on all sequences in schema public to service_role;
