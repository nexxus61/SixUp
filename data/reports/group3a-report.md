# SixUp — Group 3A (Movies and TV Series) Verification Report

- Status: **PASSED with warnings**
- Generated (UTC): 2026-12-15T19:54:04Z
- Generator: scripts/fetch_group3a_screen.py v1.4.0
- Pool rule: no item is removed for small gaps or equal values; the game engine applies `drawRules` when drawing cards.
- Years: only Wikidata time precision ≥ 9 (exact year); nothing after 2025.

## Warnings

- tv-series-debut check: 'The Simpsons' is not in the pool (see exclusions)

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
| QLever Wikidata SPARQL: film index (QID, sitelinks, label) [direct wikibase:sitelinks] | 2026-12-15T19:54:06Z | 1,205,345 | `c63c7f2a0471c3e1f3a6f5fb8552b276580913fbbf36fec8b676f6b8655319ed` |
| QLever Wikidata SPARQL: film P577 (batch 1, 100 items) | 2026-12-15T19:54:07Z | 230,968 | `addcc565877a551727f6162a60b10dd44911ff2cd12c0c4941969ab9d15e1525` |
| QLever Wikidata SPARQL: film P577 (batch 2, 100 items) | 2026-12-15T19:54:08Z | 236,736 | `b3fd64809a4404b2ddc923473836e8f0077e858788e5dd8467c5192a576f47a7` |
| QLever Wikidata SPARQL: film P2047 (batch 1, 100 items) | 2026-12-15T19:54:09Z | 49,004 | `30446fd4aedf1b58453aa3b27e32a45791bf74c5f902f0f78ff78db5227e1d24` |
| QLever Wikidata SPARQL: film P2047 (batch 2, 100 items) | 2026-12-15T19:54:09Z | 47,360 | `e3755e4fd0cf9939782cf8ff5cd70fcfa522d069a0b35fb878ed83bd802e33d9` |
| QLever Wikidata SPARQL: film P31 (batch 1, 100 items) | 2026-12-15T19:54:10Z | 14,508 | `014052e906e42c14b619b967201aeba74caab2ce9c88b9e82d1f72ef9efc5bac` |
| QLever Wikidata SPARQL: film P31 (batch 2, 100 items) | 2026-12-15T19:54:10Z | 14,375 | `51b2d41d6105aa4158c2df2f8eb185f41809c41d5140ccf55c6b04d9683c8ae7` |
| QLever Wikidata SPARQL: film directors P57 (batch 1, 100 films) | 2026-12-15T19:54:11Z | 81,993 | `364d41db45324f98ccfd321acda3453716ec34d52bcc4638c5be4b745e54827c` |
| QLever Wikidata SPARQL: film directors P57 (batch 2, 100 films) | 2026-12-15T19:54:12Z | 67,076 | `debad44f1ce0d07ddbaf78cc0416296f5b186465328051101fbddfee18574cff` |
| REST Countries v3.1 source file (official GitLab repository) | 2026-12-15T19:54:12Z | 1,475,287 | `8209daa9fd26e842e84992739dfbfb272566b60357a6ee760955bb4e9f2cc18e` |
| QLever Wikidata SPARQL: TV series index (QID, sitelinks, label) [direct wikibase:sitelinks] | 2026-12-15T19:54:13Z | 371,140 | `156086236256c9d29b1e3fad19ccaafe18f9845dd18cbc33109dadf4814042b4` |
| QLever Wikidata SPARQL: series P580 (batch 1, 120 items) | 2026-12-15T19:54:14Z | 58,404 | `ceb0f4b19479686cf2771ed14b5f6c977817c49f240eae4fad5c5ae68a26ad7d` |
| QLever Wikidata SPARQL: series P580 (batch 2, 120 items) | 2026-12-15T19:54:15Z | 58,023 | `754cb74190d0f5b15cb2dc65306b25be44d8fac0435833aafb066fdb287145c7` |
| QLever Wikidata SPARQL: series P580 (batch 3, 80 items) | 2026-12-15T19:54:15Z | 38,281 | `507e4b76c084dc3897510cb85d23515e0ae95cebf7b5ff2a653e534399f075b1` |
| QLever Wikidata SPARQL: series P582 (batch 1, 120 items) | 2026-12-15T19:54:16Z | 48,304 | `db10488b11196c3c960262b3d52cb187bc58517ca4e4716614bc746a0dfec579` |
| QLever Wikidata SPARQL: series P582 (batch 2, 120 items) | 2026-12-15T19:54:16Z | 48,827 | `d994709272bb71f6a5b1ec686760105f16391d3e4fef3144a1d3151db2a19233` |
| QLever Wikidata SPARQL: series P582 (batch 3, 80 items) | 2026-12-15T19:54:17Z | 32,735 | `087d17764d400e1ae80c0969f7c809681d00d4c51fb34e69dd7fafaa9553e600` |
| QLever Wikidata SPARQL: series P1113 (batch 1, 120 items) | 2026-12-15T19:54:18Z | 44,574 | `5205dfe6fbe0e9ca253d9dd8053db29efe0f0fb742f6856d22c506258c44217a` |
| QLever Wikidata SPARQL: series P1113 (batch 2, 120 items) | 2026-12-15T19:54:18Z | 43,914 | `c14d2b76a18e6b88d3022641bc8f65ee53c26a603fd1e464b5134627a3ec3af0` |
| QLever Wikidata SPARQL: series P1113 (batch 3, 80 items) | 2026-12-15T19:54:19Z | 28,849 | `c25f7cfd2f2ee12f5c1c16bad3880ed0d73dab49af931f6a9a8889bbbf3a1bb8` |
| QLever Wikidata SPARQL: series P31 (batch 1, 32 items) | 2026-12-15T19:54:21Z | 7,551 | `d661b3beee92219c673b80d2b2dac6a8d6d8d841861f5f3da6eb91d8c04ab3c7` |
| QLever Wikidata SPARQL: series P136 (batch 1, 32 items) | 2026-12-15T19:54:22Z | 21,603 | `732e546b9951f4ce31741b3790c421d20a1be99a17fffae97bd114dcc2b12bd4` |
| QLever Wikidata SPARQL: series P495 (batch 1, 32 items) | 2026-12-15T19:54:22Z | 9,563 | `849bd77e63a27ade51095ef6c1d87de37582995451a6d59247f06a4996321768` |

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
- QLever Wikidata SPARQL: TV series index (QID, sitelinks, label) [direct wikibase:sitelinks]: 1606 rows (HTTP 200)
- QLever Wikidata SPARQL: series P580 (batch 1, 120 items): 127 rows (HTTP 200)
- QLever Wikidata SPARQL: series P580 (batch 2, 120 items): 126 rows (HTTP 200)
- QLever Wikidata SPARQL: series P580 (batch 3, 80 items): 83 rows (HTTP 200)
- QLever Wikidata SPARQL: series P582 (batch 1, 120 items): 105 rows (HTTP 200)
- QLever Wikidata SPARQL: series P582 (batch 2, 120 items): 106 rows (HTTP 200)
- QLever Wikidata SPARQL: series P582 (batch 3, 80 items): 71 rows (HTTP 200)
- QLever Wikidata SPARQL: series P1113 (batch 1, 120 items): 124 rows (HTTP 200)
- QLever Wikidata SPARQL: series P1113 (batch 2, 120 items): 122 rows (HTTP 200)
- QLever Wikidata SPARQL: series P1113 (batch 3, 80 items): 80 rows (HTTP 200)
- QLever Wikidata SPARQL: series P31 (batch 1, 160 items): 176 rows (HTTP 200)
- QLever Wikidata SPARQL: series P136 (batch 1, 160 items): 505 rows (HTTP 200)
- QLever Wikidata SPARQL: series P495 (batch 1, 160 items): 171 rows (HTTP 200)
- QLever Wikidata SPARQL: series P31 (batch 1, 32 items): 34 rows (HTTP 200)
- QLever Wikidata SPARQL: series P136 (batch 1, 32 items): 96 rows (HTTP 200)
- QLever Wikidata SPARQL: series P495 (batch 1, 32 items): 38 rows (HTTP 200)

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
- Stage 1 index rows: 1606; titles: 1349; stage 2 details asked for the top 320 only; eligible after details: 320; lowest kept sitelinks: 48
- Series detail lookups (flat P580 / P577 / P582 / P1113 queries, no UNION): 9 query(ies) of ≤ 120; genre/country lookups (flat P31 / P136 / P495): 6 query(ies); 0 country entries without an ISO match kept the Wikidata label

