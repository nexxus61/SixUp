# SixUp — Group 2 (History, Science and Architecture) Verification Report

- Status: **PASSED with warnings**
- Generated (UTC): 2026-12-15T16:55:14Z
- Generator: scripts/fetch_group2_history_science.py v1.0.0
- Pool rule: no item is removed for small gaps or equal values; the game engine applies `drawRules` when drawing cards.
- Dates: only Wikidata time precision ≥ 9 (exact year); BCE years are negative (e.g. -438 = 438 BCE).

## Warnings

- historical-events check: 'Fall of the Berlin Wall' is not in the pool (see exclusions)
- historical-events check: 'French Revolution' is not in the pool (see exclusions)
- historical-events check: 'World War II' is not in the pool (see exclusions)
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
| PubChem PUG REST periodic table (official NCBI API) | 2026-12-15T16:55:14Z | 44,490 | `6abc1932a117fccc4c61bf9cdbcf96a0355beac82cddba82bd436e6ce4aee72a` |
| QLever Wikidata SPARQL: chemical elements (P1086) [direct wikibase:sitelinks] | 2026-12-15T16:55:16Z | 1,267,170 | `5862c59701fee8cd2f723063da418c0558e7644efc36e81a1c0c83f1b099661e` |
| QLever Wikidata SPARQL: solar system bodies (P2386, P2120) [direct wikibase:sitelinks] | 2026-12-15T16:55:20Z | 1,190,381 | `ec305fede38864c4acbf04bda84a354f742095b899453667f00bb9c5eac5b5aa` |
| QLever Wikidata SPARQL: solar body classes (P31) (batch 1, 150 items) | 2026-12-15T16:55:21Z | 18,496 | `061f54eb0fa2f1e94cf0f463efc6d309a7c4ee24a136463a8cbdf3a53e29df05` |
| QLever Wikidata SPARQL: solar body classes (P31) (batch 2, 150 items) | 2026-12-15T16:55:22Z | 18,296 | `aa77c81c1f1633fb9414f00e523242456744af5b4236f658bbc3215cca398cdc` |
| QLever Wikidata SPARQL: solar body classes (P31) (batch 3, 150 items) | 2026-12-15T16:55:22Z | 18,427 | `c3b250276975c7c2e5552f65db3ac5de036664674ade8e9977cea28305125981` |
| QLever Wikidata SPARQL: solar body classes (P31) (batch 4, 150 items) | 2026-12-15T16:55:23Z | 18,317 | `902e8f2bfc87b2f0326daf6009b0c0246d50545686bc34b4b4c345816c538d3d` |
| QLever Wikidata SPARQL: solar body classes (P31) (batch 5, 150 items) | 2026-12-15T16:55:24Z | 18,611 | `d7652f5b36fcf3bd23a359dc300ca9fa1fa7e317902ad9f5d96fe9f0e9773c12` |
| QLever Wikidata SPARQL: solar body classes (P31) (batch 6, 150 items) | 2026-12-15T16:55:24Z | 18,380 | `c2547b54c77e81e312d21401f38ba59336a845adbd2547d879c1acde9155b72a` |
| QLever Wikidata SPARQL: solar body classes (P31) (batch 7, 150 items) | 2026-12-15T16:55:25Z | 18,915 | `5afa2b5e03855417fbe6aa10cfb4ea7a3d8860c4d88ec8c0d4b0803f95344490` |
| QLever Wikidata SPARQL: solar body classes (P31) (batch 8, 150 items) | 2026-12-15T16:55:26Z | 20,292 | `d3bfd7e18c6cfbd6d7d3e23fb62851bd76a3d4a08a9174121dd69c829f886ae1` |
| QLever Wikidata SPARQL: solar body classes (P31) (batch 9, 150 items) | 2026-12-15T16:55:27Z | 18,693 | `37c30f0dc19a1c09934b6bf11529743e9ee7f9e56a1e064e7bfc1fdd9325e3d4` |
| QLever Wikidata SPARQL: solar body classes (P31) (batch 10, 31 items) | 2026-12-15T16:55:27Z | 3,813 | `ebeac70d9d909544c0068b72d8445b5da94348b4e01e42dda7f810666211acb7` |
| REST Countries v3.1 source file (official GitLab repository) | 2026-12-15T16:55:28Z | 1,475,287 | `8209daa9fd26e842e84992739dfbfb272566b60357a6ee760955bb4e9f2cc18e` |
| QLever Wikidata SPARQL: landmark heights (P2048) [direct wikibase:sitelinks] | 2026-12-15T16:55:31Z | 235,856 | `bcecbbc94bd520ea728a9783739c3386db6dba03e693624cb28c62cbcc0a6815` |
| QLever Wikidata SPARQL: landmark countries P17 (batch 1, 140 items) | 2026-12-15T16:55:32Z | 33,788 | `143b3bb6432e7472bf191c5dfd389a4a0fdd319c1f417f52926756e51087e4fc` |
| QLever Wikidata SPARQL: landmark opening / inception dates (P1619, P571) [direct wikibase:sitelinks] | 2026-12-15T16:55:35Z | 1,783,352 | `e6bde2cbd08004885c9b07f7f1d3b62e33f803f2ffa34eb124970b1b716d08fe` |
| QLever Wikidata SPARQL: landmark countries P17 (batch 2, 97 items) | 2026-12-15T16:55:35Z | 23,865 | `2a13b57cd0d7443ab7ea7fcfc2bff5242e1a0f9bf563abb0e8233b8850b3eee9` |
| QLever Wikidata SPARQL: historical events (P585, P580, P619) [direct wikibase:sitelinks] | 2026-12-15T16:55:38Z | 753,462 | `cb516ce59505fd4fe2cb50de58808a22b92bbe36505fb88109a87cfbb73c8ca3` |
| QLever Wikidata SPARQL: event classes (P31) (batch 1, 120 items) | 2026-12-15T16:55:39Z | 16,324 | `e63c6f47514bdbf8594aeca046391c70b7c2fffe70c321e6161ba35fd1fc9cac` |
| QLever Wikidata SPARQL: inventions and discoveries (P575, P571) [direct wikibase:sitelinks] | 2026-12-15T16:55:41Z | 514,885 | `209ecbc3d2b23c9cc40657e75b5bc916b6431972814a5056077c3762345fb4fc` |
| QLever Wikidata SPARQL: invention classes (P31, P279) (batch 1, 100 items) | 2026-12-15T16:55:42Z | 17,029 | `7a61d55abb6c4242b96b8f401312a2af2eded25e157a4b90a2cbdabc7f46ee60` |

