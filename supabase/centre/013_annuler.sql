-- Annule 013. Les essais enregistrés sont retirés de l'historique.
delete from public.cc_transferts where genre = 'essai';
alter table public.cc_transferts drop constraint if exists cc_transferts_genre_check;
alter table public.cc_transferts add constraint cc_transferts_genre_check check (genre in ('transfert','sauvegarde','restauration','controle','preparation'));
delete from public.cc_migrations where name = '013_essai.sql';
