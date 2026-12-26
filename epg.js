// Mon IPTV — guide TV (XMLTV) : téléchargement, tri des programmes utiles, cache sur le PC
'use strict';
const fs = require('fs');

const ENT = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" };
function decodeXml(s) {
  return (s || '').replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
    .replace(/&(#x[0-9a-f]+|#\d+|\w+);/gi, (m, e) => {
      if (e[0] === '#') return String.fromCodePoint(e[1].toLowerCase() === 'x' ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10));
      return ENT[e] != null ? ENT[e] : m;
    }).trim();
}
// "20261225200000 +0100" -> millisecondes
function xmltvTime(s) {
  const m = /^(\d{4})(\d{2})(\d{2})(\d{2})(\d{2})(\d{2})?\s*([+-]\d{4})?/.exec(s || '');
  if (!m) return 0;
  const utc = Date.UTC(+m[1], +m[2] - 1, +m[3], +m[4], +m[5], +(m[6] || 0));
  if (!m[7]) return utc;
  const sign = m[7][0] === '-' ? -1 : 1;
  const off = sign * (parseInt(m[7].slice(1, 3), 10) * 60 + parseInt(m[7].slice(3), 10));
  return utc - off * 60000;
}
const attr = (tag, name) => { const m = new RegExp(name + '="([^"]*)"').exec(tag); return m ? decodeXml(m[1]) : ''; };
const inner = (block, name) => { const m = new RegExp('<' + name + '\\b[^>]*>([\\s\\S]*?)</' + name + '>').exec(block); return m ? decodeXml(m[1]) : ''; };

/**
 * Lit le XMLTV en flux (il peut faire des centaines de Mo) et ne garde que
 * les programmes des chaînes demandées, entre from et to.
 * channels : { [epg_channel_id]: [stream_id, ...] }
 */
async function fetchXmltv(url, channels, from, to, signal, keep, onProgress) {
  const res = await fetch(url, { signal });
  if (!res.ok) throw new Error('HTTP ' + res.status);
  const want = new Map(Object.entries(channels).map(([k, v]) => [k.toLowerCase(), v]));
  const out = [];
  const dec = new TextDecoder('utf-8');
  let buf = '';
  let seen = 0;
  const reader = res.body.getReader();
  const total = Number(res.headers.get('content-length')) || 0;
  let read = 0, lastTick = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (value) {
      buf += dec.decode(value, { stream: true });
      read += value.length;
      if (onProgress && Date.now() - lastTick > 250) { lastTick = Date.now(); onProgress(read, total); }
    }
    let end;
    while ((end = buf.indexOf('</programme>')) !== -1) {
      const start = buf.lastIndexOf('<programme', end);
      const block = start === -1 ? '' : buf.slice(start, end);
      buf = buf.slice(end + 12);
      if (!block) continue;
      seen++;
      const head = block.slice(0, block.indexOf('>') + 1);
      const sids = want.get(attr(head, 'channel').toLowerCase());
      if (!sids) continue;
      const s = xmltvTime(attr(head, 'start')), e = xmltvTime(attr(head, 'stop'));
      if (!s || e < from || s > to) continue;
      const cats = [];
      block.replace(/<category\b[^>]*>([\s\S]*?)<\/category>/g, (_m, c) => { cats.push(decodeXml(c)); return ''; });
      const p = { t: inner(block, 'title'), d: inner(block, 'sub-title') || inner(block, 'desc'), c: cats.join(' · '), s, e };
      if (keep && !keep(p, attr(head, 'channel').toLowerCase())) continue;
      if (p.d.length > 300) p.d = p.d.slice(0, 300) + '…';
      for (const sid of sids) out.push({ ...p, sid });
    }
    // garde-fou si le fichier n'a pas de </programme> pendant longtemps
    if (buf.length > 4e6) buf = buf.slice(-1e6);
    if (done) break;
  }
  return { programmes: out, seen };
}

module.exports = { fetchXmltv, xmltvTime, decodeXml };
