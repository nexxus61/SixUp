# SixUp — Group 3A (Movies and TV Series) Verification Report

- Status: **PASSED**
- Generated (UTC): 2026-12-15T20:14:46Z
- Generator: scripts/fetch_group3a_screen.py v1.4.1
- Pool rule: no item is removed for small gaps or equal values; the game engine applies `drawRules` when drawing cards.
- Years: only Wikidata time precision ≥ 9 (exact year); nothing after 2025.

## Summary

| category | items | allowed | drawRules | null/broken |
|---|---|---|---|---|
| movies-year | 120 | 110–130 | `{"allowEqual": false, "minGapAbs": 1}` | 0 (PASS) |
| movies-runtime | 120 | 100–130 | `{"allowEqual": false, "minGapAbs": 5}` | 0 (PASS) |
| tv-series-debut | 120 | 100–130 | `{"allowEqual": false, "minGapAbs": 1}` | 0 (PASS) |
| tv-series-episodes | 100 | 80–120 | `{"allowEqual": false, "minGapPct": 10}` | 0 (PASS) |

## Raw source digests (data/raw/ is not committed)

| source | retrieved (UTC) | bytes | SHA-256 |
|---|---|---|---|
| QLever Wikidata SPARQL: film index (QID, sitelinks, label) [direct wikibase:sitelinks] | 2026-12-15T20:14:47Z | 1,205,345 | `9da13e58dd31baad8449f4f90aa87d6b7f15d0db9f9a3931c8cd0cfc58ac0ced` |
| QLever Wikidata SPARQL: film P577 (batch 1, 100 items) | 2026-12-15T20:14:48Z | 230,968 | `a34daa4df732558cf9719eeb5d752cdb349bcf3aa64ccbbb8990c0200a4357ad` |
| QLever Wikidata SPARQL: film P577 (batch 2, 100 items) | 2026-12-15T20:14:49Z | 236,735 | `be8973941dc6e65ec42cd94f74e979ece7ddc39c79ded595b5d6400570c6647c` |
| QLever Wikidata SPARQL: film P2047 (batch 1, 100 items) | 2026-12-15T20:14:49Z | 49,004 | `9800d3f636a404fba40f0e72c5c48604864339dfaf79fbf397340967a7a39a1e` |
| QLever Wikidata SPARQL: film P2047 (batch 2, 100 items) | 2026-12-15T20:14:50Z | 47,361 | `9104326ba367d8e1c7bde6164e48e519ca2be4f9741e8ba01c37e678a93e7647` |
| QLever Wikidata SPARQL: film P31 (batch 1, 100 items) | 2026-12-15T20:14:51Z | 14,507 | `4f131689d80052f6c32f5ecc1873009118c9964b8d80314846d758727f6d5e67` |
| QLever Wikidata SPARQL: film P31 (batch 2, 100 items) | 2026-12-15T20:14:51Z | 14,375 | `010337c1470dd588d5ffa51c38d9ae46e6698db33b7dff90569ff03d27af5968` |
| QLever Wikidata SPARQL: film directors P57 (batch 1, 100 films) | 2026-12-15T20:14:52Z | 81,993 | `abc58b70652f42303c41dc99ea7e3a1d3a7e2fbadb4d15dad6d5658b5f3c8de6` |
| QLever Wikidata SPARQL: film directors P57 (batch 2, 100 films) | 2026-12-15T20:14:52Z | 67,075 | `66b74fe63a916a1349f39df403fed3192dbfe8f9e607a93a9a4162c310da226b` |
| REST Countries v3.1 source file (official GitLab repository) | 2026-12-15T20:14:53Z | 1,475,287 | `8209daa9fd26e842e84992739dfbfb272566b60357a6ee760955bb4e9f2cc18e` |
| QLever Wikidata SPARQL: TV series index (QID, sitelinks, label) [direct wikibase:sitelinks] | 2026-12-15T20:14:54Z | 473,873 | `de1023a423e4c87dea3ee2d83393d04a1368b6d84fe3b6bbb9fbb793dc95ded2` |
| QLever Wikidata SPARQL: series P580 (batch 1, 120 items) | 2026-12-15T20:14:54Z | 59,268 | `71fec405f64ac22905ab3df3ad46d6a8ec54c4d8487564fe4d86e19b1fa7435b` |
| QLever Wikidata SPARQL: series P580 (batch 2, 120 items) | 2026-12-15T20:14:55Z | 58,943 | `f24eaaca0635775af1d07b6793048efd830503506c84d696cb7b4e7d9d8e623d` |
| QLever Wikidata SPARQL: series P580 (batch 3, 80 items) | 2026-12-15T20:14:55Z | 38,716 | `5cb08e72f0b7ca6fb52a47a458bfc59e6f863ac3c09f61065d6eb721bbb9d814` |
| QLever Wikidata SPARQL: series P582 (batch 1, 120 items) | 2026-12-15T20:14:56Z | 45,506 | `6388380cff6a06e228bfa3cfe82c51a6c257e73ba802040771b00fb8d0f2096f` |
| QLever Wikidata SPARQL: series P582 (batch 2, 120 items) | 2026-12-15T20:14:57Z | 48,825 | `69f4fcb6ab25e21b865b5a626cc288d3737e744885711a89567033b7198eeb78` |
| QLever Wikidata SPARQL: series P582 (batch 3, 80 items) | 2026-12-15T20:14:57Z | 31,822 | `a38d631dcce4e01051b875f598f42a4e8a6b25f1e4a80be87767bb9f4a1a7fe6` |
| QLever Wikidata SPARQL: series P1113 (batch 1, 120 items) | 2026-12-15T20:14:58Z | 44,539 | `f4aa0233d1d30e70f85cc917a789a0ead46e67db7a2e0ddaf54c7b0971471ed6` |
| QLever Wikidata SPARQL: series P1113 (batch 2, 120 items) | 2026-12-15T20:14:58Z | 43,928 | `dd8df3abcc337d0ae4f313e4e54ba3f5a137b1cbf58989dff85bd1dae026693b` |
| QLever Wikidata SPARQL: series P1113 (batch 3, 80 items) | 2026-12-15T20:14:59Z | 28,824 | `94c23d98cfd3cbc37c4465e43d5d4c0f1d756bf7c3e1f8c71565fde61b2a7ff9` |
| QLever Wikidata SPARQL: series P31 (batch 1, 41 items) | 2026-12-15T20:15:01Z | 10,036 | `3a222a23eb158fb4dab4623264eb0f5797e7650183fe5f9a74ddb5707ca97691` |
| QLever Wikidata SPARQL: series P136 (batch 1, 41 items) | 2026-12-15T20:15:02Z | 28,770 | `5679c754464a3d6a54956c4c387f8b4fbb2a139b78da0125c44edb3e89a78309` |
| QLever Wikidata SPARQL: series P495 (batch 1, 41 items) | 2026-12-15T20:15:02Z | 10,798 | `33f03ed7416fc779f3629d1b041c17c0a72d852d58ee51d7a85584b2517ea54d` |

