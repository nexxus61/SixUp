# SixUp — Group 3B (Games, Books, Albums and Paintings) Verification Report

- Status: **PASSED with warnings**
- Generated (UTC): 2026-12-16T08:17:50Z
- Generator: scripts/fetch_group3b_culture.py v1.2.0
- Pool rule: no item is removed for small gaps or equal values; the game engine applies `drawRules` when drawing cards.
- Years: only Wikidata time precision ≥ 9 (exact year); nothing after 2025. Labels: @en preferred, @mul accepted.

## Warnings

- albums-year check: 'Rumours' is not in the pool (see exclusions)
- paintings-year check: 'The Last Supper' is not in the pool (see exclusions)

## Summary

| category | items | allowed | drawRules | null/broken |
|---|---|---|---|---|
| video-games-year | 120 | 100–130 | `{"allowEqual": false, "minGapAbs": 1}` | 0 (PASS) |
| books-year | 120 | 100–130 | `{"allowEqual": false, "minGapAbs": 1}` | 0 (PASS) |
| albums-year | 111 | 100–130 | `{"allowEqual": false, "minGapAbs": 1}` | 0 (PASS) |
| paintings-year | 105 | 90–120 | `{"allowEqual": false, "minGapAbs": 1}` | 0 (PASS) |

## Raw source digests (data/raw/ is not committed)

| source | retrieved (UTC) | bytes | SHA-256 |
|---|---|---|---|
| QLever Wikidata SPARQL: Video Games: Release Year (P577 earliest exact year) [direct wikibase:sitelinks] | 2026-12-16T08:17:52Z | 791,521 | `ab3abde8f3a9c121e818a39ae8f9ab2bd1c9afa8f7770d65d6ba632de91cca73` |
| QLever Wikidata SPARQL: video-games-year classes and developer (P178), else publisher (P123) (batch 1, 160 items) | 2026-12-16T08:17:55Z | 344,169 | `759c5b07c1dbf589fe913f1534e0938a95c3b9acc304100bdd5bb10b64b9e02c` |
| QLever Wikidata SPARQL: Famous Books: First Published (P577 earliest exact year) [direct wikibase:sitelinks] | 2026-12-16T08:17:56Z | 636,404 | `8f9417148d186670e1d5c12586bcf3bfa1a783703a49058555ad2e246438a0e5` |
| QLever Wikidata SPARQL: books-year classes and author (P50) (batch 1, 160 items) | 2026-12-16T08:17:59Z | 190,312 | `0e85a676a56b04c8ea5ce404d65fab2f226bd50dd02eccb3f537a2d211de8a4e` |
| QLever Wikidata SPARQL: Iconic Albums: Release Year (P577 earliest exact year) [direct wikibase:sitelinks] | 2026-12-16T08:18:01Z | 1,150,015 | `8f06a7299056323b94d6dc0fb3cacb3a16b22fd118ead7e8538cf4ecb2170f99` |
| QLever Wikidata SPARQL: albums-year classes and performer (P175) (batch 1, 110 items) | 2026-12-16T08:18:03Z | 108,794 | `c579be514a1e5232dbd84c176198f2131569bca3c62112d7fa66f5a9cb77ebdc` |
| QLever Wikidata SPARQL: albums-year classes and performer (P175) (batch 2, 110 items) | 2026-12-16T08:18:06Z | 106,600 | `b90d6c16b7e2eb32ff0c3d0b219ef6334111444c4625ffc7e9e0c0eac6483058` |
| QLever Wikidata SPARQL: missing key item trace (albums-year) | 2026-12-16T08:18:09Z | 726 | `dfc4853b488b79ad72576df640c54abf4d9371b9511a208ee9300ab08a0bdfc1` |
| QLever Wikidata SPARQL: Famous Paintings: Year Created (P571 earliest exact year) [direct wikibase:sitelinks] | 2026-12-16T08:18:10Z | 131,543 | `e357b94da76e326d83a7df3d5f5e041685605a237ac07f674fece6554437f526` |
| QLever Wikidata SPARQL: paintings-year classes and artist (P170) (batch 1, 125 items) | 2026-12-16T08:18:12Z | 131,753 | `ea60cbc37fbd58f4b51cd0e38faa4b683a558cac252482e11217b023fe084616` |
| QLever Wikidata SPARQL: missing key item trace (paintings-year) | 2026-12-16T08:18:16Z | 1,679 | `14236c3bf8ae6bc919414102911be930462267071450e5bf2e15adf6ebd1a70e` |

