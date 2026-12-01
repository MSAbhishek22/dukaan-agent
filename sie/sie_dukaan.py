#!/usr/bin/env python3
"""
Dukaan Agent — SIE run against the real shop catalogue.

What this does: starts from the same catalogue.json the web page uses, embeds
every item (English name, Hindi name, customer words, category) through a
locally running SIE server (Superlinked Inference Engine, open source —
https://github.com/superlinked/sie), embeds a set of real customer queries the
same way, and ranks the catalogue by cosine similarity. For each query it also
asks the page's own agent (js/agent.js, run in Node) for its top matches, so
the two can be compared side by side.

What this is NOT: the web page does not call SIE. The page's search is a small
in-browser term-vector match so the demo works with no server. This script is
the SIE step, run for real on 1 Dec 2026; its full output is saved next to it
in SIE_RUN_EVIDENCE.md.

Run it:
    pip install "sie-server[local]"     # once
    sie-server serve                    # terminal 1 — http://localhost:8080
    python3 sie/sie_dukaan.py           # terminal 2
"""

import json
import math
import subprocess
import sys
import urllib.request
from pathlib import Path

SIE_URL = "http://localhost:8080"
MODEL = "sentence-transformers/all-MiniLM-L6-v2"
ROOT = Path(__file__).resolve().parent.parent

QUERIES = [
    # the five samples the repo's older pipeline used
    "doodh hai kya",
    "sarso tel ka rate",
    "sabse sasta chawal",
    "maggi packet",
    "kapde dhone ka powder",
    # messy, real-customer phrasings (incl. the brief's own style of example)
    "Maggi 12 wala box",
    "2 kg atta hai kya?",
    "ek kilo arhar dal dena",
    "tata namak hai kya?",
    "500 ml sarso tel chahiye",
    "sabse sasta tel kaun sa hai?",
    "brown bread hai kya?",
]


def sie_embed(texts):
    body = json.dumps({"model": MODEL, "input": texts}).encode("utf-8")
    req = urllib.request.Request(
        SIE_URL + "/v1/embeddings",
        data=body,
        headers={"Content-Type": "application/json"},
    )
    with urllib.request.urlopen(req, timeout=600) as r:
        data = json.loads(r.read().decode("utf-8"))
    return [row["embedding"] for row in sorted(data["data"], key=lambda x: x["index"])]


def cosine(a, b):
    dot = sum(x * y for x, y in zip(a, b))
    na = math.sqrt(sum(x * x for x in a)) or 1.0
    nb = math.sqrt(sum(y * y for y in b)) or 1.0
    return dot / (na * nb)


def page_agent_top(queries):
    """Run js/agent.js in Node and return its top-3 per query."""
    js = """
const A = require(%s);
const cat = require(%s);
const agent = A.createAgent(JSON.parse(JSON.stringify(cat.items)));
const queries = JSON.parse(process.argv[1]);
for (const q of queries) {
  const hits = agent.search(q, 3).map(h => h.item.name + ' @ ' + h.score.toFixed(3));
  console.log(JSON.stringify({ q, hits }));
}
""" % (json.dumps(str(ROOT / "js" / "agent.js")), json.dumps(str(ROOT / "catalogue.json")))
    out = subprocess.run(
        ["node", "-e", js, json.dumps(queries)],
        capture_output=True, text=True, cwd=str(ROOT), timeout=120,
    )
    if out.returncode != 0:
        raise RuntimeError("node agent run failed: " + out.stderr)
    return {json.loads(line)["q"]: json.loads(line)["hits"] for line in out.stdout.strip().splitlines()}


def main():
    catalogue = json.loads((ROOT / "catalogue.json").read_text(encoding="utf-8"))
    items = catalogue["items"]
    texts = [
        " ".join([it["name"], it.get("hindi", ""), " ".join(it.get("aliases", [])), it["category"]])
        for it in items
    ]
    print(f"SIE server: {SIE_URL}  model: {MODEL}")
    print(f"Embedding {len(texts)} catalogue items through SIE...")
    item_vecs = sie_embed(texts)
    print(f"Got {len(item_vecs)} vectors, dim {len(item_vecs[0])}.")
    print(f"Embedding {len(QUERIES)} customer queries through SIE...")
    query_vecs = sie_embed(QUERIES)
    page = page_agent_top(QUERIES)

    agree = 0
    print()
    for q, qv in zip(QUERIES, query_vecs):
        ranked = sorted(
            ((cosine(qv, iv), it) for iv, it in zip(item_vecs, items)),
            key=lambda x: -x[0],
        )[:3]
        sie_top = ranked[0][1]["name"]
        page_hits = page.get(q, [])
        page_top = page_hits[0].split(" @ ")[0] if page_hits else "(no match)"
        mark = "SAME" if sie_top == page_top else "diff"
        if sie_top == page_top:
            agree += 1
        print(f'Customer: "{q}"')
        for score, it in ranked:
            print(f"   SIE -> {it['name']}  (cosine {score:.3f}, Rs {it['price']}, stock {it['stock']})")
        print(f"   page agent top-3: {' | '.join(page_hits) if page_hits else '(no match)'}")
        print(f"   top-1 agreement: {mark}")
        print()
    print(f"Top-1 agreement: SIE and the page agent pick the same item on {agree}/{len(QUERIES)} queries.")


if __name__ == "__main__":
    sys.exit(main())
