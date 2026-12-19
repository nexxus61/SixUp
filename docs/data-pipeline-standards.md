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

## Fame enrichment (`scripts/enrich_fame.py`, Phase 4B-3b)

- The one exception to the QLever-only rule above: `famePercentile` reads Wikidata sitelinks
  from the official Wikidata Action API, `https://www.wikidata.org/w/api.php`
  (`action=wbgetentities`, `ids=Q1|Q2|…` with **at most 50 QIDs per request**,
  `props=sitelinks`, `redirects=yes`, `format=json`). Only `www.wikidata.org` is contacted
  (allow-list checked on redirects); `query.wikidata.org` and `en.wikipedia.org` never.
- Every request carries the descriptive User-Agent
  `SixUpDataPipeline/1.0 (https://github.com/nexxus61/SixUp)` (Wikidata API policy); requests
  run one at a time with a 0.25 s pause between them.
- HTTP 429 and 5xx: wait the `Retry-After` the server names (+1 s; fail fast above 120 s), else an
  exponential backoff of 2, 4, 8, 16 s; at most 5 attempts per request. API `error` objects fail.
- Fame = `len(entities[qid].sitelinks)`; a redirected QID counts its target entity (a redirect
  returned without sitelinks is requested again under the target QID).
- `--source qlever` keeps the earlier QLever path (rules above). Run it in GitHub Actions with the
  manual **Enrich fame (Wikidata API)** workflow (`.github/workflows/enrich-fame.yml`).

## Network

- Python standard library only.
- Every HTTP request: at most 25 s and at most 2 short retries. Host allow-list,
  checked on redirects too.
- Allowed open-data hosts: `qlever.dev` (Wikidata SPARQL), `gitlab.com` (REST Countries)
  and `api.worldbank.org` (World Bank Open Data API).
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