## SPARQL attempts (QLever)

- QLever Wikidata SPARQL: chemical elements (P1086) [direct wikibase:sitelinks]: 4894 rows (HTTP 200)
- QLever Wikidata SPARQL: solar system bodies (P2386, P2120) [direct wikibase:sitelinks]: 1550 rows (HTTP 200)
- QLever Wikidata SPARQL: solar body classes (P31) (batch 1, 150 items): 150 rows (HTTP 200)
- QLever Wikidata SPARQL: solar body classes (P31) (batch 2, 150 items): 150 rows (HTTP 200)
- QLever Wikidata SPARQL: solar body classes (P31) (batch 3, 150 items): 150 rows (HTTP 200)
- QLever Wikidata SPARQL: solar body classes (P31) (batch 4, 150 items): 150 rows (HTTP 200)
- QLever Wikidata SPARQL: solar body classes (P31) (batch 5, 150 items): 150 rows (HTTP 200)
- QLever Wikidata SPARQL: solar body classes (P31) (batch 6, 150 items): 150 rows (HTTP 200)
- QLever Wikidata SPARQL: solar body classes (P31) (batch 7, 150 items): 150 rows (HTTP 200)
- QLever Wikidata SPARQL: solar body classes (P31) (batch 8, 150 items): 150 rows (HTTP 200)
- QLever Wikidata SPARQL: solar body classes (P31) (batch 9, 150 items): 150 rows (HTTP 200)
- QLever Wikidata SPARQL: solar body classes (P31) (batch 10, 31 items): 31 rows (HTTP 200)
- QLever Wikidata SPARQL: landmark heights (P2048) [direct wikibase:sitelinks]: 383 rows (HTTP 200)
- QLever Wikidata SPARQL: landmark countries P17 (batch 1, 140 items): 140 rows (HTTP 200)
- QLever Wikidata SPARQL: landmark opening / inception dates (P1619, P571) [direct wikibase:sitelinks]: 2631 rows (HTTP 200)
- QLever Wikidata SPARQL: landmark countries P17 (batch 2, 97 items): 99 rows (HTTP 200)
- QLever Wikidata SPARQL: historical events (P585, P580, P619) [direct wikibase:sitelinks]: 1131 rows (HTTP 200)
- QLever Wikidata SPARQL: event classes (P31) (batch 1, 120 items): 120 rows (HTTP 200)
- QLever Wikidata SPARQL: inventions and discoveries (P575, P571) [direct wikibase:sitelinks]: 783 rows (HTTP 200)
- QLever Wikidata SPARQL: invention classes (P31, P279) (batch 1, 100 items): 100 rows (HTTP 200)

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
- Query rows: 1550; eligible: 1365; lowest kept sitelinks: 72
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
- Diameter rounds to zero: 2 — Giotto, Sputnik 3
- Diameter source conflict > 5%: 27 — Dysnomia, 15 Eunomia, 10199 Chariklo, 1036 Ganymed, 1143 Odysseus, 1172 Äneas, Hiʻiaka, 239 Adrastea, 2709 Sagan, 281 Lucretia, 3122 Florence, 319 Leona, 417 Suevia, 4179 Toutatis, Namaka, 471 Papagena, 53 Kalypso, Juliet, 762 Pulcova, 844 Leontina, Themisto, Himalia, Methone, Polydeuces, 3 Juno, … (+2 more)
- No clear body type (not a star, planet, dwarf planet, moon, asteroid or comet): 14 — Theia, 28978 Ixion, Skylab, Spitzer Space Telescope, Salyut 1, Comet Shoemaker–Levy 9, Tiangong-2, Kepler Space Telescope, Juno, Tiangong space station, Vanguard 1, Interstellar Boundary Explorer, Salyut 4, Parker Solar Probe
- No mean diameter (only partial measurements): 2 — Hubble Space Telescope, Nancy Grace Roman Space Telescope

