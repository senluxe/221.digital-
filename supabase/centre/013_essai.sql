-- Essai réel de transfert : un genre d'opération de plus. Aucune donnée modifiée.
alter table public.cc_transferts drop constraint if exists cc_transferts_genre_check;
alter table public.cc_transferts add constraint cc_transferts_genre_check check (genre in ('transfert','sauvegarde','restauration','controle','preparation','essai'));
