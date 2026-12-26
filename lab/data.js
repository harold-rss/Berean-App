// Made-up notes for testing the look and speed. None of this is Berean's writing or real verse text.
const rnd = (() => { let s = 7; return () => (s = (s * 16807) % 2147483647) / 2147483647; })();
const pick = (a) => a[Math.floor(rnd() * a.length)];
const BOOKS = `Genesis:Gen,Exodus:Exod,Leviticus:Lev,Numbers:Num,Deuteronomy:Deut,Joshua:Josh,Judges:Judg,Ruth:Ruth,1 Samuel:1 Sam,2 Samuel:2 Sam,1 Kings:1 Kgs,2 Kings:2 Kgs,1 Chronicles:1 Chr,2 Chronicles:2 Chr,Ezra:Ezra,Nehemiah:Neh,Esther:Esth,Job:Job,Psalms:Ps,Proverbs:Prov`.split(',').map((x, i) => [i + 1, ...x.split(':')]);
const TOPICS = ['Creation', 'The covenant', 'Sin and its fruit', 'Sacrifice', 'The wilderness', 'Kingship', 'The prophets', 'Mercy', 'Judgment', 'The land', 'Prayer', 'The temple', 'Wisdom', 'Suffering', 'The name of God', 'Obedience', 'The law', 'Family and blessing', 'Leaders and their failures', 'Hope'];
const D = [
  ['A promise spoken before it is seen still binds the one who spoke it', 'Hope'],
  ['Light comes before the lamps that carry it', 'Creation'],
  ['The sacrifice is received because of the one who offers, not the size of the offering', 'Sacrifice'],
  ['The wilderness teaches a people what plenty hides from them', 'The wilderness'],
  ['A king is measured by the law he keeps, not the battles he wins', 'Kingship'],
  ['Mercy does not cancel judgment; it goes through it and comes out the other side', 'Mercy'],
  ['The prophet is sent to people who have already been told', 'The prophets'],
  ['Sin asks for a small room first and then for the whole house', 'Sin and its fruit'],
  ['Prayer is answered in the order God chooses, which is seldom the order asked', 'Prayer'],
  ['The land is a gift that can be lost by those who treat it as wages', 'The land'],
  ['A blessing given to one is meant to pass through him to many', 'Family and blessing'],
  ['Suffering is not always an answer to something the sufferer did', 'Suffering'],
  ['Wisdom starts with fear and ends with trust', 'Wisdom'],
  ['The temple is a house for a name, not a cage for its owner', 'The temple'],
  ['A covenant is remembered by the stronger side for the sake of the weaker', 'The covenant'],
  ['Obedience in a small thing opens the door to the larger one', 'Obedience'],
];
const EXTRA = ['', ', and the story shows it twice', ', even when nobody is watching', '; the elders knew this and forgot it', ' because the word came first', ', though the people asked for a sign', '. Forty years were not too long to learn it', ', and a brother can miss it', ' and the servant sees it before the master does', ', which is why the altar is rebuilt', '; the desert is where it is learned', ', and rebellion never changes that'];
const V = ['And the people went out by the long road, and they kept the word that was given to them that day', 'He built an altar of plain stones there and called on the name he had been taught', 'The servant ran ahead and told his master all that he had seen in the wilderness', 'Forty days they waited, and on the last day the sky was clear', 'Then the king tore his robe, for he had heard the words of the law', 'She asked for bread, and he gave her bread and a promise with it', 'Do not fear the night, for the one who made it is awake', 'The brothers divided the land between them, and there was peace for seven years', 'And the prophet stood at the gate and said it again, and few listened', 'He remembered the covenant and turned back from his anger', 'They brought an offering of grain and oil, each as he was able', 'The water stood still until the last of them had crossed'];
export function makeIndex() {
  const verses = {}, items = {}; const vkeys = [];
  for (let i = 0; i < 3200; i++) {
    const b = pick(BOOKS); const k = `${b[2]} ${1 + Math.floor(rnd() * 28)}:${1 + Math.floor(rnd() * 32)}`;
    if (verses[k]) continue;
    const t = pick(V) + (rnd() < .4 ? ', ' + pick(V).toLowerCase() : '') + '.';
    verses[k] = [t, rnd() < .6 ? t.replace(/the law/, 'the Torah').replace(/wilderness/, 'desert') : null]; vkeys.push(k);
  }
  const abn = Object.fromEntries(BOOKS.map((b) => [b[2], b[0]]));
  const vs = (n) => Array.from({ length: n }, () => pick(vkeys));
  const bk = (k) => abn[k.replace(/ \d+:\d+$/, '')];
  const ND = 1300;
  const topics = Object.fromEntries(TOPICS.map((t) => [t, []]));
  for (let n = 1; n <= ND; n++) {
    const [t, tp] = D[(n - 1) % D.length]; const topic = n % 9 === 0 ? pick(TOPICS) : tp; const v = vs(1 + Math.floor(rnd() * 4));
    const id = 'D' + n; topics[topic].push(id);
    items[id] = { k: 'd', n, topic, text: t + EXTRA[Math.floor((n - 1) / D.length) % EXTRA.length] + '.', sure: pick(['firm', 'likely', 'growing', '']), refs: v.join('; '), v, nv: vs(2), b: bk(v[0]),
      notes: `First seen at ${pick(vkeys)}, then again at ${pick(vkeys)}.\n- Compare D${1 + Math.floor(rnd() * ND)}, which says it from the other side.\n- **Held loosely** until the next book.\n## Later\nThe reading of ${pick(vkeys)} made this firmer. See R${1 + Math.floor(rnd() * 36)}.`,
      l: [`D${1 + Math.floor(rnd() * ND)}`, `R${1 + Math.floor(rnd() * 36)}`], nn: [[`D${1 + Math.floor(rnd() * ND)}`, .82], [`D${1 + Math.floor(rnd() * ND)}`, .78]] };
  }
  TOPICS.forEach((t) => { items['T:' + t.toLowerCase().replace(/ /g, '-')] = { k: 't', text: t, l: topics[t] }; });
  for (let n = 1; n <= 36; n++) { const v = vs(2); items['R' + n] = { k: 'r', n, state: pick(['Shaped', 'Growing', 'Gathering']), b: bk(v[0]), v, nv: [], l: [`D${n * 7}`], refs: v.join('; '), text: pick(['Read the whole story before judging one line of it.', 'When two passages disagree, look first for what each was asked to answer.', 'A pattern seen three times may be named; seen twice it may only be noted.', 'Say what the text says before saying what it means.']), notes: `Used in D${n * 5} and D${n * 11}.` }; }
  let c = 0;
  for (const b of BOOKS.slice(0, 18)) for (let n = 1; n <= 9; n++) { const v = vs(2); const kind = c++ % 4 === 0 ? 'answered' : b[0] === 18 ? 'open' : 'carried';
    items[`${b[2]} Q${n}`] = { k: 'q', kind, b: b[0], v, nv: [], l: [`D${c * 3}`], where: 'questions.md', text: (kind === 'answered' ? '(Why does the wilderness come before the land?) ' : '') + pick(['Why does the younger brother receive the blessing, when the law gives it to the elder?', 'Does the king know that the prophet is speaking about him?', 'How long were the people in the wilderness before the first water was found?', 'Who wrote the last lines, and did he see the end himself?']) + ` Raised at ${v[0]}; compare ${v[1]} and D${c * 3}.` }; }
  ['Why did the people spend so long in the wilderness?', 'What makes a sacrifice acceptable?', 'Is suffering always a punishment for sin?', 'How should a king be judged?', 'What does it mean to fear God?', 'Can a promise be broken by the one who receives it?', 'Why do prophets repeat themselves?', 'What is a covenant?', 'Does God change his mind?', 'How long did the flood last?'].forEach((q, i) => { const v = vs(4); items['A' + (i + 1)] = { k: 'a', n: i + 1, asked: q, v, nv: [], l: [`D${i * 9 + 4}`, `D${i * 6 + 3}`, 'R4'], where: 'answers', text: `# ${q}\n\nThe short answer is that the text gives more than one reason, and they agree. **First**, ${pick(D)[0].toLowerCase()} (${v[0]}, ${v[1]}).\n\n- See D${i * 9 + 4} for the main line.\n- See ${v[2]} where it is said again.\n\nI would hold this firmly, but not the number of years at ${v[3]}.` }; });
  for (let s = 1; s <= 150; s++) for (let i = 1; i <= 6; i++) { const v = vs(2); const b = BOOKS[s % 18]; items[`S${s}.${i}`] = { k: 'f', s, i, b: b[0], v, nv: [], l: [`D${(s * i) % ND + 1}`], where: 'x', passage: `x-${1 + s % 20}-1--${1 + s % 20}-28`, text: `**${i}. ${pick(D)[0]}.** ${pick(V)}, and the same words come back at ${v[0]}. This stands beside D${(s * i) % ND + 1} and answers part of ${b[2]} Q${i}. ${pick(V)}; that is worth keeping.` }; }
  return { format: 1, commit: 'made-up', lightfoot: 'Lightfoot Translation 0.0 (test)', books: BOOKS, items, verses };
}
