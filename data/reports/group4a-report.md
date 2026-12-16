# SixUp — Group 4A (World: Companies, Universities, Football Clubs, People) Verification Report

- Status: **PASSED**
- Generated (UTC): 2026-12-16T06:40:47Z
- Generator: scripts/fetch_group4a_world.py v1.2.0
- Pool rule: no item is removed for small gaps or equal values; the game engine applies `drawRules` when drawing cards.
- Years: only Wikidata time precision ≥ 9 (exact year).
- QLever: light stage-1 index per category; stage 2 for the top ≤ 200 candidates only (people: 360), one flat VALUES query per property (≤ 120 QIDs, no UNION).

## Summary

| category | items | allowed | drawRules | null/broken |
|---|---|---|---|---|
| companies-founded | 120 | 110–130 | `{"allowEqual": false, "minGapAbs": 1}` | 0 (PASS) |
| universities-founded | 120 | 100–130 | `{"allowEqual": false, "minGapAbs": 1}` | 0 (PASS) |
| football-clubs-founded | 120 | 100–130 | `{"allowEqual": false, "minGapAbs": 1}` | 0 (PASS) |
| famous-people-born | 125 | 120–130 | `{"allowEqual": false, "minGapAbs": 1}` | 0 (PASS) |

## Raw source digests (data/raw/ is not committed)

