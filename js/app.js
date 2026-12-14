// Berean: ask what Berean has learned. Read-only over his notes (SCOPE.md).
// Views: Ask (question + answer pool), Library, Connection. One detail sheet
// (a bottom sheet on a phone, a side panel on a wide screen) opens any doctrine,
// principle, question, answer, finding, topic or verse; links inside it open the next.

import { db } from './db.js';
import { sync, loadIndex } from './sync.js';
import { prepare, ask, words, stem, conceptMap } from './search.js';
import { RELEASE } from './version.js';
import { swipeToClose } from './swipe.js';
import { TYPES, ROUND, makeQuiz, mark, store, grade } from './quiz.js';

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

function toast(msg, ms = 2600) {
  const t = $('toast');
  t.textContent = msg;
  t.classList.remove('hidden');
  clearTimeout(toast.t);
  toast.t = setTimeout(() => t.classList.add('hidden'), ms);
}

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
      ? `<a class="ref" data-v="${esc(known.join('|'))}">${esc(p.text)}</a>`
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
  h = h.replace(/\b([DR])(\d+)\b/g, (m, k, n) => (P.items[k + n] ? `<a class="lk" data-id="${k + n}">${m}</a>` : m));
  h = h.replace(/(^|[^\w-])(?:([1-3]?\s?[A-Z][a-z]+)\s)?Q(\d+)\b/g, (m, pre, b, n) => {
    const bn = b ? P.refs.lookup(b) : defBook;
    const id = bn && `${P.refs.abbr.get(bn)} Q${n}`;
    if (!id || !P.items[id]) return m;
    return `${pre}<a class="lk" data-id="${esc(id)}">${b ? b + ' ' : ''}Q${n}</a>`;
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
  return `<div class="vlist">${ks.map((k) => `<div class="vfull"><a class="vr ref" data-v="${esc(k)}">${esc(k)}</a><p class="vt">${esc(verseText(k))}</p></div>`).join('')}</div>`;
}

function card(id) {
  const it = P.items[id];
  const open = `class="card k-${it.k}" data-id="${esc(id)}"`;
  switch (it.k) {
    case 'd': return `<div ${open}><div class="meta"><span class="id">D${it.n}</span><span>${esc(it.topic)}</span>${it.sure ? `<span class="sure">${esc(it.sure)}</span>` : ''}</div>
      <div class="body">${inline(it.text, it.b)}</div>${it.refs ? `<div class="refs">${inline(it.refs, it.b)}</div>` : ''}${vlist(it.v)}</div>`;
    case 'r': return `<div ${open}><div class="meta"><span class="id">R${it.n}</span><span>${esc(it.state)}</span></div>
      <div class="body">${inline(it.text, it.b)}</div></div>`;
    case 'a': return `<div ${open}><div class="meta"><span class="id">${title(id)}</span><span>asked</span></div>
      <div class="body">${inline(it.asked, null)}</div></div>`;
    case 'f': return `<div ${open}><div class="meta"><span class="id">Session ${it.s}</span><span>${esc(passage(it))}</span><span>finding ${it.i}</span></div>
      <div class="body clamp">${inline(it.text.replace(/^\*\*\d+\.\s*/, '**'), it.b)}</div></div>`;
    case 'q': return `<div ${open}><div class="meta"><span class="id">${esc(id)}</span><span>${esc(it.kind)}</span></div>
      <div class="body clamp">${inline(it.text, it.b)}</div></div>`;
    case 't': return `<div ${open}><div class="meta"><span class="id">Topic</span><span>${it.l.length} doctrines</span></div>
      <div class="body">${esc(it.text)}</div></div>`;
    default: return '';
  }
}

function verseChip(key) {
  return `<button class="verse" data-v="${esc(key)}"><span class="vr">${esc(key)}</span><span class="vt">${esc(verseText(key))}</span></button>`;
}

// ---------- Ask ----------

function renderHome() {
  const it = Object.values(P.items);
  const n = (k) => it.filter((x) => x.k === k).length;
  const topicsHtml = Object.entries(P.items).filter(([, x]) => x.k === 't')
    .map(([id, x], i) => `<button class="chip c${i % 5}" data-id="${esc(id)}">${esc(x.text)}<b>${x.l.length}</b></button>`).join('');
  $('home').innerHTML = `<p class="count">${n('d')} doctrines, ${n('r')} principles, ${n('q')} questions and ${n('f')} findings, joined by ${Object.keys(P.index.verses).length} verses.</p>
    <div class="chips">${topicsHtml}</div>`;
}

function runAsk(q, push = true, live = false) {
  q = q.trim();
  if (!live) $('ask-in').value = q; // while typing, the box is left exactly as typed
  fit();
  document.body.classList.toggle('asked', !!q);
  if (!q) { terms = null; $('results').innerHTML = ''; $('home').classList.remove('hidden'); return; }
  const r = ask(P, q);
  terms = r.terms;
  $('home').classList.add('hidden');
  const g = r.groups;
  const sec = (name, list, f) => (list.length ? `<section class="group"><h2>${name}</h2>${list.map(f).join('')}</section>` : '');
  let html = '';
  // The concept map: your words, the concept he can answer, what ties to it, the verses.
  if (mapAt.q !== q) { mapAt.pick = 0; mapAt.more = false; }
  mapAt.q = q; mapAt.r = r;
  html += `<section class="group cmap-sec" id="cmap-sec">${mapHtml()}</section>`;
  // Everything else waits behind one button, so the map fills the screen (Harold, 2026-12-11).
  let more = sec('Doctrines', g.d, (x) => card(x.id));
  more += g.v.length ? `<section class="group"><h2>Verses it lights up</h2><div class="verses">${g.v.map((x) => verseChip(x.key)).join('')}</div></section>` : '';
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
  $('results').innerHTML = html || '<p class="none">Nothing in his notes shares words with that. Try other words, a verse (Gen 1:27) or a doctrine number (D12).</p>';
  if (push) history.pushState({ view: 'ask', q }, '');
  else if (live) history.replaceState({ view: 'ask', q }, '');
  if (!live) window.scrollTo(0, 0);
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
  const c = m.concept;
  const grow = '<span class="mgrow" role="button" tabindex="0" aria-label="Show all of it" data-grow>+</span>';
  const swap = m.cands.length > 1 ? `<span class="mswap">or${m.cands.map((id, i) => i === m.pick ? ''
    : `<button class="mchip" data-pick="${i}" title="${esc(clip(MAIN_TEXT(P.items[id]), 200))}">${esc(TAG(id))}: ${esc(clip(MAIN_TEXT(P.items[id]), 34))}</button>`).join('')}</span>` : '';
  return `<h2>How your words connect</h2>
    <div class="cmap" id="cmap"><svg class="mlines" aria-hidden="true"></svg>
    <div class="mlv mq"><span class="mlab">You asked</span><p>${m.q.map((t) => tok(t, 1)).join('')}</p></div>
    ${c ? `<div class="mlv mc"><div class="mlab">${m.meaning ? 'Close in meaning' : m.nearest ? 'Nearest concept' : 'He can answer this'}${swap}</div>
      <button class="mcon k-${P.items[c.id].k}" data-id="${esc(c.id)}" data-lv="2"${c.named ? ' data-named="1"' : ''}><b class="mtag">${esc(TAG(c.id))}</b> ${c.toks.map((t) => tok(t, 2)).join('')}</button></div>`
      : '<div class="mlv mc"><span class="mlab">No concept he has answered uses these words yet</span></div>'}
    ${m.mid.length ? `<div class="mlv mrow">${m.mid.map((x) => {
      const it = P.items[x.id];
      return `<div role="button" tabindex="0" class="mn k-${it.k}" data-id="${esc(x.id)}" data-lv="3" data-up="${esc(x.up.join(' '))}" data-qup="${esc(x.qup.join(' '))}"${x.linked ? ` data-link="${x.linked}"` : ''}>
        <span class="mhead"><b class="mtag">${esc(TAG(x.id))}${it.k === 'd' && it.topic ? ` · ${esc(it.topic)}` : ''}</b>${grow}</span><span class="mtx">${esc(clip(MAIN_TEXT(it), 400))}</span></div>`;
    }).join('')}</div>` : ''}
    ${m.bot.length ? `<div class="mlv mrow">${m.bot.map((x) => `<div role="button" tabindex="0" class="mn v" data-v="${esc(x.key)}" data-lv="4" data-from="${esc(x.from.join('|'))}"
        data-up="${esc(x.up.join(' '))}" data-qup="${esc(x.qup.join(' '))}"${x.fromConcept ? ' data-link="1"' : ''}${x.named ? ' data-named="1"' : ''}>
        <span class="mhead"><b class="mtag">${esc(x.key)}</b>${grow}</span><span class="mtx">${esc(verseText(x.key))}</span></div>`).join('')}</div>` : ''}
    </div>`;
}

function drawMap() {
  const box = $('cmap');
  if (!box) return;
  // redraw when the map's size settles (fonts arriving, the window or text size changing)
  if (!box.ro) { box.ro = new ResizeObserver(() => requestAnimationFrame(drawMap)); box.ro.observe(box); }
  const svg = box.querySelector('svg');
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
document.fonts?.ready.then(() => requestAnimationFrame(drawMap));
document.fonts?.addEventListener('loadingdone', () => requestAnimationFrame(drawMap));

function fit() {
  const t = $('ask-in');
  t.style.height = 'auto';
  t.style.height = t.scrollHeight + 'px';
}

// ---------- Library ----------

function renderLib() {
  for (const b of $('lib-tabs').children) b.classList.toggle('on', b.dataset.tab === libTab);
  const all = Object.entries(P.items);
  let html = '';
  const saved = terms;
  terms = null;
  if (libTab === 'd') {
    html = all.filter(([, x]) => x.k === 't').map(([, t]) => `<details class="topic"><summary>${esc(t.text)}<span>${t.l.length}</span></summary>
      <div class="list">${t.l.map(card).join('')}</div></details>`).join('');
  } else if (libTab === 'r') {
    const ord = ['Shaped', 'Growing', 'Gathering'];
    html = ord.map((s) => {
      const list = all.filter(([, x]) => x.k === 'r' && x.state === s).sort((a, b) => a[1].n - b[1].n);
      return list.length ? `<div class="subhead">${s}</div>${list.map(([id]) => card(id)).join('')}` : '';
    }).join('');
  } else if (libTab === 'q') {
    html = ['open', 'carried'].map((k) => {
      const list = all.filter(([, x]) => x.k === 'q' && x.kind === k);
      return `<div class="subhead">${k === 'open' ? 'Open in the book he is reading' : 'Carried from finished books'} · ${list.length}</div>`
        + list.map(([id]) => card(id)).join('');
    }).join('');
  } else {
    html = all.filter(([, x]) => x.k === 'a').map(([id]) => card(id)).join('') || '<p class="none">No answers yet.</p>';
  }
  $('lib-body').innerHTML = html;
  terms = saved;
}

// ---------- Quiz ----------
// The questions are made in js/quiz.js; this draws them. A round is ten questions.

let quiz = null;  // the question maker for the current index
const qz = { set: store.get('quiz.set', { types: ['concl', 'verse'], book: 0 }), round: null };
qz.set.types = qz.set.types.filter((t) => TYPES[t]); // a kind that was dropped ("Which principle", 2026-12-14)

function quizSetup() {
  const s = qz.set;
  const chips = Object.entries(TYPES).map(([t, x]) => `<button class="qtype${x.ai ? ' ai' : ''}" data-qt="${t}" aria-pressed="${s.types.includes(t)}">
      <b>${esc(x.name)}</b><span>${esc(x.hint)}${x.ai ? '' : ` · ${quiz.pools[t]}`}</span></button>`).join('');
  const books = quiz.books.map(([n, name]) => `<option value="${n}"${s.book === n ? ' selected' : ''}>${esc(name)}</option>`).join('');
  const key = store.get('quiz.key', '');
  return `<div class="qset">
    <div class="qtypes">${chips}</div>
    <p class="ainote${s.types.includes('own') ? '' : ' hidden'}" id="ainote"><b>AI-graded.</b> You write the answer; Claude (an AI) grades it only against Berean's doctrine, notes and verses.
      It needs your own Anthropic API key and costs money: about 2 to 3 US cents (roughly 50c) a question. Everything else here is free and works offline.</p>
    <label class="qkey${s.types.includes('own') ? '' : ' hidden'}" id="qkey">AI key (kept only on this device)
      <input id="qkey-in" type="password" autocomplete="off" spellcheck="false" placeholder="sk-ant-..." value="${esc(key)}"></label>
    <label class="qbook">From<select id="qbook"><option value="0">All books</option>${books}</select></label>
    <button id="q-start" class="primary">Start ${ROUND} questions</button>
  </div>`;
}

function quizRender() {
  if (!quiz) quiz = makeQuiz({ P, esc, inline, card, verseText, passage });
  const r = qz.round;
  if (!r) { $('quiz-body').innerHTML = quizSetup(); return; }
  if (r.done) {
    const missed = [...new Set(r.missed)];
    $('quiz-body').innerHTML = `<div class="qend"><p class="qscore">${r.right} of ${r.n} right</p>
      ${missed.length ? `<h3 class="qh">Go over what you missed</h3>${missed.map(card).join('')}` : '<p class="qsub">Every one. Berean would be glad.</p>'}
      <button id="q-again" class="primary">Another round</button><button id="q-change" class="plain">Change the questions</button></div>`;
    return;
  }
  const q = r.q;
  const head = `<div class="qbar"><span>Question ${r.n + 1} of ${ROUND}</span><span>${r.right} right</span><button id="q-stop">Stop</button></div>
    <div class="qkind${TYPES[q.type].ai ? ' ai' : ''}">${esc(TYPES[q.type].name)}</div>`;
  let body = `<div class="qask">${q.ask}</div>`;
  if (q.free) {
    body += r.graded ? quizGraded(r.graded) : r.revealed ? (r.text ? `<p class="qmine">Your words: “${esc(r.text)}”</p>` : '') : `<textarea id="q-own" class="qown" rows="4" placeholder="What Berean concluded, in your words">${esc(r.text || '')}</textarea>
      <p class="ainote"><b>AI-graded</b> with your Anthropic key · about 2 to 3 US cents</p>
      <button id="q-grade" class="primary"${r.busy ? ' disabled' : ''}>${r.busy ? 'Grading…' : 'Grade it'}</button>
      <button id="q-reveal" class="plain">Show his answer without grading (free)</button>`;
  } else {
    body += `<div class="qchoices">${q.choices.map((c, i) => {
      const st = r.picked == null ? '' : c.ok ? ' ok' : r.picked === i ? ' no' : ' dim';
      const tag = r.picked == null ? '' : `<span class="qtag">${esc(c.tag)}${c.ok ? ' · his answer' : r.picked === i ? ' · your pick' : ''}</span>`;
      return `<button class="qc${st}" data-c="${i}"${r.picked != null ? ' disabled' : ''}>${tag}<span class="qct">${c.html}</span></button>`;
    }).join('')}</div>`;
  }
  if (r.picked != null || r.revealed || r.graded) {
    const c = r.picked != null ? q.choices[r.picked] : null;
    const verdict = c ? (c.ok ? '<p class="qok">Right.</p>' : `<p class="qno">Not this one.</p><p class="qwhy">${c.why}</p>`) : '';
    body += `<div class="qfeed">${verdict}<h3 class="qh">What Berean found</h3>${q.answer}</div>
      <button id="q-next" class="primary">${r.n + 1 >= ROUND ? 'See how it went' : 'Next question'}</button>`;
  }
  $('quiz-body').innerHTML = head + body;
}

function quizGraded(g) {
  if (g.error) return `<p class="qno">Couldn't grade it.</p><p class="qwhy">${esc(g.error)}</p>`;
  const say = { got_it: ['qok', 'You have it.'], partly: ['qpart', 'Partly.'], missed: ['qno', 'Not yet.'] }[g.verdict] || ['qpart', ''];
  const list = (head, xs) => (xs && xs.length ? `<h4>${head}</h4><ul>${xs.map((x) => `<li>${esc(x)}</li>`).join('')}</ul>` : '');
  return `<div class="qgrade"><p class="${say[0]}">${say[1]}</p><p class="qmine">“${esc(qz.round.text)}”</p>
    ${list('You caught', g.got)}${list('You missed', g.missed)}${list('Not in his finding', g.beyond)}
    ${g.note ? `<p class="qwhy">${esc(g.note)}</p>` : ''}<p class="ainote">AI-graded by Claude, against Berean's own words only.</p></div>`;
}

function quizNext() {
  const r = qz.round;
  Object.assign(r, { picked: null, revealed: false, graded: null, text: '', busy: false });
  r.q = quiz.next(qz.set.types, qz.set.book, r.seen);
  if (!r.q) { if (r.n) r.done = true; else { qz.round = null; toast('Nothing to ask from that book with those question types.'); } quizRender(); return; }
  r.seen.add(r.q.key);
  quizRender();
  window.scrollTo(0, 0);
}

function quizStart() {
  if (!qz.set.types.length) { toast('Pick at least one kind of question.'); return; }
  if (qz.set.types.includes('own') && !store.get('quiz.key', '')) { toast('In your own words needs your AI key, or switch it off.'); return; }
  qz.round = { n: 0, right: 0, missed: [], seen: new Set() };
  quizNext();
}

function quizClick(e) {
  const r = qz.round;
  const t = e.target.closest('button');
  if (!t) return;
  if (t.dataset.qt) {
    const s = qz.set, k = t.dataset.qt;
    s.types = s.types.includes(k) ? s.types.filter((x) => x !== k) : [...s.types, k];
    store.set('quiz.set', s);
    t.setAttribute('aria-pressed', s.types.includes(k));
    $('ainote').classList.toggle('hidden', !s.types.includes('own'));
    $('qkey').classList.toggle('hidden', !s.types.includes('own'));
    return;
  }
  if (t.id === 'q-start') return quizStart();
  if (t.id === 'q-again') return quizStart();
  if (t.id === 'q-change' || t.id === 'q-stop') { qz.round = null; quizRender(); return; }
  if (!r || !r.q) return;
  if (t.dataset.c != null && r.picked == null) {
    r.picked = +t.dataset.c;
    const ok = r.q.choices[r.picked].ok;
    mark(r.q.key, ok);
    if (ok) r.right++; else r.missed.push(r.q.id);
    quizRender();
    return;
  }
  if (t.id === 'q-reveal') { r.text = $('q-own').value; r.revealed = true; r.missed.push(r.q.id); quizRender(); return; }
  if (t.id === 'q-grade') {
    const text = $('q-own').value.trim();
    if (!text) { toast('Write your answer first.'); return; }
    r.text = text; r.busy = true; quizRender();
    const it = P.items[r.q.id];
    grade(store.get('quiz.key', ''), it, r.q.shown.map((k) => [k, verseText(k)]), text)
      .then((g) => { r.graded = g; const ok = g.verdict === 'got_it'; mark(r.q.key, ok); if (ok) r.right++; else r.missed.push(r.q.id); })
      .catch((err) => { r.graded = { error: err.message || String(err) }; r.missed.push(r.q.id); })
      .finally(() => { r.busy = false; if (qz.round === r) quizRender(); });
    return;
  }
  if (t.id === 'q-next') { r.n++; if (r.n >= ROUND) { r.done = true; quizRender(); window.scrollTo(0, 0); } else quizNext(); }
}

// ---------- views ----------

function show(view) {
  for (const v of ['ask', 'lib', 'quiz', 'setup']) $(v).classList.toggle('hidden', v !== view);
  $('bar').classList.toggle('hidden', view === 'setup');
  $('lib-btn').classList.toggle('on', view === 'lib');
  $('quiz-btn').classList.toggle('on', view === 'quiz');
  document.body.classList.toggle('on-ask', view === 'ask');
  if (view === 'lib') renderLib();
  if (view === 'quiz') quizRender();
}

// ---------- detail sheet ----------

function itemDetail(id) {
  const it = P.items[id];
  const parts = [`<div class="kind">${KIND[it.k]}${it.k === 'q' ? ' · ' + esc(it.kind) : ''}${it.k === 'd' ? ' · ' + esc(it.topic) : ''}${it.k === 'r' ? ' · ' + esc(it.state) : ''}</div>`];
  const versesOf = (keys) => keys.filter((k) => P.index.verses[k]).map((k) => {
    const [bsb, lf] = P.index.verses[k];
    return `<div class="vfull"><a class="vr ref" data-v="${esc(k)}">${esc(k)}</a><p class="vt">${esc(lf || bsb)}</p></div>`;
  }).join('');
  const links = (ids, head) => (ids.length ? `<h3>${head}</h3>${ids.map(card).join('')}` : '');
  const back = (P.back.get(id) || []).filter((x) => !(it.l || []).includes(x));

  switch (it.k) {
    case 'd':
      parts.push(`<h2>D${it.n}. ${inline(it.text, it.b)}</h2>`);
      if (it.sure) parts.push(`<span class="sure">${esc(it.sure)}</span>`);
      if (it.refs) parts.push(`<h3>Refs</h3><div class="prose"><p>${inline(it.refs, it.b)}</p></div>`);
      parts.push(versesOf(it.v));
      if (it.notes) parts.push(`<h3>His notes</h3><div class="prose">${block(it.notes, it.b)}</div>`);
      break;
    case 'r':
      parts.push(`<h2>R${it.n}. ${inline(it.text, it.b)}</h2>`);
      if (it.refs) parts.push(`<h3>Refs</h3><div class="prose"><p>${inline(it.refs, it.b)}</p></div>`);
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
  parts.push(links((it.l || []), 'It names'));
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
  const lfAny = keys.some((k) => (P.index.verses[k] || [])[1]);
  const by = [...new Set(keys.flatMap((k) => P.citedBy.get(k) || []))];
  const order = { d: 0, r: 1, a: 2, f: 3, q: 4 };
  by.sort((a, b) => order[P.items[a].k] - order[P.items[b].k]);
  return `<div class="kind">Verse · ${lfAny ? 'Lightfoot' : 'BSB'}</div><h2>${esc(head)}</h2>${vs}
    ${by.length ? `<h3>Cited in his notes · ${by.length}</h3>${by.slice(0, 40).map(card).join('')}` : ''}`;
}

function openDetail(what, push = true) {
  const body = $('detail-body');
  body.innerHTML = (stack.length ? '<div class="back-row"><button id="d-back">‹ Back</button></div>' : '')
    + (what.id ? itemDetail(what.id) : verseDetail(what.v));
  const wasOpen = !$('detail').classList.contains('hidden');
  $('detail').classList.remove('hidden');
  $('scrim').classList.remove('hidden');
  document.body.classList.add('panel');
  $('detail').scrollTop = 0;
  if (push) history.pushState({ sheet: 'detail', what, depth: stack.length, under: wasOpen }, '');
}

function goDetail(what) {
  if (!$('detail').classList.contains('hidden') && openDetail.cur) stack.push(openDetail.cur);
  else stack = [];
  openDetail.cur = what;
  openDetail(what);
}

function closeSheets() {
  for (const s of ['detail', 'menu-sheet']) $(s).classList.add('hidden');
  $('scrim').classList.add('hidden');
  document.body.classList.remove('panel');
  stack = [];
  openDetail.cur = null;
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
  $('theme-color').content = on ? '#0B1626' : '#D9622B';
  // Day says "only light": a phone in dark mode may then not paint its own dark over it (Chrome's Auto Dark).
  $('color-scheme').content = on ? 'dark' : 'only light';
  try { localStorage.theme = t; } catch (e) { /* private mode */ }
}
darkQuery.addEventListener('change', () => { if (savedTheme() === 'system') applyTheme('system'); });

async function applySize(i) {
  i = Math.max(0, Math.min(SIZES.length - 1, i));
  document.documentElement.style.setProperty('--fs', `${1.08 * SIZES[i]}rem`);
  await db.meta.set('size', i);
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
  const row = $('menu-sync');
  row.classList.add('busy');
  try {
    const changed = await sync(cfg);
    if (changed || !P) await load();
    if (!quiet) toast(changed ? 'Berean\'s notes updated.' : 'Already up to date.');
    // A newer app? Reload into it.
    const res = await fetch(`js/version.js?t=${Date.now()}`, { cache: 'no-store' }).then((r) => r.text()).catch(() => '');
    const m = res.match(/name:\s*'([^']+)'/);
    if (m && m[1] !== RELEASE.name) {
      const reg = await navigator.serviceWorker?.getRegistration();
      await reg?.update();
      location.reload();
    }
  } catch (e) {
    if (!quiet) toast(e.message, 4000);
  } finally {
    row.classList.remove('busy');
    showRelease();
  }
}

async function load() {
  const idx = await loadIndex();
  if (!idx) return false;
  P = prepare(idx);
  quiz = null; // a new index: the next question is made from it
  renderHome();
  return true;
}

async function connect() {
  const repo = $('repo-in').value.trim() || DEFAULT_REPO;
  const token = $('token-in').value.trim();
  const msg = $('setup-msg');
  msg.className = 'msg';
  if (!token) { msg.textContent = 'A token is needed.'; msg.classList.add('err'); return; }
  msg.textContent = 'Syncing…';
  try {
    cfg = { repo, token };
    await sync(cfg);
    await db.meta.set('cfg', cfg);
    await load();
    msg.textContent = '';
    show('ask');
    showRelease();
  } catch (e) {
    msg.textContent = e.message;
    msg.classList.add('err');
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
  $('ask-in').addEventListener('focus', () => { if ($('ask-in').value.trim()) runAsk($('ask-in').value, false, true); });
  // Live: the results and the concept map follow the question as it is typed (Harold, 2026-12-10).
  let liveTimer;
  $('ask-in').addEventListener('input', () => {
    fit();
    clearTimeout(liveTimer);
    liveTimer = setTimeout(() => { if (P) runAsk($('ask-in').value, false, true); }, 220);
  });
  $('ask-in').addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); clearTimeout(liveTimer); $('ask-in').blur(); runAsk($('ask-in').value); }
  });
  $('home-btn').addEventListener('click', () => {
    closeSheets();
    show('ask');
    runAsk('', false);
    history.pushState({ view: 'ask', q: '' }, '');
    $('ask-in').focus();
  });
  $('lib-btn').addEventListener('click', () => { closeSheets(); show('lib'); history.pushState({ view: 'lib' }, ''); });
  $('quiz-btn').addEventListener('click', () => { closeSheets(); show('quiz'); history.pushState({ view: 'quiz' }, ''); });
  $('quiz-body').addEventListener('click', quizClick);
  $('quiz-body').addEventListener('change', (e) => {
    if (e.target.id === 'qbook') { qz.set.book = +e.target.value; store.set('quiz.set', qz.set); }
    if (e.target.id === 'qkey-in') store.set('quiz.key', e.target.value.trim());
  });
  $('lib-tabs').addEventListener('click', (e) => {
    const b = e.target.closest('button');
    if (b) { libTab = b.dataset.tab; renderLib(); }
  });
  $('menu-btn').addEventListener('click', () => {
    $('menu-sheet').classList.remove('hidden');
    $('scrim').classList.remove('hidden');
    history.pushState({ sheet: 'menu' }, '');
  });
  $('scrim').addEventListener('click', () => history.back());
  // Swipe a sheet down to close it: the detail sheet closes whole (like its X), the menu steps back.
  swipeToClose($('detail'), () => $('detail-close').click());
  swipeToClose($('menu-sheet'), () => history.back());
  $('detail-close').addEventListener('click', () => {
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
  $('connect-btn').addEventListener('click', connect);
  $('setup-cancel').addEventListener('click', () => show('ask'));

  // Any link or card anywhere opens the detail sheet.
  document.addEventListener('click', (e) => {
    if (e.target.id === 'd-back') { history.back(); return; }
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
      g.setAttribute('aria-label', open ? 'Show less' : 'Show all of it');
      return;
    }
    if (e.target.id === 'more-btn') {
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
    drawMap();
  });
  $('results').addEventListener('keydown', (e) => {
    if ((e.key === 'Enter' || e.key === ' ') && e.target.matches('[role="button"]')) { e.preventDefault(); e.target.click(); }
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
    if (s.view === 'lib') show('lib');
    else if (s.view === 'quiz') show('quiz');
    else { show('ask'); runAsk(s.q || '', false); }
  });
}

// ---------- start ----------

async function start() {
  if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});
  applyTheme(savedTheme());
  wire();
  showRelease();
  cfg = await db.meta.get('cfg');
  const have = await load();
  if (!cfg || !have) { openSetup(); return; }
  show('ask');
  history.replaceState({ view: 'ask', q: '' }, '');
  showRelease();
  doSync(true);
}

start();
