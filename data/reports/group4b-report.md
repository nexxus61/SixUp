# SixUp — Group 4B (Places and Music: Stadiums, Bridges, Islands, Bands) Verification Report

- Status: **PASSED with warnings**
- Generated (UTC): 2026-12-16T07:02:51Z
- Generator: scripts/fetch_group4b_places_music.py v1.1.0
- Pool rule: no item is removed for small gaps or equal values; the game engine applies `drawRules` when drawing cards.
- Years: only Wikidata time precision ≥ 9 (exact year). Measurements: units converted in Python (metres, km²); unknown units excluded.
- QLever: light stage-1 index per category; stage 2 for the top ≤ 200 candidates only, one flat VALUES query per property (≤ 120 QIDs, no UNION).

## Warnings

- stadiums-capacity check: 'San Siro' is not in the pool (not in the stage-1 index: none of its P31 classes is in the class list Q483110 / Q1154710 / Q4728370 / Q37985280 / Q124302244 / Q12983197 / Q37025296 / Q11573504 … (25 classes))
- islands-area check: 'Sicily' is not in the pool (not in the stage-1 index (no QID configured for a trace query))
- islands-area check: 'Cyprus' is not in the pool (passed every check, but the pool was already full (120 items))

## Summary

| category | items | allowed | drawRules | null/broken |
|---|---|---|---|---|
| stadiums-capacity | 110 | 100–120 | `{"allowEqual": false, "minGapPct": 5}` | 0 (PASS) |
| bridges-length | 100 | 90–110 | `{"allowEqual": false, "minGapPct": 5}` | 0 (PASS) |
| islands-area | 120 | 100–130 | `{"allowEqual": false, "minGapPct": 10}` | 0 (PASS) |
| bands-formed | 120 | 110–130 | `{"allowEqual": false, "minGapAbs": 1}` | 0 (PASS) |

## Raw source digests (data/raw/ is not committed)