| source | retrieved (UTC) | bytes | SHA-256 |
|---|---|---|---|
| REST Countries v3.1 source file (official GitLab repository) | 2026-12-16T06:40:47Z | 1,475,287 | `8209daa9fd26e842e84992739dfbfb272566b60357a6ee760955bb4e9f2cc18e` |
| QLever Wikidata SPARQL: company index (QID, sitelinks, label) [direct wikibase:sitelinks] | 2026-12-16T06:40:48Z | 287,369 | `e3c585d528d87d4f8d53c8de9008ea39967797cf6c7dcd5d1d6e38c67f70483a` |
| QLever Wikidata SPARQL: company P571 (batch 1, 120 items) | 2026-12-16T06:40:49Z | 67,403 | `adf7ae173ffdb35de959bb9cb247aba28739f65e5fac40dd3c6a564a7a5ce879` |
| QLever Wikidata SPARQL: company P571 (batch 2, 80 items) | 2026-12-16T06:40:50Z | 42,962 | `55a31e67a55affa7b301b58de4317353c9a89092addabb638ea11bd2b6dd5f5c` |
| QLever Wikidata SPARQL: company P576 (batch 1, 120 items) | 2026-12-16T06:40:50Z | 672 | `0044f51783f6ad576d0a6eac3cdf80733cad8be3f88cdaf88be462e8ec8557e9` |
| QLever Wikidata SPARQL: company P576 (batch 2, 57 items) | 2026-12-16T06:40:51Z | 489 | `1c85d515f6b7f7530de26e1548e4ff87e3334e8c3846c356469081268e4f4ed3` |
| QLever Wikidata SPARQL: company P31 (batch 1, 120 items) | 2026-12-16T06:40:51Z | 95,197 | `3041ccbfce0d930f97ece0f7e023d608aacb0efd0032416be0c21f2d70cebd9f` |
| QLever Wikidata SPARQL: company P31 (batch 2, 57 items) | 2026-12-16T06:40:52Z | 38,913 | `3307c9778b9d94eb69607cd52627155514f9d37de4a536b4dd4f5d6fced6abaf` |
| QLever Wikidata SPARQL: company P452 (batch 1, 120 items) | 2026-12-16T06:40:53Z | 52,676 | `dd0b996fd217a882e8662ff4c70dd88b0f763e7ff96ef48942163264334a67bd` |
| QLever Wikidata SPARQL: company P452 (batch 2, 57 items) | 2026-12-16T06:40:54Z | 21,652 | `f1c0a4ddb8f236dd3be3fae29c42b061c4cf0bc8e9940af0960b54f76b53d416` |
| QLever Wikidata SPARQL: company P17 (batch 1, 120 items) | 2026-12-16T06:40:54Z | 30,621 | `e39f449c9cda53f7da264e6111ead26c7504475ffc1fc7f9a68827bf13f29d58` |
| QLever Wikidata SPARQL: company P17 (batch 2, 57 items) | 2026-12-16T06:40:55Z | 14,832 | `b2abd87cbe84b6bba68c0a24f0bb3ac75b308388c2650272c498fbfa418241ba` |
| QLever Wikidata SPARQL: missing key company trace (2 QIDs) | 2026-12-16T06:41:01Z | 2,344 | `fb8ddc8ca5c708bedc2a9cf41cf6cc260b4f8a7484e8519d969394cccd071128` |
| QLever Wikidata SPARQL: university index (QID, sitelinks, label) [direct wikibase:sitelinks] | 2026-12-16T06:41:02Z | 122,035 | `91e691302cfaaf7046a80d076fcd97cef3d27272ef676c097be27f11eac50131` |
| QLever Wikidata SPARQL: university P571 (batch 1, 120 items) | 2026-12-16T06:41:03Z | 60,235 | `f439adc5b848a07b5d43d465a00fc149b93d07098dc5e135fde1d11c17fecd22` |
| QLever Wikidata SPARQL: university P571 (batch 2, 80 items) | 2026-12-16T06:41:04Z | 38,393 | `64093def45239afd80ce2c6b382c0844b17f71f831202b929e48909e7f69c9d8` |
| QLever Wikidata SPARQL: university P576 (batch 1, 120 items) | 2026-12-16T06:41:05Z | 122 | `e9081e2a922c30b23f40e7377e1abc2fbe7121bbe0ac8f3413470a3920936b1f` |
| QLever Wikidata SPARQL: university P576 (batch 2, 75 items) | 2026-12-16T06:41:05Z | 306 | `f7672f551a143ac3d7dca57d7e6685594580fbc619ed7189c15392adfdf8f3ae` |
| QLever Wikidata SPARQL: university P31 (batch 1, 120 items) | 2026-12-16T06:41:06Z | 87,438 | `bc707ae84b6ba5876c556334273183acfb42e89abe55aec06a800d4f08092d6e` |
| QLever Wikidata SPARQL: university P31 (batch 2, 75 items) | 2026-12-16T06:41:06Z | 45,821 | `be2d3e563cc14f93b5cdf6dba65afda93b69f91dcf858e6eeb21df4f07f0a542` |
| QLever Wikidata SPARQL: university P17 (batch 1, 120 items) | 2026-12-16T06:41:07Z | 31,556 | `48204312879aec63a27a84b520f0c0dd7a48177f17f0d348e1bd0ead96ccea04` |
| QLever Wikidata SPARQL: university P17 (batch 2, 75 items) | 2026-12-16T06:41:08Z | 18,549 | `e7418986c6d42d4511f37371db655bf98b8f2f8c2de606ceb128303c009dfdd3` |
| QLever Wikidata SPARQL: missing key university trace (1 QIDs) | 2026-12-16T06:41:16Z | 524 | `5be83afbb8f1a02440099edd295fc714d95b763064a7048c35696eacf1cca707` |
| QLever Wikidata SPARQL: football club index (QID, sitelinks, label) [direct wikibase:sitelinks] | 2026-12-16T06:41:17Z | 187,241 | `2397a8f30e7486baa59f23aae82d3de589b437681169e74477090b845d61ef15` |
| QLever Wikidata SPARQL: football club P571 (batch 1, 120 items) | 2026-12-16T06:41:17Z | 60,493 | `ed142f24025c820e508fd2aa33e5ee9bbfb394615b3ed6bde269f6f3aefab53e` |
| QLever Wikidata SPARQL: football club P571 (batch 2, 80 items) | 2026-12-16T06:41:18Z | 37,848 | `3e1163c201a5a0f1c03319fef4c0dc3cb94be589dfc3814222bef499b0cf6d42` |
| QLever Wikidata SPARQL: football club P576 (batch 1, 120 items) | 2026-12-16T06:41:18Z | 122 | `b2f77ef989ed9aea3f481b684aba9c19b32cf5b630f53cfc6bd4bc3b33479bf5` |
| QLever Wikidata SPARQL: football club P576 (batch 2, 69 items) | 2026-12-16T06:41:19Z | 122 | `1598c2af639bf361d559911af93a9dfd8532e6978248155cc1422a78aae8f01c` |
| QLever Wikidata SPARQL: football club STATEMENTS (batch 1, 120 items) | 2026-12-16T06:41:19Z | 19,632 | `9b71c1829140209a45c8183f9f5b10525d76d1ea06d8fe3bd7cd2e65fa9e62fa` |
| QLever Wikidata SPARQL: football club STATEMENTS (batch 2, 69 items) | 2026-12-16T06:41:20Z | 11,338 | `a6b7b36b56bffed0d2300fad08070266193c831353661541958d077417ec92d4` |
| QLever Wikidata SPARQL: football club P31 (batch 1, 120 items) | 2026-12-16T06:41:20Z | 36,826 | `e401d5d727a3051a57342ed9704a474c15bd1d5dc617f852d3a87a0a2606e818` |
| QLever Wikidata SPARQL: football club P31 (batch 2, 69 items) | 2026-12-16T06:41:21Z | 21,372 | `df7d6be3b3f9c1be44d8dac6bb3d623ea1e3cc9ff93c08bba70889f850c8066d` |
| QLever Wikidata SPARQL: football club P17 (batch 1, 120 items) | 2026-12-16T06:41:21Z | 29,236 | `4298bb5883ff270abcaca0d9ebd588d79e03df49c3ee9851dd540732f6d1467f` |
| QLever Wikidata SPARQL: football club P17 (batch 2, 69 items) | 2026-12-16T06:41:22Z | 16,838 | `9a1bd2fd8aad7574c2c1a19e0c4858f303161c29714f17cf23dd05bb9fb82801` |
| QLever Wikidata SPARQL: missing key football club trace (1 QIDs) | 2026-12-16T06:41:30Z | 511 | `763487be7fa906ab52b14871991ec8a79d16884c548f4beea0d7663e0ea1a115` |
| QLever Wikidata SPARQL: person index (QID, sitelinks, label) [direct wikibase:sitelinks] | 2026-12-16T06:41:32Z | 445,636 | `155d95157244fce65ca5c6b2d64465182cfe88204181d6da9844fdbf1c53dfab` |
| QLever Wikidata SPARQL: person P569 (batch 1, 120 items) | 2026-12-16T06:41:32Z | 83,344 | `2aab2f52c783658d4ecc31aa62a97047c8d9376106a969b1bd1b880787ea176d` |
| QLever Wikidata SPARQL: person P569 (batch 2, 120 items) | 2026-12-16T06:41:33Z | 69,927 | `f5bd02d6a7b425254da112fd7f10b0530497abf26ad41c0c9f3c9bcb6f72810e` |
| QLever Wikidata SPARQL: person P569 (batch 3, 120 items) | 2026-12-16T06:41:34Z | 80,396 | `b4f3b6a916feea924a23e90bcc3cddb875008b7c88fc720d8ee5f95dd0349c61` |
| QLever Wikidata SPARQL: person STATEMENTS (batch 1, 120 items) | 2026-12-16T06:41:35Z | 19,566 | `f2a36ff6b45d9c63001ac81cf43251a1824f09c0bfd682b6e2f70ecca2032b9f` |
| QLever Wikidata SPARQL: person STATEMENTS (batch 2, 120 items) | 2026-12-16T06:41:35Z | 19,610 | `96b40ac42a54d00dfa634f0c21b2d0bec73559ee68d74ae8b371e1f641a7f942` |
| QLever Wikidata SPARQL: person STATEMENTS (batch 3, 63 items) | 2026-12-16T06:41:36Z | 10,370 | `59a573d10eb6daa54b0250f657549a4dcc8a038e8dc81919301e123dde00542e` |
| QLever Wikidata SPARQL: person P31 (batch 1, 120 items) | 2026-12-16T06:41:36Z | 23,894 | `5d398fb0edaec949edcc5f62700d6806679986a4543afec0cc682b438f79807c` |
| QLever Wikidata SPARQL: person P31 (batch 2, 120 items) | 2026-12-16T06:41:36Z | 23,941 | `798dfcfb9ae92765b2273953e8a57876ee5ba496af245c70a3b429ff1461d9d4` |
| QLever Wikidata SPARQL: person P31 (batch 3, 63 items) | 2026-12-16T06:41:37Z | 12,650 | `65a37fd1c165389f8d8112e06d1619515e88aff1af309735f80691c4ac7e1fe4` |
| QLever Wikidata SPARQL: person P106 (batch 1, 120 items) | 2026-12-16T06:41:38Z | 241,641 | `8a37521de3ae23dc878581e826a8f5339a7a2e123ae40667a4ea7126fe79d7f1` |
| QLever Wikidata SPARQL: person P106 (batch 2, 120 items) | 2026-12-16T06:41:39Z | 192,631 | `23b56be26125b8ea7de5ba24182358b364f5ba13517a3d993a88be10643d84a5` |
| QLever Wikidata SPARQL: person P106 (batch 3, 63 items) | 2026-12-16T06:41:39Z | 96,692 | `6fa7f802fc78ecec1f0a6156018c8a8f254a3fada432e8e6eb0554dd8553b9e6` |
| QLever Wikidata SPARQL: person P39 (batch 1, 120 items) | 2026-12-16T06:41:40Z | 75,269 | `ae2c3b786b3be6401dda6432db02501d8136fc5dd4663deefdc0cdbe60620773` |
| QLever Wikidata SPARQL: person P39 (batch 2, 120 items) | 2026-12-16T06:41:41Z | 56,081 | `37e57af8a4500bf1f1ebda931780c4d051e4e8c8a197c3c5d2df76303e03e58c` |
| QLever Wikidata SPARQL: person P39 (batch 3, 63 items) | 2026-12-16T06:41:42Z | 34,983 | `6f4c8333ea892dba4cdcdec3ac05c9cca01ab60d82d78a78e71735aedc6935af` |
| QLever Wikidata SPARQL: person P27 (batch 1, 120 items) | 2026-12-16T06:41:42Z | 47,517 | `ad4405bb5711c6e9021a112fe2786c6854041fcbf74f973eb46ed1400d13456d` |
| QLever Wikidata SPARQL: person P27 (batch 2, 120 items) | 2026-12-16T06:41:43Z | 44,401 | `c9d141451999b56dd467ddcfd93695372961acffdc66a85ed2795ec1b273957b` |
| QLever Wikidata SPARQL: person P27 (batch 3, 63 items) | 2026-12-16T06:41:43Z | 25,351 | `9da3968b427301c2665d9c792c227811c328a5a96ab831e3adc68b2356345be6` |
| QLever Wikidata SPARQL: person P19-P17 (batch 1, 120 items) | 2026-12-16T06:41:44Z | 34,702 | `8a8e9bfcfa2b5482b11fc0d31cc4bcb8d46c5773121fffa8af5feb087b3e5ac1` |
| QLever Wikidata SPARQL: person P19-P17 (batch 2, 120 items) | 2026-12-16T06:41:44Z | 31,716 | `6a01ebe0c81d541496589f4892793023b6d7617a92eeec2040f2d4b0b2f3f318` |
| QLever Wikidata SPARQL: person P19-P17 (batch 3, 63 items) | 2026-12-16T06:41:45Z | 15,700 | `fcedcb48f2076f1dbef8a1c52ea82a9c5c01f3af73b6aa60f93b2d94c7d1a850` |

