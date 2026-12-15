# SixUp — Group 3B (Games, Books, Albums and Paintings) Verification Report

- Status: **PASSED with warnings**
- Generated (UTC): 2026-12-15T19:25:51Z
- Generator: scripts/fetch_group3b_culture.py v1.0.0
- Pool rule: no item is removed for small gaps or equal values; the game engine applies `drawRules` when drawing cards.
- Years: only Wikidata time precision ≥ 9 (exact year); nothing after 2025. Labels: @en preferred, @mul accepted.

## Warnings

- video-games-year check: 'Tetris' is not in the pool (see exclusions)
- books-year check: 'Frankenstein' is not in the pool (see exclusions)
- albums-year check: 'Rumours' is not in the pool (see exclusions)
- paintings-year check: 'The Scream' is not in the pool (see exclusions)
- paintings-year check: 'The Last Supper' is not in the pool (see exclusions)

## Summary

| category | items | allowed | drawRules | null/broken |
|---|---|---|---|---|
| video-games-year | 120 | 100–130 | `{"allowEqual": false, "minGapAbs": 1}` | 0 (PASS) |
| books-year | 120 | 100–130 | `{"allowEqual": false, "minGapAbs": 1}` | 0 (PASS) |
| albums-year | 120 | 100–130 | `{"allowEqual": false, "minGapAbs": 1}` | 0 (PASS) |
| paintings-year | 105 | 90–120 | `{"allowEqual": false, "minGapAbs": 1}` | 0 (PASS) |

## Raw source digests (data/raw/ is not committed)

| source | retrieved (UTC) | bytes | SHA-256 |
|---|---|---|---|
| QLever Wikidata SPARQL: Video Games: Release Year (P577 earliest exact year) [direct wikibase:sitelinks] | 2026-12-15T19:25:54Z | 791,521 | `8637ba98c3992ce37298be0144b5e7c73477ebfdbe4010509a573217bc0c4578` |
| QLever Wikidata SPARQL: video-games-year classes and developer (P178), else publisher (P123) (batch 1, 160 items) | 2026-12-15T19:26:01Z | 344,169 | `ca143955701ba833361c524e2041a9fe2d1f17dc8b37652c148880034ac38e15` |
| QLever Wikidata SPARQL: missing key item trace (video-games-year) | 2026-12-15T19:26:10Z | 2,229 | `4071df4706e8b8e3482e3d187851eea81b34fadc7d6ee13551b0cdaa9b61cfdb` |
| QLever Wikidata SPARQL: Famous Books: First Published (P577 earliest exact year) [direct wikibase:sitelinks] | 2026-12-15T19:26:13Z | 636,404 | `9ae0e84e531e3936cc6ccfe4d914ec5d5a14b9b711bf8614d829e1d9386d2200` |
| QLever Wikidata SPARQL: books-year classes and author (P50) (batch 1, 160 items) | 2026-12-15T19:26:18Z | 190,312 | `1154cd3720d9552f15bfbb63efdf6af7ca6be094d1ca9a19060d41099166ade3` |
| QLever Wikidata SPARQL: missing key item trace (books-year) | 2026-12-15T19:26:24Z | 2,875 | `9ff4e31990ca3c069a2661bff39666b47038b952423bd223ae5ef54b708fa398` |
| QLever Wikidata SPARQL: Iconic Albums: Release Year (P577 earliest exact year) [direct wikibase:sitelinks] | 2026-12-15T19:26:26Z | 1,149,554 | `cb257cb4898ebb873814a03435cb6d4e7ad0ed12face369fdc919421fb89614c` |
| QLever Wikidata SPARQL: albums-year classes and performer (P175) (batch 1, 160 items) | 2026-12-15T19:26:31Z | 156,752 | `6696f1550046968f31e7c0be830f0abf259181a22e7967de6e1385f67f017bf6` |
| QLever Wikidata SPARQL: missing key item trace (albums-year) | 2026-12-15T19:26:38Z | 726 | `8a5e801d206e3f4e17d1bcd5ed0d16ff661590814feb8bb4da8efd4f61356d36` |
| QLever Wikidata SPARQL: Famous Paintings: Year Created (P571 earliest exact year) [direct wikibase:sitelinks] | 2026-12-15T19:27:06Z | 130,594 | `e5a20cc26fa9985fc56d0bb62a48873f19b6e257701e51d3fc24339ebcc5ed6d` |
| QLever Wikidata SPARQL: paintings-year classes and artist (P170) (batch 1, 126 items) | 2026-12-15T19:27:13Z | 132,808 | `e859fc70bc1913ee2999e34d31aa9c24fdee53ac78f54654687e5f6a15c324b4` |
| QLever Wikidata SPARQL: missing key item trace (paintings-year) | 2026-12-15T19:27:24Z | 1,985 | `336a09ae5235a0565716b62dd95d6fb8bccb5c4bbab104224510fa3b17c6ac21` |

