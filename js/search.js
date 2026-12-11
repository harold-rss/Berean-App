// Search: find what in Berean's notes lies nearest a question, then light up what it
// links to. Plain code, no model (SCOPE.md: clever code first, AI second).
//
// 1. Words: the same word rules as Berean's own scripts/answers_near.py (stop words,
//    a trailing s), plus a light stem so "killing" meets "killer".
// 2. Score: rare words weigh more (idf over all his notes and the cited verses).
// 3. Constellation: the best items pass part of their score to what they link to
//    (verses they cite, doctrines and questions they name, items that name them),
//    so a question brings up the whole cluster, not single hits.

const STOP = new Set(`a about after again all also an and any are as at be because been before being between both but
by can could did do does doing don't dont each few for from gave give given had has have he her hers him his how i if
in into is it its just made make me more most much must my name no not now of on one only or other our out over own
people said same say says she should so some such tell than that the their them then there these they thing things
this those three through to too two up us very was way we were what when where which while who whom why will with
would you your yours`.split(/\s+/));

const SUFFIX = /(ation|ness|ings|ing|eth|est|ers|er|ed|ly|ful)$/;

export function words(text) {
  const out = [];
  for (let w of (text.toLowerCase().match(/[a-zĀ-ɏḀ-ỿ`’']+/g) || [])) {
    w = w.replace(/^[`’']+|[`’']+$/g, '');
    if (w.endsWith("'s") || w.endsWith('’s')) w = w.slice(0, -2);
    if (w.length > 4 && w.endsWith('s') && !w.endsWith('ss')) w = w.slice(0, -1);
    if (w.length > 2 && !STOP.has(w)) out.push(w);
  }
  return out;
}

// The light stem: matching only, never shown.
export function stem(w) {
  const s = w.replace(SUFFIX, '');
  return s.length >= 4 ? s : w;
}

export const stems = (text) => new Set(words(text).map(stem));

// ---- Refs: "Gen 1:27", "genesis 1:27-28", "1 kgs 19:15", "D12", "R4", "2 Kgs Q19" ----

export function makeRefs(books) {
  const alias = new Map(); // lower-case form -> book number
  const abbr = new Map();  // book number -> abbr ("Gen")
  const name = new Map();  // book number -> name ("Genesis")
  for (const [n, nm, ab] of books) {
    abbr.set(n, ab); name.set(n, nm);
    const forms = [nm, ab, nm.replace(/^(\d) /, '$1'), ab.replace(/^(\d) /, '$1')];
    const m = nm.match(/^(\d )?(.*)$/);
    forms.push((m[1] || '') + m[2].slice(0, 3), (m[1] || '') + m[2].slice(0, 2));
    for (const f of forms) {
      const k = f.toLowerCase();
      if (!alias.has(k)) alias.set(k, n);
    }
  }
  alias.set('psalms', alias.get('psalm') || alias.get('psalms'));
  const alt = [...alias.keys()].sort((a, b) => b.length - a.length)
    .map((x) => x.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/ /g, '\\s?')).join('|');
  // book? c:v(-v2 | -c2:v2)?
  const REF = new RegExp(`(?:\\b(${alt})\\.?\\s+)?(?<![\\d:])(\\d+):(\\d+)(?:\\s*(?:-|–|—|to)\\s*(?:(\\d+):)?(\\d+))?`, 'gi');
  const TAIL = /^(,\s*)(\d+)(?:\s*[-–]\s*(\d+))?(?![\d:])/;
  const GLUE = /^[\s,;:()[\].–-]*(?:(?:and|with|compare|cf|also|see|to)\b[\s,;:()[\].–-]*)*$/i;
  const lookup = (b) => alias.get(b.toLowerCase().replace(/\s+/g, ' ')) ?? alias.get(b.toLowerCase().replace(/\s+/g, ''));

  // Split text into pieces: plain strings and {ref, keys:[...], text} for each citation.
  // A book named carries through its list of refs; after other words a bare ref is in
  // the default book again (the same rule as the index script).
  function scan(text, defBook) {
    const out = [];
    let last = 0, cur = defBook, lastEnd = 0;
    REF.lastIndex = 0;
    let m;
    while ((m = REF.exec(text))) {
      if (!GLUE.test(text.slice(lastEnd, m.index))) cur = defBook;
      lastEnd = m.index + m[0].length;
      if (m[1]) cur = lookup(m[1]) ?? cur;
      if (!cur) continue;
      const ab = abbr.get(cur);
      const c1 = +m[2], v1 = +m[3];
      const c2 = m[4] ? +m[4] : c1, v2 = m[5] ? +m[5] : v1;
      const keys = [];
      if (c1 === c2) for (let v = v1; v <= v2 && v - v1 < 60; v++) keys.push(`${ab} ${c1}:${v}`);
      else keys.push(`${ab} ${c1}:${v1}`);
      if (m.index > last) out.push(text.slice(last, m.index));
      out.push({ text: m[0], keys });
      last = m.index + m[0].length;
      // ", 30" or ", 30-34" after a ref: more verses in the same chapter.
      let t;
      while ((t = TAIL.exec(text.slice(last)))) {
        const a = +t[2], b = t[3] ? +t[3] : a;
        const tk = [];
        for (let v = a; v <= b && v - a < 60; v++) tk.push(`${ab} ${c1}:${v}`);
        out.push(t[1]);
        out.push({ text: t[0].slice(t[1].length), keys: tk });
        last += t[0].length;
      }
      lastEnd = last;
      REF.lastIndex = last;
    }
    if (last < text.length) out.push(text.slice(last));
    return out;
  }

  return { scan, abbr, name, lookup };
}

