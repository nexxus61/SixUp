# SixUp — Group 2 (History, Science and Architecture) Verification Report

- Status: **PASSED with warnings**
- Generated (UTC): 2026-12-15T18:43:32Z
- Generator: scripts/fetch_group2_history_science.py v1.2.0
- Pool rule: no item is removed for small gaps or equal values; the game engine applies `drawRules` when drawing cards.
- Dates: only Wikidata time precision ≥ 9 (exact year); BCE years are negative (e.g. -438 = 438 BCE).

## Warnings

- historical-events check: 'Fall of the Berlin Wall' is not in the pool (see exclusions)
- inventions check: 'Printing press' is not in the pool (see exclusions)
- inventions check: 'Light bulb' is not in the pool (see exclusions)

## Summary

| category | items | allowed | drawRules | null/broken |
|---|---|---|---|---|
| chemical-elements | 80 | 75–85 | `{"allowEqual": false, "minGapAbs": 1}` | 0 (PASS) |
| solar-system-bodies | 45 | 35–50 | `{"allowEqual": false, "minGapPct": 5}` | 0 (PASS) |
| landmarks-height | 120 | 100–130 | `{"allowEqual": false, "minGapPct": 3}` | 0 (PASS) |
| landmarks-built | 120 | 100–130 | `{"allowEqual": false, "minGapAbs": 1}` | 0 (PASS) |
| historical-events | 120 | 100–130 | `{"allowEqual": false, "minGapAbs": 1}` | 0 (PASS) |
| inventions | 100 | 80–120 | `{"allowEqual": false, "minGapAbs": 1}` | 0 (PASS) |

## Raw source digests (data/raw/ is not committed)

| source | retrieved (UTC) | bytes | SHA-256 |
|---|---|---|---|
| PubChem PUG REST periodic table (official NCBI API) | 2026-12-15T18:43:32Z | 44,490 | `6abc1932a117fccc4c61bf9cdbcf96a0355beac82cddba82bd436e6ce4aee72a` |
| QLever Wikidata SPARQL: chemical elements (P1086) [direct wikibase:sitelinks] | 2026-12-15T18:43:34Z | 1,267,171 | `5dccb735db5ad0d145e5686773a6ff600a5f99a7ba90a1972929afbc1f4fb92e` |
| QLever Wikidata SPARQL: solar system bodies (P2386, P2120) [direct wikibase:sitelinks] | 2026-12-15T18:43:43Z | 1,190,381 | `de9fb45d716f037621e5ab7a99e93e7e992c505a46a41b94b793edad94a07da6` |
| QLever Wikidata SPARQL: solar body classes (P31) (batch 1, 150 items) | 2026-12-15T18:43:44Z | 20,681 | `578f9ac52910f7c40bb40cde9ed3882a2f6b071b867d61c01190cf79fd373116` |
| REST Countries v3.1 source file (official GitLab repository) | 2026-12-15T18:43:44Z | 1,475,287 | `8209daa9fd26e842e84992739dfbfb272566b60357a6ee760955bb4e9f2cc18e` |
| QLever Wikidata SPARQL: landmark heights (P2048) [direct wikibase:sitelinks] | 2026-12-15T18:43:49Z | 242,785 | `8814363a21c378da3692c397e64dd5681aaaabe2be731dc978e4655f5b6c62f2` |
| QLever Wikidata SPARQL: landmark classes (P31) (batch 1, 140 items) | 2026-12-15T18:43:50Z | 21,168 | `2023584b13d864c46281dd67cc151b5a86ffcb090a57e47981c391d4a4177b7e` |
| QLever Wikidata SPARQL: landmark countries P17 (batch 1, 140 items) | 2026-12-15T18:43:51Z | 33,789 | `c1b246dd69b3beca1de4582376c9889c051dcf49d82f3687ad8af557ffbecdec` |
| QLever Wikidata SPARQL: landmark opening / inception dates (P1619, P571) [direct wikibase:sitelinks] | 2026-12-15T18:43:56Z | 1,783,356 | `58d8a27d0ab5ad2fad50c193b61cfb691a82d2b327a09a39b17d50f01d4abba7` |
| QLever Wikidata SPARQL: landmark classes (P31) (batch 2, 98 items) | 2026-12-15T18:43:56Z | 15,800 | `b8650f0e49dadeada8e3930b75c6b380348fa537d2fe8ca561130fa5ef0b3472` |
| QLever Wikidata SPARQL: landmark countries P17 (batch 2, 98 items) | 2026-12-15T18:43:57Z | 24,108 | `28c16151cacc6251053a48944c2ed69aadc9e628554c1b12f53dae0e639115b1` |
| QLever Wikidata SPARQL: landmark classes (P31) (batch 3, 44 items) | 2026-12-15T18:43:58Z | 7,226 | `7893e862602b488276a4806d776e05544f9d56c9d21670222e853fb6a832f7ab` |
| QLever Wikidata SPARQL: landmark countries P17 (batch 3, 44 items) | 2026-12-15T18:43:58Z | 10,674 | `b9ad62d7fd5c8b3d036a8170a399ab2617ed7c08bd06eced4639d9db3f7d4e86` |
| QLever Wikidata SPARQL: landmark classes (P31) (batch 4, 27 items) | 2026-12-15T18:43:59Z | 4,352 | `fb2c6eca965496f3d234032592515077a85cb13fb71dbbaa3108fe8b88c9860b` |
| QLever Wikidata SPARQL: landmark countries P17 (batch 4, 27 items) | 2026-12-15T18:43:59Z | 6,615 | `6b30c6ca3e47e6193e5667531348c4278abe8f0e7b7de2284c907fc7e167faaf` |
| QLever Wikidata SPARQL: historical events (P585, P580, P582, P619) [direct wikibase:sitelinks] | 2026-12-15T18:44:03Z | 1,378,159 | `b2aaa4f2c70b4fad80d87e33e7246179ddf729c2bb8ebf0969780c19f57c3b68` |
| QLever Wikidata SPARQL: event classes (P31) (batch 1, 140 items) | 2026-12-15T18:44:04Z | 18,738 | `5a7e11db99e47b696e716c89b260655cc72f3eafc8fc5a3a1dada9410226aaa2` |
| QLever Wikidata SPARQL: missing key item trace (historical-events) | 2026-12-15T18:44:16Z | 715 | `b36cf83789218adbe9f2a627a2ef648d79bc6f7c3c4f902cf3370a041148dacd` |
| QLever Wikidata SPARQL: missing key item classes (historical-events) (batch 1, 1 items) | 2026-12-15T18:44:38Z | 263 | `e36a30016d3d7646a66ca8dde14d45f2f6986e109cd5c1ae4df75fa3deb0bd65` |
| QLever Wikidata SPARQL: inventions and discoveries (P575, P571) [direct wikibase:sitelinks] | 2026-12-15T18:44:43Z | 667,048 | `081841a6d6440776aa0e5ee4a73cd2f50b8340a5bed862ee1484b32b1a9f47cd` |
| QLever Wikidata SPARQL: invention classes (P31, P279) (batch 1, 120 items) | 2026-12-15T18:44:43Z | 20,200 | `40231c25f96b7e8ccdfd39e2071b7f5af26e1765a6beb3cfd440448c3e605291` |
| QLever Wikidata SPARQL: missing key item trace (inventions) | 2026-12-15T18:44:54Z | 702 | `b16d321b85ede1e8998aa8a9d15a0760243bc75752fb3f9999f670aeb861fe8e` |
| QLever Wikidata SPARQL: missing key item classes (inventions) (batch 1, 1 items) | 2026-12-15T18:44:54Z | 241 | `5a0fbff9fb922325e172d4ca394411ac5521ecd16ab94d8ee5cf2687244070d2` |

