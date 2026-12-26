/* Mon IPTV — progression des films/séries, Reprendre, Favoris, menu clic droit,
   choix des équipes, visite de l'appli et voyant du serveur */
'use strict';

/* ================= Progression des films et épisodes ================= */
const PROG = store.get('progress', {});            // 'm:ID' (film) ou 'e:ID' (épisode)
const SERIES_TOTAL = store.get('seriesTotal', {}); // nombre d'épisodes par série
const DONE_RATIO = 0.92;                           // vu à 92 % = considéré comme fini

function getProgress(k) { return PROG[k] || null; }
function saveProgress() {
  const keys = Object.keys(PROG);
  if (keys.length > 400) keys.sort((a, b) => PROG[a].at - PROG[b].at).slice(0, keys.length - 400).forEach((k) => delete PROG[k]);
  store.set('progress', PROG);
  updateResumeCount();
}
function setSeriesTotal(id, n) { if (n) { SERIES_TOTAL[id] = n; store.set('seriesTotal', SERIES_TOTAL); } }
function fmtDur(s) {
  s = Math.max(0, Math.floor(s));
  const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60);
  return h ? h + ' h ' + String(m).padStart(2, '0') : m + ' min';
}
function minimalItem(meta) {
  const x = meta.item || {};
  return meta.kind === 'movie'
    ? { stream_id: x.stream_id, name: x.name, stream_icon: x.stream_icon, container_extension: x.container_extension }
    : { series_id: x.series_id, name: x.name, cover: x.cover };
}

// Suivi de la lecture dans la fenêtre film / série
const vodTrack = { meta: null, offset: 0, lastSave: 0 };
function trackTick(force) {
  const v = $('modal-video'), m = vodTrack.meta;
  if (!m || !(v.currentTime > 0)) return;
  const pos = vodTrack.offset + v.currentTime;
  const dur = isFinite(v.duration) && v.duration > 0 && !vodTrack.offset ? v.duration : (m.dur || 0);
  const prev = PROG[m.key] || {};
  const done = prev.done || (dur > 0 && pos / dur >= DONE_RATIO);
  PROG[m.key] = { kind: m.kind, id: m.id, ext: m.ext, title: m.title, sub: m.sub || '', poster: m.poster || '', seriesId: m.seriesId || null, item: minimalItem(m), pos, dur, at: Date.now(), done, hidden: false };
  if (force || Date.now() - vodTrack.lastSave > 5000) { vodTrack.lastSave = Date.now(); saveProgress(); }
}
function setTrackDuration(key, secs) { if (vodTrack.meta && vodTrack.meta.key === key && secs > 0) vodTrack.meta.dur = secs; }
(function () {
  const v = $('modal-video');
  v.addEventListener('timeupdate', () => trackTick(false));
  v.addEventListener('pause', () => trackTick(true));
  v.addEventListener('ended', () => {
    const m = vodTrack.meta;
    if (m && PROG[m.key]) { PROG[m.key].done = true; saveProgress(); }
  });
})();
let modalToastTimer;
function toastModal(text) {
  let t = document.getElementById('modal-toast');
  if (!t) { t = el('div', 'player-toast'); t.id = 'modal-toast'; document.querySelector('.modal-player').append(t); }
  t.textContent = text; t.hidden = false;
  clearTimeout(modalToastTimer); modalToastTimer = setTimeout(() => { t.hidden = true; }, 4000);
}

function seriesState(id) {
  const eps = Object.values(PROG).filter((p) => p.kind === 'episode' && String(p.seriesId) === String(id));
  const done = eps.filter((p) => p.done).length;
  return { done, total: SERIES_TOTAL[id] || 0, started: eps.length > 0 };
}

