/* Mon IPTV — films et séries : choix de la langue (audio) et des sous-titres.
   L'appli lit d'abord l'en-tête du fichier pour connaître les pistes, choisit
   d'office la bonne langue (jamais l'audiodescription), puis lit le film :
   - directement quand c'est possible (avance rapide instantanée) ;
   - sinon via ffmpeg sur ton PC, avec la piste et les sous-titres choisis. */
'use strict';

const LANG_NAMES = {
  fr: 'Français', en: 'Anglais', es: 'Espagnol', de: 'Allemand', it: 'Italien', pt: 'Portugais', nl: 'Néerlandais',
  ar: 'Arabe', ja: 'Japonais', ko: 'Coréen', tr: 'Turc', pl: 'Polonais', ru: 'Russe', hi: 'Hindi', zh: 'Chinois',
  sv: 'Suédois', da: 'Danois', no: 'Norvégien', fi: 'Finnois', el: 'Grec', he: 'Hébreu', ro: 'Roumain', cs: 'Tchèque', hu: 'Hongrois'
};
const LANG_CODE = {
  fre: 'fr', fra: 'fr', fr: 'fr', eng: 'en', en: 'en', spa: 'es', es: 'es', ger: 'de', deu: 'de', de: 'de', ita: 'it', it: 'it',
  por: 'pt', pt: 'pt', dut: 'nl', nld: 'nl', nl: 'nl', ara: 'ar', ar: 'ar', jpn: 'ja', ja: 'ja', kor: 'ko', ko: 'ko', tur: 'tr', tr: 'tr',
  pol: 'pl', pl: 'pl', rus: 'ru', ru: 'ru', hin: 'hi', hi: 'hi', chi: 'zh', zho: 'zh', zh: 'zh', swe: 'sv', sv: 'sv', dan: 'da', da: 'da',
  nor: 'no', nob: 'no', no: 'no', fin: 'fi', fi: 'fi', gre: 'el', ell: 'el', el: 'el', heb: 'he', he: 'he', rum: 'ro', ron: 'ro', ro: 'ro',
  cze: 'cs', ces: 'cs', cs: 'cs', hun: 'hu', hu: 'hu'
};
const COUNTRY_LANG = { FR: 'fr', BE: 'fr', CH: 'fr', CA: 'fr', MA: 'fr', DZ: 'fr', TN: 'fr', UK: 'en', US: 'en', DE: 'de', ES: 'es', IT: 'it', PT: 'pt', NL: 'nl' };
const AD_RE = /audio ?-?desc|\bAD\b|non[- ]?voyant|mal[- ]?voyant|description|visually|\bVI\b/i;
const SDH_RE = /\bSDH\b|malentendant|sourds?\b|\bCC\b|hearing/i;
const NATIVE_AUDIO = ['aac', 'mp3', 'opus', 'vorbis', 'flac'];
const NATIVE_VIDEO = ['h264', 'vp8', 'vp9', 'av1', 'hevc'];

const myLang = () => COUNTRY_LANG[homeCountry()] || 'fr';
function langOf(t) {
  if (LANG_CODE[t.lang]) return LANG_CODE[t.lang];
  if (/\bVF[FQI]?\b|truefrench|fran[cç]ais|french/i.test(t.title)) return 'fr';
  if (/english|anglais/i.test(t.title)) return 'en';
  return t.lang || 'und';
}
const isAD = (t) => !!(t.vi || AD_RE.test(t.title || ''));
const isSDH = (t) => !!(t.hi || SDH_RE.test(t.title || ''));
const GENERIC_TITLE = /^(stereo|st[ée]r[ée]o|surround|mono|audio|sub(title)?s?|sous[- ]titres?|.*handler|track ?\d*|piste ?\d*|und|default)$/i;