## SPARQL attempts (QLever)

- QLever Wikidata SPARQL: film index (QID, sitelinks, label) [direct wikibase:sitelinks]: 5224 rows (HTTP 200)
- QLever Wikidata SPARQL: film P577 (batch 1, 100 items): 506 rows (HTTP 200)
- QLever Wikidata SPARQL: film P577 (batch 2, 100 items): 518 rows (HTTP 200)
- QLever Wikidata SPARQL: film P2047 (batch 1, 100 items): 115 rows (HTTP 200)
- QLever Wikidata SPARQL: film P2047 (batch 2, 100 items): 111 rows (HTTP 200)
- QLever Wikidata SPARQL: film P31 (batch 1, 100 items): 101 rows (HTTP 200)
- QLever Wikidata SPARQL: film P31 (batch 2, 100 items): 100 rows (HTTP 200)
- QLever Wikidata SPARQL: film directors P57 (batch 1, 100 films): 267 rows (HTTP 200)
- QLever Wikidata SPARQL: film directors P57 (batch 2, 100 films): 218 rows (HTTP 200)
- QLever Wikidata SPARQL: TV series index (QID, sitelinks, label) [direct wikibase:sitelinks]: 2045 rows (HTTP 200)
- QLever Wikidata SPARQL: series P580 (batch 1, 120 items): 129 rows (HTTP 200)
- QLever Wikidata SPARQL: series P580 (batch 2, 120 items): 128 rows (HTTP 200)
- QLever Wikidata SPARQL: series P580 (batch 3, 80 items): 84 rows (HTTP 200)
- QLever Wikidata SPARQL: series P582 (batch 1, 120 items): 99 rows (HTTP 200)
- QLever Wikidata SPARQL: series P582 (batch 2, 120 items): 106 rows (HTTP 200)
- QLever Wikidata SPARQL: series P582 (batch 3, 80 items): 69 rows (HTTP 200)
- QLever Wikidata SPARQL: series P1113 (batch 1, 120 items): 124 rows (HTTP 200)
- QLever Wikidata SPARQL: series P1113 (batch 2, 120 items): 122 rows (HTTP 200)
- QLever Wikidata SPARQL: series P1113 (batch 3, 80 items): 80 rows (HTTP 200)
- QLever Wikidata SPARQL: series P31 (batch 1, 160 items): 171 rows (HTTP 200)
- QLever Wikidata SPARQL: series P136 (batch 1, 160 items): 544 rows (HTTP 200)
- QLever Wikidata SPARQL: series P495 (batch 1, 160 items): 176 rows (HTTP 200)
- QLever Wikidata SPARQL: series P31 (batch 1, 41 items): 45 rows (HTTP 200)
- QLever Wikidata SPARQL: series P136 (batch 1, 41 items): 127 rows (HTTP 200)
- QLever Wikidata SPARQL: series P495 (batch 1, 41 items): 43 rows (HTTP 200)

