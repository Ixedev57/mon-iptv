/* Mon IPTV — interface */
'use strict';

const $ = (id) => document.getElementById(id);
const el = (tag, cls, text) => {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text != null) e.textContent = text;
  return e;
};
const store = {
  get(k, d) { try { const v = localStorage.getItem(k); return v == null ? d : JSON.parse(v); } catch { return d; } },
  set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch {} }
};

const S = {
  creds: null, base: '', account: null,
  liveCats: [], live: [], liveCat: 'all', ch: null,
  vodCats: null, seriesCats: null,
  mode: 'live', vodCat: null, vodItems: [], vodShown: 0,
  q: '', favs: new Set(store.get('favs', []))
};

const ACCENTS = Object.keys(ACCENT_THEMES);
function setAccent(c) {
  c = applyAccent(c);
  store.set('accent', c);
  document.querySelectorAll('.swatch').forEach((s) => s.classList.toggle('on', s.dataset.c === c));
}

/* ---------- API Xtream ---------- */
function normalizeServer(s) {
  s = (s || '').trim();
  if (!/^https?:\/\//i.test(s)) s = 'http://' + s;
  s = s.replace(/\/(player_api|get|panel_api|xmltv)\.php.*$/i, '').replace(/\/+$/, '');
  return s;
}
function apiUrl(action, params = {}) {
  const u = new URL(S.base + '/player_api.php');
  u.searchParams.set('username', S.creds.username);
  u.searchParams.set('password', S.creds.password);
  if (action) u.searchParams.set('action', action);
  for (const [k, v] of Object.entries(params)) u.searchParams.set(k, v);
  return u.toString();
}
async function xapi(action, params) {
  try { const r = await xapiRaw(action, params); serverOk('api'); return r; }
  catch (err) { serverFail('api', err.message); throw err; }
}
async function xapiRaw(action, params) {
  const r = await window.iptv.get(apiUrl(action, params));
  if (!r.ok) throw new Error(r.error);
  return r.data;
}
const enc = (s) => encodeURIComponent(s);
const streamUrl = (kind, id, ext) => `${S.base}/${kind}/${enc(S.creds.username)}/${enc(S.creds.password)}/${id}.${ext}`;

/* ---------- Écrans ---------- */
function show(screen) {
  $('login-screen').hidden = screen !== 'login';
  $('loading-screen').hidden = screen !== 'loading';
  $('app-screen').hidden = screen !== 'app';
}
function loginError(msg) {
  const e = $('login-error');
  e.textContent = msg; e.hidden = !msg;
}

/* ---------- Écran de chargement ---------- */
function step(id, state, info) {
  const li = $(id);
  li.className = 'step' + (state ? ' ' + state : '');
  if (info != null) li.querySelector('.step-info').textContent = info;
}
function loadBar(pct) {
  const bar = $('load-bar').parentElement;
  bar.classList.toggle('indeterminate', pct == null);
  $('load-bar').style.width = pct == null ? '' : Math.round(pct) + '%';
}
const mb = (n) => (n / 1048576).toFixed(n > 10485760 ? 0 : 1).replace('.', ',') + ' Mo';
window.iptv.onGuideProgress(({ read, total }) => {
  if ($('loading-screen').hidden) return;
  step('step-guide', 'active', total ? mb(read) + ' / ' + mb(total) : mb(read));
  loadBar(total ? 66 + (read / total) * 34 : null);
});

async function connect(creds, remember) {
  S.creds = { server: normalizeServer(creds.server), username: creds.username.trim(), password: creds.password };
  S.base = S.creds.server;
  ['step-connect', 'step-channels', 'step-guide'].forEach((id) => step(id, '', ''));
  $('loading-text').textContent = ''; $('loading-skip').hidden = true;
  show('loading');
  step('step-connect', 'active'); loadBar(5);
  let info;
  try {
    info = await xapi(null);
  } catch (err) {
    return fail(err.message + '. Vérifie l\u2019adresse du serveur (avec le port, par ex. :8080).');
  }
  const ui = info && info.user_info;
  if (!ui || String(ui.auth) !== '1') return fail('Identifiant ou mot de passe refusé par le serveur.');
  if (ui.status && ui.status !== 'Active') return fail('Abonnement non actif (statut : ' + ui.status + ').');
  S.account = ui;
  if (remember) await window.iptv.saveCreds(S.creds); else if (remember === false) await window.iptv.clearCreds();
  step('step-connect', 'done'); loadBar(20);

  step('step-channels', 'active');
  try {
    const [cats, streams] = await Promise.all([xapi('get_live_categories'), xapi('get_live_streams')]);
    S.liveCats = Array.isArray(cats) ? cats : [];
    S.live = Array.isArray(streams) ? streams : [];
  } catch (err) {
    return fail('Connecté, mais impossible de charger les chaînes : ' + err.message);
  }
  step('step-channels', 'done', S.live.length.toLocaleString('fr-FR') + ' chaînes'); loadBar(66);

  // Le guide TV : instantané s'il est déjà sur le PC (moins de 12 h), sinon on le télécharge
  step('step-guide', 'active'); loadBar(null);
  const skipTimer = setTimeout(() => {
    $('loading-skip').hidden = false;
    $('loading-text').textContent = 'Le guide TV de ton fournisseur est gros : la première fois, ça peut prendre une minute.';
  }, 8000);
  await Promise.race([
    loadSportGuide(false),
    new Promise((resolve) => { $('loading-skip').onclick = resolve; })
  ]);
  clearTimeout(skipTimer);
  step('step-guide', G.error ? 'failed' : 'done', G.error ? 'plus tard' : (G.loading ? 'en cours' : G.events.length + ' matchs'));
  loadBar(100);
  await new Promise((r) => setTimeout(r, 250));

  fillAccount();
  show('app');
  applyScores();
  if (SC.detached) window.iptv.detachScores();
  renderCats(); renderChannels();
  afterConnect();
  return true;

  function fail(msg) {
    $('f-server').value = creds.server; $('f-user').value = creds.username; $('f-pass').value = creds.password;
    loginError(msg); show('login');
    return false;
  }
}

function fillAccount() {
  const a = S.account || {};
  const box = $('acct-info'); box.textContent = '';
  const exp = a.exp_date && Number(a.exp_date) ? new Date(Number(a.exp_date) * 1000).toLocaleDateString('fr-FR') : 'illimité';
  [['Utilisateur', a.username || S.creds.username], ['Expire le', exp], ['Connexions', (a.active_cons ?? '?') + ' / ' + (a.max_connections ?? '?')]]
    .forEach(([k, v]) => { const d = el('div'); d.append(el('span', 'muted', k), el('span', null, String(v))); box.append(d); });
}

/* ---------- Direct ---------- */
function catCount(id) {
  if (id === 'all') return S.live.length;
  if (id === 'fav') return S.live.filter((c) => S.favs.has(String(c.stream_id))).length;
  return S.live.filter((c) => String(c.category_id) === String(id)).length;
}
function renderCats() {
  const list = $('cat-list'); list.textContent = '';
  const cats = [{ id: 'fav', name: 'Favoris' }, { id: 'all', name: 'Toutes les chaînes' }]
    .concat(S.liveCats.map((c) => ({ id: String(c.category_id), name: c.category_name })));
  cats.forEach((c, i) => {
    if (i === 2) list.append(el('div', 'menu-sep'));
    list.append(menuItem(c.name, catCount(c.id), S.liveCat === c.id, () => { S.liveCat = c.id; renderCats(); renderChannels(); $('ch-list').scrollTop = 0; }));
  });
  const cur = cats.find((c) => c.id === S.liveCat);
  $('cat-title').textContent = cur ? cur.name : 'Chaînes';
}
function visibleChannels() {
  const q = S.q.toLowerCase();
  return S.live.filter((c) =>
    (S.liveCat === 'all' || (S.liveCat === 'fav' ? S.favs.has(String(c.stream_id)) : String(c.category_id) === S.liveCat)) &&
    (!q || (c.name || '').toLowerCase().includes(q)));
}
function renderChannels() {
  const list = $('ch-list'); list.textContent = '';
  const items = visibleChannels();
  $('ch-count').textContent = items.length + ' chaîne' + (items.length > 1 ? 's' : '');
  if (!items.length) {
    list.append(el('div', 'empty', S.liveCat === 'fav' && !S.q ? 'Pas encore de favoris : lance une chaîne et clique sur l\u2019étoile.' : 'Aucune chaîne ne correspond.'));
    return;
  }
  const MAX = 400;
  for (const c of items.slice(0, MAX)) {
    const b = el('button', 'ch' + (S.ch && S.ch.stream_id === c.stream_id ? ' on' : ''));
    b.dataset.id = String(c.stream_id);
    const logo = el('span', 'logo-box');
    if (c.stream_icon) {
      const img = new Image(); img.loading = 'lazy'; img.alt = ''; img.src = c.stream_icon;
      img.onerror = () => { img.remove(); logo.textContent = initials(c.name); };
      logo.append(img);
    } else logo.textContent = initials(c.name);
    const nm = el('span', 'nm', c.name);
    b.append(el('span', 'num', c.num != null ? String(c.num) : ''), logo, nm);
    if (S.favs.has(String(c.stream_id))) b.append(starIcon());
    b.title = c.name;
    b.onclick = () => playLive(c);
    b.addEventListener('contextmenu', (e) => chanContextMenu(e, c));
    list.append(b);
  }
  if (items.length > MAX) list.append(el('div', 'empty', 'Et ' + (items.length - MAX) + ' autres : utilise la recherche.'));
}
function initials(n) { return (n || '?').replace(/[^\p{L}\p{N} ]/gu, ' ').trim().split(/\s+/).slice(0, 2).map((w) => w[0]).join('').toUpperCase() || '?'; }
function starIcon() {
  const ns = 'http://www.w3.org/2000/svg';
  const s = document.createElementNS(ns, 'svg'); s.setAttribute('viewBox', '0 0 24 24'); s.setAttribute('class', 'star');
  const p = document.createElementNS(ns, 'path'); p.setAttribute('d', 'M12 3l2.8 5.8 6.2.9-4.5 4.4 1 6.2L12 17.4 6.5 20.3l1-6.2L3 9.7l6.2-.9z');
  s.append(p); return s;
}

/* ---------- Lecture ---------- */
const players = { main: null, modal: null };
const live = { url: null, hlsUrl: null, retries: 0, started: false, codec: '', token: 0, compat: false, compatUrl: null, stage: 'ts', firstCode: null, startTimer: null, lastT: 0, lastProgress: 0, stallFixes: 0, tried: new Set() };
const compatModes = store.get('compatModes', {}); // chaînes déjà passées en mode compatibilité

function stopPlayer(slot) {
  if (slot === 'modal' && typeof trackTick === 'function') trackTick(true); // garde l'endroit où tu t'es arrêté
  const p = players[slot];
  if (p) { try { p.destroy(); } catch {} players[slot] = null; }
  const v = slot === 'main' ? $('video') : $('modal-video');
  v.onerror = null; v.loop = false;
  v.pause(); v.removeAttribute('src'); v.load();
  if (slot === 'main') { if (p) live.stoppedAt = Date.now(); live.token++; clearTimeout(live.startTimer); }
}
function showMsg(slot, text, detail, offerVlc) {
  const msg = slot === 'main' ? $('player-msg') : $('modal-msg');
  msg.textContent = '';
  const box = el('div', 'msg-box');
  box.append(el('div', null, text));
  if (detail) box.append(el('div', 'msg-detail', detail));
  if (offerVlc) {
    const b = el('button', 'btn-secondary', 'Ouvrir dans VLC');
    b.onclick = async () => {
      const r = await window.iptv.openVlc(offerVlc);
      if (!r.ok) box.append(el('div', 'msg-detail', r.error));
    };
    box.append(b);
  }
  msg.append(box); msg.hidden = false;
}
function hideMsg(slot) { (slot === 'main' ? $('player-msg') : $('modal-msg')).hidden = true; }

// Traduit une erreur du lecteur en message compréhensible
function explain(code) {
  if (code === 401 || code === 403) return ['Le serveur refuse cette chaîne (code ' + code + ').', 'Elle n\u2019est peut-être pas dans ton abonnement, ou ta connexion est déjà utilisée sur un autre appareil.'];
  if (code === 404) return ['Cette chaîne est hors ligne pour le moment (code 404).', null];
  if (code === 458 || code === 509 || code === 429) return ['Trop de connexions en même temps (code ' + code + ').', 'Ferme le flux sur ton autre appareil et réessaie.'];
  if (code === 'timeout') return ['Cette chaîne ne répond pas : aucune image reçue.', 'Elle est peut-être en panne chez ton fournisseur.'];
  return ['Cette chaîne ne se lit pas dans l\u2019appli.', null];
}

function playUrl(slot, url, opts) {
  // Films et épisodes : on lit d'abord les pistes (langue, sous-titres), voir tracks.js
  if (slot === 'modal' && opts && opts.meta && !/\.m3u8(\?|$)/i.test(url)) return playVod(url, opts);
  return playUrlBasic(slot, url, opts);
}
function playUrlBasic(slot, url, opts) {
  // Lecteur classique avec barre de progression
  opts = opts || {};
  stopPlayer(slot); hideMsg(slot);
  const v = slot === 'main' ? $('video') : $('modal-video');
  if (slot === 'modal') { vodTrack.meta = opts.meta || null; vodTrack.offset = 0; }
  if (opts.start > 0) v.addEventListener('loadedmetadata', () => { try { v.currentTime = opts.start; } catch {} }, { once: true });
  if (/\.m3u8(\?|$)/i.test(url) && window.Hls && Hls.isSupported()) {
    const h = new Hls(); players[slot] = h;
    h.on(Hls.Events.ERROR, (_e, d) => { if (d.fatal) showMsg(slot, 'Impossible de lire ce titre.', null, url); });
    h.loadSource(url); h.attachMedia(v);
  } else {
    v.src = url;
    v.onerror = () => playCompatFile(slot, url, opts.start);
  }
  v.play().catch(() => {});
}

// Film ou épisode illisible : conversion à la volée (sans avance rapide)
async function playCompatFile(slot, url, start) {
  if (slot === 'modal' && VT.probe && VT.url === url) return playFF(start || 0);
  const v = slot === 'main' ? $('video') : $('modal-video');
  v.onerror = null;
  const proxyUrl = await window.iptv.transcodeUrl(url, false, 'full', start > 0 ? Math.floor(start) : 0);
  if (slot === 'modal') vodTrack.offset = start > 0 ? Math.floor(start) : 0; // la conversion démarre à cet endroit
  if (!proxyUrl || !(window.mpegts && mpegts.isSupported())) return showMsg(slot, 'Ce fichier ne se lit pas dans l\u2019appli.', 'VLC le lira sans problème.', url);
  stopPlayer(slot);
  showMsg(slot, 'Format non pris en charge : conversion en cours…', 'Mode compatibilité, l\u2019avance rapide n\u2019est pas disponible.');
  const p = mpegts.createPlayer({ type: 'mpegts', isLive: true, url: proxyUrl }, { enableWorker: false, enableStashBuffer: true, stashInitialSize: 1024 * 1024, liveBufferLatencyChasing: false });
  players[slot] = p;
  p.on(mpegts.Events.ERROR, () => showMsg(slot, 'Ce fichier ne se lit pas, même en mode compatibilité.', 'Essaie avec VLC.', url));
  v.addEventListener('playing', () => hideMsg(slot), { once: true });
  p.attachMediaElement(v); p.load();
  v.play().catch(() => {});
}

/* ---------- Direct : la chaîne passe par 3 essais avant d'abandonner ----------
   1. le flux .ts tel quel          (le plus rapide, le plus fréquent)
   2. le même flux en HLS (.m3u8)   (certains fournisseurs ne servent que ça)
   3. le mode compatibilité         (ffmpeg convertit ce que le lecteur ne sait pas décoder :
                                     HEVC, MPEG-2, son AC3 / E-AC3 / MP2…)            */
const START_TIMEOUT = { ts: 12000, hls: 12000, compat: 25000 };
const startTimeout = () => (live.stage === 'compat' && /^copy/.test(live.compatMode) ? 20000 : START_TIMEOUT[live.stage]);

function armStartTimer(token) {
  clearTimeout(live.startTimer);
  live.startTimer = setTimeout(() => {
    if (token !== live.token || live.started) return;
    nextStage('timeout', '(Détail : aucune image après ' + startTimeout() / 1000 + ' s)');
  }, startTimeout());
}

// Passe à l'essai suivant ; why = code HTTP, 'media' (format illisible), 'timeout' ou 'network'
const LIMIT_CODES = [401, 403, 429, 458, 509];
function nextStage(why, detail) {
  jlog('échec (' + stageName() + ') : ' + why + ' ' + (detail || ''));
  if (typeof why === 'number' && live.firstCode == null) live.firstCode = why;
  stopPlayer('main');
  const token = live.token;
  const later = (fn, ms) => setTimeout(() => token === live.token && fn(), ms || 1500); // laisse le serveur fermer la connexion
  if (why === 'media') {
    if (live.stage === 'compat' && live.compatMode === 'full') return giveUp(null, detail);
    if (live.stage === 'compat' && live.compatMode === 'audio') return later(() => switchCompat(token, detail, 'full'), 300);
    return later(() => switchCompat(token, detail), 300);
  }
  // Méthode retenue d'une fois précédente qui échoue : on repart de zéro
  if (live.fromMemory && !live.started) {
    live.fromMemory = false; live.compat = false; live.stage = 'ts';
    jlog('la méthode retenue ne marche plus, on reprend tous les essais');
    return later(() => startLive(false, true), 2500);
  }
  // Refus du serveur juste après un autre essai : souvent la connexion précédente pas encore libérée
  // (ton fournisseur répond même 404 dans ce cas)
  if ((LIMIT_CODES.includes(why) || why === 404) && !live.limitRetried && live.stage !== 'ts') {
    live.limitRetried = true;
    showMsg('main', 'Le serveur est occupé, nouvel essai…');
    return later(() => startLive(false, true), 4000);
  }
  if (live.stage === 'ts') { live.stage = 'hls'; showMsg('main', 'Recherche d\u2019une autre façon de lire la chaîne…'); return later(() => startLive(false, true)); }
  if (live.stage === 'hls') { showMsg('main', 'Recherche d\u2019une autre façon de lire la chaîne…'); return later(() => switchCompat(token, detail, 'copy')); }
  if (live.stage === 'compat' && live.compatMode === 'copy') { live.limitRetried = false; return later(() => switchCompat(token, detail, 'copy2')); }
  giveUp(live.firstCode || why, detail);
}
function stageName() { return live.stage === 'compat' ? 'compat-' + live.compatMode : live.stage; }
function jlog(t) { try { window.iptv.log((S.ch ? '[' + S.ch.stream_id + ' ' + S.ch.name + '] ' : '') + t); } catch {} }
function giveUp(code, detail) {
  jlog('abandon : ' + code + ' ' + (detail || ''));
  if (code !== 401 && code !== 403) serverFail('stream', 'Dernière chaîne : ' + (S.ch ? S.ch.name : '') + ' (' + code + ')');
  if (autoSwitchOn() && trySibling('ne répond pas')) return;
  const [t, d] = explain(code);
  showMsg('main', t, [d, detail].filter(Boolean).join(' '), live.url);
}

async function switchCompat(token, detail, forceMode) {
  // Vidéo H.264 lisible et seul le son pose problème (AC3, E-AC3, MP2…) : on ne convertit que le son (peu gourmand)
  const mode = forceMode || ((/^avc/i.test(live.codec) || (!live.codec && live.audioIssue)) ? 'audio' : 'full');
  jlog('essai : mode compatibilité ' + mode);
  const proxyUrl = await window.iptv.transcodeUrl(live.url, true, mode);
  if (token !== live.token) return;
  if (!proxyUrl) return giveUp(null, detail);
  live.compat = true; live.compatUrl = proxyUrl; live.stage = 'compat'; live.compatMode = mode;
  if (S.ch) { compatModes[S.ch.stream_id] = mode; store.set('compatModes', compatModes); }
  startLive(false, true);
}

function startLive(isRetry, keepState) {
  stopPlayer('main');
  const token = live.token;
  const v = $('video');
  if (!isRetry && !keepState) { live.started = false; live.codec = ''; live.audioIssue = false; live.stage = live.compat ? 'compat' : 'ts'; live.firstCode = null; }
  if (!isRetry) live.started = false;
  live.lastProgress = Date.now(); live.lastT = 0;
  hideMsg('main');
  $('compat-badge').hidden = !live.compat;
  if (isRetry) showMsg('main', 'Reconnexion…');
  else if (live.stage === 'compat' && /^copy/.test(live.compatMode)) showMsg('main', 'Connexion à la chaîne par un autre chemin…');
  else if (live.stage === 'compat') showMsg('main', 'Mode compatibilité : conversion du flux en cours…', 'Ça prend quelques secondes.');
  jlog((isRetry ? 'reconnexion' : 'essai') + ' : ' + stageName() + ' ' + (live.stage === 'hls' ? live.hlsUrl : live.stage === 'compat' ? live.url : live.url));
  $('compat-badge').textContent = /^copy/.test(live.compatMode) ? 'Autre chemin' : 'Mode compatibilité';
  setPlayIcon(true);
  armStartTimer(token);
  if (live.stage === 'hls' || !(window.mpegts && mpegts.isSupported())) return liveHls(token);

  const p = mpegts.createPlayer({ type: 'mpegts', isLive: true, url: live.stage === 'compat' ? live.compatUrl : live.url }, {
    enableWorker: false,
    enableStashBuffer: true,
    stashInitialSize: 512 * 1024,
    lazyLoad: false,
    liveBufferLatencyChasing: false,   // pas de sauts brusques
    liveSync: true,                    // rattrape le direct en accélérant très légèrement
    liveSyncTargetLatency: 4,
    liveSyncMaxLatency: 10,
    liveSyncPlaybackRate: 1.05,
    autoCleanupSourceBuffer: true,
    autoCleanupMaxBackwardDuration: 60,
    autoCleanupMinBackwardDuration: 30
  });
  players.main = p;
  p.on(mpegts.Events.MEDIA_INFO, (mi) => {
    if (token !== live.token || !mi) return;
    if (mi.videoCodec) live.codec = mi.videoCodec;
    jlog('format reçu : vidéo ' + (mi.videoCodec || '?') + ', son ' + (mi.audioCodec || '?') + (mi.width ? ', ' + mi.width + 'x' + mi.height : ''));
    if (live.stage === 'compat' || !window.MediaSource) return;
    // Format que Chromium ne sait pas décoder : on n'attend pas l'erreur
    const vOk = !mi.videoCodec || MediaSource.isTypeSupported('video/mp4; codecs="' + mi.videoCodec + '"');
    const aOk = !mi.audioCodec || MediaSource.isTypeSupported('audio/mp4; codecs="' + mi.audioCodec + '"');
    if (!aOk && vOk) live.audioIssue = true;
    if (!vOk || !aOk) setTimeout(() => token === live.token && nextStage('media', '(Détail : ' + [mi.videoCodec, mi.audioCodec].filter(Boolean).join(' / ') + ')'), 0);
  });
  p.on(mpegts.Events.ERROR, (type, detail, info) => setTimeout(() => {
    // (différé : détruire le lecteur pendant qu'il signale son erreur le fait planter)
    if (token !== live.token) return;
    if (type === mpegts.ErrorTypes.MEDIA_ERROR && info && /audio\//i.test(info.msg || '')) live.audioIssue = true;
    try { p.destroy(); } catch {} players.main = null;
    // Coupure en cours de lecture : on relance la même chaîne sans rien demander
    if (live.started && live.retries < 5) { live.retries++; return setTimeout(() => token === live.token && startLive(true, true), 1500); }
    if (live.started) return giveUp(null, techDetail(type, detail, info));
    nextStage(type === mpegts.ErrorTypes.MEDIA_ERROR ? 'media' : (info && info.code) || 'network', techDetail(type, detail, info));
  }, 0));
  p.attachMediaElement(v); p.load();
  v.play().catch(() => {});
}
function techDetail(type, detail, info) {
  const parts = [type, detail, info && (info.code || info.msg)].filter((x) => x != null && x !== '');
  return parts.length ? '(Détail : ' + parts.join(' / ') + ')' : '';
}
function liveHls(token) {
  const v = $('video');
  if (!window.Hls || !Hls.isSupported()) return nextStage('media');
  const h = new Hls({ liveSyncDurationCount: 3, liveMaxLatencyDurationCount: 8, maxLiveSyncPlaybackRate: 1.05, manifestLoadingMaxRetry: 1, levelLoadingMaxRetry: 2 });
  players.main = h;
  h.on(Hls.Events.ERROR, (_e, d) => {
    if (!d.fatal || token !== live.token) return;
    setTimeout(() => {
      if (token !== live.token) return;
      try { h.destroy(); } catch {} players.main = null;
      if (live.started && live.retries < 5) { live.retries++; return setTimeout(() => token === live.token && startLive(true, true), 1500); }
      if (live.started) return giveUp(null);
      nextStage(d.type === Hls.ErrorTypes.MEDIA_ERROR ? 'media' : (d.response && d.response.code) || 'network', '(Détail : HLS / ' + d.details + ')');
    }, 0);
  });
  h.loadSource(live.hlsUrl); h.attachMedia(v);
  v.play().catch(() => {});
}

/* ---------- Surveillance des coupures ---------- */
const autoSwitchOn = () => store.get('autoSwitch', false);
// Nom de la chaîne sans la qualité ni le pays : « FR | beIN SPORTS 1 FHD » -> « bein sports 1 »
const QUALITY_RE = /\b(4k|uhd|fhd|full ?hd|hd|sd|hq|lq|hevc|h\.?26[45]|1080[pi]?|720p|576p|50 ?fps|60 ?fps|raw|backup|multi|vip)\b/gi;
function qualityRank(name) {
  const n = (name || '').normalize('NFKD');
  if (/\b(4k|uhd)\b/i.test(n)) return 4;
  if (/\b(fhd|full ?hd|1080)/i.test(n)) return 3;
  if (/\b(hd|720)/i.test(n)) return 2;
  if (/\bsd\b|576/i.test(n)) return 1;
  return 2;
}
function channelKey(c) {
  let n = (c.name || '').normalize('NFKD').replace(/[\u0300-\u036f]/g, '');
  n = n.replace(/^\s*[\[(|]?\s*[A-Z]{2,4}\s*[\])|:\-]+\s*/, '');      // préfixe pays « FR | », « [UK] »
  n = n.replace(/[\[(|]\s*[A-Z]{2,4}\s*[\])|]/g, ' ');                   // « |FR| » au milieu
  n = n.replace(QUALITY_RE, ' ').replace(/[ᴴᴰᶠᵁˢ]+/g, ' ');
  return n.toLowerCase().replace(/[^a-z0-9+]+/g, ' ').trim();
}
function siblings(c) {
  const key = channelKey(c);
  if (!key) return [];
  const cc = typeof countryOf === 'function' ? countryOf(c) : null;
  const cur = qualityRank(c.name);
  return S.live.filter((x) => x.stream_id !== c.stream_id && channelKey(x) === key && (typeof countryOf !== 'function' || countryOf(x) === cc))
    // d'abord la qualité juste en dessous, puis les autres
    .sort((a, b) => {
      const ra = qualityRank(a.name), rb = qualityRank(b.name);
      const sa = ra < cur ? cur - ra : 10 + (ra - cur), sb = rb < cur ? cur - rb : 10 + (rb - cur);
      return sa - sb || (String(a.category_id) === String(c.category_id) ? -1 : 1);
    });
}
function trySibling(reason) {
  const c = S.ch;
  if (!c) return false;
  live.tried.add(c.stream_id);
  const next = siblings(c).find((x) => !live.tried.has(x.stream_id));
  if (!next) return false;
  toast('La chaîne ' + reason + ' : passage sur ' + next.name);
  playLive(next, true);
  return true;
}
let toastTimer;
function toast(text) {
  const t = $('player-toast');
  t.textContent = text; t.hidden = false;
  clearTimeout(toastTimer); toastTimer = setTimeout(() => { t.hidden = true; }, 6000);
}
// Toutes les secondes : l'image avance-t-elle encore ?
setInterval(() => {
  const v = $('video');
  if (!S.ch || S.mode !== 'live' || v.paused || !live.started) return;
  if (v.currentTime > live.lastT + 0.05) { live.lastT = v.currentTime; live.lastProgress = Date.now(); live.stallFixes = 0; return; }
  const stuck = Date.now() - live.lastProgress;
  if (stuck >= 10000 && autoSwitchOn()) { live.lastProgress = Date.now(); if (!trySibling('coupe depuis 10 s')) { live.stallFixes++; startLive(true, true); } return; }
  // Sans l'option : on relance la même chaîne (3 fois au plus)
  if (stuck >= 12000 && live.stallFixes < 3) { live.stallFixes++; live.lastProgress = Date.now(); startLive(true, true); }
}, 1000);

// Commandes du direct (pas de barre de progression)
const vid = $('video');
vid.addEventListener('playing', () => {
  if (!live.started && S.ch) jlog('lecture OK (' + stageName() + ')');
  live.started = true; live.retries = 0; live.limitRetried = false; hideMsg('main'); setPlayIcon(true);
  serverOk('stream');
});
vid.addEventListener('pause', () => setPlayIcon(false));
function setPlayIcon(playing) {
  $('c-play').setAttribute('aria-label', playing ? 'Pause' : 'Lecture');
  $('i-pause').style.display = playing ? '' : 'none';
  $('i-play').style.display = playing ? 'none' : '';
  $('player').classList.toggle('paused', !playing);
}
$('c-play').onclick = () => {
  if (!S.ch) return;
  if (vid.paused) startLive(false); // on revient toujours au direct, pas en différé
  else { stopPlayer('main'); setPlayIcon(false); }
};
const savedVol = store.get('vol', 1);
vid.volume = savedVol; $('c-vol').value = savedVol;
$('c-vol').addEventListener('input', (e) => { vid.volume = Number(e.target.value); vid.muted = vid.volume === 0; store.set('vol', vid.volume); muteIcon(); });
$('c-mute').onclick = () => { vid.muted = !vid.muted; muteIcon(); };
function muteIcon() { $('c-mute').classList.toggle('muted-on', vid.muted || vid.volume === 0); $('c-mute').setAttribute('aria-label', vid.muted ? 'Remettre le son' : 'Couper le son'); }
// Plein écran : avec les scores ouverts, le direct et la colonne Scores passent ensemble en plein écran
function toggleFull() {
  if (document.fullscreenElement) return document.exitFullscreen();
  const withScores = !$('scores-dock').hidden && S.mode === 'live';
  (withScores ? $('main-row') : $('player')).requestFullscreen().catch(() => {});
}
$('c-full').onclick = toggleFull;
vid.addEventListener('dblclick', toggleFull);

function playLive(c, auto) {
  S.ch = c;
  document.querySelectorAll('.ch').forEach((x) => x.classList.toggle('on', x.dataset.id === String(c.stream_id)));
  $('now-name').textContent = c.name;
  updateFavBtn();
  if (!auto) live.tried = new Set();
  live.limitRetried = false;
  jlog('=== chaîne choisie' + (auto ? ' (bascule auto)' : ''));
  live.url = streamUrl('live', c.stream_id, 'ts');
  live.hlsUrl = streamUrl('live', c.stream_id, 'm3u8');
  live.retries = 0; live.stallFixes = 0;
  live.compat = false; live.compatUrl = null;
  const mode = compatModes[c.stream_id];
  live.fromMemory = !!mode;
  if (mode) {
    // Déjà passée en mode compatibilité : on y va directement
    window.iptv.transcodeUrl(live.url, true, mode).then((u) => {
      if (S.ch !== c) return;
      live.codec = ''; live.firstCode = null; live.started = false;
      live.audioIssue = false;
      if (u) { live.compat = true; live.compatUrl = u; live.stage = 'compat'; live.compatMode = mode; } else live.stage = 'ts';
      startLive(false, true);
    });
  } else {
    // Laisse au serveur le temps de fermer le flux précédent (abonnement à 1 écran)
    stopPlayer('main');
    const gap = Date.now() - (live.stoppedAt || 0) < 800 ? 700 : 0;
    const tk = live.token;
    if (gap) setTimeout(() => { if (S.ch === c && live.token === tk) startLive(false); }, gap); else startLive(false);
  }
  loadEpg(c);
}
function updateFavBtn() {
  const b = $('btn-fav'); b.hidden = !S.ch;
  if (!S.ch) return;
  const on = S.favs.has(String(S.ch.stream_id));
  b.classList.toggle('on', on);
  b.setAttribute('aria-label', on ? 'Retirer des favoris' : 'Ajouter aux favoris');
}
$('btn-fav').onclick = () => {
  const id = String(S.ch.stream_id);
  if (S.favs.has(id)) S.favs.delete(id); else S.favs.add(id);
  store.set('favs', [...S.favs]);
  updateFavBtn(); renderCats(); renderChannels();
};

/* ---------- Guide TV ---------- */
function b64(s) {
  try { return new TextDecoder().decode(Uint8Array.from(atob(s), (ch) => ch.charCodeAt(0))); } catch { return s || ''; }
}
const hm = (ts) => new Date(ts * 1000).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' });
let epgToken = 0;
async function loadEpg(c) {
  const t = ++epgToken;
  $('epg-now').textContent = '…'; $('epg-next').textContent = '…';
  $('epg-start').textContent = ''; $('epg-end').textContent = ''; $('epg-pct').style.width = '0'; $('epg-next-time').textContent = '';
  let list = [];
  try {
    const d = await xapi('get_short_epg', { stream_id: c.stream_id, limit: 3 });
    list = (d && d.epg_listings) || [];
  } catch {}
  if (t !== epgToken) return;
  const now = Date.now() / 1000;
  const items = list.map((e) => ({ title: b64(e.title), start: Number(e.start_timestamp), end: Number(e.stop_timestamp) }))
    .filter((e) => e.end > now).sort((a, b) => a.start - b.start);
  const cur = items[0], next = items[1];
  if (!cur) { $('epg-now').textContent = 'Pas de programme disponible'; $('epg-next').textContent = '—'; return; }
  $('epg-now').textContent = cur.title;
  $('epg-start').textContent = hm(cur.start); $('epg-end').textContent = hm(cur.end);
  $('epg-pct').style.width = Math.max(0, Math.min(100, ((now - cur.start) / (cur.end - cur.start)) * 100)) + '%';
  if (next) { $('epg-next').textContent = next.title; $('epg-next-time').textContent = 'À partir de ' + hm(next.start); }
  else $('epg-next').textContent = '—';
}

/* ---------- Films & séries ---------- */
// Menus déroulants (style macOS) : un seul ouvert à la fois
const MENUS = [['cat-btn', 'cat-list'], ['vod-cat-btn', 'vod-cat-menu'], ['grid-sport-btn', 'grid-sport-menu'], ['grid-comp-btn', 'grid-comp-menu']];
function closeMenus(except) {
  for (const [btn, menu] of MENUS) {
    if (menu === except) continue;
    $(menu).hidden = true; $(btn).setAttribute('aria-expanded', 'false');
  }
}
function toggleMenu(btnId, menuId) {
  const open = $(menuId).hidden;
  closeMenus(menuId);
  $(menuId).hidden = !open; $(btnId).setAttribute('aria-expanded', String(open));
  return open;
}
const CHECK_SVG = '<svg class="check-mark" viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>';
function menuItem(label, count, on, onclick) {
  const it = el('button', 'menu-item' + (on ? ' on' : ''));
  it.setAttribute('role', 'menuitemradio'); it.setAttribute('aria-checked', String(!!on));
  it.innerHTML = CHECK_SVG;
  it.append(el('span', 'label', label));
  if (count != null) it.append(el('span', 'count', String(count)));
  it.onclick = () => { closeMenus(); onclick(); };
  return it;
}
async function showVodCatMenu() {
  const kind = S.mode;
  if (!toggleMenu('vod-cat-btn', 'vod-cat-menu')) return;
  const menu = $('vod-cat-menu');
  const key = kind === 'films' ? 'vodCats' : 'seriesCats';
  if (!S[key]) {
    menu.textContent = ''; menu.append(el('div', 'menu-note', 'Chargement…'));
    try { S[key] = await xapi(kind === 'films' ? 'get_vod_categories' : 'get_series_categories'); }
    catch (err) { menu.textContent = ''; menu.append(el('div', 'menu-note', 'Erreur : ' + err.message)); return; }
    if (!Array.isArray(S[key])) S[key] = [];
  }
  menu.textContent = '';
  const allCat = { category_id: 'all', category_name: kind === 'films' ? 'Tous les films' : 'Toutes les séries' };
  menu.append(menuItem(allCat.category_name, null, String(S.vodCat) === 'all', () => openVod(kind, allCat)));
  if (S[key].length) menu.append(el('div', 'menu-sep'));
  for (const c of S[key]) menu.append(menuItem(c.category_name, null, String(S.vodCat) === String(c.category_id), () => openVod(kind, c)));
  if (!S[key].length) menu.append(el('div', 'menu-note', 'Rien de disponible sur ton abonnement.'));
}

function setMode(mode) {
  S.mode = mode;
  $('tab-favs').classList.toggle('active', mode === 'favs');
  $('tab-resume').classList.toggle('active', mode === 'resume');
  $('view-favs').hidden = mode !== 'favs';
  $('view-resume').hidden = mode !== 'resume';
  $('tab-live').classList.toggle('active', mode === 'live');
  $('tab-films').classList.toggle('active', mode === 'films');
  $('tab-series').classList.toggle('active', mode === 'series');
  $('tab-grid').classList.toggle('active', mode === 'grid');
  $('tab-discover').classList.toggle('active', mode === 'discover');
  $('view-discover').hidden = mode !== 'discover';
  $('view-live').hidden = mode !== 'live';
  $('view-vod').hidden = !(mode === 'films' || mode === 'series');
  $('view-grid').hidden = mode !== 'grid';
  $('view-search').hidden = mode !== 'search';
  $('search').placeholder = mode === 'grid' ? 'Rechercher un match, une équipe, une chaîne…' : 'Chaîne, film, série…';
  if (mode !== 'search' && typeof GS !== 'undefined' && $('search').value && mode !== 'grid') { $('search').value = ''; S.q = ''; }
  if (mode !== 'live' && mode !== 'search') stopPlayer('main');
}

async function openVod(kind, cat) {
  setMode(kind);
  S.vodCat = cat.category_id; S.q = ''; $('search').value = '';
  $('vod-kind').textContent = kind === 'films' ? 'Films' : 'Séries';
  $('vod-title').textContent = cat.category_name;
  $('vod-count').textContent = 'Chargement…';
  $('vod-grid').textContent = ''; $('vod-more').hidden = true;
  const params = cat.category_id === 'all' ? {} : { category_id: cat.category_id };
  try {
    const d = await xapi(kind === 'films' ? 'get_vod_streams' : 'get_series', params);
    S.vodItems = Array.isArray(d) ? d : [];
  } catch (err) {
    $('vod-count').textContent = 'Erreur : ' + err.message; return;
  }
  renderVod(true);
}
function vodFiltered() {
  const q = S.q.toLowerCase();
  return q ? S.vodItems.filter((x) => (x.name || '').toLowerCase().includes(q)) : S.vodItems;
}
function renderVod(reset) {
  const grid = $('vod-grid');
  const items = vodFiltered();
  if (reset) { grid.textContent = ''; S.vodShown = 0; }
  $('vod-count').textContent = items.length + ' titre' + (items.length > 1 ? 's' : '');
  if (!items.length) { grid.append(el('div', 'empty', 'Aucun titre.')); $('vod-more').hidden = true; return; }
  const next = items.slice(S.vodShown, S.vodShown + 120);
  for (const x of next) {
    const b = el('button', 'tile');
    const p = el('span', 'poster');
    const src = x.stream_icon || x.cover;
    if (src) { const img = new Image(); img.loading = 'lazy'; img.alt = ''; img.src = src; img.onerror = () => { img.remove(); p.textContent = 'Pas d\u2019affiche'; }; p.append(img); }
    else p.textContent = 'Pas d\u2019affiche';
    const meta = [x.genre, x.releaseDate || x.year, x.rating ? '★ ' + x.rating : ''].filter(Boolean).join(' · ');
    b.append(p, el('span', 't', x.name), el('span', 'm', meta));
    const kind = S.mode === 'films' ? 'films' : 'series';
    decoratePoster(p, kind, x);
    b.onclick = () => (kind === 'films' ? openFilm(x) : openSeries(x));
    b.addEventListener('contextmenu', (e) => vodContextMenu(e, kind, x, () => { p.querySelectorAll('.seen,.prog,.fav-mark').forEach((n) => n.remove()); decoratePoster(p, kind, x); }));
    grid.append(b);
  }
  S.vodShown += next.length;
  $('vod-more').hidden = S.vodShown >= items.length;
}
$('vod-more').onclick = () => renderVod(false);

function openModal(title) {
  $('modal-title').textContent = title;
  $('modal-side').textContent = '';
  $('modal-msg').hidden = true;
  $('modal').hidden = false;
}
function closeModal() { stopPlayer('modal'); VT.token++; VT.probe = null; VT.mode = 'native'; clearSubs(); hideVodBar(); renderTracksBtn(); modalV().controls = true; $('modal').hidden = true; }
$('modal-close').onclick = closeModal;
$('modal').addEventListener('click', (e) => { if (e.target === $('modal')) closeModal(); });

async function openFilm(x, startAt) {
  openModal(x.name);
  const saved = getProgress('m:' + x.stream_id);
  const start = startAt != null ? startAt : (saved && !saved.done && saved.pos > 60 ? saved.pos : 0);
  playUrl('modal', streamUrl('movie', x.stream_id, x.container_extension || 'mp4'), {
    start, meta: { key: 'm:' + x.stream_id, kind: 'movie', id: x.stream_id, ext: x.container_extension || 'mp4', title: x.name, poster: x.stream_icon || '', item: x }
  });
  if (start > 0) toastModal('Reprise à ' + fmtDur(start));
  const side = $('modal-side');
  try {
    const d = await xapi('get_vod_info', { vod_id: x.stream_id });
    const i = (d && d.info) || {};
    setTrackDuration('m:' + x.stream_id, Number(i.duration_secs) || 0);
    const meta = [i.genre, i.releasedate, i.duration].filter(Boolean).join(' · ');
    if (meta) side.append(el('div', 'muted small', meta));
    if (i.plot || i.description) side.append(el('p', null, i.plot || i.description));
  } catch {}
}

async function openSeries(x, autoEp) {
  openModal(x.name);
  stopPlayer('modal');
  $('modal-msg').textContent = 'Choisis un épisode'; $('modal-msg').hidden = false;
  const side = $('modal-side');
  side.append(el('div', 'empty', 'Chargement des épisodes…'));
  let d;
  try { d = await xapi('get_series_info', { series_id: x.series_id }); }
  catch (err) { side.textContent = ''; side.append(el('div', 'empty', 'Erreur : ' + err.message)); return; }
  side.textContent = '';
  const info = (d && d.info) || {};
  if (info.plot) side.append(el('p', null, info.plot));
  const eps = (d && d.episodes) || {};
  const seasons = Object.keys(eps).sort((a, b) => Number(a) - Number(b));
  if (!seasons.length) { side.append(el('div', 'empty', 'Aucun épisode disponible.')); return; }
  const tabs = el('div', 'seasons'); const list = el('div');
  list.style.cssText = 'display:flex;flex-direction:column;gap:4px';
  side.append(tabs, list);
  const showSeason = (s) => {
    tabs.querySelectorAll('.season').forEach((b) => b.classList.toggle('on', b.dataset.s === s));
    list.textContent = '';
    for (const e of eps[s]) {
      const b = el('button', 'ep');
      b.append(el('span', 'k', 'É' + (e.episode_num ?? '')), el('span', null, e.title || 'Épisode ' + e.episode_num));
      const pr = getProgress('e:' + e.id);
      if (pr && pr.done) b.append(el('span', 'seen-dot', '✓ Vu'));
      else if (pr && pr.pos > 60) b.append(el('span', 'seen-dot', fmtDur(pr.pos)));
      b.onclick = () => {
        list.querySelectorAll('.ep.on').forEach((z) => z.classList.remove('on')); b.classList.add('on');
        const p2 = getProgress('e:' + e.id);
        const start = p2 && !p2.done && p2.pos > 60 ? p2.pos : 0;
        playUrl('modal', streamUrl('series', e.id, e.container_extension || 'mp4'), {
          start, meta: { key: 'e:' + e.id, kind: 'episode', id: e.id, ext: e.container_extension || 'mp4', title: x.name, sub: 'S' + s + ' · É' + (e.episode_num ?? '') + (e.title ? ' · ' + e.title : ''), poster: x.cover || '', seriesId: x.series_id, item: x, dur: Number(e.info && e.info.duration_secs) || 0 }
        });
        if (start > 0) toastModal('Reprise à ' + fmtDur(start));
      };
      if (autoEp && String(autoEp) === String(e.id)) setTimeout(() => b.click(), 0);
      list.append(b);
    }
  };
  for (const s of seasons) {
    const b = el('button', 'season', 'Saison ' + s); b.dataset.s = s;
    b.onclick = () => showSeason(s); tabs.append(b);
  }
  // nombre total d'épisodes : sert à savoir si toute la série a été vue
  setSeriesTotal(x.series_id, seasons.reduce((n, s) => n + eps[s].length, 0));
  const autoSeason = autoEp ? seasons.find((s) => eps[s].some((e) => String(e.id) === String(autoEp))) : null;
  showSeason(autoSeason || seasons[0]);
}

/* ---------- Évènements ---------- */
$('tab-grid').onclick = () => { closeMenus(); setMode('grid'); S.q = ''; $('search').value = ''; renderGrid(); };
$('tab-live').onclick = () => { closeMenus(); setMode('live'); S.q = ''; $('search').value = ''; renderChannels(); if (S.ch) playLive(S.ch); };
const ALL_FILMS = { category_id: 'all', category_name: 'Tous les films' };
const ALL_SERIES = { category_id: 'all', category_name: 'Toutes les séries' };
$('tab-films').onclick = () => { closeMenus(); if (S.mode !== 'films') openVod('films', ALL_FILMS); };
$('tab-series').onclick = () => { closeMenus(); if (S.mode !== 'series') openVod('series', ALL_SERIES); };
$('vod-cat-btn').onclick = (e) => { e.stopPropagation(); showVodCatMenu(); };
$('cat-btn').onclick = (e) => { e.stopPropagation(); toggleMenu('cat-btn', 'cat-list'); };
function openSettings(focusTeams) {
  closeMenus();
  $('settings-sheet').hidden = false;
  if (typeof renderTeams === 'function') renderTeams();
  if (focusTeams) { $('teams-title').scrollIntoView({ block: 'start' }); $('team-input').focus(); }
}
function closeSettings() { $('settings-sheet').hidden = true; }
// Interrupteurs des réglages
$('opt-autoswitch').checked = store.get('autoSwitch', false);
$('opt-autoswitch').onchange = (e) => store.set('autoSwitch', e.target.checked);
$('score-delay').value = String(store.get('scoreDelay', 30));
$('score-delay').onchange = (e) => { store.set('scoreDelay', Number(e.target.value)); scoresPanel.applyDelayed(true); };
$('opt-notify').checked = store.get('nextMatch', true);
$('opt-notify').onchange = (e) => { store.set('nextMatch', e.target.checked); if (typeof checkAlerts === 'function') checkAlerts(); };
$('btn-settings').onclick = () => openSettings(false);
$('settings-close').onclick = closeSettings;
$('settings-sheet').addEventListener('click', (e) => { if (e.target === $('settings-sheet')) closeSettings(); });
document.querySelectorAll('.menu').forEach((m) => m.addEventListener('click', (e) => e.stopPropagation()));
document.addEventListener('click', () => closeMenus());
document.addEventListener('keydown', (e) => {
  if (e.key !== 'Escape') return;
  closeMenus();
  if (!$('modal').hidden) closeModal();
  if (!$('settings-sheet').hidden) closeSettings();
});

let searchTimer;
$('search').addEventListener('input', (e) => {
  clearTimeout(searchTimer);
  // Partout sauf le Programme sport : recherche dans les chaînes, films et séries à la fois (search.js)
  searchTimer = setTimeout(() => { if (S.mode === 'grid') { S.q = e.target.value.trim(); renderGrid(); } else globalSearch(e.target.value); }, 200);
});

$('btn-logout').onclick = async () => {
  closeMenus(); closeSettings(); stopPlayer('main');
  scoresPanel.stop();
  if (SC.detached) { window.iptv.dockScores(); }
  await window.iptv.clearCreds();
  S.creds = null;
  S.ch = null; S.vodCats = null; S.seriesCats = null; setMode('live');
  $('f-pass').value = ''; loginError('');
  show('login');
};

$('login-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  loginError('');
  const btn = $('login-btn'); btn.disabled = true;
  await connect({ server: $('f-server').value, username: $('f-user').value, password: $('f-pass').value }, $('f-remember').checked);
  btn.disabled = false;
});

/* ---------- Scores ---------- */
const SC = { open: store.get('scoresOpen', false), side: store.get('scoresSide', 'right'), detached: store.get('scoresDetached', false) };
const scoresPanel = new ScoresPanel($('scores-dock'), {
  mode: 'docked',
  onSide: (side) => { SC.side = side; store.set('scoresSide', side); applyScores(); },
  onDetach: () => { SC.detached = true; store.set('scoresDetached', true); window.iptv.detachScores(); applyScores(); },
  onClose: () => { SC.open = false; store.set('scoresOpen', false); applyScores(); }
});
function applyScores() {
  const docked = SC.open && !SC.detached;
  $('c-scores').classList.toggle('on', docked);
  $('c-scores').setAttribute('aria-pressed', String(docked));
  $('c-side').hidden = !docked;
  $('scores-dock').hidden = !docked;
  $('main-row').classList.toggle('scores-left', SC.side === 'left');
  scoresPanel.setSide(SC.side);
  const on = SC.open || SC.detached;
  $('btn-scores').classList.toggle('active', on);
  $('btn-scores').setAttribute('aria-pressed', String(on));
  if (docked) scoresPanel.start(); else scoresPanel.stop();
}
// Boutons de la barre du lecteur : afficher les scores, et les mettre à gauche ou à droite
$('c-scores').onclick = () => {
  if (SC.detached) { window.iptv.dockScores(); return; }
  SC.open = !SC.open; store.set('scoresOpen', SC.open); applyScores();
};
$('c-side').onclick = () => { SC.side = SC.side === 'left' ? 'right' : 'left'; store.set('scoresSide', SC.side); applyScores(); };
$('btn-scores').onclick = () => {
  if (SC.detached) return window.iptv.detachScores(); // ramène la fenêtre au premier plan
  SC.open = !SC.open; store.set('scoresOpen', SC.open); applyScores();
};
window.iptv.onScoresDocked(() => {
  if (!SC.detached) return;
  SC.detached = false; SC.open = true;
  store.set('scoresDetached', false); store.set('scoresOpen', true);
  applyScores();
});

/* ---------- Démarrage ---------- */
(async function start() {
  const sw = $('swatches');
  for (const c of ACCENTS) {
    const b = el('button', 'swatch'); b.dataset.c = c; b.style.background = c; b.setAttribute('aria-label', 'Couleur ' + c);
    b.onclick = () => setAccent(c); sw.append(b);
  }
  setAccent(store.get('accent', ACCENTS[0]));
  const saved = await window.iptv.loadCreds();
  if (saved && saved.server && saved.username && saved.password) await connect(saved, true);
  else show('login');
})();
