/* Mon IPTV — panneau Scores (résultats en direct)
   Source : flux publics d'ESPN (sans compte ni clé). */
'use strict';

const SCORE_FEEDS = [
  { sport: 'foot', path: 'soccer/fra.1', name: 'Ligue 1' },
  { sport: 'foot', path: 'soccer/uefa.champions', name: 'Ligue des champions' },
  { sport: 'foot', path: 'soccer/uefa.europa', name: 'Ligue Europa' },
  { sport: 'foot', path: 'soccer/uefa.europa.conf', name: 'Ligue Conférence' },
  { sport: 'foot', path: 'soccer/eng.1', name: 'Premier League' },
  { sport: 'foot', path: 'soccer/esp.1', name: 'LaLiga' },
  { sport: 'foot', path: 'soccer/ita.1', name: 'Serie A' },
  { sport: 'foot', path: 'soccer/ger.1', name: 'Bundesliga' },
  { sport: 'basket', path: 'basketball/nba', name: 'NBA' },
  { sport: 'tennis', path: 'tennis/atp', name: 'ATP' },
  { sport: 'tennis', path: 'tennis/wta', name: 'WTA' },
  { sport: 'hockey', path: 'hockey/nhl', name: 'NHL' },
  { sport: 'nfl', path: 'football/nfl', name: 'NFL' }
];
const SPORTS = [
  { id: 'all', label: 'Tout' }, { id: 'fav', label: 'Favoris' }, { id: 'foot', label: 'Foot' }, { id: 'basket', label: 'Basket' },
  { id: 'tennis', label: 'Tennis' }, { id: 'hockey', label: 'Hockey' }, { id: 'nfl', label: 'NFL' }
];
const SCORE_BASE = 'https://site.api.espn.com/apis/site/v2/sports/';
const feedLogAt = {};

const scoreStore = {
  get(k, d) { try { const v = localStorage.getItem(k); return v == null ? d : JSON.parse(v); } catch { return d; } },
  set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch {} }
};

/* ---------- Lecture des flux ---------- */
function frStatus(state, t, sport) {
  if (!t) return '';
  const map = { 'FT': 'Terminé', 'Final': 'Terminé', 'Full Time': 'Terminé', 'HT': 'Mi-temps', 'Halftime': 'Mi-temps', 'Postponed': 'Reporté', 'Canceled': 'Annulé', 'Cancelled': 'Annulé', 'Suspended': 'Suspendu', 'Delayed': 'Retardé', 'AET': 'Terminé (a.p.)', 'FT-Pens': 'Terminé (t.a.b.)', 'Final/OT': 'Terminé (prol.)', 'Final/SO': 'Terminé (t.a.b.)', 'End of Period': 'Fin de période', 'End of 1st': 'Fin 1re période', 'End of 2nd': 'Fin 2e période', 'End of 3rd': 'Fin 3e période', 'Retired': 'Abandon', 'Walkover': 'Forfait' };
  if (map[t]) return map[t];
  let s = t;
  s = s.replace(/^Final\b.*$/i, 'Terminé');
  s = s.replace(/(\d)(st|nd|rd|th) Quarter/i, 'Q$1').replace(/(\d)(st|nd|rd|th)\b/i, sport === 'hockey' ? 'P$1' : (sport === 'basket' || sport === 'nfl') ? 'Q$1' : '$1e');
  s = s.replace(/\bOT\b/, 'Prol.').replace(/\bHalf\b/i, 'Mi-temps').replace(/\bSet\b/i, 'Set');
  return s;
}

function teamOf(c) {
  const t = c.team || {};
  const a = c.athlete || (c.roster && c.roster.athlete) || {};
  const name = t.shortDisplayName || t.displayName || a.shortName || a.displayName || (c.roster && c.roster.shortDisplayName) || '?';
  const logo = t.logo || (t.logos && t.logos[0] && t.logos[0].href) || (a.flag && a.flag.href) || '';
  return { id: String(t.id || c.id || ''), name, full: t.displayName || a.displayName || '', loc: t.location || '', abbr: t.abbreviation || '', logo, score: c.score != null ? String(c.score) : '', winner: !!c.winner, sets: (c.linescores || []).map((l) => l.value) };
}

function parseFeed(data, feed) {
  const out = [];
  const leagueName = feed.name;
  for (const ev of (data && data.events) || []) {
    const comps = [].concat(ev.competitions || []);
    for (const g of ev.groupings || []) comps.push(...(g.competitions || []));
    const isTennis = feed.sport === 'tennis';
    for (const comp of comps) {
      const cs = comp.competitors || [];
      if (cs.length < 2) continue;
      const sObj = comp.status || ev.status || {};
      const st = sObj.type || (ev.status && ev.status.type) || {};
      const clk = typeof sObj.clock === 'number' ? sObj.clock : parseFloat(sObj.clock);
      const state = st.state || 'pre';
      const startTs = Date.parse(comp.date || comp.startDate || ev.date) || 0;
      let a, b;
      if (isTennis) { a = teamOf(cs[0]); b = teamOf(cs[1]); }
      else {
        const home = cs.find((c) => c.homeAway === 'home') || cs[0];
        const away = cs.find((c) => c.homeAway === 'away') || cs[1];
        a = teamOf(home); b = teamOf(away);
      }
      out.push({
        key: feed.path + '/' + (comp.id || ev.id),
        path: feed.path, eventId: String(ev.id || comp.id),
        sport: feed.sport,
        league: isTennis ? (ev.shortName || ev.name || leagueName) + ' · ' + leagueName : leagueName,
        state, startTs,
        status: state === 'pre' ? '' : frStatus(state, st.shortDetail || st.detail || st.description, feed.sport),
        rawStatus: st.shortDetail || st.detail || '', clock: isNaN(clk) ? null : clk, period: Number(sObj.period) || 0, displayClock: sObj.displayClock || '',
        a, b, tennis: isTennis,
        compId: String(comp.id || ev.id), rawStats: isTennis ? cs.map((c) => c.statistics || null) : null
      });
    }
  }
  return out;
}