**Null/broken record test: PASS — 0 null or broken records**

### landmarks-height — World Landmarks: Height

- Items: **120** (allowed 100–130)
- sourceNote: Height in metres — Wikidata P2048 via QLever (unit-converted; sources must agree within max(1%, 2 m)); country names from REST Countries. Retrieved 2026-12-15.
- drawRules: `{"allowEqual": false, "minGapPct": 3}`
- normalSort: `asc` (asc: Shortest → Tallest; desc: Tallest → Shortest)
- Rules: buildings, towers, statues, monuments and other structures (bridges and dams excluded, demolished or unfinished excluded); sitelinks ≥ 35; height ≥ 20 m; no parentheses
- Height choice: unqualified values first (else 'architectural'), latest P585 point in time, preferred rank over normal rank
- Query rows: 383; eligible: 258; lowest kept sitelinks: 48; height basis: architectural: 20, architectural, latest point in time: 1, qualified: 10, unqualified: 229

**Key item check**

| check | result | item |
|---|---|---|
| Eiffel Tower | PASS | Eiffel Tower — France — 300 m |
| Burj Khalifa | PASS | Burj Khalifa — United Arab Emirates — 828 m |
| Statue of Liberty | PASS | Statue of Liberty — United States — 46 m |
| Empire State Building | PASS | Empire State Building — United States — 453 m |
| Big Ben | PASS | Big Ben — United Kingdom — 96 m |
| Leaning Tower of Pisa | PASS | Leaning Tower of Pisa — Italy — 58 m |