## SPARQL attempts (QLever)

- QLever Wikidata SPARQL: company index (QID, sitelinks, label) [direct wikibase:sitelinks]: 1276 rows (HTTP 200)
- QLever Wikidata SPARQL: company P571 (batch 1, 120 items): 148 rows (HTTP 200)
- QLever Wikidata SPARQL: company P571 (batch 2, 80 items): 94 rows (HTTP 200)
- QLever Wikidata SPARQL: company P576 (batch 1, 120 items): 3 rows (HTTP 200)
- QLever Wikidata SPARQL: company P576 (batch 2, 57 items): 2 rows (HTTP 200)
- QLever Wikidata SPARQL: company P31 (batch 1, 120 items): 444 rows (HTTP 200)
- QLever Wikidata SPARQL: company P31 (batch 2, 57 items): 181 rows (HTTP 200)
- QLever Wikidata SPARQL: company P452 (batch 1, 120 items): 240 rows (HTTP 200)
- QLever Wikidata SPARQL: company P452 (batch 2, 57 items): 96 rows (HTTP 200)
- QLever Wikidata SPARQL: company P17 (batch 1, 120 items): 125 rows (HTTP 200)
- QLever Wikidata SPARQL: company P17 (batch 2, 57 items): 60 rows (HTTP 200)
- QLever Wikidata SPARQL: missing key company trace (2 QIDs): 6 rows (HTTP 200)
- QLever Wikidata SPARQL: university index (QID, sitelinks, label) [direct wikibase:sitelinks]: 512 rows (HTTP 200)
- QLever Wikidata SPARQL: university P571 (batch 1, 120 items): 132 rows (HTTP 200)
- QLever Wikidata SPARQL: university P571 (batch 2, 80 items): 84 rows (HTTP 200)
- QLever Wikidata SPARQL: university P576 (batch 1, 120 items): 0 rows (HTTP 200)
- QLever Wikidata SPARQL: university P576 (batch 2, 75 items): 1 rows (HTTP 200)
- QLever Wikidata SPARQL: university P31 (batch 1, 120 items): 390 rows (HTTP 200)
- QLever Wikidata SPARQL: university P31 (batch 2, 75 items): 204 rows (HTTP 200)
- QLever Wikidata SPARQL: university P17 (batch 1, 120 items): 129 rows (HTTP 200)
- QLever Wikidata SPARQL: university P17 (batch 2, 75 items): 75 rows (HTTP 200)
- QLever Wikidata SPARQL: missing key university trace (1 QIDs): 1 rows (HTTP 200)
- QLever Wikidata SPARQL: football club index (QID, sitelinks, label) [direct wikibase:sitelinks]: 816 rows (HTTP 200)
- QLever Wikidata SPARQL: football club P571 (batch 1, 120 items): 133 rows (HTTP 200)
- QLever Wikidata SPARQL: football club P571 (batch 2, 80 items): 83 rows (HTTP 200)
- QLever Wikidata SPARQL: football club P576 (batch 1, 120 items): 0 rows (HTTP 200)
- QLever Wikidata SPARQL: football club P576 (batch 2, 69 items): 0 rows (HTTP 200)
- QLever Wikidata SPARQL: football club STATEMENTS (batch 1, 120 items): 120 rows (HTTP 200)
- QLever Wikidata SPARQL: football club STATEMENTS (batch 2, 69 items): 69 rows (HTTP 200)
- QLever Wikidata SPARQL: football club P31 (batch 1, 120 items): 164 rows (HTTP 200)
- QLever Wikidata SPARQL: football club P31 (batch 2, 69 items): 95 rows (HTTP 200)
- QLever Wikidata SPARQL: football club P17 (batch 1, 120 items): 120 rows (HTTP 200)
- QLever Wikidata SPARQL: football club P17 (batch 2, 69 items): 69 rows (HTTP 200)
- QLever Wikidata SPARQL: missing key football club trace (1 QIDs): 1 rows (HTTP 200)
- QLever Wikidata SPARQL: person index (QID, sitelinks, label) [direct wikibase:sitelinks]: 1952 rows (HTTP 200)
- QLever Wikidata SPARQL: person P569 (batch 1, 120 items): 184 rows (HTTP 200)
- QLever Wikidata SPARQL: person P569 (batch 2, 120 items): 154 rows (HTTP 200)
- QLever Wikidata SPARQL: person P569 (batch 3, 120 items): 177 rows (HTTP 200)
- QLever Wikidata SPARQL: person STATEMENTS (batch 1, 120 items): 120 rows (HTTP 200)
- QLever Wikidata SPARQL: person STATEMENTS (batch 2, 120 items): 120 rows (HTTP 200)
- QLever Wikidata SPARQL: person STATEMENTS (batch 3, 63 items): 63 rows (HTTP 200)
- QLever Wikidata SPARQL: person P31 (batch 1, 120 items): 120 rows (HTTP 200)
- QLever Wikidata SPARQL: person P31 (batch 2, 120 items): 120 rows (HTTP 200)
- QLever Wikidata SPARQL: person P31 (batch 3, 63 items): 63 rows (HTTP 200)
- QLever Wikidata SPARQL: person P106 (batch 1, 120 items): 1154 rows (HTTP 200)
- QLever Wikidata SPARQL: person P106 (batch 2, 120 items): 917 rows (HTTP 200)
- QLever Wikidata SPARQL: person P106 (batch 3, 63 items): 460 rows (HTTP 200)
- QLever Wikidata SPARQL: person P39 (batch 1, 120 items): 323 rows (HTTP 200)
- QLever Wikidata SPARQL: person P39 (batch 2, 120 items): 243 rows (HTTP 200)
- QLever Wikidata SPARQL: person P39 (batch 3, 63 items): 149 rows (HTTP 200)
- QLever Wikidata SPARQL: person P27 (batch 1, 120 items): 206 rows (HTTP 200)
- QLever Wikidata SPARQL: person P27 (batch 2, 120 items): 191 rows (HTTP 200)
- QLever Wikidata SPARQL: person P27 (batch 3, 63 items): 108 rows (HTTP 200)
- QLever Wikidata SPARQL: person P19-P17 (batch 1, 120 items): 145 rows (HTTP 200)
- QLever Wikidata SPARQL: person P19-P17 (batch 2, 120 items): 130 rows (HTTP 200)
- QLever Wikidata SPARQL: person P19-P17 (batch 3, 63 items): 64 rows (HTTP 200)