## SPARQL attempts (QLever)

- QLever Wikidata SPARQL: Video Games: Release Year (P577 earliest exact year) [direct wikibase:sitelinks]: 1703 rows (HTTP 200)
- QLever Wikidata SPARQL: video-games-year classes and developer (P178), else publisher (P123) (batch 1, 160 items): 989 rows (HTTP 200)
- QLever Wikidata SPARQL: Famous Books: First Published (P577 earliest exact year) [direct wikibase:sitelinks]: 1366 rows (HTTP 200)
- QLever Wikidata SPARQL: books-year classes and author (P50) (batch 1, 160 items): 547 rows (HTTP 200)
- QLever Wikidata SPARQL: Iconic Albums: Release Year (P577 earliest exact year) [direct wikibase:sitelinks]: 2492 rows (HTTP 200)
- QLever Wikidata SPARQL: albums-year classes and performer (P175) (batch 1, 110 items): 318 rows (HTTP 200)
- QLever Wikidata SPARQL: albums-year classes and performer (P175) (batch 2, 110 items): 311 rows (HTTP 200)
- QLever Wikidata SPARQL: missing key item trace (albums-year): 2 rows (HTTP 200)
- QLever Wikidata SPARQL: Famous Paintings: Year Created (P571 earliest exact year) [direct wikibase:sitelinks]: 281 rows (HTTP 200)
- QLever Wikidata SPARQL: paintings-year classes and artist (P170) (batch 1, 125 items): 379 rows (HTTP 200)
- QLever Wikidata SPARQL: missing key item trace (paintings-year): 5 rows (HTTP 200)

## Categories

### video-games-year — Video Games: Release Year

- Items: **120** (allowed 100–130)
- sourceNote: Release year — Wikidata P577 (earliest publication date with an exact year) via QLever; video games (P31 = Q7889) with ≥ 35 sitelinks; sub = developer (P178), else publisher (P123). Names with a 4-digit number, names in parentheses and same-named remakes (rival ≥ 25 sitelinks and ≥ 40%: both copies), expansions and pure game series excluded (a series that is also an arcade game stays); 1950–2025. Retrieved 2026-12-16.
- drawRules: `{"allowEqual": false, "minGapAbs": 1}`
- normalSort: `asc` (asc: Oldest → Newest; desc: Newest → Oldest)
- Query rows: 1703; works: 945; eligible before enrichment: 295; classes and developer (P178), else publisher (P123) asked for the top ≤ 160 only (160 asked, 1 batch(es)); lowest kept sitelinks: 43

**Key item check**

| check | result | item |
|---|---|---|
| Minecraft | PASS | Minecraft — Microsoft & Mojang Studios — 2009 |
| Tetris | PASS | Tetris — Alexey Pajitnov — 1985 |
| Super Mario Bros. | PASS | Super Mario Bros. — Nintendo Entertainment Analysis & Development — 1985 |
| Grand Theft Auto V | PASS | Grand Theft Auto V — Rockstar North — 2013 |
| The Legend of Zelda: Breath of the Wild | PASS | The Legend of Zelda: Breath of the Wild — Monolith Soft Inc. — 2017 |
| Half-Life | PASS | Half-Life — Valve Corporation — 1998 |
| Portal | PASS | Portal — Valve Corporation — 2007 |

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
| Call of Duty: Black Ops II | Treyarch | 2012 | Wikidata Q380918 P577 |
| Quake | id Software | 1996 | Wikidata Q217423 P577 |
| Stardew Valley | Eric Barone & ConcernedApe LLC | 2016 | Wikidata Q23013817 P577 |
| StarCraft | Blizzard Entertainment | 1998 | Wikidata Q165929 P577 |
| Grand Theft Auto IV | Rockstar North | 2008 | Wikidata Q94797 P577 |
| Hearts of Iron IV | Paradox Development Studio | 2016 | Wikidata Q15712701 P577 |