**Lowest 3**

| label | sub | display | sourceRef |
|---|---|---|---|
| The Great Sphinx | Egypt | 20 m | Wikidata Q130958 P2048 |
| Olympiastadion | Germany | 21 m | Wikidata Q151374 P2048 |
| Sistine Chapel | Vatican City | 21 m | Wikidata Q2943 P2048 |

**Highest 3**

| label | sub | display | sourceRef |
|---|---|---|---|
| Burj Khalifa | United Arab Emirates | 828 m | Wikidata Q12495 P2048 |
| Tokyo Skytree | Japan | 634 m | Wikidata Q57965 P2048 |
| Shanghai Tower | China | 632 m | Wikidata Q18547 P2048 |

**Random 6 samples**

| label | sub | display | sourceRef |
|---|---|---|---|
| Reims Cathedral | France | 81 m | Wikidata Q206823 P2048 |
| Qutb Minar | India | 72 m | Wikidata Q187635 P2048 |
| Abraj Al Bait | Saudi Arabia | 607 m | Wikidata Q189476 P2048 |
| Sistine Chapel | Vatican City | 21 m | Wikidata Q2943 P2048 |
| Potala Palace | China | 117 m | Wikidata Q71229 P2048 |
| Big Ben | United Kingdom | 96 m | Wikidata Q41225 P2048 |

**Excluded during verification (not draw-rule related)**

- Duplicate name (lower-ranked copy): 2 — Alexander Nevsky Cathedral, White House
- Height source conflict > max(1%, 2 m): 16 — Amiens Cathedral, Great Wall of China, CN Tower, The Motherland Calls, Cathedral of the Holy Cross and Saint Eulalia, Canterbury Cathedral, Ryugyong Hotel, Church of Saint-Sulpice, Zifeng Tower, Buddhas of Bamiyan, Hadrian's Wall, Holy Trinity Column in Olomouc, Durham Cathedral, Statue of Unity, Christ the Redeemer, Spring Temple Buddha
- Lower than 20 m: 52 — Parthenon (14 m), Temple of Olympian Zeus (17 m), Mask of Agamemnon (0 m), Venus of Willendorf (0 m), Ecstasy of Saint Teresa (4 m), Discobolus (2 m), Western Wall (19 m), Tsar Bell (6 m), Venus de Milo (2 m), Palace of Shaki Khans (10 m), David (5 m), Hollywood Sign (13 m), Wikipedia Monument (2 m), Lenin's Mausoleum (12 m), Moses (2 m), Merlion (9 m), Herschel Space Observatory (8 m), The Little Mermaid (1 m), HMHS Britannic (18 m), Winged Victory of Samothrace (2 m), Pietà (2 m), Tomb of Cyrus the Great (11 m), Wilkinson Microwave Anisotropy Probe (5 m), Victims of Acts of Terror Memorial (3 m), Stolpersteine Project (0 m), … (+27 more)
- No height in a length unit: 1 — Pioneer plaque
- Not completed (state of use P5817): 1 — Selimiye Mosque

**Null/broken record test: PASS — 0 null or broken records**

### landmarks-built — World Landmarks: Year Completed

- Items: **120** (allowed 100–130)
- sourceNote: Year completed — Wikidata P1619 (official opening) or P571 (inception) via QLever; only exact years (time precision ≥ 9), no decade or century estimates. Retrieved 2026-12-15.
- drawRules: `{"allowEqual": false, "minGapAbs": 1}`
- normalSort: `asc` (asc: Oldest → Newest; desc: Newest → Oldest)
- Rules: same landmark classes as heights; sitelinks ≥ 35; exact year only; name must not contain a year
- Query rows: 2631; eligible: 1613; lowest kept sitelinks: 76; property used: P1619: 999, P571: 619
- Country names: REST Countries short names via ISO code; 1 country entries had no ISO match and kept the Wikidata label

**Key item check**