## SPARQL attempts (QLever)

- QLever Wikidata SPARQL: chemical elements (P1086) [direct wikibase:sitelinks]: 4894 rows (HTTP 200)
- QLever Wikidata SPARQL: solar system bodies (P2386, P2120) [direct wikibase:sitelinks]: 1550 rows (HTTP 200)
- QLever Wikidata SPARQL: solar body classes (P31) (batch 1, 150 items): 150 rows (HTTP 200)
- QLever Wikidata SPARQL: landmark heights (P2048) [direct wikibase:sitelinks]: 383 rows (HTTP 200)
- QLever Wikidata SPARQL: landmark classes (P31) (batch 1, 140 items): 140 rows (HTTP 200)
- QLever Wikidata SPARQL: landmark countries P17 (batch 1, 140 items): 140 rows (HTTP 200)
- QLever Wikidata SPARQL: landmark opening / inception dates (P1619, P571) [direct wikibase:sitelinks]: 2631 rows (HTTP 200)
- QLever Wikidata SPARQL: landmark classes (P31) (batch 2, 98 items): 98 rows (HTTP 200)
- QLever Wikidata SPARQL: landmark countries P17 (batch 2, 98 items): 100 rows (HTTP 200)
- QLever Wikidata SPARQL: landmark classes (P31) (batch 3, 44 items): 44 rows (HTTP 200)
- QLever Wikidata SPARQL: landmark countries P17 (batch 3, 44 items): 44 rows (HTTP 200)
- QLever Wikidata SPARQL: landmark classes (P31) (batch 4, 27 items): 27 rows (HTTP 200)
- QLever Wikidata SPARQL: landmark countries P17 (batch 4, 27 items): 27 rows (HTTP 200)
- QLever Wikidata SPARQL: historical events (P585, P580, P582, P619) [direct wikibase:sitelinks]: 2069 rows (HTTP 200)
- QLever Wikidata SPARQL: event classes (P31) (batch 1, 140 items): 140 rows (HTTP 200)
- QLever Wikidata SPARQL: missing key item trace (historical-events): 1 rows (HTTP 200)
- QLever Wikidata SPARQL: missing key item classes (historical-events) (batch 1, 1 items): 1 rows (HTTP 200)
- QLever Wikidata SPARQL: inventions and discoveries (P575, P571) [direct wikibase:sitelinks]: 1015 rows (HTTP 200)
- QLever Wikidata SPARQL: invention classes (P31, P279) (batch 1, 120 items): 120 rows (HTTP 200)
- QLever Wikidata SPARQL: missing key item trace (inventions): 1 rows (HTTP 200)
- QLever Wikidata SPARQL: missing key item classes (inventions) (batch 1, 1 items): 1 rows (HTTP 200)

## Categories

### chemical-elements — Chemical Elements (Atomic Number)

- Items: **80** (allowed 75–85)
- sourceNote: Atomic number, symbol and chemical group — PubChem periodic table (NCBI PUG REST); best-known elements ranked by Wikidata sitelinks via QLever (matched on P1086, symbol cross-checked with P246). Retrieved 2026-12-15.
- drawRules: `{"allowEqual": false, "minGapAbs": 1}`
- normalSort: `asc` (asc: Lowest atomic number → Highest; desc: Highest atomic number → Lowest)
- Wikidata rows: 4894; eligible elements: 103; top 80 by sitelinks kept (lowest kept sitelinks: 142)
- Elements without a Wikidata symbol (kept, PubChem symbol used): 0

**Key item check**

| check | result | item |
|---|---|---|
| Gold | PASS | Gold — Au · Transition metal — Atomic #79 |
| Iron | PASS | Iron — Fe · Transition metal — Atomic #26 |
| Hydrogen | PASS | Hydrogen — H · Nonmetal — Atomic #1 |
| Oxygen | PASS | Oxygen — O · Nonmetal — Atomic #8 |
| Uranium | PASS | Uranium — U · Actinide — Atomic #92 |
| Plutonium | PASS | Plutonium — Pu · Actinide — Atomic #94 |

**Lowest 3**

| label | sub | display | sourceRef |
|---|---|---|---|
| Hydrogen | H · Nonmetal | Atomic #1 | PubChem periodic table Z=1; Wikidata Q556 |
| Helium | He · Noble gas | Atomic #2 | PubChem periodic table Z=2; Wikidata Q560 |
| Lithium | Li · Alkali metal | Atomic #3 | PubChem periodic table Z=3; Wikidata Q568 |

