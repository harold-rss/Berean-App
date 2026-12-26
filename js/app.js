// Berean: ask what Berean has learned. Read-only over his notes (SCOPE.md).
// Views: Ask (question + answer pool), Library, Connection. One detail sheet
// (a bottom sheet on a phone, a side panel on a wide screen) opens any doctrine,
// principle, question, answer, finding, topic or verse; links inside it open the next.

import { db } from './db.js';
import { sync, loadIndex } from './sync.js';
import { prepare, ask, words, stem, conceptMap } from './search.js';
import { RELEASE } from './version.js';
import { swipeToClose } from './swipe.js';

const $ = (id) => document.getElementById(id);
const DEFAULT_REPO = 'harold-rss/Berean-App-Data';
const SIZES = [0.94, 1.0, 1.08, 1.18, 1.3];

let cfg = null;      // {repo, token}
let P = null;        // the prepared index
let terms = null;    // stems of the current question, for highlighting
let stack = [];      // what the detail sheet shows, for its own Back
let libTab = 'd';
let mapAt = { q: null, r: null, pick: 0, more: false }; // the concept map's question, its results and the concept chosen

// ---------- small helpers ----------

const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

// A short note at the bottom. With an action it gets a button and stays until it is used.
function toast(msg, ms = 2600, action = null) {
  const t = $('toast');
  t.textContent = msg;
  if (action) {
    const b = document.createElement('button');
    b.textContent = action.label;
    b.addEventListener('click', () => { t.classList.add('hidden'); action.run(); });
    t.append(b);
  }
  t.classList.remove('hidden');
  clearTimeout(toast.t);
  if (ms) toast.t = setTimeout(() => t.classList.add('hidden'), ms);
}

const calm = matchMedia('(prefers-reduced-motion: reduce)'); // the phone's "remove animations"
const wide = matchMedia('(min-width: 1000px)');              // details open beside the page, not over it
const railed = matchMedia('(max-width: 700px)');             // the concept map runs down one line
const say = (msg) => { $('live').textContent = msg; };       // read out by a screen reader
const num = (n) => String(n).replace(/\B(?=(\d{3})+$)/g, '\u00a0'); // 2 935, never split over two lines

const KIND = { d: 'Doctrine', r: 'Reasoning', q: 'Question', a: 'Answer', f: 'Finding', t: 'Topic' };

function verseText(key) {
  const v = P.index.verses[key];
  return v ? (v[1] || v[0]) : '';
}

// "2kgs-21-1--23-30" in study/12-2-kings -> "2 Kgs 21:1–23:30"
function passage(it) {
  const ab = P.refs.abbr.get(it.b) || '';
  const m = it.passage.match(/(\d+)-(\d+)--(\d+)-(\d+)$/);
  if (!m) return ab;
  return m[1] === m[3] ? `${ab} ${m[1]}:${m[2]}–${m[4]}` : `${ab} ${m[1]}:${m[2]}–${m[3]}:${m[4]}`;
}

function title(id) {
  const it = P.items[id];
  switch (it.k) {
    case 'd': return `D${it.n}`;
    case 'r': return `R${it.n}`;
    case 'a': return `Answer ${String(it.n).padStart(3, '0')}`;
    case 'f': return `Session ${it.s} · ${it.i}`;
    case 't': return it.text;
    default: return id;
  }
}

// ---------- his notes as linked text ----------

// Inline: refs become verse links, D/R numbers and Q labels become item links,
// **bold** and `words` keep their look, question words are marked.
function inline(text, defBook) {
  let html = '';
  for (const p of P.refs.scan(text, defBook)) {
    if (typeof p === 'string') { html += plain(p, defBook); continue; }
    let known = p.keys.filter((k) => P.index.verses[k]);
    if (!known.length && defBook) { // no such verse in the carried book: try the note's own book
      const ab = P.refs.abbr.get(defBook);
      known = p.keys.map((k) => k.replace(/^.+? (\d+:\d+)$/, `${ab} $1`)).filter((k) => P.index.verses[k]);
    }
    html += known.length
      ? `<a class="ref" role="button" tabindex="0" data-v="${esc(known.join('|'))}">${esc(p.text)}</a>`
      : esc(p.text);
  }
  return html;
}