## Categories

### movies-year — Movies: Release Year

- Items: **120** (allowed 110–130)
- sourceNote: Release year — Wikidata P577 (earliest publication date with an exact year, time precision ≥ 9) via QLever; director P57. Films (P31 = Q11424 / Q202866 / Q20650540, no short films) with ≥ 45 sitelinks; names with a year, names in parentheses, same-named remakes (both copies) and years after 2025 excluded. Retrieved 2026-12-15.
- drawRules: `{"allowEqual": false, "minGapAbs": 1}`
- normalSort: `asc` (asc: Oldest → Newest; desc: Newest → Oldest)
- Stage 1 index rows: 5224; titles: 4458; stage 2 details asked for the top 200 only; eligible after details: 198; lowest kept sitelinks: 78
- Film detail lookups (flat P577 / P2047 / P31 queries, no UNION): 6 query(ies) of ≤ 100; director lookups: 2 batch(es)

**Key item check**

| check | result | item |
|---|---|---|
| The Godfather | PASS | The Godfather — Francis Ford Coppola — 1972 |
| Titanic | PASS | Titanic — James Cameron — 1997 |
| Inception | PASS | Inception — Christopher Nolan — 2010 |
| The Matrix | PASS | The Matrix — Lilly & Lana Wachowski — 1999 |
| Jurassic Park | PASS | Jurassic Park — Steven Spielberg — 1993 |
| Spirited Away | PASS | Spirited Away — Hayao Miyazaki — 2001 |

**Must-be-excluded check**

| item | result |
|---|---|
| Dune | PASS — not in pool |
| The Lion King | PASS — not in pool |
| 2001: A Space Odyssey | PASS — not in pool |
| 1917 | PASS — not in pool |

**Lowest 3**

| label | sub | display | sourceRef |
|---|---|---|---|
| Snow White and the Seven Dwarfs | Ben Sharpsteen & Wilfred Jackson | 1937 | Wikidata Q134430 P577 |
| Gone with the Wind | George Cukor & Victor Fleming | 1939 | Wikidata Q2875 P577 |
| Fantasia | Ben Sharpsteen & Wilfred Jackson | 1940 | Wikidata Q943192 P577 |

**Highest 3**

| label | sub | display | sourceRef |
|---|---|---|---|
| Oppenheimer | Christopher Nolan | 2023 | Wikidata Q108839994 P577 |
| Encanto | Byron Howard & Jared Bush | 2021 | Wikidata Q103372692 P577 |
| Parasite | Bong Joon-ho | 2019 | Wikidata Q61448040 P577 |

**Random 6 samples**

| label | sub | display | sourceRef |
|---|---|---|---|
| Saving Private Ryan | Steven Spielberg | 1998 | Wikidata Q165817 P577 |
| Harry Potter and the Goblet of Fire | Mike Newell | 2005 | Wikidata Q102225 P577 |
| Star Wars: Episode V – The Empire Strikes Back | Irvin Kershner | 1980 | Wikidata Q181795 P577 |
| Finding Nemo | Andrew Stanton & Lee Unkrich | 2003 | Wikidata Q132863 P577 |
| Forrest Gump | Robert Zemeckis | 1994 | Wikidata Q134773 P577 |
| The Terminator | James Cameron | 1984 | Wikidata Q162255 P577 |