**Highest 3**

| label | sub | display | sourceRef |
|---|---|---|---|
| Plutonium | Pu · Actinide | Atomic #94 | PubChem periodic table Z=94; Wikidata Q1102 |
| Neptunium | Np · Actinide | Atomic #93 | PubChem periodic table Z=93; Wikidata Q1105 |
| Uranium | U · Actinide | Atomic #92 | PubChem periodic table Z=92; Wikidata Q1098 |

**Random 6 samples**

| label | sub | display | sourceRef |
|---|---|---|---|
| Chromium | Cr · Transition metal | Atomic #24 | PubChem periodic table Z=24; Wikidata Q725 |
| Radon | Rn · Noble gas | Atomic #86 | PubChem periodic table Z=86; Wikidata Q1133 |
| Iodine | I · Halogen | Atomic #53 | PubChem periodic table Z=53; Wikidata Q1103 |
| Helium | He · Noble gas | Atomic #2 | PubChem periodic table Z=2; Wikidata Q560 |
| Actinium | Ac · Actinide | Atomic #89 | PubChem periodic table Z=89; Wikidata Q1121 |
| Platinum | Pt · Transition metal | Atomic #78 | PubChem periodic table Z=78; Wikidata Q880 |

**Excluded during verification (not draw-rule related)**

- Superheavy synthetic element (Z > 103): 15 — Rutherfordium (Rf), Dubnium (Db), Seaborgium (Sg), Bohrium (Bh), Hassium (Hs), Meitnerium (Mt), Darmstadtium (Ds), Roentgenium (Rg), Copernicium (Cn), Nihonium (Nh), Flerovium (Fl), Moscovium (Mc), Livermorium (Lv), Tennessine (Ts), Oganesson (Og)

**Null/broken record test: PASS — 0 null or broken records**

### solar-system-bodies — Solar System Bodies (Mean Diameter)

- Items: **45** (allowed 35–50)
- sourceNote: Mean diameter in km — Wikidata P2386 (diameter) or 2 × P2120 (radius) via QLever; bodies whose sources disagree by more than 5% are excluded. Retrieved 2026-12-15.
- drawRules: `{"allowEqual": false, "minGapPct": 5}`
- normalSort: `asc` (asc: Smallest → Largest; desc: Largest → Smallest)
- Rules: the Sun, bodies orbiting the Sun and their moons (P397); sitelinks ≥ 30; unqualified values give the mean; if only equatorial and polar values exist, mean = (2 × equatorial + polar) / 3
- Query rows: 1550; bodies with a usable diameter: 1381; classified (P31, top by sitelinks): 150; eligible: 143; lowest kept sitelinks: 72
- Mean derived from equatorial/polar values: Moon, Mars, Venus, Saturn, Uranus, Pluto

**Key item check**

| check | result | item |
|---|---|---|
| Sun | PASS | Sun — Star — 1,391,400 km |
| Earth | PASS | Earth — Planet — 12,711 km |
| Jupiter | PASS | Jupiter — Planet — 142,984 km |
| Moon | PASS | Moon — Moon of Earth — 3,475 km |
| Titan | PASS | Titan — Moon of Saturn — 5,148 km |
| Pluto | PASS | Pluto — Dwarf Planet — 2,372 km |

**Lowest 3**

| label | sub | display | sourceRef |
|---|---|---|---|
| Halley's Comet | Comet | 11 km | Wikidata Q23054 P2386/P2120 |
| Deimos | Moon of Mars | 12 km | Wikidata Q7548 P2386/P2120 |
| Adrastea | Moon of Jupiter | 16 km | Wikidata Q16757 P2386/P2120 |

**Highest 3**

| label | sub | display | sourceRef |
|---|---|---|---|
| Sun | Star | 1,391,400 km | Wikidata Q525 P2386/P2120 |
| Jupiter | Planet | 142,984 km | Wikidata Q319 P2386/P2120 |
| Saturn | Planet | 116,600 km | Wikidata Q193 P2386/P2120 |

**Random 6 samples**

| label | sub | display | sourceRef |
|---|---|---|---|
| Sedna | Dwarf Planet | 1,010 km | Wikidata Q15610 P2386/P2120 |
| Ariel | Moon of Uranus | 1,157 km | Wikidata Q3343 P2386/P2120 |
| Saturn | Planet | 116,600 km | Wikidata Q193 P2386/P2120 |
| Enceladus | Moon of Saturn | 504 km | Wikidata Q3303 P2386/P2120 |
| Eris | Dwarf Planet | 2,326 km | Wikidata Q611 P2386/P2120 |
| Callisto | Moon of Jupiter | 4,821 km | Wikidata Q3134 P2386/P2120 |

**Excluded during verification (not draw-rule related)**

- Ambiguous name with parentheses: 27 — (1022) Olympiada, (84522) 2002 TC302, (1047) Geisha, (1048) Feodosia, (1118) Hanskya, (1275) Cimbria, (1313) Berna, (1406) Komppa, (1425) Tuorla, (1460) Haltia, (1660) Wood, (1941) Wild, (2106) Hugo, (2413) van de Hulst, (2689) Bruxelles, (2803) Vilho, (383) Janina, (308635) 2005 YU55, (440) Theodora, (569) Misa, (718) Erida, S/2015 (136472) 1, (2110) Moore-Sitterly, (2627) Churyumov, (2575) Bulgaria, … (+2 more)
- Diameter source conflict > 5%: 27 — Dysnomia, 15 Eunomia, 10199 Chariklo, 1036 Ganymed, 1143 Odysseus, 1172 Äneas, Hiʻiaka, 239 Adrastea, 2709 Sagan, 281 Lucretia, 3122 Florence, 319 Leona, 417 Suevia, 4179 Toutatis, Namaka, 471 Papagena, 53 Kalypso, Juliet, 762 Pulcova, 844 Leontina, Themisto, Himalia, Methone, Polydeuces, 3 Juno, … (+2 more)
- No clear body type (not a star, planet, dwarf planet, moon, asteroid or comet): 7 — Kepler Space Telescope, Skylab, Juno, Spitzer Space Telescope, Comet Shoemaker–Levy 9, Tiangong space station, Theia
- No mean diameter (only partial measurements): 2 — Hubble Space Telescope, Nancy Grace Roman Space Telescope