/* ---------- Panneau ---------- */
class ScoresPanel {
  constructor(root, opts) {
    this.root = root;
    this.opts = opts || {};
    this.sport = scoreStore.get('scoresSport', 'all');
    this.pins = new Set(scoreStore.get('pins', []));
    this.matches = [];
    this.lastScores = new Map();
    this.timer = null;
    this.open = new Set();          // matchs dépliés
    this.history = [];              // instantanés des scores, pour l'affichage retardé (anti-spoil)
    this.byKey = new Map();
    this.ticker = setInterval(() => this.tick(), 1000);
    this.details = new Map();       // key -> { at, data | error }
    this.loading = false;
    this.build();
    window.addEventListener('storage', (e) => {
      if (e.key === 'pins') { this.pins = new Set(scoreStore.get('pins', [])); this.render(); }
    });
  }

  build() {
    const r = this.root; r.textContent = '';
    r.classList.add('scores');
    const head = mk('div', 'sc-head');
    head.append(mk('h2', null, 'Scores'));
    const tools = mk('div', 'sc-tools');
    if (this.opts.mode === 'docked') {
      tools.append(
        this.iconBtn('Mettre la colonne à gauche', 'M4 4h6v16H4zM14 8l-4 4 4 4', () => this.opts.onSide && this.opts.onSide('left'), 'sc-left'),
        this.iconBtn('Mettre la colonne à droite', 'M14 4h6v16h-6zM10 8l4 4-4 4', () => this.opts.onSide && this.opts.onSide('right'), 'sc-right'),
        this.iconBtn('Détacher dans une fenêtre', 'M14 4h6v6M20 4l-8 8M10 6H5a1 1 0 00-1 1v12a1 1 0 001 1h12a1 1 0 001-1v-5', () => this.opts.onDetach && this.opts.onDetach()),
        this.iconBtn('Fermer les scores', 'M6 6l12 12M18 6L6 18', () => this.opts.onClose && this.opts.onClose())
      );
    } else {
      this.topBtn = this.iconBtn('Toujours au premier plan', 'M12 17v5M8 3h8l-1 6 3 4H6l3-4z', () => this.opts.onTop && this.opts.onTop(), 'sc-top');
      tools.append(
        this.topBtn,
        this.iconBtn('Remettre dans l\u2019appli', 'M4 4h16v16H4zM14 4v16', () => this.opts.onDock && this.opts.onDock())
      );
    }
    head.append(tools);
    const chips = mk('div', 'sc-chips');
    chips.setAttribute('role', 'tablist');
    this.chipEls = SPORTS.map((s) => {
      const c = mk('button', 'sc-chip', s.label);
      c.setAttribute('role', 'tab');
      c.onclick = () => { this.sport = s.id; scoreStore.set('scoresSport', s.id); this.updateChips(); this.refresh(); };
      c.dataset.id = s.id; chips.append(c); return c;
    });
    this.list = mk('div', 'sc-list');
    this.foot = mk('div', 'sc-foot');
    r.append(head, chips, this.list, this.foot);
    this.updateChips();
  }

  iconBtn(label, d, fn, cls) {
    const b = mk('button', 'sc-icon' + (cls ? ' ' + cls : ''));
    b.setAttribute('aria-label', label); b.title = label;
    b.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="' + d + '"/></svg>';
    b.onclick = fn; return b;
  }
  setOnTop(on) { if (this.topBtn) { this.topBtn.classList.toggle('on', on); this.topBtn.setAttribute('aria-pressed', String(on)); } }
  setSide(side) {
    this.root.querySelectorAll('.sc-left,.sc-right').forEach((b) => b.classList.toggle('on', b.classList.contains('sc-' + side)));
  }
  updateChips() {
    for (const c of this.chipEls) { const on = c.dataset.id === this.sport; c.classList.toggle('on', on); c.setAttribute('aria-selected', String(on)); }
  }

  start() { this.refresh(); clearInterval(this.timer); this.timer = setInterval(() => this.refresh(), 15000); }
  stop() { clearInterval(this.timer); this.timer = null; }

  async refresh() {
    if (this.loading) return;
    this.loading = true;
    if (!this.matches.length) { this.list.textContent = ''; this.list.append(mk('div', 'sc-empty', 'Chargement des scores…')); }
    // On charge toujours les sports des matchs épinglés, même filtrés
    const pinnedSports = new Set([...this.pins].map((k) => (SCORE_FEEDS.find((f) => k.startsWith(f.path + '/')) || {}).sport));
    const feeds = SCORE_FEEDS.filter((f) => this.sport === 'all' || f.sport === this.sport || pinnedSports.has(f.sport));
    if (this.sport === 'fav' && !this.pins.size) { this.loading = false; this.matches = []; this.render(); return; }
    // La NFL fonctionne par semaine : on demande aussi explicitement les matchs du jour (heure de France et heure US)
    const ymd = (d) => '' + d.getFullYear() + pad2(d.getMonth() + 1) + pad2(d.getDate());
    const us = new Date(new Date().toLocaleString('en-US', { timeZone: 'America/New_York' }));
    const nflDates = [...new Set([ymd(new Date()), ymd(us)])];
    const getFeed = async (f) => {
      const qs = f.sport === 'nfl' ? [''].concat(nflDates.map((d) => '?dates=' + d)) : [''];
      const rs = await Promise.all(qs.map((q) => window.iptv.get(SCORE_BASE + f.path + '/scoreboard' + q).catch((e) => ({ ok: false, error: e.message }))));
      if (!rs.some((r) => r.ok)) throw new Error(rs[0].error);
      const seen = new Set(), out = [];
      for (const r of rs) if (r.ok) for (const x of parseFeed(r.data, f)) if (!seen.has(x.key)) { seen.add(x.key); out.push(x); }
      // Journal (diagnostic) : ce que la source renvoie pour la NFL, au plus une fois toutes les 5 min
      if (f.sport === 'nfl' && Date.now() - (feedLogAt[f.path] || 0) > 300e3) {
        feedLogAt[f.path] = Date.now();
        const evs = rs.map((r, i) => (qs[i] || 'défaut') + ': ' + (r.ok ? ((r.data && r.data.events) || []).length + ' évén.' + (r.data && r.data.week ? ' sem. ' + r.data.week.number : '') : 'erreur ' + r.error)).join(', ');
        const first = rs.find((r) => r.ok && r.data && r.data.events && r.data.events.length);
        const ex = first ? first.data.events.slice(0, 3).map((e) => (e.shortName || e.name) + ' ' + e.date + ' ' + (((e.status || {}).type || {}).state || '?')).join(' ; ') : '';
        try { window.iptv.log('[scores] NFL → ' + evs + ' | ' + out.length + ' matchs lus' + (ex ? ' | ' + ex : '')); } catch {}
      }
      return out;
    };
    const results = await Promise.allSettled(feeds.map(getFeed));
    const all = []; let failed = 0;
    results.forEach((r) => { if (r.status === 'fulfilled') all.push(...r.value); else failed++; });
    this.loading = false;
    if (failed === feeds.length && feeds.length) {
      this.list.textContent = '';
      this.list.append(mk('div', 'sc-empty', 'Impossible de charger les scores. Vérifie ta connexion internet.'));
      return;
    }
    const now = Date.now();
    this.needFeeds = new Set(feeds.map((f) => f.path));
    this.history.push({ at: now, matches: all, feeds: this.needFeeds });
    // On garde ce qu'il faut pour le retard choisi (+ une marge)
    const keep = now - delayMs() - 120000;
    while (this.history.length > 2 && this.history[1].at < keep) this.history.shift();
    this.applyDelayed(true);
    this.refreshOpenDetails();
  }