function trackLabel(t, kind) {
  const lg = langOf(t);
  let name = LANG_NAMES[lg] || (lg === 'und' ? 'Langue inconnue' : lg.toUpperCase());
  const extra = [];
  const title = (t.title || '').trim();
  if (title && !GENERIC_TITLE.test(title) && title.toLowerCase() !== name.toLowerCase() && title.length <= 40) extra.push(title);
  if (kind === 'audio') {
    if (isAD(t) && !AD_RE.test(title)) extra.push('Audiodescription');
    if (t.ch === '5.1' || t.ch === '7.1') extra.push(t.ch);
  } else {
    if (t.forced && !/forc/i.test(title)) extra.push('Forcés');
    if (isSDH(t) && !SDH_RE.test(title)) extra.push('Malentendants');
    if (!t.text) extra.push('image');
  }
  return { name, extra: extra.join(' · '), ad: kind === 'audio' && isAD(t) };
}

/* ---------- Choix d'office ---------- */
const TRACK_PREFS = store.get('trackPrefs', {});
function prefKey(meta) { return meta.seriesId ? 's:' + meta.seriesId : meta.key; }
function savePref(meta, probe, sel) {
  const a = probe.audio[sel.a], s = sel.s >= 0 ? probe.subs[sel.s] : null;
  TRACK_PREFS[prefKey(meta)] = { alang: a ? langOf(a) : null, ad: a ? isAD(a) : false, atitle: a ? a.title : '', slang: s ? langOf(s) : null, sforced: s ? !!s.forced : false, at: Date.now() };
  const keys = Object.keys(TRACK_PREFS);
  if (keys.length > 300) keys.sort((x, y) => TRACK_PREFS[x].at - TRACK_PREFS[y].at).slice(0, keys.length - 300).forEach((k) => delete TRACK_PREFS[k]);
  store.set('trackPrefs', TRACK_PREFS);
}
function chooseTracks(probe, meta) {
  const pref = TRACK_PREFS[prefKey(meta)];
  const me = myLang();
  let a = -1;
  if (probe.audio.length) {
    let best = -1e9;
    probe.audio.forEach((t, i) => {
      let sc = 0;
      if (pref && pref.alang) { if (langOf(t) === pref.alang) sc += 1000; if (isAD(t) === pref.ad) sc += 300; if (pref.atitle && t.title === pref.atitle) sc += 50; }
      if (langOf(t) === me) sc += 100;
      if (isAD(t)) sc -= 200;          // jamais l'audiodescription d'office
      if (t.def) sc += 10;
      if (me === 'fr' && /\bVFF\b|truefrench/i.test(t.title || '')) sc += 5;
      sc -= i * 0.1;
      if (sc > best) { best = sc; a = i; }
    });
  }
  let s = -1;
  const subs = probe.subs;
  const pick = (lang, forced) => {
    const c = subs.filter((t) => langOf(t) === lang && !!t.forced === forced);
    return (c.find((t) => !isSDH(t) && t.text) || c.find((t) => t.text) || c[0] || { idx: -1 }).idx;
  };
  if (pref && 'slang' in pref) {
    if (pref.slang) s = pick(pref.slang, pref.sforced);
  } else if (a >= 0) {
    if (langOf(probe.audio[a]) !== me) s = pick(me, false);   // film en VO : sous-titres dans ta langue
    else s = pick(me, true);                                   // sinon seulement les passages forcés
  }
  return { a, s };
}

/* ---------- Lecture ---------- */
const VT = { token: 0, url: null, meta: null, probe: null, sel: { a: -1, s: -1 }, mode: 'native', restarts: 0, cueCount: 0, polls: null, track: null };
const VOD_ID = 'modal';

function modalV() { return $('modal-video'); }
function vodPos() { const v = modalV(); return vodTrack.offset + (v.currentTime || 0); }

async function playVod(url, opts) {
  const tok = ++VT.token;
  VT.url = url; VT.meta = opts.meta; VT.probe = null; VT.restarts = 0;
  stopPlayer('modal'); hideVodBar(); renderTracksBtn();
  vodTrack.meta = opts.meta || null; vodTrack.offset = 0;
  showMsg('modal', 'Chargement…');
  const probe = await window.iptv.probe(url).catch(() => null);
  if (tok !== VT.token) return;
  if (!probe) { jlogVod('pistes inconnues, lecture simple'); return playUrlBasic('modal', url, opts); }
  VT.probe = probe;
  if (vodTrack.meta && !vodTrack.meta.dur && probe.duration) vodTrack.meta.dur = probe.duration;
  VT.sel = chooseTracks(probe, opts.meta);
  renderTracksBtn();
  const a = probe.audio[VT.sel.a];
  if (a && isAD(a) && probe.audio.length > 1) toastModal('Audiodescription : change la langue avec le bouton en haut à droite');
  startWithSel(opts.start || 0);
}