**Null/broken record test: PASS — 0 null or broken records**

### landmarks-height — World Landmarks: Height

- Items: **120** (allowed 100–130)
- sourceNote: Height in metres — Wikidata P2048 via QLever (unit-converted): architectural height first, else the unqualified value; antenna/tip only when nothing else exists; sources must agree within max(1%, 2 m); statues with unclear statue/pedestal heights excluded; country names from REST Countries. Retrieved 2026-12-15.
- drawRules: `{"allowEqual": false, "minGapPct": 3}`
- normalSort: `asc` (asc: Shortest → Tallest; desc: Tallest → Shortest)
- Rules: real structures only — P31 must name a building, tower, palace, temple, church, stadium, statue, monument or similar; settlements, countries, micronations, airports and spaceports always excluded; bridges and dams, demolished or unfinished structures excluded; generic or shared names excluded; sitelinks ≥ 35; no parentheses; height ≥ 20 m
- Height choice: architectural (CTBUH) → unqualified → other labelled qualifier → antenna/tip; statue, pedestal, floor and unlabelled-qualifier values are never the main height; latest P585 point in time; preferred rank over normal rank; a main height above the stated tip height is a conflict
- Query rows: 383; eligible: 259; lowest kept sitelinks: 47; height basis: architectural: 18, architectural, latest point in time: 1, other: 7, tip: 8, unqualified: 227

**Key item check**

| check | result | item |
|---|---|---|
| Eiffel Tower | PASS | Eiffel Tower — France — 300 m |
| Burj Khalifa | PASS | Burj Khalifa — United Arab Emirates — 828 m |
| Empire State Building | PASS | Empire State Building — United States — 453 m |
| Big Ben | PASS | Big Ben — United Kingdom — 96 m |
| Leaning Tower of Pisa | PASS | Leaning Tower of Pisa — Italy — 58 m |

**Must-be-excluded check**

| item | result |
|---|---|
| Statue of Liberty | PASS — not in pool |
| Olympiastadion | PASS — not in pool |

**Height statements of key landmarks** (height choice; class, name and statue checks come after it)

- Eiffel Tower: 300.0 m [architectural: architectural height]; 330.0 m [tip: height to pinnacle] preferred → 300.0 m (architectural)
- Empire State Building: 453.0 m [architectural: architectural height]; 457.2 m [tip: height to pinnacle] → 453.0 m (architectural)
- Statue of Liberty: 46.0 m [statue: statue]; 47.0 m [pedestal: pedestal] → excluded: No main height (only statue, pedestal, floor or unlabelled values)

**Lowest 3**

| label | sub | display | sourceRef |
|---|---|---|---|
| The Great Sphinx | Egypt | 20 m | Wikidata Q130958 P2048 |
| Sistine Chapel | Vatican City | 21 m | Wikidata Q2943 P2048 |
| White House | United States | 21 m | Wikidata Q35525 P2048 |

**Highest 3**

| label | sub | display | sourceRef |
|---|---|---|---|
| Burj Khalifa | United Arab Emirates | 828 m | Wikidata Q12495 P2048 |
| Tokyo Skytree | Japan | 634 m | Wikidata Q57965 P2048 |
| Shanghai Tower | China | 632 m | Wikidata Q18547 P2048 |

**Random 6 samples**

| label | sub | display | sourceRef |
|---|---|---|---|
| Sacré-Cœur | France | 83 m | Wikidata Q28785 P2048 |
| Sainte Chapelle | France | 76 m | Wikidata Q193193 P2048 |
| Abraj Al Bait | Saudi Arabia | 607 m | Wikidata Q189476 P2048 |
| White House | United States | 21 m | Wikidata Q35525 P2048 |
| St. Stephen's Cathedral | Austria | 136 m | Wikidata Q5943 P2048 |
| Saint Isaac's Cathedral | Russia | 102 m | Wikidata Q215423 P2048 |

**Excluded during verification (not draw-rule related)**

- Ambiguous name (another well-known structure in the results has the same name): 1 — Alexander Nevsky Cathedral (also Q568214)
- Duplicate name (lower-ranked copy): 2 — Alexander Nevsky Cathedral, White House
- Generic name without a place (ambiguous): 1 — Olympiastadion
- Height source conflict > max(1%, 2 m): 10 — Amiens Cathedral, Great Wall of China, Cathedral of the Holy Cross and Saint Eulalia, Canterbury Cathedral, Church of Saint-Sulpice, Buddhas of Bamiyan, Hadrian's Wall, Holy Trinity Column in Olomouc, Durham Cathedral, Taipei 101
- Lower than 20 m: 52 — Parthenon (14 m), Temple of Olympian Zeus (17 m), Mask of Agamemnon (0 m), Venus of Willendorf (0 m), Ecstasy of Saint Teresa (4 m), Discobolus (2 m), Western Wall (19 m), Tsar Bell (6 m), Venus de Milo (2 m), Palace of Shaki Khans (10 m), David (5 m), Hollywood Sign (13 m), Wikipedia Monument (2 m), Lenin's Mausoleum (12 m), Moses (2 m), Merlion (9 m), Herschel Space Observatory (8 m), The Little Mermaid (1 m), HMHS Britannic (18 m), Winged Victory of Samothrace (2 m), Pietà (2 m), Tomb of Cyrus the Great (11 m), Wilkinson Microwave Anisotropy Probe (5 m), Victims of Acts of Terror Memorial (3 m), Stolpersteine Project (0 m), … (+27 more)
- No height in a length unit: 1 — Pioneer plaque
- No main height (only statue, pedestal, floor or unlabelled values): 5 — The Motherland Calls, Statue of Unity, Christ the Redeemer, Statue of Liberty, Spring Temple Buddha
- Not a building or monument (P31 names no structure): 1 — Leshan Giant Buddha (daibutsu, cultural heritage of China, archaeological site)
- Not completed (state of use P5817): 1 — Selimiye Mosque
- Settlement, country or micronation (P31): 2 — Santa Maria Maggiore (major basilica, shrine of Our Lady, papal basilica, ecclesiastical district), Boudhanath (stupa, human settlement)