**Excluded during verification (not draw-rule related)**

- After 2025: 1 — Grand Theft Auto VI (2026)
- Name contains a year (would give the answer away): 3 — Cyberpunk 2077, 2048, Metro 2033
- Same name as another work with ≥ 25 sitelinks and ≥ 40% of its sitelinks (remake / ambiguous): 12 — Doom (Q189784; also Q513867), Resident Evil 4 (Q275950; also Q112231148), Need for Speed: Most Wanted (Q220365; also Q1880781), Overwatch (Q18515944; also Q73163646), God of War (Q817369; also Q18345138), God of War (Q18345138; also Q817369), Resident Evil (Q1248594; also Q622336), Tomb Raider (Q317620; also Q1757876), Resident Evil 2 (Q733992; also Q54920200), Sonic the Hedgehog (Q37123; also Q1068669), Tomb Raider (Q1757876; also Q317620), Doom (Q513867; also Q189784)

**Null/broken record test: PASS — 0 null or broken records**

### books-year — Famous Books: First Published

- Items: **120** (allowed 100–130)
- sourceNote: First published — Wikidata P577 (earliest exact year) via QLever; literary works, novels and written works with ≥ 40 sitelinks; author (P50) required. Religious texts, encyclopedias, periodicals, manga, comics, book series and treaties, declarations or other legal texts excluded; names with a 4-digit number or parentheses excluded; 1450–2025. Retrieved 2026-12-16.
- drawRules: `{"allowEqual": false, "minGapAbs": 1}`
- normalSort: `asc` (asc: Oldest → Newest; desc: Newest → Oldest)
- Query rows: 1366; works: 1130; eligible before enrichment: 343; classes and author (P50) asked for the top ≤ 160 only (160 asked, 1 batch(es)); lowest kept sitelinks: 58

**Key item check**

| check | result | item |
|---|---|---|
| Pride and Prejudice | PASS | Pride and Prejudice — Jane Austen — 1813 |
| Don Quixote | PASS | Don Quixote — Miguel de Cervantes — 1605 |
| Frankenstein | PASS | Frankenstein; or, The Modern Prometheus — Mary Shelley — 1818 |
| The Great Gatsby | PASS | The Great Gatsby — F. Scott Fitzgerald — 1925 |
| The Hobbit | PASS | The Hobbit — J. R. R. Tolkien — 1937 |
| Harry Potter and the Philosopher's Stone | PASS | Harry Potter and the Philosopher's Stone — J. K. Rowling — 1997 |
| Crime and Punishment | PASS | Crime and Punishment — Fyodor Dostoyevsky — 1866 |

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
| Journey to the West | Wu Cheng'en | 1592 | Wikidata Q70784 P577 |
| The Name of the Rose | Umberto Eco | 1980 | Wikidata Q172850 P577 |
| Harry Potter and the Order of the Phoenix | J. K. Rowling | 2003 | Wikidata Q80817 P577 |
| The Idiot | Fyodor Dostoyevsky | 1869 | Wikidata Q210784 P577 |
| All Quiet on the Western Front | Erich Maria Remarque | 1928 | Wikidata Q207332 P577 |
| The Raven | Edgar Allan Poe | 1845 | Wikidata Q22726 P577 |

**Excluded during verification (not draw-rule related)**

- Before 1450: 14 — Epistle to the Galatians (48), The Canterbury Tales (1387), Commentarii de Bello Gallico (58 BCE), Diamond Sutra (868), The Knight in the Panther's Skin (1180), The Secret History of the Mongols (1240), Canon of Medicine (1025), Phaedrus (370 BCE), Yongle Encyclopedia (1408), The History of the Kings of Britain (1136), Timaeus (360 BCE), Golden Legend (1298), Te Deum (414), Germania (98)
- International treaty, declaration or legal text: 4 — Universal Declaration of Human Rights (statute), Constitution of India (constitution), Convention on the Elimination of All Forms of Discrimination against Women (international human rights instrument), International Covenant on Economic, Social and Cultural Rights (international human rights instrument)
- Magazine, newspaper or periodical: 1 — Guinness World Records (periodical)
- Manga, comic or book series: 2 — The Lord of the Rings (novel series), Faust (series of creative works)
- No author (P50) with an @en/@mul name: 1 — Didache
- Religious or sacred text: 2 — Book of Mormon (religious text), Gospel of Thomas (apocryphal gospel)
- Same name as another work with ≥ 25 sitelinks and ≥ 40% of its sitelinks (remake / ambiguous): 2 — Inferno (Q4845793; also Q4509219), Inferno (Q4509219; also Q4845793)

