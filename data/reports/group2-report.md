# SixUp — Group 2 (History, Science and Architecture) Verification Report

- Status: **PASSED with warnings**
- Generated (UTC): 2026-12-15T18:50:22Z
- Generator: scripts/fetch_group2_history_science.py v1.2.1
- Pool rule: no item is removed for small gaps or equal values; the game engine applies `drawRules` when drawing cards.
- Dates: only Wikidata time precision ≥ 9 (exact year); BCE years are negative (e.g. -438 = 438 BCE).

## Warnings

- inventions check: 'Printing press' is not in the pool (see exclusions)

## Summary

| category | items | allowed | drawRules | null/broken |
|---|---|---|---|---|
| chemical-elements | 80 | 75–85 | `{"allowEqual": false, "minGapAbs": 1}` | 0 (PASS) |
| solar-system-bodies | 45 | 35–50 | `{"allowEqual": false, "minGapPct": 5}` | 0 (PASS) |
| landmarks-height | 120 | 100–130 | `{"allowEqual": false, "minGapPct": 3}` | 0 (PASS) |
| landmarks-built | 120 | 100–130 | `{"allowEqual": false, "minGapAbs": 1}` | 0 (PASS) |
| historical-events | 120 | 100–130 | `{"allowEqual": false, "minGapAbs": 1}` | 0 (PASS) |
| inventions | 120 | 80–120 | `{"allowEqual": false, "minGapAbs": 1}` | 0 (PASS) |

## Raw source digests (data/raw/ is not committed)