function plain(s, defBook) {
  let h = esc(s);
  if (terms && terms.size) {
    h = h.replace(/[A-Za-zĀ-ɏḀ-ỿ’']{3,}/g, (w) => {
      const ws = words(w);
      return ws.length && terms.has(stem(ws[0])) ? `<mark>${w}</mark>` : w;
    });
  }
  h = h.replace(/\*\*(.+?)\*\*/g, '<b>$1</b>').replace(/`([^`]+)`/g, '<i class="w">$1</i>');
  h = h.replace(/\b([DR])(\d+)\b/g, (m, k, n) => (P.items[k + n] ? `<a class="lk" role="button" tabindex="0" data-id="${k + n}">${m}</a>` : m));
  h = h.replace(/(^|[^\w-])(?:([1-3]?\s?[A-Z][a-z]+)\s)?Q(\d+)\b/g, (m, pre, b, n) => {
    const bn = b ? P.refs.lookup(b) : defBook;
    const id = bn && `${P.refs.abbr.get(bn)} Q${n}`;
    if (!id || !P.items[id]) return m;
    return `${pre}<a class="lk" role="button" tabindex="0" data-id="${esc(id)}">${b ? b + ' ' : ''}Q${n}</a>`;
  });
  return h;
}

// Block: lines of markdown (headings, bullets, paragraphs) with inline links.
function block(text, defBook) {
  const out = [];
  let list = false;
  for (const raw of String(text || '').split('\n')) {
    const line = raw.trimEnd();
    const li = line.match(/^\s*[-*]\s+(.*)$/);
    if (li) {
      if (!list) { out.push('<ul>'); list = true; }
      out.push(`<li>${inline(li[1], defBook)}</li>`);
      continue;
    }
    if (list) { out.push('</ul>'); list = false; }
    if (!line.trim()) continue;
    const h = line.match(/^#{1,4}\s+(.*)$/);
    out.push(h ? `<h4>${inline(h[1], defBook)}</h4>` : `<p>${inline(line, defBook)}</p>`);
  }
  if (list) out.push('</ul>');
  return out.join('');
}

// ---------- cards ----------

function vlist(keys, n = 3) {
  const ks = keys.filter((k) => P.index.verses[k]).slice(0, n);
  if (!ks.length) return '';
  return `<div class="vlist">${ks.map((k) => `<div class="vfull"><a class="vr ref" role="button" tabindex="0" data-v="${esc(k)}">${esc(k)}</a><p class="vt">${esc(verseText(k))}</p></div>`).join('')}</div>`;
}

function card(id) {
  const it = P.items[id];
  const open = `class="card k-${it.k}" data-id="${esc(id)}"`;
  const tag = (t) => `<button class="id" aria-label="Open ${esc(t)}">${esc(t)}</button>`;
  switch (it.k) {
    case 'd': return `<article ${open}><div class="meta">${tag(`D${it.n}`)}<span class="tp">${esc(it.topic)}</span>${it.sure ? `<span class="sure">${esc(it.sure)}</span>` : ''}</div>
      <div class="body">${inline(it.text, it.b)}</div>${it.refs ? `<div class="refs">${inline(it.refs, it.b)}</div>` : ''}${vlist(it.v)}</article>`;
    case 'r': return `<article ${open}><div class="meta">${tag(`R${it.n}`)}<span>${esc(it.state)}</span></div>
      <div class="body">${inline(it.text, it.b)}</div></article>`;
    case 'a': return `<article ${open}><div class="meta">${tag(title(id))}<span>asked</span></div>
      <div class="body">${inline(it.asked, null)}</div></article>`;
    case 'f': return `<article ${open}><div class="meta">${tag(`Session ${it.s}`)}<span>${esc(passage(it))}</span><span>finding ${it.i}</span></div>
      <div class="body clamp">${inline(it.text.replace(/^\*\*\d+\.\s*/, '**'), it.b)}</div></article>`;
    case 'q': return `<article ${open}><div class="meta">${tag(id)}<span>${esc(it.kind)}</span></div>
      <div class="body clamp">${inline(it.text, it.b)}</div></article>`;
    case 't': return `<article ${open}><div class="meta">${tag('Topic')}<span>${it.l.length} ${it.l.length === 1 ? 'doctrine' : 'doctrines'}</span></div>
      <div class="body">${esc(it.text)}</div></article>`;
    default: return '';
  }
}

function verseChip(key) {
  return `<button class="verse" data-v="${esc(key)}"><span class="vr">${esc(key)}</span><span class="vt">${esc(verseText(key))}</span></button>`;
}

// ---------- Ask ----------

function renderHome() {
  const all = Object.entries(P.items);
  const n = (k) => all.filter(([, x]) => x.k === k).length;
  const stat = (k, one, many) => { const c = n(k); return `<button class="stat" data-lib="${k}"><b>${num(c).replace(/\u00a0/g, ' ')}</b><span>${c === 1 ? one : many}</span></button>`; };
  // A few questions he has answered, to start from; a different three each day.
  const asked = all.filter(([, x]) => x.k === 'a' && x.asked).map(([, x]) => x.asked.trim());
  const day = Math.floor(Date.now() / 864e5) * 3;
  const three = asked.length > 3 ? [0, 1, 2].map((i) => asked[(day + i) % asked.length]) : asked;
  const topics = all.filter(([, x]) => x.k === 't')
    .map(([id, x], i) => `<button class="chip c${i % 5}" data-id="${esc(id)}">${esc(x.text)}<b>${x.l.length}</b></button>`).join('');
  $('home').innerHTML = `<div class="stats">${stat('d', 'doctrine', 'doctrines')}${stat('r', 'principle', 'principles')}${stat('q', 'question', 'questions')}${stat('a', 'answer', 'answers')}</div>
    <p class="count">Drawn from ${num(n('f'))} findings and ${num(Object.keys(P.index.verses).length)} verses.</p>
    ${three.length ? `<section class="group"><h2>He has answered</h2><div class="tries">${three.map((q) => `<button class="try" data-ask="${esc(q)}"><span>${esc(q.replace(/\*\*|`/g, ''))}</span>
      <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12h14M13 6l6 6-6 6"/></svg></button>`).join('')}</div></section>` : ''}
    ${topics ? `<section class="group"><h2>By topic</h2><div class="chips">${topics}</div></section>` : ''}`;
  $('home').removeAttribute('aria-busy');
}

// The history: each question asked is one Back step. While you type, one entry follows the text;
// Enter settles it, and the next question gets an entry of its own.
function keep(q, push, live) {
  if (!push && !live) return;
  const now = history.state || {};
  if (now.sheet) closeSheets(); // a new question with the side panel open (PC)
  const state = live ? { view: 'ask', q, live: true } : { view: 'ask', q };
  if (now.live || now.sheet) history.replaceState(state, '');
  else if (now.view !== 'ask' || now.q !== q) history.pushState(state, '');
}

function runAsk(q, push = true, live = false) {
  q = q.trim();
  if (!P) return; // still opening his notes; start() asks again
  if (!live) $('ask-in').value = q; // while typing, the box is left exactly as typed
  fit();
  const first = !here.q; // from the home screen
  here.q = q;
  document.body.classList.toggle('asked', !!q);
  $('ask-clear').hidden = !$('ask-in').value;
  document.title = q ? `${q.length > 60 ? q.slice(0, 60) + '…' : q} · Berean` : 'Berean';
  if (!q) { terms = null; mapAt.q = null; $('results').innerHTML = ''; $('home').classList.remove('hidden'); keep(q, push, live); return; }
  const r = ask(P, q);
  terms = r.terms;
  $('home').classList.add('hidden');
  const g = r.groups;
  const sec = (name, list, f) => (list.length ? `<section class="group"><h2>${name} <small>${list.length}</small></h2>${list.map(f).join('')}</section>` : '');
  let html = '';
  // The concept map: your words, the concept he can answer, what ties to it, the verses.
  if (mapAt.q !== q) { mapAt.pick = 0; mapAt.more = false; }
  mapAt.q = q; mapAt.r = r;
  const map = mapHtml();
  if (map) html += `<section class="group cmap-sec" id="cmap-sec">${map}</section>`;
  // Everything else waits behind one button, so the map fills the screen (Harold, 2026-12-11).
  let more = sec('Doctrines', g.d, (x) => card(x.id));
  more += g.v.length ? `<section class="group"><h2>Verses it lights up <small>${g.v.length}</small></h2><div class="verses">${g.v.map((x) => verseChip(x.key)).join('')}</div></section>` : '';
  more += sec('His answers', g.a, (x) => card(x.id));
  more += sec('From his sessions', g.f, (x) => card(x.id));
  more += sec('Reasoning', g.r, (x) => card(x.id));
  more += sec('Questions he holds', g.q, (x) => card(x.id));
  more += sec('Topics', g.t, (x) => card(x.id));
  const n = Object.values(g).reduce((t, l) => t + l.length, 0);
  const hasMap = html.includes('id="cmap"');
  if (more) html += hasMap
    ? `<button class="more-btn" id="more-btn" aria-expanded="${mapAt.more}">${mapAt.more ? 'Hide' : 'Show'} all ${n} results</button><div id="more"${mapAt.more ? '' : ' hidden'}>${more}</div>`
    : more;
  $('results').innerHTML = more || hasMap ? html : `<div class="none"><h2>No match</h2>
    <p>No note of his shares words with that. Try other words, a verse like Gen 1:27, or a doctrine number like D12.</p></div>`;
  say(n ? `${n} results` : 'Nothing found');
  keep(q, push, live);
  if (!live) window.scrollTo(0, 0);
  // The levels light up one after the other, but not on every key as you type.
  if ((!live || first) && !calm.matches) $('cmap')?.classList.add('enter');
  fitGrow();
  drawMap();
}

// ---- The concept map (Harold, 2026-12-11) ----
// Level 1 your words, 2 the concept, 3 what ties to it, 4 the verses. Lines are drawn after
// layout: orange where the same word sits on two levels, navy for a link or a citation.
const clip = (t, n) => (t.length > n ? t.slice(0, n).replace(/\s+\S*$/, '') + '…' : t);
const MAIN_TEXT = (it) => (it.k === 'a' ? it.asked : it.k === 'q' ? it.text.replace(/^\([^)]*(?:\([^)]*\)[^)]*)*\)[.*\s]*/, '') : it.text)
  .replace(/\*\*|`/g, '');
const TAG = (id) => { const it = P.items[id]; return it.k === 'a' || it.k === 'f' ? title(id) : it.k === 't' ? 'Topic' : id; };

function mapHtml() {
  const m = conceptMap(P, mapAt.r, mapAt.q, mapAt.pick);
  if (!m.mid.length && !m.bot.length && !m.concept) return '';
  const tok = (t, lv) => (t.cue ? `<span class="mt cue" title="${t.cue === 'num' ? 'Looks for notes with numbers' : 'Looks for notes with times'}">${esc(t.t)}</span>`
    : t.s || t.ref
    ? `<span class="mt${t.hit ? ' hit' : ''}${t.down ? ' dn' : ''}" data-lv="${lv}"${t.s ? ` data-s="${esc(t.s)}"` : ''}${t.q && t.q !== t.s ? ` data-q="${esc(t.q)}" title="Related to your word"` : ''}${t.ref ? ` data-ref="${esc(t.ref.join('|'))}"` : ''}>${esc(t.t)}</span>`
    : esc(t.t));
  // A question mark or comma stays on the line of the boxed word before it.
  const line = (toks, lv) => {
    let out = '';
    for (let i = 0; i < toks.length; i++) {
      const t = toks[i], next = toks[i + 1];
      const boxed = t.hit || t.ref || t.cue;
      const p = boxed && next && !next.s && !next.ref && !next.cue ? next.t.match(/^[^\s\w]+/)?.[0] : null;
      if (!p) { out += tok(t, lv); continue; }
      out += `<span class="nb">${tok(t, lv)}${esc(p)}</span>${esc(next.t.slice(p.length))}`;
      i++;
    }
    return out;
  };
  const c = m.concept;
  const grow = (name) => `<button class="mgrow" aria-expanded="false" aria-label="Show all of ${esc(name)}" data-grow>+</button>`;
  const swap = m.cands.length > 1 ? `<span class="mswap"><span>or</span>${m.cands.map((id, i) => i === m.pick ? ''
    : `<button class="mchip" data-pick="${i}" title="${esc(clip(MAIN_TEXT(P.items[id]), 200))}">${esc(TAG(id))}: ${esc(clip(MAIN_TEXT(P.items[id]), 34))}</button>`).join('')}</span>` : '';
  // Why a card is here, in words: seen on a phone (where no lines are drawn) and read out by a screen reader.
  const wordOf = new Map();
  for (const t of [...m.q, ...(c ? c.toks : [])]) if (t.s && !wordOf.has(t.s)) wordOf.set(t.s, t.t.toLowerCase());
  const shares = (x) => [...new Set([...x.up, ...x.qup].map((w) => wordOf.get(w) || w))];
  const bit = (k, t) => `<span class="wy ${k}">${t}</span>`;
  const why = (bits) => (bits.length ? `<p class="mwhy">${bits.join(' ')}</p>` : '');
  const words3 = (x) => (shares(x).length ? [bit('w', `shares ${esc(shares(x).join(', '))}`)] : []);
  const why3 = (x) => why([...(x.linked === 'link' ? [bit('c', 'linked in his notes')] : x.linked ? [bit('m', 'close in meaning')] : []), ...words3(x)]);
  const why4 = (x) => why([...(x.from.length ? [bit('c', `cited by ${esc(x.from.map(TAG).join(', '))}`)] : x.fromConcept ? [bit('c', `cited by ${esc(TAG(c.id))}`)] : x.named ? [bit('c', 'you named it')] : []), ...words3(x)]);
  return `<h2>How your words connect</h2>
    <div class="cmap" id="cmap"><svg class="mlines" aria-hidden="true"></svg>
    <div class="mlv mq"><h3 class="mlab">You asked</h3><p>${line(m.q, 1)}</p></div>
    ${c ? `<div class="mlv mc"><div class="mtop"><h3 class="mlab">${m.called ? 'You named this' : m.meaning ? 'Close in meaning' : m.nearest ? 'Nearest concept' : 'He can answer this'}</h3>${swap}</div>
      <button class="mcon k-${P.items[c.id].k}" data-id="${esc(c.id)}" data-lv="2"${c.named ? ' data-named="1"' : ''}><b class="mtag">${esc(TAG(c.id))}</b> ${line(c.toks, 2)}</button></div>`
      : '<div class="mlv mc"><p class="mlab">No concept he has answered uses these words yet</p></div>'}
    ${m.mid.length ? `<div class="mlv"><h3 class="mlab step">Tied to it</h3><div class="mrow">${m.mid.map((x) => {
      const it = P.items[x.id];
      return `<article class="mn k-${it.k}" data-id="${esc(x.id)}" data-lv="3" data-up="${esc(x.up.join(' '))}" data-qup="${esc(x.qup.join(' '))}"${x.linked ? ` data-link="${x.linked}"` : ''}>
        <div class="mhead"><button class="mtag">${esc(TAG(x.id))}${it.k === 'd' && it.topic ? ` · ${esc(it.topic)}` : ''}</button>${grow(TAG(x.id))}</div><p class="mtx">${esc(clip(MAIN_TEXT(it), 400))}</p>${why3(x)}</article>`;
    }).join('')}</div></div>` : ''}
    ${m.bot.length ? `<div class="mlv"><h3 class="mlab step">The verses behind it</h3><div class="mrow">${m.bot.map((x) => `<article class="mn v" data-v="${esc(x.key)}" data-lv="4" data-from="${esc(x.from.join('|'))}"
        data-up="${esc(x.up.join(' '))}" data-qup="${esc(x.qup.join(' '))}"${x.fromConcept ? ' data-link="1"' : ''}${x.named ? ' data-named="1"' : ''}>
        <div class="mhead"><button class="mtag">${esc(x.key)}</button>${grow(x.key)}</div><p class="mtx">${esc(verseText(x.key))}</p>${why4(x)}</article>`).join('')}</div></div>` : ''}
    </div>`;
}

// The + shows only on a card whose text is cut.
function fitGrow() {
  const cards = [...document.querySelectorAll('#cmap .mn:not(.open)')];
  const cut = cards.map((n) => { const t = n.querySelector('.mtx'); return t.scrollHeight > t.clientHeight + 2; });
  cards.forEach((n, i) => { n.querySelector('.mgrow').hidden = !cut[i]; });
}

function drawMap() {
  const box = $('cmap');
  if (!box) return;
  // redraw when the map's size settles (fonts arriving, the window or text size changing)
  if (!box.ro) { box.ro = new ResizeObserver(() => requestAnimationFrame(() => { fitGrow(); drawMap(); })); box.ro.observe(box); }
  const svg = box.querySelector('svg');
  if (railed.matches) { svg.innerHTML = ''; drawMap.edges = []; return; } // a phone says it in words instead
  const o = box.getBoundingClientRect();
  svg.setAttribute('viewBox', `0 0 ${o.width} ${o.height}`);
  const edges = []; // [upper element, lower element, 'w' word | 'c' link]
  const first = (lv, s) => box.querySelector(`.mt[data-lv="${lv}"][data-s="${CSS.escape(s)}"]`);
  const con = box.querySelector('.mcon');
  // 1 -> 2: the same word in your question and in the concept
  for (const t of box.querySelectorAll('.mt.hit[data-lv="2"]')) { const a = first(1, t.dataset.q || t.dataset.s); if (a) edges.push([a, t, t.dataset.q ? 'y' : 'w']); }
  if (con?.dataset.named) for (const r of box.querySelectorAll('.mt[data-ref]')) edges.push([r, con, 'c']); // the verse you named, cited by the concept
  for (const n of box.querySelectorAll('.mn')) {
    const lv = n.dataset.lv;
    for (const s of (n.dataset.up || '').split(' ').filter(Boolean)) { const a = first(2, s); if (a) edges.push([a, n, 'w']); }
    for (const s of (n.dataset.qup || '').split(' ').filter(Boolean)) { const a = first(1, s); if (a) edges.push([a, n, 'w']); }
    if (n.dataset.link && con) edges.push([con, n, n.dataset.link === 'meaning' ? 'm' : 'c']);
    if (lv === '4') {
      for (const id of (n.dataset.from || '').split('|').filter(Boolean)) {
        const a = box.querySelector(`.mn[data-lv="3"][data-id="${CSS.escape(id)}"]`);
        if (a) edges.push([a, n, 'c']);
      }
      if (n.dataset.named) for (const r of box.querySelectorAll('.mt[data-ref]')) if (r.dataset.ref.split('|').includes(n.dataset.v)) edges.push([r, n, 'c']);
    }
  }
  const pt = (el, bottom) => { const b = el.getBoundingClientRect(); return [b.left + b.width / 2 - o.left, (bottom ? b.bottom + 2 : b.top - 2) - o.top]; };
  svg.innerHTML = edges.map(([a, b, k], i) => {
    const [x1, y1] = pt(a, true), [x2, y2] = pt(b, false), my = (y1 + y2) / 2;
    return `<path class="${k}" data-e="${i}" d="M${x1.toFixed(1)} ${y1.toFixed(1)}C${x1.toFixed(1)} ${my.toFixed(1)} ${x2.toFixed(1)} ${my.toFixed(1)} ${x2.toFixed(1)} ${y2.toFixed(1)}"/>`;
  }).join('');
  drawMap.edges = edges;
}

// On a PC, pointing at anything lights its whole path: up to your words, down to the verses.
function lightPath(el) {
  const box = $('cmap');
  if (!box) return;
  for (const x of box.querySelectorAll('.lit')) x.classList.remove('lit');
  box.classList.toggle('focus', !!el);
  if (!el) return;
  const edges = drawMap.edges || [];
  const walk = (start, up) => {
    const seen = new Set([start]), todo = [start];
    while (todo.length) {
      const n = todo.pop();
      edges.forEach(([a, b], i) => {
        const [from, to] = up ? [b, a] : [a, b];
        // the concept button and its own words are one stop
        const at = from === n || (n.classList.contains('mcon') && n.contains(from)) || (from.classList.contains('mcon') && from.contains(n));
        if (!at) return;
        svgPath(i).classList.add('lit');
        if (!seen.has(to)) { seen.add(to); todo.push(to); to.classList.add('lit'); }
      });
    }
  };
  const svgPath = (i) => box.querySelector(`path[data-e="${i}"]`);
  el.classList.add('lit');
  walk(el, true); walk(el, false);
}

window.addEventListener('resize', () => requestAnimationFrame(drawMap));
document.fonts?.ready.then(() => requestAnimationFrame(() => { fitGrow(); drawMap(); }));

function fit() {
  const t = $('ask-in');
  t.style.height = 'auto';
  t.style.height = t.scrollHeight + 'px';
}

// ---------- Library ----------

// Built once per tab, and a topic's doctrines only when it is opened: over a thousand cards
// at once made the Library slow, and rebuilding it on Back lost the open topic and your place.
function renderLib() {
  if (!P) { $('lib-body').innerHTML = '<div class="lines skel" aria-hidden="true"><span></span><span></span><span></span></div>'; return; }
  if (renderLib.tab === libTab && renderLib.P === P) return;
  renderLib.tab = libTab; renderLib.P = P;
  for (const b of $('lib-tabs').children) {
    const on = b.dataset.tab === libTab;
    b.classList.toggle('on', on);
    b.setAttribute('aria-selected', String(on));
    b.tabIndex = on ? 0 : -1;
  }
  $('lib-body').setAttribute('aria-labelledby', `tab-${libTab}`);
  const all = Object.entries(P.items);
  const head = (t, n) => `<h2 class="subhead">${t} <small>${n}</small></h2>`;
  $('lib-body').innerHTML = unmarked(() => {
    if (libTab === 'd') {
      return all.filter(([, x]) => x.k === 't').map(([id, t]) => `<details class="topic" data-topic="${esc(id)}"><summary><span class="tname">${esc(t.text)}</span><span class="n">${t.l.length}</span>
        <svg class="chev" viewBox="0 0 24 24" aria-hidden="true"><path d="M6 9.5l6 6 6-6"/></svg></summary><div class="list"></div></details>`).join('');
    }
    if (libTab === 'r') {
      return ['Shaped', 'Growing', 'Gathering'].map((s) => {
        const list = all.filter(([, x]) => x.k === 'r' && x.state === s).sort((a, b) => a[1].n - b[1].n);
        return list.length ? head(s, list.length) + list.map(([id]) => card(id)).join('') : '';
      }).join('');
    }
    if (libTab === 'q') {
      return ['open', 'carried'].map((k) => {
        const list = all.filter(([, x]) => x.k === 'q' && x.kind === k);
        return list.length ? head(k === 'open' ? 'Open in the book he is reading' : 'Carried from finished books', list.length) + list.map(([id]) => card(id)).join('') : '';
      }).join('');
    }
    return all.filter(([, x]) => x.k === 'a').map(([id]) => card(id)).join('');
  }) || '<div class="none"><h2>Nothing yet</h2><p>He has written none of these so far.</p></div>';
}

// The Library shows his words plain, without the question's highlights.
function unmarked(f) {
  const saved = terms;
  terms = null;
  try { return f(); } finally { terms = saved; }
}

function fillTopic(det) {
  const box = det.querySelector('.list');
  if (!box.childElementCount) box.innerHTML = unmarked(() => P.items[det.dataset.topic].l.map(card).join(''));
}

function libTo(tab, focus) {
  libTab = tab;
  renderLib();
  if (focus) $(`tab-${tab}`).focus();
  window.scrollTo(0, 0);
}

// ---------- views ----------

// Where you are. Back returns to the same place on the page, so the spot is kept per view.
const here = { view: null, q: '' };
const spots = new Map();
const spot = () => (here.view === 'lib' ? 'lib' : `ask:${here.q}`);
const leave = () => { if (here.view) spots.set(spot(), { y: window.scrollY, more: mapAt.more, tab: libTab }); };

function show(view) {
  here.view = view;
  for (const v of ['ask', 'lib', 'setup']) $(v).classList.toggle('hidden', v !== view);
  $('bar').classList.toggle('hidden', view === 'setup');
  $('lib-btn').classList.toggle('on', view === 'lib');
  if (view === 'lib') $('lib-btn').setAttribute('aria-current', 'page'); else $('lib-btn').removeAttribute('aria-current');
  document.body.classList.toggle('on-ask', view === 'ask');
  if (view === 'lib') { document.title = 'Library · Berean'; renderLib(); }
  if (view === 'setup') document.title = 'Connect · Berean';
}

function goLib(tab) {
  leave();
  closeSheets();
  if (tab) libTab = tab;
  const again = here.view === 'lib';
  show('lib');
  window.scrollTo(0, 0);
  if (!again) history.pushState({ view: 'lib' }, '');
}

// ---------- detail sheet ----------

function itemDetail(id) {
  const it = P.items[id];
  const parts = [];
  const versesOf = (keys) => keys.filter((k) => P.index.verses[k]).map((k) => {
    const [bsb, lf] = P.index.verses[k];
    return `<div class="vfull"><a class="vr ref" role="button" tabindex="0" data-v="${esc(k)}">${esc(k)}</a><p class="vt">${esc(lf || bsb)}</p></div>`;
  }).join('');
  const links = (ids, head) => (ids.length ? `<h3>${head} <small>${ids.length}</small></h3>${ids.map(card).join('')}` : '');
  const back = (P.back.get(id) || []).filter((x) => !(it.l || []).includes(x));

  switch (it.k) {
    case 'd':
      parts.push(`<h2>D${it.n}. ${inline(it.text, it.b)}</h2>`);
      if (it.sure) parts.push(`<span class="sure">${esc(it.sure)}</span>`);
      if (it.refs) parts.push(`<h3>Verses</h3><div class="prose"><p>${inline(it.refs, it.b)}</p></div>`);
      parts.push(versesOf(it.v));
      if (it.notes) parts.push(`<h3>His notes</h3><div class="prose">${block(it.notes, it.b)}</div>`);
      break;
    case 'r':
      parts.push(`<h2>R${it.n}. ${inline(it.text, it.b)}</h2>`);
      if (it.refs) parts.push(`<h3>Verses</h3><div class="prose"><p>${inline(it.refs, it.b)}</p></div>`);
      parts.push(versesOf(it.v));
      if (it.notes) parts.push(`<h3>His notes</h3><div class="prose">${block(it.notes, it.b)}</div>`);
      break;
    case 'q':
      parts.push(`<h2>${esc(id)}</h2><div class="lead">${inline(it.text, it.b)}</div>`);
      parts.push(it.v.length ? `<h3>Verses</h3>${versesOf(it.v)}` : '');
      break;
    case 'a':
      parts.push(`<h2>${inline(it.asked, null)}</h2><div class="prose">${block(it.text.replace(/^#.*\n/, ''), null)}</div>`);
      break;
    case 'f':
      parts.push(`<h2>Session ${it.s} · ${esc(passage(it))}</h2><div class="prose">${block(it.text, it.b)}</div>`);
      parts.push(it.v.length ? `<h3>Verses</h3>${versesOf(it.v)}` : '');
      break;
    case 't':
      parts.push(`<h2>${esc(it.text)}</h2>${it.l.map(card).join('')}`);
      return parts.join('');
    default:
  }
  parts.push(links((it.l || []).filter((x) => P.items[x]), 'It names'));
  parts.push(links(back.slice(0, 30), 'Named by'));
  return parts.join('');
}

function verseDetail(keys) {
  const k0 = keys[0];
  const head = keys.length > 1 ? `${k0}–${keys[keys.length - 1].split(':')[1]}` : k0;
  const vs = keys.map((k) => {
    const [bsb, lf] = P.index.verses[k] || ['', null];
    const num = keys.length > 1 ? `<span class="tr">${k.split(':')[1]}</span>` : '';
    return lf
      ? `<div class="vfull"><p class="vt">${num}${esc(lf)}</p>${lf !== bsb ? `<p class="alt"><span class="tr">BSB</span>${esc(bsb)}</p>` : ''}</div>`
      : `<div class="vfull"><p class="vt">${num}${esc(bsb)}</p></div>`;
  }).join('');
  const by = [...new Set(keys.flatMap((k) => P.citedBy.get(k) || []))];
  const order = { d: 0, r: 1, a: 2, f: 3, q: 4 };
  by.sort((a, b) => order[P.items[a].k] - order[P.items[b].k]);
  return `<h2>${esc(head)}</h2><div class="passage">${vs}</div>
    ${by.length ? `<h3>Cited in his notes <small>${by.length}</small></h3>${by.slice(0, 40).map(card).join('')}` : ''}`;
}

// The line at the top of the sheet: what kind of thing this is.
function kindOf(what) {
  if (!what.id) return `Verse · ${what.v.some((k) => (P.index.verses[k] || [])[1]) ? 'Lightfoot' : 'BSB'}`;
  const it = P.items[what.id];
  return KIND[it.k] + ({ q: ` · ${it.kind}`, d: ` · ${it.topic}`, r: ` · ${it.state}` }[it.k] || '');
}

const isOpen = (s) => !s.classList.contains('hidden') && !s.classList.contains('closing');

function openSheet(s) {
  if (!isOpen(s)) openSheet.from = document.activeElement; // focus goes back here on close
  clearTimeout(s.closer);
  s.classList.remove('hidden', 'closing');
  $('scrim').classList.remove('hidden', 'closing');
  clearTimeout($('scrim').closer);
  guard();
  s.focus({ preventScroll: true });
}

function hideSheet(s) {
  if (s.classList.contains('hidden')) return;
  clearTimeout(s.closer);
  const done = () => { s.classList.add('hidden'); s.classList.remove('closing'); };
  if (calm.matches || s.dataset.swiped) { delete s.dataset.swiped; done(); return; }
  s.classList.add('closing');
  s.closer = setTimeout(done, 170);
}

// While a sheet covers the page, the page behind it can't be scrolled, tapped or tabbed into.
function guard() {
  const over = !wide.matches && (isOpen($('detail')) || isOpen($('menu-sheet')));
  document.body.classList.toggle('covered', over);
  for (const x of ['bar', 'ask', 'lib', 'setup']) $(x).inert = over;
  $('menu-btn').setAttribute('aria-expanded', String(isOpen($('menu-sheet'))));
}
wide.addEventListener('change', guard);

function openDetail(what, push = true) {
  if (what.id && !P.items[what.id]) { toast('That note is no longer in his index.'); return; }
  const wasOpen = isOpen($('detail'));
  $('detail-kind').textContent = kindOf(what);
  $('d-back').classList.toggle('hidden', !stack.length);
  $('detail-body').innerHTML = what.id ? itemDetail(what.id) : verseDetail(what.v);
  document.body.classList.add('panel');
  $('detail').scrollTop = 0;
  openSheet($('detail'));
  if (push) history.pushState({ sheet: 'detail', what, depth: stack.length, under: wasOpen }, '');
}

function goDetail(what) {
  if (isOpen($('detail')) && openDetail.cur) stack.push(openDetail.cur);
  else stack = [];
  openDetail.cur = what;
  openDetail(what);
}

function closeSheets() {
  const inside = document.activeElement?.closest?.('.sheet');
  for (const s of ['detail', 'menu-sheet', 'scrim']) hideSheet($(s));
  document.body.classList.remove('panel');
  stack = [];
  openDetail.cur = null;
  guard();
  if (inside && openSheet.from?.isConnected) openSheet.from.focus({ preventScroll: true });
}

// ---------- menu, settings, sync ----------

// Theme: Day, Night or System (follows the phone's own light/dark setting, live).
const darkQuery = matchMedia('(prefers-color-scheme: dark)');
function savedTheme() {
  try {
    if (['day', 'night', 'system'].includes(localStorage.theme)) return localStorage.theme;
    if (localStorage.night === '1') return 'night';   // the old Night mode switch
    if (localStorage.night === '0') return 'day';
  } catch (e) { /* private mode */ }
  return 'system';
}
function applyTheme(t) {
  const on = t === 'night' || (t === 'system' && darkQuery.matches);
  document.documentElement.classList.toggle('night', on);
  document.querySelectorAll('#theme-seg button').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.theme === t)));
  $('theme-color').content = on ? '#0F2238' : '#D9622B';
  // Day says "only light": a phone in dark mode may then not paint its own dark over it (Chrome's Auto Dark).
  $('color-scheme').content = on ? 'dark' : 'only light';
  try { localStorage.theme = t; } catch (e) { /* private mode */ }
}
darkQuery.addEventListener('change', () => { if (savedTheme() === 'system') applyTheme('system'); });