**Excluded during verification (not draw-rule related)**

- Name contains a year (would give the answer away): 7 — 2001: A Space Odyssey, 2012, 1917, Blade Runner 2049, Fantasia 2000, Wonder Woman 1984, 1900
- Name with parentheses: 2 — War and Peace (film series), (500) Days of Summer
- Same name as another film with ≥ 30 sitelinks and ≥ 40% of its sitelinks (remake / ambiguous): 89 — The Lion King (Q36479; also Q27044293), Dumbo (Q40895; also Q24284798), Aladdin (Q215518; also Q27188178), Cinderella (Q191753; also Q15046091), Beauty and the Beast (Q179673; also Q19946102), Charlotte's Web (Q37785; also Q213773), The Jungle Book (Q199839; also Q16857406), Mulan (Q537407; also Q24284283), Robin Hood (Q19090; also Q223559, Q28811584), Hercules (Q271189; also Q14522493), Ben-Hur (Q180098; also Q18785102), Alice in Wonderland (Q189875; also Q174385), Peter Pan (Q270470; also Q1364029), Alice in Wonderland (Q174385; also Q189875), Lilo & Stitch (Q36092; also Q59395971), Scarface (Q47075; also Q471306), Casino Royale (Q151904; also Q591272), Dune (Q60834962; also Q114819), The Mummy (Q202508; also Q23759268, Q909071), Batman (Q116852; also Q810857), How to Train Your Dragon (Q373096; also Q118904382), Mr. & Mrs. Smith (Q191040; also Q318651), Aladdin (Q27188178; also Q215518), The Jungle Book (Q16857406; also Q199839), All Quiet on the Western Front (Q272599; also Q108837349), … (+64 more)

**Null/broken record test: PASS — 0 null or broken records**

### movies-runtime — Movies: Runtime

- Items: **120** (allowed 100–130)
- sourceNote: Runtime in minutes — Wikidata P2047 via QLever (unit-converted); director P57. Films with ≥ 45 sitelinks and 70–260 min; films whose runtimes differ by more than 10 min (theatrical vs. extended cut) and same-named remakes excluded. Retrieved 2026-12-15.
- drawRules: `{"allowEqual": false, "minGapAbs": 5}`
- normalSort: `asc` (asc: Shortest → Longest; desc: Longest → Shortest)
- Stage 1 index rows: 5224; titles: 4458; stage 2 details asked for the top 200 only; eligible after details: 190; lowest kept sitelinks: 77

**Key item check**

| check | result | item |
|---|---|---|
| The Godfather | PASS | The Godfather — Francis Ford Coppola — 175 min |
| Titanic | PASS | Titanic — James Cameron — 194 min |
| Inception | PASS | Inception — Christopher Nolan — 148 min |
| The Matrix | PASS | The Matrix — Lilly & Lana Wachowski — 136 min |

**Must-be-excluded check**

| item | result |
|---|---|
| Dune | PASS — not in pool |
| The Lion King | PASS — not in pool |

**Lowest 3**

| label | sub | display | sourceRef |
|---|---|---|---|
| Oliver & Company | George Scribner | 72 min | Wikidata Q216929 P2047 |
| Lady and the Tramp | Wilfred Jackson & Clyde Geronimi | 75 min | Wikidata Q172284 P2047 |
| Sleeping Beauty | Wolfgang Reitherman & Les Clark | 75 min | Wikidata Q215617 P2047 |

**Highest 3**

| label | sub | display | sourceRef |
|---|---|---|---|
| Gone with the Wind | George Cukor & Victor Fleming | 238 min | Wikidata Q2875 P2047 |
| Lawrence of Arabia | David Lean | 216 min | Wikidata Q228186 P2047 |
| Schindler's List | Steven Spielberg | 195 min | Wikidata Q483941 P2047 |

**Random 6 samples**

| label | sub | display | sourceRef |
|---|---|---|---|
| Casablanca | Michael Curtiz | 102 min | Wikidata Q132689 P2047 |
| Star Wars: Episode II – Attack of the Clones | George Lucas | 142 min | Wikidata Q181069 P2047 |
| Amélie | Jean-Pierre Jeunet | 122 min | Wikidata Q484048 P2047 |
| Harry Potter and the Goblet of Fire | Mike Newell | 151 min | Wikidata Q102225 P2047 |
| Gladiator | Ridley Scott | 155 min | Wikidata Q128518 P2047 |
| The Departed | Martin Scorsese | 151 min | Wikidata Q172975 P2047 |