| source | retrieved (UTC) | bytes | SHA-256 |
|---|---|---|---|
| REST Countries v3.1 source file (official GitLab repository) | 2026-12-16T07:02:51Z | 1,475,287 | `8209daa9fd26e842e84992739dfbfb272566b60357a6ee760955bb4e9f2cc18e` |
| QLever Wikidata SPARQL: subclasses of Q483110 (stadium, stage 0) | 2026-12-16T07:02:52Z | 3,955 | `f3ec98768a4e2c22c1f45264fbe7a642d6270c9d4e8adfca806adb1bd96a3095` |
| QLever Wikidata SPARQL: stadium index (QID, sitelinks, label) [direct wikibase:sitelinks] | 2026-12-16T07:02:52Z | 79,991 | `3a9e5f991590ac212b3ec9b484e3019275f9f1c4ce92e2c5b8e387303ad57264` |
| QLever Wikidata SPARQL: stadium P1083 (batch 1, 120 items) | 2026-12-16T07:02:53Z | 61,558 | `836a67022ee48d2ebc13e8146248160641162f9bbc49c95b93500c55921248fd` |
| QLever Wikidata SPARQL: stadium P1083 (batch 2, 80 items) | 2026-12-16T07:02:54Z | 36,807 | `5cd346147aad47bd8df5c20b6bb49d8d870aae6bbbe042decc866aba4e040e21` |
| QLever Wikidata SPARQL: stadium P576 (batch 1, 120 items) | 2026-12-16T07:02:54Z | 488 | `cdb8b1ddcd1b50d75c6bb850f049c4a1fd999d5cb1d565fc69d782257b444523` |
| QLever Wikidata SPARQL: stadium P576 (batch 2, 59 items) | 2026-12-16T07:02:54Z | 304 | `71789d9f344e433a28910ace6801be3807431d0acfb5436a68c1c50aee823caa` |
| QLever Wikidata SPARQL: stadium P5817 (batch 1, 120 items) | 2026-12-16T07:02:55Z | 583 | `9910ded24be23e18e3758f61ea7e1a21599ba071b8c0fb2f02f3a823d84db7d1` |
| QLever Wikidata SPARQL: stadium P5817 (batch 2, 59 items) | 2026-12-16T07:02:55Z | 560 | `55d9942ec6411bd45408fbc8054aa7fda3a0604586065b585e27da86be37f386` |
| QLever Wikidata SPARQL: stadium P31 (batch 1, 120 items) | 2026-12-16T07:02:56Z | 44,639 | `4203ac88ddef72a71fda9767fb57b9b37b2a3138fa0dbca735563c37d7325528` |
| QLever Wikidata SPARQL: stadium P31 (batch 2, 59 items) | 2026-12-16T07:02:57Z | 21,522 | `b457ec3000e29610ee723b1331fbc9a0030b4fc06f70dfb5e0e263b8b0a92175` |
| QLever Wikidata SPARQL: stadium P17 (batch 1, 120 items) | 2026-12-16T07:02:57Z | 29,456 | `93a9669be295a432d03a7cc7a676009d2b22b3ae86b59bd97a779ecb60c70479` |
| QLever Wikidata SPARQL: stadium P17 (batch 2, 59 items) | 2026-12-16T07:02:58Z | 14,534 | `3daa8b35381c07ae138eefa9a7f2588a947e19f1b64f07731b6c9abdab042619` |
| QLever Wikidata SPARQL: missing key stadium trace (1 QIDs) | 2026-12-16T07:02:59Z | 912 | `b94f1945b9246eb52eded5bf34839420a5b7893c9c4a169d1aa3616bbe5cee0e` |
| QLever Wikidata SPARQL: subclasses of Q12280 (bridge, stage 0) | 2026-12-16T07:02:59Z | 21,340 | `c6cfcf502864696b226cdb1181a258813802ffba72f005e10e1349eeb29e1238` |
| QLever Wikidata SPARQL: bridge index (QID, sitelinks, label) [direct wikibase:sitelinks] | 2026-12-16T07:03:01Z | 195,754 | `a071b83285b4d758719508188020b2067dfc339296753ec7489d95122bb1d945` |
| QLever Wikidata SPARQL: bridge P2043 (batch 1, 120 items) | 2026-12-16T07:03:01Z | 51,380 | `1bd2f2b4a8af03912878b3f60d2c46c858f0c9cb995db5073ad66ab8f7f4db61` |
| QLever Wikidata SPARQL: bridge P2043 (batch 2, 80 items) | 2026-12-16T07:03:02Z | 32,185 | `416155e2b8f2f061f7adc8fe7a5a2e1c2df1e686e963d027918dd07c2a27a3d6` |
| QLever Wikidata SPARQL: bridge P576 (batch 1, 120 items) | 2026-12-16T07:03:02Z | 674 | `cd66685ba7d655a2f405f071abe755e5c1ef939d74d457a586fd38dfacf86584` |
| QLever Wikidata SPARQL: bridge P576 (batch 2, 45 items) | 2026-12-16T07:03:03Z | 121 | `dc32783dde20447ff0e289e246c331f748de9bddbc3b2f525003575998efcbe7` |
| QLever Wikidata SPARQL: bridge P5817 (batch 1, 120 items) | 2026-12-16T07:03:03Z | 1,202 | `7a4c3ec85de1291fe1fa958e41bb1d7168d1a7d45357d57a50d4cfd05413dfdb` |
| QLever Wikidata SPARQL: bridge P5817 (batch 2, 45 items) | 2026-12-16T07:03:03Z | 766 | `0ca153ae216c8e355a545fb65d21f8a82c9b29f8c8ddd1c6352374aee2e8eea1` |
| QLever Wikidata SPARQL: bridge P31 (batch 1, 120 items) | 2026-12-16T07:03:04Z | 93,668 | `02674ce56bda49e520c778553d5c9f85027c0dd09f7883c5ee9078dcc42d3cb3` |
| QLever Wikidata SPARQL: bridge P31 (batch 2, 45 items) | 2026-12-16T07:03:04Z | 25,433 | `90d9fa7ed8201078366a83c548e76ed13baa62bbd7813f06de6d5997fe228e67` |
| QLever Wikidata SPARQL: bridge P17 (batch 1, 120 items) | 2026-12-16T07:03:05Z | 32,354 | `91bb834de88eebb0b3d830d473ce67a8f08dc21c72006f0c32d101a982858c51` |
| QLever Wikidata SPARQL: bridge P17 (batch 2, 45 items) | 2026-12-16T07:03:06Z | 11,640 | `b0de23e935d7b8d0b61360e96f97fa88b3d1ebf1656e0f21c4015312fb6c67f9` |
| QLever Wikidata SPARQL: subclasses of Q23442 (island, stage 0) | 2026-12-16T07:03:08Z | 6,445 | `d61fab4b1874e0f6564a2870471aeea305658d7ac851d5a5afaf238eaab1d81f` |
| QLever Wikidata SPARQL: island index (QID, sitelinks, label) [direct wikibase:sitelinks] | 2026-12-16T07:03:09Z | 86,789 | `a7acbb893e8617c1a43cc43fbb1032fe0828c456e4ce0539fd5a7be6b8801612` |
| QLever Wikidata SPARQL: island P2046 (batch 1, 120 items) | 2026-12-16T07:03:09Z | 60,358 | `2d772b86c42768d4d9926de23a851d68049a5c9b1162777a9eb971d127c34b48` |
| QLever Wikidata SPARQL: island P2046 (batch 2, 80 items) | 2026-12-16T07:03:10Z | 41,607 | `1ab626a3785653e81f4d2a404e3b24ad2528514515dcd11447c824172aa4c776` |
| QLever Wikidata SPARQL: island P31 (batch 1, 120 items) | 2026-12-16T07:03:12Z | 40,021 | `bcaf8afe81c3f8061ae3f8acbd05d53122fae99af447897d6a58d60676b4556a` |
| QLever Wikidata SPARQL: island P31 (batch 2, 52 items) | 2026-12-16T07:03:13Z | 18,781 | `72f1f8035b161daba381e26f534576cfcaa4e08913cdd2787f4374756ab01e0b` |
| QLever Wikidata SPARQL: island P17 (batch 1, 120 items) | 2026-12-16T07:03:13Z | 30,679 | `bec889888793dce72da509ad646f2557b9cb94c9705f2a8831401eeb36eeb869` |
| QLever Wikidata SPARQL: island P17 (batch 2, 52 items) | 2026-12-16T07:03:14Z | 13,486 | `9bd7b0eb7a5541372c336c7720310a23a498df44ead9e94be3369f3e6055983a` |
| QLever Wikidata SPARQL: missing key island trace (1 QIDs) | 2026-12-16T07:03:17Z | 2,424 | `f237ba86f6046413daaa9f7cdbe0c34748db89b551da1b100346c5b1d376f99b` |
| QLever Wikidata SPARQL: band index (QID, sitelinks, label) [direct wikibase:sitelinks] | 2026-12-16T07:03:18Z | 84,496 | `967a5ad9c4454f2c54489a95b78fa4bd0b333199f9a460b52af11563e4cb797d` |
| QLever Wikidata SPARQL: band P571 (batch 1, 120 items) | 2026-12-16T07:03:18Z | 56,950 | `d404eb4654364506643aef2f8722cb0056a2ac81baace0dbd2d0a61e605b2905` |
| QLever Wikidata SPARQL: band P571 (batch 2, 69 items) | 2026-12-16T07:03:19Z | 31,549 | `35e4cb485d805f72d0290001ca12fd5eb3127ab7d77db33d42c5900f403ec779` |
| QLever Wikidata SPARQL: band P31 (batch 1, 120 items) | 2026-12-16T07:03:20Z | 29,622 | `47749f93edd85e20e42ce95b3bf2f08c209d0a544f9d4aa7c9777ebce6730fde` |
| QLever Wikidata SPARQL: band P31 (batch 2, 63 items) | 2026-12-16T07:03:20Z | 15,658 | `55e6fea93aec47be4ea8e07ab2c573f97a8234f409eafe68b3769e18f76b132c` |
| QLever Wikidata SPARQL: band P136 (batch 1, 120 items) | 2026-12-16T07:03:22Z | 114,770 | `4a53806eab9ae54b7df13b6d54266273c5d4d9d251987a7231f35cef07f41630` |
| QLever Wikidata SPARQL: band P136 (batch 2, 63 items) | 2026-12-16T07:03:23Z | 50,894 | `6cd199fb89f4ac98ac3c2cc2b2d01d7ef1b0f7397ae44850de8d09dd302509a9` |
| QLever Wikidata SPARQL: band P495 (batch 1, 120 items) | 2026-12-16T07:03:23Z | 30,417 | `90292d6249f50f1fe991ff845a1829234b34d5325c783dea57d28bca20f02639` |
| QLever Wikidata SPARQL: band P495 (batch 2, 63 items) | 2026-12-16T07:03:24Z | 15,573 | `b40eb572224bc5c4bc5501615254173220ce8546079cc51c805dd5e955a2f76d` |
| QLever Wikidata SPARQL: P571 statement dump (1 items) | 2026-12-16T07:03:26Z | 591 | `20466374adf325be68791cc77d3954e352aa090497dd4485d8ceb3fefa6ea7c6` |