## Categories

### companies-founded — Famous Companies: Year Founded

- Items: **120** (allowed 110–130)
- sourceNote: Founding year — Wikidata P571 (inception, exact year; preferred-rank years first, else all values within 2 years) via QLever; sector P452 and country P17 (REST Countries short names). Businesses, companies, public companies, enterprises, multinationals, conglomerates and corporations (P31 Q4830453 / Q783794 / Q891723 / Q6881511 / Q161726 / Q778575 / Q167037) with ≥ 45 sitelinks, founded 1700–2020; dissolved companies (P576), government bodies, universities, sports clubs, political parties, newspapers and other media outlets, websites and online databases, names with a year or parentheses and same-named rivals excluded. Retrieved 2026-12-16.
- drawRules: `{"allowEqual": false, "minGapAbs": 1}`
- normalSort: `asc` (asc: Oldest → Newest; desc: Newest → Oldest)
- Stage 1 index rows: 1276; distinct items: 411; stage 2 asked for the top 200 only (limit 200); exact year in range: 177; lowest kept sitelinks: 63
- Stage 2: 10 flat VALUES query(ies), no UNION (QIDs asked per property: P571 200, P576 177, P31 177, P452 177, P17 177); 4 country entries without an ISO or historical-state match kept the Wikidata label

**Key item check**

| check | result | item |
|---|---|---|
| Apple | PASS | Apple Inc. — Tech · USA — 1976 |
| Microsoft | PASS | Microsoft — Tech · USA — 1975 |
| Toyota | PASS | Toyota — Automotive · Japan — 1937 |
| Coca-Cola | PASS | The Coca-Cola Company — Consumer goods · USA — 1886 |
| Sony | PASS | Sony Group — Tech · Japan — 1946 |
| Nike | PASS | Nike — Fashion · USA — 1964 |
| Procter & Gamble | PASS | Procter & Gamble — Consumer goods · USA — 1837 |
| Siemens | PASS | Siemens — Tech · Germany — 1847 |
| Ford Motor Company | PASS | Ford Motor Company — Automotive · USA — 1903 |
| Visa Inc. | PASS | Visa Inc. — Finance · USA — 1958 |
| Alphabet Inc. | PASS | Alphabet Inc. — Tech · USA — 2015 |
| eBay | PASS | eBay — Tech · USA — 1995 |
| Nintendo | INFO | not in pool: P571 values differ by more than 2 years — Nintendo 1889 / 1947 |
| IKEA | INFO | not in pool: not in the stage-1 index: none of its P31 classes is in the class list Q4830453 / Q891723 / Q783794 / Q6881511 / Q161726 / Q778575 / Q167037 |
| LEGO | INFO | not in pool: not in the stage-1 index: none of its P31 classes is in the class list Q4830453 / Q891723 / Q783794 / Q6881511 / Q161726 / Q778575 / Q167037 |
| Samsung | INFO | not in pool: passed every check, but the pool was already full (120 items) |

**Missing key item trace**