**Null/broken record test: PASS — 0 null or broken records**

### landmarks-built — World Landmarks: Year Completed

- Items: **120** (allowed 100–130)
- sourceNote: Year completed — Wikidata P1619 (official opening) or P571 (inception) via QLever; with several openings the first one is used, and an opening more than 50 years after the inception counts as a later reopening (P571 used); only exact years (time precision ≥ 9), no decade or century estimates. Retrieved 2026-12-15.
- drawRules: `{"allowEqual": false, "minGapAbs": 1}`
- normalSort: `asc` (asc: Oldest → Newest; desc: Newest → Oldest)
- Rules: real structures only — P31 must name a building, tower, palace, temple, church, stadium, statue, monument or similar; settlements, countries, micronations, airports and spaceports always excluded; bridges and dams, demolished or unfinished structures excluded; generic or shared names excluded; sitelinks ≥ 35; no parentheses; exact year only; name must not contain a year
- Query rows: 2631; eligible: 1612; lowest kept sitelinks: 63; property used: P1619: 950, P1619 (earliest of several openings): 14, P571: 614, P571 (P1619 is > 50 years later (reopening)): 39
- Country names: REST Countries short names via ISO code; 2 country entries had no ISO match and kept the Wikidata label

**Key item check**

| check | result | item |
|---|---|---|
| Eiffel Tower | PASS | Eiffel Tower — France — 1889 |
| Burj Khalifa | PASS | Burj Khalifa — United Arab Emirates — 2010 |
| Statue of Liberty | PASS | Statue of Liberty — United States — 1886 |
| Empire State Building | PASS | Empire State Building — United States — 1931 |
| Sydney Opera House | PASS | Sydney Opera House — Australia — 1973 |
| Notre-Dame de Paris | PASS | Notre-Dame de Paris — France — 1163 |

**Must-be-excluded check**

| item | result |
|---|---|
| Homs | PASS — not in pool |
| Principality of Sealand | PASS — not in pool |
| Dong Hoi Airport | PASS — not in pool |

**Lowest 3**

| label | sub | display | sourceRef |
|---|---|---|---|
| Great Pyramid of Giza | Egypt | 2560 BCE | Wikidata Q37200 P571 |
| Karnak Temple Complex | Egypt | 1900 BCE | Wikidata Q522862 P571 |
| Abu Simbel | Egypt | 1274 BCE | Wikidata Q134140 P571 |

**Highest 3**

| label | sub | display | sourceRef |
|---|---|---|---|
| Statue of Unity | India | 2018 | Wikidata Q7604504 P571 |
| Gotthard Base Tunnel | Switzerland | 2016 | Wikidata Q193002 P1619 |
| One World Trade Center | United States | 2014 | Wikidata Q11245 P1619 |

**Random 6 samples**

| label | sub | display | sourceRef |
|---|---|---|---|
| ExxonMobil | United States | 1882 | Wikidata Q156238 P571 |
| Panama Canal | Panama | 1914 | Wikidata Q7350 P1619 |
| St Paul's Cathedral | United Kingdom | 1675 | Wikidata Q173882 P571 |
| Leaning Tower of Pisa | Italy | 1173 | Wikidata Q39054 P571 |
| Bernabéu | Spain | 1947 | Wikidata Q164027 P1619 |
| CN Tower | Canada | 1976 | Wikidata Q134883 P1619 |

**Excluded during verification (not draw-rule related)**

