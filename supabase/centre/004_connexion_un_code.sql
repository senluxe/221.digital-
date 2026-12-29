-- Connexion par un seul code et session durable (réglable de 1 à 90 jours).
alter table public.cc_admins drop constraint cc_admins_session_hours_check;
alter table public.cc_admins add constraint cc_admins_session_hours_check check (session_hours between 1 and 2160), alter column session_hours set default 720, alter column identifier set default 'administrateur';
delete from public.cc_settings where key = 'gate';