## SPARQL attempts (QLever)

- QLever Wikidata SPARQL: subclasses of Q483110 (stadium, stage 0): 26 rows (HTTP 200)
- QLever Wikidata SPARQL: stadium index (QID, sitelinks, label) [direct wikibase:sitelinks]: 345 rows (HTTP 200)
- QLever Wikidata SPARQL: stadium P1083 (batch 1, 120 items): 144 rows (HTTP 200)
- QLever Wikidata SPARQL: stadium P1083 (batch 2, 80 items): 86 rows (HTTP 200)
- QLever Wikidata SPARQL: stadium P576 (batch 1, 120 items): 2 rows (HTTP 200)
- QLever Wikidata SPARQL: stadium P576 (batch 2, 59 items): 1 rows (HTTP 200)
- QLever Wikidata SPARQL: stadium P5817 (batch 1, 120 items): 2 rows (HTTP 200)
- QLever Wikidata SPARQL: stadium P5817 (batch 2, 59 items): 2 rows (HTTP 200)
- QLever Wikidata SPARQL: stadium P31 (batch 1, 120 items): 204 rows (HTTP 200)
- QLever Wikidata SPARQL: stadium P31 (batch 2, 59 items): 97 rows (HTTP 200)
- QLever Wikidata SPARQL: stadium P17 (batch 1, 120 items): 120 rows (HTTP 200)
- QLever Wikidata SPARQL: stadium P17 (batch 2, 59 items): 59 rows (HTTP 200)
- QLever Wikidata SPARQL: missing key stadium trace (1 QIDs): 2 rows (HTTP 200)
- QLever Wikidata SPARQL: subclasses of Q12280 (bridge, stage 0): 145 rows (HTTP 200)
- QLever Wikidata SPARQL: bridge index (QID, sitelinks, label) [direct wikibase:sitelinks]: 842 rows (HTTP 200)
- QLever Wikidata SPARQL: bridge P2043 (batch 1, 120 items): 120 rows (HTTP 200)
- QLever Wikidata SPARQL: bridge P2043 (batch 2, 80 items): 75 rows (HTTP 200)
- QLever Wikidata SPARQL: bridge P576 (batch 1, 120 items): 3 rows (HTTP 200)
- QLever Wikidata SPARQL: bridge P576 (batch 2, 45 items): 0 rows (HTTP 200)
- QLever Wikidata SPARQL: bridge P5817 (batch 1, 120 items): 5 rows (HTTP 200)
- QLever Wikidata SPARQL: bridge P5817 (batch 2, 45 items): 3 rows (HTTP 200)
- QLever Wikidata SPARQL: bridge P31 (batch 1, 120 items): 434 rows (HTTP 200)
- QLever Wikidata SPARQL: bridge P31 (batch 2, 45 items): 118 rows (HTTP 200)
- QLever Wikidata SPARQL: bridge P17 (batch 1, 120 items): 131 rows (HTTP 200)
- QLever Wikidata SPARQL: bridge P17 (batch 2, 45 items): 47 rows (HTTP 200)
- QLever Wikidata SPARQL: subclasses of Q23442 (island, stage 0): 44 rows (HTTP 200)
- QLever Wikidata SPARQL: island index (QID, sitelinks, label) [direct wikibase:sitelinks]: 387 rows (HTTP 200)
- QLever Wikidata SPARQL: island P2046 (batch 1, 120 items): 141 rows (HTTP 200)
- QLever Wikidata SPARQL: island P2046 (batch 2, 80 items): 97 rows (HTTP 200)
- QLever Wikidata SPARQL: island P31 (batch 1, 120 items): 189 rows (HTTP 200)
- QLever Wikidata SPARQL: island P31 (batch 2, 52 items): 88 rows (HTTP 200)
- QLever Wikidata SPARQL: island P17 (batch 1, 120 items): 126 rows (HTTP 200)
- QLever Wikidata SPARQL: island P17 (batch 2, 52 items): 55 rows (HTTP 200)
- QLever Wikidata SPARQL: missing key island trace (1 QIDs): 6 rows (HTTP 200)
- QLever Wikidata SPARQL: band index (QID, sitelinks, label) [direct wikibase:sitelinks]: 375 rows (HTTP 200)
- QLever Wikidata SPARQL: band P571 (batch 1, 120 items): 125 rows (HTTP 200)
- QLever Wikidata SPARQL: band P571 (batch 2, 69 items): 69 rows (HTTP 200)
- QLever Wikidata SPARQL: band P31 (batch 1, 120 items): 139 rows (HTTP 200)
- QLever Wikidata SPARQL: band P31 (batch 2, 63 items): 73 rows (HTTP 200)
- QLever Wikidata SPARQL: band P136 (batch 1, 120 items): 544 rows (HTTP 200)
- QLever Wikidata SPARQL: band P136 (batch 2, 63 items): 240 rows (HTTP 200)
- QLever Wikidata SPARQL: band P495 (batch 1, 120 items): 123 rows (HTTP 200)
- QLever Wikidata SPARQL: band P495 (batch 2, 63 items): 63 rows (HTTP 200)
- QLever Wikidata SPARQL: P571 statement dump (1 items): 1 rows (HTTP 200)