## SPARQL attempts (QLever)

- QLever Wikidata SPARQL: Video Games: Release Year (P577 earliest exact year) [direct wikibase:sitelinks]: 1703 rows (HTTP 200)
- QLever Wikidata SPARQL: video-games-year classes and developer (P178), else publisher (P123) (batch 1, 160 items): 989 rows (HTTP 200)
- QLever Wikidata SPARQL: missing key item trace (video-games-year): 7 rows (HTTP 200)
- QLever Wikidata SPARQL: Famous Books: First Published (P577 earliest exact year) [direct wikibase:sitelinks]: 1366 rows (HTTP 200)
- QLever Wikidata SPARQL: books-year classes and author (P50) (batch 1, 160 items): 547 rows (HTTP 200)
- QLever Wikidata SPARQL: missing key item trace (books-year): 9 rows (HTTP 200)
- QLever Wikidata SPARQL: Iconic Albums: Release Year (P577 earliest exact year) [direct wikibase:sitelinks]: 2491 rows (HTTP 200)
- QLever Wikidata SPARQL: albums-year classes and performer (P175) (batch 1, 160 items): 458 rows (HTTP 200)
- QLever Wikidata SPARQL: missing key item trace (albums-year): 2 rows (HTTP 200)
- QLever Wikidata SPARQL: Famous Paintings: Year Created (P571 earliest exact year) [direct wikibase:sitelinks]: 279 rows (HTTP 200)
- QLever Wikidata SPARQL: paintings-year classes and artist (P170) (batch 1, 126 items): 382 rows (HTTP 200)
- QLever Wikidata SPARQL: missing key item trace (paintings-year): 6 rows (HTTP 200)

## Categories

### video-games-year — Video Games: Release Year

- Items: **120** (allowed 100–130)
- sourceNote: Release year — Wikidata P577 (earliest publication date with an exact year) via QLever; video games (P31 = Q7889) with ≥ 35 sitelinks; sub = developer (P178), else publisher (P123). Names with a 4-digit number, names in parentheses and same-named remakes (rival ≥ 25 sitelinks and ≥ 40%: both copies) excluded; 1950–2025. Retrieved 2026-12-15.
- drawRules: `{"allowEqual": false, "minGapAbs": 1}`
- normalSort: `asc` (asc: Oldest → Newest; desc: Newest → Oldest)
- Query rows: 1703; works: 945; eligible before enrichment: 295; classes and developer (P178), else publisher (P123) asked for the top ≤ 160 only (1 batch); lowest kept sitelinks: 43

**Key item check**

| check | result | item |
|---|---|---|
| Minecraft | PASS | Minecraft — Microsoft & Mojang Studios — 2009 |
| Tetris | FAIL | not in pool |
| Super Mario Bros. | PASS | Super Mario Bros. — Nintendo Entertainment Analysis & Development — 1985 |
| Grand Theft Auto V | PASS | Grand Theft Auto V — Rockstar North — 2013 |
| The Legend of Zelda: Breath of the Wild | PASS | The Legend of Zelda: Breath of the Wild — Monolith Soft Inc. — 2017 |
| Half-Life | PASS | Half-Life — Valve Corporation — 1998 |
| Portal | PASS | Portal — Valve Corporation — 2007 |

