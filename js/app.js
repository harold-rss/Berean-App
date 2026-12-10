// Berean: ask what Berean has learned. Read-only over his notes (SCOPE.md).
// Views: Ask (question + answer pool), Library, Connection. One detail sheet
// (a bottom sheet on a phone, a side panel on a wide screen) opens any doctrine,
// principle, question, answer, finding, topic or verse; links inside it open the next.

import { db } from './db.js';
import { sync, loadIndex } from './sync.js';
import { prepare, ask, words, stem, didYouMean, wordMap, questionOf } from './search.js';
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
  // "Did you mean": what Berean can answer, nearest your words (tap to open it).
  const dym = didYouMean(P, r);
  if (dym.length) html += `<section class="group dym"><h2>Did you mean</h2><p class="dym-sub">He can answer these:</p>${dym.map((x) => {
    const it = P.items[x.id];
    const tag = it.k === 'd' ? `D${it.n}` : it.k === 'a' ? title(x.id) : x.id;
    return `<button class="dym-row k-${it.k}" data-id="${esc(x.id)}"><span class="id">${esc(tag)}</span><span class="dq">${plain(questionOf(it), it.b)}</span></button>`;
  }).join('')}</section>`;
  // The map: your words on top, lines down to the doctrines and verses they reach.
  const wm = wordMap(P, r, q);
  if (wm.mid.length || wm.bot.length) {
    html += `<section class="group"><h2>How your words connect</h2><div class="wmap" id="wmap"><svg class="wlines" aria-hidden="true"></svg>
      <div class="wrow wtop">${wm.top.map((t) => `<span class="ww${[...wm.mid, ...wm.bot].some((b) => b.stems.has(t.s)) ? ' hit' : ''}" data-s="${esc(t.s)}">${esc(t.w)}</span>`).join('')}</div>
      ${wm.mid.length ? `<div class="wrow wmid">${wm.mid.map((b) => {
        const it = P.items[b.id];
        return `<button class="wn d" data-id="${esc(b.id)}" data-st="${esc([...b.stems].join(' '))}"><b>D${it.n}</b><span>${esc(it.topic)}</span></button>`;
      }).join('')}</div>` : ''}
      ${wm.bot.length ? `<div class="wrow wbot">${wm.bot.map((b) => {
        const k = b.id.slice(2);
        return `<button class="wn v" data-v="${esc(k)}" data-from="${esc(b.from.join('|'))}" data-st="${b.from.length ? '' : esc([...b.stems].join(' '))}"><b>${esc(k)}</b></button>`;
      }).join('')}</div>` : ''}</div></section>`;
  }
  html += sec('Doctrines', g.d, (x) => card(x.id));
  html += g.v.length ? `<section class="group"><h2>Verses it lights up</h2><div class="verses">${g.v.map((x) => verseChip(x.key)).join('')}</div></section>` : '';
  html += sec('His answers', g.a, (x) => card(x.id));
  html += sec('From his sessions', g.f, (x) => card(x.id));
  html += sec('Reasoning', g.r, (x) => card(x.id));
  html += sec('Questions he holds', g.q, (x) => card(x.id));
  html += sec('Topics', g.t, (x) => card(x.id));
  $('results').innerHTML = html || '<p class="none">Nothing in his notes shares words with that. Try other words, a verse (Gen 1:27) or a doctrine number (D12).</p>';
  if (push) history.pushState({ view: 'ask', q }, '');
  else if (live) history.replaceState({ view: 'ask', q }, '');
  if (!live) window.scrollTo(0, 0);
  drawMap();
}

// Lines from each word to every doctrine or verse that shares it: drawn after layout,
// and again when the screen changes width.
function drawMap() {
  const box = $('wmap');
  if (!box) return;
  const svg = box.querySelector('svg');
  const o = box.getBoundingClientRect();
  svg.setAttribute('viewBox', `0 0 ${o.width} ${o.height}`);
  let d = '';
  const line = (a, b) => {
    const wb = a.getBoundingClientRect(), nb = b.getBoundingClientRect();
    const x1 = wb.left + wb.width / 2 - o.left, y1 = wb.bottom - o.top + 2;
    const x2 = nb.left + nb.width / 2 - o.left, y2 = nb.top - o.top - 2;
    const my = (y1 + y2) / 2;
    d += `M${x1.toFixed(1)} ${y1.toFixed(1)}C${x1.toFixed(1)} ${my.toFixed(1)} ${x2.toFixed(1)} ${my.toFixed(1)} ${x2.toFixed(1)} ${y2.toFixed(1)}`;
  };
  const words = [...box.querySelectorAll('.ww')];
  for (const n of box.querySelectorAll('.wn')) {
    const st = new Set((n.dataset.st || '').split(' ').filter(Boolean));
    for (const w of words) if (st.has(w.dataset.s)) line(w, n); // a word to what shares it
    for (const id of (n.dataset.from || '').split('|').filter(Boolean)) { // a doctrine to the verse it cites
      const m = box.querySelector(`.wn.d[data-id="${CSS.escape(id)}"]`);
      if (m) line(m, n);
    }
  }
  svg.innerHTML = `<path d="${d}"/>`;
}
window.addEventListener('resize', () => requestAnimationFrame(drawMap));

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

// ---------- views ----------

function show(view) {
  for (const v of ['ask', 'lib', 'setup']) $(v).classList.toggle('hidden', v !== view);
  $('bar').classList.toggle('hidden', view === 'setup');
  $('lib-btn').classList.toggle('on', view === 'lib');
  document.body.classList.toggle('on-ask', view === 'ask');
  if (view === 'lib') renderLib();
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
  // Live: "Did you mean" and the word map follow the question as it is typed (Harold, 2026-12-10).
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