## Categories

### stadiums-capacity — World Stadiums: Seating Capacity

- Items: **110** (allowed 100–120)
- sourceNote: Seating capacity — Wikidata P1083 (maximum capacity; preferred-rank values first, else all values within max(5%, 2,000 seats)) via QLever; country P17 (REST Countries short names). Stadiums and football stadiums (P31 Q483110 / Q1154710 and the direct subclasses of Q483110, without arenas, indoor venues, racecourses, velodromes and pools) with ≥ 35 sitelinks and 25,000–160,000 seats; demolished, closed or unfinished stadiums (P576, P5817), generic names such as Olympic Stadium or National Stadium, names with parentheses and same-named rivals excluded. Retrieved 2026-12-16.
- drawRules: `{"allowEqual": false, "minGapPct": 5}`
- normalSort: `asc` (asc: Smallest → Largest; desc: Largest → Smallest)
- Stage 1 index rows: 345; distinct items: 232; stage 2 asked for the top 200 only (limit 200); valid P1083 in range: 179; lowest kept sitelinks: 44
- Stage 2: 10 flat VALUES query(ies), no UNION (QIDs asked per property: P1083 200, P576 179, P5817 179, P31 179, P17 179); 2 country entries without an ISO or historical-state match kept the Wikidata label
- Stage 0: 24 direct subclass(es) of Q483110 added to the 2 base class(es) (all-seater stadium Q4728370, American football venue Q37985280, ancient stadium Q124302244, association football venue Q1154710, athlectic stadium Q12983197, athletics stadium Q37025296, ball game venue Q11573504, baseball venue Q595452, basketball venue Q81670826, boules pitch Q626687, bullring Q1193438, domed stadium Q625797 …); 2 dropped (Makerere University Arena Q134469466, velodrome Q830528)

**Key item check**

| check | result | item |
|---|---|---|
| Wembley Stadium | PASS | Wembley Stadium — UK — 90,000 seats |
| Maracanã | PASS | Maracanã Stadium — Brazil — 78,838 seats |
| Santiago Bernabéu | PASS | Bernabéu — Spain — 83,186 seats |
| Old Trafford | PASS | Old Trafford — UK — 75,731 seats |
| San Siro | FAIL | not in pool: not in the stage-1 index: none of its P31 classes is in the class list Q483110 / Q1154710 / Q4728370 / Q37985280 / Q124302244 / Q12983197 / Q37025296 / Q11573504 … (25 classes) |
| Allianz Arena | PASS | Allianz Arena — Germany — 75,024 seats |
| Camp Nou | PASS | Camp Nou — Spain — 105,000 seats |

**Missing key item trace**

