// Mon IPTV — processus principal Electron
const { app, BrowserWindow, ipcMain, safeStorage, shell, net } = require('electron');
const path = require('path');
const fs = require('fs');

// Identité « navigateur » neutre : certains serveurs IPTV refusent les applis Electron
app.userAgentFallback = app.userAgentFallback.replace(/\s*Electron\/\S+/i, '').replace(/\s*mon-iptv\/\S+/i, '');
// Pour les flux vidéo, on se présente comme une appli IPTV Android (okhttp) : c'est ce que ton fournisseur accepte
// (le journal montrait des 404 avec l'identité VLC et une lecture OK avec okhttp). VLC sert de dernier recours.
const STREAM_UA = 'okhttp/4.12.0';
const ALT_UA = 'VLC/3.0.20 LibVLC/3.0.20';

// --- Journal de lecture (pour comprendre une chaîne qui ne marche pas) ---
let journalPath = null;
function journal(line) {
  try {
    if (!journalPath) journalPath = path.join(app.getPath('userData'), 'journal-lecture.txt');
    try { if (fs.statSync(journalPath).size > 1.5e6) fs.renameSync(journalPath, journalPath + '.ancien'); } catch {}
    // Les identifiants n'apparaissent jamais dans le journal
    const clean = String(line).replace(/(\/(?:live|movie|series|timeshift)\/)[^/]+\/[^/]+\//g, '$1***/***/').replace(/(username|password)=[^&\s]+/g, '$1=***');
    fs.appendFileSync(journalPath, new Date().toISOString() + ' ' + clean + '\n');
  } catch {}
}
ipcMain.on('journal', (_e, line) => journal('[lecteur] ' + line));

// Décodage HEVC par la carte graphique quand Windows le permet
app.commandLine.appendSwitch('enable-features', 'PlatformHEVCDecoderSupport');

const CONFIG = () => path.join(app.getPath('userData'), 'connexion.json');

let mainWin = null;
let scoresWin = null;
const SCORES_CFG = () => path.join(app.getPath('userData'), 'fenetre-scores.json');
const readJson = (f, d) => { try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch { return d; } };

function createWindow() {
  const win = mainWin = new BrowserWindow({
    width: 1440,
    height: 900,
    minWidth: 960,
    minHeight: 620,
    backgroundColor: '#0E1116',
    title: 'Mon IPTV',
    autoHideMenuBar: true,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      // Ton serveur est en HTTP et n'envoie pas d'en-têtes CORS :
      // sans ça, le lecteur ne pourrait pas lire les flux.
      webSecurity: false,
      // permet de choisir la piste audio d'un film (VF, VO, audiodescription…)
      enableBlinkFeatures: 'AudioVideoTracks'
    }
  });
  win.loadFile(path.join(__dirname, 'renderer', 'index.html'));
  // Les liens externes s'ouvrent dans le navigateur, jamais dans l'appli
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https?:\/\//.test(url)) shell.openExternal(url);
    return { action: 'deny' };
  });
  win.webContents.on('will-navigate', (e) => e.preventDefault());
  win.on('closed', () => { mainWin = null; if (scoresWin) scoresWin.close(); });
}

// --- Fenêtre Scores détachée : se place où tu veux, même par-dessus d'autres applis ---
function openScoresWindow() {
  if (scoresWin) { scoresWin.focus(); return; }
  const cfg = readJson(SCORES_CFG(), {});
  const b = cfg.bounds || {};
  scoresWin = new BrowserWindow({
    width: b.width || 360, height: b.height || 640, x: b.x, y: b.y,
    minWidth: 280, minHeight: 300,
    title: 'Scores', backgroundColor: '#11151C', autoHideMenuBar: true,
    alwaysOnTop: cfg.onTop !== false,
    webPreferences: { preload: path.join(__dirname, 'preload.js'), contextIsolation: true, nodeIntegration: false, sandbox: true }
  });
  scoresWin.loadFile(path.join(__dirname, 'renderer', 'scores.html'));
  scoresWin.webContents.on('will-navigate', (e) => e.preventDefault());
  scoresWin.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  const save = () => {
    if (!scoresWin || scoresWin.isDestroyed()) return;
    const c = readJson(SCORES_CFG(), {});
    c.bounds = scoresWin.getBounds();
    fs.writeFileSync(SCORES_CFG(), JSON.stringify(c));
  };
  scoresWin.on('moved', save);
  scoresWin.on('resized', save);
  scoresWin.on('close', save);
  scoresWin.on('closed', () => {
    scoresWin = null;
    if (mainWin) mainWin.webContents.send('scores:docked');
  });
}
ipcMain.handle('scores:detach', () => { openScoresWindow(); return true; });
ipcMain.handle('scores:dock', () => { if (scoresWin) scoresWin.close(); return true; });
ipcMain.handle('scores:ontop:get', () => (scoresWin ? scoresWin.isAlwaysOnTop() : true));
ipcMain.handle('scores:ontop:set', (_e, on) => {
  if (scoresWin) scoresWin.setAlwaysOnTop(!!on);
  const c = readJson(SCORES_CFG(), {}); c.onTop = !!on;
  fs.writeFileSync(SCORES_CFG(), JSON.stringify(c));
  return !!on;
});