function canNative(sel) {
  const p = VT.probe;
  if (!p || sel.s >= 0) return false;
  if (p.video && !NATIVE_VIDEO.includes(p.video.codec)) return false;
  const a = p.audio[sel.a];
  return !a || NATIVE_AUDIO.includes(a.codec);
}

function startWithSel(pos) {
  if (canNative(VT.sel)) playNative(pos); else playFF(pos);
}

function playNative(pos) {
  const tok = VT.token;
  VT.mode = 'native'; clearSubs(); hideVodBar();
  const v = modalV();
  stopPlayer('modal'); hideMsg('modal');
  v.controls = true;
  vodTrack.offset = 0;
  v.addEventListener('loadedmetadata', () => {
    if (tok !== VT.token) return;
    if (pos > 0) { try { v.currentTime = pos; } catch {} }
    if (VT.probe.audio.length > 1 && !applyNativeAudio(VT.sel.a)) {
      jlogVod('piste audio non accessible directement, passage par ffmpeg');
      playFF(pos);
    }
  }, { once: true });
  v.onerror = () => { if (tok === VT.token) { jlogVod('lecture directe impossible, passage par ffmpeg'); playFF(pos || vodPos()); } };
  v.src = VT.url;
  v.play().catch(() => {});
}

// true si le lecteur intégré sait changer de piste lui-même
function applyNativeAudio(i) {
  const at = modalV().audioTracks;
  if (!at || at.length !== VT.probe.audio.length) return false;
  for (let k = 0; k < at.length; k++) at[k].enabled = k === i;
  return true;
}

async function playFF(pos) {
  const tok = VT.token;
  const p = VT.probe;
  const sub = VT.sel.s >= 0 ? p.subs[VT.sel.s] : null;
  const o = { id: VOD_ID, ss: pos, a: VT.sel.a, s: sub && sub.text ? sub.idx : -1, b: sub && !sub.text ? sub.idx : -1, copyVideo: p.video && p.video.codec === 'h264' };
  const proxyUrl = await window.iptv.vodUrl(VT.url, o);
  if (tok !== VT.token) return;
  if (!proxyUrl || !(window.mpegts && mpegts.isSupported())) return showMsg('modal', 'Ce fichier ne se lit pas dans l\u2019appli.', 'VLC le lira sans problème.', VT.url);
  VT.mode = 'ff';
  const v = modalV();
  stopPlayer('modal');
  v.controls = false;
  vodTrack.offset = Math.floor(pos);
  showMsg('modal', 'Chargement…', o.copyVideo ? null : 'Conversion de l\u2019image en cours, quelques secondes.');
  const pl = mpegts.createPlayer({ type: 'mpegts', isLive: true, url: proxyUrl }, {
    enableWorker: false, enableStashBuffer: true, stashInitialSize: 1024 * 1024,
    liveBufferLatencyChasing: false, autoCleanupSourceBuffer: true, autoCleanupMaxBackwardDuration: 60, autoCleanupMinBackwardDuration: 30
  });
  players.modal = pl;
  pl.on(mpegts.Events.ERROR, () => { if (tok === VT.token && players.modal === pl) recoverFF('erreur'); });
  v.addEventListener('playing', () => { if (tok === VT.token) hideMsg('modal'); }, { once: true });
  pl.attachMediaElement(v); pl.load();
  v.play().catch(() => {});
  resetSubs(!!(sub && sub.text));
  showVodBar();
}

// Coupure en cours de film : on repart du même endroit (3 fois maximum d'affilée)
function recoverFF(why) {
  const dur = VT.probe && VT.probe.duration;
  const pos = vodPos();
  if (dur && pos > dur - 15) return;
  if (VT.restarts >= 3) return showMsg('modal', 'La lecture s\u2019est arrêtée.', 'Le serveur ne répond plus. Réessaie dans un moment.', VT.url);
  VT.restarts++;
  jlogVod('reprise après ' + why + ' à ' + Math.round(pos) + ' s');
  playFF(Math.max(0, pos - 2));
}
modalV().addEventListener('ended', () => { if (VT.mode === 'ff' && players.modal) recoverFF('fin prématurée'); });
modalV().addEventListener('playing', () => { if (VT.mode === 'ff') setTimeout(() => { VT.restarts = 0; }, 30000); });