| check | QID | label | P31 | reason |
|---|---|---|---|---|
| Nintendo | Q8093 | Nintendo | not asked (no exact year in range) | P571 values differ by more than 2 years — Nintendo 1889 / 1947 |
| IKEA | Q54078 | IKEA | brand, furniture store chain | not in the stage-1 index: none of its P31 classes is in the class list Q4830453 / Q891723 / Q783794 / Q6881511 / Q161726 / Q778575 / Q167037 |
| LEGO | Q1063455 | The Lego Group | privately held company | not in the stage-1 index: none of its P31 classes is in the class list Q4830453 / Q891723 / Q783794 / Q6881511 / Q161726 / Q778575 / Q167037 |
| Samsung | Q20718 | Samsung Electronics | business, enterprise, organization, public company | passed every check, but the pool was already full (120 items) |

**Must-be-excluded check**

| item | result |
|---|---|
| Lehman Brothers | PASS — not in pool |
| Enron | PASS — not in pool |
| Pan Am | PASS — not in pool |
| The New York Times | PASS — not in pool |
| BBC | PASS — not in pool |
| IMDb | PASS — not in pool |

**Lowest 3**

| label | sub | display | sourceRef |
|---|---|---|---|
| Guinness | Ireland | 1759 | Wikidata Q194297 P571 |
| Procter & Gamble | Consumer goods · USA | 1837 | Wikidata Q212405 P571 |
| Siemens | Tech · Germany | 1847 | Wikidata Q81230 P571 |

**Highest 3**

| label | sub | display | sourceRef |
|---|---|---|---|
| Togg | Automotive · Turkey | 2018 | Wikidata Q6039733 P571 |
| Bamboo Airways | Vietnam | 2018 | Wikidata Q51779763 P571 |
| Alphabet Inc. | Tech · USA | 2015 | Wikidata Q20800404 P571 |

**Random 6 samples**

| label | sub | display | sourceRef |
|---|---|---|---|
| Amazon | Tech · USA | 1994 | Wikidata Q3884 P571 |
| Visa Inc. | Finance · USA | 1958 | Wikidata Q328840 P571 |
| Ford Motor Company | Automotive · USA | 1903 | Wikidata Q44294 P571 |
| Unilever | Consumer goods · UK / Netherlands | 1929 | Wikidata Q157062 P571 |
| AMD | Tech · USA | 1969 | Wikidata Q128896 P571 |
| Dell Inc. | Tech · USA | 1989 | Wikidata Q30873 P571 |

**Excluded during verification (not draw-rule related)**

- Dissolved or closed (P576): 4 — Motorola, Sun Microsystems, Alexa Internet, Sony Mobile Communications
- Government body or public agency (P31): 2 — Reuters: news agency, Qantas Airways: Australian Government body
- Newspaper, magazine or media outlet (P31): 1 — Seoul Broadcasting System: radio network
- No exact year (P571, time precision ≥ 9): 3 — General Electric, Aston Martin Lagonda, Chevron Corporation
- Non-profit, international or religious organisation (P31): 1 — OpenAI: nonprofit organization
- Online database, directory or wiki, not a company (P31): 2 — IMDb: online film database, Rotten Tomatoes: online film database
- P571 values differ by more than 2 years: 14 — Nintendo 1889 / 1947, Adidas AG 1924 / 1949, Lufthansa 1926 / 1953, Walmart 1962 / 1969, VfL Wolfsburg 1945 / 2001, Škoda Auto 1895 / 1990, American Airlines 1926 / 1936, Mitsubishi 1870 / 1950, Cisco 1984 / 2021, Saudi Aramco 1932 / 1933 / 1988, Mastercard 1966 / 1979, JPMorgan Chase 1968 / 2000, WarnerMedia 1990 / 2016, Czech Airlines 1923 / 1992
- Sports club or team (P31): 3 — Juventus FC: association football club, AFC Ajax: association football club, Major League Soccer: association football league
- Website, not a company (P31): 1 — Tumblr: website
- Year outside 1700–2020: 6 — East India Company 1600, Dutch East India Company 1602, Bank of England 1694, Tata Motors Limited 2024, Anthropic 2021, Warner Bros. Discovery 2022

**Null/broken record test: PASS — 0 null or broken records**

### universities-founded — World Universities: Year Founded

- Items: **120** (allowed 100–130)
- sourceNote: Founding year — Wikidata P571 (inception, exact year; preferred-rank years first, else all values within 2 years) via QLever; country P17 (REST Countries short names). Universities (P31 Q3918 / Q875538 / Q902104 / Q15936437 / Q23002054 / Q62078547) with ≥ 40 sitelinks, founded 1000–2020; closed universities (P576), faculties, departments, schools, pure research institutes and university systems, names with a year or parentheses and same-named rivals excluded. Retrieved 2026-12-16.
- drawRules: `{"allowEqual": false, "minGapAbs": 1}`
- normalSort: `asc` (asc: Oldest → Newest; desc: Newest → Oldest)
- Stage 1 index rows: 512; distinct items: 297; stage 2 asked for the top 200 only (limit 200); exact year in range: 195; lowest kept sitelinks: 56
- Stage 2: 8 flat VALUES query(ies), no UNION (QIDs asked per property: P571 200, P576 195, P31 195, P17 195); 5 country entries without an ISO or historical-state match kept the Wikidata label

**Key item check**

| check | result | item |
|---|---|---|
| University of Oxford | PASS | University of Oxford — UK — 1096 |
| University of Bologna | PASS | University of Bologna — Italy — 1088 |
| Harvard University | PASS | Harvard University — USA — 1636 |
| Massachusetts Institute of Technology | PASS | Massachusetts Institute of Technology — USA — 1861 |
| Stanford University | PASS | Stanford University — USA — 1885 |
| University of Cambridge | PASS | University of Cambridge — UK — 1209 |
| University of Vienna | PASS | University of Vienna — Austria — 1365 |
| Johns Hopkins University | PASS | Johns Hopkins University — USA — 1876 |
| University of Amsterdam | PASS | University of Amsterdam — Netherlands — 1632 |
| Northwestern University | PASS | Northwestern University — USA — 1851 |
| University of Tokyo | INFO | not in pool: not in the stage-1 index: none of its P31 classes is in the class list Q3918 / Q875538 / Q902104 / Q15936437 / Q23002054 / Q62078547 |
| Sorbonne University | INFO | not in pool: ranked #273 in the stage-1 index; stage 2 asks only the top 200 candidates |