**Excluded during verification (not draw-rule related)**

- Name with parentheses: 2 — War and Peace (film series), (500) Days of Summer
- Runtime conflict > 10 min (e.g. theatrical vs. extended cut): 8 — The Lord of the Rings: The Fellowship of the Ring, The Good, the Bad and the Ugly, The Lord of the Rings: The Return of the King, The Lord of the Rings: The Two Towers, The Godfather Part II, Apocalypse Now, The Hobbit: An Unexpected Journey, The Shining
- Runtime outside 70–260 min: 2 — Bambi, Saludos Amigos
- Same name as another film with ≥ 30 sitelinks and ≥ 40% of its sitelinks (remake / ambiguous): 89 — The Lion King (Q36479; also Q27044293), Dumbo (Q40895; also Q24284798), Aladdin (Q215518; also Q27188178), Cinderella (Q191753; also Q15046091), Beauty and the Beast (Q179673; also Q19946102), Charlotte's Web (Q37785; also Q213773), The Jungle Book (Q199839; also Q16857406), Mulan (Q537407; also Q24284283), Robin Hood (Q19090; also Q223559, Q28811584), Hercules (Q271189; also Q14522493), Ben-Hur (Q180098; also Q18785102), Alice in Wonderland (Q189875; also Q174385), Peter Pan (Q270470; also Q1364029), Alice in Wonderland (Q174385; also Q189875), Lilo & Stitch (Q36092; also Q59395971), Scarface (Q47075; also Q471306), Casino Royale (Q151904; also Q591272), Dune (Q60834962; also Q114819), The Mummy (Q202508; also Q23759268, Q909071), Batman (Q116852; also Q810857), How to Train Your Dragon (Q373096; also Q118904382), Mr. & Mrs. Smith (Q191040; also Q318651), Aladdin (Q27188178; also Q215518), The Jungle Book (Q16857406; also Q199839), All Quiet on the Western Front (Q272599; also Q108837349), … (+64 more)

**Null/broken record test: PASS — 0 null or broken records**

### tv-series-debut — TV Series: Debut Year

- Items: **120** (allowed 100–130)
- sourceNote: Debut year — Wikidata P580 (start time), else P577 (publication date), exact year only, via QLever; genre P136 and country of origin P495 (REST Countries short names). TV, animated and miniseries with ≥ 35 sitelinks; news, talk, game, award and reality programmes, soap operas and telenovelas, same-named adaptations (both copies) and years after 2025 excluded. Retrieved 2026-12-15.
- drawRules: `{"allowEqual": false, "minGapAbs": 1}`
- normalSort: `asc` (asc: Oldest → Newest; desc: Newest → Oldest)
- Stage 1 index rows: 2045; titles: 1736; stage 2 details asked for the top 320 only; eligible after details: 320; lowest kept sitelinks: 52
- Series detail lookups (flat P580 / P577 / P582 / P1113 queries, no UNION): 9 query(ies) of ≤ 120; genre/country lookups (flat P31 / P136 / P495): 6 query(ies); 0 country entries without an ISO match kept the Wikidata label

**Key item check**

| check | result | item |
|---|---|---|
| Breaking Bad | PASS | Breaking Bad — Crime · USA — 2008 |
| Friends | PASS | Friends — Comedy · USA — 1994 |
| Game of Thrones | PASS | Game of Thrones — Fantasy · USA — 2011 |
| The Simpsons | PASS | The Simpsons — Comedy · USA — 1989 |
| Stranger Things | PASS | Stranger Things — Sci-Fi · USA — 2016 |
| Squid Game | PASS | Squid Game — Thriller · South Korea — 2021 |

**Must-be-excluded check**

| item | result |
|---|---|
| The Office | PASS — not in pool |
| Shameless | PASS — not in pool |
| Terra e paixão | PASS — not in pool |

**Lowest 3**

| label | sub | display | sourceRef |
|---|---|---|---|
| The Flintstones | Comedy · USA | 1960 | Wikidata Q201358 P580 |
| Doctor Who | Sci-Fi · UK | 1963 | Wikidata Q34316 P580 |
| Star Trek: The Original Series | Sci-Fi · USA | 1966 | Wikidata Q1077 P580 |

**Highest 3**