// ---- The index, prepared once after each sync ----

export function prepare(index) {
  const items = index.items;
  const refs = makeRefs(index.books);
  const back = new Map();    // item id -> ids that link to it
  const citedBy = new Map(); // verse key -> ids that cite it
  const add = (map, k, v) => { if (!map.has(k)) map.set(k, []); map.get(k).push(v); };
  for (const [id, it] of Object.entries(items)) {
    for (const l of it.l || []) add(back, l, id);
    for (const v of it.v || []) add(citedBy, v, id);
    for (const v of it.nv || []) if (!(it.v || []).includes(v)) add(citedBy, v, id);
  }

  // Searchable fields per unit, with weights. Long texts are damped by length.
  const units = [];
  const unit = (id, text, w, damp) => {
    if (!text) return;
    const s = stems(text);
    units.push({ id, s, w, len: damp ? Math.max(1, Math.sqrt(words(text).length / 30)) : 1 });
  };
  for (const [id, it] of Object.entries(items)) {
    switch (it.k) {
      case 'd': unit(id, it.text, 1.4); unit(id, it.topic, 0.5); unit(id, it.notes, 0.35, true); break;
      case 'r': unit(id, it.text, 1.2); unit(id, it.notes, 0.3, true); break;
      case 'q': unit(id, it.text, 0.9, true); break;
      case 'a': unit(id, it.asked, 2); unit(id, it.text, 0.6, true); break;
      case 'f': unit(id, it.text, 0.8, true); break;
      case 't': unit(id, it.text, 1); break;
      default:
    }
  }
  for (const [key, [bsb, lf]] of Object.entries(index.verses)) unit('v:' + key, (lf || '') + ' ' + bsb, 0.7, true);

  const df = new Map();
  for (const u of units) for (const w of u.s) df.set(w, (df.get(w) || 0) + 1);
  const N = units.length;
  const idf = (w) => Math.log((N + 1) / ((df.get(w) || 0) + 1));

  return { index, items, refs, back, citedBy, units, idf };
}

// ---- Ask ----