const CHECK_SMALL = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>';
const STAR_SMALL = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3.5l2.6 5.4 5.9.8-4.3 4.1 1 5.8L12 16.9l-5.2 2.7 1-5.8-4.3-4.1 5.9-.8z"/></svg>';
// Ajoute sur l'affiche : « Vu », la barre de progression, l'étoile des favoris
function decoratePoster(p, kind, x) {
  if (kind === 'films') {
    const pr = PROG['m:' + x.stream_id];
    if (pr && pr.done) { const s = el('span', 'seen'); s.innerHTML = CHECK_SMALL; s.append('Vu'); p.append(s); }
    else if (pr && pr.dur && pr.pos > 60) { const b = el('span', 'prog'); const f = el('span'); f.style.width = Math.min(100, (pr.pos / pr.dur) * 100) + '%'; b.append(f); p.append(b); }
  } else {
    const st = seriesState(x.series_id);
    if (st.total && st.done >= st.total) { const s = el('span', 'seen'); s.innerHTML = CHECK_SMALL; s.append('Vu'); p.append(s); }
    else if (st.started && st.total) { const b = el('span', 'prog'); const f = el('span'); f.style.width = Math.max(4, (st.done / st.total) * 100) + '%'; b.append(f); p.append(b); }
  }
  if (isFavVod(kind, x)) { const f = el('span', 'fav-mark'); f.innerHTML = STAR_SMALL; p.append(f); }
}

/* ================= Favoris (chaînes, films, séries) ================= */
const FAV_VOD = { films: store.get('favFilms', {}), series: store.get('favSeries', {}) };
const vodId = (kind, x) => String(kind === 'films' ? x.stream_id : x.series_id);
function isFavVod(kind, x) { return !!FAV_VOD[kind][vodId(kind, x)]; }
function toggleFavVod(kind, x) {
  const id = vodId(kind, x);
  if (FAV_VOD[kind][id]) delete FAV_VOD[kind][id];
  else FAV_VOD[kind][id] = kind === 'films'
    ? { stream_id: x.stream_id, name: x.name, stream_icon: x.stream_icon, container_extension: x.container_extension, rating: x.rating, genre: x.genre }
    : { series_id: x.series_id, name: x.name, cover: x.cover, genre: x.genre, releaseDate: x.releaseDate };
  store.set(kind === 'films' ? 'favFilms' : 'favSeries', FAV_VOD[kind]);
}
function toggleFavChannel(c) {
  const id = String(c.stream_id);
  if (S.favs.has(id)) S.favs.delete(id); else S.favs.add(id);
  store.set('favs', [...S.favs]);
  if (typeof updateFavBtn === 'function') updateFavBtn();
  renderCats(); renderChannels();
  if (S.mode === 'favs') renderFavs();
}

/* ================= Menu clic droit ================= */
function showCtx(e, items) {
  e.preventDefault(); e.stopPropagation();
  const m = $('ctx-menu'); m.textContent = '';
  for (const it of items) {
    if (it === '-') { m.append(el('div', 'menu-sep')); continue; }
    const b = el('button', 'menu-item');
    b.setAttribute('role', 'menuitem');
    b.append(el('span', 'label', it.label));
    b.onclick = () => { hideCtx(); it.action(); };
    m.append(b);
  }
  m.hidden = false;
  const r = m.getBoundingClientRect();
  m.style.left = Math.min(e.clientX, innerWidth - r.width - 8) + 'px';
  m.style.top = Math.min(e.clientY, innerHeight - r.height - 8) + 'px';
  m.querySelector('.menu-item')?.focus();
}
function hideCtx() { $('ctx-menu').hidden = true; }
document.addEventListener('click', hideCtx);
document.addEventListener('keydown', (e) => { if (e.key === 'Escape') hideCtx(); });
window.addEventListener('blur', hideCtx);
document.addEventListener('scroll', hideCtx, true);

