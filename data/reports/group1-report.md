# SixUp — Group 1 (Geography) Verification Report

- Status: **PASSED**
- Generated (UTC): 2026-12-15T15:40:13Z
- Generator: scripts/fetch_group1_geo.py v1.1.0
- Pool rule: no item is removed for small gaps or equal values; the game engine applies `drawRules` when drawing cards.

## Summary

| category | items | allowed | drawRules | null/broken |
|---|---|---|---|---|
| country-area | 130 | 120–140 | `{"allowEqual": false, "minGapPct": 5}` | 0 (PASS) |
| country-population | 130 | 120–140 | `{"allowEqual": false, "minGapPct": 12}` | 0 (PASS) |
| capitals-latitude | 120 | 110–130 | `{"allowEqual": false, "minGapAbs": 0.8}` | 0 (PASS) |
| mountain-peaks | 130 | 100–140 | `{"allowEqual": false, "minGapAbs": 25}` | 0 (PASS) |

## Raw source digests (data/raw/ is not committed)

| source | retrieved (UTC) | bytes | SHA-256 |
|---|---|---|---|
| REST Countries v3.1 source file (official GitLab repository) | 2026-12-15T15:40:14Z | 1,475,287 | `8209daa9fd26e842e84992739dfbfb272566b60357a6ee760955bb4e9f2cc18e` |
| QLever Wikidata SPARQL: country sitelinks (P298) [schema:about path] | 2026-12-15T15:40:14Z | 135 | `c78342e42aeb6ad92ff93efebc26f90e0fd265bb6d77cbfdc050e6d4e464318c` |
| QLever Wikidata SPARQL: country sitelinks (P298) [direct wikibase:sitelinks fallback] | 2026-12-15T15:40:15Z | 53,143 | `cc9588c954cc93f038e76eda80adf524800b0d05f0d30f5b80adef27d3d1121e` |
| World Bank Open Data API, SP.POP.TOTL (page 1) | 2026-12-15T15:40:36Z | 321,180 | `4428611ba326158b6a2bc11abac9b38bd859b7ade621c7c73c122bfe2da12d45` |
| QLever Wikidata SPARQL: capitals (P36) with coordinates (P625) [schema:about path] | 2026-12-15T15:40:38Z | 193,257 | `16af57390764a1a0454356e4b4a16e6806cb636f093d2e811b8e0f6b8251c3a3` |
| QLever Wikidata SPARQL: capitals (P36) with coordinates (P625) [direct wikibase:sitelinks fallback] | 2026-12-15T15:40:39Z | 218,398 | `e95bda66336d19074c14bedbe8c4c6629c8b93501e47d2f78fd6072b6703bd34` |
| QLever Wikidata SPARQL: mountains, volcanoes and summits (P2044) [schema:about path] | 2026-12-15T15:40:40Z | 158 | `c18a9d94ecbdd05bd4658b944a92f42c8819a18ed4b0704e4e19e99e9cffaf91` |
| QLever Wikidata SPARQL: mountains, volcanoes and summits (P2044) [direct wikibase:sitelinks fallback] | 2026-12-15T15:40:41Z | 169,282 | `eb3c629255903cbd8f15053142df373ad4dcf6456af1cbd2c8d0f54b0ff810cf` |

## SPARQL attempts (QLever)

- QLever Wikidata SPARQL: country sitelinks (P298) [schema:about path]: 0 rows (HTTP 200)
- QLever Wikidata SPARQL: country sitelinks (P298) [direct wikibase:sitelinks fallback]: 258 rows (HTTP 200)
- QLever Wikidata SPARQL: country sitelinks (P298): primary path gave no usable rows; direct wikibase:sitelinks fallback used
- QLever Wikidata SPARQL: capitals (P36) with coordinates (P625) [schema:about path]: 257 rows (HTTP 200)
- QLever Wikidata SPARQL: capitals (P36) with coordinates (P625) [direct wikibase:sitelinks fallback]: 257 rows (HTTP 200)
- QLever Wikidata SPARQL: capitals (P36) with coordinates (P625): primary path gave no usable rows; direct wikibase:sitelinks fallback used
- QLever Wikidata SPARQL: mountains, volcanoes and summits (P2044) [schema:about path]: 0 rows (HTTP 200)
- QLever Wikidata SPARQL: mountains, volcanoes and summits (P2044) [direct wikibase:sitelinks fallback]: 303 rows (HTTP 200)
- QLever Wikidata SPARQL: mountains, volcanoes and summits (P2044): primary path gave no usable rows; direct wikibase:sitelinks fallback used