function jlogVod(line) { try { window.iptv.log('[film] ' + line); } catch {} }

// Indique à ffmpeg où en est la lecture (il ne prend que 2 min d'avance)
setInterval(() => { if (VT.mode === 'ff' && players.modal) window.iptv.vodPos(VOD_ID, modalV().currentTime || 0); }, 1000);

/* ---------- Sous-titres (mode ffmpeg) ---------- */
function vttTime(s) {
  const m = /(?:(\d+):)?(\d+):(\d+)[.,](\d+)/.exec(s);
  return m ? (+(m[1] || 0)) * 3600 + (+m[2]) * 60 + (+m[3]) + (+m[4]) / 1000 : 0;
}
function parseVtt(txt) {
  const out = [];
  for (const block of txt.replace(/\r/g, '').split(/\n\n+/)) {
    const lines = block.split('\n');
    const i = lines.findIndex((l) => l.includes('-->'));
    if (i < 0) continue;
    const [a, b] = lines[i].split('-->');
    const text = lines.slice(i + 1).join('\n').replace(/\{\\[^}]*\}/g, '').replace(/<(?!\/?[ibu]>)[^>]+>/g, '').trim();
    if (text) out.push({ start: vttTime(a), end: vttTime(b), text });
  }
  return out;
}
function subTrack() {
  if (!VT.track) { VT.track = modalV().addTextTrack('subtitles', 'Sous-titres', 'fr'); }
  return VT.track;
}
function clearSubs() {
  clearInterval(VT.polls); VT.polls = null; VT.cueCount = 0;
  const t = VT.track;
  if (t) { while (t.cues && t.cues.length) t.removeCue(t.cues[0]); t.mode = 'disabled'; }
}
function resetSubs(on) {
  clearSubs();
  if (!on) return;
  const t = subTrack(); t.mode = 'showing';
  const tok = VT.token;
  VT.polls = setInterval(async () => {
    if (tok !== VT.token || VT.mode !== 'ff') return;
    const txt = await window.iptv.vodVtt(VOD_ID).catch(() => '');
    const cues = parseVtt(txt || '');
    for (let k = VT.cueCount; k < cues.length; k++) {
      const c = cues[k];
      if (c.end <= c.start) continue;
      try { const cue = new VTTCue(c.start, c.end, c.text); cue.line = -3; t.addCue(cue); } catch {} // au-dessus de la barre de lecture
    }
    VT.cueCount = Math.max(VT.cueCount, cues.length);
  }, 1500);
}

