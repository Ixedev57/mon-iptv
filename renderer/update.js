/* Mon IPTV — mise à jour en un clic : bouton en bas à gauche quand une nouvelle version est publiée */
'use strict';
const UPD = { state: 'idle', info: null, current: '', error: '' };

function renderUpdate() {
  const b = $('btn-update'), lab = $('upd-label');
  const row = $('upd-status'), act = $('upd-action');
  if (UPD.current) $('upd-version').textContent = 'Version ' + UPD.current;
  const s = UPD.state, v = UPD.info && UPD.info.version;
  b.hidden = !['available', 'downloading', 'ready', 'error-dl'].includes(s);
  b.classList.toggle('busy', s === 'downloading');
  b.classList.toggle('ready', s === 'ready');
  lab.textContent = s === 'available' ? 'Mise à jour ' + v : s === 'downloading' ? 'Téléchargement ' + (UPD.pct || 0) + ' %' : s === 'ready' ? 'Redémarrer pour installer' : s === 'error-dl' ? 'Réessayer la mise à jour' : '';
  b.style.setProperty('--p', (s === 'downloading' ? UPD.pct || 0 : 0) + '%');
  row.textContent = {
    idle: '', checking: 'Recherche…', uptodate: 'Tu as la dernière version.',
    available: 'Version ' + v + ' disponible' + (UPD.info && UPD.info.size ? ' (' + (UPD.info.size / 1048576).toFixed(1).replace('.', ',') + ' Mo)' : '') + '.',
    full: 'Version ' + v + ' disponible : celle-ci doit être téléchargée en entier.',
    downloading: 'Téléchargement… ' + (UPD.pct || 0) + ' %', ready: 'Prête : redémarre l\u2019appli pour l\u2019installer.',
    error: 'Impossible de vérifier : ' + UPD.error, 'error-dl': 'Échec du téléchargement : ' + UPD.error
  }[s] || '';
  act.textContent = s === 'available' || s === 'error-dl' ? 'Installer' : s === 'ready' ? 'Redémarrer' : s === 'full' ? 'Ouvrir la page' : 'Rechercher';
  act.disabled = s === 'checking' || s === 'downloading';
  if (UPD.info && UPD.info.notes && (s === 'available' || s === 'ready')) { $('upd-notes').textContent = UPD.info.notes; $('upd-notes').hidden = false; } else $('upd-notes').hidden = true;
}
async function checkUpdate(manual) {
  if (UPD.state === 'downloading' || UPD.state === 'ready') return;
  if (manual) { UPD.state = 'checking'; renderUpdate(); }
  const r = await window.iptv.updateCheck().catch((e) => ({ ok: false, error: e.message }));
  UPD.current = r.current || UPD.current;
  if (!r.ok) { UPD.error = r.error || '?'; UPD.state = manual ? 'error' : 'idle'; }
  else if (!r.update) UPD.state = manual ? 'uptodate' : 'idle';
  else { UPD.info = r.update; UPD.state = r.update.full ? 'full' : 'available'; }
  renderUpdate();
}
async function updateAction() {
  if (UPD.state === 'available' || UPD.state === 'error-dl') {
    UPD.state = 'downloading'; UPD.pct = 0; renderUpdate();
    const r = await window.iptv.updateDownload().catch((e) => ({ ok: false, error: e.message }));
    if (r.ok) UPD.state = 'ready'; else { UPD.state = 'error-dl'; UPD.error = r.error || '?'; }
    renderUpdate();
  } else if (UPD.state === 'ready') {
    $('upd-label').textContent = 'Redémarrage…';
    window.iptv.updateInstall();
  } else if (UPD.state === 'full') window.iptv.updatePage();
  else checkUpdate(true);
}
window.iptv.onUpdateProgress((p) => { UPD.pct = p; renderUpdate(); });
$('btn-update').onclick = updateAction;
$('upd-action').onclick = updateAction;
setTimeout(() => checkUpdate(false), 8000);
setInterval(() => checkUpdate(false), 6 * 3600e3);
renderUpdate();