**Missing key item trace (live Wikidata via QLever)**

- Tetris: Q71910, 95 sitelinks — label language: mul — P31: NP-complete game, arcade video game machine, esports discipline, video game, video game series — excluded — Expansion, add-on or series
- Tetris: Q104044312, 24 sitelinks — label language: en, mul — P31: film — excluded — Expansion, add-on or series

**Must-be-excluded check**

| item | result |
|---|---|
| Cyberpunk 2077 | PASS — not in pool |
| Doom | PASS — not in pool |
| God of War | PASS — not in pool |

**Lowest 3**

| label | sub | display | sourceRef |
|---|---|---|---|
| Pong | Atari, Inc. | 1972 | Wikidata Q216293 P577 |
| Space Invaders | Taito | 1978 | Wikidata Q220665 P577 |
| Pac-Man | Namco | 1980 | Wikidata Q173626 P577 |

**Highest 3**

| label | sub | display | sourceRef |
|---|---|---|---|
| Elden Ring | FromSoftware | 2022 | Wikidata Q64826862 P577 |
| Wordle | Josh Wardle | 2021 | Wikidata Q110367996 P577 |
| Valorant | Riot Games | 2020 | Wikidata Q86919275 P577 |

**Random 6 samples**

| label | sub | display | sourceRef |
|---|---|---|---|
| Grand Theft Auto III | Rockstar North | 2001 | Wikidata Q149106 P577 |
| Horizon Zero Dawn | Sony Interactive Entertainment | 2017 | Wikidata Q20155528 P577 |
| Fallout 4 | Bethesda Game Studios | 2015 | Wikidata Q10493813 P577 |
| The Legend of Zelda: Breath of the Wild | Monolith Soft Inc. | 2017 | Wikidata Q17185964 P577 |
| Genshin Impact | miHoYo | 2020 | Wikidata Q65059474 P577 |
| Grand Theft Auto IV | Rockstar North | 2008 | Wikidata Q94797 P577 |

**Excluded during verification (not draw-rule related)**

- After 2025: 1 — Grand Theft Auto VI (2026)
- Expansion, add-on or series: 1 — Tetris (video game series)
- Name contains a year (would give the answer away): 3 — Cyberpunk 2077, 2048, Metro 2033
- Same name as another work with ≥ 25 sitelinks and ≥ 40% of its sitelinks (remake / ambiguous): 12 — Doom (Q189784; also Q513867), Resident Evil 4 (Q275950; also Q112231148), Need for Speed: Most Wanted (Q220365; also Q1880781), Overwatch (Q18515944; also Q73163646), God of War (Q817369; also Q18345138), God of War (Q18345138; also Q817369), Resident Evil (Q1248594; also Q622336), Tomb Raider (Q317620; also Q1757876), Resident Evil 2 (Q733992; also Q54920200), Sonic the Hedgehog (Q37123; also Q1068669), Tomb Raider (Q1757876; also Q317620), Doom (Q513867; also Q189784)

**Null/broken record test: PASS — 0 null or broken records**

### books-year — Famous Books: First Published

- Items: **120** (allowed 100–130)
- sourceNote: First published — Wikidata P577 (earliest exact year) via QLever; literary works, novels and written works with ≥ 40 sitelinks; author (P50) required. Religious texts, encyclopedias, periodicals, manga, comics and book series excluded; names with a 4-digit number or parentheses excluded; 1450–2025. Retrieved 2026-12-15.
- drawRules: `{"allowEqual": false, "minGapAbs": 1}`
- normalSort: `asc` (asc: Oldest → Newest; desc: Newest → Oldest)
- Query rows: 1366; works: 1130; eligible before enrichment: 343; classes and author (P50) asked for the top ≤ 160 only (1 batch); lowest kept sitelinks: 59

**Key item check**

