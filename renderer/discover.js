/* Mon IPTV — Découvrir : 5 questions sur ton envie du moment, 5 idées de films ou de séries
   pris dans ton abonnement. Tes goûts sont appris tout seuls (ce que tu finis, tes favoris)
   et « Déjà vu » écarte un titre pour toujours. */
'use strict';

const GENRES = {
  comedie: [/com[ée]di|comedy|humou?r/i, 'Comédie'], horreur: [/horr|[ée]pouvante|terror|slasher/i, 'Horreur'],
  thriller: [/thriller|suspense/i, 'Thriller'], drame: [/drame|drama/i, 'Drame'], romance: [/roman(ce|tique)|romantic|\blove\b/i, 'Romance'],
  action: [/action/i, 'Action'], aventure: [/aventure|adventure/i, 'Aventure'], sf: [/science[- ]?fiction|sci[- ]?fi|\bs\.?f\b/i, 'Science-fiction'],
  fantastique: [/fantas/i, 'Fantastique'], animation: [/anim|cartoon|dessins? anim/i, 'Animation'], famille: [/famill|family|kids|enfant|jeunesse/i, 'Famille'],
  policier: [/polic|crime|criminel|gangster|mafia|enqu[êe]te|detective/i, 'Policier'], mystere: [/myst[eè]re|mystery/i, 'Mystère'],
  documentaire: [/docu/i, 'Documentaire'], guerre: [/guerre|\bwar\b|militaire/i, 'Guerre'], western: [/western/i, 'Western'],
  biopic: [/biopic|biograph/i, 'Biopic'], histoire: [/histo/i, 'Historique'], musique: [/musi/i, 'Musical'], sport: [/\bsport/i, 'Sport'],
  adulte: [/adult|xxx|\+ ?18|[ée]rotique|erotic|porn/i, 'Adulte']
};
const DQ = {
  films: [
    { k: 'mood', q: 'Quelle humeur ce soir ?', opts: [['rire', '😂', 'Rire'], ['frissons', '😱', 'Frissons'], ['emotion', '🥹', 'Émotion'], ['action', '💥', 'Action'], ['reflechir', '🧠', 'Réfléchir'], ['evasion', '🚀', 'S\u2019évader']] },
    { k: 'who', q: 'Avec qui ?', opts: [['seul', '🙂', 'Seul'], ['couple', '❤️', 'En couple'], ['potes', '🍻', 'Entre potes'], ['famille', '👨‍👩‍👧', 'En famille']] },
    { k: 'time', q: 'Combien de temps ?', opts: [['court', '⏱️', 'Moins de 1 h 30'], ['moyen', '🕑', 'Environ 2 h'], ['any', '♾️', 'Peu importe']] },
    { k: 'era', q: 'Quelle époque ?', opts: [['recent', '✨', 'Récent (après 2015)'], ['9000', '📼', 'Années 90-2000'], ['classic', '🎞️', 'Vieux classique'], ['any', '🎲', 'Peu importe']] },
    { k: 'risk', q: 'Valeur sûre ou découverte ?', opts: [['sure', '🏆', 'Valeur sûre'], ['pepite', '💎', 'Pépite méconnue'], ['surprise', '🎁', 'Surprends-moi']] }
  ]
};
DQ.series = DQ.films.map((x) => x.k !== 'time' ? x : { k: 'time', q: 'Quel format ?', opts: [['court', '⏱️', 'Épisodes courts (moins de 30 min)'], ['long', '📺', 'Épisodes longs'], ['mini', '🎬', 'Mini-série (1 saison)'], ['any', '♾️', 'Peu importe']] });

const MOOD_W = {
  rire: { comedie: 3, animation: 1, famille: 0.8 }, frissons: { horreur: 3, thriller: 2.5, mystere: 1.5 },
  emotion: { drame: 3, romance: 2, biopic: 1.5, histoire: 1, musique: 0.8 }, action: { action: 3, aventure: 1.5, guerre: 1.5, policier: 1.5, western: 1, sport: 0.8 },
  reflechir: { mystere: 2, documentaire: 2, thriller: 1.5, sf: 1.5, drame: 1.2, policier: 1, histoire: 1 }, evasion: { fantastique: 3, sf: 2.5, aventure: 2, animation: 1.5 }
};
const WHO_W = { seul: {}, couple: { romance: 1, comedie: 0.6, drame: 0.4 }, potes: { action: 1, comedie: 1, horreur: 0.8 }, famille: { famille: 2.5, animation: 2, comedie: 0.7, aventure: 0.7 } };
const MOOD_WHY = { rire: 'Pour rire un bon coup.', frissons: 'Pour avoir des frissons.', emotion: 'Pour l\u2019émotion.', action: 'Pour de l\u2019action.', reflechir: 'Pour se creuser la tête.', evasion: 'Pour s\u2019évader.' };