// --- Identifiants mémorisés (mot de passe chiffré par Windows) ---
ipcMain.handle('creds:load', () => {
  try {
    const raw = JSON.parse(fs.readFileSync(CONFIG(), 'utf8'));
    let password = '';
    if (raw.enc && safeStorage.isEncryptionAvailable()) {
      password = safeStorage.decryptString(Buffer.from(raw.password, 'base64'));
    } else if (!raw.enc) {
      password = raw.password || '';
    }
    return { server: raw.server, username: raw.username, password };
  } catch {
    return null;
  }
});

ipcMain.handle('creds:save', (_e, c) => {
  const enc = safeStorage.isEncryptionAvailable();
  const password = enc ? safeStorage.encryptString(c.password).toString('base64') : c.password;
  fs.mkdirSync(path.dirname(CONFIG()), { recursive: true });
  fs.writeFileSync(CONFIG(), JSON.stringify({ server: c.server, username: c.username, password, enc }));
  return true;
});

ipcMain.handle('creds:clear', () => {
  try { fs.unlinkSync(CONFIG()); } catch {}
  return true;
});

// --- Guide TV sport : téléchargé au plus une fois toutes les 12 h, gardé sur le PC ---
const { fetchXmltv } = require('./epg');
const EPG_CACHE = () => path.join(app.getPath('userData'), 'guide-sport.json');
let epgJob = null;
ipcMain.handle('epg:sport', async (evt, req) => {
  // req : { url, channels: {epgId: [streamIds]}, sportIds: [epgId], keyword: 'regex', force }
  const cache = readJson(EPG_CACHE(), null);
  const fresh = cache && cache.url === req.url && cache.key === req.keyword && Date.now() - cache.at < 12 * 3600e3;
  if (fresh && !req.force) return { ok: true, ...cache, fromCache: true };
  if (epgJob) return epgJob;
  epgJob = (async () => {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 180000);
    try {
      const now = Date.now();
      const sport = new Set((req.sportIds || []).map((x) => String(x).toLowerCase()));
      let re = null; try { re = new RegExp(req.keyword || 'sport', 'i'); } catch {}
      const keep = (p, id) => sport.has(id) || (re && re.test(p.t + ' ' + p.c + ' ' + p.d));
      const progress = (read, total) => { try { evt.sender.send('epg:progress', { read, total }); } catch {} };
      const r = await fetchXmltv(req.url, req.channels, now - 6 * 3600e3, now + 3 * 86400e3, ctrl.signal, keep, progress);
      const data = { url: req.url, key: req.keyword, at: now, programmes: r.programmes, seen: r.seen };
      fs.writeFileSync(EPG_CACHE(), JSON.stringify(data));
      return { ok: true, ...data };
    } catch (err) {
      if (cache && cache.url === req.url) return { ok: true, ...cache, fromCache: true, warning: 'Guide non mis à jour : ' + (err.name === 'AbortError' ? 'trop long' : err.message) };
      return { ok: false, error: err.name === 'AbortError' ? 'Le téléchargement du guide TV a pris trop de temps' : 'Guide TV indisponible (' + err.message + ')' };
    } finally { clearTimeout(timer); epgJob = null; }
  })();
  return epgJob;
});

