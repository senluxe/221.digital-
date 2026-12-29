'use strict';
/* Construit l'administration centrale et l'espace boutique dans centre/assets. */
const { buildSync } = require('esbuild'), fs = require('fs');
fs.rmSync('centre/assets', { recursive: true, force: true });
buildSync({ entryPoints: ['src/centre/app.jsx', 'src/centre/boutique.jsx'], bundle: true, splitting: true, minify: true, format: 'esm', target: ['es2022'], outdir: 'centre/assets', jsx: 'automatic', define: { 'process.env.NODE_ENV': '"production"' }, legalComments: 'none' });
buildSync({ entryPoints: ['src/centre/module.js'], bundle: true, minify: true, format: 'iife', target: ['es2020', 'chrome105', 'safari16'], outfile: 'centre/221.js', legalComments: 'none' });
fs.copyFileSync('src/centre/centre.css', 'centre/assets/centre.css');
for (const f of fs.readdirSync('centre/assets')) console.log(f, Math.round(fs.statSync('centre/assets/' + f).size / 1024) + ' Ko');