| check | result | item |
|---|---|---|
| Pride and Prejudice | PASS | Pride and Prejudice — Jane Austen — 1813 |
| Don Quixote | PASS | Don Quixote — Miguel de Cervantes — 1605 |
| Frankenstein | FAIL | not in pool |
| The Great Gatsby | PASS | The Great Gatsby — F. Scott Fitzgerald — 1925 |
| The Hobbit | PASS | The Hobbit — J. R. R. Tolkien — 1937 |
| Harry Potter and the Philosopher's Stone | PASS | Harry Potter and the Philosopher's Stone — J. K. Rowling — 1997 |
| Crime and Punishment | PASS | Crime and Punishment — Fyodor Dostoyevsky — 1866 |

**Missing key item trace (live Wikidata via QLever)**

- Frankenstein: Q546829, 50 sitelinks — label language: en, mul — P31: film — not returned by the category query (class, exact date or sitelinks)
- Frankenstein: Q223889, 41 sitelinks — label language: en — P31: Wikimedia disambiguation page — not returned by the category query (class, exact date or sitelinks)

**Must-be-excluded check**

| item | result |
|---|---|
| 1984 | PASS — not in pool |
| Bible | PASS — not in pool |
| Encyclopædia Britannica | PASS — not in pool |

**Lowest 3**

| label | sub | display | sourceRef |
|---|---|---|---|
| The Prince | Niccolò Machiavelli | 1532 | Wikidata Q131719 P577 |
| Journey to the West | Wu Cheng'en | 1592 | Wikidata Q70784 P577 |
| The Merchant of Venice | William Shakespeare | 1600 | Wikidata Q206400 P577 |

**Highest 3**

| label | sub | display | sourceRef |
|---|---|---|---|
| Twilight | Stephenie Meyer | 2005 | Wikidata Q189378 P577 |
| Harry Potter and the Half-Blood Prince | J. K. Rowling | 2005 | Wikidata Q46887 P577 |
| The Kite Runner | Khaled Hosseini | 2003 | Wikidata Q637839 P577 |

**Random 6 samples**

| label | sub | display | sourceRef |
|---|---|---|---|
| Pride and Prejudice | Jane Austen | 1813 | Wikidata Q170583 P577 |
| Leviathan | Thomas Hobbes | 1651 | Wikidata Q193034 P577 |
| Madame Bovary | Gustave Flaubert | 1857 | Wikidata Q193417 P577 |
| For Whom the Bell Tolls | Ernest Hemingway | 1940 | Wikidata Q200920 P577 |
| Through the Looking-Glass | Lewis Carroll | 1871 | Wikidata Q220331 P577 |
| Treasure Island | Robert Louis Stevenson | 1883 | Wikidata Q185118 P577 |

**Excluded during verification (not draw-rule related)**

- Before 1450: 14 — Epistle to the Galatians (48), The Canterbury Tales (1387), Commentarii de Bello Gallico (58 BCE), Diamond Sutra (868), The Knight in the Panther's Skin (1180), The Secret History of the Mongols (1240), Canon of Medicine (1025), Phaedrus (370 BCE), Yongle Encyclopedia (1408), The History of the Kings of Britain (1136), Timaeus (360 BCE), Golden Legend (1298), Te Deum (414), Germania (98)
- Magazine, newspaper or periodical: 1 — Guinness World Records (periodical)
- Manga, comic or book series: 2 — The Lord of the Rings (novel series), Faust (series of creative works)
- No author (P50) with an @en/@mul name: 1 — Didache
- Religious or sacred text: 2 — Book of Mormon (religious text), Gospel of Thomas (apocryphal gospel)
- Same name as another work with ≥ 25 sitelinks and ≥ 40% of its sitelinks (remake / ambiguous): 2 — Inferno (Q4845793; also Q4509219), Inferno (Q4509219; also Q4845793)

**Null/broken record test: PASS — 0 null or broken records**

### albums-year — Iconic Albums: Release Year

- Items: **120** (allowed 100–130)
- sourceNote: Release year — Wikidata P577 (earliest exact year) via QLever; studio albums and albums with ≥ 30 sitelinks; performer (P175) required. Compilation, live, soundtrack, single and EP releases, names with a 4-digit number or parentheses and same-named albums (rival ≥ 20 sitelinks and ≥ 40%: both copies) excluded; 1950–2025. Retrieved 2026-12-15.
- drawRules: `{"allowEqual": false, "minGapAbs": 1}`
- normalSort: `asc` (asc: Oldest → Newest; desc: Newest → Oldest)
- Query rows: 2491; works: 1723; eligible before enrichment: 399; classes and performer (P175) asked for the top ≤ 160 only (1 batch); lowest kept sitelinks: 39

