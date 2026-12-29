'use strict';
/* Regroupe le serveur et ses essais en un fichier exécutable par la fonction de préproduction. */
const vide = { name: 'vide', setup(b) { b.onResolve({ filter: /^(@vercel\/blob|postgres)$/ }, (a) => ({ path: a.path, namespace: 'vide' })); b.onLoad({ filter: /.*/, namespace: 'vide' }, () => ({ contents: 'module.exports = {}' })); } };
const N = require('module').builtinModules; const node = { name: 'node', setup(b) { b.onResolve({ filter: /.*/ }, (a) => N.includes(a.path) ? { path: 'node:' + a.path, external: true } : undefined); } };
require('esbuild').build({ entryPoints: [__dirname + '/entree.js'], bundle: true, format: 'esm', platform: 'node', minifySyntax: true, loader: { '.sql': 'text' }, plugins: [vide, node], outfile: process.argv[2], banner: { js: "import { Buffer } from 'node:buffer'; import process from 'node:process'; import { createRequire } from 'node:module'; const require = createRequire('file:///essais.js');" } });
