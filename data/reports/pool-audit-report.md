# SixUp — Data Pool Audit Report

- Status: **NOT CLEAN — 0 FAIL, but schema differences (manifest blocked)**
- Generated (UTC): 2026-12-16T08:09:19Z
- Generator: scripts/validate_data_pool.py v1.0.0
- Read-only audit: no category file is changed; no network call.
- Categories: 31 files (expected 31); cards: 3517.
- FAIL: 0; WARN: 5; schema differences: 2.
- drawRules stress test: random.Random(42) per category, 1000 hands of 6 cards; one attempt = 6 distinct random cards, valid when every pair passes; at most 500 attempts per hand.
- Rule definitions: allowEqual false → a ≠ b; minGapAbs → |a − b| ≥ minGapAbs; minGapPct → |a − b| / min(|a|, |b|) × 100 ≥ minGapPct (a ≠ b when min(|a|, |b|) = 0).
- Schema: `value` type is "number" (int and float alike); `drawRules` gap keys (minGapAbs / minGapPct) are checked by the rules check, not as schema drift.
- Manifest: NOT written (FAIL or schema difference).

## Summary

| id | items | normalSort | drawRules | min → max | draw 1000/1000 | warns | status |
|---|---:|---|---|---|---|---:|---|
| albums-year | 111 | asc | minGapAbs 1, allowEqual false | 1963 → 2025 | 1000/1000 | 1 | WARN |
| bands-formed | 120 | asc | minGapAbs 1, allowEqual false | 1958 → 2016 | 1000/1000 | 0 | PASS |
| books-year | 120 | asc | minGapAbs 1, allowEqual false | 1532 → 2005 | 1000/1000 | 3 | WARN |
| bridges-length | 100 | asc | minGapPct 5, allowEqual false | 128 m → 164,800 m | 1000/1000 | 0 | PASS |
| capitals-latitude | 120 | desc | minGapAbs 0.8, allowEqual false | 41.3° S → 64.2° N | 1000/1000 | 0 | PASS |
| chemical-elements | 80 | asc | minGapAbs 1, allowEqual false | Atomic #1 → Atomic #94 | 1000/1000 | 0 | PASS |
| companies-founded | 120 | asc | minGapAbs 1, allowEqual false | 1759 → 2018 | 1000/1000 | 0 | PASS |
| countries-gdp-per-capita | 150 | asc | minGapPct 10, allowEqual false | $417 → $147,252 | 1000/1000 | 0 | PASS |
| countries-gdp | 150 | asc | minGapPct 10, allowEqual false | $8.02B → $30.8T | 1000/1000 | 0 | PASS |
| country-area | 130 | asc | minGapPct 5, allowEqual false | 316 km² → 17,098,246 km² | 1000/1000 | 0 | PASS |
| country-population | 130 | asc | minGapPct 12, allowEqual false | 82,904 → 1.46 billion | 1000/1000 | 0 | PASS |
| famous-people-born | 125 | asc | minGapAbs 1, allowEqual false | 1400 → 1994 | 1000/1000 | 0 | PASS |
| football-clubs-founded | 120 | asc | minGapAbs 1, allowEqual false | 1863 → 2009 | 1000/1000 | 0 | PASS |
| historical-events | 120 | asc | minGapAbs 1, allowEqual false | 499 BCE → 2019 | 1000/1000 | 0 | PASS |
| inventions | 120 | asc | minGapAbs 1, allowEqual false | 1410 → 2012 | 1000/1000 | 0 | PASS |
| islands-area | 120 | asc | minGapPct 10, allowEqual false | 10 km² → 785,753 km² | 1000/1000 | 0 | PASS |
| landmarks-built | 120 | asc | minGapAbs 1, allowEqual false | 2560 BCE → 2018 | 1000/1000 | 0 | PASS |
| landmarks-height | 120 | asc | minGapPct 3, allowEqual false | 20 m → 828 m | 1000/1000 | 0 | PASS |
| mountain-peaks | 130 | asc | minGapAbs 25, allowEqual false | 1,039 m → 8,849 m | 1000/1000 | 0 | PASS |
| movies-box-office | 110 | asc | minGapPct 8, allowEqual false | $101M → $2.85B | 1000/1000 | 0 | PASS |
| movies-runtime | 120 | asc | minGapAbs 5, allowEqual false | 72 min → 238 min | 1000/1000 | 0 | PASS |
| movies-year | 120 | asc | minGapAbs 1, allowEqual false | 1937 → 2023 | 1000/1000 | 0 | PASS |
| olympic-host-cities | 31 | asc | minGapAbs 2, allowEqual false | 1904 → 2018 | 1000/1000 | 0 | PASS |
| paintings-year | 105 | asc | minGapAbs 1, allowEqual false | 1432 → 1962 | 1000/1000 | 1 | WARN |
| solar-system-bodies | 45 | asc | minGapPct 5, allowEqual false | 11 km → 1,391,400 km | 1000/1000 | 0 | PASS |
| stadiums-capacity | 110 | asc | minGapPct 5, allowEqual false | 25,700 seats → 115,000 seats | 1000/1000 | 0 | PASS |
| tv-series-debut | 120 | asc | minGapAbs 1, allowEqual false | 1960 → 2023 | 1000/1000 | 0 | PASS |
| tv-series-episodes | 100 | asc | minGapPct 10, allowEqual false | 5 episodes → 425 episodes | 1000/1000 | 0 | PASS |
| universities-founded | 120 | asc | minGapAbs 1, allowEqual false | 1088 → 2019 | 1000/1000 | 0 | PASS |
| video-games-year | 120 | asc | minGapAbs 1, allowEqual false | 1972 → 2022 | 1000/1000 | 0 | PASS |
| websites-apps-launch | 110 | asc | minGapAbs 1, allowEqual false | 1991 → 2023 | 1000/1000 | 0 | PASS |