**Key item check**

| check | result | item |
|---|---|---|
| Breaking Bad | PASS | Breaking Bad — Crime · USA — 2008 |
| Friends | PASS | Friends — Comedy · USA — 1994 |
| Game of Thrones | PASS | Game of Thrones — Fantasy · USA — 2011 |
| The Simpsons | FAIL | not in pool |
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
| Doctor Who | Sci-Fi · UK | 1963 | Wikidata Q34316 P580 |
| Star Trek: The Original Series | Sci-Fi · USA | 1966 | Wikidata Q1077 P580 |
| Columbo | Crime · USA | 1968 | Wikidata Q371207 P580 |

**Highest 3**

| label | sub | display | sourceRef |
|---|---|---|---|
| The Last of Us | Thriller · USA | 2023 | Wikidata Q87131973 P580 |
| Wednesday | Fantasy · USA | 2022 | Wikidata Q105553568 P580 |
| House of the Dragon | Fantasy · USA | 2022 | Wikidata Q72930269 P580 |

**Random 6 samples**

| label | sub | display | sourceRef |
|---|---|---|---|
| Columbo | Crime · USA | 1968 | Wikidata Q371207 P580 |
| Riverdale | Drama · USA | 2017 | Wikidata Q23001951 P580 |
| Once Upon a Time | Fantasy · USA | 2011 | Wikidata Q23673 P580 |
| Scrubs | Comedy · USA | 2001 | Wikidata Q485668 P580 |
| Blackadder | Historical · UK | 1983 | Wikidata Q49019 P580 |
| The Mentalist | Crime · USA | 2008 | Wikidata Q204228 P580 |