**Key item check**

| check | result | item |
|---|---|---|
| Thriller | PASS | Thriller — Michael Jackson — 1982 |
| Abbey Road | PASS | Abbey Road — The Beatles — 1969 |
| The Dark Side of the Moon | PASS | The Dark Side of the Moon — Pink Floyd — 1973 |
| Nevermind | PASS | Nevermind — Nirvana — 1991 |
| Back in Black | PASS | Back in Black — AC/DC — 1980 |
| Rumours | FAIL | not in pool |
| OK Computer | PASS | OK Computer — Radiohead — 1997 |

**Missing key item trace (live Wikidata via QLever)**

- Rumours: Q695405, 33 sitelinks — label language: en, mul — P31: album — returned by the category query but not selected (ranked below the target)

**Must-be-excluded check**

| item | result |
|---|---|
| 1989 | PASS — not in pool |
| 1999 | PASS — not in pool |

**Lowest 3**

| label | sub | display | sourceRef |
|---|---|---|---|
| Please Please Me | The Beatles | 1963 | Wikidata Q181826 P577 |
| With the Beatles | The Beatles | 1963 | Wikidata Q182389 P577 |
| A Hard Day's Night | The Beatles | 1964 | Wikidata Q182518 P577 |

**Highest 3**

| label | sub | display | sourceRef |
|---|---|---|---|
| Mayhem | Lady Gaga | 2025 | Wikidata Q131919251 P577 |
| Chromatica | Lady Gaga | 2020 | Wikidata Q86919359 P577 |
| Reputation | Taylor Swift | 2017 | Wikidata Q37814092 P577 |

**Random 6 samples**

| label | sub | display | sourceRef |
|---|---|---|---|
| Atom Heart Mother | Pink Floyd | 1970 | Wikidata Q210122 P577 |
| The Division Bell | Pink Floyd | 1994 | Wikidata Q208521 P577 |
| Back in Black | AC/DC | 1980 | Wikidata Q155715 P577 |
| Ride the Lightning | Metallica | 1984 | Wikidata Q190989 P577 |
| A Saucerful of Secrets | Pink Floyd | 1968 | Wikidata Q207661 P577 |
| News of the World | Queen | 1977 | Wikidata Q309021 P577 |

**Excluded during verification (not draw-rule related)**

