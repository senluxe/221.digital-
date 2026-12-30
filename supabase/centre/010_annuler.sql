-- Retour arrière de la 10e étape. Aucun message n'est effacé ; « lu » redevient « en cours », les nouveaux types d'annonce deviennent « nouveauté ».
alter table public.cc_requests drop constraint if exists cc_requests_status_check, drop constraint if exists cc_requests_category_check;
update public.cc_requests set status = 'progress' where status = 'read';
alter table public.cc_requests add constraint cc_requests_status_check check (status in ('new','progress','done'));
update public.cc_messages set kind = 'news' where kind in ('offer','promo'); update public.cc_messages set active = false where brouillon;
alter table public.cc_messages drop constraint if exists cc_messages_kind_check; alter table public.cc_messages add constraint cc_messages_kind_check check (kind in ('info','payment','alert','maintenance','news'));
delete from public.cc_migrations where name = '010_messages_annonces.sql';
