# CLAUDE.md: Berean-App

Harold's app for asking what Berean has learned (a PWA, like `harold-rss/notes-app` and
`harold-rss/Lightfoot-Translation-App`). **Read `SCOPE.md` first**: the plan, versions and rules.
**Public repo: never commit Berean's notes, verse text, tokens or personal data here.**

## Rules
- **Clever code first, AI second** (Harold, 2026-12-08). Use a model only where code
  genuinely can't do the job, and make that case to Harold before adding one.
- Read only: nothing in the app or its data repo writes to `harold-rss/Berean` or reaches Berean.
- Plain HTML/CSS/ES modules, no build step and no dependencies. Keep it that way.
- Harold is learning: explain changes in plain language. Times are UTC+2.
- Personal repo: Claude may merge its own branches into `main`.
- **Bump `VERSION` in `sw.js` on every change** to app files, and **name every push** in
  `js/version.js` (`RELEASE = {name, at}`: a short quirky name, about 20 characters, and the
  time in UTC+2). The menu's Update row shows it.
- Colours: only Berean's Scroll & Sky (`BRAND.md` in the Berean repo): navy `#1B3A5C`, burnt orange
  `#D9622B`, cream `#F5EFE6`, and shades of these. **Flat: no gradients** (Harold, 2026-12-08).
  Style: **retro disco**, the saved house style; keep it unless Harold changes it (2026-12-08): solid 70s stripe bands (orange/cream/orange under the
  navy sky), chunky Shrikhand headings, thick navy outlines and hard offset shadows; cream is the page. Night turns them round (navy page, cream ink, orange accents); the menu's Theme row picks Day / Night / System (System follows the phone live, 2026-12-08). Cream Shrikhand headings carry a hard deep-navy shadow down-left (`--head-shadow`, Harold 2026-12-08). They live only in the CSS
  variables at the top of `css/app.css`. Orange is never body text on cream (contrast).

## Data
The index comes from `scripts/build_app_index.py` in the private repo `harold-rss/Berean-App-Data`,
which reads Berean's repo read-only; its `build` workflow commits `index.json` there.
Change both together. **Never add anything to `harold-rss/Berean` for the app** (Harold, 2026-12-08).

`{format: 1, commit, lightfoot, books: [[num, name, abbr]], items: {id: item}, verses: {"Gen 1:4": [bsb, lightfoot|null]}}`

Item ids and kinds (`k`): `D12` doctrine (`d`: n, topic, text, sure, refs, notes),
`R4` reasoning (`r`: n, text, state, refs, notes), `2 Kgs Q19` question (`q`: kind open/carried/answered, text, where),
`A2` answer (`a`: n, asked, text, where), `S113.10` session finding (`f`: s, i, text, where, passage),
`T:creation` topic (`t`: text). All may have `b` (book number for bare refs), `v` (verse keys
cited), `nv` (verses cited in notes), `l` (ids they link to) and `nn` (up to 5 `[id, similarity]` closest in
meaning; top-level `nnfp` fingerprints the notes they came from).
- Sheets close with a swipe down (owner, 2026-12-08): `js/swipe.js` `swipeToClose(sheet, close)`; drag from anywhere
  while the sheet's list is at the top; past a third of its height or a flick closes it, else it springs back.
  Put `data-noswipe` on anything inside a sheet that needs vertical drags of its own.

- Ask results open with the **concept map** (Harold, 2026-12-11; it replaced Did you mean and the 3-level map), four levels:
  1 your words; 2 the concept Berean can already answer (answered question, his answer, doctrine or topic, nearest by shared
  words, or one citing a verse you typed), the next 2 as swap chips; 3 the doctrines, reasoning, answers, findings and questions
  tied to it (its links first); 4 the verses they cite. Orange line = the same word on two levels; navy dotted = a link or a
  citation. On a PC it spreads wider than the column and pointing at anything lights its whole path. No phone design yet
  (two cards a row). All four tiers fit one PC screen (Harold, 2026-12-11): cards show two lines, + opens one in place,
  the card itself opens the detail; the concept is cut to ~32 words. The long result lists below wait behind
  **Show all N results** (closed for each new question). `concepts`, `conceptMap` in js/search.js; `mapHtml`, `drawMap`,
  `lightPath` in js/app.js.
- Search beyond shared words (Harold, 2026-12-11; all plain code): related words (`GROUPS` in js/search.js plus BSB/Lightfoot
  one-word swaps seen 4+ times, worked out on the first question), credited to your word at 0.6 and drawn as a dashed orange
  line; -ite/-ian endings; clues ("how many/much/long/old/far" wants a number, "when" a time: ×1.5, shown as a dashed box).
- Meaning neighbours (Claude's call on Harold's word, 2026-12-12): the data repo's build runs a small open model
  (fastembed bge-small-en-v1.5, on GitHub's machine, only when the notes changed) and stores `nn`. **The app runs no model.**
  It uses `nn` to spread light, to add level-3 cards (long-dash navy line) and, when no concept shares your words,
  to offer one "Close in meaning". A typed word that is nowhere in his notes still can't be found (that would need option B,
  a model in the app: ask Harold first).
- Live (Harold, 2026-12-10): results and the map follow the question as it is typed (220 ms pause;
  the history entry is replaced, not added). Enter or the arrow commits it as a Back step.
- Day declares `color-scheme: only light` (meta `#color-scheme` and `:root`; Night sets it to `dark`): "only" forbids a
  phone in dark mode from force-darkening Day (Chrome's Auto Dark Theme). "light dark" did not stop it (2026-12-10).
- Day is orange-led, 60-30-10 (Harold, 2026-12-10: "day champion orange more"): ~60% cream page, ~30% orange (bar, sky,
  most chips), ~10% navy (ink, outlines, hard shadows, stripes). The "Day: orange is the champion" block ends `css/app.css`.

- Quiz (Harold, 2026-12-14): learn what Berean found; **only his own doctrines, findings, links and R principles, nothing
  from outside**. `js/quiz.js` makes three offline kinds from the index (verses → doctrine, finding → verse, doctrine → linked
  doctrine, the last marked Harder and off by default); wrong choices are his own look-alikes (`nn`, same book/topic), never one he linked or that
  cites the shown verses. Readable or not asked (Harold, 2026-12-14, "sooo confusing"): `clean()` drops brackets of refs and
  note numbers whole; a text that still needs a ref or D/Q/R number to read, or runs past ~480 characters, is skipped. Every
  question says where it comes from (passage and session, or topic and book). "Which principle was at work?" was dropped:
  his R principles are abstract and several fit one finding. Missed questions come back first (`quiz.stats` in localStorage). After each answer: why, then his
  own card and verses. "In your own words" is the one AI mode: Claude grades against his doctrine only, with Harold's own
  Anthropic key (`quiz.key`, on the device), called straight from the browser; marked AI-graded and costing money.

## Layout
- `js/search.js`: words, stems, refs, prepare (links both ways, idf), ask (score, spread, group).
- `js/app.js`: views (Ask, Library, Connection), detail sheet, menu, sync, Back via history.
- `js/quiz.js`: the quiz's questions and the AI grade; drawn by the Quiz section of js/app.js.
- `js/sync.js`, `js/db.js`: the index from GitHub into IndexedDB.