- Airport or spaceport (P31): 43 — Dong Hoi Airport (airport, commercial traffic aerodrome), Tan Son Nhat International Airport (airport, international airport, commercial traffic aerodrome), Da Nang International Airport (international airport, commercial traffic aerodrome, airport), Cam Ranh International Airport (international airport, airport, commercial traffic aerodrome), Cà Mau Airport (commercial traffic aerodrome, airport), London Heathrow Airport (commercial traffic aerodrome, international airport), Amsterdam Schiphol Airport (cadastral populated place in the Netherlands, international airport, commercial traffic aerodrome), Paris-Charles de Gaulle Airport (commercial traffic aerodrome, international airport), Frankfurt Airport (commercial airport, international airport), Baikonur Cosmodrome (Moonport, spaceport, condominium), Ben Gurion Airport (commercial traffic aerodrome, international airport), Domodedovo International Airport (federal aeroport, international airport, commercial traffic aerodrome), John F. Kennedy International Airport (commercial traffic aerodrome, international airport), Dubai International Airport (airbase, commercial traffic aerodrome, international airport), Sheremetyevo International Airport (airport, international airport, federal aeroport, commercial traffic aerodrome), Kennedy Space Center (NASA facility, Moonport, research institute, spaceport), Beijing Capital International Airport (commercial traffic aerodrome, international airport), Singapore Changi Airport (commercial traffic aerodrome, airport, international airport), Madrid–Barajas Airport (international airport, commercial traffic aerodrome), Atatürk Airport (aerodrome), Tokyo International Airport (airport, commercial traffic aerodrome, international airport), Hartsfield–Jackson Atlanta International Airport (commercial traffic aerodrome, airport, international airport), Kansai International Airport (artificial island airport, commercial traffic aerodrome, international airport), London Gatwick Airport (international airport, commercial traffic aerodrome), Brussels Airport (commercial traffic aerodrome, international airport), … (+18 more)
- Ambiguous name with parentheses: 2 — Arch of Septimius Severus (Roman Forum), Sarajevo International Airport (SJJ)
- Conflicting years in P1619 / P571 (no preferred value): 15 — Gur-e Amir, Siegfried Line, Cluny Abbey, Frederiksborg Palace, Seville Cathedral, University of California, Santa Barbara, Grand Mosque of Paris, Big Ben, Namdaemun, Basilica of Santa Maria Novella, Akershus Fortress, Saudi Aramco, Santa Maria del Popolo, mask of Tutankhamun, Fort Dodge
- Date not exact to the year (decade/century estimate): 139 — Chufut-Kale, Parthenon, Louvre Palace, Mask of Agamemnon, Solovetsky Monastery, St. Mary's Basilica in Kraków, Khor Virap, Takht-e Soleyman, Great Wall of China, Jvari, The Great Sphinx, Acropolis of Athens, Cave of Altamira, Discobolus, House of the Virgin Mary, Venus de Milo, Bojnice Castle, Hildesheim Cathedral, Mount Etna, Zvartnots Cathedral, Abbey Church of Saint-Savin-sur-Gartempe, David, Behistun inscription, Roman Forum, Basilica of Saint-Denis, … (+114 more)
- Duplicate name (lower-ranked copy): 5 — Blue Mosque, Alexander Nevsky Cathedral, Red Bull Arena, White House, Olympic Stadium
- Generic name without a place (ambiguous): 1 — Olympiastadion
- Name contains a year (would give the answer away): 1 — Saitama Stadium 2002
- Not a building or monument (P31 names no structure): 39 — Louvre Museum (archaeological museum, art museum), Musée d'Orsay (national museum, art museum), British Museum (charitable organization, art museum, museum, non-departmental public body, national museum), Auckland Grammar School (grammar school, secondary school, public school, boarding school), avenue des Champs-Élysées (avenue, boulevard), Starbucks (café chain), Israel Museum (art museum, national museum, nonprofit organization), Camp Nou (association football venue), Central Park (urban park), Heidelberg University (University of Excellence, open-access publisher, public research university, comprehensive university), Old Trafford (association football venue), Hadrian's Wall (Roman limes, cordon, Roman archaeological site, international border), Museo del Prado (national museum, art museum, tourist destination, organization), Tiananmen Square (square), Anfield (association football venue), Disneyland (theme park, resort), Emirates Stadium (association football venue), Stamford Bridge (association football venue), Paulista Avenue (avenue), Times Square (square, neighborhood), Trafalgar Square (square), Maginot Line (defense line), Rams Park (association football venue), H&M (business, fashion label, brick and mortar, clothing store chain, public company), London Stadium (rugby union venue, baseball venue, association football venue, rugby league venue), … (+14 more)
- Not completed (state of use P5817): 3 — Munich Olympic Stadium, Selimiye Mosque, Fehmarn Belt fixed link
- Opening date is a later reopening and the inception (P571) has no usable exact year: 4 — Frauenkirche, Reims Cathedral, Ca' d'Oro, Roman Theatre of Orange
- Settlement, country or micronation (P31): 15 — Vatican City (tourist destination, enclave, religious complex, city-state, sovereign state, confessional state, successor state, country, sacerdotal state, institutional complex, landlocked country, urban area), Malmö (big city, urban area in Sweden, seaport, city), Acapulco (port city, city, seaside resort, locality of Mexico, big city), Homs (populated place in Syria, big city, tell), Principality of Sealand (artificial island, small states, offshore construction, micronation, principality), Kremlin (official residence, architectural landmark, kremlin, historic district, government building), Kumamoto (fortified town, prefectural capital of Japan, city of Japan, big city, city for international conferences and tourism, city designated by government ordinance), Świnoujście (outport, port city, city with powiat rights in Poland, spa town, border city), Fatehpur Sikri (Municipal council (India), city, fort), Aktobe (big city, administrative centre, city of regional significance, fortress, city), Ostend (port city, centre city, Belgian municipality with the title of city, seaside resort, municipality of Belgium), Hakodate (port city, core city of Japan, big city, fortified town, city of Japan), Anapa (seaside resort, port city, city/town in Russia, city or town), Callao (seaport, city, big city), Area 51 (region associated with claims of anomalous or paranormal events, airbase, military restricted area)

**Null/broken record test: PASS — 0 null or broken records**

### historical-events — Historical Events

- Items: **120** (allowed 100–130)
- sourceNote: Year — Wikidata via QLever. Start year used for multi-year events (P580 when both a start P580 and an end P582 exist); otherwise P585 (point in time), else P580, else P619 (launch date for spaceflights). Only exact years (time precision ≥ 9) from 776 BCE to 2020. Retrieved 2026-12-15.
- drawRules: `{"allowEqual": false, "minGapAbs": 1}`
- normalSort: `asc` (asc: Earliest → Most recent; desc: Most recent → Earliest)
- Rules: wars, battles, revolutions, treaties, disasters, spaceflights and other historical events; items that are only periods, eras or centuries excluded (an event that is also typed as a period stays); sports, festivals, ceremonies and elections excluded; mythological or legendary events and years before 776 BCE excluded; events after 2020, genocides, massacres and assassination attempts excluded; names longer than 45 characters excluded; sitelinks ≥ 40
- Query rows: 2069; eligible: 824; lowest kept sitelinks: 75; property used: P580: 50, P580 (start of multi-year event): 434, P585: 318, P619: 30
- Multi-year events in the pool shown with their start year: 83
- `sub` falls back to 'Historical Event' for 14 items

**Key item check**

| check | result | item |
|---|---|---|
| Moon Landing | PASS | Apollo 11 — Spaceflight — 1969 |
| Fall of the Berlin Wall | FAIL | not in pool |
| French Revolution | PASS | French Revolution — Revolution — 1789 |
| World War II | PASS | World War II — World War — 1939 |
| Vietnam War | PASS | Vietnam War — War — 1955 |
| Treaty of Versailles | PASS | Treaty of Versailles — Treaty — 1919 |

**Must-be-excluded check**

| item | result |
|---|---|
| Trojan War | PASS — not in pool |
| Gaza genocide | PASS — not in pool |
| Attempted assassination of Donald Trump in Pennsylvania | PASS — not in pool |
| Twelve-Day War | PASS — not in pool |

**Missing key item trace (live Wikidata via QLever)**

- Fall of the Berlin Wall: fall of the Berlin Wall (Q69163529, 39 sitelinks) — P31: historical event, demolition — dates: P585 1989 (precision 11) — not returned by the category query (its classes or date properties are outside the query)

**Lowest 3**

