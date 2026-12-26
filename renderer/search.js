/* Mon IPTV — recherche globale : chaînes, films et séries d'un coup.
   (Dans le Programme sport, la recherche reste celle des matchs.) */
'use strict';
const GS = { prev: 'live', q: '', token: 0, expand: {} };

function gsScore(name, q, words) {
  const n = norm(name);
  if (!n) return -1;
  if (n === q) return 100;
  if (n.startsWith(q)) return 80;
  if ((' ' + n).includes(' ' + q)) return 60;
  if (n.includes(q)) return 40;
  if (words.length > 1 && words.every((w) => n.includes(w))) return 30;
  return -1;
}
function gsFind(list, q, nameOf, extra) {
  const words = q.split(' ').filter(Boolean);
  const out = [];
  for (const x of list) {
    const s = gsScore(nameOf(x), q, words);
    if (s >= 0) out.push({ x, s: s + (extra ? extra(x) : 0) });
  }
  return out.sort((a, b) => b.s - a.s || nameOf(a.x).length - nameOf(b.x).length).map((o) => o.x);
}

async function globalSearch(raw) {
  const q = norm(raw);
  const tok = ++GS.token;
  if (q.length < 2) { leaveSearch(); return; }
  if (S.mode !== 'search') { GS.prev = S.mode; GS.expand = {}; setMode('search'); }
  GS.q = raw.trim();
  const box = $('gs-body');
  $('gs-title').textContent = 'Résultats pour « ' + GS.q + ' »';
  // Chaînes : tout de suite. Films et séries : listes complètes chargées une fois.
  const home = homeCountry();
  const chans = gsFind(S.live || [], q, (c) => c.name || '', (c) => (countryOf(c) === home ? 10 : countryOf(c) ? 0 : 5));
  let films = null, series = null;
  const draw = () => {
    if (tok !== GS.token) return;
    box.textContent = '';
    gsSection(box, 'chans', 'Chaînes', chans, gsChannel);
    gsSection(box, 'films', 'Films', films, (x) => gsTile('films', x));
    gsSection(box, 'series', 'Séries', series, (x) => gsTile('series', x));
    if (chans.length === 0 && films && series && !films.length && !series.length) box.append(el('div', 'empty', 'Rien ne correspond à « ' + GS.q + ' ».'));
  };
  draw();
  try {
    const [f, s] = await Promise.all([dLoad('films'), dLoad('series')]);
    if (tok !== GS.token) return;
    films = gsFind(f.items, q, (x) => x.name || '');
    series = gsFind(s.items, q, (x) => x.name || '');
  } catch { films = films || []; series = series || []; }
  draw();
}
function gsSection(box, key, title, items, render) {
  const sec = el('section', 'gs-sec');
  const head = el('div', 'gs-head');
  head.append(el('h2', null, title), el('span', 'gs-count', items == null ? 'Recherche…' : items.length ? String(items.length) : 'Aucun résultat'));
  sec.append(head);
  if (items && items.length) {
    const max = GS.expand[key] ? 120 : (key === 'chans' ? 8 : 12);
    const grid = el('div', key === 'chans' ? 'gs-chans' : 'gs-tiles');
    items.slice(0, max).forEach((x) => grid.append(render(x)));
    sec.append(grid);
    if (items.length > max) {
      const more = el('button', 'btn-secondary gs-more', 'Tout voir (' + items.length + ')');
      more.onclick = () => { GS.expand[key] = true; globalSearch($('search').value); };
      sec.append(more);
    }
  }
  box.append(sec);
}
function gsChannel(c) {
  const b = el('button', 'gs-ch');
  const logo = el('span', 'logo-box');
  if (c.stream_icon) { const img = new Image(); img.loading = 'lazy'; img.alt = ''; img.src = c.stream_icon; img.onerror = () => { img.remove(); logo.textContent = initials(c.name); }; logo.append(img); }
  else logo.textContent = initials(c.name);
  b.append(logo, el('span', 'nm', c.name));
  if (S.favs.has(String(c.stream_id))) b.append(starIcon());
  b.title = c.name;
  b.onclick = () => { clearSearch(); setMode('live'); renderChannels(); playLive(c); };
  b.addEventListener('contextmenu', (e) => chanContextMenu(e, c, () => globalSearch($('search').value)));
  return b;
}
function gsTile(kind, x) {
  const b = el('button', 'tile');
  const p = el('span', 'poster');
  const src = x.stream_icon || x.cover;
  if (src) { const img = new Image(); img.loading = 'lazy'; img.alt = ''; img.src = src; img.onerror = () => { img.remove(); p.textContent = 'Pas d\u2019affiche'; }; p.append(img); }
  else p.textContent = 'Pas d\u2019affiche';
  const meta = [x.genre, x.releaseDate || x.year, x.rating ? '★ ' + x.rating : ''].filter(Boolean).join(' · ');
  b.append(p, el('span', 't', x.name), el('span', 'm', meta));
  decoratePoster(p, kind, x);
  b.onclick = () => (kind === 'films' ? openFilm(x) : openSeries(x));
  b.addEventListener('contextmenu', (e) => vodContextMenu(e, kind, x, () => { p.querySelectorAll('.seen,.prog,.fav-mark').forEach((n) => n.remove()); decoratePoster(p, kind, x); }));
  return b;
}
function clearSearch() { GS.token++; $('search').value = ''; S.q = ''; }
function leaveSearch() {
  if (S.mode !== 'search') return;
  const back = GS.prev || 'live';
  setMode(back);
  if (back === 'live') renderChannels();
  else if (back === 'films' || back === 'series') renderVod(true);
}
$('search').addEventListener('keydown', (e) => { if (e.key === 'Escape' && S.mode === 'search') { clearSearch(); leaveSearch(); } });