| check | result | item |
|---|---|---|
| Eiffel Tower | PASS | Eiffel Tower — France — 1889 |
| Burj Khalifa | PASS | Burj Khalifa — United Arab Emirates — 2010 |
| Statue of Liberty | PASS | Statue of Liberty — United States — 1886 |
| Empire State Building | PASS | Empire State Building — United States — 1931 |
| Sydney Opera House | PASS | Sydney Opera House — Australia — 1973 |

**Lowest 3**

| label | sub | display | sourceRef |
|---|---|---|---|
| Great Pyramid of Giza | Egypt | 2560 BCE | Wikidata Q37200 P571 |
| Homs | Syria | 2000 BCE | Wikidata Q131301 P571 |
| Abu Simbel | Egypt | 1274 BCE | Wikidata Q134140 P571 |

**Highest 3**

| label | sub | display | sourceRef |
|---|---|---|---|
| Notre-Dame de Paris | France | 2024 | Wikidata Q2981 P1619 |
| Burj Khalifa | United Arab Emirates | 2010 | Wikidata Q12495 P1619 |
| Mode Gakuen Cocoon Tower | Japan | 2008 | Wikidata Q1030463 P1619 |

**Random 6 samples**

| label | sub | display | sourceRef |
|---|---|---|---|
| Panama Canal | Panama | 1914 | Wikidata Q7350 P1619 |
| Dong Hoi Airport | Vietnam | 1932 | Wikidata Q4156 P1619 |
| United States Capitol | United States | 1793 | Wikidata Q54109 P571 |
| Leaning Tower of Pisa | Italy | 1373 | Wikidata Q39054 P1619 |
| Baikonur Cosmodrome | Kazakhstan | 1955 | Wikidata Q177477 P1619 |
| Principality of Sealand | United Kingdom | 1967 | Wikidata Q13706 P571 |

**Excluded during verification (not draw-rule related)**

- Ambiguous name with parentheses: 2 — Arch of Septimius Severus (Roman Forum), Sarajevo International Airport (SJJ)
- Conflicting years in P1619 / P571 (no preferred value): 17 — Gur-e Amir, Siegfried Line, Red Bull Ring, The Shard, Cluny Abbey, Frederiksborg Palace, Seville Cathedral, University of California, Santa Barbara, Grand Mosque of Paris, Big Ben, Namdaemun, Basilica of Santa Maria Novella, Akershus Fortress, Saudi Aramco, Santa Maria del Popolo, mask of Tutankhamun, Fort Dodge
- Date not exact to the year (decade/century estimate): 140 — Chufut-Kale, Parthenon, Louvre Palace, Mask of Agamemnon, Solovetsky Monastery, St. Mary's Basilica in Kraków, Khor Virap, Takht-e Soleyman, Great Wall of China, Jameh Mosque of Isfahan, Jvari, The Great Sphinx, Acropolis of Athens, Cave of Altamira, Discobolus, House of the Virgin Mary, Venus de Milo, Bojnice Castle, Hildesheim Cathedral, Mount Etna, Zvartnots Cathedral, Abbey Church of Saint-Savin-sur-Gartempe, David, Behistun inscription, Roman Forum, … (+115 more)
- Duplicate name (lower-ranked copy): 5 — Blue Mosque, Alexander Nevsky Cathedral, Red Bull Arena, White House, Olympic Stadium
- Name contains a year (would give the answer away): 1 — Saitama Stadium 2002
- Not completed (state of use P5817): 3 — Munich Olympic Stadium, Selimiye Mosque, Fehmarn Belt fixed link

**Null/broken record test: PASS — 0 null or broken records**

### historical-events — Historical Events

- Items: **120** (allowed 100–130)
- sourceNote: Year — Wikidata P585 (point in time), else P580 (start time; P619 launch date for spaceflights) via QLever; only exact years (time precision ≥ 9); periods and eras excluded. Retrieved 2026-12-15.
- drawRules: `{"allowEqual": false, "minGapAbs": 1}`
- normalSort: `asc` (asc: Earliest → Most recent; desc: Most recent → Earliest)
- Rules: wars, battles, revolutions, treaties, disasters, spaceflights and other historical events; historical periods, eras, centuries, sports competitions and elections excluded; sitelinks ≥ 40
- Query rows: 1131; eligible: 762; lowest kept sitelinks: 75; property used: P580: 312, P585: 424, P619: 34
- `sub` falls back to 'Historical Event' for 12 items

