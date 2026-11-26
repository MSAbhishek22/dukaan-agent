# Dukaan Agent

An agent for one small Indian kirana shop. A customer writes on a WhatsApp-style
chat the way they actually talk — *"2 kg atta hai kya?"*, *"kal subah 5 litre
doodh book kar do"*, *"sabse sasta chawal kaun sa hai?"* — and the agent searches
the shop's catalogue, checks the stock that is really on the shelf, and books the
order. The owner never touches the phone; he just opens the day's order list.

Built for **Infer-a-Thon** (Geek Room × Superlinked), Track 1 — Agentic
Businesses in India. Build window 5–11 Dec 2026; this is the working foundation,
ready to be adapted when the exact problem statement drops on 5 Dec.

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
| `superlinked_pipeline.py` | The production companion: embeds the same catalogue into a Superlinked vector index and answers the same queries. `pip install superlinked`, then run it. |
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