const KIND_CAP = { d: 8, a: 4, f: 8, r: 4, q: 6, t: 3 };

export function ask(P, question) {
  const q = new Set(words(question).map(stem));
  const score = new Map();   // id or 'v:key' -> score
  const direct = new Map();  // the same, from shared words only (before the light spreads)
  const shared = new Map();  // id -> Set of matched stems
  const bump = (id, s) => score.set(id, (score.get(id) || 0) + s);

  for (const u of P.units) {
    let s = 0;
    for (const w of q) if (u.s.has(w)) {
      s += P.idf(w);
      if (!shared.has(u.id)) shared.set(u.id, new Set());
      shared.get(u.id).add(w);
    }
    if (s > 0) { bump(u.id, (s * u.w) / u.len); direct.set(u.id, (direct.get(u.id) || 0) + (s * u.w) / u.len); }
  }

  // Direct pointers in the question: verse refs, D/R numbers, Q labels.
  const strong = 12;
  for (const p of P.refs.scan(question, null)) {
    if (typeof p === 'string') continue;
    for (const k of p.keys) {
      bump('v:' + k, strong * 2);
      for (const id of P.citedBy.get(k) || []) bump(id, strong);
    }
  }
  for (const m of question.matchAll(/\b([DR])(\d+)\b/g)) if (P.items[m[1] + m[2]]) bump(m[1] + m[2], strong * 3);
  for (const m of question.matchAll(/\b(?:(\d?\s?[A-Za-z]+)\s)?Q(\d+)\b/g)) {
    const b = m[1] && P.refs.lookup(m[1]);
    if (b && P.items[`${P.refs.abbr.get(b)} Q${m[2]}`]) bump(`${P.refs.abbr.get(b)} Q${m[2]}`, strong * 3);
  }

  // Constellation: the strongest items pass part of their light along their links.
  const top = [...score.entries()].filter(([id]) => !id.startsWith('v:'))
    .sort((a, b) => b[1] - a[1]).slice(0, 40);
  const best = top.length ? top[0][1] : 0;
  for (const [id, s] of top) {
    if (s < best * 0.15) break;
    const it = P.items[id];
    for (const l of it.l || []) bump(l, s * 0.3);
    for (const b of P.back.get(id) || []) bump(b, s * 0.15);
    for (const v of it.v || []) bump('v:' + v, s * 0.4);
    for (const v of it.nv || []) bump('v:' + v, s * 0.12);
  }

  // Group by kind, best first.
  const groups = { d: [], a: [], f: [], r: [], q: [], t: [], v: [] };
  for (const [id, s] of [...score.entries()].sort((a, b) => b[1] - a[1])) {
    if (id.startsWith('v:')) { if (groups.v.length < 12) groups.v.push({ key: id.slice(2), s }); continue; }
    const k = P.items[id].k;
    if (groups[k].length < (KIND_CAP[k] || 5)) groups[k].push({ id, s });
  }
  // Drop the faint tail of each group.
  for (const k of Object.keys(groups)) {
    const g = groups[k];
    if (g.length) groups[k] = g.filter((x) => x.s >= g[0].s * 0.2);
  }
  return { groups, terms: q, shared, direct, score, empty: !score.size };
}

// What an item answers: the bracketed label of an answered question, what his answer
// was asked, a doctrine itself, a topic's name.
export function questionOf(it) {
  if (it.k === 'a') return it.asked;
  if (it.k === 'q') { const m = it.text.match(/^\(([^)]*(?:\([^)]*\)[^)]*)*)\)/); return m ? m[1] : null; }
  if (it.k === 'd') return it.text;
  if (it.k === 't') return it.text;
  return null;
}
// ---- The concept map (Harold, 2026-12-11) ----
// Four levels, top to bottom: your words; the concept Berean can already answer
// (an answered question, his answer, a doctrine or a topic); the doctrines, reasoning,
// answers and findings tied to it; the verses they cite. An orange line joins the same
// word on two levels; a navy line is a link or a citation in his notes.