  // Choisit l'instantané à afficher : celui d'il y a « retard » secondes (anti-spoil)
  pickSnapshot() {
    const limit = Date.now() - delayMs();
    // Un instantané ne compte que s'il contient les sports affichés (sinon, après un changement
    // d'onglet, on montrerait pendant 30 s un ancien instantané sans les matchs de ce sport)
    const need = this.needFeeds;
    const covers = (s) => !need || !s.feeds || [...need].every((p) => s.feeds.has(p));
    let idx = -1;
    for (let i = 0; i < this.history.length; i++) if (this.history[i].at <= limit && covers(this.history[i])) idx = i;
    if (idx === -1) idx = this.history.findIndex(covers);
    if (idx === -1) idx = 0; // au démarrage : pas encore d'historique
    return idx;
  }
  applyDelayed(force) {
    if (!this.history.length) return;
    const idx = this.pickSnapshot();
    const snap = this.history[idx];
    if (!force && snap === this.shown) return;
    const prevSnap = this.history[idx - 1];
    const prevByKey = new Map(prevSnap ? prevSnap.matches.map((m) => [m.key, m]) : []);
    // Repère les scores qui viennent de changer, et si l'horloge tourne
    this.changed = new Set();
    for (const m of snap.matches) {
      const sc = m.a.score + '-' + m.b.score + '|' + m.a.sets.join(',') + m.b.sets.join(',');
      const prev = this.lastScores.get(m.key);
      if (prev != null && prev !== sc && snap !== this.shown) this.changed.add(m.key);
      this.lastScores.set(m.key, sc);
      const p = prevByKey.get(m.key);
      m.running = m.state === 'in' && m.clock != null && (m.sport === 'foot'
        ? !/half|HT|end|fin|break/i.test(m.rawStatus)
        : !!(p && p.clock != null && p.clock !== m.clock && p.period === m.period));
      m.snapAt = snap.at;
    }
    this.shown = snap;
    this.matches = snap.matches;
    this.byKey = new Map(snap.matches.map((m) => [m.key, m]));
    this.updatedAt = new Date(snap.at);
    this.render();
  }
  // Toutes les secondes : nouvel instantané à afficher ? et les horloges qui tournent
  tick() {
    if (!this.history.length) return;
    if (this.history[this.pickSnapshot()] !== this.shown) return this.applyDelayed();
    for (const el of this.list.querySelectorAll('.sc-status[data-k]')) {
      const m = this.byKey.get(el.dataset.k);
      if (m) el.textContent = clockText(m);
    }
  }

  togglePin(key) {
    if (this.pins.has(key)) this.pins.delete(key); else this.pins.add(key);
    scoreStore.set('pins', [...this.pins]);
    this.render();
  }

  render() {
    const now = Date.now();
    const bySport = (m) => this.sport === 'all' || m.sport === this.sport;
    if (this.sport === 'fav') return this.renderFavs(now);
    const pinned = this.matches.filter((m) => this.pins.has(m.key)).sort(order);
    const rest = this.matches.filter((m) => !this.pins.has(m.key) && bySport(m));
    const live = rest.filter((m) => m.state === 'in').sort(order);
    const soon = rest.filter((m) => m.state === 'pre' && m.startTs > now - 3600e3 && m.startTs < now + 36 * 3600e3).sort(order);
    const done = rest.filter((m) => m.state === 'post' && m.startTs > now - 30 * 3600e3).sort((x, y) => y.startTs - x.startTs);

    this.list.textContent = '';
    const section = (title, items, cap, cls) => {
      if (!items.length) return;
      const s = mk('section', 'sc-section' + (cls ? ' ' + cls : ''));
      const h = mk('div', 'sc-section-title', title);
      if (cls === 'sc-live') h.prepend(mk('span', 'sc-live-dot'));
      s.append(h);
      let lastLeague = null;
      for (const m of items.slice(0, cap)) {
        if (m.league !== lastLeague) { s.append(mk('div', 'sc-league', m.league)); lastLeague = m.league; }
        s.append(this.row(m));
      }
      if (items.length > cap) s.append(mk('div', 'sc-more', '+ ' + (items.length - cap) + ' autres matchs'));
      this.list.append(s);
    };
    section('Épinglés', pinned, 50, 'pinned');
    section('En direct', live, 60, 'sc-live');
    section('À venir', soon, 40);
    section('Terminés', done, 30);
    if (!this.list.childElementCount) {
      this.list.append(mk('div', 'sc-empty', 'Aucun match en ce moment pour ce sport.'));
    }
    if (!pinned.length && this.list.childElementCount) {
      this.list.prepend(mk('div', 'sc-hint', 'Astuce : clique sur l\u2019épingle d\u2019un match pour le garder en haut.'));
    }
    this.foot.textContent = this.updatedAt ? 'Mis à jour à ' + this.updatedAt.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' }) + ' · ' + footNote() : '';
  }