// Text size scales the whole app, not only his notes. js/theme.js sets it before the first paint.
async function applySize(i) {
  i = Math.max(0, Math.min(SIZES.length - 1, i));
  document.documentElement.style.fontSize = `${SIZES[i] * 100}%`;
  $('size-now').textContent = `${Math.round(SIZES[i] * 100)}%`;
  $('size-down').disabled = i === 0;
  $('size-up').disabled = i === SIZES.length - 1;
  try { localStorage.bereanZoom = SIZES[i]; } catch (e) { /* private mode */ }
  await db.meta.set('size', i);
  requestAnimationFrame(() => { fit(); fitGrow(); drawMap(); });
  return i;
}

function showRelease() {
  $('rel-name').textContent = RELEASE.name;
  const d = new Date(RELEASE.at);
  $('rel-at').textContent = d.toLocaleString('en-ZA', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', timeZone: 'Africa/Johannesburg' });
  const i = P && P.index;
  $('index-info').textContent = i ? `Berean's notes at ${i.commit || '?'}. Lightfoot: ${(i.lightfoot || '').replace(/^Lightfoot Translation /, '').split(' (')[0] || 'none'}.` : '';
}

async function doSync(quiet) {
  if (doSync.busy || !cfg) return;
  doSync.busy = true;
  const row = $('menu-sync');
  row.classList.add('busy');
  row.setAttribute('aria-busy', 'true');
  doSync.at = Date.now();
  try {
    const changed = await sync(cfg);
    if (changed || !P) await load();
    if (!quiet) toast(changed ? 'Berean\'s notes updated.' : 'Already up to date.');
  } catch (e) {
    if (!quiet) toast(e.message, 4000);
  } finally {
    doSync.busy = false;
    row.classList.remove('busy');
    row.removeAttribute('aria-busy');
    showRelease();
  }
  checkApp(!quiet);
}

// A newer app: the service worker fetches it whole in the background and takes over (sw.js),
// then the page reloads into it. Never in the middle of something: then it offers a button.
async function checkApp(asked) {
  try {
    const reg = await navigator.serviceWorker?.getRegistration();
    if (!reg) return;
    if (asked) checkApp.asked = true;
    await reg.update();
    if (asked && !reg.installing && !reg.waiting) checkApp.asked = false;
    else if (asked) toast('Getting the new version of the app…', 6000);
  } catch (e) { checkApp.asked = false; /* offline: next time */ }
}
function watchApp() {
  const sw = navigator.serviceWorker;
  if (!sw) return;
  let had = !!sw.controller; // the very first install is not an update
  sw.addEventListener('controllerchange', () => {
    if (!had) { had = true; return; }
    const idle = here.view === 'ask' && !here.q && !$('ask-in').value && !document.querySelector('.sheet:not(.hidden)');
    if (checkApp.asked || idle) location.reload();
    else toast('A new version of the app is ready.', 0, { label: 'Open it', run: () => location.reload() });
  });
}

async function load() {
  const idx = await loadIndex();
  if (!idx) return false;
  P = prepare(idx);
  renderHome();
  if (here.view === 'lib') renderLib();
  return true;
}

async function connect() {
  const repo = $('repo-in').value.trim() || DEFAULT_REPO;
  const token = $('token-in').value.trim();
  const msg = $('setup-msg');
  msg.className = 'msg';
  if (!token) { msg.textContent = 'A token is needed.'; msg.classList.add('err'); $('token-in').focus(); return; }
  msg.textContent = 'Fetching his notes…';
  $('connect-btn').disabled = true;
  try {
    const next = { repo, token };
    await sync(next);
    cfg = next;
    await db.meta.set('cfg', cfg);
    await load();
    msg.textContent = '';
    show('ask');
    history.replaceState({ view: 'ask', q: here.q }, '');
    showRelease();
  } catch (e) {
    msg.textContent = e.message;
    msg.classList.add('err');
  } finally {
    $('connect-btn').disabled = false;
  }
}

function openSetup() {
  closeSheets();
  $('repo-in').value = cfg?.repo || DEFAULT_REPO;
  $('token-in').value = cfg?.token || '';
  $('setup-cancel').classList.toggle('hidden', !P);
  show('setup');
}

// ---------- events ----------

function wire() {
  $('ask-form').addEventListener('submit', (e) => { e.preventDefault(); $('ask-in').blur(); runAsk($('ask-in').value); });
  // Live: the results and the concept map follow the question as it is typed (Harold, 2026-12-10).
  let liveTimer;
  $('ask-in').addEventListener('input', () => {
    fit();
    $('ask-clear').hidden = !$('ask-in').value;
    clearTimeout(liveTimer);
    liveTimer = setTimeout(() => { if (P && $('ask-in').value.trim() !== here.q) runAsk($('ask-in').value, false, true); }, 220);
  });
  $('ask-in').addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); clearTimeout(liveTimer); $('ask-in').blur(); runAsk($('ask-in').value); }
  });
  $('ask-clear').addEventListener('click', () => {
    clearTimeout(liveTimer);
    $('ask-in').value = '';
    runAsk('', false, true);
    $('ask-in').focus();
  });
  $('home-btn').addEventListener('click', () => {
    leave();
    closeSheets();
    const was = here.view === 'ask' && !here.q;
    show('ask');
    runAsk('', false);
    window.scrollTo(0, 0);
    if (!was) history.pushState({ view: 'ask', q: '' }, '');
    if (matchMedia('(hover: hover)').matches) $('ask-in').focus(); // not on a phone: the keyboard would jump up
  });
  $('lib-btn').addEventListener('click', () => goLib());
  $('lib-tabs').addEventListener('click', (e) => {
    const b = e.target.closest('button');
    if (b) libTo(b.dataset.tab);
  });
  $('lib-tabs').addEventListener('keydown', (e) => {
    const tabs = [...$('lib-tabs').children].map((b) => b.dataset.tab);
    const i = tabs.indexOf(libTab);
    const to = { ArrowRight: i + 1, ArrowLeft: i - 1 + tabs.length, Home: 0, End: tabs.length - 1 }[e.key];
    if (to === undefined) return;
    e.preventDefault();
    libTo(tabs[to % tabs.length], true);
  });
  // Fill a topic before it opens (the toggle event is the fallback, for find-in-page).
  $('lib-body').addEventListener('click', (e) => { const s = e.target.closest('summary'); if (s) fillTopic(s.parentElement); });
  $('lib-body').addEventListener('toggle', (e) => { if (e.target.open) fillTopic(e.target); }, true);
  $('home').addEventListener('click', (e) => {
    const s = e.target.closest('[data-lib]');
    if (s) { goLib(s.dataset.lib); return; }
    const q = e.target.closest('[data-ask]');
    if (q) { leave(); runAsk(q.dataset.ask); }
  });
  $('menu-btn').addEventListener('click', () => {
    if (isOpen($('menu-sheet'))) { closeSheets(); history.back(); return; }
    if (isOpen($('detail'))) { const n = stack.length + 1; closeSheets(); wire.then = () => openMenu(); history.go(-n); return; }
    openMenu();
  });
  const openMenu = () => { openSheet($('menu-sheet')); history.pushState({ sheet: 'menu' }, ''); };
  // On a wide screen the menu hangs from its button: a click anywhere else closes it.
  document.addEventListener('pointerdown', (e) => {
    if (wide.matches && isOpen($('menu-sheet')) && !e.target.closest('#menu-sheet, #menu-btn')) { closeSheets(); history.back(); }
  });
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      if (isOpen($('menu-sheet'))) { closeSheets(); history.back(); } else if (isOpen($('detail'))) $('detail-close').click();
      return;
    }
    // Links inside his notes answer to Enter and Space, like any button.
    if ((e.key === 'Enter' || e.key === ' ') && e.target.matches('a[role="button"]')) { e.preventDefault(); e.target.click(); return; }
    // "/" jumps to the question from anywhere.
    if (e.key === '/' && !e.ctrlKey && !e.metaKey && !e.altKey && here.view === 'ask' && !e.target.matches('input, textarea')) { e.preventDefault(); $('ask-in').focus(); }
    // Tab stays inside a sheet that covers the page.
    if (e.key === 'Tab' && document.body.classList.contains('covered')) {
      const box = isOpen($('menu-sheet')) ? $('menu-sheet') : $('detail');
      const all = [...box.querySelectorAll('button:not([disabled]), a[tabindex]')].filter((x) => x.offsetParent);
      const [a, z] = [all[0], all[all.length - 1]];
      if (e.shiftKey && (document.activeElement === a || document.activeElement === box)) { e.preventDefault(); z?.focus(); }
      else if (!e.shiftKey && document.activeElement === z) { e.preventDefault(); a?.focus(); }
    }
  });
  $('scrim').addEventListener('click', () => {
    if (stack.length) history.back(); // one step back inside the sheet
    else if (isOpen($('detail')) || isOpen($('menu-sheet'))) { closeSheets(); history.back(); }
  });
  // Swipe a sheet down to close it: the detail sheet closes whole (like its X), the menu steps back.
  swipeToClose($('detail'), () => $('detail-close').click());
  swipeToClose($('menu-sheet'), () => { if (isOpen($('menu-sheet'))) { closeSheets(); history.back(); } });
  $('detail-close').addEventListener('click', () => {
    if (!isOpen($('detail'))) return; // a second tap while it slides away
    const depth = stack.length + 1;
    closeSheets();
    history.go(-depth);
  });
  $('theme-seg').addEventListener('click', (e) => { const b = e.target.closest('button'); if (b) applyTheme(b.dataset.theme); });
  let size = 1;
  $('size-down').addEventListener('click', async () => { size = await applySize(size - 1); });
  $('size-up').addEventListener('click', async () => { size = await applySize(size + 1); });
  db.meta.get('size').then(async (i) => { size = await applySize(i ?? 1); });
  $('menu-sync').addEventListener('click', () => doSync(false));
  $('menu-settings').addEventListener('click', openSetup);
  $('setup-form').addEventListener('submit', (e) => { e.preventDefault(); connect(); });
  $('setup-cancel').addEventListener('click', () => { show('ask'); runAsk(here.q, false); });

  // Any link or card anywhere opens the detail sheet.
  document.addEventListener('click', (e) => {
    if (e.target.closest('#d-back')) { history.back(); return; }
    if (e.target.closest('[data-pick], [data-grow]')) return;
    const v = e.target.closest('[data-v]');
    if (v) { e.preventDefault(); e.stopPropagation(); goDetail({ v: v.dataset.v.split('|') }); return; }
    const l = e.target.closest('[data-id]');
    if (l && !l.closest('#lib-tabs')) { e.preventDefault(); goDetail({ id: l.dataset.id }); }
  });

  // The concept map: a chip swaps the concept; pointing (PC) lights a path.
  $('results').addEventListener('click', (e) => {
    const g = e.target.closest('[data-grow]');
    if (g) { // open a card in place; the card itself still opens the detail sheet
      e.stopPropagation();
      const open = g.closest('.mn').classList.toggle('open');
      g.textContent = open ? '−' : '+';
      g.setAttribute('aria-expanded', String(open));
      return;
    }
    if (e.target.closest('#more-btn')) {
      mapAt.more = !mapAt.more;
      $('more').hidden = !mapAt.more;
      e.target.textContent = e.target.textContent.replace(/^\w+/, mapAt.more ? 'Hide' : 'Show');
      e.target.setAttribute('aria-expanded', mapAt.more);
      return;
    }
    const b = e.target.closest('[data-pick]');
    if (!b) return;
    mapAt.pick = +b.dataset.pick;
    $('cmap-sec').innerHTML = mapHtml();
    fitGrow();
    drawMap();
    $('cmap').querySelector('.mcon')?.focus({ preventScroll: true });
  });
  if (matchMedia('(hover: hover)').matches) {
    let lit = null;
    $('results').addEventListener('mouseover', (e) => {
      let el = e.target.closest('#cmap [data-lv]');
      if (el && el.classList.contains('mt') && !el.matches('.hit, .dn, [data-ref]')) el = el.closest('.mcon');
      if (el !== lit) { lit = el; lightPath(el); }
    });
    $('results').addEventListener('mouseleave', () => { lit = null; lightPath(null); });
  }

  // The phone's Back walks the history: sheets, then questions, then views.
  window.addEventListener('popstate', (e) => {
    const s = e.state || {};
    if (s.sheet === 'detail') {
      stack = stack.slice(0, s.depth);
      openDetail.cur = s.what;
      openDetail(s.what, false);
      return;
    }
    closeSheets();
    if (s.sheet === 'menu') { openSheet($('menu-sheet')); return; }
    const view = s.view || 'ask';
    const q = s.q || '';
    // Only a sheet closed: the page behind it stays exactly as it was.
    if (view !== here.view || (view === 'ask' && q !== here.q)) {
      leave();
      const at = spots.get(view === 'lib' ? 'lib' : `ask:${q}`) || { y: 0 };
      if (view === 'lib' && at.tab) libTab = at.tab;
      show(view);
      if (view === 'ask') {
        runAsk(q, false);
        if ($('more') && $('more').hidden === !!at.more) $('more-btn').click(); // open or shut, as you left it
      }
      window.scrollTo(0, at.y);
    }
    const then = wire.then;
    wire.then = null;
    if (then) then();
  });
}

