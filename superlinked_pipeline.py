#!/usr/bin/env python3
"""
Dukaan Agent — Superlinked pipeline for the shop catalogue.

What this is: the production-side companion to the demo page. It loads the
same catalogue.json the web page uses, embeds every item (English name,
Hindi name, customer words, category) into a Superlinked vector index, and
answers Hinglish customer queries with ranked catalogue matches.

What this is NOT: it does not run on the web page, and the page never claims
it does. The page's search is a small in-browser term-vector match
(js/agent.js) so the demo works with no server. This script is the version
you run on a machine when the catalogue grows past what a browser should
hold, or when you want real embedding quality.

Run it:
    pip install superlinked
    python3 superlinked_pipeline.py            # uses ./catalogue.json
    python3 superlinked_pipeline.py path/to/catalogue.json

First run downloads the embedding model (all-MiniLM-L6-v2, ~90 MB).
Everything after that runs locally; no API key is needed for the
in-memory executor used here.
"""

import json
import sys
from pathlib import Path

import superlinked as sl


class Product(sl.Schema):
    id: sl.IdField
    name: sl.String
    hindi: sl.String
    aliases: sl.String  # the words customers actually type, joined
    category: sl.String
    price: sl.Integer
    stock: sl.Integer


product = Product()

# One similarity space per way a customer might describe an item. The alias
# space carries the most weight: "doodh", "sarso tel" and "chawal" are how
# people actually ask, and the catalogue's alias lists were written for that.
name_space = sl.TextSimilaritySpace(
    text=product.name, model="sentence-transformers/all-MiniLM-L6-v2"
)
hindi_space = sl.TextSimilaritySpace(
    text=product.hindi, model="sentence-transformers/all-MiniLM-L6-v2"
)
alias_space = sl.TextSimilaritySpace(
    text=product.aliases, model="sentence-transformers/all-MiniLM-L6-v2"
)
category_space = sl.CategoricalSimilaritySpace(
    category_input=product.category,
    categories=[
        "Atta, Rice & Grains", "Dal & Pulses", "Dairy & Bread", "Oils & Ghee",
        "Spices & Masalas", "Sugar, Tea & Coffee", "Snacks & Biscuits",
        "Personal Care", "Household",
    ],
    uncategorized_value="other",
)

index = sl.Index(
    spaces=[name_space, hindi_space, alias_space, category_space],
    fields=[product.price, product.stock],
)


def load_catalogue(path: Path) -> list[dict]:
    data = json.loads(path.read_text(encoding="utf-8"))
    rows = []
    for item in data["items"]:
        rows.append(
            {
                "id": item["id"],
                "name": item["name"],
                "hindi": item["hindi"],
                "aliases": " ".join(item.get("aliases", [])),
                "category": item["category"],
                "price": item["price"],
                "stock": item["stock"],
            }
        )
    return rows


def main() -> None:
    catalogue_path = Path(sys.argv[1]) if len(sys.argv) > 1 else Path(__file__).with_name("catalogue.json")
    rows = load_catalogue(catalogue_path)
    print(f"Loaded {len(rows)} items from {catalogue_path.name}")

    source = sl.InMemorySource(schema=product)
    executor = sl.InMemoryExecutor(sources=[source], indices=[index])
    app = executor.run()
    source.put(rows)
    print("Catalogue embedded and indexed.\n")

    # Weighted towards the alias space, then the name spaces. Category is a
    # gentle nudge so a "tel" query prefers the oil shelf over hair oil.
    query = (
        sl.Query(
            index,
            weights={alias_space: 1.0, name_space: 0.7, hindi_space: 0.5, category_space: 0.3},
        )
        .find(product)
        .similar(alias_space, sl.Param("customer_words"))
        .similar(name_space, sl.Param("customer_words"))
        .limit(3)
    )

    samples = [
        "doodh hai kya",
        "sarso tel ka rate",
        "sabse sasta chawal",
        "maggi packet",
        "kapde dhone ka powder",
    ]
    for text in samples:
        result = app.query(query, customer_words=text)
        print(f'Customer: "{text}"')
        for entry in result.entries:
            print(f"   -> {entry.label.name}  (Rs {entry.label.price}, stock {entry.label.stock})")
        print()


if __name__ == "__main__":
    main()