| source | retrieved (UTC) | bytes | SHA-256 |
|---|---|---|---|
| PubChem PUG REST periodic table (official NCBI API) | 2026-12-15T18:50:22Z | 44,490 | `6abc1932a117fccc4c61bf9cdbcf96a0355beac82cddba82bd436e6ce4aee72a` |
| QLever Wikidata SPARQL: chemical elements (P1086) [direct wikibase:sitelinks] | 2026-12-15T18:50:23Z | 1,267,171 | `2862e47ec24691049d5c7c4c4f663c03c9a6e9af7cc84d1d32cfcb9340e44403` |
| QLever Wikidata SPARQL: solar system bodies (P2386, P2120) [direct wikibase:sitelinks] | 2026-12-15T18:50:30Z | 1,190,381 | `92343be0424f13e4ee82ebf9e3b5a7878c5a9cde232e818690bf812425588a5c` |
| QLever Wikidata SPARQL: solar body classes (P31) (batch 1, 150 items) | 2026-12-15T18:50:30Z | 20,681 | `21cb820e85de82ec60d5c9dae3ae3c98d4a7437583cc9adaab01082c46d6ae29` |
| REST Countries v3.1 source file (official GitLab repository) | 2026-12-15T18:50:31Z | 1,475,287 | `8209daa9fd26e842e84992739dfbfb272566b60357a6ee760955bb4e9f2cc18e` |
| QLever Wikidata SPARQL: landmark heights (P2048) [direct wikibase:sitelinks] | 2026-12-15T18:50:33Z | 242,785 | `79494bb99f780aca02634880ee611c88f1d49f28bf34ae4317cfed99bea7383e` |
| QLever Wikidata SPARQL: landmark classes (P31) (batch 1, 140 items) | 2026-12-15T18:50:33Z | 21,154 | `396d66a8c993ba9f5545e2e624821367dd77954aab8f004ddf7a32a16fbc6904` |
| QLever Wikidata SPARQL: landmark countries P17 (batch 1, 140 items) | 2026-12-15T18:50:34Z | 33,749 | `172b70f19c8ec8f8e507d4caefeb35e47198672da2f7f6ce3cf515a5010c45b3` |
| QLever Wikidata SPARQL: landmark opening / inception dates (P1619, P571) [direct wikibase:sitelinks] | 2026-12-15T18:50:36Z | 1,783,356 | `24b2ce66b798e0c9419b81b5414d54e76232bd002933ae754c08bc5b32dee2a1` |
| QLever Wikidata SPARQL: landmark classes (P31) (batch 2, 99 items) | 2026-12-15T18:50:37Z | 15,935 | `1a5b8de7726de5ff4bdd6ebdf4500f95f0225d224a232a4f7ec489836042aeca` |
| QLever Wikidata SPARQL: landmark countries P17 (batch 2, 99 items) | 2026-12-15T18:50:38Z | 24,350 | `b2e57e3c8c64b100ec872c041a27843756ebbad9b1d443185bc5d85dbf63516f` |
| QLever Wikidata SPARQL: landmark classes (P31) (batch 3, 47 items) | 2026-12-15T18:50:39Z | 7,674 | `b21315d4e4544b53e0f111fff6325b28a840ffa7868b6f66b2e54a1a0dc31ef3` |
| QLever Wikidata SPARQL: landmark countries P17 (batch 3, 47 items) | 2026-12-15T18:50:39Z | 11,418 | `81c0ecf39bfac72d3c615ad08e0b1bfc83d2cf7e82ce15f80cc8dc36b66c0242` |
| QLever Wikidata SPARQL: landmark classes (P31) (batch 4, 32 items) | 2026-12-15T18:50:40Z | 5,075 | `3d2c602bb37db138b2f41f44b10407136edd3fb25f3db269cccf1118c5f0c6e0` |
| QLever Wikidata SPARQL: landmark countries P17 (batch 4, 32 items) | 2026-12-15T18:50:40Z | 7,805 | `04182781014378001ee6f0f7b518e1b81ae4109290cdcc521085e754abe03d00` |
| QLever Wikidata SPARQL: historical events (P585, P580, P582, P619) [direct wikibase:sitelinks] | 2026-12-15T18:50:44Z | 1,378,159 | `0e41e0a6e339ccfe3a08f68050ce1db1a7e6213105a9a07d6a36abb23029f1e8` |
| QLever Wikidata SPARQL: event classes (P31) (batch 1, 140 items) | 2026-12-15T18:50:44Z | 18,728 | `b26380d1d572fe8de7e81d46db9fbb1f92b632448ac475011f875145c2644c2a` |
| QLever Wikidata SPARQL: inventions and discoveries (P575, P571) [direct wikibase:sitelinks] | 2026-12-15T18:50:48Z | 667,048 | `0733703d0d8df43e5e14f4e35f462b3d3c49b5cf081865d4e46e19fa4a9abc2b` |
| QLever Wikidata SPARQL: invention classes (P31, P279) (batch 1, 140 items) | 2026-12-15T18:50:49Z | 23,432 | `8241e5b76aaa334a49fe0cd67506f487d5d7f8da4ab7eb329c6073a7f7570450` |
| QLever Wikidata SPARQL: missing key item trace (inventions) | 2026-12-15T18:51:00Z | 703 | `e69b3b740c1c75caba6ae4cba1aff090e9d59640b1e7a2fe61788393d6c8fc55` |
| QLever Wikidata SPARQL: missing key item classes (inventions) (batch 1, 1 items) | 2026-12-15T18:51:00Z | 241 | `0515e23c8496ce1ab506007af2e3eed98c9887707b1059d7d75ccf1f607adf62` |

## SPARQL attempts (QLever)