function chanContextMenu(e, c) {
  const fav = S.favs.has(String(c.stream_id));
  showCtx(e, [
    { label: '▶︎  Regarder ' + c.name, action: () => { if (S.mode !== 'live') $('tab-live').click(); setTimeout(() => playLive(c), 0); } },
    '-',
    { label: fav ? '☆  Retirer des favoris' : '★  Ajouter aux favoris', action: () => toggleFavChannel(c) }
  ]);
}
function vodContextMenu(e, kind, x, refresh) {
  const fav = isFavVod(kind, x);
  const items = [
    { label: fav ? '☆  Retirer des favoris' : '★  Ajouter aux favoris', action: () => { toggleFavVod(kind, x); refresh && refresh(); if (S.mode === 'favs') renderFavs(); } }
  ];
  if (kind === 'films') {
    const k = 'm:' + x.stream_id, pr = PROG[k];
    items.push(pr && pr.done
      ? { label: 'Marquer comme non vu', action: () => { delete PROG[k]; saveProgress(); refresh && refresh(); } }
      : { label: 'Marquer comme vu', action: () => { PROG[k] = { ...(pr || {}), kind: 'movie', id: x.stream_id, title: x.name, poster: x.stream_icon || '', item: { stream_id: x.stream_id, name: x.name, stream_icon: x.stream_icon, container_extension: x.container_extension }, pos: (pr && pr.pos) || 0, dur: (pr && pr.dur) || 0, at: Date.now(), done: true }; saveProgress(); refresh && refresh(); } });
    if (pr && !pr.done && pr.pos > 60) items.push({ label: 'Retirer de « Reprendre la lecture »', action: () => { pr.hidden = true; saveProgress(); refresh && refresh(); } });
  }
  showCtx(e, items);
}

/* ================= Page « Reprendre la lecture » ================= */
function resumeList() {
  const items = Object.entries(PROG).filter(([, p]) => !p.done && !p.hidden && p.pos > 60).sort((a, b) => b[1].at - a[1].at);
  // une seule entrée par série : le dernier épisode regardé
  const seen = new Set(), out = [];
  for (const [k, p] of items) {
    const key = p.kind === 'episode' ? 's:' + p.seriesId : k;
    if (seen.has(key)) continue;
    seen.add(key); out.push([k, p]);
  }
  return out;
}
function updateResumeCount() {
  const n = resumeList().length;
  const c = $('resume-count');
  c.hidden = !n; c.textContent = String(n);
}
function renderResume() {
  const grid = $('resume-grid'); grid.textContent = '';
  const q = (S.q || '').toLowerCase();
  const list = resumeList().filter(([, p]) => !q || (p.title + ' ' + p.sub).toLowerCase().includes(q));
  if (!list.length) { grid.append(el('div', 'empty', 'Rien à reprendre pour l\u2019instant. Les films et épisodes commencés apparaîtront ici.')); return; }
  for (const [k, p] of list) {
    const b = el('button', 'resume-card');
    const th = el('span', 'resume-thumb');
    if (p.poster) { const i = new Image(); i.alt = ''; i.src = p.poster; i.onerror = () => { i.remove(); th.textContent = p.kind === 'movie' ? 'Film' : 'Série'; }; th.append(i); }
    else th.textContent = p.kind === 'movie' ? 'Film' : 'Série';
    const info = el('span', 'resume-info');
    info.append(el('span', 'resume-title', p.title), el('span', 'resume-sub', (p.sub ? p.sub + ' · ' : '') + 'arrêté à ' + fmtDur(p.pos) + (p.dur ? ' sur ' + fmtDur(p.dur) : '')));
    if (p.dur) { const bar = el('span', 'resume-bar'); const f = el('span'); f.style.width = Math.min(100, (p.pos / p.dur) * 100) + '%'; bar.append(f); info.append(bar); }
    const play = el('span', 'resume-play'); play.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8 5.5v13l10.5-6.5z"/></svg>';
    b.append(th, info, play);
    b.title = 'Reprendre à ' + fmtDur(p.pos);
    b.onclick = () => (p.kind === 'movie' ? openFilm(p.item, p.pos) : openSeries(p.item, p.id));
    b.addEventListener('contextmenu', (e) => showCtx(e, [
      { label: '▶︎  Reprendre à ' + fmtDur(p.pos), action: () => b.click() },
      { label: 'Recommencer depuis le début', action: () => (p.kind === 'movie' ? openFilm(p.item, 0) : (PROG[k].pos = 0, openSeries(p.item, p.id))) },
      '-',
      { label: 'Retirer de « Reprendre la lecture »', action: () => { PROG[k].hidden = true; saveProgress(); renderResume(); } }
    ]));
    grid.append(b);
  }
}

