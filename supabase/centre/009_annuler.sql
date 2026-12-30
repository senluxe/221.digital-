-- Annule 009. Aucune donnée durable : les billets expirent en 90 secondes.
drop table if exists public.cc_passages;
delete from public.cc_migrations where name = '009_passerelle.sql';
