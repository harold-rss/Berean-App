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
- **Two oranges** (2026-12-26): `--orange` #D9622B for large areas and big headings; `--burnt` #B94A18, one shade down, wherever
  small cream text sits on orange (chips, map cards, tags, buttons), because cream on the bright one is only 3.2:1. Keep all
  small text at 4.5:1 or better, in Day and Night.
- Everything that can be tapped is about 44px, or sits on a card that is. Every tap works from the keyboard: labels and links are real
  buttons or `role="button"`, sheets take focus, Escape closes, focus goes back. Movement stops under "remove animations".
- The page has a Content-Security-Policy (`index.html`): no inline scripts or `style=""`, no outside hosts but api.github.com.
  Fonts are the app's own files (`fonts/`, `css/fonts.css`; SIL Open Font License).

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
  citation. On a PC it spreads wider than the column and pointing at anything lights its whole path. **On a phone** (700px and under,
  2026-12-26) no lines are drawn: the four levels run down one orange line, one card a row, and each card says in words why it is there
  ("linked in his notes", "shares wilderness", "cited by D4"), in the same line styles. The words are in the page on a PC too, for screen readers. All four tiers fit one PC screen (Harold, 2026-12-11): cards show two lines, + opens one in place,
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
- Live (Harold, 2026-12-10): results and the map follow the question as it is typed (220 ms pause). One history entry follows the
  typing; Enter or the arrow settles it, and the next question gets its own, so Back walks question by question, then home (`keep`).
- Back restores the place: `leave`/`spots` in js/app.js keep the scroll, the open list and the Library tab; the Library is built once
  per tab, and a topic's cards only when it opens. Closing a sheet never redraws the page behind it.
- A label typed in the question (D12, R4, 2 Kgs Q19) is itself the map's concept ("You named this"); the book in a ref is not a search word.
- Home (2026-12-26): four counts that open the Library, three questions he has answered (a different three each day), the topics.
- Day declares `color-scheme: only light` (meta `#color-scheme` and `:root`; Night sets it to `dark`): "only" forbids a
  phone in dark mode from force-darkening Day (Chrome's Auto Dark Theme). "light dark" did not stop it (2026-12-10).
- Day is orange-led, 60-30-10 (Harold, 2026-12-10: "day champion orange more"): ~60% cream page, ~30% orange (bar, sky,
  most chips), ~10% navy (ink, outlines, hard shadows, stripes). The "Day: orange is the champion" block ends `css/app.css`.
- Quick return (Harold, 2026-12-16): far down a long list, scrolling up brings the ask box (Ask) or the tabs (Library)
  back, fixed under the bar; scrolling down or the top of the page puts it back in place. `quickReturn` in js/app.js.

## Layout
- `js/search.js`: words, stems, refs, prepare (links both ways, idf), ask (score, spread, group).
- `js/app.js`: views (Ask, Library, Connection), detail sheet, menu, sync, Back via history.
- `js/sync.js`, `js/db.js`: the index from GitHub into IndexedDB.
- `js/theme.js`: Day or Night and the text size, before the first paint.
- `sw.js`: the app opens from its saved copy at once; a new `VERSION` is fetched whole in the background, takes over, and the page
  reloads (or offers a button when you are in the middle of something: `checkApp`, `watchApp`). List every new app file in `FILES`.
  It only clears caches named `berean-`, because the other apps share the same address.