**Missing key item trace**

| check | QID | label | P31 | reason |
|---|---|---|---|---|
| University of Tokyo | Q7842 | University of Tokyo | national university | not in the stage-1 index: none of its P31 classes is in the class list Q3918 / Q875538 / Q902104 / Q15936437 / Q23002054 / Q62078547 |
| Sorbonne University | Q41497113 | Sorbonne University | not asked (no exact year in range) | ranked #273 in the stage-1 index; stage 2 asks only the top 200 candidates |

**Must-be-excluded check**

| item | result |
|---|---|
| University of Paris | PASS — not in pool |
| Harvard Medical School | PASS — not in pool |

**Lowest 3**

| label | sub | display | sourceRef |
|---|---|---|---|
| University of Bologna | Italy | 1088 | Wikidata Q131262 P571 |
| University of Oxford | UK | 1096 | Wikidata Q34433 P571 |
| University of Cambridge | UK | 1209 | Wikidata Q35794 P571 |

**Highest 3**

| label | sub | display | sourceRef |
|---|---|---|---|
| Paris-Saclay University | France | 2019 | Wikidata Q109409389 P571 |
| University of Pula | Croatia | 2006 | Wikidata Q633782 P571 |
| University of Versailles Saint-Quentin-en-Yvelines | France | 1991 | Wikidata Q186638 P571 |

**Random 6 samples**

| label | sub | display | sourceRef |
|---|---|---|---|
| University of Chile | Chile | 1842 | Wikidata Q232141 P571 |
| Brown University | USA | 1765 | Wikidata Q49114 P571 |
| University of Vienna | Austria | 1365 | Wikidata Q165980 P571 |
| Baku State University | Azerbaijan | 1919 | Wikidata Q1633799 P571 |
| University of Padua | Italy | 1222 | Wikidata Q193510 P571 |
| Harvard University | USA | 1636 | Wikidata Q13371 P571 |

**Excluded during verification (not draw-rule related)**

- Faculty, department or school of a university (P31): 2 — King's College London: constituent college, ESCP Business School: business school
- No exact year (P571, time precision ≥ 9): 1 — Nalanda mahavihara
- P571 values differ by more than 2 years: 3 — Federal University of Science and Innovation of Minas Gerais 1910 / 1934, Istanbul University 1453 / 1846 / 1933, University of California, Santa Barbara 1891 / 1909
- Year outside 1000–2020: 1 — University of al-Qarawiyyin 859

**Null/broken record test: PASS — 0 null or broken records**

### football-clubs-founded — Football Clubs: Year Founded

- Items: **120** (allowed 100–130)
- sourceNote: Founding year — Wikidata P571 (inception, exact year, all values within 2 years) via QLever; country P17 (REST Countries short names). Association football clubs and men's teams (P31 Q476028 / Q15944511 / Q103229495) with ≥ 40 sitelinks and ≥ 55 Wikidata statements (bot-inflated sitelinks), founded 1850–2020; national teams, women's, youth and reserve teams, dissolved clubs (P576), names with a four-digit year or parentheses and same-named rivals excluded; a preferred founding year more than 20 years after an earlier one (re-founded club) counts as a conflict. Retrieved 2026-12-16.
- drawRules: `{"allowEqual": false, "minGapAbs": 1}`
- normalSort: `asc` (asc: Oldest → Newest; desc: Newest → Oldest)
- Stage 1 index rows: 816; distinct items: 675; stage 2 asked for the top 200 only (limit 200); exact year in range: 189; lowest kept sitelinks: 68
- Stage 2: 10 flat VALUES query(ies), no UNION (QIDs asked per property: P571 200, P576 189, STATEMENTS 189, P31 189, P17 189); 4 country entries without an ISO or historical-state match kept the Wikidata label
- Statements filter (wikibase:statements ≥ 55): 189 of 189 counts received

**Key item check**

| check | result | item |
|---|---|---|
| Real Madrid Club de Fútbol | PASS | Real Madrid Club de Fútbol — Spain — 1902 |
| FC Barcelona | PASS | FC Barcelona — Spain — 1899 |
| Manchester United | PASS | Manchester United F.C. — UK — 1878 |
| Liverpool | PASS | Liverpool F.C. — UK — 1892 |
| Bayern Munich | PASS | FC Bayern Munich — Germany — 1900 |
| AC Milan | PASS | AC Milan — Italy — 1899 |
| Juventus | PASS | Juventus FC — Italy — 1897 |
| Galatasaray | PASS | Galatasaray S.K. — Turkey — 1905 |
| FC Schalke 04 | PASS | Schalke 04 — Germany — 1904 |
| Valencia CF | PASS | Valencia CF — Spain — 1919 |
| Hamburger SV | PASS | Hamburger SV — Germany — 1887 |
| Boca Juniors | INFO | not in pool: not in the stage-1 index: none of its P31 classes is in the class list Q476028 / Q15944511 / Q103229495 |
| Napoli | INFO | not in pool: P571 values differ by more than 2 years — SSC Napoli 1926 / 2004 |
| Sevilla | INFO | not in pool: P571 values differ by more than 2 years — Sevilla FC 1890 / 1905 |

**Missing key item trace**

| check | QID | label | P31 | reason |
|---|---|---|---|---|
| Boca Juniors | Q170703 | Boca Juniors | sports club | not in the stage-1 index: none of its P31 classes is in the class list Q476028 / Q15944511 / Q103229495 |
| Napoli | Q2641 | SSC Napoli | not asked (no exact year in range) | P571 values differ by more than 2 years — SSC Napoli 1926 / 2004 |
| Sevilla | Q10329 | Sevilla FC | not asked (no exact year in range) | P571 values differ by more than 2 years — Sevilla FC 1890 / 1905 |

**Must-be-excluded check**

| item | result |
|---|---|
| TSV 1860 Munich | PASS — not in pool |
| TSG 1899 Hoffenheim | PASS — not in pool |
| Brazil national football team | PASS — not in pool |
| FC Barcelona Femení | PASS — not in pool |
| DFK Dainava | PASS — not in pool |
| FK Panevėžys | PASS — not in pool |
| FC Džiugas | PASS — not in pool |
| FK Riteriai | PASS — not in pool |
| Torino FC | PASS — not in pool |