// ---------- quick return ----------
// Far down a long list, scrolling up brings the ask box (Ask) or the tabs (Library) back, fixed under the bar;
// scrolling down tucks it away again. Its slot keeps its height meanwhile, so nothing jumps.
function quickReturn() {
  let lastY = window.scrollY;
  let held = null;
  const drop = () => {
    if (!held) return;
    held.classList.remove('qr');
    held.parentElement.style.height = '';
    held = null;
  };
  window.addEventListener('scroll', () => {
    const y = window.scrollY;
    document.body.classList.toggle('stuck', y > 90); // past the sky: the bar gets its stripes
    const dy = y - lastY;
    if (Math.abs(dy) < 6) return;
    lastY = y;
    const target = !$('ask').classList.contains('hidden') ? $('ask-form')
      : !$('lib').classList.contains('hidden') ? $('lib-tabs') : null;
    if (held && held !== target) drop();
    if (!target) return;
    const slot = target.parentElement;
    const below = slot.getBoundingClientRect().bottom < 0;
    if (!below) { drop(); return; }
    if (dy < 0 && !held) {
      slot.style.height = slot.offsetHeight + 'px';
      target.classList.add('qr');
      held = target;
    } else if (dy > 0 && held && !held.contains(document.activeElement)) drop();
  }, { passive: true });
}