| label | sub | display | sourceRef |
|---|---|---|---|
| Greco-Persian Wars | Historical Event | 499 BCE | Wikidata Q76026 P580 |
| Battle of Marathon | Battle | 490 BCE | Wikidata Q31900 P585 |
| Battle of Thermopylae | Battle | 480 BCE | Wikidata Q131969 P585 |

**Highest 3**

| label | sub | display | sourceRef |
|---|---|---|---|
| Christchurch mosque shootings | Terrorist Attack | 2019 | Wikidata Q62066211 P585 |
| COVID-19 pandemic | Pandemic | 2019 | Wikidata Q81068910 P580 |
| Paris Agreement | Treaty | 2015 | Wikidata Q21707860 P585 |

**Random 6 samples**

| label | sub | display | sourceRef |
|---|---|---|---|
| Russo-Japanese War | War | 1904 | Wikidata Q159950 P580 |
| Cuban Missile Crisis | Crisis | 1962 | Wikidata Q128160 P580 |
| Battle of Stalingrad | Battle | 1942 | Wikidata Q38789 P580 |
| Apollo 11 | Spaceflight | 1969 | Wikidata Q43653 P619 |
| American Revolutionary War | Revolution | 1775 | Wikidata Q40949 P580 |
| Arab–Israeli conflict | Conflict | 1948 | Wikidata Q8669 P580 |

**Excluded during verification (not draw-rule related)**

- After 2020 (too recent for the pool): 37 — January 6 United States Capitol attack (2021), Fall of Kabul (2021), prelude to the Russian invasion of Ukraine (2021), Myanmar Civil War (2021), full-scale Russo-Ukrainian war (2022), Snake Island campaign (2022), Siege of Mariupol (2022), Battle of Bakhmut (2022), Robb Elementary School shooting (2022), assassination of Shinzō Abe (2022), coronation of Charles III and Camilla (2023), Mahsa Amini protests (2022), Itaewon Halloween crowd crush (2022), Sudanese civil war (2023), Titan submersible implosion (2023), Wagner Group rebellion (2023), Gaza War (2023), October 7 attacks (2023), Crocus City Hall attack (2024), Kursk campaign (2024), Operation Spiderweb (2025), Operation Rising Lion (2025), Twelve-Day War (2025), assassination of Charlie Kirk (2025), assassination of Ali Khamenei (2026), … (+12 more)
- Ambiguous name with parentheses: 6 — Treaty of Paris (1763), Gaza War (2008–2009), War in Afghanistan (2001–2021), Romanian Revolution (1989), Treaty of Paris (1783), Treaty of Paris (1898)
- Before 776 BCE (legendary or unverifiable date): 2 — Battle of Kadesh (1274 BCE), Trojan War (1258 BCE)
- Conflicting years in P580 / P585 / P619 (no preferred value): 1 — War of Attrition
- Conflicting years in P585 / P580 / P619 (no preferred value): 6 — Treaty of Amiens, Mongol invasions of Japan, Conquest of Mecca, Google I/O, jubilee, Battle of Covadonga
- Date in the future: 1 — Artemis III (2027)
- Date not exact to the year (decade/century estimate): 3 — neolithic revolution, climate change denial, nuclear warfare
- Duplicate name (lower-ranked copy): 8 — Bloody Sunday, Western Front, Treaty of Paris, Treaty of Paris, Treaty of London, Siege of Jerusalem, Treaty of Bucharest, Treaty of London
- Long period or era (not a single event): 1 — Reconstruction Era
- Name contains a year (would give the answer away): 212 — Aegean Sea earthquake of 2020, 2009 swine flu pandemic, Eurovision Song Contest 2002, Eurovision Song Contest 2003, Eurovision Song Contest 2004, Eurovision Song Contest 2005, Eurovision Song Contest 2006, Eurovision Song Contest 2007, Eurovision Song Contest 2008, Eurovision Song Contest 2009, Eurovision Song Contest 2010, Eurovision Song Contest 2011, Eurovision Song Contest 2012, Eurovision Song Contest 2013, Wikipedia Asian Month 2021, Treaty of Berlin of 1878, 2021 Myanmar coup d'état, 2021 Suez Canal obstruction, 2021 Israel–Palestine crisis, 2021 Taliban offensive, 2021 European floods, Eurovision Song Contest 2023, 2003 invasion of Iraq, 7 July 2005 London bombings, 2021 Kabul airport attack, … (+187 more)
- Name longer than 45 characters: 16 — European Charter for Regional or Minority Languages, Convention on the Rights of Persons with Disabilities, attempted assassination of Donald Trump in Pennsylvania, Treaty on the Final Settlement with Respect to Germany, Convention on preventing and combating violence against women and domestic violence, Treaty on the Non-Proliferation of Nuclear Weapons, United Nations Framework Convention on Climate Change, United Nations Convention on the Law of the Sea, Berne Convention for the Protection of Literary and Artistic Works, Convention on the Elimination of All Forms of Discrimination against Women, International Covenant on Civil and Political Rights, wedding of Prince William and Catherine Middleton, Massacres of Poles in Volhynia and Eastern Galicia, International Convention on the Elimination of All Forms of Racial Discrimination, Stockholm Convention on Persistent Organic Pollutants, Rome Statute of the International Criminal Court
- Not a historical event (sport, festival, ceremony, media, election ...): 9 — Eurovision Song Contest (music competition, television franchise), April Fools' Day (recurring event, annual commemoration), Golden Globes (group of awards, television award, film award, award), Pulitzer Prize (literary award, group of awards, science award, journalism prize), Oktoberfest (folk festival), Miss Universe (female beauty pageant, beauty contest), Palme d'Or (Cannes Film Festival Awards), space race (race to space, competition, space exploration), Nativity of Jesus (childbirth, historical event, gospel episode, artistic theme)
- Sensitive event (genocide, massacre or assassination attempt): 25 — Wounded Knee Massacre, Bucha massacre, Deir Yassin massacre, Gaza genocide, Katyn massacre, St. Bartholomew's Day massacre, Srebrenica massacre, My Lai Massacre, Nanjing Massacre, Sabra and Shatila massacre, Jallianwala Bagh massacre, Boston Massacre, Khojaly Massacre, Munich massacre, Circassian genocide, Rohingya genocide, Cambodian genocide, Herero and Nama genocide, Columbine High School massacre, Nepalese royal massacre, Sharpeville massacre, Armenian Genocide, Genocide Convention, The Holocaust (state crime, genocide, hate crime, racism, ethnic violence, crime against humanity, key event), Holodomor (communist crime, famine, mass killings under communist regimes, genocide)