const DS = { kind: 'films', step: 0, ans: {}, pool: [], shown: [], proposed: new Set(), cache: {}, info: {}, busy: false };
const DISC_SEEN = new Set(store.get('discoverSeen', []));
const dKey = (kind, x) => (kind === 'films' ? 'm:' + x.stream_id : 's:' + x.series_id);

function genresOf(x, cats) {
  const cat = (cats.get(String(x.category_id)) || '');
  const text = cat + ' | ' + (x.genre || '') + ' | ' + ((DS.info[dKey(DS.kind, x)] || {}).genre || '');
  return Object.keys(GENRES).filter((g) => GENRES[g][0].test(text));
}
function yearOf(x) {
  const i = DS.info[dKey(DS.kind, x)] || {};
  const raw = String(x.year || x.releaseDate || x.releasedate || i.releasedate || i.releaseDate || '');
  let m = /(19|20)\d{2}/.exec(raw); if (m) return +m[0];
  m = /[([\s-]((?:19|20)\d{2})[)\]\s]*$/.exec(x.name || ''); return m ? +m[1] : 0;
}
function ratingOf(x) {
  const r = parseFloat(x.rating); if (r > 0) return r > 10 ? r / 10 : r;
  const r5 = parseFloat(x.rating_5based); return r5 > 0 ? r5 * 2 : 0;
}
// Langue de la catégorie : celles de ton pays d'abord
function langBonus(x, cats) {
  const cat = cats.get(String(x.category_id)) || '';
  const home = homeCountry();
  const homeRe = (COUNTRY_CODE_RE.find(([id]) => id === home) || [])[1];
  if ((homeRe && homeRe.test(cat)) || (myLang() === 'fr' && /\bVF\b|\bVFF\b|french|fran[cç]ais|vostfr/i.test(cat))) return 2;
  if (COUNTRY_CODE_RE.some(([id, re]) => id !== home && re.test(cat))) return -1.5;
  return 0;
}
// Goûts appris : genres de ce que tu as fini ou mis en favori
function tasteProfile(kind, items, cats) {
  const byId = new Map(items.map((x) => [dKey(kind, x), x]));
  const keys = new Set(Object.keys(FAV_VOD[kind]).map((id) => (kind === 'films' ? 'm:' : 's:') + id));
  for (const p of Object.values(PROG)) {
    if (p.hidden) continue; // « Déjà vu » ne veut pas dire « aimé »
    if (kind === 'films' && p.kind === 'movie' && p.done) keys.add('m:' + p.id);
    if (kind === 'series' && p.kind === 'episode' && p.seriesId) keys.add('s:' + p.seriesId);
  }
  const count = {}; let total = 0;
  for (const k of keys) { const x = byId.get(k); if (!x) continue; for (const g of genresOf(x, cats)) { count[g] = (count[g] || 0) + 1; total++; } }
  return { count, total };
}
function isExcluded(kind, x) {
  const k = dKey(kind, x);
  if (DISC_SEEN.has(k) || DS.proposed.has(k)) return true;
  if (kind === 'films') { const p = PROG[k]; return !!(p && p.done); }
  const st = seriesState(x.series_id);
  return st.total > 0 && st.done >= st.total;
}

function baseScore(x, kind, cats, taste) {
  const a = DS.ans, gs = genresOf(x, cats);
  if (gs.includes('adulte')) return null;
  if (a.who === 'famille' && (gs.includes('horreur') || gs.includes('thriller'))) return null;
  let s = 0; const why = { taste: 0, genre: null };
  const mw = MOOD_W[a.mood] || {}, ww = WHO_W[a.who] || {};
  let best = 0;
  for (const g of gs) {
    s += (mw[g] || 0) + (ww[g] || 0);
    if ((mw[g] || 0) > best) { best = mw[g]; why.genre = g; }
    if (taste.total) { const t = (taste.count[g] || 0) / taste.total; s += t * 3; why.taste += t; }
  }
  why.mood = best > 0;
  if (!best) s -= 2.5; // aucun genre lié à l'humeur
  if (!why.genre && gs.length) why.genre = gs.find((g) => g !== 'famille') || gs[0];
  const y = yearOf(x);
  if (a.era === 'recent') s += y ? (y >= 2015 ? 1.5 : -2) : -0.5;
  if (a.era === '9000') s += y ? (y >= 1990 && y < 2015 ? 1.5 : -2) : -0.5;
  if (a.era === 'classic') s += y ? (y < 1990 ? 2 : -2.5) : -0.5;
  const r = ratingOf(x);
  if (a.risk === 'sure') s += r ? (r - 6.5) * 1.3 : -1.5;
  else if (a.risk === 'pepite') s += (r ? (r >= 6.3 && r <= 7.6 ? 1 : r > 7.6 ? 0.2 : -1) : -0.3) + Math.random() * 1.5;
  else s += (r ? (r - 6) * 0.4 : 0) + Math.random() * 3;
  s += langBonus(x, cats) + Math.random() * 0.6;
  return { s, why, gs };
}