**Null/broken record test: PASS — 0 null or broken records**

### albums-year — Iconic Albums: Release Year

- Items: **111** (allowed 100–130)
- sourceNote: Release year — Wikidata P577 (earliest exact year) via QLever; studio albums and albums with ≥ 30 sitelinks; performer (P175) required. Compilation, live, soundtrack, single and EP releases, names with a 4-digit number or parentheses and same-named albums (rival ≥ 20 sitelinks and ≥ 40%: both copies) excluded; at most 3 albums per artist (by sitelinks); 1950–2025. Retrieved 2026-12-16.
- drawRules: `{"allowEqual": false, "minGapAbs": 1}`
- normalSort: `asc` (asc: Oldest → Newest; desc: Newest → Oldest)
- Query rows: 2492; works: 1723; eligible before enrichment: 398; classes and performer (P175) asked for the top ≤ 220 only (220 asked, 2 batch(es)); lowest kept sitelinks: 35
- Artist limit: at most 3 albums per artist (by sitelinks); 107 albums skipped by the limit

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
| Pet Sounds | The Beach Boys | 1966 | Wikidata Q212863 P577 |
| Are You Experienced | The Jimi Hendrix Experience | 1967 | Wikidata Q640397 P577 |

**Highest 3**

| label | sub | display | sourceRef |
|---|---|---|---|
| Mayhem | Lady Gaga | 2025 | Wikidata Q131919251 P577 |
| Future Nostalgia | Dua Lipa | 2020 | Wikidata Q76962209 P577 |
| When We All Fall Asleep, Where Do We Go? | Billie Eillish | 2019 | Wikidata Q61157315 P577 |

**Random 6 samples**

| label | sub | display | sourceRef |
|---|---|---|---|
| Confessions on a Dance Floor | Madonna | 2005 | Wikidata Q151880 P577 |
| Thriller | Michael Jackson | 1982 | Wikidata Q44320 P577 |
| Future Nostalgia | Dua Lipa | 2020 | Wikidata Q76962209 P577 |
| Born This Way | Lady Gaga | 2011 | Wikidata Q164646 P577 |
| Reise, Reise | Rammstein | 2004 | Wikidata Q208642 P577 |
| Nevermind | Nirvana | 1991 | Wikidata Q17444 P577 |

**Excluded during verification (not draw-rule related)**