- QLever Wikidata SPARQL: chemical elements (P1086) [direct wikibase:sitelinks]: 4894 rows (HTTP 200)
- QLever Wikidata SPARQL: solar system bodies (P2386, P2120) [direct wikibase:sitelinks]: 1550 rows (HTTP 200)
- QLever Wikidata SPARQL: solar body classes (P31) (batch 1, 150 items): 150 rows (HTTP 200)
- QLever Wikidata SPARQL: landmark heights (P2048) [direct wikibase:sitelinks]: 383 rows (HTTP 200)
- QLever Wikidata SPARQL: landmark classes (P31) (batch 1, 140 items): 140 rows (HTTP 200)
- QLever Wikidata SPARQL: landmark countries P17 (batch 1, 140 items): 140 rows (HTTP 200)
- QLever Wikidata SPARQL: landmark opening / inception dates (P1619, P571) [direct wikibase:sitelinks]: 2631 rows (HTTP 200)
- QLever Wikidata SPARQL: landmark classes (P31) (batch 2, 99 items): 99 rows (HTTP 200)
- QLever Wikidata SPARQL: landmark countries P17 (batch 2, 99 items): 101 rows (HTTP 200)
- QLever Wikidata SPARQL: landmark classes (P31) (batch 3, 47 items): 47 rows (HTTP 200)
- QLever Wikidata SPARQL: landmark countries P17 (batch 3, 47 items): 47 rows (HTTP 200)
- QLever Wikidata SPARQL: landmark classes (P31) (batch 4, 32 items): 32 rows (HTTP 200)
- QLever Wikidata SPARQL: landmark countries P17 (batch 4, 32 items): 32 rows (HTTP 200)
- QLever Wikidata SPARQL: historical events (P585, P580, P582, P619) [direct wikibase:sitelinks]: 2069 rows (HTTP 200)
- QLever Wikidata SPARQL: event classes (P31) (batch 1, 140 items): 140 rows (HTTP 200)
- QLever Wikidata SPARQL: inventions and discoveries (P575, P571) [direct wikibase:sitelinks]: 1015 rows (HTTP 200)
- QLever Wikidata SPARQL: invention classes (P31, P279) (batch 1, 140 items): 140 rows (HTTP 200)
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
- Query rows: 383; eligible: 258; lowest kept sitelinks: 47; height basis: architectural: 17, architectural, latest point in time: 1, other: 7, tip: 8, unqualified: 227

**Key item check**

| check | result | item |
|---|---|---|
| Eiffel Tower | PASS | Eiffel Tower — France — 300 m |
| Burj Khalifa | PASS | Burj Khalifa — United Arab Emirates — 828 m |
| Big Ben | PASS | Big Ben — United Kingdom — 96 m |
| Leaning Tower of Pisa | PASS | Leaning Tower of Pisa — Italy — 58 m |

**Must-be-excluded check**

| item | result |
|---|---|
| Statue of Liberty | PASS — not in pool |
| Olympiastadion | PASS — not in pool |
| Empire State Building | PASS — not in pool |
| ExxonMobil | PASS — not in pool |

**Height statements of key landmarks** (height choice; class, name and statue checks come after it)

- Eiffel Tower: 300.0 m [architectural: architectural height]; 330.0 m [tip: height to pinnacle] preferred → 300.0 m (architectural)
- Empire State Building: 453.0 m [architectural: architectural height]; 457.2 m [tip: height to pinnacle] → excluded: Upstream Wikidata height data is factually incorrect (lists 453 m)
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
| Panthéon | France | 83 m | Wikidata Q188856 P2048 |
| Sainte Chapelle | France | 76 m | Wikidata Q193193 P2048 |
| Abraj Al Bait | Saudi Arabia | 607 m | Wikidata Q189476 P2048 |
| White House | United States | 21 m | Wikidata Q35525 P2048 |
| London Eye | United Kingdom | 135 m | Wikidata Q160659 P2048 |
| Berlin Cathedral | Germany | 98 m | Wikidata Q154563 P2048 |

**Excluded during verification (not draw-rule related)**