async function dLoad(kind) {
  if (DS.cache[kind]) return DS.cache[kind];
  const [items, cl] = await Promise.all([
    xapi(kind === 'films' ? 'get_vod_streams' : 'get_series'),
    xapi(kind === 'films' ? 'get_vod_categories' : 'get_series_categories').catch(() => [])
  ]);
  const cats = new Map((Array.isArray(cl) ? cl : []).map((c) => [String(c.category_id), c.category_name || '']));
  DS.cache[kind] = { items: Array.isArray(items) ? items : [], cats };
  return DS.cache[kind];
}
// Détails (genre, durée, saisons) des meilleurs candidats seulement
async function dInfo(kind, x) {
  const k = dKey(kind, x);
  if (DS.info[k]) return DS.info[k];
  try {
    if (kind === 'films') {
      const d = await xapi('get_vod_info', { vod_id: x.stream_id });
      const i = (d && d.info) || {};
      DS.info[k] = { genre: i.genre || '', dur: Number(i.duration_secs) || 0, plot: i.plot || i.description || '', releasedate: i.releasedate || '', rating: i.rating };
    } else {
      const d = await xapi('get_series_info', { series_id: x.series_id });
      const i = (d && d.info) || {};
      const eps = (d && d.episodes) || {};
      const first = Object.values(eps)[0] || [];
      const rt = parseInt(i.episode_run_time || x.episode_run_time, 10) || Math.round((Number(first[0] && first[0].info && first[0].info.duration_secs) || 0) / 60);
      DS.info[k] = { genre: i.genre || '', seasons: Object.keys(eps).length, runtime: rt, plot: i.plot || x.plot || '', releaseDate: i.releaseDate || '' };
    }
  } catch { DS.info[k] = {}; }
  return DS.info[k];
}
function timeScore(kind, x) {
  const i = DS.info[dKey(kind, x)] || {}, t = DS.ans.time;
  if (t === 'any' || !t) return 0;
  if (kind === 'films') {
    const m = (i.dur || 0) / 60; if (m < 10) return -0.5;
    if (t === 'court') return m <= 95 ? 1.5 : m <= 105 ? -0.5 : -4;
    return m > 95 && m <= 140 ? 1.5 : m > 160 ? -2 : 0;
  }
  if (t === 'mini') return i.seasons ? (i.seasons === 1 ? 2 : -3) : -0.5;
  const rt = i.runtime || 0; if (!rt) return -0.5;
  if (t === 'court') return rt <= 35 ? 2 : -3;
  return rt > 35 ? 1.5 : -3;
}

async function buildPool() {
  const kind = DS.kind;
  const { items, cats } = await dLoad(kind);
  const taste = tasteProfile(kind, items, cats);
  const scored = [];
  for (const x of items) {
    if (isExcluded(kind, x)) continue;
    const r = baseScore(x, kind, cats, taste);
    if (r) scored.push({ x, ...r });
  }
  scored.sort((p, q) => q.s - p.s);
  const short = scored.slice(0, 30);
  // Va chercher les détails de 30 candidats, 6 à la fois
  let idx = 0;
  await Promise.all(Array.from({ length: 6 }, async () => { while (idx < short.length) { const c = short[idx++]; await dInfo(kind, c.x); } }));
  for (const c of short) {
    const again = baseScore(c.x, kind, cats, taste); // le genre détaillé est maintenant connu
    if (!again) { c.s = -99; continue; }
    Object.assign(c, again);
    c.s += timeScore(kind, c.x);
  }
  short.sort((p, q) => q.s - p.s);
  DS.pool = short.filter((c) => c.s > -50).concat(scored.slice(30, 60));
  DS.cats = cats; DS.taste = taste;
}
// 5 idées : d'abord celles qui collent à ton humeur (un peu variées), le reste seulement s'il en manque
function takeIdeas(n) {
  const out = [], per = {};
  for (const c of DS.shown) per[c.why.genre] = (per[c.why.genre] || 0) + 1;
  const passes = [(c) => c.why.mood && (per[c.why.genre] || 0) < 3, (c) => c.why.mood, () => true];
  for (const ok of passes) {
    for (const c of DS.pool) {
      if (out.length >= n) return out;
      const k = dKey(DS.kind, c.x);
      if (DS.proposed.has(k) || DISC_SEEN.has(k) || !ok(c)) continue;
      out.push(c); DS.proposed.add(k); per[c.why.genre] = (per[c.why.genre] || 0) + 1;
    }
  }
  return out;
}