- Compilation, live, soundtrack, single or EP: 1 — The Fame Monster (extended play)
- Name contains a year (would give the answer away): 2 — 1989, Is There Anybody Out There? The Wall Live 1980–81
- Name with parentheses: 3 — Animals (Pink Floyd album), LOL <(^^,)>, (What's the Story) Morning Glory?
- Same name as another work with ≥ 20 sitelinks and ≥ 40% of its sitelinks (remake / ambiguous): 8 — Queen (Q193490; also Q52866322), Folklore (Q97620733; also Q845703), Red (Q858750; also Q928448), Blackout (Q192755; also Q170176), X (Q208332; also Q16623588), Greatest Hits (Q157719; also Q429435, Q722680, Q847697), David Bowie (Q1753009; also Q1648283), Infinite (Q676125; also Q28021286, Q845178)

**Null/broken record test: PASS — 0 null or broken records**

### paintings-year — Famous Paintings: Year Created

- Items: **105** (allowed 90–120)
- sourceNote: Year created — Wikidata P571 (inception, exact year) via QLever; paintings (P31 = Q3305213) with ≥ 25 sitelinks; artist (P170) required. Paintings whose P571 values differ by more than 2 years, generic or shared titles, names in parentheses excluded; 1300–2025. Retrieved 2026-12-15.
- drawRules: `{"allowEqual": false, "minGapAbs": 1}`
- normalSort: `asc` (asc: Oldest → Newest; desc: Newest → Oldest)
- Query rows: 279; works: 267; eligible before enrichment: 126; classes and artist (P170) asked for the top ≤ 160 only (1 batch); lowest kept sitelinks: 26

**Key item check**

| check | result | item |
|---|---|---|
| The Starry Night | PASS | The Starry Night — Vincent van Gogh — 1889 |
| The Scream | FAIL | not in pool |
| Guernica | PASS | Guernica — Pablo Picasso — 1937 |
| Girl with a Pearl Earring | PASS | Girl with a Pearl Earring — Johannes Vermeer — 1665 |
| The Persistence of Memory | PASS | The Persistence of Memory — Salvador Dalí — 1931 |
| The Last Supper | FAIL | not in pool |
| American Gothic | PASS | American Gothic — Grant Wood — 1930 |

**Missing key item trace (live Wikidata via QLever)**

- The Scream: Q471379, 80 sitelinks — label language: en — P31: group of paintings — not returned by the category query (class, exact date or sitelinks)
- The Last Supper: Q128910, 89 sitelinks — label language: en — P31: fresco painting, wall painting, work of art — not returned by the category query (class, exact date or sitelinks)
- The Last Supper: Q398723, 25 sitelinks — label language: en — P31: Wikimedia disambiguation page — not returned by the category query (class, exact date or sitelinks)

**Must-be-excluded check**

| item | result |
|---|---|
| Self-Portrait | PASS — not in pool |
| The Annunciation | PASS — not in pool |

**Lowest 3**

| label | sub | display | sourceRef |
|---|---|---|---|
| Ghent Altarpiece | Jan van Eyck & Hubert van Eyck | 1432 | Wikidata Q734834 P571 |
| Arnolfini Portrait | Jan van Eyck | 1434 | Wikidata Q220859 P571 |
| The Descent from the Cross | Rogier van der Weyden | 1435 | Wikidata Q568847 P571 |

**Highest 3**

| label | sub | display | sourceRef |
|---|---|---|---|
| Campbell's Soup Cans | Andy Warhol | 1962 | Wikidata Q2697937 P571 |
| Nighthawks | Edward Hopper | 1942 | Wikidata Q83872 P571 |
| Guernica | Pablo Picasso | 1937 | Wikidata Q175036 P571 |

**Random 6 samples**

| label | sub | display | sourceRef |
|---|---|---|---|
| Portrait of Adele Bloch-Bauer I | Gustav Klimt | 1907 | Wikidata Q354396 P571 |
| The Beheading of Saint John the Baptist | Caravaggio | 1608 | Wikidata Q2727560 P571 |
| Las Meninas | Diego Velázquez | 1656 | Wikidata Q208758 P571 |
| Bal du moulin de la Galette | Pierre-Auguste Renoir | 1876 | Wikidata Q683274 P571 |
| The Burial of the Count of Orgaz | El Greco | 1586 | Wikidata Q94802 P571 |
| Woman Holding a Balance | Johannes Vermeer | 1665 | Wikidata Q969367 P571 |

**Excluded during verification (not draw-rule related)**

- Before 1300: 1 — Theotokos of Vladimir (1125)
- Generic or shared title (ambiguous): 2 — Adoration of the Magi, Annunciation
- Name contains a year (would give the answer away): 3 — The Third of May 1808, Ivan the Terrible and his son Ivan on November 16, 1581, The Second of May 1808
- Name with parentheses: 1 — Black Square (1915)
- Same name as another work with ≥ 20 sitelinks and ≥ 40% of its sitelinks (remake / ambiguous): 5 — The Birth of Venus (Q151047; also Q1283024), The Kiss (Q698487; also Q1195035), The Birth of Venus (Q1283024; also Q1212861, Q151047), The Kiss (Q1195035; also Q698487), Danaë (Q2294441; also Q1445107)
- Year disputed (P571 values differ by more than 2 years): 3 — Salvator Mundi (1490–1500), Netherlandish Proverbs (1551–1559), Return of the Prodigal Son (1665–1668)

**Null/broken record test: PASS — 0 null or broken records**