- Ambiguous name (another well-known structure in the results has the same name): 1 — Alexander Nevsky Cathedral (also Q568214)
- Duplicate name (lower-ranked copy): 2 — Alexander Nevsky Cathedral, White House
- Generic name without a place (ambiguous): 1 — Olympiastadion
- Height source conflict > max(1%, 2 m): 10 — Amiens Cathedral, Great Wall of China, Cathedral of the Holy Cross and Saint Eulalia, Canterbury Cathedral, Church of Saint-Sulpice, Buddhas of Bamiyan, Hadrian's Wall, Holy Trinity Column in Olomouc, Durham Cathedral, Taipei 101
- Lower than 20 m: 52 — Parthenon (14 m), Temple of Olympian Zeus (17 m), Mask of Agamemnon (0 m), Venus of Willendorf (0 m), Ecstasy of Saint Teresa (4 m), Discobolus (2 m), Western Wall (19 m), Tsar Bell (6 m), Venus de Milo (2 m), Palace of Shaki Khans (10 m), David (5 m), Hollywood Sign (13 m), Wikipedia Monument (2 m), Lenin's Mausoleum (12 m), Moses (2 m), Merlion (9 m), Herschel Space Observatory (8 m), The Little Mermaid (1 m), HMHS Britannic (18 m), Winged Victory of Samothrace (2 m), Pietà (2 m), Tomb of Cyrus the Great (11 m), Wilkinson Microwave Anisotropy Probe (5 m), Victims of Acts of Terror Memorial (3 m), Stolpersteine Project (0 m), … (+27 more)
- No height in a length unit: 1 — Pioneer plaque
- No main height (only statue, pedestal, floor or unlabelled values): 5 — The Motherland Calls, Statue of Unity, Christ the Redeemer, Statue of Liberty, Spring Temple Buddha
- Not a building or monument (P31 names no structure): 2 — Leshan Giant Buddha (archaeological site, cultural heritage of China, daibutsu), Peace Palace (courthouse)
- Not completed (state of use P5817): 1 — Selimiye Mosque
- Settlement, country or micronation (P31): 2 — Santa Maria Maggiore (major basilica, shrine of Our Lady, papal basilica, ecclesiastical district), Boudhanath (stupa, human settlement)
- Upstream Wikidata height data is factually incorrect (lists 453 m): 1 — Empire State Building (Q9188)

**Null/broken record test: PASS — 0 null or broken records**

### landmarks-built — World Landmarks: Year Built

- Items: **120** (allowed 100–130)
- sourceNote: Year built — Wikidata P1619 (official opening) or P571 (inception) via QLever; with several openings the first one is used, and an opening more than 50 years after the inception counts as a later reopening (P571 used); only exact years (time precision ≥ 9), no decade or century estimates. Retrieved 2026-12-15.
- drawRules: `{"allowEqual": false, "minGapAbs": 1}`
- normalSort: `asc` (asc: Oldest → Newest; desc: Newest → Oldest)
- Rules: real structures only — P31 must name a building, tower, palace, temple, church, stadium, statue, monument or similar; settlements, countries, micronations, airports and spaceports always excluded; bridges and dams, demolished or unfinished structures excluded; generic or shared names excluded; sitelinks ≥ 35; no parentheses; exact year only; name must not contain a year
- Query rows: 2631; eligible: 1612; lowest kept sitelinks: 61; property used: P1619: 950, P1619 (earliest of several openings): 14, P571: 614, P571 (P1619 is > 50 years later (reopening)): 39
- Country names: REST Countries short names via ISO code; 3 country entries had no ISO match and kept the Wikidata label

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
| ExxonMobil | PASS — not in pool |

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
| Palais Garnier | France | 1875 | Wikidata Q187840 P1619 |
| Panama Canal | Panama | 1914 | Wikidata Q7350 P1619 |
| Taj Mahal | India | 1653 | Wikidata Q9141 P1619 |
| Chartres Cathedral | France | 1145 | Wikidata Q180274 P571 |
| Bernabéu | Spain | 1947 | Wikidata Q164027 P1619 |
| Rock and Roll Hall of Fame | United States | 1983 | Wikidata Q179191 P1619 |

**Excluded during verification (not draw-rule related)**