## Categories

### country-area — Country Area

- Items: **130** (allowed 120–140)
- sourceNote: Total area in km² — REST Countries v3.1 (official GitLab source file); UN member states ranked by recognition (Wikidata sitelinks via QLever). Retrieved 2026-12-15.
- drawRules: `{"allowEqual": false, "minGapPct": 5}`
- normalSort: `asc` (asc: Smallest → Largest; desc: Largest → Smallest)
- Micro-state rule: area < 1,000 km², best-known 3 kept

**Key item check**

| check | result | item |
|---|---|---|
| China (CHN) | PASS | China — East Asia — 9,706,961 km² |
| Germany (DEU) | PASS | Germany — Western Europe — 357,114 km² |
| United Kingdom (GBR) | PASS | United Kingdom — Northern Europe — 244,376 km² |
| Canada (CAN) | PASS | Canada — North America — 9,984,670 km² |

**Lowest 3**

| label | sub | display | sourceRef |
|---|---|---|---|
| Malta | Southern Europe | 316 km² | REST Countries v3.1 cca3=MLT |
| Andorra | Southern Europe | 468 km² | REST Countries v3.1 cca3=AND |
| Singapore | Southeast Asia | 710 km² | REST Countries v3.1 cca3=SGP |

**Highest 3**

| label | sub | display | sourceRef |
|---|---|---|---|
| Russia | Eastern Europe | 17,098,246 km² | REST Countries v3.1 cca3=RUS |
| Canada | North America | 9,984,670 km² | REST Countries v3.1 cca3=CAN |
| China | East Asia | 9,706,961 km² | REST Countries v3.1 cca3=CHN |

**Random 6 samples**

| label | sub | display | sourceRef |
|---|---|---|---|
| Romania | Southeast Europe | 238,391 km² | REST Countries v3.1 cca3=ROU |
| Kenya | East Africa | 580,367 km² | REST Countries v3.1 cca3=KEN |
| Kazakhstan | Central Asia | 2,724,900 km² | REST Countries v3.1 cca3=KAZ |
| Thailand | Southeast Asia | 513,120 km² | REST Countries v3.1 cca3=THA |
| Luxembourg | Western Europe | 2,586 km² | REST Countries v3.1 cca3=LUX |
| South Africa | Southern Africa | 1,221,037 km² | REST Countries v3.1 cca3=ZAF |

**Excluded during verification (not draw-rule related)**

- Micro-state (area < 1,000 km²) beyond the best-known 3: 21 — Monaco, Liechtenstein, San Marino, Bahrain, Maldives, Barbados, Seychelles, São Tomé and Príncipe, Dominica, Antigua and Barbuda, Nauru, Tonga, Palau, Tuvalu, Grenada, Kiribati, Saint Kitts and Nevis, Marshall Islands, Saint Vincent and the Grenadines, Saint Lucia, Micronesia

**Null/broken record test: PASS — 0 null or broken records**

### country-population — Country Population

- Items: **130** (allowed 120–140)
- sourceNote: Total population in 2025 (single year for all countries) — World Bank Open Data API, indicator SP.POP.TOTL (last updated 2026-11-11). Retrieved 2026-12-15.
- drawRules: `{"allowEqual": false, "minGapPct": 12}`
- normalSort: `asc` (asc: Fewest people → Most people; desc: Most people → Fewest people)
- Year used: **2025** (newest year with complete data)
- Years checked: 2026: 0 of 171 pool countries have data; missing anchors: CHN, IND, USA, DEU, GBR, FRA, TUR, CAN / 2025: 171 of 171 pool countries have data

**Key item check**

| check | result | item |
|---|---|---|
| China (CHN) | PASS | China — East Asia — 1.41 billion |
| Germany (DEU) | PASS | Germany — Western Europe — 83.5 million |
| United Kingdom (GBR) | PASS | United Kingdom — Northern Europe — 69.5 million |
| Canada (CAN) | PASS | Canada — North America — 41.7 million |

**Lowest 3**

| label | sub | display | sourceRef |
|---|---|---|---|
| Andorra | Southern Europe | 82,904 | World Bank SP.POP.TOTL AND 2025 |
| Iceland | Northern Europe | 392,404 | World Bank SP.POP.TOTL ISL 2025 |
| Malta | Southern Europe | 579,704 | World Bank SP.POP.TOTL MLT 2025 |