**Excluded during verification (not draw-rule related)**

- News, talk, game, award or reality programme: 1 — Saturday Night Live (variety show)
- Same name as another series with ≥ 20 sitelinks (adaptation / ambiguous; both excluded): 13 — The Office (Q23831; also Q23829), iCarly (Q3013; also Q106091490), Twin Peaks (Q2085; also Q23971551), House of Cards (Q3330940; also Q1055984), Shameless (Q23599; also Q23605), MacGyver (Q210257; also Q25397002), Battlestar Galactica (Q237072; also Q2367132), Dallas (Q168708; also Q726735), The Office (Q23829; also Q23831), Knight Rider (Q464009; also Q838372), Queer as Folk (Q23619; also Q23623), Full House (Q465472; also Q386680), Dynasty (Q584025; also Q29982557)
- Soap opera or telenovela (daily serial): 6 — Desperate Housewives (soap opera), Magnificent Century (soap opera), Terra e paixão (telenovela), Beverly Hills, 90210 (soap opera), Carrossel (telenovela), One Tree Hill (soap opera)

**Null/broken record test: PASS — 0 null or broken records**

### tv-series-episodes — TV Series: Total Episodes

- Items: **100** (allowed 80–120)
- sourceNote: Total episodes — Wikidata P1113 via QLever; finished series only (exact P582 end year ≤ 2025); ongoing series excluded. 5–500 episodes, ≥ 30 sitelinks; episode counts must agree within max(2%, 2); talk, news, game, reality, soap opera and telenovela excluded; genre P136 and country P495. Retrieved 2026-12-15.
- drawRules: `{"allowEqual": false, "minGapPct": 10}`
- normalSort: `asc` (asc: Fewest episodes → Most episodes; desc: Most episodes → Fewest episodes)
- Stage 1 index rows: 1606; titles: 1349; stage 2 details asked for the top 320 only; eligible after details: 263; lowest kept sitelinks: 48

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
| The Queen's Gambit | Drama · USA | 7 episodes | Wikidata Q85808226 P1113 + P582 |
| WandaVision | Superhero · USA | 9 episodes | Wikidata Q65980217 P1113 + P582 |