| label | sub | display | sourceRef |
|---|---|---|---|
| The Last of Us | Thriller · USA | 2023 | Wikidata Q87131973 P580 |
| Wednesday | Fantasy · USA | 2022 | Wikidata Q105553568 P580 |
| House of the Dragon | Fantasy · USA | 2022 | Wikidata Q72930269 P580 |

**Random 6 samples**

| label | sub | display | sourceRef |
|---|---|---|---|
| Star Trek: The Original Series | Sci-Fi · USA | 1966 | Wikidata Q1077 P580 |
| Descendants of the Sun | Comedy · South Korea | 2016 | Wikidata Q18652415 P580 |
| Downton Abbey | Historical · UK | 2010 | Wikidata Q83071 P580 |
| CSI: Crime Scene Investigation | Crime · USA | 2000 | Wikidata Q117396 P580 |
| ALF | Comedy · USA | 1986 | Wikidata Q264221 P580 |
| Shaun the Sheep | Comedy · UK | 2007 | Wikidata Q477959 P580 |

**Excluded during verification (not draw-rule related)**

- News, talk, game, award or reality programme: 1 — Saturday Night Live (variety show)
- Same name as another series with ≥ 20 sitelinks (adaptation / ambiguous; both excluded): 22 — The Office (Q23831; also Q23829), Avatar: The Last Airbender (Q11572; also Q109608844), iCarly (Q3013; also Q106091490), Twin Peaks (Q2085; also Q23971551), Ben 10 (Q207746; also Q27061887), House of Cards (Q3330940; also Q1055984), The Powerpuff Girls (Q1236206; also Q20107431), DuckTales (Q214107; also Q28739895), Shameless (Q23599; also Q23605), MacGyver (Q210257; also Q25397002), Teenage Mutant Ninja Turtles (Q158869; also Q249056, Q501338), Battlestar Galactica (Q237072; also Q2367132), Dallas (Q168708; also Q726735), The Office (Q23829; also Q23831), Knight Rider (Q464009; also Q838372), Queer as Folk (Q23619; also Q23623), The Smurfs (Q1216045; also Q69652877), Full House (Q465472; also Q386680), Teenage Mutant Ninja Turtles (Q249056; also Q158869, Q501338), Dynasty (Q584025; also Q29982557), DuckTales (Q28739895; also Q214107), Teenage Mutant Ninja Turtles (Q501338; also Q158869, Q249056)
- Soap opera or telenovela (daily serial): 3 — Desperate Housewives (soap opera), Magnificent Century (soap opera), Terra e paixão (telenovela)

**Null/broken record test: PASS — 0 null or broken records**

### tv-series-episodes — TV Series: Total Episodes

- Items: **100** (allowed 80–120)
- sourceNote: Total episodes — Wikidata P1113 via QLever; finished series only (exact P582 end year ≤ 2025); ongoing series excluded. 5–500 episodes, ≥ 30 sitelinks; episode counts must agree within max(2%, 2); talk, news, game, reality, soap opera and telenovela excluded; genre P136 and country P495. Retrieved 2026-12-15.
- drawRules: `{"allowEqual": false, "minGapPct": 10}`
- normalSort: `asc` (asc: Fewest episodes → Most episodes; desc: Most episodes → Fewest episodes)
- Stage 1 index rows: 2045; titles: 1736; stage 2 details asked for the top 320 only; eligible after details: 247; lowest kept sitelinks: 51

**Key item check**

| check | result | item |
|---|---|---|
| Breaking Bad | PASS | Breaking Bad — Crime · USA — 62 episodes |
| Friends | PASS | Friends — Comedy · USA — 236 episodes |
| Game of Thrones | PASS | Game of Thrones — Fantasy · USA — 73 episodes |
| Lost | PASS | Lost — Sci-Fi · USA — 121 episodes |
| Seinfeld | PASS | Seinfeld — Comedy · USA — 180 episodes |
| Chernobyl | PASS | Chernobyl — Historical · USA / UK — 5 episodes |

**Must-be-excluded check**

| item | result |
|---|---|
| The Simpsons | PASS — not in pool |
| One Piece | PASS — not in pool |
| Grey's Anatomy | PASS — not in pool |
| The Office | PASS — not in pool |
| Family Guy | PASS — not in pool |

**Lowest 3**

