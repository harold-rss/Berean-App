# Berean app: scope

Decided with Harold, 2026-12-08.

## What it is

A place to ask about what Berean has learned. You type a question; the app shows the
**answer pool** from his own notes: his doctrines, the verses behind them, his answers,
session findings, reasoning principles and the questions he still holds. Every verse ref,
doctrine number (D12), principle (R4) and question label (2 Kgs Q19) is a link.
On a phone links open in a bottom sheet; on a wide screen full verses show inline and
details open in a side panel.

**Constellations** is the idea behind it: Berean's items are stars, and the links his own
notes already make (refs, D numbers, Q labels, `Connections:` lines) are the lines between
them. A question lights the stars nearest it, and the light spreads along those lines, so
the whole cluster shows, not single hits.

## Rules

1. **Clever code first, AI second.** Builders solve with code; a model is added only
   where code genuinely cannot do the job, and the case is made first.
2. **Read only.** The app never writes to Berean's repo, and nothing in it reaches Berean.
3. **Berean stays clean and pure** (Harold, 2026-12-08). Nothing is added to Berean's
   repo for the app: no scripts, workflows, branches or rule changes. The index is built
   outside it, from a read-only copy, and copies his words and the verse text with no
   reading of its own.
4. **Private text stays private.** This repo is public: no notes, verses or tokens here.
   The index lives in the private repo `harold-rss/Berean-App-Data`, read with your token.
5. Free tools only (no paid services). One exception, on Harold's word (2026-12-14): the quiz's
   optional "In your own words" mode, graded by Claude with his own key, marked as costing money.

## How it works

- `scripts/build_app_index.py` in `harold-rss/Berean-App-Data` writes `index.json`: his
  doctrines, topics, reasoning, open/carried/answered questions, answers and session
  findings, their links, and the text of every verse they cite (Lightfoot where built,
  BSB otherwise).
- Its `build` workflow reads Berean's repo read-only every 3 hours (or on demand) and
  commits `index.json` there when it changed.
- The app's Update syncs that one file (only when it changed) and keeps it on the device.
- Search (`js/search.js`): the word rules of Berean's `scripts/answers_near.py` plus a
  light stem, rare words weighted most, then one step of spreading along the links.
  Verse refs, D/R numbers and Q labels typed in the question jump straight to them.

## Versions

- **V1 (now):** ask, the concept map (your words, the concept he can answer, what ties to it, the verses), answer pool, library (doctrines by topic, reasoning, questions,
  answers), verse and item sheets, day and night Scroll & Sky, offline.
- **V2: wording misses.** Word matching misses a question worded far from his notes
  ("murder" against "killer"). First try code: stems, his own word pairs, the Hebrew and
  Greek words behind the English (the library's word files). Only if that falls short:
  vectors (a small free on-device model; fingerprints built once by the workflow).
  **Done (2026-12-11):** related words (hand-made Bible groups plus pairs found where the BSB and Lightfoot
  texts of a verse swap one word), -ite/-ian endings (Israelite meets Israel), question clues ("how many"
  wants a number, "when" a time).
  **Ask Harold later** (saved 2026-12-11, his call): words that travel together in his notes (wilderness,
  forty, wandering) to widen a question; spelling slips ("Isrealites"); BM25 scoring; the Hebrew and Greek
  words behind the English; meaning-matching a typed question (a model in the app).
  **Done (2026-12-12):** vectors at build time: each note's 5 nearest in meaning (`nn`), recomputed as Berean learns.
- **Next for the concept map (Harold, 2026-12-12, build later):** level 2 is "Did you mean this? He can answer
  this": a *question or topic* he has already answered, worded as a question, never a doctrine. As you type, it
  changes to the question most like yours (doctrines belong on level 3). Ideas for the wording: the build's small
  model writes 2-3 plain questions each note answers (only for new or changed notes), and level 2 shows the one
  nearest your words.
- **V3: a channel to Berean.** An "Ask Berean" button that files the question in his repo
  for a real answer in a sim (Claude, under his rules), synced back when answered.
  Only on Harold's word; answers may never change his doctrine or reasoning.
- **Quiz (done 2026-12-14):** four offline question kinds made from his own notes, plus one optional AI-graded kind.
- Later ideas: his threads and letters in the library, a star-map view of a cluster,
  Afrikaans questions.