**Null/broken record test: PASS — 0 null or broken records**

### inventions — Famous Inventions & Discoveries

- Items: **100** (allowed 80–120)
- sourceNote: Year — Wikidata P575 (time of discovery or invention), else P571 (inception) via QLever; only exact years (time precision ≥ 9) from 1400 on. Retrieved 2026-12-15.
- drawRules: `{"allowEqual": false, "minGapAbs": 1}`
- normalSort: `asc` (asc: Earliest → Most recent; desc: Most recent → Earliest)
- Rules: items with P575, a discoverer/inventor (P61), or a dated (P571) subclass of tool, machine or device; chemical elements, astronomical objects, taxa, places and people excluded; diseases, viruses, food, drink, clothing, natural features, policies, archaeological finds and companies excluded; sitelinks ≥ 30; year ≥ 1400
- Query rows: 1015; eligible: 810; lowest kept sitelinks: 84; property used: P571: 320, P575: 491
- `sub` falls back to 'Technology' for 8 items

**Key item check**

| check | result | item |
|---|---|---|
| Penicillin | PASS | Penicillin — Medicine — 1928 |
| Telephone | PASS | Telephone — Communication — 1876 |
| Telescope | PASS | Telescope — Astronomy — 1607 |
| World Wide Web | PASS | World Wide Web — Computing — 1989 |
| Printing press | FAIL | not in pool |
| Light bulb | FAIL | not in pool |

**Must-be-excluded check**

| item | result |
|---|---|
| COVID-19 | PASS — not in pool |
| Bikini | PASS — not in pool |

**Missing key item trace (live Wikidata via QLever)**

- Printing press: printing press (Q144334, 80 sitelinks) — P31: product — dates: P575 1439 (precision 9) — returned by the category query but not selected (ranked below the target)
- Light bulb: no Wikidata item with this English label and ≥ 20 sitelinks

**Lowest 3**

| label | sub | display | sourceRef |
|---|---|---|---|
| Rifle | Weapons | 1410 | Wikidata Q124072 P575 |
| Newspaper | Communication | 1605 | Wikidata Q11032 P575 |
| Telescope | Astronomy | 1607 | Wikidata Q4213 P571 |

**Highest 3**

| label | sub | display | sourceRef |
|---|---|---|---|
| Higgs boson | Physics | 2012 | Wikidata Q402 P575 |
| iPod | Technology | 2001 | Wikidata Q9479 P571 |
| Emoji | Communication | 1999 | Wikidata Q1049294 P575 |

**Random 6 samples**

| label | sub | display | sourceRef |
|---|---|---|---|
| Car | Transport | 1884 | Wikidata Q1420 P575 |
| Positron | Physics | 1932 | Wikidata Q3229 P575 |
| Volleyball | Games and Sport | 1895 | Wikidata Q1734 P575 |
| Internet | Computing | 1969 | Wikidata Q75 P571 |
| Köppen climate classification | Technology | 1884 | Wikidata Q124095 P571 |
| Fermat's Last Theorem | Mathematics | 1638 | Wikidata Q132469 P575 |

**Excluded during verification (not draw-rule related)**

- Ambiguous name with parentheses: 5 — iPhone SE (3rd generation), poly(methyl methacrylate), iPad (3rd generation), 80 cm K (E), cheongsam (qipao)
- Before 1400 (ancient or undatable): 25 — tangent (1092), go (2255 BCE), paper (141 BCE), Hippodamian Plan (2600 BCE), bomb (1221), button (1200), seismometer (132), scurvy (2000 BCE), land mine (1277), Greek fire (672), Linear B (1450 BCE), hydroponics (304), Vinland (1000), lyre (3200 BCE), complaint tablet to Ea-nāṣir (1750 BCE), cesarean section (320 BCE), Linear A (1800 BCE), glasses (1270), cuneiform (3000 BCE), banknote (618), chicken or the egg (322 BCE), oracle bone script (1500 BCE), shirt (3000 BCE), cannon (1326), G/g (230 BCE)
- Conflicting years in P575 / P571 (no preferred value): 14 — animation, Iron Cross, phonograph record, amylase, cellophane, Waldorf salad, 7 Up, macadam, movie camera, revised Hepburn romanization, length contraction, portland cement, SVT, hair clipper
- Date not exact to the year (decade/century estimate): 78 — instant noodles, morning star, Hammond organ, daifuku, chicken nugget, Fluxus, cylinder seal, Dunbar's number, rice cooker, flip book, acupuncture, gunpowder, kilt, tank destroyer, seal, potato, biathlon, caravel, bayonet, xerography, stroboscope, catapult, Gospel of Judas, ukiyo-e, gnome, … (+53 more)
- Duplicate name (lower-ranked copy): 1 — transformer
- Name contains a year (would give the answer away): 3 — IEEE 1394, Nokia 1100, Nokia 1110
- Not an invention or discovery: archaeological find: 1 — Rosetta Stone (bilingual inscription)
- Not an invention or discovery: clothing or fashion: 1 — bikini (female swimwear)
- Not an invention or discovery: disease, virus or pandemic: 4 — COVID-19 (emerging communicable disease), HIV/AIDS (HIV/AIDS), Ebola hemorrhagic fever (Ebola hemorrhagic fever), HIV (HIV)
- Not an invention or discovery: food or drink: 2 — Coca-Cola (Coca-Cola), Pepsi (cola)
- Not an invention or discovery: place, natural feature or geologic period: 1 — atoll (atoll)
- Not an invention or discovery: policy or ideology: 1 — apartheid (racial segregation)

**Null/broken record test: PASS — 0 null or broken records**
