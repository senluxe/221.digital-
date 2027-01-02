-- Une seule note spéciale : elle affiche le code réel de l'administration, lu dans le coffre chiffré au moment de la consultation.
alter table public.cc_admins add column if not exists code_vault uuid, add column if not exists code_at timestamptz;
alter table public.cc_notes add column if not exists special text check (special in ('acces'));
create unique index if not exists cc_notes_special_key on public.cc_notes (special) where special is not null;
insert into public.cc_notes(title, body, category, pinned, special) select 'Code d’accès du gestionnaire', '', 'Technique', true, 'acces' where not exists (select 1 from public.cc_notes where special = 'acces');
-- Elle ne peut ni recevoir de contenu, ni être supprimée, ni changer de nature, même par erreur : le code n'y est donc jamais recopié.
create or replace function public.cc_note_speciale() returns trigger language plpgsql set search_path = '' as $$
begin
  if tg_op = 'DELETE' then if old.special is not null then raise exception 'Cette note ne peut pas être supprimée.'; end if; return old; end if;
  if tg_op = 'UPDATE' and old.special is not null then new.special := old.special; end if;
  if new.special is not null then new.title := 'Code d’accès du gestionnaire'; new.body := ''; new.deleted_at := null; new.archived_at := null; new.project_id := null; new.remind_at := null; new.due_at := null; new.done := false; end if;
  return new;
end $$;
drop trigger if exists cc_note_speciale on public.cc_notes;
create trigger cc_note_speciale before insert or update or delete on public.cc_notes for each row execute function public.cc_note_speciale();
