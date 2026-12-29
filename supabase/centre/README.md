# Centre d'administration 221 Digital

- `001_centre.sql` : tables `cc_*`, additives. `001_centre_annuler.sql` : retour arrière (efface les données du module).
- Pages : `/centre-221` (propriétaire), `/boutique` (clients), `/centre/221.js` (module à placer chez les boutiques).
- Variables : `SUPABASE_URL`, `SUPABASE_SECRET_KEY` (ou `SUPABASE_SERVICE_ROLE_KEY`) ; `CRON_SECRET` facultatif pour `/api/centre?c=cron`.
- Création du compte propriétaire : uniquement hors production, à la première ouverture de `/centre-221`.
- Vérification de session par le serveur d'une boutique : `POST /api/centre?c=w/verify` avec `{ "key": "b_…", "session": "…" }` (session lue par `Boutique221.session()`).
- Tests : base Postgres et PostgREST locaux, puis `node --test tests/centre.test.js`.
