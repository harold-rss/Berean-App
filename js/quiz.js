// Quiz (Harold, 2026-12-14): sharpen his theology by learning what Berean found.
// Every question is built by code from Berean's own index: his doctrines, the verses he
// cites for them, the links his notes make and the reasoning principles his findings name.
// Nothing from outside (no traditions, commentaries or frameworks). After each answer the
// app shows Berean's own words and verses, so a miss teaches.
//
// One optional mode, "In your own words", is graded by Claude (a model) with Harold's own
// Anthropic key: it costs money and is marked so. Everything else runs offline.

import { words, stem } from './search.js';

export const TYPES = {
  concl: { name: 'What did he conclude?', hint: 'Verses → his doctrine' },
  verse: { name: 'Which verse backs it?', hint: 'His finding → the verse' },
  tie: { name: 'What did he tie it to?', hint: 'A doctrine → the one he linked' },
  rule: { name: 'Which principle was at work?', hint: 'A finding → his reasoning' },
  own: { name: 'In your own words', hint: 'AI-graded', ai: true },
};

const ROUND = 10;
const shuffle = (a) => { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
const pick = (a) => a[Math.floor(Math.random() * a.length)];

// ---------- what he has learned, kept on the device ----------

const store = {
  get(k, d) { try { return JSON.parse(localStorage[k]); } catch (e) { return d; } },
  set(k, v) { try { localStorage[k] = JSON.stringify(v); } catch (e) { /* private mode */ } },
};
let stats = store.get('quiz.stats', {}); // "concl:D12" -> [right, wrong, last time]
function mark(key, ok) {
  const s = stats[key] || [0, 0, 0];
  s[ok ? 0 : 1]++; s[2] = Date.now();
  if (!ok) s[3] = 1; else delete s[3]; // s[3]: missed last time, so it comes back soon
  stats[key] = s;
  store.set('quiz.stats', stats);
}
// Unseen and missed questions come up most; ones he keeps getting right, least.
function weight(key) {
  const s = stats[key];
  if (!s) return 3;
  if (s[3]) return 6;
  return 1 / (1 + s[0]);
}

// ---------- the question makers ----------

export function makeQuiz(ctx) {
  const { P, esc, inline, card, verseText } = ctx;
  const it = (id) => P.items[id];
  const has = (k) => !!P.index.verses[k];
  const kindOf = (k) => Object.entries(P.items).filter(([, x]) => x.k === k).map(([id]) => id);
  const D = kindOf('d'), F = kindOf('f'), R = kindOf('r');
  const stemSet = (t) => new Set(words(t).map(stem));
  const alike = (a, b) => { // share of words two statements have in common
    const A = stemSet(a), B = stemSet(b);
    let n = 0; for (const w of A) if (B.has(w)) n++;
    return n / Math.max(1, Math.min(A.size, B.size));
  };
  const linked = (a, b) => (it(a).l || []).includes(b) || (it(b).l || []).includes(a);
  const book = (key) => key.replace(/ \d+:\d+$/, '');

  // His text with the giveaways hidden: verse refs become "…", D and R numbers "D?" and "R?".
  function masked(text, b, hideR = false) {
    let out = '';
    for (const p of P.refs.scan(text, b)) out += typeof p === 'string' ? p : '…';
    out = esc(out).replace(/\*\*(.+?)\*\*/g, '<b>$1</b>').replace(/`([^`]+)`/g, '<i class="w">$1</i>')
      .replace(/\b(?:[1-3]?\s?[A-Z][a-z]+\s)?Q\d+\b/g, 'Q?').replace(/\bD\d+\b/g, 'D?');
    return hideR ? out.replace(/\bR\d+\b/g, '<b class="blank">R?</b>') : out;
  }
  const verseBox = (keys) => keys.map((k) => `<div class="vfull"><a class="vr ref" data-v="${esc(k)}">${esc(k)}</a><p class="vt">${esc(verseText(k))}</p></div>`).join('');

  // Look-alikes for a wrong answer: first his meaning neighbours (close, so plausible),
  // then the same topic or book, then any of the same kind. Never the answer, never one
  // he linked to it, never one saying nearly the same thing.
  function lookalikes(id, kind, n, pool, bad = () => false) {
    const x = it(id), out = [];
    const ok = (c) => c !== id && it(c) && it(c).k === kind && !out.includes(c) && !linked(id, c) && !bad(c)
      && alike(it(c).text, x.text) < 0.6;
    const nn = (x.nn || []).map(([c]) => c);
    const tiers = [
      nn.filter((c) => it(c) && it(c).b === x.b),                           // close in meaning, same book
      shuffle(pool.filter((c) => x.topic && it(c).topic === x.topic)),       // same topic
      nn,                                                                    // close in meaning
      shuffle(pool.filter((c) => it(c).b === x.b)),                          // same book
      shuffle(pool.slice()),
    ];
    for (const tier of tiers) for (const c of tier) { if (out.length >= n) return out; if (ok(c)) out.push(c); }
    return out;
  }

  const makers = {
    // Verses → his doctrine. Shown: up to three verses he cites first. Choices: four doctrines.
    concl: {
      pool: D.filter((id) => it(id).v.some(has)),
      make(id) {
        const x = it(id), shown = x.v.filter(has).slice(0, 3);
        const wrong = lookalikes(id, 'd', 3, D, (c) => it(c).v.some((v) => shown.includes(v)));
        if (wrong.length < 3) return null;
        return {
          ask: `<p class="qlead">Berean read these verses. What did he conclude?</p>${verseBox(shown)}`,
          choices: [id, ...wrong].map((c) => ({
            id: c, ok: c === id, html: masked(it(c).text, it(c).b),
            tag: `D${it(c).n}`,
            why: c === id ? '' : `D${it(c).n} is his conclusion from ${inline(it(c).refs || it(c).v.slice(0, 3).join('; '), it(c).b)}, not from these verses.`,
          })),
          answer: card(id),
        };
      },
    },

    // His finding or doctrine → the verse he cites for it. Choices: four verses, refs hidden.
    verse: {
      pool: [...D, ...F].filter((id) => it(id).v.some(has)),
      make(id) {
        const x = it(id), cites = new Set([...(x.v || []), ...(x.nv || [])]);
        const right = x.v.filter(has)[0];
        // Look-alike verses: ones his close-in-meaning notes cite in the same book, then
        // nearby chapters of the same book, then the rest of the book.
        const chap = (k) => +k.match(/(\d+):\d+$/)[1];
        const sameBook = (k) => book(k) === book(right);
        const near = (x.nn || []).flatMap(([c]) => (it(c) ? it(c).v || [] : [])).filter(sameBook);
        const all = Object.keys(P.index.verses).filter(sameBook);
        const close = all.filter((k) => Math.abs(chap(k) - chap(right)) <= 3);
        const wrong = [];
        for (const k of [...shuffle(near), ...shuffle(close), ...shuffle(all)]) {
          if (wrong.length >= 3) break;
          if (!has(k) || cites.has(k) || wrong.includes(k) || verseText(k) === verseText(right)) continue;
          wrong.push(k);
        }
        if (wrong.length < 3) return null;
        const what = x.k === 'd'
          ? `<p class="qlead">Berean holds this (doctrine). Which verse does he cite for it?</p><div class="qstate">${masked(x.text, x.b)}</div>`
          : `<p class="qlead">Berean found this. Which verse does he cite for it?</p><div class="qstate">${masked(x.text, x.b)}</div>`;
        return {
          ask: what,
          choices: [right, ...wrong].map((k) => {
            const by = (P.citedBy.get(k) || []).filter((c) => c !== id)[0];
            return {
              v: k, ok: k === right, html: esc(verseText(k)), tag: k,
              why: k === right ? '' : by ? `He cites ${esc(k)} elsewhere, for <a class="lk" data-id="${esc(by)}">${esc(label(by))}</a>.` : `He doesn't cite ${esc(k)} for this.`,
            };
          }),
          answer: card(id),
        };
      },
    },

    // A doctrine → the doctrine his notes link it to.
    tie: {
      pool: D.filter((id) => (it(id).l || []).some((c) => it(c) && it(c).k === 'd')),
      make(id) {
        const x = it(id), right = pick(x.l.filter((c) => it(c) && it(c).k === 'd'));
        const wrong = lookalikes(id, 'd', 3, D, (c) => c === right);
        if (wrong.length < 3) return null;
        const n = it(right).n;
        const where = (x.notes || '').split(/\n|(?<=[.;])\s+/).find((s) => new RegExp(`\\bD${n}\\b`).test(s));
        return {
          ask: `<p class="qlead">Berean tied this doctrine (D${x.n}) to one of the four below. Which?</p><div class="qstate">${masked(x.text, x.b)}</div>`,
          choices: [right, ...wrong].map((c) => ({
            id: c, ok: c === right, html: masked(it(c).text, it(c).b), tag: `D${it(c).n}`,
            why: c === right ? '' : `D${it(c).n} is close in meaning, but his notes make no link between them.`,
          })),
          answer: (where ? `<p class="qwhere"><b>Where he made the link:</b> ${inline(where.replace(/^[-*]\s*/, ''), x.b)}</p>` : '') + card(id) + card(right),
        };
      },
    },

    // A finding → the reasoning principle (R) he used in it.
    rule: {
      pool: F.filter((id) => (it(id).text.match(/\bR\d+\b/g) || []).some((r) => P.items[r])),
      make(id) {
        const x = it(id), cited = [...new Set(x.text.match(/\bR\d+\b/g))].filter((r) => P.items[r]);
        const right = pick(cited);
        const wrong = shuffle(R.filter((r) => !cited.includes(r))).slice(0, 3);
        if (wrong.length < 3) return null;
        return {
          ask: `<p class="qlead">In this finding Berean leaned on one of his reasoning principles (hidden as R?). Which?</p><div class="qstate">${masked(x.text, x.b, true)}</div>`,
          choices: [right, ...wrong].map((c) => ({
            id: c, ok: c === right, html: esc(it(c).text), tag: `R${it(c).n}`,
            why: c === right ? '' : `He doesn't name R${it(c).n} in this finding.`,
          })),
          answer: card(right) + card(id),
        };
      },
    },

    // Verses → his doctrine, in Harold's own words, graded by Claude.
    own: {
      pool: D.filter((id) => it(id).v.some(has)),
      make(id) {
        const x = it(id), shown = x.v.filter(has).slice(0, 3);
        return {
          ask: `<p class="qlead">Berean read these verses. In your own words, what did he conclude? (Topic: ${esc(x.topic)})</p>${verseBox(shown)}`,
          shown, free: true, answer: card(id),
        };
      },
    },
  };

  function label(id) {
    const x = it(id);
    return x.k === 'd' ? `D${x.n}` : x.k === 'r' ? `R${x.n}` : x.k === 'f' ? `session ${x.s}, finding ${x.i}` : id;
  }

  // Books that have something to ask about, for the book filter.
  const books = P.index.books.filter(([n]) => D.some((id) => it(id).b === n) || F.some((id) => it(id).b === n));

  function next(types, bookNum, avoid) {
    const cands = [];
    for (const t of types) for (const id of makers[t].pool) {
      if (bookNum && it(id).b !== bookNum) continue;
      const key = `${t}:${id}`;
      if (!avoid.has(key)) cands.push([t, id, key, weight(key)]);
    }
    for (let tries = 0; tries < 30 && cands.length; tries++) {
      let r = Math.random() * cands.reduce((s, c) => s + c[3], 0), i = 0;
      while (i < cands.length - 1 && (r -= cands[i][3]) > 0) i++;
      const [t, id, key] = cands.splice(i, 1)[0];
      const q = makers[t].make(id);
      if (q) { q.type = t; q.id = id; q.key = key; if (q.choices) shuffle(q.choices); return q; }
    }
    return null;
  }

  return { next, books, pools: Object.fromEntries(Object.entries(makers).map(([t, m]) => [t, m.pool.length])) };
}