/* ---------- Écrans ---------- */
function setDiscoverKind(kind) {
  DS.kind = kind;
  document.querySelectorAll('#disc-kind button').forEach((b) => b.classList.toggle('on', b.dataset.k === kind));
  startQuiz();
}
function startQuiz() { DS.step = 0; DS.ans = {}; renderQuiz(); }
function renderQuiz() {
  const box = $('disc-body'); box.textContent = '';
  const qs = DQ[DS.kind], q = qs[DS.step];
  const card = el('div', 'dq-card');
  const top = el('div', 'dq-top');
  const back = el('button', 'dq-back', '‹ Retour'); back.style.visibility = DS.step === 0 ? 'hidden' : 'visible';
  back.onclick = () => { DS.step--; renderQuiz(); };
  const dots = el('div', 'dq-dots');
  qs.forEach((_, i) => dots.append(el('span', i < DS.step ? 'done' : i === DS.step ? 'on' : '')));
  top.append(back, dots, el('span', 'dq-count', 'Question ' + (DS.step + 1) + ' sur ' + qs.length));
  card.append(top, el('h2', 'dq-q', q.q));
  const grid = el('div', 'dq-opts');
  for (const [v, emo, lab] of q.opts) {
    const b = el('button', 'dq-opt' + (DS.ans[q.k] === v ? ' on' : ''));
    b.append(el('span', 'dq-emo', emo), el('span', 'dq-lab', lab));
    b.onclick = () => {
      DS.ans[q.k] = v;
      if (DS.step < qs.length - 1) { DS.step++; renderQuiz(); } else runDiscover();
    };
    grid.append(b);
  }
  card.append(grid);
  const last = store.get('discoverLast:' + DS.kind, null);
  if (DS.step === 0 && last) {
    const again = el('button', 'dq-again', 'Mêmes envies que la dernière fois');
    again.onclick = () => { DS.ans = { ...last }; runDiscover(); };
    card.append(again);
  }
  box.append(card);
}
async function runDiscover(more) {
  if (DS.busy) return;
  DS.busy = true;
  store.set('discoverLast:' + DS.kind, DS.ans);
  const box = $('disc-body');
  if (!more) {
    box.textContent = '';
    const w = el('div', 'dq-wait');
    w.append(el('div', 'spinner'), el('div', null, DS.kind === 'films' ? 'Je cherche dans tes films…' : 'Je cherche dans tes séries…'));
    box.append(w);
    DS.shown = []; DS.proposed = new Set();
    try { await buildPool(); }
    catch (err) { DS.busy = false; box.textContent = ''; box.append(el('div', 'empty', 'Impossible de lire ton catalogue : ' + err.message)); return; }
  } else DS.shown = [];
  DS.shown = takeIdeas(5);
  DS.busy = false;
  renderIdeas();
}
function ideaReason(c) {
  const kind = DS.kind, i = DS.info[dKey(kind, c.x)] || {}, a = DS.ans;
  const bits = [];
  if (c.why.genre) bits.push(GENRES[c.why.genre][1]);
  const y = yearOf(c.x); if (y) bits.push(String(y));
  if (kind === 'films' && i.dur >= 600) bits.push(fmtDur(i.dur));
  if (kind === 'series' && i.seasons) bits.push(i.seasons + ' saison' + (i.seasons > 1 ? 's' : ''));
  if (kind === 'series' && i.runtime) bits.push(i.runtime + ' min / épisode');
  const r = ratingOf(c.x); if (r) bits.push('★ ' + r.toFixed(1).replace('.', ','));
  const why = [c.why.mood ? (MOOD_WHY[a.mood] || '') : 'Le plus proche de ton envie dans ton catalogue.'];
  if (c.why.taste > 0.25 && c.why.genre) why.push('Tu aimes ce genre.');
  if (a.risk === 'sure' && r >= 7.2) why.push('Très bien noté.');
  if (a.risk === 'pepite' && r && r < 7.6) why.push('Moins connu, mais bien noté.');
  if (a.who === 'famille' && (c.gs.includes('famille') || c.gs.includes('animation'))) why.push('Parfait en famille.');
  return { meta: bits.join(' · '), why: why.filter(Boolean).join(' ') };
}
function renderIdeas() {
  const box = $('disc-body'); box.textContent = '';
  const qs = DQ[DS.kind];
  const head = el('div', 'di-head');
  const chips = el('div', 'di-chips');
  for (const q of qs) { const o = q.opts.find((z) => z[0] === DS.ans[q.k]); if (o) chips.append(el('span', 'di-chip', o[1] + ' ' + o[2])); }
  head.append(el('h2', null, DS.shown.length ? 'Tes ' + DS.shown.length + ' idées' : 'Plus rien à proposer'), chips);
  box.append(head);
  if (!DS.shown.length) { box.append(el('div', 'empty', 'Tout ce qui correspond a déjà été proposé ou vu. Change tes réponses pour d\u2019autres idées.')); }
  const grid = el('div', 'di-grid');
  DS.shown.forEach((c, n) => grid.append(ideaCard(c, n)));
  box.append(grid);
  const foot = el('div', 'di-foot');
  const more = el('button', 'btn-primary', 'Autres idées'); more.onclick = () => runDiscover(true);
  const redo = el('button', 'btn-secondary', 'Refaire le questionnaire'); redo.onclick = startQuiz;
  foot.append(more, redo);
  box.append(foot);
}
function ideaCard(c, n) {
  const kind = DS.kind, x = c.x;
  const card = el('div', 'di-card');
  const p = el('button', 'poster di-poster');
  const icon = kind === 'films' ? x.stream_icon : x.cover;
  if (icon) { const img = new Image(); img.loading = 'lazy'; img.src = icon; img.onerror = () => { img.remove(); p.textContent = 'Pas d\u2019affiche'; }; p.append(img); }
  else p.textContent = 'Pas d\u2019affiche';
  p.onclick = () => launchIdea(c);
  const r = ideaReason(c);
  const body = el('div', 'di-body');
  body.append(el('div', 'di-title', x.name || ''), el('div', 'di-meta', r.meta), el('div', 'di-why', r.why));
  const acts = el('div', 'di-acts');
  const go = el('button', 'btn-primary di-go', kind === 'films' ? 'Lancer' : 'Voir les épisodes'); go.onclick = () => launchIdea(c);
  const seen = el('button', 'btn-secondary di-seen', 'Déjà vu');
  seen.title = 'Ne plus jamais me le proposer';
  seen.onclick = () => markSeen(c, n);
  acts.append(go, seen);
  body.append(acts);
  card.append(p, body);
  return card;
}
function launchIdea(c) { if (DS.kind === 'films') openFilm(c.x); else openSeries(c.x); }
// « Déjà vu » : écarté pour toujours, remplacé tout de suite par une autre idée
function markSeen(c, n) {
  const k = dKey(DS.kind, c.x);
  DISC_SEEN.add(k); store.set('discoverSeen', [...DISC_SEEN].slice(-3000));
  if (DS.kind === 'films') {
    const x = c.x;
    PROG[k] = { kind: 'movie', id: x.stream_id, ext: x.container_extension || 'mp4', title: x.name, sub: '', poster: x.stream_icon || '', seriesId: null, item: { stream_id: x.stream_id, name: x.name, stream_icon: x.stream_icon, container_extension: x.container_extension }, pos: 0, dur: 0, at: Date.now(), done: true, hidden: true };
    saveProgress();
  }
  const rest = DS.shown.filter((z) => z !== c);
  DS.shown = rest;
  const next = takeIdeas(1)[0];
  if (next) DS.shown.splice(n, 0, next);
  renderIdeas();
  showToast((c.x.name || 'Titre') + ' : on ne te le proposera plus');
}
function showToast(text) {
  let t = $('disc-toast');
  if (!t) { t = el('div', 'disc-toast'); t.id = 'disc-toast'; document.body.append(t); }
  t.textContent = text; t.classList.add('show');
  clearTimeout(t._h); t._h = setTimeout(() => t.classList.remove('show'), 2600);
}
document.querySelectorAll('#disc-kind button').forEach((b) => { b.onclick = () => setDiscoverKind(b.dataset.k); });
$('tab-discover').onclick = () => {
  closeMenus(); setMode('discover');
  if (!$('disc-body').childElementCount) setDiscoverKind(DS.kind);
};
