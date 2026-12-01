# SIE run — evidence (1 December 2026)

**SIE was run for real against this catalogue.** This file records what was
run, what came out, and what it means. The raw output of the run is saved
next to it in `SIE_RUN_OUTPUT.txt` — unedited.

## What ran

- **Engine:** SIE — Superlinked Inference Engine, open source
  (github.com/superlinked/sie), `sie-server` 0.11.4, self-hosted locally on
  CPU (`sie-server serve`), called over its OpenAI-compatible
  `/v1/embeddings` endpoint. No account, no API key — the self-hosted route
  the Infer-a-Thon brief allows.
- **Model:** `sentence-transformers/all-MiniLM-L6-v2` (384-dim) — the same
  model the repo's older pipeline chose, so the comparison is like for like.
- **Data:** the shop's real `catalogue.json` — all 135 items embedded as
  name + Hindi name + customer words + category.
- **Queries:** 12 real customer phrasings — the 5 samples the repo's older
  pipeline used, plus 7 messy ones (including "Maggi 12 wala box", the style
  of example the brief itself gives).
- **Comparison:** for each query, SIE's top 3 by cosine similarity vs the
  page agent's top 3 (js/agent.js, run in Node). Script: `sie/sie_dukaan.py`
  — re-runnable.

## The measured result

**Top-1 agreement: 3 of 12.** SIE and the page agent pick the same item
first on "maggi packet", "ek kilo arhar dal dena" and "brown bread hai kya?".

Where SIE did well:

- **"Maggi 12 wala box" → Maggi Noodles (pack of 12), cosine 0.520** — the
  best single answer from either system; the page agent picks the single
  packet first. Embeddings caught the "12" the term vectors missed.
- "brown bread hai kya?" → Brown Bread first (0.673), agreeing with the page.

Where SIE did badly — the pattern matters more than the misses:

- "tata namak hai kya?" → Tata Salt is **not in SIE's top 3 at all** (the
  brand token pulls Tata Tea in instead).
- "sabse sasta tel kaun sa hai?" → no oil in the top 3.
- "500 ml sarso tel chahiye" → Chaas and Harpic first (the "500 ml" token
  dominates); mustard oil only third, and the 5 L jar, not the per-litre.
- "2 kg atta hai kya?" → Kabuli Chana first; atta only second.
- "sabse sasta chawal" → Tata Tea Gold first; rice second.

**Reading:** all-MiniLM-L6-v2 is an English-first model and it reads
romanised Hinglish poorly. The page agent's term vectors are built from the
catalogue's own alias lists — the words customers actually type — so on this
shop's language the small tuned matcher beats general-purpose embeddings.
That is a measured result, not a preference.

## What this does and does not prove

- It proves SIE was integrated and measured against the real catalogue, as
  the brief requires — with the numbers published either way.
- It does **not** make the live page call SIE. The page still searches in
  the browser; wiring the chat to SIE Serverless is the production step and
  needs a console.superlinked.com account.
- The obvious next test is SIE's multilingual embedder (`BAAI/bge-m3`,
  in SIE's catalogue): same script, one model name changed. Not yet run —
  stated here so nobody has to guess whether it was tried.
