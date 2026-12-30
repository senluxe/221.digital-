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
- `007_quotas_rappels.sql` : comptes de services (`cc_accounts`, clés dans le coffre), ressources et mesures (`cc_resources`, `cc_quota_points`), rappels (`cc_reminders`), date de fin et rappels par projet, code d'accès chiffré relisible. Retour arrière : `007_annuler.sql`.
- Tokens et quotas : `lib/centre/quotas.js` lit les API officielles, `lib/centre/limites.js` contient les limites publiées et les calculs communs au serveur et à l'écran. Une mesure absente de l'API reste vide, avec sa raison. Fréquences : Supabase, Neon, Vercel et Resend 15 min, GitHub 30 min, Vercel Blob 12 h (chaque lecture de liste est comptée par Vercel).
- Rappels : `lib/centre/rappels.js`, appelé toutes les 5 minutes par la tâche du serveur. Un rappel n'est envoyé qu'une fois (clé `dedupe`), un jour manqué est rattrapé le lendemain. Un e-mail resté 7 jours en attente n'est plus envoyé.
- Fichiers publics : `scripts/build-centre.js` copie dans `public/` les seuls fichiers mis en ligne. Le code du serveur, le SQL et les sources n'y sont pas. Le gestionnaire d'origine est servi par `api/index.js` (`r=g/…`) et seulement à une session ouverte.
- Logo de la marque : `/api/marque/sombre`, `/api/marque/clair` et `/api/marque/symbole`. L'image vient des réglages du site, sinon des fichiers livrés.
- Fichiers de l'interface : `centre/assets` est construit au déploiement, avec un nom différent à chaque changement. `centre/origine` et `centre/police` contiennent les images et polices sorties des pages.

## Étape 8 : domaines, journée en cours, identifiants des clients

- `008_domaines_projets.sql` : `cc_registrars` (Hostinger et Vercel d'office), `cc_domains`, colonnes `hosting`, `login_name`, `login_key`, `access_mode`, `access_locked`, `access_temp`, `facts` des projets, fonction `cc_jour`. Retour arrière : `008_annuler.sql`.
- `009_passerelle.sql` : `cc_passages`, billets d'ouverture à usage unique (90 secondes) des vrais gestionnaires. La correspondance boutique → gestionnaire est dans `cc_projects.settings.porte` (`type`, `host`) ; `host` doit être un domaine du projet Vercel, en `…-gestion.vercel.app` ou `….gestion.221.digital`. Retour arrière : `009_annuler.sql`.
- `010_messages_annonces.sql` : messages des clients (`category`, `read_at`, `archived_at`, statuts `new`/`read`/`done`), brouillons d'annonces, types `offer` et `promo`, réserve d'adresses d'ouverture (`cc_settings.passerelles`). Chaque adresse de la réserve doit être un domaine du projet Vercel. Retour arrière : `010_annuler.sql`.
- Supprimer un domaine retire seulement sa fiche : le serveur n'a aucun accès en écriture chez un fournisseur.
- Le registre public (RDAP) est lu à l'ajout, sur demande, puis chaque semaine. Un écart est montré, la date déclarée n'est jamais remplacée d'office.
- Codes des clients : chiffres seulement. `access_mode` vaut `centre` (code créé ici), `existant` (la boutique avait déjà son code : il est enregistré tel quel, jamais remplacé) ou `interne`. Un projet `centre` sans code reçoit un code provisoire de la tâche régulière.
- Commandes, ventes et inscriptions : lues dans la base de chaque boutique, en lecture seule, avec la clé du coffre et les tables choisies dans `settings.commerce`.