- Airport or spaceport (P31): 45 — Dong Hoi Airport (airport, commercial traffic aerodrome), Tan Son Nhat International Airport (airport, international airport, commercial traffic aerodrome), Da Nang International Airport (international airport, commercial traffic aerodrome, airport), Cam Ranh International Airport (airport, commercial traffic aerodrome, international airport), Cà Mau Airport (commercial traffic aerodrome, airport), London Heathrow Airport (international airport, commercial traffic aerodrome), Amsterdam Schiphol Airport (cadastral populated place in the Netherlands, international airport, commercial traffic aerodrome), Paris-Charles de Gaulle Airport (commercial traffic aerodrome, international airport), Frankfurt Airport (international airport, commercial airport), Baikonur Cosmodrome (condominium, spaceport, Moonport), Ben Gurion Airport (international airport, commercial traffic aerodrome), Domodedovo International Airport (federal aeroport, international airport, commercial traffic aerodrome), John F. Kennedy International Airport (international airport, commercial traffic aerodrome), Dubai International Airport (airbase, commercial traffic aerodrome, international airport), Sheremetyevo International Airport (federal aeroport, commercial traffic aerodrome, international airport, airport), Kennedy Space Center (spaceport, Moonport, research institute, NASA facility), Beijing Capital International Airport (international airport, commercial traffic aerodrome), Singapore Changi Airport (international airport, airport, commercial traffic aerodrome), Madrid–Barajas Airport (international airport, commercial traffic aerodrome), Atatürk Airport (aerodrome), Tokyo International Airport (airport, commercial traffic aerodrome, international airport), Hartsfield–Jackson Atlanta International Airport (commercial traffic aerodrome, airport, international airport), Kansai International Airport (international airport, commercial traffic aerodrome, artificial island airport), London Gatwick Airport (commercial traffic aerodrome, international airport), Brussels Airport (international airport, commercial traffic aerodrome), … (+20 more)
- Ambiguous name with parentheses: 2 — Arch of Septimius Severus (Roman Forum), Sarajevo International Airport (SJJ)
- Company, organisation or brand (P31): 17 — British Museum (charitable organization, non-departmental public body, national museum, art museum, museum), Starbucks (café chain), Metropolitan Museum of Art (nonprofit organization, production company, publishing house, art museum), Israel Museum (national museum, art museum, nonprofit organization), Museo del Prado (organization, tourist destination, art museum, national museum), British Library (nonprofit organization, non-departmental public body, library building, reference library, national library, research library, universal library), Bolshoi Theatre (organization, theatre company, theatre building), ExxonMobil (gas station chain, enterprise, public company, business, multinational corporation, oil company), H&M (fashion label, clothing store chain, brick and mortar, public company, business), Rijksmuseum (national museum, art museum, history museum, data set, production company), Museum of Modern Art (nonprofit organization, museum of modern art, art museum, production company, museum, museum building), TotalEnergies (oil company, business, enterprise, multinational corporation, gas station chain), Imperial College London (public research university, university, educational organization, building), Bible Lands Museum (nonprofit organization, archaeological museum), Uniqlo (clothing store chain, fashion label, brick and mortar, business, enterprise), Zara (clothing store chain, perfume brand, brick and mortar), Yad Vashem (memorial, production team, statutory corporation, publishing house, documentation centre, museum, research institute, history museum, archives)
- Conflicting years in P1619 / P571 (no preferred value): 15 — Gur-e Amir, Siegfried Line, Cluny Abbey, Frederiksborg Palace, Seville Cathedral, University of California, Santa Barbara, Grand Mosque of Paris, Big Ben, Namdaemun, Basilica of Santa Maria Novella, Akershus Fortress, Saudi Aramco, Santa Maria del Popolo, mask of Tutankhamun, Fort Dodge
- Date not exact to the year (decade/century estimate): 139 — Chufut-Kale, Parthenon, Louvre Palace, Mask of Agamemnon, Solovetsky Monastery, St. Mary's Basilica in Kraków, Khor Virap, Takht-e Soleyman, Great Wall of China, Jvari, The Great Sphinx, Acropolis of Athens, Cave of Altamira, Discobolus, House of the Virgin Mary, Venus de Milo, Bojnice Castle, Hildesheim Cathedral, Mount Etna, Zvartnots Cathedral, Abbey Church of Saint-Savin-sur-Gartempe, David, Behistun inscription, Roman Forum, Basilica of Saint-Denis, … (+114 more)
- Duplicate name (lower-ranked copy): 5 — Blue Mosque, Alexander Nevsky Cathedral, Red Bull Arena, White House, Olympic Stadium
- Generic name without a place (ambiguous): 1 — Olympiastadion
- Name contains a year (would give the answer away): 1 — Saitama Stadium 2002
- Not a building or monument (P31 names no structure): 32 — Louvre Museum (archaeological museum, art museum), Musée d'Orsay (art museum, national museum), Auckland Grammar School (secondary school, grammar school, boarding school, public school), avenue des Champs-Élysées (avenue, boulevard), Camp Nou (association football venue), Central Park (urban park), Heidelberg University (University of Excellence, open-access publisher, comprehensive university, public research university), Old Trafford (association football venue), Hadrian's Wall (cordon, Roman limes, Roman archaeological site, international border), Tiananmen Square (square), Anfield (association football venue), Disneyland (theme park, resort), Emirates Stadium (association football venue), Stamford Bridge (association football venue), Paulista Avenue (avenue), Times Square (neighborhood, square), Trafalgar Square (square), Maginot Line (defense line), Rams Park (association football venue), London Stadium (rugby league venue, rugby union venue, association football venue, baseball venue), Naqsh-e Jahan Square (square, cultural property, architectural landmark), Luzhniki Stadium (architectural landmark, pitch, association football venue), Leshan Giant Buddha (archaeological site, cultural heritage of China, daibutsu), São Paulo Museum of Art (cultural center, art museum), Vatican Museums (national museum, art museum), … (+7 more)
- Not completed (state of use P5817): 3 — Munich Olympic Stadium, Selimiye Mosque, Fehmarn Belt fixed link
- Opening date is a later reopening and the inception (P571) has no usable exact year: 4 — Frauenkirche, Reims Cathedral, Ca' d'Oro, Roman Theatre of Orange
- Settlement, country or micronation (P31): 16 — Vatican City (tourist destination, sovereign state, landlocked country, successor state, sacerdotal state, urban area, religious complex, city-state, confessional state, enclave, country, institutional complex), Malmö (big city, city, urban area in Sweden, seaport), Acapulco (seaside resort, city, locality of Mexico, big city, port city), Homs (populated place in Syria, tell, big city), Principality of Sealand (artificial island, offshore construction, small states, micronation, principality), Kremlin (government building, official residence, architectural landmark, historic district, kremlin), Kumamoto (fortified town, city designated by government ordinance, prefectural capital of Japan, city of Japan, city for international conferences and tourism, big city), Świnoujście (border city, spa town, city with powiat rights in Poland, port city, outport), Fatehpur Sikri (fort, Municipal council (India), city), Aktobe (administrative centre, fortress, city, city of regional significance, big city), Ostend (municipality of Belgium, port city, centre city, seaside resort, Belgian municipality with the title of city), Hakodate (port city, fortified town, city of Japan, big city, core city of Japan), Anapa (city or town, port city, city/town in Russia, seaside resort), Callao (seaport, city, big city), Area 51 (region associated with claims of anomalous or paranormal events, airbase, military restricted area), Ayr (large burgh, town, seaport, county town)