export { ROUND, mark, store };

// ---------- AI grading (only for "In your own words") ----------
// Sends his answer, Berean's doctrine, its notes and its verses to Claude with Harold's own
// Anthropic key, straight from this device. About 2 to 3 US cents a grade.

const GRADER = `You grade a learner's answer against Berean's own conclusion. Berean is one person's Bible-study notebook.
Judge ONLY whether the learner's answer says what Berean concluded, using the doctrine, notes and verses given.
Strict rules:
- Do not bring in any outside theology, church tradition, commentary, scholar, creed or framework.
- Do not judge whether Berean is right. Berean's words are the answer key.
- If the learner says things Berean did not say, list them under "beyond" as not in Berean's finding, without calling them true or false.
- Credit the meaning, not the wording: the learner writes in their own words.
- Plain, short language. Quote Berean's own words when you name what was missed.`;

const SCHEMA = {
  type: 'object',
  additionalProperties: false,
  required: ['verdict', 'got', 'missed', 'beyond', 'note'],
  properties: {
    verdict: { type: 'string', enum: ['got_it', 'partly', 'missed'] },
    got: { type: 'array', items: { type: 'string' }, description: "Points of Berean's conclusion the learner caught." },
    missed: { type: 'array', items: { type: 'string' }, description: "Points of Berean's conclusion the learner left out or got wrong." },
    beyond: { type: 'array', items: { type: 'string' }, description: 'Things the learner said that are not in Berean\'s finding.' },
    note: { type: 'string', description: 'One or two sentences to help the learner remember Berean\'s conclusion.' },
  },
};