  // Onglet Favoris : uniquement les matchs épinglés
  renderFavs(now) {
    this.list.textContent = '';
    const pinned = this.matches.filter((m) => this.pins.has(m.key)).sort(order);
    if (!pinned.length) {
      this.list.append(mk('div', 'sc-empty', this.pins.size ? 'Tes matchs épinglés ne sont plus dans les résultats (terminés depuis plus d\u2019un jour).' : 'Aucun match en favori. Clique sur l\u2019épingle d\u2019un match pour l\u2019ajouter ici.'));
    } else {
      const groups = [['En direct', pinned.filter((m) => m.state === 'in'), 'sc-live'], ['À venir', pinned.filter((m) => m.state === 'pre')], ['Terminés', pinned.filter((m) => m.state === 'post')]];
      for (const [title, items, cls] of groups) {
        if (!items.length) continue;
        const s = mk('section', 'sc-section pinned' + (cls ? ' ' + cls : ''));
        const h = mk('div', 'sc-section-title', title);
        if (cls === 'sc-live') h.prepend(mk('span', 'sc-live-dot'));
        s.append(h);
        let last = null;
        for (const m of items) { if (m.league !== last) { s.append(mk('div', 'sc-league', m.league)); last = m.league; } s.append(this.row(m)); }
        this.list.append(s);
      }
    }
    this.foot.textContent = this.updatedAt ? 'Mis à jour à ' + this.updatedAt.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' }) + ' · ' + footNote() : '';
  }

  row(m) {
    const canOpen = m.state !== 'pre' && ['foot', 'basket', 'hockey', 'tennis', 'nfl'].includes(m.sport);
    const isOpen = canOpen && this.open.has(m.key);
    const item = mk('div', 'sc-item' + (isOpen ? ' open' : ''));
    const r = mk('div', 'sc-row' + (m.state === 'in' ? ' is-live' : '') + (this.changed && this.changed.has(m.key) ? ' flash' : ''));
    const teams = mk(canOpen ? 'button' : 'div', 'sc-teams' + (canOpen ? ' sc-open' : ''));
    if (canOpen) {
      teams.setAttribute('aria-expanded', String(isOpen));
      teams.title = isOpen ? 'Masquer les détails' : (m.sport === 'foot' || m.sport === 'hockey' ? 'Voir les buteurs, passeurs et stats' : m.sport === 'nfl' ? 'Voir les points marqués et les stats' : m.sport === 'basket' ? 'Voir les meilleurs joueurs' : 'Voir les stats du match');
      teams.onclick = () => this.toggleOpen(m);
    }
    if (m.state === 'in') {
      item.title = 'Clic droit : regarder ce match';
      item.addEventListener('contextmenu', (e) => {
        e.preventDefault();
        const lite = { key: m.key, sport: m.sport, league: m.league, startTs: m.startTs, a: m.a, b: m.b };
        if (typeof watchMatch === 'function') watchMatch(lite); else window.iptv.scoresWatch(lite);
      });
    }
    const lead = winnerSide(m);
    for (const [t, side] of [[m.a, 'a'], [m.b, 'b']]) {
      const line = mk('div', 'sc-team' + (lead === side ? ' lead' : ''));
      const logo = mk('span', 'sc-logo');
      if (t.logo) { const i = new Image(); i.alt = ''; i.loading = 'lazy'; i.src = t.logo; i.onerror = () => i.remove(); logo.append(i); }
      line.append(logo, mk('span', 'sc-name', t.name));
      if (m.tennis) {
        const sets = mk('span', 'sc-sets');
        t.sets.forEach((v) => sets.append(mk('span', null, String(v))));
        line.append(sets);
      } else if (m.state !== 'pre') line.append(mk('span', 'sc-score', t.score));
      teams.append(line);
    }
    const st = mk('div', 'sc-status' + (m.state === 'in' ? ' is-live' : ''));
    st.textContent = m.state === 'pre' ? whenText(m.startTs) : clockText(m);
    if (m.state === 'in') st.dataset.k = m.key;
    const pin = mk('button', 'sc-pin' + (this.pins.has(m.key) ? ' on' : ''));
    const pinned = this.pins.has(m.key);
    pin.setAttribute('aria-label', pinned ? 'Désépingler ce match' : 'Épingler ce match');
    pin.setAttribute('aria-pressed', String(pinned));
    pin.title = pinned ? 'Désépingler' : 'Épingler';
    pin.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 17v5M8 3h8l-1 6 3 4H6l3-4z"/></svg>';
    pin.onclick = () => this.togglePin(m.key);
    const side = mk('div', 'sc-side');
    side.append(st, pin);
    r.append(teams, side);
    item.append(r);
    if (isOpen) item.append(this.detailBox(m));
    return item;
  }