**Null/broken record test: PASS — 0 null or broken records**

### historical-events — Historical Events

- Items: **120** (allowed 100–130)
- sourceNote: Year — Wikidata via QLever. Start year used for multi-year events (P580 when both a start P580 and an end P582 exist); otherwise P585 (point in time), else P580, else P619 (launch date for spaceflights). Only exact years (time precision ≥ 9) from 776 BCE to 2020. Retrieved 2026-12-15.
- drawRules: `{"allowEqual": false, "minGapAbs": 1}`
- normalSort: `asc` (asc: Earliest → Most recent; desc: Most recent → Earliest)
- Rules: wars, battles, revolutions, treaties, disasters, spaceflights and other historical events; items that are only periods, eras or centuries excluded (an event that is also typed as a period stays); sports, festivals, ceremonies and elections excluded; mythological or legendary events and years before 776 BCE excluded; events after 2020, genocides, massacres, assassination attempts, terrorist attacks and shootings excluded; names longer than 45 characters excluded; sitelinks ≥ 40
- Query rows: 2069; eligible: 818; lowest kept sitelinks: 74; property used: P580: 49, P580 (start of multi-year event): 434, P585: 313, P619: 30
- Multi-year events in the pool shown with their start year: 86
- `sub` falls back to 'Historical Event' for 13 items

**Key item check**

| check | result | item |
|---|---|---|
| Moon Landing | PASS | Apollo 11 — Spaceflight — 1969 |
| World War I | PASS | World War I — World War — 1914 |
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
| Christchurch mosque shootings | PASS — not in pool |

**Lowest 3**

| label | sub | display | sourceRef |
|---|---|---|---|
| Greco-Persian Wars | Historical Event | 499 BCE | Wikidata Q76026 P580 |
| Battle of Marathon | Battle | 490 BCE | Wikidata Q31900 P585 |
| Battle of Thermopylae | Battle | 480 BCE | Wikidata Q131969 P585 |