/* ================= Page « Favoris » ================= */
let favTab = store.get('favTab', 'chans');
function renderFavs() {
  document.querySelectorAll('#fav-tabs button').forEach((b) => { b.classList.toggle('on', b.dataset.k === favTab); b.setAttribute('aria-selected', String(b.dataset.k === favTab)); });
  const box = $('fav-content'); box.textContent = '';
  const q = (S.q || '').toLowerCase();
  if (favTab === 'chans') {
    const chans = S.live.filter((c) => S.favs.has(String(c.stream_id)) && (!q || (c.name || '').toLowerCase().includes(q)));
    if (!chans.length) { box.append(el('div', 'empty', 'Aucune chaîne en favori. Dans « En direct », fais un clic droit sur une chaîne → « Ajouter aux favoris ».')); return; }
    const list = el('div', 'fav-chans');
    for (const c of chans) {
      const b = el('button', 'ch');
      const logo = el('span', 'logo-box');
      if (c.stream_icon) { const i = new Image(); i.alt = ''; i.loading = 'lazy'; i.src = c.stream_icon; i.onerror = () => { i.remove(); logo.textContent = initials(c.name); }; logo.append(i); } else logo.textContent = initials(c.name);
      b.append(el('span', 'num', c.num != null ? String(c.num) : ''), logo, el('span', 'nm', c.name));
      b.onclick = () => { $('tab-live').click(); setTimeout(() => playLive(c), 0); };
      b.addEventListener('contextmenu', (e) => chanContextMenu(e, c));
      list.append(b);
    }
    box.append(list);
    return;
  }
  const kind = favTab;
  const items = Object.values(FAV_VOD[kind]).filter((x) => !q || (x.name || '').toLowerCase().includes(q));
  if (!items.length) { box.append(el('div', 'empty', 'Aucun ' + (kind === 'films' ? 'film' : 'série') + ' en favori. Fais un clic droit sur une affiche → « Ajouter aux favoris ».')); return; }
  const grid = el('div', 'poster-grid');
  for (const x of items) {
    const b = el('button', 'tile'); const p = el('span', 'poster');
    const src = x.stream_icon || x.cover;
    if (src) { const i = new Image(); i.alt = ''; i.loading = 'lazy'; i.src = src; i.onerror = () => { i.remove(); p.textContent = 'Pas d\u2019affiche'; }; p.append(i); } else p.textContent = 'Pas d\u2019affiche';
    decoratePoster(p, kind, x);
    b.append(p, el('span', 't', x.name), el('span', 'm', [x.genre, x.releaseDate, x.rating ? '★ ' + x.rating : ''].filter(Boolean).join(' · ')));
    b.onclick = () => (kind === 'films' ? openFilm(x) : openSeries(x));
    b.addEventListener('contextmenu', (e) => vodContextMenu(e, kind, x, renderFavs));
    grid.append(b);
  }
  box.append(grid);
}
document.querySelectorAll('#fav-tabs button').forEach((b) => { b.onclick = () => { favTab = b.dataset.k; store.set('favTab', favTab); renderFavs(); }; });
$('tab-favs').onclick = () => { closeMenus(); setMode('favs'); S.q = ''; $('search').value = ''; renderFavs(); };
$('tab-resume').onclick = () => { closeMenus(); setMode('resume'); S.q = ''; $('search').value = ''; renderResume(); };
$('search').addEventListener('input', () => setTimeout(() => { if (S.mode === 'favs') renderFavs(); else if (S.mode === 'resume') renderResume(); }, 160));
// Les badges « Vu » se mettent à jour quand on ferme la fenêtre d'un film
$('modal-close').addEventListener('click', () => setTimeout(() => { if (S.mode === 'films' || S.mode === 'series') renderVod(true); if (S.mode === 'resume') renderResume(); if (S.mode === 'favs') renderFavs(); }, 50));

