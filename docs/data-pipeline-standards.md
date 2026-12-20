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
- `--source qlever` keeps the earlier QLever path (rules above; it gives no enwiki titles, so the
  popularity layer below is skipped). Run it in GitHub Actions with the manual
  **Enrich fame (Wikidata + Pageviews)** workflow (`.github/workflows/enrich-fame.yml`).

## Popularity layer (`scripts/enrich_fame.py`, Phase 4B-3d)

Raw sitelinks over-rate items with many bot-made stubs in small wikis (`Go, Dog. Go!` above
`Game of Thrones`, `Guam` above `Great Britain`), so `famePercentile` is a popularity score:

1. **enwiki title:** `sitelinks.enwiki.title` of the same `wbgetentities` response (the 4 country
   categories: the title their lookup matched). No extra request.
2. **12-month median pageviews:** Wikimedia Pageviews API
   `https://wikimedia.org/api/rest_v1/metrics/pageviews/per-article/en.wikipedia/all-access/user/{title}/monthly/{start}/{end}`
   (title with `_` for spaces, percent-encoded, `/` too), the last 12 complete calendar months (UTC)
   before `--as-of`, agent `user` only (no bots, no automated traffic); the median of the monthly views
   the API returns. 4 requests in flight, at least 0.05 s between two request starts (≤ 20 requests/s),
   same User-Agent and 429 / 5xx backoff (`Retry-After` up to 60 s). A 404 is not an error: the item has
   no pageviews.
3. **Vital Articles:** English Wikipedia `action=query&prop=categories&titles=Talk:A|Talk:B|…&cllimit=max`
   (`redirects=1`, `formatversion=2`, ≤ 50 titles per request, `continue` followed, 0.1 s between
   requests). `Category:Wikipedia level-N vital articles` (or `… in <topic>`) gives the level; the best
   level wins. Bonus on the 0–100 scale: level 1–3 **+20**, level 4 **+10**, level 5 **+5**, none 0. A
   run that checks ≥ 200 titles and finds no vital article at all fails (renamed categories).
4. **Score:** per category, `pageviews_percentile` = 100 × percentile rank of the median among the items
   that have one (ties share their average rank). An item without an enwiki title or with a 404 uses
   100 × its in-category sitelinks percentile instead. `score100 = min(100, pageviews_percentile +
   vital_bonus)`, `famePercentile = round(score100 / 100, 4)` — the engine and validator schema are
   unchanged.
5. **Overrides last:** `data/fame_overrides.json` — `{"Q23572": 95, "country-area:USA": 80}`; a key is a
   QID (the item's own `id` or `sourceRef` QID, in every category) or `category_id:item_id` (wins over
   the QID); a value is a number 0–100 and replaces the score (`value / 100`); keys starting with `_` are
   comments. An invalid file fails the run before any request; keys applied to no item are listed in
   the report.

Hosts: `www.wikidata.org` (sitelinks), `wikimedia.org` (pageviews), `en.wikipedia.org` (Talk: page
categories) — each request only to its own host, checked on redirects; `query.wikidata.org` never.
Every category gets one `sources` entry per source (sitelinks; pageviews with the window and a sha256
over the per-title response digests; vital articles with the sha256 of the raw responses). Caches
(`data/raw/fame/<id>.json`, `<id>.pageviews.json`, `<id>.vital.json`) serve `--resume` (pageviews title
by title for the same window) and `--offline-raw`; `--sitelinks-only` skips steps 2–3.

**Audit:** `data/raw/fame/components.json` keeps every item's inputs; `scripts/audit_fame.py` writes
`docs/fame-audit-report.md` (items whose `famePercentile` moved ≥ 0.35 from their sitelinks percentile,
top / bottom 3 per category) and a summary to `$GITHUB_STEP_SUMMARY`. Review the flagged items and fix
wrong ones with overrides.

## Network

- Python standard library only.
- Every HTTP request: at most 25 s and at most 2 short retries. Host allow-list,
  checked on redirects too.
- Allowed open-data hosts: `qlever.dev` (Wikidata SPARQL), `gitlab.com` (REST Countries)
  and `api.worldbank.org` (World Bank Open Data API); the fame enrichment alone also uses
  `www.wikidata.org`, `wikimedia.org` and `en.wikipedia.org` (sections above).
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