| label | sub | display | sourceRef |
|---|---|---|---|
| Chernobyl | Historical · USA / UK | 5 episodes | Wikidata Q48741246 P1113 + P582 |
| WandaVision | Superhero · USA | 9 episodes | Wikidata Q65980217 P1113 + P582 |
| Band of Brothers | Historical · USA | 10 episodes | Wikidata Q208048 P1113 + P582 |

**Highest 3**

| label | sub | display | sourceRef |
|---|---|---|---|
| Teletubbies | Series · UK | 425 episodes | Wikidata Q41403 P1113 + P582 |
| CSI: Crime Scene Investigation | Crime · USA | 337 episodes | Wikidata Q117396 P1113 + P582 |
| ER | Medical Drama · USA | 331 episodes | Wikidata Q207375 P1113 + P582 |

**Random 6 samples**

| label | sub | display | sourceRef |
|---|---|---|---|
| The Mentalist | Crime · USA | 151 episodes | Wikidata Q204228 P1113 + P582 |
| Mr. Bean | Comedy · UK | 14 episodes | Wikidata Q484020 P1113 + P582 |
| MythBusters | Series · USA | 173 episodes | Wikidata Q486844 P1113 + P582 |
| Dexter's Laboratory | Sci-Fi · USA | 78 episodes | Wikidata Q904733 P1113 + P582 |
| Star Trek: The Original Series | Sci-Fi · USA | 79 episodes | Wikidata Q1077 P1113 + P582 |
| Lost | Sci-Fi · USA | 121 episodes | Wikidata Q23567 P1113 + P582 |

**Excluded during verification (not draw-rule related)**

- Cancelled and revived (P580 after the last P582): ongoing or unclear: 15 — Family Guy, The Walking Dead, Gossip Girl, Arrow, The Amazing World of Gumball, Scrubs, Suits, American Idol, Samurai Jack, CSI: Miami, The Legend of Korra, Animaniacs, The Pacific, The Suite Life on Deck, How to Get Away with Murder
- Ends after 2025 (not finished): 1 — Happy Tree Friends
- Episode count conflict > max(2%, 2 episodes): 2 — Money Heist, Person of Interest
- Episode count outside 5–500: 3 — Thomas & Friends, Oggy and the Cockroaches, It
- Name contains a year (would give the answer away): 1 — Reply 1988
- Ongoing, or no exact end year (P582): 52 — The Simpsons, SpongeBob SquarePants, South Park, As Aventuras de Gui & Estopa, Doctor Who, Sesame Street, Grey's Anatomy, Rick and Morty, Peppa Pig, Masha and the Bear, Phineas and Ferb, Black Mirror, American Horror Story, Bluey, Criminal Minds, The Last of Us, Wednesday, House of the Dragon, NCIS, Saturday Night Live, Paw Patrol, The Mandalorian, American Dad!, The Loud House, Miraculous: Tales of Ladybug & Cat Noir, … (+27 more)
- Same name as another series with ≥ 20 sitelinks (adaptation / ambiguous; both excluded): 27 — The Office (Q23831; also Q23829), Avatar: The Last Airbender (Q11572; also Q109608844), iCarly (Q3013; also Q106091490), Twin Peaks (Q2085; also Q23971551), Ben 10 (Q207746; also Q27061887), House of Cards (Q3330940; also Q1055984), The Powerpuff Girls (Q1236206; also Q20107431), DuckTales (Q214107; also Q28739895), Shameless (Q23599; also Q23605), MacGyver (Q210257; also Q25397002), Teenage Mutant Ninja Turtles (Q158869; also Q249056, Q501338), Battlestar Galactica (Q237072; also Q2367132), Dallas (Q168708; also Q726735), The Office (Q23829; also Q23831), Knight Rider (Q464009; also Q838372), Queer as Folk (Q23619; also Q23623), The Smurfs (Q1216045; also Q69652877), Full House (Q465472; also Q386680), Teenage Mutant Ninja Turtles (Q249056; also Q158869, Q501338), Dynasty (Q584025; also Q29982557), DuckTales (Q28739895; also Q214107), Teenage Mutant Ninja Turtles (Q501338; also Q158869, Q249056), One Piece (Q109526557; also Q710324), Mission: Impossible (Q369111; also Q715107), Avatar: The Last Airbender (Q109608844; also Q11572), … (+2 more)
- Soap opera or telenovela (daily serial): 3 — Desperate Housewives (soap opera), Magnificent Century (soap opera), Terra e paixão (telenovela)

**Null/broken record test: PASS — 0 null or broken records**