## drawRules stress test

| id | unique values | largest compatible set | hands drawn | avg attempts per hand |
|---|---:|---:|---|---:|
| albums-year | 45 | 45 | 1000/1000 | 1.51 |
| bands-formed | 50 | 50 | 1000/1000 | 1.38 |
| books-year | 91 | 91 | 1000/1000 | 1.08 |
| bridges-length | 97 | 51 | 1000/1000 | 1.42 |
| capitals-latitude | 119 | 61 | 1000/1000 | 1.32 |
| chemical-elements | 80 | 80 | 1000/1000 | 1.00 |
| companies-founded | 88 | 88 | 1000/1000 | 1.11 |
| countries-gdp-per-capita | 149 | 42 | 1000/1000 | 1.72 |
| countries-gdp | 150 | 48 | 1000/1000 | 1.67 |
| country-area | 130 | 66 | 1000/1000 | 1.21 |
| country-population | 130 | 41 | 1000/1000 | 1.85 |
| famous-people-born | 105 | 105 | 1000/1000 | 1.05 |
| football-clubs-founded | 64 | 64 | 1000/1000 | 1.25 |
| historical-events | 95 | 95 | 1000/1000 | 1.10 |
| inventions | 96 | 96 | 1000/1000 | 1.06 |
| islands-area | 116 | 59 | 1000/1000 | 1.32 |
| landmarks-built | 110 | 110 | 1000/1000 | 1.02 |
| landmarks-height | 93 | 58 | 1000/1000 | 1.32 |
| mountain-peaks | 129 | 88 | 1000/1000 | 1.12 |
| movies-box-office | 110 | 31 | 1000/1000 | 2.56 |
| movies-runtime | 75 | 23 | 1000/1000 | 3.77 |
| movies-year | 53 | 53 | 1000/1000 | 1.36 |
| olympic-host-cities | 24 | 24 | 1000/1000 | 1.28 |
| paintings-year | 81 | 81 | 1000/1000 | 1.13 |
| solar-system-bodies | 45 | 32 | 1000/1000 | 1.42 |
| stadiums-capacity | 106 | 23 | 1000/1000 | 4.28 |
| tv-series-debut | 40 | 40 | 1000/1000 | 1.53 |
| tv-series-episodes | 82 | 29 | 1000/1000 | 2.54 |
| universities-founded | 103 | 103 | 1000/1000 | 1.04 |
| video-games-year | 36 | 36 | 1000/1000 | 1.62 |
| websites-apps-launch | 29 | 29 | 1000/1000 | 1.98 |

## Inventory

- PASS — exactly the 31 expected category files; no leftover file.

## Schema

- DIFFERENCE: sources entries: 6 file(s) differ from the shape used by 21 file(s) (extra querySha256:string, rawFile:string; entries differ inside the file: {bytes:number, name:string, querySha256:string, rawFile:string, retrievedAt:string, sha256:string, url:string} \| {bytes:number, name:string, rawFile:string, retrievedAt:string, sha256:string, url:string}) — capitals-latitude, chemical-elements, country-area, country-population, landmarks-built, landmarks-height
- DIFFERENCE: sources entries: 4 file(s) differ from the shape used by 21 file(s) (extra querySha256:string, rawFile:string) — historical-events, inventions, mountain-peaks, solar-system-bodies

## FAIL

- None — 0 broken records, valid headers, every category draws 1000/1000 hands.

## WARN

- By kind: mobile overflow 5

### albums-year (1)

- mobile overflow: 'The Rise and Fall of Ziggy Stardust and the Spiders from Mars' (Q682846) label 61 chars (> 55)

### books-year (3)

- mobile overflow: 'Universal Declaration of Human Rights' (Q7813) sub 71 chars (> 45) ('United Nations Universal Declaration of Human Rights Drafting Committee')
- mobile overflow: 'International Covenant on Economic, Social and Cultural Rights' (Q457862) label 62 chars (> 55)
- mobile overflow: 'Convention on the Elimination of All Forms of Discrimination against Women' (Q277072) label 74 chars (> 55)

### paintings-year (1)

- mobile overflow: 'Wanderer above the Sea younes non non non ci je ne le connais plus je t envoie moi' (Q311243) label 82 chars (> 55)


## Totals

- Categories: 31; cards: 3517; year categories: 16.
- Categories PASS / WARN / FAIL: 28 / 3 / 0.
- Hands drawn: 31000 of 31000.