  /* ---------- Détails d'un match (dépliés dans la liste) ---------- */
  toggleOpen(m) {
    if (this.open.has(m.key)) this.open.delete(m.key);
    else { this.open.add(m.key); this.loadDetails(m); }
    this.render();
  }
  async loadDetails(m, force) {
    const cur = this.details.get(m.key) || { snaps: [] };
    if (cur.loading) return;
    const last = cur.snaps[cur.snaps.length - 1];
    if (!force && last && (m.state === 'post' || Date.now() - last.at < 14000)) return;
    cur.loading = true; this.details.set(m.key, cur);
    let r;
    if (m.tennis) {
      // Tennis : stats parfois dans le tableau des scores, sinon dans le résumé du match
      if (m.rawStats && m.rawStats.every((x) => x && x.length)) r = { ok: true, data: { _pair: m.rawStats } };
      else {
        for (const q of ['?event=' + encodeURIComponent(m.compId), '?event=' + encodeURIComponent(m.eventId) + '&competition=' + encodeURIComponent(m.compId)]) {
          r = await window.iptv.get(SCORE_BASE + m.path + '/summary' + q);
          if (r.ok && findStatPair(r.data, m)) break;
        }
      }
    } else r = await window.iptv.get(SCORE_BASE + m.path + '/summary?event=' + encodeURIComponent(m.eventId));
    cur.loading = false;
    if (r.ok) {
      cur.snaps.push({ at: Date.now(), data: r.data }); cur.error = null;
      const keep = Date.now() - delayMs() - 120000;
      while (cur.snaps.length > 2 && cur.snaps[1].at < keep) cur.snaps.shift();
    } else cur.error = r.error;
    if (this.open.has(m.key)) this.render();
  }
  refreshOpenDetails() {
    for (const m of this.matches) if (this.open.has(m.key) && m.state === 'in') this.loadDetails(m, true);
  }
  detailBox(m) {
    const box = mk('div', 'sc-detail');
    const d0 = this.details.get(m.key);
    // Même retard que les scores : pas de buteur affiché avant que tu voies le but
    const limit = Date.now() - delayMs();
    const snaps = (d0 && d0.snaps) || [];
    const snap = snaps.filter((x) => x.at <= limit).pop() || snaps[0];
    const d = snap ? { data: snap.data } : null;
    if (!d && (!d0 || !d0.error)) { box.append(mk('div', 'sc-note', 'Chargement…')); return box; }
    if (!d) { box.append(mk('div', 'sc-note', 'Détails indisponibles (' + d0.error + ').')); return box; }
    try {
      if (m.sport === 'foot') { this.footDetail(box, m, d.data); this.statsDetail(box, m, d.data); }
      else if (m.sport === 'hockey' || m.sport === 'nfl') { this.scoringDetail(box, m, d.data); this.statsDetail(box, m, d.data); }
      else if (m.sport === 'tennis') this.statsDetail(box, m, d.data);
      else this.nbaDetail(box, m, d.data);
    } catch { box.textContent = ''; box.append(mk('div', 'sc-note', 'Détails indisponibles pour ce match.')); }
    return box;
  }
  footDetail(box, m, data) {
    const goals = parseGoals(data, m);
    if (!goals.length) { box.append(mk('div', 'sc-note', m.a.score === '0' && m.b.score === '0' ? 'Pas encore de but.' : 'Buteurs non disponibles pour ce match.')); return; }
    const list = mk('div', 'sc-goals');
    for (const g of goals) {
      const line = mk('div', 'sc-goal' + (g.side === 'b' ? ' away' : ''));
      line.append(mk('span', 'sc-min', g.minute || ''));
      const who = mk('div', 'sc-who');
      const name = mk('div', 'sc-scorer');
      name.append(mk('span', 'sc-ball', '⚽'), mk('span', null, g.scorer + (g.note ? ' (' + g.note + ')' : '')));
      who.append(name);
      if (g.assist) who.append(mk('div', 'sc-assist', 'Passe D : ' + g.assist));
      line.append(who, mk('span', 'sc-tm', g.team));
      list.append(line);
    }
    box.append(list);
  }
  // Hockey : buteurs et passeurs ; NFL : touchdowns, field goals… avec le lanceur de la passe
  scoringDetail(box, m, data) {
    const plays = parseScoring(data, m);
    if (!plays.length) { box.append(mk('div', 'sc-note', (+m.a.score || 0) + (+m.b.score || 0) === 0 ? (m.sport === 'nfl' ? 'Pas encore de points marqués.' : 'Pas encore de but.') : 'Détail des points non disponible pour ce match.')); return; }
    const list = mk('div', 'sc-goals');
    for (const g of plays) {
      const line = mk('div', 'sc-goal' + (g.side === 'b' ? ' away' : ''));
      line.append(mk('span', 'sc-min', g.minute || ''));
      const who = mk('div', 'sc-who');
      const name = mk('div', 'sc-scorer');
      name.append(mk('span', 'sc-ball', m.sport === 'nfl' ? '🏈' : '🏒'), mk('span', null, g.scorer + (g.note ? ' (' + g.note + ')' : '')));
      who.append(name);
      if (g.assist) who.append(mk('div', 'sc-assist', g.assist));
      line.append(who, mk('span', 'sc-tm', g.score || g.team));
      list.append(line);
    }
    box.append(list);
  }
  // Barres de stats : chiffre de chaque côté, barre partagée avec un curseur
  statsDetail(box, m, data) {
    const rows = teamStatRows(data, m);
    if (!rows) { box.append(mk('div', 'sc-note', m.sport === 'foot' ? 'Stats du match pas encore disponibles.' : 'Stats non fournies pour ce match.')); return; }
    const wrap = mk('div', 'sc-stats');
    const head = mk('div', 'sc-st-head');
    head.append(mk('span', null, shortTeam(m.a)), mk('span', null, shortTeam(m.b)));
    wrap.append(head);
    for (const r of rows.found) {
      const row = mk('div', 'sc-st');
      const top = mk('div', 'sc-st-top');
      const av = mk('span', 'sc-st-v' + (r.a.v > r.b.v ? ' lead' : ''), r.a.d);
      const bv = mk('span', 'sc-st-v' + (r.b.v > r.a.v ? ' lead' : ''), r.b.d);
      top.append(av, mk('span', 'sc-st-lab', r.label), bv);
      const tot = r.a.v + r.b.v;
      const share = tot > 0 ? (r.a.v / tot) * 100 : 50;
      const bar = mk('div', 'sc-st-bar');
      const left = mk('span', 'sc-st-a'); left.style.width = share + '%';
      const right = mk('span', 'sc-st-b');
      const cur = mk('span', 'sc-st-cur'); cur.style.left = share + '%';
      bar.append(left, right, cur);
      row.append(top, bar);
      wrap.append(row);
    }
    box.append(wrap);
    if (rows.missing.length) box.append(mk('div', 'sc-note sc-st-miss', rows.missing.join(', ') + ' : non fourni par la source pour ce match.'));
  }
  nbaDetail(box, m, data) {
    const teams = parseTopPlayers(data, m);
    if (!teams.length) { box.append(mk('div', 'sc-note', 'Stats des joueurs non disponibles pour ce match.')); return; }
    for (const t of teams) {
      const tb = mk('div', 'sc-box');
      const head = mk('div', 'sc-box-row sc-box-head');
      head.append(mk('span', 'sc-box-name', t.team), mk('span', null, 'PTS'), mk('span', null, 'REB'), mk('span', null, 'PD'));
      tb.append(head);
      for (const p of t.players) {
        const row = mk('div', 'sc-box-row');
        row.append(mk('span', 'sc-box-name', p.name), mk('span', 'sc-box-pts', String(p.pts)), mk('span', null, String(p.reb)), mk('span', null, String(p.ast)));
        tb.append(row);
      }
      box.append(tb);
    }
  }
}