/* ================= Choix des équipes ================= */
const TP_SPORTS = [
  { id: 'foot', label: 'Foot', leagues: [
    { name: 'Ligue 1', path: 'soccer/fra.1' }, { name: 'Premier League', path: 'soccer/eng.1' }, { name: 'LaLiga', path: 'soccer/esp.1' },
    { name: 'Serie A', path: 'soccer/ita.1' }, { name: 'Bundesliga', path: 'soccer/ger.1' }, { name: 'Ligue 2', path: 'soccer/fra.2' },
    { name: 'Sélections', list: ['France', 'Brésil', 'Argentine', 'Espagne', 'Angleterre', 'Allemagne', 'Portugal', 'Italie', 'Pays-Bas', 'Belgique', 'Maroc', 'Algérie', 'Sénégal', 'Croatie', 'États-Unis'] }
  ] },
  { id: 'basket', label: 'Basket', leagues: [{ name: 'NBA', path: 'basketball/nba' }, { name: 'Betclic Élite', list: ['ASVEL', 'Monaco', 'Paris Basketball', 'Strasbourg', 'Dijon', 'Bourg-en-Bresse', 'Le Mans', 'Cholet', 'Nanterre', 'Limoges'] }] },
  { id: 'tennis', label: 'Tennis', leagues: [{ name: 'ATP', list: ['Sinner', 'Alcaraz', 'Djokovic', 'Zverev', 'Fritz', 'Medvedev', 'Ruud', 'Fils', 'Humbert', 'Mpetshi Perricard', 'Monfils'] }, { name: 'WTA', list: ['Sabalenka', 'Swiatek', 'Gauff', 'Rybakina', 'Pegula', 'Paolini', 'Andreeva', 'Garcia'] }] },
  { id: 'hockey', label: 'Hockey', leagues: [{ name: 'NHL', path: 'hockey/nhl' }] },
  { id: 'nfl', label: 'NFL', leagues: [{ name: 'NFL', path: 'football/nfl' }] },
  { id: 'rugby', label: 'Rugby', leagues: [
    { name: 'Top 14', list: ['Stade Toulousain', 'La Rochelle', 'Toulon', 'Bordeaux-Bègles', 'Racing 92', 'Stade Français', 'Clermont', 'Castres', 'Montpellier', 'Pau', 'Bayonne', 'Lyon', 'Perpignan', 'Vannes'] },
    { name: 'Sélections', list: ['France', 'Irlande', 'Angleterre', 'Écosse', 'Pays de Galles', 'Italie', 'Nouvelle-Zélande', 'Afrique du Sud', 'Australie', 'Argentine'] }
  ] }
];
const TP = { sport: 'foot', league: 0, q: '', chosen: new Map(), cache: new Map(), first: false };