// ---------- start ----------

async function start() {
  if ('serviceWorker' in navigator) { watchApp(); navigator.serviceWorker.register('sw.js').catch(() => {}); }
  history.scrollRestoration = 'manual'; // Back restores the place itself (popstate, above)
  applyTheme(savedTheme());
  wire();
  quickReturn();
  showRelease();
  try {
    cfg = await db.meta.get('cfg');
    if (cfg) { // the page first, his notes a moment later
      show('ask');
      history.replaceState({ view: 'ask', q: '' }, '');
      await new Promise((done) => requestAnimationFrame(() => setTimeout(done)));
    }
    if (!cfg || !(await load())) { openSetup(); return; }
  } catch (e) {
    openSetup();
    $('setup-msg').textContent = 'This browser could not open its storage. A private window can cause that.';
    $('setup-msg').classList.add('err');
    return;
  }
  if ($('ask-in').value.trim()) runAsk($('ask-in').value, false, true); // typed while it was opening
  showRelease();
  doSync(true);
  // Left open in the background: look for news when you come back to it.
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden && Date.now() - (doSync.at || 0) > 30 * 60e3) doSync(true);
  });
  // An installed app asks the browser not to clear his notes when space runs low.
  if (matchMedia('(display-mode: standalone)').matches) navigator.storage?.persist?.().catch(() => {});
}

start();