**Highest 3**

| label | sub | display | sourceRef |
|---|---|---|---|
| India | South Asia | 1.46 billion | World Bank SP.POP.TOTL IND 2025 |
| China | East Asia | 1.41 billion | World Bank SP.POP.TOTL CHN 2025 |
| United States | North America | 342 million | World Bank SP.POP.TOTL USA 2025 |

**Random 6 samples**

| label | sub | display | sourceRef |
|---|---|---|---|
| Kuwait | West Asia | 4.87 million | World Bank SP.POP.TOTL KWT 2025 |
| North Korea | East Asia | 26.6 million | World Bank SP.POP.TOTL PRK 2025 |
| Saudi Arabia | West Asia | 37.0 million | World Bank SP.POP.TOTL SAU 2025 |
| Mali | West Africa | 25.2 million | World Bank SP.POP.TOTL MLI 2025 |
| Lithuania | Northern Europe | 2.89 million | World Bank SP.POP.TOTL LTU 2025 |
| Kazakhstan | Central Asia | 20.8 million | World Bank SP.POP.TOTL KAZ 2025 |

**Excluded during verification (not draw-rule related)**

- Micro-state (area < 1,000 km²) beyond the best-known 3: 21 — Monaco, Liechtenstein, San Marino, Bahrain, Maldives, Barbados, Seychelles, São Tomé and Príncipe, Dominica, Antigua and Barbuda, Nauru, Tonga, Palau, Tuvalu, Grenada, Kiribati, Saint Kitts and Nevis, Marshall Islands, Saint Vincent and the Grenadines, Saint Lucia, Micronesia

**Null/broken record test: PASS — 0 null or broken records**

### capitals-latitude — Capital Latitude

- Items: **120** (allowed 110–130)
- sourceNote: Capital latitude (north positive, south negative) — REST Countries v3.1 capitalInfo, cross-checked with Wikidata P625 via QLever (max difference 0.3°; multiple and disputed capitals excluded). Retrieved 2026-12-15.
- drawRules: `{"allowEqual": false, "minGapAbs": 0.8}`
- normalSort: `desc` (asc: South → North; desc: North → South)
- Cross-check passed for 180 capitals; max difference 0.288°, mean 0.022°

**Key item check**

| check | result | item |
|---|---|---|
| China (CHN) | PASS | Beijing — China — 39.9° N |
| Germany (DEU) | PASS | Berlin — Germany — 52.5° N |
| United Kingdom (GBR) | PASS | London — United Kingdom — 51.5° N |
| Canada (CAN) | PASS | Ottawa — Canada — 45.4° N |

**Lowest 3**

| label | sub | display | sourceRef |
|---|---|---|---|
| Wellington | New Zealand | 41.3° S | REST Countries cca3=NZL; Wikidata Q23661 P625 |
| Canberra | Australia | 35.3° S | REST Countries cca3=AUS; Wikidata Q3114 P625 |
| Montevideo | Uruguay | 34.9° S | REST Countries cca3=URY; Wikidata Q1335 P625 |

**Highest 3**

| label | sub | display | sourceRef |
|---|---|---|---|
| Reykjavik | Iceland | 64.2° N | REST Countries cca3=ISL; Wikidata Q1764 P625 |
| Helsinki | Finland | 60.2° N | REST Countries cca3=FIN; Wikidata Q1757 P625 |
| Oslo | Norway | 59.9° N | REST Countries cca3=NOR; Wikidata Q585 P625 |

**Random 6 samples**

| label | sub | display | sourceRef |
|---|---|---|---|
| Nicosia | Cyprus | 35.2° N | REST Countries cca3=CYP; Wikidata Q3856 P625 |
| Kuala Lumpur | Malaysia | 3.2° N | REST Countries cca3=MYS; Wikidata Q1865 P625 |
| Kathmandu | Nepal | 27.7° N | REST Countries cca3=NPL; Wikidata Q3037 P625 |
| Helsinki | Finland | 60.2° N | REST Countries cca3=FIN; Wikidata Q1757 P625 |
| Manila | Philippines | 14.6° N | REST Countries cca3=PHL; Wikidata Q1461 P625 |
| N'Djamena | Chad | 12.1° N | REST Countries cca3=TCD; Wikidata Q3659 P625 |

