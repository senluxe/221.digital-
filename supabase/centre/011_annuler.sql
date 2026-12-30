-- Retour arrière de la 11e étape : les colonnes peuvent rester, l'ancienne version les ignore. Pour rouvrir une fonction de l'ancien essai : grant execute on function public.nom(arguments) to authenticated;
delete from public.cc_migrations where name = '011_espace_integre.sql';