| check | QID | label | P31 | reason |
|---|---|---|---|---|
| San Siro | Q133566 | Giuseppe Meazza Stadium | Olympic stadium, multi-purpose stadium | not in the stage-1 index: none of its P31 classes is in the class list Q483110 / Q1154710 / Q4728370 / Q37985280 / Q124302244 / Q12983197 / Q37025296 / Q11573504 … (25 classes) |

**Must-be-excluded check**

| item | result |
|---|---|
| Olympic Stadium | PASS — not in pool |
| National Stadium | PASS — not in pool |
| Olympiastadion | PASS — not in pool |

**Lowest 3**

| label | sub | display | sourceRef |
|---|---|---|---|
| Craven Cottage | UK | 25,700 seats | Wikidata Q318043 P1083 |
| Selhurst Park | UK | 26,255 seats | Wikidata Q1066373 P1083 |
| The Hawthorns | UK | 26,445 seats | Wikidata Q31678 P1083 |

**Highest 3**

| label | sub | display | sourceRef |
|---|---|---|---|
| Estadio Azteca | Mexico | 115,000 seats | Wikidata Q320454 P1083 |
| Camp Nou | Spain | 105,000 seats | Wikidata Q159848 P1083 |
| Melbourne Cricket Ground | Australia | 100,024 seats | Wikidata Q330136 P1083 |

**Random 6 samples**

| label | sub | display | sourceRef |
|---|---|---|---|
| Reliant Stadium | USA | 71,054 seats | Wikidata Q1058864 P1083 |
| Arena Pantaloneta | Brazil | 42,968 seats | Wikidata Q641448 P1083 |
| Ellis Park Stadium | South Africa | 62,567 seats | Wikidata Q182081 P1083 |
| Ramón Sánchez Pizjuán Stadium | Spain | 43,751 seats | Wikidata Q275429 P1083 |
| Astana Arena | Kazakhstan | 30,000 seats | Wikidata Q746559 P1083 |
| The Hawthorns | UK | 26,445 seats | Wikidata Q31678 P1083 |

**Excluded during verification (not draw-rule related)**

- Demolished, closed or under construction (P5817): 1 — Donbass Arena: temporarily closed
- Demolished, dissolved or closed (P576): 2 — White Hart Lane, Arsenal Stadium
- Generic stadium name (Olympic Stadium, National Stadium, Olympiastadion): 1 — Stadio Olimpico
- P1083 values differ by more than max(5%, 2,000 seats): 6 — Gazprom Arena 67,800 / 68,134 / 80,000, Volksparkstadion 51,500 / 57,000, AT&T Stadium 90,000 / 105,000, Merkur Spiel-Arena 9,917 / 51,500 / 54,600 / 66,500, Panathenaic Stadium 45,000 / 50,000 / 68,000 / 80,000, Al Janoub Stadium 20,000 / 40,000
- Same name as another stadium with ≥ 40% of its sitelinks (ambiguous; both excluded): 3 — Red Bull Arena Q210466, San Mamés Stadium Q182864, Red Bull Arena Q206135
- Value outside 25,000–160,000 seats: 15 — BMO Field 21,566, Turf Moor 22,546, Liberty Stadium 20,750, Stade Louis II 18,523, A. Le Coq Arena 14,336, Estadio de la Cerámica 24,891, Yves du Manoir Stadium 14,000, Dean Court 12,000, Stockholm Olympic Stadium 14,500, United Center 23,500, Stadio Atleti Azzurri d'Italia 24,950, Vicarage Road 22,000, The O2 Arena 20,000, Tivoli Stadion Tirol 17,400, Lotto Park 21,500

**Null/broken record test: PASS — 0 null or broken records**

### bridges-length — Famous Bridges: Total Length

- Items: **100** (allowed 90–110)
- sourceNote: Total length — Wikidata P2043 (length, converted to metres; preferred-rank values first, else all values within max(5%, 20 m)) via QLever; country P17 (REST Countries short names, at most two). Bridges, suspension, cable-stayed and arch bridges and viaducts (P31 Q12280 / Q12570 / Q158555 / Q158438 / Q181348 and the direct subclasses of Q12280, without aqueducts, canals and waterways) with ≥ 15 sitelinks and 100–200,000 m; aqueducts, demolished or unfinished bridges (P576, P5817), names with parentheses and same-named rivals excluded. Retrieved 2026-12-16.
- drawRules: `{"allowEqual": false, "minGapPct": 5}`
- normalSort: `asc` (asc: Shortest → Longest; desc: Longest → Shortest)
- Stage 1 index rows: 842; distinct items: 393; stage 2 asked for the top 200 only (limit 200); valid P2043 in range: 165; lowest kept sitelinks: 25
- Stage 2: 10 flat VALUES query(ies), no UNION (QIDs asked per property: P2043 200, P576 165, P5817 165, P31 165, P17 165); 1 country entries without an ISO or historical-state match kept the Wikidata label
- Stage 0: 145 direct subclass(es) of Q12280 added to the 5 base class(es) (accommodation bridge Q4672689, aircraft bridge Q2525227, arch bridge Q158438, Art déco bridge Q132796871, Art Nouveau bridge Q132775210, Balsa wood bridge Q4852524, bamboo bridge Q109606378, bar-stayed bridge Q123470142, baroque bridge Q132775082, Bayles Bridge No.1 & 2 Q66765734, beam bridge Q158626, bicycle bridge Q2502622 …); 0 dropped (none)