**Excluded during verification (not draw-rule related)**

- Coordinate mismatch > 0.3°: 2 — Ciudad de la Paz (Equatorial Guinea), St. George's (Grenada)
- Internationally disputed or qualified capital: 5 — Quito (Ecuador), Paris (France), Jerusalem (Israel), Tokyo (Japan), Yaren (Nauru)
- Multiple capitals (Wikidata P36): 4 — Sucre (Bolivia), Sri Jayawardenepura Kotte (Sri Lanka), Mbabane (Eswatini), Sana'a (Yemen)
- Multiple or missing capitals (REST Countries): 1 — Pretoria (South Africa)

**Null/broken record test: PASS — 0 null or broken records**

### mountain-peaks — Mountain Peaks

- Items: **130** (allowed 100–140)
- sourceNote: Elevation above sea level — Wikidata (via QLever). Retrieved 2026-12-15.
- drawRules: `{"allowEqual": false, "minGapAbs": 25}`
- normalSort: `asc` (asc: Lowest → Highest; desc: Highest → Lowest)
- Rules: Earth only, no parentheses in name, elevation ≥ 1,000 m, country (P17) required, sitelinks ≥ 35, source conflict limit max(1%, 25 m)
- Query rows: 303; eligible: 263; top 130 by sitelinks kept (lowest kept sitelinks: 46)

**Key item check**

| check | result | item |
|---|---|---|
| Fuji | PASS | Mount Fuji — Japan — 3,777 m |
| Matterhorn | PASS | Matterhorn — Italy / Switzerland — 4,478 m |
| Vesuvius | PASS | Mount Vesuvius — Italy — 1,281 m |
| Ararat | PASS | Mount Ararat — Turkey — 5,137 m |

**Lowest 3**

| label | sub | display | sourceRef |
|---|---|---|---|
| Carrauntoohil | Ireland | 1,039 m | Wikidata Q503368 |
| Snowdon | United Kingdom | 1,085 m | Wikidata Q217142 |
| Table Mountain | South Africa | 1,085 m | Wikidata Q213360 |

**Highest 3**

| label | sub | display | sourceRef |
|---|---|---|---|
| Mount Everest | Nepal / People's Republic of China | 8,849 m | Wikidata Q513 |
| K2 | Pakistan | 8,611 m | Wikidata Q43512 |
| Kanchenjunga | India / Nepal | 8,586 m | Wikidata Q82019 |

**Random 6 samples**

| label | sub | display | sourceRef |
|---|---|---|---|
| Ben Nevis | United Kingdom | 1,345 m | Wikidata Q104674 |
| Mont Ventoux | France | 1,910 m | Wikidata Q209064 |
| Hoverla | Ukraine | 2,061 m | Wikidata Q627508 |
| Mount Paektu | North Korea / People's Republic of China | 2,744 m | Wikidata Q107635 |
| Mount Nyiragongo | Democratic Republic of the Congo | 3,470 m | Wikidata Q214696 |
| Mount Athos | Greece | 2,033 m | Wikidata Q130321 |

**Excluded during verification (not draw-rule related)**

- Below 1,000 m: 26 — Arashiyama, Corcovado, Hanish Islands, Île Amsterdam, Île Saint-Paul, Jabal al-Nour, Jebel Barkal, Le Morne Brabant, Mehetia, Monte Cassino, Monte Titano, Mount Arafat, Mount Gerizim, Mount Herzl, Mount Hiei, Mount Lycabettus, Mount Nebo, Mount of Olives, Mount Scopus, Mount Tabor, Novarupta, Signal de Botrange, Slættaratindur, Sugarloaf Mountain, Victoria Peak, … (+1 more)
- Duplicate name (lower-ranked copy): 1 — Mount Olympus
- Elevation source conflict > max(1%, 25 m): 12 — Arenal Volcano (spread 37 m), Eldfell (spread 74 m), Kebnekaise (spread 38 m), Mount Agung (spread 111 m), Mount Bazardüzü (spread 1,760 m), Mount Cameroon (spread 55 m), Mount Etna (spread 129 m), Mount Merapi (spread 58 m), Mount Tambora (spread 128 m), Popocatépetl (spread 61 m), Sangay (spread 56 m), Taal Volcano (spread 182 m)
- No elevation in a length unit: 1 — Loreley

**Null/broken record test: PASS — 0 null or broken records**
