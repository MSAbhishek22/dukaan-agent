# Dukaan Agent

- **Workflow:** a small kirana shop's order-taking. Today the owner answers
  WhatsApp messages himself, all day, in between customers at the counter.
- **Input:** a customer's typed chat message in Hinglish (roman letters), the
  way they actually write — item, quantity and time mixed into one sentence.
- **Action:** the agent matches the message to the shop's 135-item catalogue,
  checks the stock actually on the shelf, books the order onto the owner's day
  list — or says honestly why it cannot.
- **Proof:** DukaanBench-20 — 20 scripted customer conversations, each checked
  on the right item, the right quantity and the right total (20/20) — plus 41
  code tests. Run them: `node tests/run-tests.js`.

Superlinked has permission to republish this project as an example.

An agent for one small Indian kirana shop. A customer writes on a WhatsApp-style
chat the way they actually talk — *"2 kg atta hai kya?"*, *"kal subah 5 litre
doodh book kar do"*, *"sabse sasta chawal kaun sa hai?"* — and the agent searches
the shop's catalogue, checks the stock that is really on the shelf, and books the
order. The owner never touches the phone; he just opens the day's order list.

Built for **Infer-a-Thon** (Geek Room × Superlinked), Track 1 — Agentic
Businesses in India. The problem statements went live on 30 Nov 2026, earlier
than the announced 5 Dec; the submission deadline is 7 Dec 2026. This build is
adapted to the live Track 1 statement.

**What already exists:** the closest products are WhatsApp commerce tools for
shops — chat storefronts and order inboxes that assume a person at the desk
answering every message, usually in one language, against a menu rather than
live shelf stock. Dukaan Agent handles the part they leave to the owner: it
takes the order itself, in the customer's Hinglish, checks live stock, and
says no honestly when the shelf is empty.

## Run it

```bash
python3 -m http.server 8901
# open http://127.0.0.1:8901/
```

No build step, no server code. Opening `index.html` from a file will not work —
the page fetches `catalogue.json`, so it needs the local server above (or any
static host).

## What is in here

| File | What it does |
|---|---|
| `catalogue.json` | The shop itself: 135 kirana items (English + Hindi names, the words customers use, price, unit, stock). One file, three readers — the chat agent, the bench and the 3D shelf. Regenerate with `node gen-catalogue.js`. |
| `js/agent.js` | The agent. Term-vector search (TF vectors + cosine similarity) over the catalogue, Hinglish quantity/unit parsing ("ek kilo", "500 ml", "do packet"), stock checks, order booking, honest refusals. Runs in the browser and in Node — same code. |
| `js/bench.js` | DukaanBench-20: 20 scripted customer conversations with expected outcomes. |
| `js/scene.js` | The 3D shelf (Three.js r160, vendored in `vendor/`). One box per catalogue item; height and colour show live stock. Booking in the chat shrinks the box. |
| `js/app.js` | Page wiring: chat, the owner's order list (localStorage), the bench runner, the product card. |
| `superlinked_pipeline.py` | The older companion: embeds the same catalogue into a vector index with Superlinked's **legacy framework** and answers the same queries. `pip install superlinked`, then run it. Note: the legacy framework is **not SIE** — Superlinked has deprecated it in favour of SIE. |
| `sie/sie_dukaan.py` | The SIE step: embeds the catalogue and real customer queries through a locally running SIE server (open-source Superlinked Inference Engine) and compares its top matches with the page agent's, query by query. Its run output belongs in `sie/SIE_RUN_EVIDENCE.md`. |
| `tests/run-tests.js` | Node tests for search, parsing, booking and stock rules, plus the full bench. Also regenerates `bench/RESULTS.md`. |
| `bench/RESULTS.md` | The bench's actual last run output. |
| `REFERENCES.md` | The design references inspected before building, and what was taken or left from each. |
| `QA.md` | Browser QA results and screenshots. |

## Honest labels

- The search and booking **on the page** run in your browser, on the catalogue
  file. There is no server and no model call behind the demo, and the page
  says so.
- `superlinked_pipeline.py` is a real Superlinked script, but it runs offline
  in Python — **not** on the page, and the page never claims it does. It is
  the version you graduate to when the catalogue outgrows a browser.
- **SIE status (the Infer-a-Thon brief makes SIE mandatory):** SIE is not in
  the page, and the legacy-framework script above is not SIE. SIE **has been
  run** against this catalogue — self-hosted open-source `sie-server` 0.11.4,
  1 Dec 2026, all 135 items embedded with all-MiniLM-L6-v2, 12 real customer
  queries compared with the page agent: **same first pick on 3 of 12**. The
  general-purpose model reads romanised Hinglish poorly; the page's
  alias-tuned term vectors win on this shop's language, and SIE won the
  "Maggi 12 wala box" case outright. Full output and reading:
  `sie/SIE_RUN_EVIDENCE.md` (raw output in `sie/SIE_RUN_OUTPUT.txt`). The
  page still does not call SIE at chat time — the run is repo-level proof;
  the live hookup (SIE Serverless) needs a console.superlinked.com account,
  and the multilingual bge-m3 model is the named next test, not yet run.
- The shop is made up. The prices are ones a real Meerut kirana would
  recognise.
- The agent never invents a product, a price or stock. If an item is
  finished, it says so and offers the closest in-stock alternative. If the
  shop does not sell it, it says that too.

## Tests

```bash
node tests/run-tests.js     # 41 checks + DukaanBench-20
```

Current state: **41/41 tests pass, DukaanBench-20 scores 20/20**, browser QA
17/17 (see `QA.md`).