/* ---------- Points marqués : hockey et NFL ---------- */
const NFL_TYPES = { 'Touchdown': 'TD', 'Passing Touchdown': 'TD', 'Rushing Touchdown': 'TD', 'Receiving Touchdown': 'TD', 'Field Goal': 'FG', 'Field Goal Good': 'FG', 'Safety': 'Safety', 'Two-Point Conversion': '2 pts', 'Defensive Touchdown': 'TD déf.', 'Interception Return Touchdown': 'TD (interception)', 'Fumble Return Touchdown': 'TD (fumble)', 'Punt Return Touchdown': 'TD (retour de punt)', 'Kickoff Return Touchdown': 'TD (retour de kick)' };
function parseScoring(data, m) {
  if (!data) return [];
  let plays = Array.isArray(data.scoringPlays) && data.scoringPlays.length ? data.scoringPlays : ((data.plays || []).filter((p) => p.scoringPlay));
  const out = [];
  const perLab = m.sport === 'nfl' ? 'Q' : 'P';
  for (const p of plays) {
    const tid = String((p.team && p.team.id) || '');
    const side = tid && tid === String(m.b.id) ? 'b' : 'a';
    const per = (p.period && (p.period.number || p.period)) || '';
    const clock = (p.clock && (p.clock.displayValue || p.clock)) || '';
    const minute = (per ? (per > (m.sport === 'nfl' ? 4 : 3) ? 'Prol.' : perLab + per) : '') + (clock && typeof clock === 'string' ? ' ' + clock : '');
    const text = String(p.text || p.shortText || '');
    const parts = p.participants || [];
    const ath = (x) => (x && x.athlete && (x.athlete.shortName || x.athlete.displayName)) || '';
    let scorer = '', assist = '', note = '';
    if (m.sport === 'hockey') {
      const sc = parts.find((x) => /scorer/i.test(x.type || '')) || null;
      const as = parts.filter((x) => /assist/i.test(x.type || ''));
      scorer = ath(sc) || (/^(.+?)\s*\(\d+\)/.exec(text) || [, text.split(',')[0]])[1];
      const names = as.length ? as.map(ath) : ((/assists?:\s*(.+)$/i.exec(text) || [, ''])[1].split(/,\s*|\band\b/).map((s) => s.replace(/\(\d+\)/, '').trim()).filter(Boolean));
      if (/unassisted/i.test(text)) assist = 'Sans passe';
      else if (names.length) assist = 'Passes : ' + names.join(', ');
      if (/power ?play|\bPPG\b/i.test(text + ' ' + ((p.strength && p.strength.text) || ''))) note = 'sup. num.';
      else if (/short ?handed|\bSHG\b/i.test(text)) note = 'inf. num.';
      else if (/empty ?net|\bENG\b/i.test(text)) note = 'cage vide';
    } else {
      const typeText = (p.type && (p.type.text || p.type.abbreviation)) || p.scoringType && p.scoringType.displayName || '';
      note = NFL_TYPES[typeText] || (/field goal/i.test(text) ? 'FG' : /touchdown|\bTD\b|\byd (pass|run)/i.test(text + ' ' + typeText) ? 'TD' : typeText);
      const yd = /(\d+)\s*(?:Yd|Yard)s?/i.exec(text);
      if (yd) note += ', ' + yd[1] + ' yds';
      scorer = ath(parts.find((x) => /scorer|rusher|receiver|kicker/i.test(x.type || ''))) || (/^(.+?)\s+\d+\s*(?:Yd|Yard)/i.exec(text) || [, text.split(/\s+\d/)[0]])[1];
      const from = /pass from (.+?)(?:\s*\(|$)/i.exec(text);
      if (from) assist = 'Passe de ' + from[1].trim();
    }
    const hs = p.homeScore, as2 = p.awayScore;
    out.push({ side, minute: minute.trim(), scorer: (scorer || '').trim() || '?', assist, note, team: side === 'a' ? (m.a.abbr || m.a.name) : (m.b.abbr || m.b.name), score: hs != null && as2 != null ? hs + '-' + as2 : '' });
  }
  return out;
}

/* ---------- Stats d'équipe ---------- */
const STAT_DEFS = {
  foot: [
    { label: 'Possession', names: ['possessionPct', 'possession'], re: /possession/i, pct: true },
    { label: 'Tirs', names: ['totalShots', 'shots', 'shotsTotal'], re: /^(total )?shots$/i },
    { label: 'Tirs cadrés', names: ['shotsOnTarget', 'shotsOnGoal'], re: /on (target|goal)/i },
    { label: 'xG', names: ['expectedGoals', 'xG', 'xg', 'expectedGoalsTotal'], re: /expected goals|^xg$/i, dec: true },
    { label: 'Fautes', names: ['foulsCommitted', 'fouls', 'totalFouls'], re: /^fouls( committed)?$/i }
  ],
  hockey: [
    { label: 'Tirs cadrés', names: ['shotsTotal', 'shotsOnGoal', 'shots', 'totalShots'], re: /^(shots|sog|shots on goal|total shots)$/i },
    { label: 'Pénalités', names: ['penalties', 'totalPenalties', 'numberOfPenalties'], re: /^(total )?penalties$/i },
    { label: 'Minutes de pénalité', names: ['penaltyMinutes', 'pim', 'PIM'], re: /penalty minutes|^pim$/i }
  ],
  nfl: [
    { label: 'Yards gagnés', names: ['totalYards'], re: /total yards/i },
    { label: 'Yards à la passe', names: ['netPassingYards', 'passingYards'], re: /^(net )?passing( yards)?$/i },
    { label: 'Yards à la course', names: ['rushingYards'], re: /^rushing( yards)?$/i },
    { label: '1ers downs', names: ['firstDowns'], re: /(1st|first) downs/i },
    { label: '3e tentatives réussies', names: ['thirdDownEff'], re: /3rd down/i, frac: true },
    { label: 'Ballons perdus', names: ['turnovers'], re: /turnovers/i },
    { label: 'Possession', names: ['possessionTime'], re: /possession/i, time: true }
  ],
  tennis: [
    { label: 'Aces', names: ['aces', 'ace'], re: /^aces?$/i },
    { label: '1er service réussi', names: ['firstServePct', 'firstServePercentage', 'firstServe', 'firstServeIn', 'firstServesIn'], re: /(1st|first) serves?( %| in| percentage)?$/i, pct: true },
    { label: 'Doubles fautes', names: ['doubleFaults', 'doubleFault'], re: /double faults?/i },
    { label: 'Breaks', names: ['breakPointsConverted', 'breakPointsWon', 'breaksConverted', 'breakPointConversions'], re: /break points? (converted|won)|break point conversions?/i, frac: true },
    { label: 'Balles de break sauvées', names: ['breakPointsSaved', 'breakPointSaved'], re: /break points? saved/i, frac: true }
  ]
};
const shortTeam = (t) => t.abbr || t.short || t.name || '';
// Aplatit une liste de stats ESPN (simple ou groupée) en { nom: objet }
function flatStats(arr, out) {
  out = out || [];
  for (const x of arr || []) {
    if (!x || typeof x !== 'object') continue;
    if (Array.isArray(x.stats)) flatStats(x.stats, out);
    if (x.name != null && (x.displayValue != null || x.value != null)) out.push(x);
  }
  return out;
}
// Cherche n'importe où une paire de concurrents qui ont chacun des stats
function findStatPair(data, m) {
  if (!data) return null;
  if (data._pair) return data._pair;
  const teams = data.boxscore && data.boxscore.teams;
  if (Array.isArray(teams) && teams.length >= 2 && teams.every((t) => t.statistics && t.statistics.length)) {
    const byId = (id) => teams.find((t) => t.team && String(t.team.id) === String(id));
    const ta = byId(m.a.id), tb = byId(m.b.id);
    if (ta && tb) return [ta.statistics, tb.statistics];
    const home = teams.find((t) => t.homeAway === 'home'), away = teams.find((t) => t.homeAway === 'away');
    return home && away ? [home.statistics, away.statistics] : [teams[0].statistics, teams[1].statistics];
  }
  let found = null;
  const walk = (o, depth) => {
    if (found || !o || typeof o !== 'object' || depth > 7) return;
    if (Array.isArray(o)) {
      if (o.length === 2 && o.every((c) => c && Array.isArray(c.statistics) && c.statistics.length)) { found = [o[0].statistics, o[1].statistics]; return; }
      for (const c of o) walk(c, depth + 1);
      return;
    }
    for (const k of Object.keys(o)) walk(o[k], depth + 1);
  };
  walk(data, 0);
  return found;
}
function statValue(x, def) {
  const disp = String(x.displayValue != null ? x.displayValue : x.value).trim();
  const pctIn = /\((\d+(?:[.,]\d+)?)\s*%\)/.exec(disp);
  const fr = /^(\d+)\s*[\/-]\s*(\d+)/.exec(disp);
  if (def.time) { const t = /^(\d+):(\d{2})/.exec(disp); return t ? { v: +t[1] * 60 + +t[2], d: disp } : null; }
  let v, d = disp;
  if (def.pct) {
    if (pctIn) v = parseFloat(pctIn[1].replace(',', '.'));
    else if (fr) v = +fr[2] ? (+fr[1] / +fr[2]) * 100 : 0;
    else v = parseFloat(disp.replace(',', '.'));
    if (v != null && !isNaN(v) && v <= 1 && !/%/.test(disp) && typeof x.value === 'number' && x.value <= 1) v *= 100;
    d = isNaN(v) ? disp : Math.round(v) + ' %';
  } else if (def.frac && fr) { v = +fr[1]; d = fr[1] + '/' + fr[2]; }
  else { v = parseFloat(disp.replace(',', '.')); if (def.dec && !isNaN(v)) d = v.toFixed(2); }
  return isNaN(v) ? null : { v, d };
}
const loggedStatNames = new Set();
function teamStatRows(data, m) {
  const pair = findStatPair(data, m);
  if (!pair) return null;
  const fa = flatStats(pair[0]), fb = flatStats(pair[1]);
  if (!loggedStatNames.has(m.sport)) {
    loggedStatNames.add(m.sport);
    try { window.iptv.log('[scores] stats ' + m.sport + ' : ' + fa.map((x) => x.name + (x.label ? '=' + x.label : '')).join(', ')); } catch {}
  }
  const pick = (list, def) => list.find((x) => def.names.includes(x.name)) || list.find((x) => def.re.test(x.label || '') || def.re.test(x.displayName || '') || def.re.test(x.abbreviation || ''));
  const found = [], missing = [];
  for (const def of STAT_DEFS[m.sport] || []) {
    const xa = pick(fa, def), xb = pick(fb, def);
    const a = xa && statValue(xa, def), b = xb && statValue(xb, def);
    if (a && b) found.push({ label: def.label, a, b }); else missing.push(def.label);
  }
  return found.length ? { found, missing } : null;
}

/* ---------- Lecture des résumés ESPN ---------- */
// Foot : buteurs et passeurs décisifs
function parseGoals(data, m) {
  const sideOf = (teamId) => (teamId && String(teamId) === m.a.id ? 'a' : teamId && String(teamId) === m.b.id ? 'b' : null);
  const short = (n) => n || '';
  const out = [];
  const events = (data && data.keyEvents) || [];
  for (const e of events) {
    const type = ((e.type && (e.type.type || e.type.text)) || '').toLowerCase();
    const scoring = e.scoringPlay === true || /goal|but/.test(type);
    if (!scoring || /missed|manqu|disallowed|annul|saved/.test(type)) continue;
    const parts = (e.participants || []).map((p) => p.athlete && (p.athlete.shortName || p.athlete.displayName)).filter(Boolean);
    let scorer = parts[0] || '';
    let assist = parts[1] || '';
    const text = e.text || e.shortText || '';
    if (!assist) { const a = /assist(?:ed)? by ([^.,]+?)(?:\s+(?:with|following|after)\b|[.,]|$)/i.exec(text); if (a) assist = a[1].trim(); }
    if (!scorer) { const s2 = /^(?:goal!?[^.]*\.\s*)?([^(]+?)\s*\(/i.exec(text); if (s2) scorer = s2[1].trim(); }
    const own = /own/.test(type) || /own goal/i.test(text);
    const pen = /penalty/.test(type) || /penalty/i.test(text);
    const side = sideOf(e.team && e.team.id);
    out.push({ minute: (e.clock && e.clock.displayValue) || '', scorer: short(scorer) || 'But', assist: own || pen ? '' : short(assist), note: own ? 'c.s.c.' : pen ? 'pen.' : '', side, team: side === 'a' ? m.a.name : side === 'b' ? m.b.name : (e.team && (e.team.abbreviation || e.team.displayName)) || '' });
  }
  // Repli : les détails du tableau des scores
  if (!out.length) {
    const comp = data && data.header && data.header.competitions && data.header.competitions[0];
    for (const dt of (comp && comp.details) || []) {
      if (!dt.scoringPlay) continue;
      const ath = (dt.athletesInvolved || []).map((a) => a.shortName || a.displayName);
      const side = sideOf(dt.team && dt.team.id);
      out.push({ minute: (dt.clock && dt.clock.displayValue) || '', scorer: ath[0] || 'But', assist: '', note: dt.ownGoal ? 'c.s.c.' : dt.penaltyKick ? 'pen.' : '', side, team: side === 'a' ? m.a.name : side === 'b' ? m.b.name : '' });
    }
  }
  return out;
}
// NBA : les 5 meilleurs joueurs de chaque équipe (points + rebonds + passes)
function parseTopPlayers(data, m) {
  const out = [];
  for (const t of (data && data.boxscore && data.boxscore.players) || []) {
    const grp = (t.statistics || [])[0];
    if (!grp) continue;
    const keys = (grp.keys || []).map((k) => String(k).toLowerCase());
    const labels = (grp.labels || grp.names || []).map((k) => String(k).toUpperCase());
    const idx = (key, label) => { const i = keys.indexOf(key); return i !== -1 ? i : labels.indexOf(label); };
    const iP = idx('points', 'PTS'), iR = idx('rebounds', 'REB'), iA = idx('assists', 'AST');
    const num = (v) => { const n = parseInt(v, 10); return isNaN(n) ? 0 : n; };
    const players = (grp.athletes || []).filter((a) => !a.didNotPlay && a.stats && a.stats.length).map((a) => {
      const st = a.stats;
      const p = { name: (a.athlete && (a.athlete.shortName || a.athlete.displayName)) || '?', pts: num(st[iP]), reb: num(st[iR]), ast: num(st[iA]) };
      p.total = p.pts + p.reb + p.ast;
      return p;
    }).sort((x, y) => y.total - x.total || y.pts - x.pts).slice(0, 5);
    const team = (t.team && (t.team.shortDisplayName || t.team.displayName)) || '';
    if (players.length) out.push({ id: String(t.team && t.team.id), team, players });
  }
  // L'équipe à domicile en premier, comme dans la ligne du match
  return out.sort((x) => (x.id === m.a.id ? -1 : 1));
}

/* ---------- Retard anti-spoil et horloges ---------- */
function delayMs() { return Math.max(0, Number(scoreStore.get('scoreDelay', 30)) || 0) * 1000; }
function footNote() {
  const d = delayMs() / 1000;
  return (d ? 'retardé de ' + d + ' s (anti-spoil)' : 'en temps réel') + ' · actualisé toutes les 15 s';
}
const pad2 = (n) => String(n).padStart(2, '0');
// Temps de jeu affiché, qui avance (foot) ou descend (basket, hockey) seconde par seconde
function clockText(m) {
  if (m.state !== 'in' || m.clock == null) return m.status;
  const since = m.running ? Math.max(0, (Date.now() - delayMs() - m.snapAt) / 1000) : 0;
  if (m.sport === 'foot') {
    if (!m.running || /\+/.test(m.displayClock)) return m.status;
    const caps = { 1: 2700, 2: 5400, 3: 6300, 4: 7200 };
    const cap = caps[m.period] || 99999;
    const secs = Math.floor(m.clock + since);
    if (secs >= cap) return Math.round(cap / 60) + '\u2019+';
    return Math.floor(secs / 60) + ':' + pad2(secs % 60);
  }
  if (m.sport === 'basket' || m.sport === 'hockey' || m.sport === 'nfl') {
    const regular = m.sport === 'hockey' ? 3 : 4;
    const per = m.period > regular ? 'Prol.' : (m.sport === 'hockey' ? 'P' : 'Q') + m.period;
    if (!m.running && /end|fin|half|mi-temps/i.test(m.status)) return m.status;
    const left = Math.max(0, Math.ceil(m.clock - since));
    return per + ' ' + Math.floor(left / 60) + ':' + pad2(left % 60);
  }
  return m.status;
}

function order(x, y) {
  const rank = { in: 0, pre: 1, post: 2 };
  return (rank[x.state] - rank[y.state]) || (x.startTs - y.startTs);
}
function winnerSide(m) {
  if (m.state === 'pre') return null;
  if (m.a.winner) return 'a'; if (m.b.winner) return 'b';
  if (m.tennis) return null;
  const a = parseFloat(m.a.score), b = parseFloat(m.b.score);
  if (isNaN(a) || isNaN(b) || a === b) return null;
  return a > b ? 'a' : 'b';
}
function whenText(ts) {
  if (!ts) return '';
  const d = new Date(ts), now = new Date();
  const hm = d.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' });
  const day = (x) => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime();
  const diff = Math.round((day(d) - day(now)) / 864e5);
  if (diff === 0) return hm;
  if (diff === 1) return 'Demain ' + hm;
  return d.toLocaleDateString('fr-FR', { weekday: 'short', day: 'numeric' }) + ' ' + hm;
}
function mk(tag, cls, text) {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text != null) e.textContent = text;
  return e;
}