**Lowest 3**

| label | sub | display | sourceRef |
|---|---|---|---|
| Stoke City F.C. | UK | 1863 | Wikidata Q18736 P571 |
| Nottingham Forest F.C. | UK | 1865 | Wikidata Q19490 P571 |
| Reading F.C. | UK | 1871 | Wikidata Q18729 P571 |

**Highest 3**

| label | sub | display | sourceRef |
|---|---|---|---|
| RB Leipzig | Germany | 2009 | Wikidata Q702455 P571 |
| Paris Saint-Germain FC | France | 1970 | Wikidata Q483020 P571 |
| 1. FC Union Berlin | Germany | 1966 | Wikidata Q141971 P571 |

**Random 6 samples**

| label | sub | display | sourceRef |
|---|---|---|---|
| Hamburger SV | Germany | 1887 | Wikidata Q51974 P571 |
| Norwich City F.C. | UK | 1902 | Wikidata Q18721 P571 |
| Borussia Mönchengladbach | Germany | 1900 | Wikidata Q101959 P571 |
| Leeds United F.C. | UK | 1919 | Wikidata Q1128631 P571 |
| Brentford F.C. | UK | 1889 | Wikidata Q19571 P571 |
| Club Brugge K.V. | Belgium | 1891 | Wikidata Q190916 P571 |

**Excluded during verification (not draw-rule related)**

- Few Wikidata statements (< 55): sitelinks inflated by bot-made articles: 16 — Coritiba F.C. 35, Club Social y Deportivo Colo-Colo 43, Persepolis F.C. 35, FK Žalgiris 51, FK Kauno Žalgiris 29, FK Panevėžys 26, FK Sūduva 37, FK Riteriai 34, FK Banga Gargždai 21, FC Augsburg 44, FC Hegelmann 22, DFK Dainava 28, FA Šiauliai 20, FC Džiugas 18, GNK Dinamo Zagreb 53, FK Jonava 25
- Name contains a four-digit year (would give the answer away): 3 — Bologna F.C. 1909, Parma Calcio 1913, TSG 1899 Hoffenheim
- P571 values differ by more than 2 years: 10 — SSC Napoli 1926 / 2004, Palermo F.C. 1900 / 1920 / 1928 / 1941 / 1987 / 2019, ACF Fiorentina 1926 / 2002, Atalanta BC 1907 / 1920, Sevilla FC 1890 / 1905, VfL Wolfsburg 1945 / 2001, US Sassuolo Calcio 1920 / 1974, Hellas Verona FC 1903 / 1991, Levante UD 1909 / 1939, Sociedad Deportiva Compostela 1928 / 1962
- Preferred P571 more than 20 years after an earlier exact year (re-founded; conflict): 1 — Torino FC 1906 / 2005

**Null/broken record test: PASS — 0 null or broken records**

### famous-people-born — Famous People: Birth Year