export async function grade(key, item, verses, answer) {
  const content = `Berean's doctrine D${item.n} (topic: ${item.topic}):\n${item.text}\n\nHis refs: ${item.refs || ''}\n\nHis notes:\n${item.notes || ''}\n\n`
    + `The verses the learner was shown:\n${verses.map(([k, t]) => `${k}: ${t}`).join('\n')}\n\n`
    + `The learner was asked: "In your own words, what did Berean conclude from these verses?"\nThe learner's answer:\n${answer}`;
  const res = await fetch('https://api.anthropic.com/v1/messages', {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      'x-api-key': key,
      'anthropic-version': '2026-10-21',
      'anthropic-beta': 'server-side-fallback-2026-07-01',
      'anthropic-dangerous-direct-browser-access': 'true', // the call goes from this device, with his own key
    },
    body: JSON.stringify({
      model: 'claude-opus-5-5',
      max_tokens: 4000,
      fallbacks: 'default',
      output_config: { effort: 'low', format: { type: 'json_schema', schema: SCHEMA } },
      system: GRADER,
      messages: [{ role: 'user', content }],
    }),
  });
  const body = await res.json().catch(() => ({}));
  if (!res.ok) {
    const msg = body.error?.message || res.statusText;
    if (res.status === 401) throw new Error('The key was refused. Check it in AI key below.');
    if (res.status === 402 || /credit|billing/i.test(msg)) throw new Error('The Anthropic account has no credit left.');
    throw new Error(msg || `Error ${res.status}`);
  }
  if (body.stop_reason === 'refusal') throw new Error('Claude declined to grade this one.');
  const text = (body.content || []).filter((b) => b.type === 'text').map((b) => b.text).join('');
  return JSON.parse(text);
}
