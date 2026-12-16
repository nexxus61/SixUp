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
- **Query budget:** qlever.dev allows 30 s of query time per 60 s, per client. Never
  run a global `rdfs:label` / alias search over all of Wikidata; find shared or
  generic names in the rows already fetched or with a local pattern.
- Send `P31` and other enrichment queries only for the top candidates by sitelinks
  (≤ 150 QIDs, i.e. one batch), never for every row.
- **Large classes (films, series — hundreds of thousands of items): two stages.** First a
  light index (`QID + sitelinks + label` only; no dates, quantities, `GROUP BY` or `UNION`),
  filtered in Python; then ask properties only for the top candidates in `VALUES` batches.
- **Never combine `VALUES ?x { ... }` with `UNION` on QLever:** the planner does not push the
  `VALUES` into the branches and scans the whole graph (> 25 s even for 100 QIDs). When several
  properties are needed, send separate flat `VALUES` queries with one property chain each.
- HTTP 429 with `Please retry in Ns` or `Retry-After: N`: if N ≤ 35, wait N + 2 s and
  retry (within the 2-retry budget); if the wait is longer, fail fast.
- **Labels: `@en` and `@mul`.** Wikidata stores many person names (e.g. Christopher
  Nolan) and international titles only as `@mul` (multilingual default), not `@en`.
  Use `FILTER(LANG(?label) IN ("en", "mul"))` for item, creator and class labels,
  never `= "en"` alone. In Python, prefer the `en` label when both exist.

## Network

- Python standard library only.
- Every HTTP request: at most 25 s and at most 2 short retries. Host allow-list,
  checked on redirects too.
- Allowed open-data hosts: `qlever.dev` (Wikidata SPARQL), `gitlab.com` (REST Countries),
  `api.worldbank.org` (World Bank Open Data API) and `data.sec.gov` (official SEC EDGAR
  XBRL API).
- SEC fair access: every `data.sec.gov` request sends a descriptive `User-Agent`
  (`SixUpProject contact@nexxus61.github.io`: plain "Name email" form, no parentheses or
  version), and `Accept-Encoding: gzip, deflate` (answers unpacked with the standard library).
- SEC fair access: wait at least 0.15 s between SEC requests (≤ 10 requests per second).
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