async function tpTeams(lg) {
  if (lg.list) return lg.list.map((n) => ({ name: n, aliases: [n] }));
  if (TP.cache.has(lg.path)) return TP.cache.get(lg.path);
  const r = await window.iptv.get(SCORE_BASE + lg.path + '/teams');
  const raw = (r.ok && r.data && r.data.sports && r.data.sports[0] && r.data.sports[0].leagues && r.data.sports[0].leagues[0] && r.data.sports[0].leagues[0].teams) || [];
  const teams = raw.map((t) => t.team || t).filter((t) => t && t.displayName).map((t) => ({
    name: t.shortDisplayName || t.displayName,
    aliases: [t.displayName, t.shortDisplayName, t.nickname].filter(Boolean),
    logo: (t.logos && t.logos[0] && t.logos[0].href) || ''
  })).sort((a, b) => a.name.localeCompare(b.name, 'fr'));
  if (teams.length) TP.cache.set(lg.path, teams);
  return teams;
}
function openTeamPicker(first) {
  TP.first = !!first; TP.q = ''; $('tp-q').value = '';
  TP.chosen = new Map(G.teams.map((t) => [norm(t.name), { name: t.name, aliases: t.aliases }]));
  $('teams-sheet').hidden = false;
  $('tp-later').textContent = first ? 'Plus tard' : 'Annuler';
  renderTeamPicker();
}
async function renderTeamPicker() {
  const sport = TP_SPORTS.find((s) => s.id === TP.sport);
  const sp = $('tp-sports'); sp.textContent = '';
  for (const s of TP_SPORTS) {
    const b = el('button', s.id === TP.sport ? 'on' : '', s.label);
    b.setAttribute('role', 'tab'); b.setAttribute('aria-selected', String(s.id === TP.sport));
    b.onclick = () => { TP.sport = s.id; TP.league = 0; TP.q = ''; $('tp-q').value = ''; renderTeamPicker(); };
    sp.append(b);
  }
  const lgBox = $('tp-leagues'); lgBox.textContent = '';
  sport.leagues.forEach((lg, i) => {
    const b = el('button', 'tp-league' + (!TP.q && i === TP.league ? ' on' : ''), lg.name);
    b.setAttribute('aria-pressed', String(!TP.q && i === TP.league));
    b.onclick = () => { TP.league = i; TP.q = ''; $('tp-q').value = ''; renderTeamPicker(); };
    lgBox.append(b);
  });
  const grid = $('tp-grid');
  grid.textContent = ''; grid.append(el('div', 'empty', 'Chargement des équipes…'));
  let teams;
  if (TP.q) {
    // la recherche fouille tous les championnats du sport choisi
    const all = await Promise.all(sport.leagues.map(tpTeams));
    const seen = new Set();
    teams = all.flat().filter((t) => { const k = norm(t.name); if (seen.has(k)) return false; seen.add(k); return norm(t.aliases.join(' ') + ' ' + t.name).includes(norm(TP.q)); });
  } else teams = await tpTeams(sport.leagues[TP.league]);
  grid.textContent = '';
  if (!teams.length) grid.append(el('div', 'empty', TP.q ? 'Aucune équipe trouvée. Tu pourras l\u2019ajouter à la main dans les Réglages.' : 'Liste indisponible pour le moment (pas de connexion ?).'));
  for (const t of teams) {
    const key = norm(t.name), on = TP.chosen.has(key);
    const b = el('button', 'tp-team' + (on ? ' on' : ''));
    b.setAttribute('aria-pressed', String(on));
    const badge = el('span', 'tp-badge');
    if (t.logo) { const i = new Image(); i.alt = ''; i.loading = 'lazy'; i.src = t.logo; i.onerror = () => { i.remove(); badge.textContent = initials(t.name); }; badge.append(i); } else badge.textContent = initials(t.name);
    const chk = el('span', 'tp-check'); chk.innerHTML = CHECK_SMALL;
    b.append(badge, el('span', 'tp-name', t.name), chk);
    b.onclick = () => { if (TP.chosen.has(key)) TP.chosen.delete(key); else TP.chosen.set(key, { name: t.name, aliases: t.aliases }); renderTeamPicker(); };
    grid.append(b);
  }
  const ch = $('tp-chosen'); ch.textContent = '';
  if (!TP.chosen.size) ch.append(el('span', 'tertiary-text', 'Aucune équipe choisie pour l\u2019instant'));
  for (const [k, t] of TP.chosen) {
    const c = el('span', 'team-chip'); c.append(el('span', null, t.name));
    const x = el('button', 'team-x', '×'); x.setAttribute('aria-label', 'Retirer ' + t.name);
    x.onclick = () => { TP.chosen.delete(k); renderTeamPicker(); };
    c.append(x); ch.append(c);
  }
  $('tp-ok').textContent = TP.chosen.size ? 'OK (' + TP.chosen.size + ')' : 'OK';
}
let tpTimer;
$('tp-q').addEventListener('input', (e) => { clearTimeout(tpTimer); tpTimer = setTimeout(() => { TP.q = e.target.value.trim(); renderTeamPicker(); }, 200); });
function closeTeamPicker() {
  $('teams-sheet').hidden = true;
  if (TP.first) { store.set('onboarded', true); TP.first = false; maybeSuggestTour(); }
}
$('tp-later').onclick = closeTeamPicker;
$('tp-ok').onclick = () => {
  G.teams = [...TP.chosen.values()].map((t) => {
    const al = new Set(aliasesFor(t.name));
    (t.aliases || []).forEach((a) => aliasesFor(a).forEach((x) => al.add(x)));
    return { name: t.name, aliases: [...al] };
  });
  saveTeams();
  closeTeamPicker();
};
$('open-team-picker').onclick = () => { $('settings-sheet').hidden = true; openTeamPicker(false); };