**Key item check**

| check | result | item |
|---|---|---|
| Moon Landing | PASS | Apollo 11 — Spaceflight — 1969 |
| Fall of the Berlin Wall | FAIL | not in pool |
| French Revolution | FAIL | not in pool |
| World War II | FAIL | not in pool |
| Treaty of Versailles | PASS | Treaty of Versailles — Treaty — 1919 |

**Lowest 3**

| label | sub | display | sourceRef |
|---|---|---|---|
| Trojan War | War | 1258 BCE | Wikidata Q42937 P580 |
| Greco-Persian Wars | Historical Event | 499 BCE | Wikidata Q76026 P580 |
| Battle of Marathon | Battle | 490 BCE | Wikidata Q31900 P585 |

**Highest 3**

| label | sub | display | sourceRef |
|---|---|---|---|
| Twelve-Day War | War | 2025 | Wikidata Q134900605 P585 |
| attempted assassination of Donald Trump in Pennsylvania | Assassination | 2024 | Wikidata Q127421251 P585 |
| Gaza genocide | War | 2023 | Wikidata Q124086054 P580 |

**Random 6 samples**

| label | sub | display | sourceRef |
|---|---|---|---|
| Armenian Genocide | Historical Event | 1915 | Wikidata Q80034 P585 |
| Vietnam War | War | 1975 | Wikidata Q8740 P585 |
| atomic bombings of Hiroshima and Nagasaki | Bombing | 1945 | Wikidata Q488 P585 |
| Falklands War | War | 1982 | Wikidata Q48249 P585 |
| Napoleonic Wars | Historical Event | 1803 | Wikidata Q78994 P580 |
| Cuban Revolution | Revolution | 1959 | Wikidata Q11264 P585 |

**Excluded during verification (not draw-rule related)**

- Ambiguous name with parentheses: 6 — Treaty of Paris (1763), Gaza War (2008–2009), War in Afghanistan (2001–2021), Romanian Revolution (1989), Treaty of Paris (1783), Treaty of Paris (1898)
- Conflicting years in P585 / P580 / P619 (no preferred value): 5 — Treaty of Amiens, Mongol invasions of Japan, Conquest of Mecca, War of Attrition, Battle of Covadonga
- Date in the future: 1 — Artemis III (2027)
- Date not exact to the year (decade/century estimate): 3 — neolithic revolution, nuclear warfare, Circassian genocide
- Duplicate name (lower-ranked copy): 8 — Bloody Sunday, Western Front, Treaty of Paris, Treaty of Paris, Treaty of London, Siege of Jerusalem, Treaty of Bucharest, Treaty of London
- Long period or era (not a single event): 1 — Reconstruction Era
- Name contains a year (would give the answer away): 116 — Aegean Sea earthquake of 2020, 2009 swine flu pandemic, Treaty of Berlin of 1878, 2021 Myanmar coup d'état, 2021 Suez Canal obstruction, 2021 Israel–Palestine crisis, 2021 Taliban offensive, 2021 European floods, 2003 invasion of Iraq, 7 July 2005 London bombings, 2021 Kabul airport attack, 2023 Chinese balloon incident, 2023 Turkey–Syria earthquakes, 2023 Nigerien coup d'état, 2023 Marrakesh-Safi earthquake, 2023 Azerbaijani offensive in Nagorno-Karabakh, 2024 Noto earthquake, 2024 Hualien earthquake, April 2024 Iranian strikes on Israel, Indian Mutiny of 1857, 2024 Lebanon electronic device attacks, 2024 Spain floods, 2004 Indian Ocean earthquake, 1994 Genocide against Tutsi, 2025 Tibet earthquake, … (+91 more)