**Highest 3**

| label | sub | display | sourceRef |
|---|---|---|---|
| COVID-19 pandemic | Pandemic | 2019 | Wikidata Q81068910 P580 |
| Paris Agreement | Treaty | 2015 | Wikidata Q21707860 P585 |
| Russo-Ukrainian war | War | 2014 | Wikidata Q15860072 P580 |

**Random 6 samples**

| label | sub | display | sourceRef |
|---|---|---|---|
| Boxer Rebellion | Uprising | 1899 | Wikidata Q150229 P580 |
| Cuban Revolution | Revolution | 1959 | Wikidata Q11264 P585 |
| Pacific War | War | 1941 | Wikidata Q184425 P580 |
| Cultural Revolution | Revolution | 1966 | Wikidata Q8690 P580 |
| American Revolutionary War | Revolution | 1775 | Wikidata Q40949 P580 |
| Potsdam Conference | Conference | 1945 | Wikidata Q151187 P580 |

**Excluded during verification (not draw-rule related)**

- After 2020 (too recent for the pool): 36 — January 6 United States Capitol attack (2021), Fall of Kabul (2021), prelude to the Russian invasion of Ukraine (2021), Myanmar Civil War (2021), full-scale Russo-Ukrainian war (2022), Snake Island campaign (2022), Siege of Mariupol (2022), Battle of Bakhmut (2022), assassination of Shinzō Abe (2022), coronation of Charles III and Camilla (2023), Mahsa Amini protests (2022), Itaewon Halloween crowd crush (2022), Sudanese civil war (2023), Titan submersible implosion (2023), Wagner Group rebellion (2023), Gaza War (2023), October 7 attacks (2023), Crocus City Hall attack (2024), Kursk campaign (2024), Operation Spiderweb (2025), Operation Rising Lion (2025), Twelve-Day War (2025), assassination of Charlie Kirk (2025), assassination of Ali Khamenei (2026), MV Hondius hantavirus outbreak (2026), … (+11 more)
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
- Not a historical event (sport, festival, ceremony, media, election ...): 10 — Eurovision Song Contest (music competition, television franchise), April Fools' Day (annual commemoration, recurring event), Golden Globes (television award, film award, award, group of awards), Pulitzer Prize (group of awards, science award, literary award, journalism prize), Oktoberfest (folk festival), Miss Universe (female beauty pageant, beauty contest), Palme d'Or (Cannes Film Festival Awards), space race (competition, space exploration, race to space), Nativity of Jesus (childbirth, historical event, gospel episode, artistic theme), Miss World (award, female beauty pageant)
- Sensitive event (genocide, massacre, assassination attempt, terrorist attack or shooting): 33 — Wounded Knee Massacre, Bucha massacre, Robb Elementary School shooting, Deir Yassin massacre, Gaza genocide, Katyn massacre, St. Bartholomew's Day massacre, Srebrenica massacre, My Lai Massacre, War on Terrorism, Charlie Hebdo shooting, Virginia Tech shooting, Nanjing Massacre, Sabra and Shatila massacre, Jallianwala Bagh massacre, Boston Massacre, Khojaly Massacre, Munich massacre, Orlando nightclub shooting, Circassian genocide, Rohingya genocide, Cambodian genocide, Herero and Nama genocide, Columbine High School massacre, Nepalese royal massacre, … (+8 more)

**Null/broken record test: PASS — 0 null or broken records**

### inventions — Famous Inventions & Discoveries

- Items: **120** (allowed 80–120)
- sourceNote: Year — Wikidata P575 (time of discovery or invention), else P571 (inception) via QLever; only exact years (time precision ≥ 9) from 1400 on. Retrieved 2026-12-15.
- drawRules: `{"allowEqual": false, "minGapAbs": 1}`
- normalSort: `asc` (asc: Earliest → Most recent; desc: Most recent → Earliest)
- Rules: items with P575, a discoverer/inventor (P61), or a dated (P571) subclass of tool, machine or device; chemical elements, astronomical objects, taxa, places and people excluded; diseases, viruses, food, drink, clothing, natural features, policies, archaeological finds and companies excluded; sitelinks ≥ 30; year ≥ 1400
- Query rows: 1015; eligible: 810; lowest kept sitelinks: 80; property used: P571: 320, P575: 491
- `sub` falls back to 'Technology' for 13 items