**Highest 3**

| label | sub | display | sourceRef |
|---|---|---|---|
| Teletubbies | Series · UK | 425 episodes | Wikidata Q41403 P1113 + P582 |
| CSI: Crime Scene Investigation | Crime · USA | 337 episodes | Wikidata Q117396 P1113 + P582 |
| ER | Medical Drama · USA | 331 episodes | Wikidata Q207375 P1113 + P582 |

**Random 6 samples**

| label | sub | display | sourceRef |
|---|---|---|---|
| Monk | Crime · USA | 125 episodes | Wikidata Q189068 P1113 + P582 |
| Sherlock | Crime · UK | 13 episodes | Wikidata Q192837 P1113 + P582 |
| Pretty Little Liars | Thriller · USA | 160 episodes | Wikidata Q32450 P1113 + P582 |
| Merlin | Fantasy · UK | 65 episodes | Wikidata Q1176076 P1113 + P582 |
| Columbo | Crime · USA | 69 episodes | Wikidata Q371207 P1113 + P582 |
| The 100 | Sci-Fi · USA | 100 episodes | Wikidata Q13098946 P1113 + P582 |

**Excluded during verification (not draw-rule related)**

- Cancelled and revived (P580 after the last P582): ongoing or unclear: 10 — The Walking Dead, Gossip Girl, Arrow, Scrubs, Suits, American Idol, CSI: Miami, The Pacific, The Suite Life on Deck, How to Get Away with Murder
- Ends after 2025 (not finished): 1 — Heartstopper
- Episode count conflict > max(2%, 2 episodes): 2 — Money Heist, Person of Interest
- Episode count outside 5–500: 1 — It
- Name contains a year (would give the answer away): 1 — Reply 1988
- Ongoing, or no exact end year (P582): 43 — Doctor Who, Sesame Street, Grey's Anatomy, Black Mirror, American Horror Story, Criminal Minds, The Last of Us, Wednesday, House of the Dragon, NCIS, Saturday Night Live, The Mandalorian, Totally Spies!, The Boys, The Witcher, True Detective, Euphoria, WWE SmackDown, Pokémon, The Lord of the Rings: The Rings of Power, WWE Raw, All of Us Are Dead, Fargo, Heated Rivalry, Law & Order, … (+18 more)
- Same name as another series with ≥ 20 sitelinks (adaptation / ambiguous; both excluded): 17 — The Office (Q23831; also Q23829), iCarly (Q3013; also Q106091490), Twin Peaks (Q2085; also Q23971551), House of Cards (Q3330940; also Q1055984), Shameless (Q23599; also Q23605), MacGyver (Q210257; also Q25397002), Battlestar Galactica (Q237072; also Q2367132), Dallas (Q168708; also Q726735), The Office (Q23829; also Q23831), Knight Rider (Q464009; also Q838372), Queer as Folk (Q23619; also Q23623), Full House (Q465472; also Q386680), Dynasty (Q584025; also Q29982557), One Piece (Q109526557; also Q710324), Mission: Impossible (Q369111; also Q715107), Magnum, P.I. (Q254689; also Q53230783), Lost in Space (Q25341232; also Q536137)
- Soap opera or telenovela (daily serial): 6 — Desperate Housewives (soap opera), Magnificent Century (soap opera), Terra e paixão (telenovela), Beverly Hills, 90210 (soap opera), Carrossel (telenovela), One Tree Hill (soap opera)

**Null/broken record test: PASS — 0 null or broken records**