**Key item check**

| check | result | item |
|---|---|---|
| Golden Gate Bridge | PASS | Golden Gate Bridge — USA — 2,737 m |
| Brooklyn Bridge | PASS | Brooklyn Bridge — USA — 1,825 m |
| Tower Bridge | PASS | Tower Bridge — UK — 244 m |
| Sydney Harbour Bridge | PASS | Sydney Harbour Bridge — Australia — 1,149 m |
| Millau Viaduct | PASS | Millau Viaduct — France — 2,460 m |
| Akashi Kaikyō Bridge | PASS | Akashi Kaikyō Bridge — Japan — 3,911 m |
| Øresund Bridge | PASS | Øresund Bridge — Denmark / Sweden — 7,845 m |
| Bosphorus Bridge | PASS | Bosphorus Bridge — Turkey — 1,560 m |

**Must-be-excluded check**

| item | result |
|---|---|
| Ponte Morandi | PASS — not in pool |
| Aqueduct of Segovia | PASS — not in pool |

**Lowest 3**

| label | sub | display | sourceRef |
|---|---|---|---|
| Glienicke Bridge | Germany | 128 m | Wikidata Q694708 P2043 |
| Landwasser Viaduct | Switzerland | 136 m | Wikidata Q113645 P2043 |
| Ponte Milvio | Italy | 136 m | Wikidata Q1127325 P2043 |

**Highest 3**

| label | sub | display | sourceRef |
|---|---|---|---|
| Danyang–Kunshan Grand Bridge | China | 164,800 m | Wikidata Q595768 P2043 |
| Hong Kong–Zhuhai–Macau Bridge | China | 55,000 m | Wikidata Q1191515 P2043 |
| Burapha Withi Expressway | Thailand | 54,000 m | Wikidata Q806452 P2043 |

**Random 6 samples**

| label | sub | display | sourceRef |
|---|---|---|---|
| Menai Suspension Bridge | UK | 417 m | Wikidata Q581526 P2043 |
| Yavuz Sultan Selim Bridge | Turkey | 2,164 m | Wikidata Q7784788 P2043 |
| Øresund Bridge | Denmark / Sweden | 7,845 m | Wikidata Q297871 P2043 |
| Bosphorus Bridge | Turkey | 1,560 m | Wikidata Q4484 P2043 |
| Duge Bridge | China | 1,341 m | Wikidata Q18109819 P2043 |
| Donghai Bridge | China | 32,500 m | Wikidata Q338136 P2043 |

**Excluded during verification (not draw-rule related)**

- Aqueduct, not a bridge (P31): 2 — Pont du Gard: Roman aqueduct, Magdeburg Canal Bridge: navigable aqueduct
- Aqueduct, not a bridge (name): 1 — Aqueduct of Segovia
- Demolished, closed or under construction (P5817): 1 — Trajan's Bridge: permanently closed
- Demolished, dissolved or closed (P576): 3 — Polcevera Viaduct, Francis Scott Key Bridge, I-35W Mississippi River bridge
- Name with parentheses: 1 — Tacoma Narrows Bridge (2007)
- No P2043 value: 11 — Vizcaya Bridge, Ponte Sant'Angelo, Latin Bridge, Pons Aemilius, Hungerford Bridge and Golden Jubilee Bridges, Eshima Ohashi Bridge, Triple Bridge, Pons Sublicius, Allenby Bridge, cable ferry, Banpo Bridge
- P2043 values differ by more than max(5%, 20 m): 3 — Crimean Bridge 16,857 / 18,118 / 19,000, pont Saint-Bénézet 120 / 920, New Europe Bridge 1,391 / 1,971
- Same name as another bridge with ≥ 40% of its sitelinks (ambiguous; both excluded): 7 — Millennium Bridge Q44057, Little Belt Bridge Q1424674, Roman Bridge Q284125, Stone Bridge Q12367079, Red Bridge Q2511710, Millennium Bridge Q1267436, Roman bridge Q1223230
- Value outside 100–200,000 m: 21 — Stari Most 29, Rialto Bridge 48, Bridge of Sighs 11, Ponte Vecchio 95, The Iron Bridge 60, Ponte dell'Accademia 48, Dragon Bridge 45, Pons Fabricius 62, Ponte Pietra 93, Pulteney Bridge 45, Petit-Pont-Cardinal-Lustiger 32, Pons Cestius 80, ponte della Costituzione 94, pont Saint-Michel 62, Anichkov Bridge 55, Kazarma Mycenaean Bridge 22, Magere Brug 80, Puente Nuevo 66, Chengyang Yongji Bridge 78, Monnow Bridge 35, pont Saint-Louis 67

**Null/broken record test: PASS — 0 null or broken records**

### islands-area — World Islands: Surface Area

