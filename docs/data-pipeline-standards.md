# SixUp data pipeline standards (Phase 3, all groups)

These rules apply to every `scripts/fetch_groupN_*.py` script (group1–group5).

## QLever (Wikidata SPARQL)

- Endpoint: `https://qlever.dev/api/wikidata`. Never contact `en.wikipedia.org`,
  `www.wikidata.org` or `query.wikidata.org` (Wikidata IRIs in `PREFIX` lines are
  identifiers, not network calls).
- **Sitelinks: the direct predicate is primary.** Use `?item wikibase:sitelinks ?n`.
  On qlever.dev this path works; `^schema:about/wikibase:sitelinks` returned 0 rows
  in the live run of 2026-12-15. Keep `^schema:about/wikibase:sitelinks` only as a
  one-time fallback when the primary query gives no usable rows.
- Send `Accept: application/sparql-results+json` and the standard `query` parameter.
- When `results.bindings` is missing or 0 rows come back, report the HTTP status,
  the top-level JSON keys and the first 300 raw characters.

## Network

- Python standard library only.
- Every HTTP request: at most 25 s and at most 2 short retries. Host allow-list,
  checked on redirects too.
- Raw downloads go to `data/raw/` (git-ignored); SHA-256 and retrieval time are
  written to the category JSON (`sources`) and the report.

## Data pool vs. game engine

- Do not remove items because of small gaps or equal values. Write the rules into
  each file as `drawRules`; the game engine applies them when drawing cards.
- No empty or `null` metadata. All texts in plain English.
- Short display names: country names come from REST Countries `name.common`
  (mapped by ISO alpha-3), not from long official Wikidata labels.

## Verification

- Each group writes `data/reports/groupN-report.md` (shown in the Actions job
  summary): item counts, source notes, draw rules, key item checks, lowest/highest
  3, 6 random samples, exclusions with reasons, SHA-256 digests, null/broken test.
- If any category fails validation, no category file is written and nothing is
  committed.
- Offline tests (no network): `python -m unittest discover -s tests -v`.
