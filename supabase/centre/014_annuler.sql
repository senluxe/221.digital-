-- Annule 014 : la note spéciale et la copie chiffrée du code sont retirées. Le code d'accès lui-même ne change pas.
drop trigger if exists cc_note_speciale on public.cc_notes; drop function if exists public.cc_note_speciale();
delete from public.cc_notes where special = 'acces'; delete from vault.secrets where id in (select code_vault from public.cc_admins);
alter table public.cc_notes drop column if exists special; alter table public.cc_admins drop column if exists code_vault, drop column if exists code_at;
delete from public.cc_settings where key = 'note_acces'; delete from public.cc_migrations where name = '014_note_acces.sql';