- Items: **120** (allowed 100–130)
- sourceNote: Surface area — Wikidata P2046 (area, converted to km²; preferred-rank values first, else all values within 5%) via QLever; country P17 (REST Countries short names, at most two). Islands (P31 Q23442 and its direct subclasses, without archipelagos, artificial, former and submerged islands) with ≥ 50 sitelinks and 10–2,500,000 km²; continents and mainlands, archipelagos and island groups, fictional islands, country entries, names with parentheses and same-named rivals excluded. Retrieved 2026-12-16.
- drawRules: `{"allowEqual": false, "minGapPct": 10}`
- normalSort: `asc` (asc: Smallest → Largest; desc: Largest → Smallest)
- Stage 1 index rows: 387; distinct items: 293; stage 2 asked for the top 200 only (limit 200); valid P2046 in range: 172; lowest kept sitelinks: 66
- Stage 2: 6 flat VALUES query(ies), no UNION (QIDs asked per property: P2046 200, P31 172, P17 172); 4 country entries without an ISO or historical-state match kept the Wikidata label
- Stage 0: 42 direct subclass(es) of Q23442 added to the 1 base class(es) (atoll Q42523, barrier island Q1205140, Bird Island Q14552474, burial island Q64521891, continental island Q239687, coral island Q1324426, estuarine island Q122766150, faraglioni Q32080, floating island Q1209831, Frisian Islands Q76936, hallig Q125622160, Holm (island) Q16844273 …); 2 dropped (artificial island Q13691, former island Q52103661)

**Key item check**

| check | result | item |
|---|---|---|
| Great Britain | PASS | Great Britain — UK — 228,938 km² |
| Honshu | PASS | Honshu — Japan — 227,940 km² |
| Borneo | PASS | Borneo — Brunei / Indonesia — 748,168 km² |
| Java | PASS | Java — Indonesia — 128,297 km² |
| Sumatra | PASS | Sumatra — Indonesia — 473,481 km² |
| Crete | PASS | Crete — Greece — 8,336 km² |
| Sicily | FAIL | not in pool: not in the stage-1 index (no QID configured for a trace query) |
| Cyprus | FAIL | not in pool: passed every check, but the pool was already full (120 items) |
| Greenland | INFO | not in pool: not in the stage-1 index: none of its P31 classes is in the class list Q23442 / Q42523 / Q1205140 / Q14552474 / Q64521891 / Q239687 / Q1324426 / Q122766150 … (43 classes) |
| Madagascar | INFO | not in pool: not in the stage-1 index (no QID configured for a trace query) |
| Iceland | INFO | not in pool: not in the stage-1 index (no QID configured for a trace query) |
| Cuba | INFO | not in pool: not in the stage-1 index (no QID configured for a trace query) |

**Missing key item trace**

| check | QID | label | P31 | reason |
|---|---|---|---|---|
| Sicily | – | – | – | not in the stage-1 index (no QID configured for a trace query) |
| Cyprus | Q644636 | Cyprus | island | passed every check, but the pool was already full (120 items) |
| Greenland | Q223 | Greenland | autonomous administrative territorial entity, autonomous country within the Kingdom of Denmark, country sometimes considered transcontinental, dependent territory, electoral unit, island country | not in the stage-1 index: none of its P31 classes is in the class list Q23442 / Q42523 / Q1205140 / Q14552474 / Q64521891 / Q239687 / Q1324426 / Q122766150 … (43 classes) |
| Madagascar | – | – | – | not in the stage-1 index (no QID configured for a trace query) |
| Iceland | – | – | – | not in the stage-1 index (no QID configured for a trace query) |
| Cuba | – | – | – | not in the stage-1 index (no QID configured for a trace query) |

**Must-be-excluded check**

| item | result |
|---|---|
| Australia | PASS — not in pool |
| Antarctica | PASS — not in pool |
| British Isles | PASS — not in pool |
| Atlantis | PASS — not in pool |

**Lowest 3**

| label | sub | display | sourceRef |
|---|---|---|---|
| Capri | Italy | 10 km² | Wikidata Q173292 P2046 |
| Saba | Netherlands | 13 km² | Wikidata Q25528 P2046 |
| Stromboli | Italy | 13 km² | Wikidata Q131148 P2046 |

**Highest 3**

| label | sub | display | sourceRef |
|---|---|---|---|
| New Guinea | Indonesia / Papua New Guinea | 785,753 km² | Wikidata Q40285 P2046 |
| Borneo | Brunei / Indonesia | 748,168 km² | Wikidata Q36117 P2046 |
| Baffin Island | Canada | 507,451 km² | Wikidata Q81178 P2046 |

**Random 6 samples**

| label | sub | display | sourceRef |
|---|---|---|---|
| Sulawesi | Indonesia | 174,600 km² | Wikidata Q3812 P2046 |
| Spitsbergen | Norway | 39,044 km² | Wikidata Q21162 P2046 |
| Isle of Skye | UK | 1,656 km² | Wikidata Q107393 P2046 |
| Shikoku | Japan | 18,297 km² | Wikidata Q13991 P2046 |
| Saipan | USA | 115 km² | Wikidata Q51679 P2046 |
| Maui | USA | 1,883 km² | Wikidata Q188705 P2046 |

**Excluded during verification (not draw-rule related)**

- Archipelago or island group, not a single island (P31): 1 — Rügen: archipelago
- No country (P17): 2 — Peter I Island, Alexander Island
- P2046 values differ by more than 5%: 9 — Wake Island 6 / 8, Lombok Island 4,514 / 5,435, Robben Island 5 / 5, Madura Island 4,429 / 40,471, Comino 3 / 4, Komodo Island 320 / 390, Sumba Island 892 / 10,711, Vlieland 36 / 320, Yakushima 12 / 107 / 504
- Value outside 10–2,500,000 km²: 19 — Funafuti 2, Navassa Island 5, Clipperton Island 9, Jarvis Island 6, Howland Island 3, Delos 4, Sark 6, Johnston Atoll 3, Alderney 8, Bikini Atoll 6, Kavaratti 4, Snake Island 0, Alcatraz Island 0, Surtsey 1, West Island 6, Île de la Cité 0, Gorée 0, Island of Mozambique 2, Utøya 0

