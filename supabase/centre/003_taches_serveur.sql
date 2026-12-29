-- Tâches exécutées sans navigateur : toutes les 5 minutes, la base appelle le serveur ; un veilleur indépendant alerte si le serveur ne répond plus.
create extension if not exists pg_cron;
create extension if not exists pg_net with schema extensions;
create or replace function public.cc_cron_ok(p_key text) returns boolean language sql stable security definer set search_path = '' as $$
  select length(coalesce(p_key, '')) = 64 and exists (select 1 from vault.decrypted_secrets where name = 'cc:cron' and decrypted_secret = p_key) $$;
create or replace function public.cc_call_tick() returns void language plpgsql security definer set search_path = '' as $$
declare k text; u text; begin select decrypted_secret into k from vault.decrypted_secrets where name = 'cc:cron'; select value->>'url' into u from public.cc_settings where key = 'platform';
  if k is null or u is null then return; end if;
  perform net.http_post(url := u || '/api/centre?c=cron', body := '{}'::jsonb, headers := jsonb_build_object('Content-Type', 'application/json', 'X-Tache', k), timeout_milliseconds := 58000); end $$;
create or replace function public.cc_watchdog() returns void language plpgsql security definer set search_path = '' as $$
declare l timestamptz; r jsonb; k text; m jsonb; t record; e uuid; q bigint; msg text; begin
  update public.cc_emails x set status = case when h.status_code between 200 and 299 then 'sent' else 'failed' end, provider_id = case when h.status_code between 200 and 299 then h.content::jsonb->>'id' end, error = case when h.status_code between 200 and 299 then '' else 'Fournisseur : ' || coalesce(h.status_code::text, h.error_msg) end
    from net._http_response h where x.provider_id = 'base:' || h.id;
  select max(ended_at) into l from public.cc_runs where ok; if l is null or l > now() - interval '16 minutes' then return; end if;
  msg := 'Le serveur central n''a pas terminé ses contrôles depuis le ' || to_char(l at time zone 'Africa/Dakar', 'DD/MM/YYYY à HH24:MI');
  r := public.cc_incident_open(null, 'server', 'central', 'Serveur central', msg, 'critical'); if not (r->>'new')::boolean then return; end if;
  insert into public.cc_notifications (kind, severity, title, body, incident_id, dedupe) values ('incident', 'critical', '221 Digital — Serveur central — Intervention nécessaire', msg, (r->>'id')::uuid, 'inc:' || (r->>'id')) on conflict do nothing;
  select value into m from public.cc_settings where key = 'mail'; if m->>'vault' is null then return; end if; select decrypted_secret into k from vault.decrypted_secrets where id = (m->>'vault')::uuid; if k is null then return; end if;
  for t in select email from public.cc_recipients where active loop
    insert into public.cc_emails (recipient, kind, severity, subject, body, incident_id, dedupe, status, attempts, sent_at) values (t.email, 'incident', 'critical', '[Critique] 221 Digital — Serveur central ne répond plus', msg || E'\n\nIntervention nécessaire.', (r->>'id')::uuid, 'inc:' || (r->>'id') || ':' || t.email, 'sent', 1, now()) on conflict do nothing returning id into e;
    if e is not null then q := net.http_post(url := 'https://api.resend.com/emails', body := jsonb_build_object('from', m->>'from', 'to', jsonb_build_array(t.email), 'subject', '[Critique] 221 Digital — Serveur central ne répond plus', 'text', msg || E'\n\nIntervention nécessaire.'), headers := jsonb_build_object('Content-Type', 'application/json', 'Authorization', 'Bearer ' || k, 'Idempotency-Key', e::text)); update public.cc_emails set provider_id = 'base:' || q where id = e; end if;
  end loop; end $$;
revoke all on function public.cc_cron_ok(text), public.cc_call_tick(), public.cc_watchdog() from public, anon, authenticated; grant execute on function public.cc_cron_ok(text) to service_role;
do $$ begin if not exists (select 1 from vault.secrets where name = 'cc:cron') then perform vault.create_secret(encode(extensions.gen_random_bytes(32), 'hex'), 'cc:cron', '221 Digital — tâches'); end if; end $$;
insert into public.cc_settings (key, value) values ('platform', '{"url":"https://www.221.digital"}') on conflict (key) do nothing;
select cron.schedule('centre-taches', '*/5 * * * *', 'select public.cc_call_tick()');
select cron.schedule('centre-veilleur', '3-59/5 * * * *', 'select public.cc_watchdog()');