/* ================= Visite de l'appli (bouton ?) ================= */
const TOUR = [
  { icon: '<rect x="3" y="5" width="18" height="12" rx="2.5"/><path d="M8 21h8M12 17v4"/>', title: 'Regarder le direct', points: [
    'Choisis la catégorie dans le menu au-dessus des chaînes, puis clique sur une chaîne.',
    'Barre du lecteur (au survol) : pause, son, <kbd>🏆</kbd> scores à côté, <kbd>⇄</kbd> gauche/droite, plein écran (ou double-clic).',
    'Si une chaîne ne passe pas, l\u2019appli essaie toute seule d\u2019autres façons de la lire.'] },
  { icon: '<rect x="3.5" y="4.5" width="17" height="16" rx="2.5"/><path d="M3.5 9.5h17M8 2.5v4M16 2.5v4"/>', title: 'Programme sport', points: [
    'Tous les matchs trouvés dans ton guide TV, avec les chaînes qui les diffusent.',
    'Choisis le jour, puis le sport et le championnat. Clique sur une chaîne pour regarder.',
    '<kbd>★ Mes équipes</kbd> n\u2019affiche que leurs matchs ; une alerte arrive 1 h avant.'] },
  { icon: '<path d="M8 21h8M12 17v4M7 4h10v5a5 5 0 01-10 0zM7 6H4v2a3 3 0 003 3M17 6h3v2a3 3 0 01-3 3"/>', title: 'Scores en direct', points: [
    'Foot, basket, tennis, hockey. Clique sur un match pour voir les buteurs ou les meilleurs joueurs.',
    'L\u2019épingle garde un match en haut (onglet Favoris). La colonne peut se détacher dans sa propre fenêtre.',
    'Les scores sont retardés de 30 s pour ne pas te gâcher un but (réglable).'] },
  { icon: '<rect x="3.5" y="3.5" width="17" height="17" rx="2.5"/><path d="M7.5 3.5v17M16.5 3.5v17"/>', title: 'Films, séries et favoris', points: [
    '<kbd>Découvrir</kbd> : 5 questions sur ton envie, 5 idées de films ou séries.',
    'Bouton <kbd>Langue · Sous-titres</kbd> en haut à droite de la vidéo : VF, VO, sous-titres.',
    'Un badge <kbd>✓ Vu</kbd> apparaît sur ce que tu as fini.',
    '<kbd>Reprendre</kbd> (à gauche) te ramène là où tu t\u2019étais arrêté.',
    'Clic droit sur une chaîne, un film ou une série : ajouter ou retirer des <kbd>Favoris</kbd>.'] },
  { icon: '<circle cx="12" cy="12" r="3"/><path d="M12 2v3M12 19v3M2 12h3M19 12h3"/>', title: 'Réglages et voyant', points: [
    'Réglages (en bas à gauche) : ton pays, tes équipes, la qualité automatique, les alertes.',
    'Le voyant à côté devient <kbd style="color:#FF453A">rouge</kbd> si ton serveur IPTV ne répond plus (panne ou maintenance).',
    'Ce tutoriel reste disponible avec le bouton <kbd>?</kbd>.'] }
];
let tourIdx = 0;
function openTour() { tourIdx = 0; $('tour-hint').hidden = true; store.set('tourSeen', true); $('help-sheet').hidden = false; renderTour(); }
function renderTour() {
  const s = TOUR[tourIdx];
  const box = $('help-slide'); box.textContent = '';
  const art = el('div', 'help-art'); art.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true">' + s.icon + '</svg>';
  const ul = el('ul'); s.points.forEach((p) => { const li = el('li'); const sp = el('span'); sp.innerHTML = p; li.append(sp); ul.append(li); });
  box.append(art, el('h3', null, (tourIdx + 1) + '. ' + s.title), ul);
  const dots = $('help-dots'); dots.textContent = '';
  TOUR.forEach((_, i) => dots.append(el('span', i === tourIdx ? 'on' : '')));
  $('help-prev').style.visibility = tourIdx ? 'visible' : 'hidden';
  $('help-next').textContent = tourIdx === TOUR.length - 1 ? 'C\u2019est parti' : 'Suivant';
}
$('help-next').onclick = () => { if (tourIdx < TOUR.length - 1) { tourIdx++; renderTour(); } else $('help-sheet').hidden = true; };
$('help-prev').onclick = () => { if (tourIdx) { tourIdx--; renderTour(); } };
$('help-close').onclick = () => { $('help-sheet').hidden = true; };
$('btn-help').onclick = openTour;
$('replay-tour').onclick = () => { $('settings-sheet').hidden = true; openTour(); };
$('tour-yes').onclick = openTour;
$('tour-no').onclick = () => { $('tour-hint').hidden = true; store.set('tourSeen', true); };
function maybeSuggestTour() { if (!store.get('tourSeen', false)) $('tour-hint').hidden = false; }
document.addEventListener('keydown', (e) => {
  if (e.key !== 'Escape') return;
  if (!$('help-sheet').hidden) $('help-sheet').hidden = true;
  if (!$('teams-sheet').hidden) closeTeamPicker();
});

