# Centre d'administration 221 Digital

- SQL, dans l'ordre : `001_centre.sql` (tables `cc_*`), `002_alertes_communication.sql` (santé détaillée, incidents, e-mails, modèles, verrouillage), `003_taches_serveur.sql` (tâches toutes les 5 minutes, production seulement). Retours arrière : `002_003_annuler.sql` puis `001_centre_annuler.sql`.
- Pages : `/x/<adresse privée>` (propriétaire ; l'adresse est dans `cc_settings`, jamais dans le code), `/boutique` (clients), `/centre/221.js` (module à placer chez les boutiques).
- Variables : `SUPABASE_URL`, `SUPABASE_SECRET_KEY` (ou `SUPABASE_SERVICE_ROLE_KEY`). Préproduction et production ont chacune leur base et leurs clés.
- Première ouverture : `select public.cc_first_code()` (propriétaire de la base seulement) donne un code à usage unique ; seule son empreinte est conservée, 7 jours.
- Vérification de session par le serveur d'une boutique : `POST /api/centre?c=w/verify` avec `{ "key": "b_…", "session": "…" }` (session lue par `Boutique221.session()`).
- Module : les réussites et échecs des ajouts, modifications et suppressions sont observés sans lire leur contenu. Appels manuels : `Boutique221.signaler('Ajout de produits')`, `Boutique221.succes('Ajout de produits')`.
- Tests : base Postgres et PostgREST locaux, puis `node --test tests/centre.test.js`.