- Items: **125** (allowed 120–130)
- sourceNote: Birth year — Wikidata P569 (date of birth, exact year, all values within 1 year) via QLever; occupation P106 and country of citizenship P27 (historical states mapped to today's country; else country of the place of birth P19/P17; REST Countries short names). Humans (P31 Q5) with ≥ 110 sitelinks and ≥ 75 Wikidata statements, born 1400–1995, whose occupations are in science, arts, literature, music, philosophy, sport, exploration, film, business or history; heads of state or government (P39), monarchs, dictators, revolutionaries, religious figures, mainly political or military figures, fictional or legendary figures, same-named rivals and documented sitelink anomalies excluded. Retrieved 2026-12-16.
- drawRules: `{"allowEqual": false, "minGapAbs": 1}`
- normalSort: `asc` (asc: Oldest → Newest; desc: Newest → Oldest)
- Stage 1 index rows: 1952; distinct items: 1103; stage 2 asked for the top 360 only (limit 360); exact year in range: 303; lowest kept sitelinks: 181
- Stage 2: 21 flat VALUES query(ies), no UNION (QIDs asked per property: P569 360, STATEMENTS 303, P31 303, P106 303, P39 303, P27 303, P19-P17 303); 75 country entries without an ISO or historical-state match kept the Wikidata label
- Statements filter (wikibase:statements ≥ 75): 303 of 303 counts received

**Key item check**

| check | result | item |
|---|---|---|
| Leonardo da Vinci | PASS | Leonardo da Vinci — Polymath · Italy — 1452 |
| Albert Einstein | PASS | Albert Einstein — Physicist · Germany — 1879 |
| Isaac Newton | PASS | Isaac Newton — Mathematician · UK — 1643 |
| William Shakespeare | PASS | William Shakespeare — Playwright · UK — 1564 |
| Marie Curie | PASS | Marie Curie — Physicist · France — 1867 |
| Wolfgang Amadeus Mozart | PASS | Wolfgang Amadeus Mozart — Composer · Austria — 1756 |
| Nikola Tesla | PASS | Nikola Tesla — Physicist · USA / Hungary — 1856 |
| Lionel Messi | PASS | Lionel Messi — Footballer · Argentina — 1987 |
| Immanuel Kant | PASS | Immanuel Kant — Philosopher · Germany — 1724 |
| Nicolaus Copernicus | PASS | Nicolaus Copernicus — Physicist · Poland — 1473 |
| Alan Turing | PASS | Alan Turing — Computer scientist · UK — 1912 |
| Victor Hugo | PASS | Victor Hugo — Writer · France — 1802 |
| Yuri Gagarin | PASS | Yuri Gagarin — Astronaut · Russia — 1934 |
| Niccolò Machiavelli | PASS | Niccolò Machiavelli — Philosopher · Italy — 1469 |
| Taylor Swift | PASS | Taylor Swift — Singer · USA — 1989 |
| Franz Kafka | PASS | Franz Kafka — Writer · Czechia — 1883 |
| Friedrich Nietzsche | PASS | Friedrich Nietzsche — Philosopher · Germany — 1844 |
| René Descartes | PASS | René Descartes — Philosopher · France — 1596 |
| Gottfried Wilhelm Leibniz | PASS | Gottfried Wilhelm Leibniz — Philosopher · Germany — 1646 |

**Must-be-excluded check**

| item | result |
|---|---|
| Adolf Hitler | PASS — not in pool |
| Joseph Stalin | PASS — not in pool |
| Napoleon | PASS — not in pool |
| Jesus | PASS — not in pool |
| Muhammad | PASS — not in pool |
| Elizabeth II | PASS — not in pool |
| Sherlock Holmes | PASS — not in pool |
| Corbin Bleu | PASS — not in pool |

**Lowest 3**

| label | sub | display | sourceRef |
|---|---|---|---|
| Johannes Gutenberg | Inventor · Germany | 1400 | Wikidata Q8958 P569 |
| Christopher Columbus | Explorer · Italy | 1451 | Wikidata Q7322 P569 |
| Leonardo da Vinci | Polymath · Italy | 1452 | Wikidata Q762 P569 |

**Highest 3**

| label | sub | display | sourceRef |
|---|---|---|---|
| Justin Bieber | Singer · Canada | 1994 | Wikidata Q34086 P569 |
| Taylor Swift | Singer · USA | 1989 | Wikidata Q26876 P569 |
| Lionel Messi | Footballer · Argentina | 1987 | Wikidata Q615 P569 |

**Random 6 samples**

| label | sub | display | sourceRef |
|---|---|---|---|
| René Descartes | Philosopher · France | 1596 | Wikidata Q9191 P569 |
| Franz Kafka | Writer · Czechia | 1883 | Wikidata Q905 P569 |
| Victor Hugo | Writer · France | 1802 | Wikidata Q535 P569 |
| Gottfried Wilhelm Leibniz | Philosopher · Germany | 1646 | Wikidata Q9047 P569 |
| Albert Camus | Footballer · France | 1913 | Wikidata Q34670 P569 |
| Friedrich Nietzsche | Philosopher · Germany | 1844 | Wikidata Q9358 P569 |

**Excluded during verification (not draw-rule related)**

- Documented exception: Famous Wikipedia cross-wiki translation anomaly (artificially inflated sitelinks): 1 — Corbin Bleu Q4617
- Few Wikidata statements (< 75): sitelinks inflated by bot-made articles: 1 — Sung Jae-gi 29
- Head of state or government (P39): 37 — Barack Obama: President of the United States, Donald Trump: President of the United States, Adolf Hitler: president of Germany, Vladimir Putin: President of Russia, Ronald Reagan: President of the United States, Nelson Mandela: President of South Africa, Abraham Lincoln: President of the United States, George W. Bush: President of the United States, Joe Biden: President of the United States, Winston Churchill: Prime Minister of the United Kingdom, John F. Kennedy: President of the United States, Franklin Delano Roosevelt: Governor-General of the Philippines, Bill Clinton: President of the United States, Thomas Jefferson: President of the United States, Charles de Gaulle: President of the French Republic, Angela Merkel: Federal Chancellor of Germany, François Hollande: President of the French Republic, Volodymyr Zelenskyy: President of Ukraine, Margaret Thatcher: Prime Minister of the United Kingdom, Emmanuel Macron: President of the French Republic, Mikhail Gorbachev: General Secretary of the Communist Party of the Soviet Union, Benito Mussolini: Prime Minister of the Kingdom of Italy, Jimmy Carter: President of the United States, Harry S. Truman: Governor-General of the Philippines, George H. W. Bush: President of the United States, … (+12 more)
- Mainly a political, military or religious figure (P106): 4 — Otto von Bismarck: diplomat, military officer, politician, Benjamin Franklin: diplomat, politician, Kamala Harris: lawyer, politician, James Cook: naval officer
- Monarch, dictator or revolutionary (P106): 16 — Karl Marx: revolutionary, Vladimir Lenin: revolutionary, Napoleon: emperor, Mahatma Gandhi: revolutionary, Joseph Stalin: revolutionary, George Washington: revolutionary, Mustafa Kemal Atatürk: revolutionary, Mao Zedong: revolutionary, Che Guevara: revolutionary, Fidel Castro: dictator, Friedrich Engels: revolutionary, Rosa Luxemburg: revolutionary, Elizabeth I of England: queen, Naruhito: monarch, Leon Trotsky: revolutionary, Louis XIV of France: monarch
- Monarch, pope or saint (title or regnal number in the name): 6 — Elizabeth II, Pope Francis, John Paul II, Benedict XVI, Charles III, Leo XIV
- No exact year (P569, time precision ≥ 9): 2 — Kalidasa, Seneca
- No occupation in science, arts, literature, music, philosophy, sport, exploration, film, business or history (P106): 1 — Hillary Clinton: autobiographer, diplomat, film producer
- P569 values differ by more than 1 year: 15 — Jesus Christ -7 / -2, Plato -429 / -427, Julius Caesar -102 / -100, The Buddha -623 / -563, Archimedes -287 / -286 / -285, Laozi -604 / -571, Pythagoras -582 / -580 / -575 / -572 / -571 / -570, Charlemagne 742 / 747 / 748, Vasco da Gama 1460 / 1469, Kim Jong-un 1982 / 1983 / 1984, Abu Nuwas 756 / 762, Murasaki Shikibu 970 / 972 / 973 / 974 / 975 / 978, Plutarch 45 / 46 / 47 / 50, Thales -640 / -639 / -634 / -630 / -625 / -624 / -620, Euripides -485 / -484 / -481 / -480
- Religious figure: prophet, saint or clergy (P106): 4 — Martin Luther: Catholic priest, Martin Luther King Jr.: cleric, Mother Teresa: Christian nun, Joan of Arc: religious leader
- Year outside 1400–1995: 40 — Aristotle -384, Confucius -551, Muhammad 571, Socrates -470, Dante Alighieri 1265, Alexander the Great -356, Augustus -63, Virgil -70, Augustine of Hippo 354, Sophocles -496, Marco Polo 1254, Genghis Khan 1162, Thomas Aquinas 1225, Ovid -43, Cicero -107, Euclid -323, Qin Shi Huang -259, Herodotus -484, Li Bai 701, Paul the Apostle 5, Avicenna 980, Geoffrey Chaucer 1343, Ashoka -304, Marcus Aurelius 121, Hippocrates -460, … (+15 more)

**Null/broken record test: PASS — 0 null or broken records**
