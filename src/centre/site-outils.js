/* Prépare le schéma et la résolution des images avant le vrai rendu des sections du site */
import SCH from '../../schema.js';
window.Schema221 = SCH; window.Store221 = window.Store221 || { resolve: (r) => !r ? '' : r[0] === '@' ? '/centre/origine/' + r.slice(1) + '.webp' : r };
export default SCH;
