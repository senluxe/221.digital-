'use strict';
/* Applique les fichiers SQL du centre au déploiement, une seule fois chacun, en une transaction : tout passe, ou rien ne change et le déploiement s'arrête.
   La base visée est celle de l'environnement en cours (préproduction ou production). Sans base reliée, rien n'est fait. */
const fs = require('fs'), path = require('path'), crypto = require('crypto');
const PRE = process.env.CC_PREPROD === '1', PROD = process.env.VERCEL_ENV === 'production' && !PRE;
const FILES = ['001_centre.sql', '002_alertes_communication.sql', '004_connexion_un_code.sql', '005_espace_travail.sql', '006_perfectionnement.sql', '007_quotas_rappels.sql', '008_domaines_projets.sql', '009_passerelle.sql', '010_messages_annonces.sql', '011_espace_integre.sql', ...(PROD ? ['003_taches_serveur.sql'] : []), '012_infrastructure.sql', '013_essai.sql', '014_note_acces.sql', '015_controle.sql', '016_controle_vue.sql'];
(async () => {
  const url = process.env.POSTGRES_URL; if (!process.env.VERCEL || !url) return console.log('Centre : aucune base reliée à cet environnement, étape ignorée.');
  if (PROD && process.env.VERCEL_GIT_COMMIT_REF !== 'main') return console.log('Centre : hors de main, étape ignorée.');
  const u = new URL(url); u.search = ''; const sql = require('postgres')(u.href, { max: 1, ssl: 'require', prepare: false, connect_timeout: 15, onnotice() {} });
  try {
    await sql.begin(async (t) => {
      await t`select pg_advisory_xact_lock(221002)`; await t.unsafe('create table if not exists public.cc_migrations (name text primary key, sha text not null, applied_at timestamptz not null default now()); alter table public.cc_migrations enable row level security; revoke all on public.cc_migrations from anon, authenticated, public;');
      for (const f of FILES) { const s = fs.readFileSync(path.join(__dirname, '..', 'supabase', 'centre', f), 'utf8'), sha = crypto.createHash('sha256').update(s).digest('hex'), [old] = await t`select sha from public.cc_migrations where name = ${f}`; if (old) { console.log('Centre :', f, old.sha === sha ? 'déjà appliqué' : 'déjà appliqué (fichier modifié depuis : ajoutez une nouvelle étape)'); continue; } await t.unsafe(s); await t`insert into public.cc_migrations (name, sha) values (${f}, ${sha})`; console.log('Centre :', f, 'appliqué'); }
    });
  } finally { await sql.end({ timeout: 3 }); }
})().catch((e) => { console.error('Centre : base non modifiée —', String(e.message).slice(0, 300)); process.exit(1); });