// --- Appels à l'API Xtream (faits ici pour éviter les blocages du navigateur) ---
ipcMain.handle('api:get', async (_e, url) => {
  if (!/^https?:\/\//.test(url)) return { ok: false, error: 'Adresse invalide' };
  // Pour les tests uniquement : rediriger les scores vers un faux serveur
  if (process.env.MONIPTV_SCORES_BASE && url.startsWith('https://site.api.espn.com/apis/site/v2/sports/')) {
    url = process.env.MONIPTV_SCORES_BASE + url.slice('https://site.api.espn.com/apis/site/v2/sports/'.length);
  }
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 30000);
  try {
    const res = await fetch(url, { signal: ctrl.signal });
    const text = await res.text();
    if (!res.ok) return { ok: false, error: 'HTTP ' + res.status };
    try {
      return { ok: true, data: JSON.parse(text) };
    } catch {
      return { ok: false, error: 'Réponse inattendue du serveur' };
    }
  } catch (err) {
    return { ok: false, error: err.name === 'AbortError' ? 'Le serveur ne répond pas (délai dépassé)' : 'Impossible de joindre le serveur' };
  } finally {
    clearTimeout(timer);
  }
});

// --- Ouvrir un flux dans VLC (pour les formats que l'appli ne lit pas) ---
ipcMain.handle('vlc:open', (_e, url) => {
  if (!/^https?:\/\//.test(url)) return { ok: false, error: 'Adresse invalide' };
  const candidates = [
    process.env.ProgramFiles && path.join(process.env.ProgramFiles, 'VideoLAN', 'VLC', 'vlc.exe'),
    process.env['ProgramFiles(x86)'] && path.join(process.env['ProgramFiles(x86)'], 'VideoLAN', 'VLC', 'vlc.exe'),
    '/usr/bin/vlc', '/Applications/VLC.app/Contents/MacOS/VLC'
  ].filter(Boolean);
  const exe = candidates.find((p) => { try { return fs.existsSync(p); } catch { return false; } });
  if (!exe) return { ok: false, error: 'VLC n\u2019est pas installé sur ce PC (videolan.org).' };
  spawn(exe, [url], { detached: true, stdio: 'ignore' }).unref();
  return { ok: true };
});

// --- Mode compatibilité : ffmpeg convertit à la volée en H.264 ce que le lecteur ne sait pas lire ---
const http = require('http');
const crypto = require('crypto');
const { spawn } = require('child_process');
const proxy = { port: 0, token: crypto.randomBytes(16).toString('hex'), procs: new Set() };

function ffmpegPath() {
  const exe = process.platform === 'win32' ? 'ffmpeg.exe' : 'ffmpeg';
  const bundled = path.join(process.resourcesPath || '', 'ffmpeg', exe);
  if (fs.existsSync(bundled)) return bundled;
  const dev = path.join(__dirname, 'ffmpeg', exe);
  return fs.existsSync(dev) ? dev : exe; // sinon, celui du système
}

const transcodeServer = http.createServer((req, res) => {
  const u = new URL(req.url, 'http://127.0.0.1');
  const src = u.searchParams.get('u');
  if (!['/t', '/vod'].includes(u.pathname) || u.searchParams.get('k') !== proxy.token || !src || !/^https?:\/\//.test(src)) {
    res.writeHead(403); return res.end();
  }
  if (u.pathname === '/vod') return startVod(req, res, u);
  const isLive = u.searchParams.get('live') === '1';
  const mode = u.searchParams.get('mode') || 'full';
  const audioOnly = mode === 'audio';
  const ua = mode === 'copy2' ? ALT_UA : STREAM_UA;
  const input = ['-hide_banner', '-loglevel', 'error', '-nostdin', '-user_agent', ua, '-rw_timeout', '15000000'];
  if (isLive) input.push('-reconnect', '1', '-reconnect_streamed', '1', '-reconnect_delay_max', '5');
  const ss = Math.max(0, parseInt(u.searchParams.get('ss') || '0', 10) || 0);
  if (ss && !isLive) input.push('-ss', String(ss)); // reprise d'un film à l'endroit où tu t'étais arrêté
  input.push('-fflags', '+genpts+discardcorrupt', '-i', src, '-map', '0:v:0?', '-map', '0:a:0?');
  // Son seulement (AC3, E-AC3, MP2…) : l'image H.264 est gardée telle quelle, très peu gourmand
  const relay = mode === 'copy' || mode === 'copy2';
  const video = (audioOnly || relay)
    ? ['-c:v', 'copy']
    : ['-c:v', 'libx264', '-preset', 'veryfast', '-tune', 'zerolatency', '-crf', '21', '-pix_fmt', 'yuv420p', '-g', '50', '-vf', "yadif=deint=interlaced,scale='min(1920,iw)':-2"];
  // copy : on ne fait que relayer le flux (autre identité réseau), sans rien convertir
  const audio = relay ? ['-c:a', 'copy'] : ['-c:a', 'aac', '-b:a', '160k', '-ac', '2'];
  const args = [...input, ...video, ...audio, '-f', 'mpegts', 'pipe:1'];
  journal('[ffmpeg] début (' + mode + ') ' + src);
  const ff = spawn(ffmpegPath(), args, { windowsHide: true });
  let errText = '';
  ff.stderr.on('data', (d) => { if (errText.length < 2000) errText += d; });
  ff.on('exit', (code) => journal('[ffmpeg] fin (' + mode + ') code ' + code + (errText ? ' : ' + errText.trim().split(/\r?\n/).slice(-3).join(' | ') : '')));
  proxy.procs.add(ff);
  let started = false;
  ff.on('error', (e) => { journal('[ffmpeg] impossible de lancer ffmpeg : ' + e.message + ' (' + ffmpegPath() + ')'); if (!started) { res.writeHead(500); res.end(); } });
  ff.stdout.once('data', () => { started = true; });
  res.writeHead(200, { 'Content-Type': 'video/mp2t', 'Cache-Control': 'no-store' });
  ff.stdout.pipe(res);
  const stop = () => { try { ff.kill('SIGKILL'); } catch {} proxy.procs.delete(ff); };
  req.on('close', stop);
  ff.on('exit', () => { proxy.procs.delete(ff); res.end(); });
});


// --- Films et séries : pistes audio et sous-titres ---
// Lit l'en-tête du fichier (ffmpeg -i) pour connaître les langues disponibles.
const TEXT_SUBS = ['subrip', 'srt', 'ass', 'ssa', 'mov_text', 'webvtt', 'text', 'microdvd', 'subviewer'];
function parseProbe(txt) {
  const out = { duration: 0, video: null, audio: [], subs: [] };
  const d = /Duration: (\d+):(\d+):(\d+(?:\.\d+)?)/.exec(txt);
  if (d) out.duration = Math.round(+d[1] * 3600 + +d[2] * 60 + +d[3]);
  let cur = null;
  for (const line of txt.split(/\r?\n/)) {
    const m = /^\s*Stream #0:(\d+)(?:\[[^\]]*\])?(?:\(([A-Za-z]{2,3})\))?: (Video|Audio|Subtitle): ([^\s,]+)(.*)$/.exec(line);
    if (m) {
      const rest = m[5] || '';
      const tags = { def: /\(default\)/.test(rest), forced: /\(forced\)/.test(rest), vi: /\(visual impaired\)|\(descriptions\)/.test(rest), hi: /\(hearing impaired\)/.test(rest) };
      if (m[3] === 'Video') {
        if (!out.video && !/attached pic/.test(rest)) out.video = { codec: m[4] };
        cur = null; continue;
      }
      const ch = /\b(mono|stereo|5\.1|7\.1)\b/.exec(rest);
      cur = { lang: (m[2] || 'und').toLowerCase(), codec: m[4], title: '', ch: ch ? ch[1] : '', ...tags };
      if (m[3] === 'Audio') { cur.idx = out.audio.length; out.audio.push(cur); }
      else { cur.idx = out.subs.length; cur.text = TEXT_SUBS.includes(m[4]); out.subs.push(cur); }
      continue;
    }
    if (/^\s*Stream #/.test(line)) { cur = null; continue; }
    const t = /^\s+title\s*:\s*(.+)$/.exec(line);
    if (t && cur && !cur.title) cur.title = t[1].trim();
  }
  return out;
}
const probeCache = new Map();
ipcMain.handle('media:probe', (_e, src) => {
  if (!/^https?:\/\//.test(src)) return null;
  if (probeCache.has(src)) return probeCache.get(src);
  return new Promise((resolve) => {
    const ff = spawn(ffmpegPath(), ['-hide_banner', '-nostdin', '-user_agent', STREAM_UA, '-rw_timeout', '10000000', '-i', src], { windowsHide: true });
    let txt = '';
    const timer = setTimeout(() => { try { ff.kill('SIGKILL'); } catch {} }, 15000);
    ff.stderr.on('data', (d) => { txt += d; });
    ff.on('error', () => { clearTimeout(timer); resolve(null); });
    ff.on('exit', () => {
      clearTimeout(timer);
      const p = parseProbe(txt);
      if (!p.video && !p.audio.length) { journal('[pistes] lecture de l\u2019en-tête impossible : ' + txt.trim().split(/\r?\n/).slice(-1)[0]); return resolve(null); }
      journal('[pistes] ' + p.audio.length + ' audio, ' + p.subs.length + ' sous-titres, vidéo ' + (p.video ? p.video.codec : '?'));
      probeCache.set(src, p); resolve(p);
    });
  });
});

// Lecture d'un film via ffmpeg avec la langue et les sous-titres choisis.
// Une seule connexion au serveur : les sous-titres sortent du même ffmpeg, dans un fichier à côté.
const vodSessions = new Map(); // id -> { ff, outT, pos, vtt, paused }
const os = require('os');
function startVod(req, res, u) {
  const src = u.searchParams.get('u');
  const id = u.searchParams.get('id') || 'x';
  const num = (k) => { const v = parseInt(u.searchParams.get(k), 10); return Number.isFinite(v) ? v : -1; };
  const ss = Math.max(0, num('ss'));
  const a = num('a'), sub = num('s'), burn = num('b');
  const copyVideo = u.searchParams.get('vc') === 'copy' && burn < 0;
  const args = ['-hide_banner', '-loglevel', 'error', '-nostdin', '-user_agent', STREAM_UA, '-rw_timeout', '20000000'];
  if (ss) args.push('-ss', String(ss));
  args.push('-fflags', '+genpts+discardcorrupt', '-i', src);
  if (burn >= 0) {
    args.push('-filter_complex', `[0:v:0][0:s:${burn}]overlay=(W-w)/2:H-h,scale='min(1920,iw)':-2,format=yuv420p[v]`, '-map', '[v]');
  } else args.push('-map', '0:v:0');
  args.push('-map', a >= 0 ? `0:a:${a}?` : '0:a:0?');
  if (copyVideo) args.push('-c:v', 'copy');
  else { args.push('-c:v', 'libx264', '-preset', 'veryfast', '-crf', '20', '-g', '50'); if (burn < 0) args.push('-pix_fmt', 'yuv420p', '-vf', "scale='min(1920,iw)':-2"); }
  args.push('-c:a', 'aac', '-b:a', '192k', '-ac', '2', '-f', 'mpegts', 'pipe:1');
  let vtt = null;
  if (sub >= 0) {
    vtt = path.join(os.tmpdir(), 'moniptv-' + id + '-' + Date.now() + '.vtt');
    args.push('-map', `0:s:${sub}`, '-c:s', 'webvtt', '-flush_packets', '1', '-f', 'webvtt', '-y', vtt);
  }
  args.push('-progress', 'pipe:2', '-stats_period', '1');
  journal('[film] début (audio ' + a + ', sous-titres ' + (sub >= 0 ? sub : burn >= 0 ? 'incrustés ' + burn : 'non') + ', vidéo ' + (copyVideo ? 'copiée' : 'convertie') + ', à ' + ss + ' s)');
  const old = vodSessions.get(id); if (old) { try { old.ff.kill('SIGKILL'); } catch {} }
  const ff = spawn(ffmpegPath(), args, { windowsHide: true });
  const st = { ff, outT: 0, pos: 0, vtt, paused: false };
  vodSessions.set(id, st);
  proxy.procs.add(ff);
  let errText = '';
  // Ne convertit pas plus de 2 minutes d'avance : sinon le lecteur déborde
  const regulate = () => {
    const ahead = st.outT - st.pos;
    if (!st.paused && ahead > 120) { st.paused = true; ff.stdout.pause(); }
    else if (st.paused && ahead < 60) { st.paused = false; ff.stdout.resume(); }
  };
  st.regulate = regulate;
  ff.stderr.on('data', (d) => {
    const s = String(d);
    const m = /out_time_us=(\d+)/g; let r; while ((r = m.exec(s))) st.outT = Number(r[1]) / 1e6;
    if (/out_time_us/.test(s)) regulate();
    else if (errText.length < 2000) errText += s;
  });
  ff.on('error', (e) => { journal('[film] impossible de lancer ffmpeg : ' + e.message); try { res.writeHead(500); res.end(); } catch {} });
  res.writeHead(200, { 'Content-Type': 'video/mp2t', 'Cache-Control': 'no-store' });
  ff.stdout.pipe(res);
  const stop = () => { try { ff.kill('SIGKILL'); } catch {} };
  req.on('close', stop);
  ff.on('exit', (code) => {
    proxy.procs.delete(ff); res.end();
    journal('[film] fin code ' + code + (errText.trim() ? ' : ' + errText.trim().split(/\r?\n/).slice(-2).join(' | ') : ''));
  });
}
ipcMain.handle('vod:url', (_e, src, o) => {
  if (!proxy.port || !/^https?:\/\//.test(src)) return null;
  o = o || {};
  const q = new URLSearchParams({ k: proxy.token, id: String(o.id || 'modal'), ss: String(Math.max(0, Math.floor(o.ss || 0))), a: String(o.a ?? -1), s: String(o.s ?? -1), b: String(o.b ?? -1), vc: o.copyVideo ? 'copy' : 'x264', u: src });
  return `http://127.0.0.1:${proxy.port}/vod?${q}`;
});
ipcMain.on('vod:pos', (_e, id, t) => { const st = vodSessions.get(String(id)); if (st) { st.pos = Number(t) || 0; st.regulate && st.regulate(); } });
ipcMain.handle('vod:vtt', (_e, id) => {
  const st = vodSessions.get(String(id));
  if (!st || !st.vtt) return '';
  try { return fs.readFileSync(st.vtt, 'utf8'); } catch { return ''; }
});

ipcMain.handle('transcode:url', (_e, src, live, mode, ss) => {
  if (!proxy.port || !/^https?:\/\//.test(src)) return null;
  const md = ['audio', 'copy', 'copy2'].includes(mode) ? mode : 'full';
  return `http://127.0.0.1:${proxy.port}/t?k=${proxy.token}&live=${live ? 1 : 0}&mode=${md}&ss=${Math.max(0, Number(ss) || 0)}&u=${encodeURIComponent(src)}`;
});


// --- Mises à jour : l'appli regarde la dernière version publiée sur GitHub ---
// Seul le fichier app.asar (le code de l'appli, ~1,5 Mo) est téléchargé ; il remplace l'ancien au redémarrage.
const UPDATE_REPO = process.env.MONIPTV_UPDATE_REPO || 'Ixedev57/mon-iptv';
// Le dépôt contient update/latest.json (version, notes) et update/app.asar (le code de l'appli)
const UPDATE_RAW = process.env.MONIPTV_UPDATE_RAW || `https://raw.githubusercontent.com/${UPDATE_REPO}/main`;
const upd = { info: null, file: null };
function cmpVer(a, b) {
  const pa = String(a).replace(/^v/i, '').split(/[.-]/).map((x) => parseInt(x, 10) || 0);
  const pb = String(b).replace(/^v/i, '').split(/[.-]/).map((x) => parseInt(x, 10) || 0);
  for (let i = 0; i < 3; i++) if ((pa[i] || 0) !== (pb[i] || 0)) return (pa[i] || 0) - (pb[i] || 0);
  return 0;
}
const ghHeaders = { 'User-Agent': 'MonIPTV-updater', 'Cache-Control': 'no-cache' };
ipcMain.handle('update:check', async () => {
  const current = app.getVersion();
  try {
    const r = await net.fetch(`${UPDATE_RAW}/update/latest.json?t=${Date.now()}`, { headers: ghHeaders, cache: 'no-store' });
    if (r.status === 404) return { ok: true, current, update: null };
    if (!r.ok) return { ok: false, current, error: 'GitHub a répondu ' + r.status };
    const j = await r.json();
    const latest = String(j.version || '').replace(/^v/i, '');
    if (!latest || cmpVer(latest, current) <= 0) { upd.info = null; return { ok: true, current, update: null }; }
    // Si le moteur (Electron) change, il faut retélécharger l'appli complète
    const full = !j.asar || (j.electron && Number(j.electron) !== Number(process.versions.electron.split('.')[0]));
    const page = j.page || `https://github.com/${UPDATE_REPO}`;
    upd.info = { version: latest, url: j.asar && (/^https?:/.test(j.asar) ? j.asar : `${UPDATE_RAW}/${j.asar}`), size: Number(j.size) || 0, digest: j.sha256 ? 'sha256:' + j.sha256 : '', page, full: !!full };
    const notes = (Array.isArray(j.notes) ? j.notes.map((n) => '• ' + n) : String(j.notes || '').split(/\r?\n/)).filter((l) => l.trim()).slice(0, 12).join('\n');
    journal('[mise à jour] version ' + latest + ' disponible (actuelle ' + current + ')' + (full ? ', version complète nécessaire' : ''));
    return { ok: true, current, update: { version: latest, size: upd.info.size, notes, full: upd.info.full, page } };
  } catch (e) { return { ok: false, current, error: e.message }; }
});
ipcMain.handle('update:download', async (evt) => {
  const info = upd.info;
  if (!info || !info.url || info.full) return { ok: false, error: 'Aucune mise à jour à télécharger.' };
  const ofs = require('original-fs'); // fs « brut » : ne pas traiter le fichier comme une archive
  const dir = process.env.MONIPTV_UPDATE_DIR || process.resourcesPath;
  const target = path.join(dir, 'app.asar.new');
  try {
    const r = await net.fetch(info.url + (info.url.includes('?') ? '&' : '?') + 'v=' + info.version, { headers: ghHeaders, cache: 'no-store' });
    if (!r.ok) return { ok: false, error: 'Téléchargement refusé (' + r.status + ')' };
    const total = Number(r.headers.get('content-length')) || info.size || 0;
    const hash = crypto.createHash('sha256');
    const out = ofs.openSync(target, 'w');
    let got = 0, lastPct = -1;
    const reader = r.body.getReader();
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      const buf = Buffer.from(value);
      ofs.writeSync(out, buf); hash.update(buf); got += buf.length;
      const pct = total ? Math.floor((got / total) * 100) : 0;
      if (pct !== lastPct) { lastPct = pct; try { evt.sender.send('update:progress', pct); } catch {} }
    }
    ofs.closeSync(out);
    const digest = hash.digest('hex');
    if ((info.size && got !== info.size) || (info.digest && /^sha256:/.test(info.digest) && info.digest.slice(7) !== digest)) {
      try { ofs.unlinkSync(target); } catch {}
      return { ok: false, error: 'Fichier incomplet ou abîmé, réessaie.' };
    }
    upd.file = target;
    ofs.writeFileSync(target + '.json', JSON.stringify({ version: info.version, size: got }));
    journal('[mise à jour] version ' + info.version + ' téléchargée (' + got + ' octets)');
    return { ok: true };
  } catch (e) {
    try { ofs.unlinkSync(target); } catch {}
    return { ok: false, error: e.message };
  }
});
// Installation : un petit programme lancé avec le moteur de l'appli lui-même (sans fenêtre, sans terminal)
// attend que l'appli soit fermée, remplace app.asar, puis la relance.
const HELPER_SRC = `
process.noAsar = true;
const fs = require('fs'), cp = require('child_process');
const [pid, from, to, exe, bundle, logf, argsJson] = process.argv.slice(2);
const relArgs = (() => { try { return JSON.parse(argsJson || '[]'); } catch { return []; } })();
const log = (m) => { try { fs.appendFileSync(logf, new Date().toISOString() + ' [mise à jour] ' + m + '\\n'); } catch {} };
const alive = () => { try { process.kill(Number(pid), 0); return true; } catch (e) { return e.code === 'EPERM'; } };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
(async () => {
  for (let i = 0; i < 240 && alive(); i++) await sleep(250);
  await sleep(800);
  let ok = false, err = '';
  for (let i = 0; i < 60 && !ok; i++) {
    try { fs.renameSync(from, to); ok = true; }
    catch (e) { err = e.code || e.message; try { fs.copyFileSync(from, to); fs.unlinkSync(from); ok = true; } catch (e2) { err = e2.code || e2.message; await sleep(500); } }
  }
  try { fs.unlinkSync(from + '.json'); } catch {}
  log(ok ? 'fichier remplacé, relance' : 'remplacement impossible (' + err + '), relance de l\\'ancienne version');
  const env = Object.assign({}, process.env); delete env.ELECTRON_RUN_AS_NODE;
  if (bundle) {
    try { cp.execFileSync('xattr', ['-cr', bundle]); } catch {}
    try { cp.execFileSync('codesign', ['--force', '--deep', '-s', '-', bundle]); } catch {}
    cp.spawn('open', [bundle], { detached: true, stdio: 'ignore', env }).unref();
  } else cp.spawn(exe, relArgs, { detached: true, stdio: 'ignore', env }).unref();
  setTimeout(() => process.exit(0), 500);
})();
`;
function launchUpdateHelper(file) {
  const dir = path.dirname(file);
  const helper = path.join(os.tmpdir(), 'moniptv-maj.js');
  fs.writeFileSync(helper, HELPER_SRC);
  const bundle = process.platform === 'darwin' ? path.resolve(process.execPath, '..', '..', '..') : '';
  const logf = path.join(app.getPath('userData'), 'journal-lecture.txt');
  const args = [helper, String(process.pid), file, path.join(dir, 'app.asar'), process.execPath, bundle, logf, JSON.stringify(process.argv.slice(app.isPackaged ? 1 : 2))];
  spawn(process.execPath, args, { detached: true, stdio: 'ignore', windowsHide: true, env: { ...process.env, ELECTRON_RUN_AS_NODE: '1' } }).unref();
}
ipcMain.handle('update:install', () => {
  if (!upd.file) return false;
  journal('[mise à jour] installation de la version ' + (upd.info && upd.info.version) + ', redémarrage');
  launchUpdateHelper(upd.file);
  setTimeout(() => app.exit(0), 300);
  return true;
});
// Au lancement : une mise à jour téléchargée mais pas encore installée ? On l'installe maintenant.
function applyPendingUpdate() {
  if (!app.isPackaged && !process.env.MONIPTV_UPDATE_DIR) return false;
  const ofs = require('original-fs');
  const dir = process.env.MONIPTV_UPDATE_DIR || process.resourcesPath;
  const file = path.join(dir, 'app.asar.new');
  if (!ofs.existsSync(file)) return false;
  let meta = null;
  try { meta = JSON.parse(ofs.readFileSync(file + '.json', 'utf8')); } catch {}
  if (meta && cmpVer(meta.version, app.getVersion()) > 0 && ofs.statSync(file).size === meta.size) {
    journal('[mise à jour] version ' + meta.version + ' en attente : installation au lancement');
    launchUpdateHelper(file);
    app.exit(0);
    return true;
  }
  try { ofs.unlinkSync(file); } catch {}
  try { ofs.unlinkSync(file + '.json'); } catch {}
  return false;
}
// Fenêtre Scores détachée : « regarder ce match » est joué dans la fenêtre principale
ipcMain.on('scores:watch', (_e, m) => {
  if (!mainWin) return;
  if (mainWin.isMinimized()) mainWin.restore();
  mainWin.focus();
  mainWin.webContents.send('scores:watch', m);
});
ipcMain.handle('update:page', () => { if (upd.info && upd.info.page) shell.openExternal(upd.info.page); return true; });

app.on('will-quit', () => {
  for (const p of proxy.procs) { try { p.kill('SIGKILL'); } catch {} }
  for (const st of vodSessions.values()) if (st.vtt) { try { fs.unlinkSync(st.vtt); } catch {} }
});

app.whenReady().then(() => {
  if (applyPendingUpdate()) return;
  const { session } = require('electron');
  session.defaultSession.webRequest.onBeforeSendHeaders({ urls: ['http://*/*', 'https://*/*'] }, (d, cb) => {
    const h = d.requestHeaders;
    const isProxy = proxy.port && d.url.startsWith('http://127.0.0.1:' + proxy.port + '/');
    if (!isProxy && (/\/(live|movie|series|timeshift)\//.test(d.url) || /\.(m3u8|ts)(\?|$)/.test(d.url))) h['User-Agent'] = STREAM_UA;
    cb({ requestHeaders: h });
  });
  journal('--- Mon IPTV ' + app.getVersion() + ' démarre (' + process.platform + ', Electron ' + process.versions.electron + ')');
  transcodeServer.listen(0, '127.0.0.1', () => { proxy.port = transcodeServer.address().port; });
  createWindow();
});
app.on('window-all-closed', () => app.quit());
