# Centre d'administration 221 Digital

- SQL, dans l'ordre : `001_centre.sql` (tables `cc_*`), `002_alertes_communication.sql` (santé détaillée, incidents, e-mails, modèles, verrouillage), `003_taches_serveur.sql` (tâches toutes les 5 minutes, production seulement), `004_connexion_un_code.sql`, `005_espace_travail.sql` (images de projet, maintenance, sauvegardes, diagnostic). Retours arrière : `005_annuler.sql`, `004_annuler.sql`, `002_003_annuler.sql` puis `001_centre_annuler.sql`.
- Pages : `/admin?=1` (propriétaire, un seul code), `/connexion` et `/boutique` (clients : leur gestionnaire s'ouvre dans la page), `/centre/221.js` (module à placer chez les boutiques).
- Variables : `SUPABASE_URL`, `SUPABASE_SECRET_KEY` (ou `SUPABASE_SERVICE_ROLE_KEY`). Préproduction et production ont chacune leur base et leurs clés.
- Première ouverture : `select public.cc_first_code()` (propriétaire de la base seulement) donne un code à usage unique ; seule son empreinte est conservée, 7 jours.
- Vérification de session par le serveur d'une boutique : `POST /api/centre?c=w/verify` avec `{ "key": "b_…", "session": "…" }` (session lue par `Boutique221.session()`).
- Module : les réussites et échecs des ajouts, modifications et suppressions sont observés. En suivi « détaillé », seuls le nom, le prix, le stock, la catégorie et le statut d'un élément sont relevés, avant et après ; jamais les commandes, les acheteurs, les paiements ou les messages. Appels manuels : `Boutique221.signaler('Ajout de produits')`, `Boutique221.succes('Ajout de produits')`.
- Affichage intégré : le site du client doit envoyer `Content-Security-Policy: frame-ancestors 'self' https://www.221.digital` et ne pas envoyer `X-Frame-Options: DENY`. Sinon, un message propose l'ouverture dans un nouvel onglet.
- Tests : base Postgres et PostgREST locaux, puis `node --test tests/centre.test.js`.
- `006_perfectionnement.sql` : notes (échéance, rappel, archives, versions), corbeille des projets, activité des gestionnaires (`cc_actions`, `cc_usage`), images des messages (`cc_images`), programmation (`rule`), modèles, statistiques plus rapides. Retour arrière : `006_annuler.sql` (à lancer à la main, l'ancien code doit être remis en même temps).
- Gestionnaire 221 Digital natif : `api/gestion.js` et `lib/centre/gestion221.js`. Il lit et écrit le même contenu que `/gestionnaire` (Vercel Blob) ; aucune copie n'existe en base.
- Règles de programmation : `lib/centre/rythme.js`, le même fichier sert au serveur et à l'aperçu.
- Activité : `Boutique221.activite({ type: 'modification', objet: 'produits', element: 'Montre', avant: { prix: 1000 }, apres: { prix: 1500 } })` permet à un gestionnaire de déclarer une action lui-même.
- Fichiers de l'interface : `centre/assets` est construit au déploiement, avec un nom différent à chaque changement. `centre/origine` et `centre/police` contiennent les images et polices sorties des pages.