**Null/broken record test: PASS — 0 null or broken records**

### inventions — Famous Inventions & Discoveries

- Items: **100** (allowed 80–120)
- sourceNote: Year — Wikidata P575 (time of discovery or invention), else P571 (inception) via QLever; only exact years (time precision ≥ 9) from 1400 on. Retrieved 2026-12-15.
- drawRules: `{"allowEqual": false, "minGapAbs": 1}`
- normalSort: `asc` (asc: Earliest → Most recent; desc: Most recent → Earliest)
- Rules: items with P575 or a discoverer/inventor (P61); chemical elements, astronomical objects, taxa, places and people excluded; sitelinks ≥ 30; year ≥ 1400
- Query rows: 783; eligible: 615; lowest kept sitelinks: 85; property used: P571: 125, P575: 491
- `sub` falls back to 'Technology' for 26 items

**Key item check**

| check | result | item |
|---|---|---|
| Penicillin | PASS | penicillin — Medicine — 1928 |
| Telephone | PASS | telephone — Communication — 1876 |
| Telescope | PASS | telescope — Astronomy — 1607 |
| World Wide Web | PASS | World Wide Web — Computing — 1989 |
| Printing press | FAIL | not in pool |
| Light bulb | FAIL | not in pool |

**Lowest 3**

| label | sub | display | sourceRef |
|---|---|---|---|
| rifle | Weapons | 1410 | Wikidata Q124072 P575 |
| newspaper | Technology | 1605 | Wikidata Q11032 P575 |
| telescope | Astronomy | 1607 | Wikidata Q4213 P571 |

**Highest 3**

| label | sub | display | sourceRef |
|---|---|---|---|
| COVID-19 | Medicine | 2019 | Wikidata Q84263196 P575 |
| Higgs boson | Physics | 2012 | Wikidata Q402 P575 |
| emoji | Technology | 1999 | Wikidata Q1049294 P575 |

**Random 6 samples**

| label | sub | display | sourceRef |
|---|---|---|---|
| electromagnetic radiation | Physics | 1886 | Wikidata Q12969754 P575 |
| bikini | Technology | 1946 | Wikidata Q14090 P571 |
| diode | Technology | 1901 | Wikidata Q11656 P575 |
| Internet | Computing | 1969 | Wikidata Q75 P571 |
| International Phonetic Alphabet | Technology | 1888 | Wikidata Q21204 P571 |
| barometer | Technology | 1643 | Wikidata Q79757 P575 |

**Excluded during verification (not draw-rule related)**

- Ambiguous name with parentheses: 2 — poly(methyl methacrylate), cheongsam (qipao)
- Before 1400 (ancient or undatable): 21 — tangent (1092), go (2255 BCE), paper (141 BCE), Hippodamian Plan (2600 BCE), bomb (1221), scurvy (2000 BCE), land mine (1277), Greek fire (672), Linear B (1450 BCE), hydroponics (304), Vinland (1000), complaint tablet to Ea-nāṣir (1750 BCE), cesarean section (320 BCE), Linear A (1800 BCE), glasses (1270), cuneiform (3000 BCE), banknote (618), chicken or the egg (322 BCE), oracle bone script (1500 BCE), cannon (1326), G/g (230 BCE)
- Conflicting years in P575 / P571 (no preferred value): 12 — animation, phonograph record, amylase, cellophane, Waldorf salad, 7 Up, macadam, movie camera, revised Hepburn romanization, length contraction, portland cement, hair clipper
- Date not exact to the year (decade/century estimate): 61 — instant noodles, Hammond organ, daifuku, chicken nugget, Fluxus, cylinder seal, Dunbar's number, rice cooker, flip book, acupuncture, gunpowder, kilt, tank destroyer, potato, biathlon, caravel, bayonet, xerography, stroboscope, Gospel of Judas, ukiyo-e, gnome, undine, lobotomy, action painting, … (+36 more)
- Duplicate name (lower-ranked copy): 1 — transformer

**Null/broken record test: PASS — 0 null or broken records**