- Artist limit (max 3 albums per artist, by sitelinks): 107 — The Beatles (The Beatles), Let It Be (The Beatles), A Hard Day's Night (The Beatles), Revolver (The Beatles), With the Beatles (The Beatles), Help! (The Beatles), Rubber Soul (The Beatles), Yellow Submarine (The Beatles), Beatles for Sale (The Beatles), News of the World (Queen), Queen II (Queen), A Day at the Races (Queen), The Game (Queen), Jazz (Queen), Magical Mystery Tour (The Beatles), The Monsterican Dream (Lordi), A Thousand Suns (Linkin Park), Metallica (Metallica), The Works (Queen), ...And Justice for All (Metallica), A Kind of Magic (Queen), Artpop (Lady Gaga), Hot Space (Queen), The Piper at the Gates of Dawn (Pink Floyd), Led Zeppelin III (Led Zeppelin), … (+82 more)
- Compilation, live, soundtrack, single or EP: 2 — The Fame Monster (extended play), Beyoncé (video album)
- Name contains a year (would give the answer away): 2 — 1989, Is There Anybody Out There? The Wall Live 1980–81
- Name with parentheses: 3 — Animals (Pink Floyd album), LOL <(^^,)>, (What's the Story) Morning Glory?
- Same name as another work with ≥ 20 sitelinks and ≥ 40% of its sitelinks (remake / ambiguous): 8 — Queen (Q193490; also Q52866322), Folklore (Q97620733; also Q845703), Red (Q858750; also Q928448), Blackout (Q192755; also Q170176), X (Q208332; also Q16623588), Greatest Hits (Q157719; also Q429435, Q722680, Q847697), David Bowie (Q1753009; also Q1648283), Infinite (Q676125; also Q28021286, Q845178)

**Null/broken record test: PASS — 0 null or broken records**

### paintings-year — Famous Paintings: Year Created

- Items: **105** (allowed 90–120)
- sourceNote: Year created — Wikidata P571 (inception, exact year) via QLever; paintings, frescos and murals (P31 = Q3305213 / Q134194 / Q219423) with ≥ 25 sitelinks; artist (P170) required. Paintings whose P571 values differ by more than 2 years, generic or shared titles, names in parentheses and documented exceptions (Q311243: vandalized English label) excluded; 1300–2025. Retrieved 2026-12-16.
- drawRules: `{"allowEqual": false, "minGapAbs": 1}`
- normalSort: `asc` (asc: Oldest → Newest; desc: Newest → Oldest)
- Query rows: 281; works: 269; eligible before enrichment: 125; classes and artist (P170) asked for the top ≤ 160 only (125 asked, 1 batch(es)); lowest kept sitelinks: 26

**Key item check**

| check | result | item |
|---|---|---|
| The Starry Night | PASS | The Starry Night — Vincent van Gogh — 1889 |
| Las Meninas | PASS | Las Meninas — Diego Velázquez — 1656 |
| Guernica | PASS | Guernica — Pablo Picasso — 1937 |
| Girl with a Pearl Earring | PASS | Girl with a Pearl Earring — Johannes Vermeer — 1665 |
| The Persistence of Memory | PASS | The Persistence of Memory — Salvador Dalí — 1931 |
| The Last Supper | FAIL | not in pool |
| American Gothic | PASS | American Gothic — Grant Wood — 1930 |

**Missing key item trace (live Wikidata via QLever)**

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
| The Raft of the Medusa | Théodore Géricault | 1819 | Wikidata Q212616 P571 |
| The Milkmaid | Johannes Vermeer | 1660 | Wikidata Q167605 P571 |
| The Night Café | Vincent van Gogh | 1888 | Wikidata Q674846 P571 |
| The Ninth Wave | Ivan Aivazovsky | 1850 | Wikidata Q1070896 P571 |
| The Last Day of Pompeii | Karl Bryullov | 1833 | Wikidata Q2521909 P571 |
| The Astronomer | Johannes Vermeer | 1664 | Wikidata Q544315 P571 |

**Excluded during verification (not draw-rule related)**

- Before 1300: 1 — Theotokos of Vladimir (1125)
- Documented exception: Upstream Wikidata English label is vandalized: 1 — Q311243 ('Wanderer above the Sea younes non non no…')
- Generic or shared title (ambiguous): 2 — Adoration of the Magi, Annunciation
- Name contains a year (would give the answer away): 3 — The Third of May 1808, Ivan the Terrible and his son Ivan on November 16, 1581, The Second of May 1808
- Name with parentheses: 1 — Black Square (1915)
- Same name as another work with ≥ 20 sitelinks and ≥ 40% of its sitelinks (remake / ambiguous): 5 — The Birth of Venus (Q151047; also Q1283024), The Kiss (Q698487; also Q1195035), The Birth of Venus (Q1283024; also Q1212861, Q151047), The Kiss (Q1195035; also Q698487), Danaë (Q2294441; also Q1445107)
- Year disputed (P571 values differ by more than 2 years): 4 — Salvator Mundi (1490–1500), Netherlandish Proverbs (1551–1559), Return of the Prodigal Son (1665–1668), My God, Help Me to Survive This Deadly Love (1990–2009)

**Null/broken record test: PASS — 0 null or broken records**
