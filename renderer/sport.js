/* Mon IPTV — Programme sport (grille TV), équipes favorites et alertes
   Les données viennent du guide TV de l'abonnement (XMLTV). */
'use strict';

const SPORT_WORDS = "sport|foot|ligue ?1|ligue ?2|ligue des champions|champions league|europa|conf[ée]rence league|premier league|laliga|liga\\b|serie a|bundesliga|coupe de france|uefa|fifa|basket|nba|euroleague|tennis|\\batp\\b|\\bwta\\b|roland|wimbledon|open d'australie|us open|hockey|\\bnhl\\b|rugby|top 14|pro d2|six nations|6 nations|handball|formule ?1|\\bf1\\b|motogp|cyclisme|tour de france|boxe|\\bufc\\b|\\bmma\\b|golf|\\bnfl\\b|biathlon|\\bmatch\\b";
const SPORT_CHANNEL = /sport|foot|bein|canal\s*\+|rmc|eurosport|dazn|l'?\s?[ée]quipe|ligue\s?1|infosport|golf|nba|tennis|rugby|automoto|sky\s?sport|espn|premier league/i;
const KINDS = [
  ['rugby', 'Rugby', /rugby|top 14|pro d2|six nations|6 nations|champions cup|challenge cup/i],
  ['tennis', 'Tennis', /tennis|\batp\b|\bwta\b|roland|wimbledon|open d'australie|us open|masters 1000|coupe davis|united cup|billie jean king/i],
  ['basket', 'Basket', /basket|\bnba\b|euroleague|betclic [ée]lite|pro a\b/i],
  ['hockey', 'Hockey', /hockey|\bnhl\b|ligue magnus/i],
  ['foot', 'Foot', /foot|soccer|ligue ?[12]\b|ligue des champions|champions league|europa|conf[ée]rence|premier league|laliga|liga\b|serie a|bundesliga|coupe de france|uefa|fifa|\bpsg\b|paris sg|paris saint/i],
  ['autre', 'Autres', /handball|formule ?1|\bf1\b|grand prix|motogp|cyclisme|tour de france|boxe|\bufc\b|\bmma\b|golf|\bnfl\b|biathlon|ski alpin|athl[ée]tisme|natation|volley|fl[ée]chettes|darts|snooker|combat/i]
];
// Championnats reconnus, par sport (l'ordre compte : du plus précis au plus large)
const SPORT_LABELS = { foot: 'Foot', basket: 'Basket', tennis: 'Tennis', hockey: 'Hockey', rugby: 'Rugby', autre: 'Autres sports' };
const COMPETITIONS = [
  ['rugby', 'Top 14', /top 14/i], ['rugby', 'Pro D2', /pro d2/i], ['rugby', 'Champions Cup', /champions cup|coupe d'europe de rugby/i],
  ['rugby', 'Six Nations', /six nations|6 nations|tournoi des (six|6)/i], ['rugby', 'Challenge Cup', /challenge cup/i], ['rugby', 'Coupe du monde de rugby', /coupe du monde de rugby/i],
  ['tennis', 'Grand Chelem', /roland|wimbledon|us open|open d'australie|australian open/i], ['tennis', 'United Cup / Coupe Davis', /united cup|coupe davis|billie jean/i],
  ['tennis', 'WTA', /\bwta\b/i], ['tennis', 'ATP', /\batp\b|masters 1000/i],
  ['basket', 'NBA', /\bnba\b/i], ['basket', 'EuroLigue', /euroleague|euroligue/i], ['basket', 'EuroCoupe', /eurocup|eurocoupe/i], ['basket', 'Betclic Élite', /betclic|pro a\b/i],
  ['hockey', 'NHL', /\bnhl\b/i], ['hockey', 'Ligue Magnus', /magnus/i],
  ['autre', 'Formule 1', /formule ?1|\bf1\b/i], ['autre', 'MotoGP', /motogp/i], ['autre', 'Cyclisme', /cyclisme|tour de france/i], ['autre', 'Handball', /handball/i],
  ['autre', 'Boxe / MMA', /boxe|\bufc\b|\bmma\b/i], ['autre', 'Golf', /golf/i], ['autre', 'NFL', /\bnfl\b|football am[ée]ricain/i], ['autre', 'Biathlon / Ski', /biathlon|ski alpin/i],
  ['foot', 'Ligue des champions', /ligue des champions|champions league/i], ['foot', 'Ligue Europa', /ligue europa|europa league/i],
  ['foot', 'Ligue Conférence', /conf[ée]rence league|ligue conf[ée]rence/i], ['foot', 'Ligue 1', /ligue ?1\b/i], ['foot', 'Ligue 2', /ligue ?2\b/i],
  ['foot', 'Premier League', /premier league/i], ['foot', 'LaLiga', /laliga|la liga|liga espagnole/i], ['foot', 'Serie A', /serie a\b|calcio/i], ['foot', 'Bundesliga', /bundesliga/i],
  ['foot', 'Coupe de France', /coupe de france/i], ['foot', 'Coupe d\u2019Angleterre', /fa cup|coupe d'angleterre|carabao/i], ['foot', 'Coupe du Roi', /coupe du roi|copa del rey/i],
  ['foot', 'Équipes nationales', /coupe du monde|euro 20\d\d|ligue des nations|[ée]liminatoires|qualifications|[ée]quipe de france|match amical/i],
  ['foot', 'Saudi Pro League', /saudi|roshn/i], ['foot', 'MLS', /\bmls\b/i]
];

const NOT_LIVE = /magazine|r[ée]sum[ée]|replay|rediff|\(r\)|talk|l'[ée]quipe du soir|journal|\bjt\b|d[ée]brief|avant-match|apr[èe]s-match|plateau|best of|les buts|highlights|documentaire|portrait|interview|m[ée]t[ée]o|t[ée]l[ée]achat|le mag\b|club\b.*\b(late|show)/i;

// Quelques équipes connues, pour reconnaître leurs différents noms dans le guide
const TEAM_ALIASES = [
  ['PSG', 'Paris SG', 'Paris Saint-Germain', 'Paris St Germain', 'Paris-SG'],
  ['OM', 'Marseille', 'Olympique de Marseille'],
  ['OL', 'Lyon', 'Olympique Lyonnais'],
  ['LOSC', 'Lille'], ['Monaco', 'AS Monaco'], ['Lens', 'RC Lens'], ['Nice', 'OGC Nice'], ['Rennes', 'Stade Rennais'],
  ['Real Madrid', 'Real'], ['Barcelone', 'Barcelona', 'Barça', 'FC Barcelone'], ['Bayern', 'Bayern Munich', 'Bayern Munchen'],
  ['Manchester City', 'Man City'], ['Manchester United', 'Man United', 'Man Utd'], ['Liverpool'], ['Arsenal'], ['Chelsea'],
  ['Juventus', 'Juve'], ['Inter', 'Inter Milan', 'Internazionale'], ['AC Milan', 'Milan AC'],
  ['Stade Toulousain', 'Toulouse'], ['Lakers', 'Los Angeles Lakers'], ['Celtics', 'Boston Celtics'], ['Canadiens', 'Montréal', 'Canadiens de Montréal']
];

// Pays des chaînes : repérés grâce aux codes habituels des listes IPTV (« FR | », « [UK] », « BE: »…)
const COUNTRIES = [
  ['FR', 'France', ['FR', 'FRA'], /france|fran[cç]ais|french/i],
  ['BE', 'Belgique', ['BE', 'BEL'], /belgique|belgium|belgie/i],
  ['CH', 'Suisse', ['CH', 'SUI', 'SWI'], /suisse|swiss|schweiz/i],
  ['CA', 'Canada', ['CA', 'CAN', 'QC'], /canada|qu[ée]bec/i],
  ['UK', 'Royaume-Uni', ['UK', 'GB', 'ENG'], /united kingdom|royaume[- ]uni|british/i],
  ['US', 'États-Unis', ['US', 'USA'], /united states|[ée]tats[- ]unis/i],
  ['DE', 'Allemagne', ['DE', 'GER', 'DEU'], /germany|allemagne|deutschland/i],
  ['ES', 'Espagne', ['ES', 'ESP'], /spain|espagne|espa[ñn]a/i],
  ['IT', 'Italie', ['IT', 'ITA'], /italy|italie|italia/i],
  ['PT', 'Portugal', ['PT', 'POR'], /portugal/i],
  ['NL', 'Pays-Bas', ['NL', 'NED'], /netherlands|pays[- ]bas|nederland/i],
  ['MA', 'Maroc', ['MA', 'MAR'], /maroc|morocco/i],
  ['DZ', 'Algérie', ['DZ', 'ALG'], /alg[ée]rie|algeria/i],
  ['TN', 'Tunisie', ['TN', 'TUN'], /tunisie|tunisia/i],
  ['AR', 'Pays arabes', ['AR', 'ARAB', 'MENA', 'KSA'], /arab|arabic|arabe/i],
  ['TR', 'Turquie', ['TR', 'TUR'], /turkey|turquie|t[üu]rkiye/i],
  ['AF', 'Afrique', ['AF', 'AFR', 'AFRICA'], /afrique|africa/i]
];
const COUNTRY_CODE_RE = COUNTRIES.map(([id, , codes]) => [id, new RegExp('(^|[\\s|:\\-\\[\\]()])(' + codes.join('|') + ')(?=$|[\\s|:\\-\\[\\]()])')]);
const countryCache = new Map();
function countryOf(ch) {
  if (countryCache.has(ch.stream_id)) return countryCache.get(ch.stream_id);
  const cat = (S.liveCats.find((c) => String(c.category_id) === String(ch.category_id)) || {}).category_name || '';
  let found = null;
  for (const text of [cat, ch.name || '']) {
    for (const [id, re] of COUNTRY_CODE_RE) if (re.test(text)) { found = id; break; }
    if (!found) for (const [id, , , re] of COUNTRIES) if (re.test(text)) { found = id; break; }
    if (found) break;
  }
  countryCache.set(ch.stream_id, found);
  return found;
}
function homeCountry() { return store.get('country', 'FR'); }
// Chaînes d'outre-mer (Antilles, Réunion…) : souvent moins stables, proposées après les autres chaînes du pays
const OVERSEAS = /outre[- ]?mer|dom[- ]?tom|\bdom\b|antilles|r[ée]union|martinique|guadeloupe|guyane|mayotte|polyn[ée]sie|cal[ée]donie|cara[iï]bes?|oc[ée]an indien|\bafrique\b/i;
function isOverseas(c) {
  const cat = ((typeof S !== 'undefined' && S.liveCats) ? (S.liveCats.find((k) => String(k.category_id) === String(c.category_id)) || {}).category_name : '') || '';
  return OVERSEAS.test((c.name || '') + ' ' + cat);
}
// Langue « naturelle » d'un championnat, quand aucune chaîne de ton pays ne le diffuse
const COMP_ORIGIN = { 'Ligue 1': 'FR', 'Ligue 2': 'FR', 'Coupe de France': 'FR', 'Top 14': 'FR', 'Pro D2': 'FR', 'Ligue Magnus': 'FR', 'Betclic Élite': 'FR',
  'Premier League': 'UK', 'Coupe d\u2019Angleterre': 'UK', 'LaLiga': 'ES', 'Coupe du Roi': 'ES', 'Serie A': 'IT', 'Bundesliga': 'DE',
  'NBA': 'US', 'NHL': 'US', 'NFL': 'US', 'MLS': 'US', 'Saudi Pro League': 'AR' };
// La chaîne à proposer pour un match : ton pays, sinon le pays du championnat, sinon la première trouvée
function bestChannel(ev) {
  const home = homeCountry();
  return ev.chans.find((c) => countryOf(c) === home && !isOverseas(c)) || ev.chans.find((c) => countryOf(c) === home) || ev.chans.find((c) => countryOf(c) === COMP_ORIGIN[ev.comp]) || ev.chans[0];
}

const norm = (s) => (s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
const escRe = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

const G = {
  teams: store.get('teams', []),         // [{ name, aliases: [] }]
  programmes: [], events: [], at: 0, loading: false, error: '', warning: '',
  day: 0, sport: store.get('gridSport', 'all'), comp: store.get('gridComp', 'all'), favOnly: false,
  alerted: new Set(store.get('alerted', [])), dismissed: new Set()
};

function aliasesFor(name) {
  const n = norm(name);
  const hit = TEAM_ALIASES.find((group) => group.some((a) => norm(a) === n));
  const list = hit ? [name, ...hit] : [name];
  return [...new Set(list.map(norm).filter((a) => a.length >= 2))];
}
function teamRegexes() {
  return G.teams.map((t) => ({ name: t.name, re: new RegExp('(^| )(' + t.aliases.map(escRe).join('|') + ')( |$)') }));
}
function keywordForMain() {
  // Les noms de tes équipes servent aussi à repérer les matchs dans le guide
  const extra = G.teams.flatMap((t) => t.aliases).map((a) => escRe(a).replace(/ /g, '[^a-z0-9]+'));
  return SPORT_WORDS + (extra.length ? '|' + extra.join('|') : '');
}

/* ---------- Chargement du guide ---------- */
async function loadSportGuide(force) {
  if (!S.creds || G.loading) return;
  G.loading = true; G.error = ''; renderGridStatus();
  const channels = {}; const sportIds = new Set();
  const catName = new Map(S.liveCats.map((c) => [String(c.category_id), c.category_name || '']));
  for (const c of S.live) {
    const id = c.epg_channel_id;
    if (!id) continue;
    (channels[id] = channels[id] || []).push(c.stream_id);
    if (SPORT_CHANNEL.test(c.name || '') || SPORT_CHANNEL.test(catName.get(String(c.category_id)) || '')) sportIds.add(id);
  }
  const u = new URL(S.base + '/xmltv.php');
  u.searchParams.set('username', S.creds.username);
  u.searchParams.set('password', S.creds.password);
  const r = await window.iptv.sportGuide({ url: u.toString(), channels, sportIds: [...sportIds], keyword: keywordForMain(), force: !!force });
  G.loading = false;
  if (!r.ok) { G.error = r.error; renderGridStatus(); if (S.mode === 'grid') renderGrid(); return; }
  G.programmes = r.programmes || []; G.at = r.at; G.warning = r.warning || '';
  if (!Object.keys(channels).length) G.warning = 'Tes chaînes n\u2019ont pas d\u2019identifiant de guide TV : la grille risque d\u2019être vide.';
  buildEvents();
  if (S.mode === 'grid') renderGrid(); else renderGridStatus();
  checkAlerts();
}

function kindOf(text) {
  for (const [id, label, re] of KINDS) if (re.test(text)) return { id, label };
  return null;
}
// Retrouve le sport et le championnat d'un programme
function classify(title, text, isFav) {
  for (const [sport, comp, re] of COMPETITIONS) if (re.test(text)) return { sport, comp };
  const kind = kindOf(text) || (isFav ? { id: 'foot' } : null);
  if (!kind) return null;
  // Sinon : le début du titre (« Ligue Magnus : … ») sert de championnat
  const m = /^([^:–|]{3,32})\s[:–|]\s/.exec(title);
  const comp = m && !/football|basket|tennis|rugby|hockey|sport/i.test(m[1].trim()) ? m[1].trim() : 'Autres compétitions';
  return { sport: kind.id, comp };
}
// Enlève le nom du sport ou du championnat en tête de titre (il est déjà affiché au-dessus)
function cleanTitle(t) {
  const m = /^[^:]{2,40}\s:\s(.+)$/.exec(t);
  return m ? m[1] : t;
}
function stripComp(t, comp) {
  const re = new RegExp('^' + escRe(comp) + '\\s*[-–:|]\\s*', 'i');
  return re.test(t) ? t.replace(re, '') : t;
}
// Les chaînes de ton pays d'abord, puis celles sans pays repéré, puis les autres pays
function sortChans(ev) {
  const home = homeCountry();
  const rank = (c) => (countryOf(c) === home ? (isOverseas(c) ? 0.5 : 0) : countryOf(c) ? 2 : 1);
  ev.chans.sort((x, y) => rank(x) - rank(y));
}
function buildEvents() {
  const byId = new Map(S.live.map((c) => [c.stream_id, c]));
  const teams = teamRegexes();
  const map = new Map();
  for (const p of G.programmes) {
    const ch = byId.get(p.sid);
    if (!ch) continue;
    const text = p.t + ' ' + p.c + ' ' + p.d;
    if (NOT_LIVE.test(p.t)) continue;
    if (p.e - p.s < 20 * 60e3) continue;
    const n = norm(text);
    const fav = teams.filter((t) => t.re.test(n)).map((t) => t.name);
    const cl = classify(p.t, text, fav.length > 0);
    if (!cl) continue;
    const key = norm(p.t) + '|' + Math.round(p.s / 60e3);
    let ev = map.get(key);
    if (!ev) { ev = { key, title: stripComp(cleanTitle(p.t), cl.comp), desc: p.d, s: p.s, e: p.e, sport: cl.sport, comp: cl.comp, fav, chans: [] }; map.set(key, ev); }
    if (!ev.chans.some((x) => x.stream_id === ch.stream_id)) ev.chans.push(ch);
  }
  for (const ev of map.values()) sortChans(ev);
  G.events = [...map.values()].sort((a, b) => a.s - b.s || (b.fav.length - a.fav.length));
}

/* ---------- Affichage de la grille ---------- */
const dayStart = (offset) => { const d = new Date(); d.setHours(0, 0, 0, 0); d.setDate(d.getDate() + offset); return d.getTime(); };
const hhmm = (ms) => new Date(ms).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' });

function renderGridStatus() {
  const st = $('grid-status'); if (!st) return;
  if (G.loading) st.textContent = 'Lecture du guide TV de ton abonnement… (ça peut prendre une minute)';
  else if (G.error) st.textContent = G.error;
  else if (G.at) st.textContent = new Date().toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' }).replace(/^./, (c) => c.toUpperCase()) + ' · guide mis à jour à ' + hhmm(G.at) + (G.warning ? ' · ' + G.warning : '');
  else st.textContent = '';
  $('grid-refresh').disabled = G.loading;
}

function dayItems() {
  const from = dayStart(G.day), to = dayStart(G.day + 1), now = Date.now();
  return G.events.filter((ev) => ev.s < to && (G.day === 0 ? ev.e > now : ev.s >= from));
}
function renderGrid() {
  renderGridStatus();
  // Jours : contrôle segmenté
  const days = $('grid-days'); days.textContent = '';
  ['Aujourd\u2019hui', 'Demain', new Date(dayStart(2)).toLocaleDateString('fr-FR', { weekday: 'short', day: 'numeric' })].forEach((label, i) => {
    const b = el('button', G.day === i ? 'on' : '', label.charAt(0).toUpperCase() + label.slice(1));
    b.setAttribute('role', 'tab'); b.setAttribute('aria-selected', String(G.day === i));
    b.onclick = () => { G.day = i; renderGrid(); };
    days.append(b);
  });
  const base = dayItems();
  // Si le championnat choisi n'a rien ce jour-là, on le garde quand même affiché dans le bouton
  $('grid-sport-label').textContent = G.sport === 'all' ? 'Tous les sports' : SPORT_LABELS[G.sport];
  $('grid-comp-btn').disabled = G.sport === 'all';
  $('grid-comp-label').textContent = G.sport === 'all' ? 'Championnat' : (G.comp === 'all' ? 'Tous les championnats' : G.comp);
  $('grid-fav-toggle').setAttribute('aria-pressed', String(G.favOnly));
  $('grid-fav-toggle').textContent = G.teams.length ? '★ Mes équipes' : '★ Ajouter mes équipes';

  const list = $('grid-list'); list.textContent = '';
  if (G.loading && !G.events.length) { list.append(el('div', 'empty', 'Lecture du guide TV de ton abonnement…')); return; }
  if (G.error && !G.events.length) { list.append(el('div', 'empty', G.error)); return; }
  const now = Date.now();
  const q = norm(S.q);
  const items = base.filter((ev) =>
    (G.sport === 'all' || ev.sport === G.sport) &&
    (G.sport === 'all' || G.comp === 'all' || ev.comp === G.comp) &&
    (!G.favOnly || ev.fav.length) &&
    (!q || norm(ev.title + ' ' + ev.comp + ' ' + ev.desc + ' ' + ev.chans.map((c) => c.name).join(' ')).includes(q)));
  // Recherche : encadré avec les chaînes de ton pays qui correspondent
  if (q) {
    const home = homeCountry();
    const homeName = (COUNTRIES.find((c) => c[0] === home) || [home, home])[1];
    const chans = S.live.filter((c) => countryOf(c) === home && norm(c.name).includes(q)).slice(0, 8);
    if (chans.length) {
      const boxEl = el('section', 'lang-box');
      const t = el('div', 'lang-box-title'); t.append(el('span', 'cc-big', home), el('span', null, 'Chaînes ' + homeName + ' pour « ' + S.q + ' »'));
      const row = el('div', 'lang-box-chans');
      const nowP = new Map();
      for (const p of G.programmes) if (p.s <= now && p.e > now) nowP.set(p.sid, p.t);
      for (const c of chans) {
        const b = el('button', 'lang-chan');
        b.append(el('b', null, c.name), el('span', null, nowP.get(c.stream_id) ? 'En ce moment : ' + nowP.get(c.stream_id) : 'Programme inconnu'));
        b.onclick = () => watch(c);
        row.append(b);
      }
      boxEl.append(t, row);
      list.append(boxEl);
    }
  }
  if (!items.length) {
    list.append(el('div', 'empty', G.favOnly ? 'Aucun match de tes équipes ce jour-là.' : 'Aucun match trouvé dans le guide pour ce choix.'));
    return;
  }
  // Groupes : en direct, puis par tranche horaire
  const groups = [];
  for (const ev of items) {
    const live = ev.s <= now && ev.e > now;
    const label = live ? 'En direct' : hhmm(ev.s).slice(0, 2) + ' h';
    let g = groups[groups.length - 1];
    if (!g || g.label !== label) { g = { label, live, items: [] }; groups.push(g); }
    g.items.push(ev);
  }
  for (const g of groups) {
    const wrap = el('section');
    wrap.append(el('div', 'grid-group-title' + (g.live ? ' now' : ''), g.label));
    const box = el('div', 'grid-group');
    for (const ev of g.items) box.append(gridRow(ev, g.live, now));
    wrap.append(box); list.append(wrap);
  }
}

// Menu « Sport » puis menu « Championnat », avec le nombre de matchs du jour
function showSportMenu() {
  if (!toggleMenu('grid-sport-btn', 'grid-sport-menu')) return;
  const menu = $('grid-sport-menu'); menu.textContent = '';
  const base = dayItems();
  menu.append(menuItem('Tous les sports', base.length, G.sport === 'all', () => setSport('all')));
  menu.append(el('div', 'menu-sep'));
  for (const id of Object.keys(SPORT_LABELS)) {
    const n = base.filter((ev) => ev.sport === id).length;
    if (!n && G.sport !== id) continue;
    menu.append(menuItem(SPORT_LABELS[id], n, G.sport === id, () => setSport(id)));
  }
}
function showCompMenu() {
  if (G.sport === 'all' || !toggleMenu('grid-comp-btn', 'grid-comp-menu')) return;
  const menu = $('grid-comp-menu'); menu.textContent = '';
  const base = dayItems().filter((ev) => ev.sport === G.sport);
  menu.append(menuItem('Tous les championnats', base.length, G.comp === 'all', () => setComp('all')));
  const counts = new Map();
  for (const ev of base) counts.set(ev.comp, (counts.get(ev.comp) || 0) + 1);
  // ordre : celui de la liste des championnats, puis les autres
  const order = COMPETITIONS.filter((c) => c[0] === G.sport).map((c) => c[1]);
  const names = [...counts.keys()].sort((a, b) => ((order.indexOf(a) + 1) || 99) - ((order.indexOf(b) + 1) || 99) || a.localeCompare(b, 'fr'));
  if (names.length) menu.append(el('div', 'menu-sep'));
  for (const c of names) menu.append(menuItem(c, counts.get(c), G.comp === c, () => setComp(c)));
  if (!names.length) menu.append(el('div', 'menu-note', 'Aucun match ce jour-là.'));
}
function setSport(id) { G.sport = id; G.comp = 'all'; store.set('gridSport', id); store.set('gridComp', 'all'); renderGrid(); }
function setComp(c) { G.comp = c; store.set('gridComp', c); renderGrid(); }
$('grid-sport-btn').onclick = (e) => { e.stopPropagation(); showSportMenu(); };
$('grid-comp-btn').onclick = (e) => { e.stopPropagation(); showCompMenu(); };
$('grid-fav-toggle').onclick = () => {
  if (!G.teams.length) return openSettings(true);
  G.favOnly = !G.favOnly; renderGrid();
};

const PLAY_SVG = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8 5.5v13l10.5-6.5z"/></svg>';
function chanBtn(c) {
  const home = homeCountry(), cc = countryOf(c);
  const b = el('button', 'grid-chan' + (cc && cc === home ? ' home' : ''));
  b.innerHTML = PLAY_SVG;
  if (cc) b.append(el('span', 'cc', cc));
  b.append(el('span', null, c.name));
  b.title = 'Regarder sur ' + c.name;
  b.onclick = () => watch(c);
  return b;
}
function gridRow(ev, live, now) {
  const r = el('div', 'grid-row' + (ev.fav.length ? ' fav' : ''));
  const time = el('div', 'grid-time');
  time.append(el('div', 'grid-start', hhmm(ev.s)), el('div', 'grid-end', hhmm(ev.e)));
  const main = el('div', 'grid-main');
  const top = el('div', 'grid-comp');
  top.append(el('span', null, (G.sport === 'all' ? SPORT_LABELS[ev.sport] + ' · ' : '') + ev.comp));
  if (live) top.append(el('span', 'grid-badge live', 'EN DIRECT'));
  else if (ev.s - now < 3600e3 && ev.s > now) top.append(el('span', 'grid-badge soon', 'Dans ' + Math.max(1, Math.round((ev.s - now) / 60e3)) + ' min'));
  for (const f of ev.fav) top.append(el('span', 'grid-badge team', '★ ' + f));
  main.append(top, el('div', 'grid-title', ev.title));
  if (ev.desc && norm(ev.desc) !== norm(ev.comp)) main.append(el('div', 'grid-desc', ev.desc));
  const chans = el('div', 'grid-chans');
  ev.chans.slice(0, 3).forEach((c) => chans.append(chanBtn(c)));
  if (ev.chans.length > 3) {
    const more = el('button', 'grid-chan more', '+' + (ev.chans.length - 3));
    more.title = ev.chans.slice(3).map((c) => c.name).join(', ');
    more.onclick = () => { chans.textContent = ''; ev.chans.forEach((c) => chans.append(chanBtn(c))); };
    chans.append(more);
  }
  r.append(time, main, chans);
  return r;
}
function watch(c) {
  $('tab-live').click();
  setTimeout(() => playLive(c), 0);
}

/* ---------- Équipes favorites ---------- */
function renderTeams() {
  const chips = $('grid-team-chips'); chips.textContent = '';
  if (!G.teams.length) chips.append(el('span', 'tertiary-text', 'Aucune équipe pour l\u2019instant.'));
  for (const t of G.teams) {
    const c = el('span', 'team-chip');
    c.append(el('span', null, t.name));
    c.title = 'Reconnu aussi comme : ' + t.aliases.join(', ');
    const x = el('button', 'team-x', '×');
    x.setAttribute('aria-label', 'Retirer ' + t.name);
    x.onclick = () => { G.teams = G.teams.filter((z) => z !== t); saveTeams(); };
    c.append(x); chips.append(c);
  }
}
function saveTeams() {
  store.set('teams', G.teams);
  renderTeams();
  buildEvents(); if (S.mode === 'grid') renderGrid();
  // Les nouveaux noms doivent aussi être cherchés dans le guide
  loadSportGuide(true);
  pollNextMatch();
}
$('team-form').addEventListener('submit', (e) => {
  e.preventDefault();
  const v = $('team-input').value.trim();
  if (!v) return;
  if (!G.teams.some((t) => norm(t.name) === norm(v))) G.teams.push({ name: v, aliases: aliasesFor(v) });
  $('team-input').value = '';
  saveTeams();
});
$('grid-refresh').onclick = () => loadSportGuide(true);

/* ---------- Prochain match de tes équipes (sous « Scores », sans notification) ----------
   Le calendrier vient d'ESPN ; la chaîne vient du guide TV de ton abonnement. */
const NM = { matches: [], at: 0, busy: false };
const FEED_ORIGIN = { 'Ligue 1': 'FR', 'Premier League': 'UK', 'LaLiga': 'ES', 'Serie A': 'IT', 'Bundesliga': 'DE', 'NBA': 'US', 'NHL': 'US', 'NFL': 'US' };
async function pollNextMatch() {
  if (NM.busy || !G.teams.length || !store.get('nextMatch', true)) return;
  NM.busy = true;
  const teams = teamRegexes();
  const found = [];
  const d = new Date(), ymd = '' + d.getFullYear() + String(d.getMonth() + 1).padStart(2, '0') + String(d.getDate()).padStart(2, '0');
  const seenKeys = new Set();
  await Promise.all(SCORE_FEEDS.flatMap((f) => ['', '?dates=' + ymd].map(async (q) => {
    const r = await window.iptv.get(SCORE_BASE + f.path + '/scoreboard' + q).catch(() => null);
    if (!r || !r.ok) return;
    for (const m of parseFeed(r.data, f)) {
      if (seenKeys.has(m.key)) continue;
      seenKeys.add(m.key);
      if (m.state === 'post') continue;
      const favA = teams.filter((t) => t.re.test(norm(m.a.name + ' ' + (m.a.full || '')))).map((t) => t.name);
      const favB = teams.filter((t) => t.re.test(norm(m.b.name + ' ' + (m.b.full || '')))).map((t) => t.name);
      if (favA.length || favB.length) found.push({ ...m, feedName: f.name, favA: favA.length > 0, favB: favB.length > 0 });
    }
  })));
  NM.matches = found.sort((x, y) => x.startTs - y.startTs);
  NM.at = Date.now(); NM.busy = false;
  checkAlerts();
}
// Retrouve le match dans le guide TV pour proposer UNE chaîne.
// Le même match a plusieurs titres selon les chaînes (« Minnesota / Oklahoma City », « Thunder at Timberwolves »…) :
// on rassemble toutes les chaînes qui le diffusent, puis on choisit selon la langue.
function channelForMatch(m) {
  const mkRe = (list) => { const l = [...new Set(list.filter(Boolean).flatMap((x) => aliasesFor(x)))]; return l.length ? new RegExp('(^| )(' + l.map(escRe).join('|') + ')( |$)') : null; };
  const side = (t) => ({ strong: mkRe([t.full, t.name]), weak: mkRe([t.loc]) });
  const A = side(m.a), B = side(m.b);
  const test = (r, n) => !!(r && r.test(n));
  const cands = new Map();
  for (const ev of G.events) {
    const gap = Math.abs(ev.s - m.startTs);
    if (gap > 75 * 60e3 || !ev.chans.length) continue;
    const n = norm(ev.title + ' ' + ev.desc);
    const sa = test(A.strong, n), sb = test(B.strong, n);
    const both = (sa || test(A.weak, n)) && (sb || test(B.weak, n));
    if (!both && !((sa || sb) && gap <= 20 * 60e3)) continue;
    for (const c of ev.chans) {
      const prev = cands.get(c.stream_id);
      if (!prev || (both && !prev.both) || gap < prev.gap) cands.set(c.stream_id, { c, both, gap });
    }
  }
  const list = [...cands.values()].sort((x, y) => (y.both - x.both) || x.gap - y.gap);
  const home = homeCountry();
  const origin = FEED_ORIGIN[m.feedName] || null;
  const inCountry = (cc) => (list.find((x) => countryOf(x.c) === cc && !isOverseas(x.c)) || list.find((x) => countryOf(x.c) === cc) || {}).c;
  // 1. ta langue ; 2. NBA / NHL / NFL : la chaîne de l'équipe (domicile d'abord) ; 3. l'anglais (US, UK, Canada)
  let pick = inCountry(home) || null;
  if (!pick && US_LEAGUE_TAG[m.feedName]) pick = teamChannels(m.a, m.feedName)[0] || teamChannels(m.b, m.feedName)[0] || null;
  if (!pick) for (const cc of [origin, 'US', 'UK', 'CA'].filter(Boolean)) { pick = inCountry(cc); if (pick) break; }
  logMatchChannel(m, list.map((x) => x.c), pick || null);
  return pick || null;
}

// Chaînes américaines dédiées à une équipe (ex. « US| NBA Lakers », « Boston Bruins HD »)
const US_LEAGUE_TAG = { NBA: 'nba', NHL: 'nhl', NFL: 'nfl' };
const TEAM_CH = new Map();
function teamChannels(t, league) {
  const tag = US_LEAGUE_TAG[league];
  if (!tag || !t || !S.live || !S.live.length) return [];
  const key = league + '|' + (t.full || t.name) + '|' + S.live.length;
  if (TEAM_CH.has(key)) return TEAM_CH.get(key);
  const nick = norm(t.name), full = norm(t.full || '');
  const nickRe = nick.length >= 3 ? new RegExp('(^| )' + escRe(nick) + '( |$)') : null;
  const tagRe = new RegExp('(^| )' + tag + '( |$)');
  const cats = new Map((S.liveCats || []).map((c) => [String(c.category_id), norm(c.category_name)]));
  const res = S.live.filter((c) => {
    const n = norm(c.name), cat = cats.get(String(c.category_id)) || '';
    if (full && full.includes(' ') && n.includes(full)) return true;
    return !!(nickRe && nickRe.test(n) && tagRe.test(n + ' ' + cat));
  }).sort((x, y) => (isOverseas(x) - isOverseas(y)) || ((countryOf(x) === 'US' ? 0 : 1) - (countryOf(y) === 'US' ? 0 : 1)));
  TEAM_CH.set(key, res);
  return res;
}
// Clic droit sur un match en direct dans Scores : on lance sa chaîne
function watchMatch(m) {
  m = { ...m, feedName: m.feedName || m.league };
  const ch = channelForMatch(m);
  if (!ch) { showToast('Aucune chaîne trouvée pour ' + m.a.name + ' – ' + m.b.name); return; }
  showToast('Lancement de ' + ch.name);
  watch(ch);
}
if (window.iptv.onScoresWatch) window.iptv.onScoresWatch((m) => watchMatch(m));
const loggedMatch = new Set();
function logMatchChannel(m, chans, pick) {
  const k = m.key + '|' + (pick ? pick.stream_id : '-') + '|' + chans.length;
  if (loggedMatch.has(k)) return;
  loggedMatch.add(k);
  const cands = chans.length ? chans.slice(0, 20).map((c) => c.name + ' (' + (countryOf(c) || '?') + ')').join(', ') : (G.events.length ? 'aucun programme trouvé dans le guide' : 'guide pas encore chargé');
  try { window.iptv.log('[prochain match] ' + m.a.name + ' - ' + m.b.name + ' (' + m.feedName + ') → ' + (pick ? pick.name : 'aucune chaîne FR/US') + ' | candidats : ' + cands); } catch {}
}
function checkAlerts() {
  const box = $('next-match');
  if (!box) return;
  const now = Date.now();
  const on = store.get('nextMatch', true) && G.teams.length;
  const isLive = (m) => m.state === 'in' || m.startTs <= now;
  // Matchs de la journée (jusqu'à 6 h du matin pour la NBA / NHL de la nuit) : en cours d'abord, puis le plus proche
  const end = new Date(); end.setHours(24 + 6, 0, 0, 0);
  const list = on ? NM.matches.filter((m) => m.state !== 'post' && (m.state === 'in' || (m.startTs < end.getTime() && m.startTs - now > -4 * 3600e3)))
    .sort((x, y) => (isLive(y) - isLive(x)) || x.startTs - y.startTs).slice(0, 3) : [];
  box.textContent = '';
  box.hidden = !list.length;
  for (const m of list) {
    const ch = channelForMatch(m);
    const card = el('button', 'nm-card');
    const mins = Math.max(1, Math.round((m.startTs - now) / 60e3));
    const live = m.state === 'in' || m.startTs <= now;
    const top = el('div', 'nm-top');
    const sameDay = new Date(m.startTs).toDateString() === new Date(now).toDateString();
    const when = live ? 'En cours' : mins <= 60 ? 'Dans ' + mins + ' min' : sameDay ? 'Aujourd\u2019hui' : 'Cette nuit';
    top.append(el('span', 'nm-star', '★'), el('span', live ? 'nm-when nm-live' : mins <= 60 ? 'nm-when' : 'nm-when nm-later', when), el('span', 'nm-league', m.feedName));
    const teams = el('div', 'nm-teams');
    teams.append(el('span', m.favA ? 'fav' : '', m.a.name), el('span', 'nm-vs', m.tennis ? 'contre' : '–'), el('span', m.favB ? 'fav' : '', m.b.name));
    const info = el('div', 'nm-info');
    info.append(el('span', 'nm-time', hhmm(m.startTs)));
    if (ch) { const c = el('span', 'nm-ch'); c.innerHTML = PLAY_SVG; c.append(ch.name); info.append(c); }
    else info.append(el('span', 'nm-noch', 'Chaîne non trouvée'));
    card.append(top, teams, info);
    if (ch) { card.title = 'Regarder sur ' + ch.name; card.onclick = () => watch(ch); }
    else { card.title = 'Pas de chaîne pour ce match dans le guide de ton abonnement'; card.onclick = () => $('btn-scores').click(); }
    box.append(card);
  }
}
setInterval(checkAlerts, 30e3);
setInterval(pollNextMatch, 3 * 60e3);
setTimeout(pollNextMatch, 4000);
// Le guide est relu au plus une fois toutes les 12 h (cache sur le PC)
setInterval(() => loadSportGuide(false), 3 * 3600e3);

/* ---------- Réglage du pays ---------- */
(function initCountry() {
  const sel = $('country-select');
  for (const [id, name] of COUNTRIES) { const o = document.createElement('option'); o.value = id; o.textContent = name; sel.append(o); }
  sel.value = homeCountry();
  sel.onchange = () => { store.set('country', sel.value); G.events.forEach(sortChans); if (S.mode === 'grid') renderGrid(); checkAlerts(); };
})();
