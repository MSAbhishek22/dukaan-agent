# Design references — Dukaan Agent

Inspected 26 Nov 2026, before building. Six sources from the Blueprint
Appendix H list (requirement: at least 5 references across at least 3
sources). Nothing below was copied — no assets, no layouts, no copy. Each
entry says what was taken as an approach and what was left behind.

## 1. godly.website — curated website gallery
- **Inspected:** the recent-work gallery; slide-card showcases where one big
  visual per site does all the talking and text is kept to a line or two.
- **Adapted:** the confidence to let the working demo carry the first screen
  instead of explaining the product in paragraphs. The chat panel sits beside
  the headline, not under three sections of marketing copy.
- **Not copied:** the dark gallery chrome and the portfolio tone — this page
  is a shop counter, not a design portfolio.

## 2. minimal.gallery — "Furniture Connect" (e-commerce) and the gallery grid
- **Inspected:** the category-led gallery (AI, E-commerce, Food & drink…)
  and the Furniture Connect entry — restrained grids, products organised by
  category first, generous whitespace.
- **Adapted:** category-first organisation. The catalogue, the 3D shelf and
  the bench all group by the shop's own categories, the way a real dukaan is
  arranged — you find the dal shelf before you find the dal.
- **Background study:** flat, warm off-white fields with almost no visible
  texture; the calm comes from spacing, not decoration.
- **Not copied:** the monochrome minimalism. A Meerut kirana in black and
  white would read as a different, colder shop.

## 3. land-book.com — "Pylon: Agentic B2B Support" landing page; "Munch" restaurant template
- **Inspected:** Pylon's landing page (an agent product sold with one plain
  promise at the top and the product shown early) and the Munch
  food-commerce template (warm cream tones, food-first photography
  treatment).
- **Adapted:** Pylon's structure, in our words — problem, what the agent
  does, outcome — as the three numbered rows of the first screen, with the
  live chat as the "product shown early". Munch confirmed the warm
  cream-and-food colour direction for commerce aimed at everyday buyers.
- **Not copied:** the generic SaaS gradient hero. Dukaan Agent has no
  gradient hero at all; the green is a painted signboard, not a fade.

## 4. dark.design — "Cape Town Dam Levels Today"; "Rekki"
- **Inspected:** the dark-theme gallery; inside it, Cape Town Dam Levels
  Today — a single-purpose page that shows one set of numbers with a clear
  status colour per level — and Rekki, the ordering tool for food
  businesses.
- **Adapted:** the status-colour language. On the 3D shelf, stock reads the
  way dam levels do: green means fine, amber means low, red means finished —
  understood before a single word is read. Rekki confirmed that a shop-side
  ordering tool should look like a work tool, not a consumer toy.
- **Not copied:** the dark theme itself. A dukaan is a daytime place; the
  page stays in daylight colours.

## 5. onepagelove.com — one-pager discipline; "12 Narrow Layout One Pagers"
- **Inspected:** the latest one-page sites and templates, and their article
  on narrow layouts — a tight content column set against wider visuals.
- **Adapted:** everything on one page, in the order a judge reads: demo,
  shelf, owner's list, bench, how it works. The copy column is narrower
  than the chat column, per the narrow-layout pattern.
- **Not copied:** any template structure or styling; the templates there are
  mostly quiet studio pages, wrong register for a shop.

## 6. threeui.com — "Corvane Vault" (testimonials), "Workshop Codex Shelf", "Agent AI" (features)
- **Inspected:** the Three.js component library. Corvane Vault is described
  as "an illustrated ledger of customer quotes… with warm parchment
  texture"; Workshop Codex Shelf uses "textured parchment, engraved icons"
  and a shelf motif; Agent AI's features use amber-lit 3D forms.
- **Adapted:** the parchment-and-ledger feel, rebuilt in CSS from this
  project's own colours — a cream paper field with a fine dot grain, ruled
  ledger rows, a shelf as the 3D subject, marigold as the single warm
  accent. This is the background approach for the whole page.
- **Not copied:** their components, artwork, fonts or code. The shelf here
  is modelled from catalogue.json data, not from any library scene.

## Background — what was studied, what changed

Two background families kept appearing across the references: (a) flat warm
paper or parchment fields with a visible grain (Corvane Vault, Workshop
Codex, Munch), and (b) deep dark fields lit by one amber accent (the
dark.design set, Agent AI). Family (b) is wrong for a daytime shop, so the
page uses family (a): a cream field (`#faf1dc`) with a 7px dot grain, paper
cards (`#fffdf4`) with hard offset shadows, and one deep-green band — the
painted signboard — closed by a marigold rule. Same quality of background,
built from the shop's own colours, no reference asset used.

## Styles mixed (house palette)

- **Hand-drawn / claymorphism:** thick ink borders, chunky radii, hard
  offset shadows, the numbered ledger circles.
- **Organic / liquid:** the soft blob-radius cards (uneven corner radii),
  pill chips and the rounded signboard treatment.
- Plus scroll-reveal on the ledger rows and section panels (transform and
  opacity only, off under `prefers-reduced-motion`), and the interactive 3D
  shelf as the spatial element.
