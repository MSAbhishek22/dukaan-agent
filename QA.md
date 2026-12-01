# QA — Dukaan Agent

Run 26 Nov 2026, against a local HTTP server (`python3 -m http.server`) with
Playwright headless Chromium (SwiftShader GL). Script: `qa/qa.py`.
Reproduce: `PYTHONPATH=/home/hatch/workspace/.pydeps python3 qa/qa.py <port>`

**Verdict: PASS — 17/17 browser checks, 41/41 Node tests, DukaanBench-20 20/20.**

Note on method: headless SwiftShader renders lighting differently from a real
Chrome, so this QA proves behaviour, layout and proportions — the final visual
verdict on the live URL belongs to the parent's real-browser check after
deployment (the house live-done rule).

## Browser checks (17/17)

| Check | Result |
|---|---|
| Headline on the first screen (1440×900, no scroll) | PASS |
| Working chat demo visible on the first screen | PASS |
| Problem → solution → outcome: 3 ledger rows present | PASS |
| Canvas buffer aspect == canvas element aspect (796×430 buffer for 796×430 CSS) | PASS — buffer sized from the canvas itself, no squash |
| 3D canvas non-blank (2,752 distinct colours in the shelf crop) | PASS |
| Green stock boxes actually rendered (~27% green pixels in the shelf crop) | PASS |
| Clicking a shelf box fills the product card | PASS ("Ghee (loose, per kg)") |
| Chat Q1 "2 kg atta hai kya?" → stock answer with ₹42/kg | PASS |
| Chat Q2 "kal subah 5 litre doodh book kar do" → booked, ₹330, tomorrow morning | PASS |
| Chat Q3 "sabse sasta chawal kaun sa hai?" → Sona Masoori ₹62/kg | PASS |
| Booked orders land on the owner's list (2 orders) | PASS |
| Day total adds up (₹330 + ₹45 = ₹375) | PASS |
| DukaanBench-20 run from the page | PASS — 20/20 |
| Quick-try chips send and get replies (no dead controls) | PASS |
| Mobile (390×844): headline on first screen | PASS |
| Console errors | PASS — 0 |

## Node tests (41/41) and bench

`node tests/run-tests.js` — catalogue integrity (135 items, unique ids),
quantity parsing (digits, "ek kilo", "aadha litre", "do packet", stray-number
guard), search ranking (doodh → Amul Taaza; khula doodh → loose milk; pizza →
nothing), booking rules (stock decrements, over-stock refused, out-of-stock
offers the closest alternative, unknown item refused politely), a regression
test for the topic-switch bug found by this QA (below), and DukaanBench-20:
**20/20**. Full bench output: `bench/RESULTS.md`.

## Bug found by QA and fixed during the build

The first QA run failed the day-total check: after the cheapest-rice answer,
typing "1 kg chini chahiye" booked 1 kg of *rice* — the agent treated any
quantity-bearing message as the answer to its pending "how much?" question.
Fix in `js/agent.js`: if the new message clearly names a different item
(strong search hit for another product), it is handled as a fresh message.
Covered by a regression test; QA re-run 17/17, tests 41/41.

A framing bug in the 3D scene was also caught by eyeballing the shelf
screenshot: the first camera cut off the top shelf row and category labels
read as belonging to the shelf above. Fixed by taller shelf units, labels
inside each unit's own panel, and a pulled-back camera; re-screenshotted and
verified by eye — all 9 categories visible, boxes correctly proportioned.

## Screenshots (in `qa/`)

- `shot-desktop.png` — first screen, 1440×900: signboard, problem → solution
  → outcome ledger, live chat, the "what runs where" honesty note.
- `shot-chat.png` — the chat after a booking and a cheapest-rice answer.
- `shot-shelf.png` — the 3D shelf: 9 category units, green/amber/red stock.
- `shot-mobile.png` — first screen at 390×844.

## Not covered here

- `superlinked_pipeline.py` is syntax-checked (`py_compile`) but was not
  executed in this build — it needs `pip install superlinked` and a ~90 MB
  model download. It is documented as an offline script in the README and is
  never claimed to run on the page.
- Real-browser (user's Chrome) first-screen verification happens after the
  parent deploys, per the live-done rule.

## Gap-build drive — 1 Dec 2026 (Infer-a-Thon PS gaps)

Playwright headless Chromium (SwiftShader) against a local HTTP server,
script `~/workspace/dukaan-gapbuild/drive.py`, screenshots in
`~/workspace/dukaan-gapbuild/verify/`. **Zero page errors in every context;
overflowX 0 at 1920×976 (16px and 20px root) and 390×844.**

| Case | Result |
|---|---|
| Typed one-sentence order (5 litre doodh, ₹330, match line shown) | PASS |
| Voice input — SpeechRecognition stubbed (headless Chromium has no mic/speech service); the transcript "2 kg atta book kar do" ran the real send path and booked ₹84 | PASS |
| Pasted 3-line list booked as one order, ₹195, match lines shown | PASS |
| Devanagari order "२ किलो आटा बुक करो" booked ₹84; reply + match line in Devanagari | PASS |
| Messy match "tata namak hai kya?" → Tata Salt 1 kg, "Matched — 78% sure" | PASS |
| Unclear "pizza base hai kya?" → plain no-match refusal, no guess | PASS |
| Rule hold-back: ₹890 order held (stock untouched, day total ₹0), held card with Approve/Reject in the owner's list | PASS |
| Owner Approve → order booked into the day list, stock moved | PASS |
| Bench run on the page: 25 / 25 | PASS |

Node suite the same day: **67/67 tests, DukaanBench-20 20/20, extended bench 5/5**
(`node tests/run-tests.js`). The outgoing rules check is unit-tested with
deliberately broken orders (ghost item, wrong total, wrong line amount,
over-stock promise — all caught); real conversations leave the guard log empty.