// A text cut into pieces for drawing: {t, s} where s is the stem, or null for a gap or a stop word.
export function tokens(text) {
  return String(text || '').split(/([a-zĀ-ɏḀ-ỿ`’']+)/i).filter(Boolean).map((t) => {
    const w = words(t)[0];
    return { t, s: w ? stem(w) : null };
  });
}

const MAIN = (it) => it.k === 'd' ? `${it.topic || ''} ${it.text}` : it.k === 'a' ? `${it.asked} ${it.text}` : it.text;
const LEVEL3 = new Set(['d', 'r', 'a', 'f', 'q']);
// Keep the rarest few shared words, so a box isn't tied up by every common word.
const rarest = (P, set, n) => [...set].sort((a, b) => P.idf(b) - P.idf(a)).slice(0, n);

// Verse keys named in the question ("Gen 1:27").
export function refKeys(P, question) {
  const keys = [];
  for (const p of P.refs.scan(question, null)) if (typeof p !== 'string') keys.push(...p.keys);
  return keys;
}

export function concepts(P, r, question, n = 3) {
  const named = new Set(refKeys(P, question));
  const cand = [];
  for (const [id, s] of r.score) {
    const it = P.items[id];
    if (!it) continue;
    const ok = it.k === 'a' || it.k === 'd' || it.k === 't' || (it.k === 'q' && it.kind === 'answered');
    if (!ok || !questionOf(it)) continue;
    const cites = [...(it.v || []), ...(it.nv || [])].some((k) => named.has(k));
    if (!r.direct.has(id) && !cites) continue;
    // the words must show in what the map draws, so their lines can be seen
    if (!cites && ![...stems(conceptText(it, r.terms))].some((x) => r.terms.has(x))) continue;
    cand.push({ id, s: s * (it.k === 'a' || it.k === 'q' ? 1.5 : 1), share: r.shared.get(id)?.size || 0, cites });
  }
  cand.sort((a, b) => b.s - a.s);
  const need = Math.min(2, r.terms.size);
  const best = cand[0]?.s || 0;
  // A one-word topic ("creation") or an item citing the verse you named needs no more words.
  const strong = cand.filter((c) => (c.share >= need || c.cites || P.items[c.id].k === 't') && c.s >= best * 0.35);
  // Nothing shares two of your words: offer the nearest by its rarest shared word.
  return (strong.length ? strong : cand.slice(0, n)).slice(0, n).map((c) => c.id);
}

// The concept as the map shows it: for one of his questions, the question itself (the
// label before it is often one word, "(carried)"); cut to about 32 words around your words.
function conceptText(it, qs) {
  let t = questionOf(it);
  if (it.k === 'q') {
    const rest = it.text.replace(/^\([^)]*(?:\([^)]*\)[^)]*)*\)[.*\s]*/, '');
    const m = rest.match(/^[^?]{0,400}\?/);
    if (m) t = m[0]; else if (t.split(/\s+/).length < 4) t = `${t}: ${rest.split(/(?<=[.!?])\s/)[0]}`;
  }
  const w = t.split(/\s+/);
  if (w.length <= 32) return t;
  const at = Math.max(0, w.findIndex((x) => { const y = words(x)[0]; return y && qs.has(stem(y)); }));
  const from = Math.max(0, Math.min(at - 6, w.length - 32));
  return (from ? '…' : '') + w.slice(from, from + 32).join(' ') + (from + 32 < w.length ? '…' : '');
}

export function conceptMap(P, r, question, pick = 0) {
  const qs = r.terms;
  const cands = concepts(P, r, question);
  const named = refKeys(P, question);
  const cid = cands[Math.min(pick, cands.length - 1)] || null;
  const c = cid ? P.items[cid] : null;
  const ctoks = c ? tokens(conceptText(c, qs)) : [];
  const cs = new Set(ctoks.map((t) => t.s).filter(Boolean));
  const near = new Set(c ? [...(c.l || []), ...(P.back.get(cid) || [])] : []);
  const sc = (id) => r.score.get(id) || 0;

  // Level 3: what the concept links to first, then what your words reach.
  const pool = new Map();
  for (const id of near) if (P.items[id] && LEVEL3.has(P.items[id].k) && id !== cid) pool.set(id, sc(id) + 1000);
  if (pool.size < 4) for (const [id] of [...r.score].filter(([id]) => !id.startsWith('v:') && id !== cid && !pool.has(id)
    && LEVEL3.has(P.items[id]?.k) && r.shared.get(id)?.size).sort((a, b) => b[1] - a[1]).slice(0, 4 - pool.size)) pool.set(id, sc(id));
  const mid = [...pool].sort((a, b) => b[1] - a[1]).slice(0, 4).map(([id]) => {
    const st = stems(MAIN(P.items[id]));
    const up = rarest(P, [...cs].filter((s) => st.has(s)), 2);
    const qup = rarest(P, [...qs].filter((s) => st.has(s) && !cs.has(s)), 2);
    return { id, up, qup, linked: near.has(id) };
  });

  // Level 4: verses the concept and level 3 cite, best first.
  const cites = new Map();
  const cite = (k, from) => { if (!cites.has(k)) cites.set(k, new Set()); if (from) cites.get(k).add(from); };
  for (const k of c?.v || []) cite(k, null);
  for (const m of mid) for (const k of P.items[m.id].v || []) cite(k, m.id);
  let keys = [...new Set([...named.filter((k) => P.index.verses[k]).slice(0, 2), ...[...cites.keys()].sort((a, b) => sc('v:' + b) - sc('v:' + a))])].slice(0, 5);
  if (!keys.length) keys = [...r.score].filter(([id]) => id.startsWith('v:') && r.shared.get(id)?.size)
    .sort((a, b) => b[1] - a[1]).slice(0, 4).map(([id]) => id.slice(2));
  const bot = keys.map((k) => {
    const st = r.shared.get('v:' + k) || new Set();
    const v = P.index.verses[k];
    const vs = v ? stems(`${v[1] || ''} ${v[0]}`) : new Set();
    return {
      key: k,
      from: [...(cites.get(k) || [])],
      // a verse already joined to level 3 doesn't also draw lines to the concept
      fromConcept: !cites.get(k)?.size && !!(c?.v || []).includes(k),
      named: named.includes(k) && !cites.get(k)?.size && !(c?.v || []).includes(k),
      up: cites.get(k)?.size ? [] : rarest(P, [...cs].filter((s) => vs.has(s)), 1),
      qup: c || cites.get(k)?.size ? [] : rarest(P, [...st], 2),
    };
  });

  const below = new Set([...mid.flatMap((m) => m.up), ...bot.flatMap((b) => b.up)]);
  const reach = new Set([...cs, ...mid.flatMap((m) => m.qup), ...bot.flatMap((b) => b.qup)]);
  return {
    q: P.refs.scan(question, null).flatMap((p) => (typeof p === 'string'
      ? tokens(p).map((t) => ({ ...t, hit: !!t.s && reach.has(t.s) }))
      : [{ t: p.text, s: null, ref: p.keys, hit: p.keys.some((k) => keys.includes(k)) }])),
    cands, pick: cid ? cands.indexOf(cid) : 0, nearest: !!c && !(r.shared.get(cid)?.size >= Math.min(2, qs.size)) && c.k !== 't',
    concept: c && { id: cid, named: named.some((k) => [...(c.v || []), ...(c.nv || [])].includes(k)), toks: ctoks.map((t) => ({ ...t, hit: !!t.s && qs.has(t.s), down: !!t.s && below.has(t.s) })) },
    mid, bot,
  };
}
