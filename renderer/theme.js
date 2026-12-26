/* Mon IPTV — couleur d'accent (partagée par la fenêtre principale et la fenêtre Scores) */
'use strict';
// Chaque couleur a une version « bouton » lisible avec son texte (contraste suffisant)
const ACCENT_THEMES = {
  '#0A84FF': { fill: '#0066CC', on: '#FFFFFF' },
  '#30D158': { fill: '#30D158', on: '#04210D' },
  '#FF9F0A': { fill: '#FF9F0A', on: '#2B1700' },
  '#BF5AF2': { fill: '#BF5AF2', on: '#1E0629' }
};
function applyAccent(c) {
  if (!ACCENT_THEMES[c]) c = '#0A84FF';
  const t = ACCENT_THEMES[c];
  const r = document.documentElement.style;
  r.setProperty('--accent', c);
  r.setProperty('--accent-fill', t.fill);
  r.setProperty('--on-accent', t.on);
  return c;
}
(function () {
  try { applyAccent(JSON.parse(localStorage.getItem('accent'))); } catch { applyAccent('#0A84FF'); }
})();
