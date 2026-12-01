# Dukaan Agent

- **Workflow:** a small kirana shop's order-taking. Today the owner answers
  WhatsApp messages himself, all day, in between customers at the counter.
- **Input:** what a customer actually sends — a typed Hinglish message, a voice
  note (the browser's speech recognition turns it into text), or a pasted list
  with one item per line — in roman letters or Devanagari.
- **Action:** the agent matches the message to the shop's 135-item catalogue,
  shows its match score, checks the stock actually on the shelf, and books the
  order onto the owner's day list — or holds it for the owner's approval when
  it is above ₹500, or says honestly why it cannot book.
- **Proof:** DukaanBench — the original 20 scripted conversations plus 5
  new-path cases (voice transcript, pasted lists, a Devanagari order, the
  ₹500 approval hold), each checked on the right item, the right quantity and
  the right total (25/25) — plus 67 code tests. Run them:
  `node tests/run-tests.js`.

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
| `js/agent.js` | The agent. Term-vector search (TF vectors + cosine similarity) over the catalogue, Hinglish quantity/unit parsing ("ek kilo", "500 ml", "do packet"), a Devanagari alias layer (word map + Devanagari digits), pasted-list parsing, match confidence on every reply, stock checks, order booking, the ₹500 owner-approval gate, an outgoing rules check on every reply that carries an order, honest refusals. Runs in the browser and in Node — same code. |
| `js/bench.js` | DukaanBench: the original 20 scripted customer conversations, plus 5 extended cases for the new input paths. |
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
- **Approval gate:** an order above ₹500 is not booked. It waits in the
  owner's list (stock untouched) until the owner taps Approve; Reject
  discards it. The rule is printed on the page where the customer can see it.
- **Outgoing check:** before a reply that carries an order goes out, a rules
  check verifies that every priced line exists in the catalogue at the
  catalogue price, that amounts and the total add up, and that nothing is
  promised beyond the shelf. It is a rules check on the outgoing text —
  honestly labelled as such on the page — not a guard model.
- **Voice** is the browser's speech recognition (Chrome, in practice), not a
  model in this repo; its transcript is then handled by the same in-page code
  as typing. Devanagari works through a word-level alias map built from the
  catalogue's own Hindi names — words outside the map can still miss.

## Tests

```bash
node tests/run-tests.js     # 67 checks + DukaanBench (20 core + 5 extended)
```

Current state: **67/67 tests pass, DukaanBench scores 25/25 (20/20 core +
5/5 extended)**, browser QA 17/17 (see `QA.md`).