/* ---------- Bouton « Langue et sous-titres » ---------- */
function renderTracksBtn() {
  const btn = $('vod-tracks-btn'), pop = $('vod-tracks');
  const p = VT.probe;
  pop.hidden = true;
  btn.hidden = !(p && (p.audio.length > 1 || p.subs.length));
}
function openTracks() {
  const pop = $('vod-tracks'), p = VT.probe;
  if (!p) return;
  if (!pop.hidden) { pop.hidden = true; return; }
  pop.textContent = '';
  const row = (lab, on, fn) => {
    const b = el('button', 'tk-item' + (on ? ' on' : ''));
    const txt = el('span', 'tk-txt');
    txt.append(el('span', 'tk-name', lab.name));
    if (lab.extra) txt.append(el('span', 'tk-extra' + (lab.ad ? ' ad' : ''), lab.extra));
    b.append(el('span', 'tk-check', on ? '✓' : ''), txt);
    b.onclick = (e) => { e.stopPropagation(); fn(); };
    return b;
  };
  const colA = el('div', 'tk-col'); colA.append(el('div', 'tk-head', 'Langue'));
  if (!p.audio.length) colA.append(el('div', 'tk-none', 'Aucune piste'));
  p.audio.forEach((t, i) => colA.append(row(trackLabel(t, 'audio'), VT.sel.a === i, () => changeTracks({ a: i, s: VT.sel.s }))));
  const colS = el('div', 'tk-col'); colS.append(el('div', 'tk-head', 'Sous-titres'));
  colS.append(row({ name: 'Désactivés' }, VT.sel.s < 0, () => changeTracks({ a: VT.sel.a, s: -1 })));
  p.subs.forEach((t, i) => colS.append(row(trackLabel(t, 'sub'), VT.sel.s === i, () => changeTracks({ a: VT.sel.a, s: i }))));
  pop.append(colA, colS);
  if (p.subs.some((t) => !t.text)) pop.append(el('div', 'tk-note', 'Les sous-titres « image » demandent plus de travail au PC (l\u2019image est reconvertie).'));
  pop.hidden = false;
}
function changeTracks(sel) {
  $('vod-tracks').hidden = true;
  if (sel.a === VT.sel.a && sel.s === VT.sel.s) return;
  const pos = vodPos();
  VT.sel = sel;
  if (VT.meta) savePref(VT.meta, VT.probe, sel);
  const a = VT.probe.audio[sel.a];
  toastModal(a ? trackLabel(a, 'audio').name + (sel.s >= 0 ? ' · sous-titres ' + trackLabel(VT.probe.subs[sel.s], 'sub').name : '') : 'Sous-titres changés');
  // Lecture directe : changement de piste instantané quand c'est possible
  if (VT.mode === 'native' && canNative(sel) && applyNativeAudio(sel.a)) return;
  VT.restarts = 0;
  startWithSel(pos);
}
$('vod-tracks-btn').onclick = (e) => { e.stopPropagation(); openTracks(); };
document.addEventListener('click', (e) => { const pop = $('vod-tracks'); if (!pop.hidden && !pop.contains(e.target)) pop.hidden = true; });

/* ---------- Barre de lecture du mode ffmpeg (avance rapide comprise) ---------- */
const vb = { drag: false };
function fmtClock(s) {
  s = Math.max(0, Math.floor(s || 0));
  const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), x = s % 60;
  return (h ? h + ':' + String(m).padStart(2, '0') : m) + ':' + String(x).padStart(2, '0');
}
function showVodBar() {
  const dur = (VT.probe && VT.probe.duration) || (vodTrack.meta && vodTrack.meta.dur) || 0;
  $('vb-seek').max = String(dur || 1);
  $('vod-bar').hidden = false; updateVodBar();
}
function hideVodBar() { $('vod-bar').hidden = true; }
function updateVodBar() {
  if ($('vod-bar').hidden) return;
  const v = modalV();
  const pos = vodPos(), dur = Number($('vb-seek').max) || 0;
  if (!vb.drag) $('vb-seek').value = String(pos);
  $('vb-time').textContent = fmtClock(vb.drag ? Number($('vb-seek').value) : pos) + (dur > 1 ? ' / ' + fmtClock(dur) : '');
  $('vb-play').classList.toggle('paused', v.paused);
  const pct = dur > 1 ? ((vb.drag ? Number($('vb-seek').value) : pos) / dur) * 100 : 0;
  $('vb-seek').style.setProperty('--p', Math.min(100, pct) + '%');
}
setInterval(updateVodBar, 500);
function seekFF(to) {
  const dur = Number($('vb-seek').max) || 0;
  to = Math.max(0, dur > 1 ? Math.min(dur - 5, to) : to);
  VT.restarts = 0;
  playFF(to);
}
$('vb-play').onclick = () => { const v = modalV(); if (v.paused) v.play().catch(() => {}); else v.pause(); updateVodBar(); };
$('vb-back').onclick = () => seekFF(vodPos() - 10);
$('vb-fwd').onclick = () => seekFF(vodPos() + 30);
$('vb-seek').addEventListener('input', () => { vb.drag = true; updateVodBar(); });
$('vb-seek').addEventListener('change', () => { vb.drag = false; seekFF(Number($('vb-seek').value)); });
$('vb-full').onclick = () => { if (document.fullscreenElement) document.exitFullscreen(); else document.querySelector('.modal-player').requestFullscreen().catch(() => {}); };
modalV().addEventListener('click', () => { if (VT.mode === 'ff') $('vb-play').click(); });
modalV().addEventListener('dblclick', () => { if (VT.mode === 'ff') $('vb-full').click(); });