**Key item check**

| check | result | item |
|---|---|---|
| Penicillin | PASS | Penicillin — Medicine — 1928 |
| Telephone | PASS | Telephone — Communication — 1876 |
| Telescope | PASS | Telescope — Astronomy — 1607 |
| World Wide Web | PASS | World Wide Web — Computing — 1989 |
| Printing press | FAIL | not in pool |
| Light bulb | INFO | not in pool (below the cut-off; no warning) |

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
| Panama Papers | Technology | 2015 | Wikidata Q23702848 P575 |
| Higgs boson | Physics | 2012 | Wikidata Q402 P575 |
| Blu-ray Disc | Optics | 2006 | Wikidata Q47770 P571 |

**Random 6 samples**

| label | sub | display | sourceRef |
|---|---|---|---|
| Traffic light | Transport | 1868 | Wikidata Q8004 P571 |
| Airplane | Transport | 1903 | Wikidata Q197 P575 |
| Köppen climate classification | Technology | 1884 | Wikidata Q124095 P571 |
| Positron | Physics | 1932 | Wikidata Q3229 P575 |
| Periodic table | Chemistry | 1869 | Wikidata Q10693 P571 |
| Fermat's Last Theorem | Mathematics | 1638 | Wikidata Q132469 P575 |

**Excluded during verification (not draw-rule related)**

- Ambiguous name with parentheses: 5 — iPhone SE (3rd generation), poly(methyl methacrylate), iPad (3rd generation), 80 cm K (E), cheongsam (qipao)
- Before 1400 (ancient or undatable): 25 — tangent (1092), go (2255 BCE), paper (141 BCE), Hippodamian Plan (2600 BCE), bomb (1221), button (1200), seismometer (132), scurvy (2000 BCE), land mine (1277), Greek fire (672), Linear B (1450 BCE), hydroponics (304), Vinland (1000), lyre (3200 BCE), complaint tablet to Ea-nāṣir (1750 BCE), cesarean section (320 BCE), Linear A (1800 BCE), glasses (1270), cuneiform (3000 BCE), banknote (618), chicken or the egg (322 BCE), oracle bone script (1500 BCE), shirt (3000 BCE), cannon (1326), G/g (230 BCE)
- Conflicting years in P575 / P571 (no preferred value): 14 — animation, Iron Cross, phonograph record, amylase, cellophane, Waldorf salad, 7 Up, macadam, movie camera, revised Hepburn romanization, length contraction, portland cement, SVT, hair clipper
- Date not exact to the year (decade/century estimate): 78 — instant noodles, morning star, Hammond organ, daifuku, chicken nugget, Fluxus, cylinder seal, Dunbar's number, rice cooker, flip book, acupuncture, gunpowder, kilt, tank destroyer, seal, potato, biathlon, caravel, bayonet, xerography, stroboscope, catapult, Gospel of Judas, ukiyo-e, gnome, … (+53 more)
- Duplicate name (lower-ranked copy): 1 — transformer
- Name contains a year (would give the answer away): 3 — IEEE 1394, Nokia 1100, Nokia 1110
- Not an invention or discovery: archaeological find: 1 — Rosetta Stone (stele)
- Not an invention or discovery: clothing or fashion: 1 — bikini (female swimwear)
- Not an invention or discovery: disease, virus or pandemic: 4 — COVID-19 (viral pneumonia), HIV/AIDS (HIV/AIDS), Ebola hemorrhagic fever (Ebola hemorrhagic fever), HIV (HIV)
- Not an invention or discovery: food or drink: 2 — Coca-Cola (Coca-Cola), Pepsi (cola)
- Not an invention or discovery: place, natural feature or geologic period: 1 — atoll (atoll)
- Not an invention or discovery: policy or ideology: 1 — apartheid (racial segregation)

**Null/broken record test: PASS — 0 null or broken records**