/* Après la connexion : choix des équipes la première fois, puis proposition de visite */
function afterConnect() {
  updateResumeCount();
  if (!store.get('onboarded', false)) openTeamPicker(true);
  else maybeSuggestTour();
}

/* ================= Voyant du serveur IPTV ================= */
const HEALTH = { apiDown: false, streamFails: 0, lastMsg: '' };
function renderHealth() {
  const box = $('server-state');
  const down = HEALTH.apiDown || HEALTH.streamFails >= 2;
  box.classList.toggle('down', down);
  $('status-text').textContent = HEALTH.apiDown ? 'Serveur injoignable' : HEALTH.streamFails >= 2 ? 'Le serveur n\u2019envoie plus d\u2019image' : 'Serveur connecté';
  box.title = down ? 'Ton serveur IPTV a un problème (panne ou maintenance). ' + (HEALTH.lastMsg || '') : 'Ton serveur IPTV répond normalement.';
}
function serverOk(src) {
  if (src === 'api') HEALTH.apiDown = false;
  if (src === 'stream') HEALTH.streamFails = 0;
  renderHealth();
}
function serverFail(src, msg) {
  HEALTH.lastMsg = msg || '';
  if (src === 'api') HEALTH.apiDown = true;
  if (src === 'stream') HEALTH.streamFails++;
  renderHealth();
}
// Vérification toutes les 90 secondes
setInterval(async () => {
  if (!S.creds) return;
  try { await xapiRaw(null); serverOk('api'); } catch (err) { serverFail('api', err.message); }
}, 90000);
