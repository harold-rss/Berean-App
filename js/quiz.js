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
  tie: { name: 'What did he tie it to?', hint: 'Harder: a doctrine → the one his notes link it to' },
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
  const { P, esc, inline, card, verseText, passage } = ctx;
  const it = (id) => P.items[id];
  const has = (k) => !!P.index.verses[k];
  const kindOf = (k) => Object.entries(P.items).filter(([, x]) => x.k === k).map(([id]) => id);
  const D = kindOf('d'), F = kindOf('f');
  const stemSet = (t) => new Set(words(t).map(stem));
  const alike = (a, b) => { // share of words two statements have in common
    const A = stemSet(a), B = stemSet(b);
    let n = 0; for (const w of A) if (B.has(w)) n++;
    return n / Math.max(1, Math.min(A.size, B.size));
  };
  const linked = (a, b) => (it(a).l || []).includes(b) || (it(b).l || []).includes(a);
  const book = (key) => key.replace(/ \d+:\d+$/, '');

  // His text with the giveaways taken out cleanly (Harold, 2026-12-14: "(…, …)" and "D?" made
  // it unreadable). Brackets that hold only refs, note numbers and joining words go entirely.
  // If a ref or note number is still needed to read a sentence ("the shape of Exod 32 and D62"),
  // the text can't stand alone, so it is not asked about (null). Too long: also null.
  const TOK = '\u0001';
  const FILL = `(?:[\\s${TOK}0-9,;:.–—-]|\\b(?:with|and|also|see|compare|cf|new|open question|questions?|vv?|ch)\\b)*`;
  const BRACKETS = new RegExp(`\\s*(?:\\(${FILL}\\)|\\[${FILL}\\])`, 'g');
  const cache = new Map();
  function clean(text, b, max = 480) {
    const key = `${max}|${text}`;
    if (cache.has(key)) return cache.get(key);
    let s = '';
    for (const p of P.refs.scan(text, b)) s += typeof p === 'string' ? p : TOK;
    s = s.replace(/\b(?:[1-3]?\s?[A-Z][a-z]+\s)?Q\d+\b/g, TOK).replace(/\b[DR]\d+\b/g, TOK)
      .replace(/\bsessions? \d+\b/gi, TOK).replace(/\bInterpretation \d+\b/g, TOK).replace(/`[^`]*\/[^`]*`/g, TOK)
      .replace(BRACKETS, '');
    s = s.replace(/^\*\*\d+\.\s*/, '**').replace(/\s+([,.;:])/g, '$1').replace(/\s{2,}/g, ' ').trim();
    const out = s.includes(TOK) || s.length > max ? null
      : esc(s).replace(/\*\*(.+?)\*\*/g, '<b>$1</b>').replace(/`([^`]+)`/g, '<i class="w">$1</i>');
    cache.set(key, out);
    return out;
  }
  // Where the item comes from, so a question never floats without context.
  const bookName = (n) => (P.index.books.find((x) => x[0] === n) || [])[1] || '';
  const from = (x) => (x.k === 'f' ? `From his study of ${esc(passage(x))} (session ${x.s})`
    : `Doctrine · ${esc(x.topic)}${x.b ? ` · first found in ${esc(bookName(x.b))}` : ''}`);
  const fromLine = (x) => `<p class="qfrom">${from(x)}</p>`;

  // The three verses he cites that carry most of his own words, in the order he cites them.
  function telling(x) {
    const ks = x.v.filter(has);
    const top = new Set(ks.map((k, i) => [k, alike(verseText(k) || '', x.text) - i * 0.001]).sort((a, b) => b[1] - a[1]).slice(0, 3).map(([k]) => k));
    return ks.filter((k) => top.has(k));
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
      pool: D.filter((id) => it(id).v.some(has) && clean(it(id).text, it(id).b)),
      make(id) {
        const x = it(id), shown = telling(x);
        const wrong = lookalikes(id, 'd', 3, D, (c) => it(c).v.some((v) => shown.includes(v)) || !clean(it(c).text, it(c).b));
        if (wrong.length < 3) return null;
        return {
          ask: `<p class="qlead">Berean read these verses. What did he conclude?</p>${verseBox(shown)}`,
          choices: [id, ...wrong].map((c) => ({
            id: c, ok: c === id, html: clean(it(c).text, it(c).b),
            tag: `D${it(c).n}`,
            why: c === id ? '' : `D${it(c).n} is his conclusion from ${inline(it(c).refs || it(c).v.slice(0, 3).join('; '), it(c).b)}, not from these verses.`,
          })),
          answer: card(id),
        };
      },
    },

    // His finding or doctrine → the verse he cites for it. Choices: four verses, refs hidden.
    verse: {
      pool: [...D, ...F].filter((id) => it(id).v.some(has) && clean(it(id).text, it(id).b)),
      make(id) {
        const x = it(id), cites = new Set([...(x.v || []), ...(x.nv || [])]);
        // His answer: of the first verses he cites, the one sharing most words with what he wrote.
        const vt = (k) => verseText(k) || '';
        const right = x.v.filter(has).slice(0, 8).sort((a, b) => alike(vt(b), x.text) - alike(vt(a), x.text))[0];
        // Look-alike verses: ones his close-in-meaning notes cite in the same book, then
        // nearby chapters of the same book, then the rest of the book.
        const chap = (k) => +k.match(/(\d+):\d+$/)[1];
        const sameBook = (k) => book(k) === book(right);
        const near = (x.nn || []).flatMap(([c]) => (it(c) ? it(c).v || [] : [])).filter(sameBook);
        const all = Object.keys(P.index.verses).filter(sameBook);
        const close = all.filter((k) => Math.abs(chap(k) - chap(right)) <= 3);
        // Among those, the ones that sound most like his words, so the choice takes knowing (not guessing).
        const best = (ks) => shuffle(ks.filter((k) => vt(k).length >= 60 && !cites.has(k))
          .map((k) => [k, alike(vt(k), x.text)]).sort((a, b) => b[1] - a[1]).slice(0, 8).map(([k]) => k));
        const wrong = [];
        for (const k of [...best(near), ...best(close), ...best(all)]) {
          if (wrong.length >= 3) break;
          if (!has(k) || cites.has(k) || wrong.includes(k) || vt(k) === vt(right)) continue;
          wrong.push(k);
        }
        if (wrong.length < 3) return null;
        const what = x.k === 'd'
          ? `<p class="qlead">Berean holds this. Which verse does he base it on?</p>${fromLine(x)}<div class="qstate">${clean(x.text, x.b)}</div>`
          : `<p class="qlead">Berean found this. Which verse is it drawn from?</p>${fromLine(x)}<div class="qstate">${clean(x.text, x.b)}</div>`;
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
      pool: D.filter((id) => clean(it(id).text, it(id).b) && (it(id).l || []).some((c) => it(c) && it(c).k === 'd' && clean(it(c).text, it(c).b))),
      make(id) {
        const x = it(id), right = pick(x.l.filter((c) => it(c) && it(c).k === 'd' && clean(it(c).text, it(c).b)));
        const wrong = lookalikes(id, 'd', 3, D, (c) => c === right || !clean(it(c).text, it(c).b));
        if (wrong.length < 3) return null;
        const n = it(right).n;
        const where = (x.notes || '').split(/\n|(?<=[.;])\s+/).find((s) => new RegExp(`\\bD${n}\\b`).test(s));
        return {
          ask: `<p class="qlead">Berean's notes on this doctrine link it to one of the four below. Which one?</p>${fromLine(x)}<div class="qstate">${clean(x.text, x.b)}</div>`,
          choices: [right, ...wrong].map((c) => ({
            id: c, ok: c === right, html: clean(it(c).text, it(c).b), tag: `D${it(c).n}`,
            why: c === right ? '' : `D${it(c).n} is close in meaning, but his notes make no link between them.`,
          })),
          answer: (where ? `<p class="qwhere"><b>Where he made the link:</b> ${inline(where.replace(/^[-*]\s*/, ''), x.b)}</p>` : '') + card(id) + card(right),
        };
      },
    },

    // Verses → his doctrine, in Harold's own words, graded by Claude.
    own: {
      pool: D.filter((id) => it(id).v.some(has)),
      make(id) {
        const x = it(id), shown = telling(x);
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
