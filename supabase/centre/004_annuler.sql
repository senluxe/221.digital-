update public.cc_admins set session_hours = 72 where session_hours > 72;
alter table public.cc_admins drop constraint cc_admins_session_hours_check;
alter table public.cc_admins add constraint cc_admins_session_hours_check check (session_hours between 1 and 72), alter column session_hours set default 12, alter column identifier drop default;