**Null/broken record test: PASS — 0 null or broken records**

### bands-formed — Famous Bands: Year Formed

- Items: **120** (allowed 110–130)
- sourceNote: Year formed — Wikidata P571 (inception, exact year; preferred-rank years first, else all values within 2 years; a preferred year more than 20 years after an earlier one counts as a conflict) via QLever; genre P136 and country of origin P495 (REST Countries short names; England, Scotland, Wales and Northern Ireland as UK). Musical groups, rock bands and musical ensembles (P31 Q215380 / Q5741069 / Q2088357) with ≥ 50 sitelinks, formed 1955–2020; orchestras, choirs, fictional bands, solo artists, names with a four-digit year or parentheses and same-named rivals excluded. Retrieved 2026-12-16.
- drawRules: `{"allowEqual": false, "minGapAbs": 1}`
- normalSort: `asc` (asc: Oldest → Newest; desc: Newest → Oldest)
- Stage 1 index rows: 375; distinct items: 189; stage 2 asked for the top 189 only (limit 200); valid P571 in range: 183; lowest kept sitelinks: 59
- Stage 2: 8 flat VALUES query(ies), no UNION (QIDs asked per property: P571 189, P31 183, P136 183, P495 183); 0 country entries without an ISO or historical-state match kept the Wikidata label

**Key item check**

| check | result | item |
|---|---|---|
| The Beatles | PASS | The Beatles — Rock · UK — 1960 |
| Pink Floyd | PASS | Pink Floyd — Rock · UK — 1964 |
| Queen | PASS | Queen — Rock · UK — 1970 |
| The Rolling Stones | PASS | The Rolling Stones — Rock · UK — 1962 |
| Led Zeppelin | PASS | Led Zeppelin — Rock · UK — 1968 |
| Metallica | PASS | Metallica — Metal · USA — 1981 |
| Nirvana | PASS | Nirvana — Rock · USA — 1987 |
| Radiohead | PASS | Radiohead — Rock · UK — 1985 |
| Coldplay | PASS | Coldplay — Pop · UK — 1999 |
| Linkin Park | PASS | Linkin Park — Metal · USA — 1996 |
| Daft Punk | PASS | Daft Punk — Electronic · France — 1993 |
| BTS | PASS | BTS — Pop · South Korea — 2013 |
| ABBA | INFO | not in pool: P571 values differ by more than 2 years — ABBA 1972 / 2016 |

**P571 statement dump: Kraftwerk (Q44892)** — pool value: 1961

| statement | year | time value | precision | rank |
|---|---|---|---|---|
| Q44892-25C07281-FC59-4E34-9284-B19206ADE2ED | 1961 | 1961-01-01T00:00:00Z | 9 | NormalRank |

**Missing key item trace**

| check | QID | label | P31 | reason |
|---|---|---|---|---|
| ABBA | Q18233 | ABBA | not asked (no valid value in range) | P571 values differ by more than 2 years — ABBA 1972 / 2016 |

**Must-be-excluded check**

| item | result |
|---|---|
| Berlin Philharmonic | PASS — not in pool |
| Vienna Boys' Choir | PASS — not in pool |
| Spinal Tap | PASS — not in pool |

**Lowest 3**

| label | sub | display | sourceRef |
|---|---|---|---|
| Bee Gees | R&B · UK / Australia | 1958 | Wikidata Q133405 P571 |
| The Beatles | Rock · UK | 1960 | Wikidata Q1299 P571 |
| Kraftwerk | Electronic · Germany | 1961 | Wikidata Q44892 P571 |

**Highest 3**

| label | sub | display | sourceRef |
|---|---|---|---|
| Måneskin | Rock · Italy | 2016 | Wikidata Q56884561 P571 |
| BTS | Pop · South Korea | 2013 | Wikidata Q13580495 P571 |
| Exo | Pop · China / South Korea | 2012 | Wikidata Q494717 P571 |

**Random 6 samples**

| label | sub | display | sourceRef |
|---|---|---|---|
| Green Day | Punk · USA | 1982 | Wikidata Q47871 P571 |
| Gorillaz | Rock · UK | 1998 | Wikidata Q189991 P571 |
| The Cure | Rock · UK | 1976 | Wikidata Q484427 P571 |
| Queen | Rock · UK | 1970 | Wikidata Q15862 P571 |
| Motörhead | Metal · UK | 1975 | Wikidata Q19697 P571 |
| Sonic Youth | Rock · USA | 1981 | Wikidata Q188626 P571 |

**Excluded during verification (not draw-rule related)**

- No exact year (P571, time precision ≥ 9): 2 — Little Big, The Roop
- P571 values differ by more than 2 years: 4 — ABBA 1972 / 2016, Jonas Brothers 2005 / 2019, Rage Against the Machine 1991 / 2001, Roxette 1986 / 2022

**Null/broken record test: PASS — 0 null or broken records**
