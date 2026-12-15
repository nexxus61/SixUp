# SixUp — Group 3A (Movies and TV Series) Verification Report

- Status: **PASSED with warnings**
- Generated (UTC): 2026-12-15T19:07:16Z
- Generator: scripts/fetch_group3a_screen.py v1.0.0
- Pool rule: no item is removed for small gaps or equal values; the game engine applies `drawRules` when drawing cards.
- Years: only Wikidata time precision ≥ 9 (exact year); nothing after 2025.

## Warnings

- movies-year check: 'The Godfather' is not in the pool (see exclusions)
- movies-year check: 'Titanic' is not in the pool (see exclusions)
- movies-year check: 'Inception' is not in the pool (see exclusions)
- movies-year check: 'The Matrix' is not in the pool (see exclusions)
- movies-year check: 'Jurassic Park' is not in the pool (see exclusions)
- movies-year check: 'Spirited Away' is not in the pool (see exclusions)
- movies-runtime check: 'The Godfather' is not in the pool (see exclusions)
- movies-runtime check: 'Titanic' is not in the pool (see exclusions)
- movies-runtime check: 'Inception' is not in the pool (see exclusions)
- movies-runtime check: 'The Matrix' is not in the pool (see exclusions)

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
| QLever Wikidata SPARQL: films (P577 earliest exact year, P2047) [direct wikibase:sitelinks] | 2026-12-15T19:07:22Z | 5,437,611 | `41fcf0660882dbb08f9a9932bfa47d78802629c26bf239085d53390b206031f8` |
| QLever Wikidata SPARQL: film directors P57 (batch 1, 160 films) | 2026-12-15T19:07:23Z | 54,019 | `4d5d785b1e8b202655624f6900360af2ae642e4473b9dde9508c1d96411d1e36` |
| QLever Wikidata SPARQL: film directors P57 (batch 2, 4 films) | 2026-12-15T19:07:24Z | 1,062 | `230ec4c4f466648bdff862c59773aec36583513a59911ee4c42e260c507455cb` |
| REST Countries v3.1 source file (official GitLab repository) | 2026-12-15T19:07:24Z | 1,475,287 | `8209daa9fd26e842e84992739dfbfb272566b60357a6ee760955bb4e9f2cc18e` |
| QLever Wikidata SPARQL: TV series (P580, P577, P582, P1113) [direct wikibase:sitelinks] | 2026-12-15T19:07:41Z | 3,286,372 | `af6d914df0ac074152f7f74c7e57627147bd31d633733142cae2260c1a0afec5` |
| QLever Wikidata SPARQL: series classes, genres, countries (P31, P136, P495; batch 1, 160 series) | 2026-12-15T19:08:00Z | 239,067 | `f4b87989d827fcd30968e5247f12562d39c881703025a127f05204ef4505216d` |
| QLever Wikidata SPARQL: series classes, genres, countries (P31, P136, P495; batch 2, 34 series) | 2026-12-15T19:08:45Z | 49,313 | `9be2e27bc6054461913a9a01682dfd6e73f8bd3c60c70e17553e6f71d7d5cd9d` |

## SPARQL attempts (QLever)

- QLever Wikidata SPARQL: films (P577 earliest exact year, P2047) [direct wikibase:sitelinks]: 10554 rows (HTTP 200)
- QLever Wikidata SPARQL: film directors P57 (batch 1, 160 films): 176 rows (HTTP 200)
- QLever Wikidata SPARQL: film directors P57 (batch 2, 4 films): 3 rows (HTTP 200)
- QLever Wikidata SPARQL: TV series (P580, P577, P582, P1113) [direct wikibase:sitelinks]: 5230 rows (HTTP 200)
- QLever Wikidata SPARQL: series classes, genres, countries (P31, P136, P495; batch 1, 160 series): 890 rows (HTTP 200)
- QLever Wikidata SPARQL: series classes, genres, countries (P31, P136, P495; batch 2, 34 series): 182 rows (HTTP 200)

## Categories

### movies-year — Movies: Release Year

- Items: **120** (allowed 110–130)
- sourceNote: Release year — Wikidata P577 (earliest publication date with an exact year, time precision ≥ 9) via QLever; director P57. Films (P31 = Q11424) with ≥ 45 sitelinks; names with a year, names in parentheses, same-named remakes (both copies) and years after 2025 excluded. Retrieved 2026-12-15.
- drawRules: `{"allowEqual": false, "minGapAbs": 1}`
- normalSort: `asc` (asc: Oldest → Newest; desc: Newest → Oldest)
- Query rows: 10554; titles: 5099; eligible before enrichment: 750; enrichment asked for the top ≤ 160 only; lowest kept sitelinks: 62
- Director lookups: 2 batch(es)

**Key item check**

| check | result | item |
|---|---|---|
| The Godfather | FAIL | not in pool |
| Titanic | FAIL | not in pool |
| Inception | FAIL | not in pool |
| The Matrix | FAIL | not in pool |
| Jurassic Park | FAIL | not in pool |
| Spirited Away | FAIL | not in pool |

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
| Battleship Potemkin | Sergei Eisenstein | 1925 | Wikidata Q152350 P577 |
| Metropolis | Fritz Lang | 1927 | Wikidata Q151599 P577 |
| Rebecca | Alfred Hitchcock | 1940 | Wikidata Q204212 P577 |

**Highest 3**

| label | sub | display | sourceRef |
|---|---|---|---|
| Barbie | Greta Gerwig | 2023 | Wikidata Q55436290 P577 |
| No Time to Die | Cary Joji Fukunaga | 2021 | Wikidata Q21534241 P577 |
| Parasite | Bong Joon-ho | 2019 | Wikidata Q61448040 P577 |

**Random 6 samples**

| label | sub | display | sourceRef |
|---|---|---|---|
| Life Is Beautiful | Roberto Benigni | 1997 | Wikidata Q19355 P577 |
| Brokeback Mountain | Ang Lee | 2005 | Wikidata Q160618 P577 |
| Dr. No | Terence Young | 1962 | Wikidata Q102754 P577 |
| Love Actually | Richard Curtis | 2003 | Wikidata Q190588 P577 |
| Indiana Jones and the Temple of Doom | Steven Spielberg | 1984 | Wikidata Q179215 P577 |
| My Fair Lady | George Cukor | 1964 | Wikidata Q201215 P577 |

**Excluded during verification (not draw-rule related)**

- Name contains a year (would give the answer away): 4 — 2001: A Space Odyssey, 2012, 1917, 1900
- Name with parentheses: 1 — War and Peace (film series)
- No director (P57) with an English name: 2 — Interstellar, Inception
- Release year after 2025: 3 — Spider-Man: Brand New Day (2026), Project Hail Mary (2026), Backrooms (2026)
- Same name as another film with ≥ 25 sitelinks (remake / ambiguous; both excluded): 61 — Psycho (Q163038; also Q979196), Scarface (Q47075; also Q471306), Casino Royale (Q151904; also Q591272), All Quiet on the Western Front (Q272599; also Q108837349), The Magnificent Seven (Q19069; also Q19983487), Halloween (Q221103; also Q20666646, Q909063), Scream (Q27411; also Q88563268), Nosferatu (Q151895; also Q116361132), The Great Gatsby (Q892735; also Q1198799), Robin Hood (Q223559; also Q28811584), Fantastic Four (Q224130; also Q16795448), RoboCop (Q372514; also Q864518), The Birth of a Nation (Q220394; also Q20022670), Resident Evil (Q153484; also Q136565785), Solaris (Q125772; also Q673195), King Kong (Q309048; also Q1142862), Mutiny on the Bounty (Q329709; also Q59084), 3:10 to Yuma (Q746029; also Q247130), Cinderella (Q15046091; also Q83973483), The Crow (Q250912; also Q113300899), A Star Is Born (Q3286391; also Q1305622, Q300568, Q873186), Passengers (Q20962283; also Q1511480), Clash of the Titans (Q192979; also Q1049545), Godzilla (Q7731172; also Q24075, Q860461), Lolita (Q536560; also Q593877), … (+36 more)

**Null/broken record test: PASS — 0 null or broken records**

### movies-runtime — Movies: Runtime

- Items: **120** (allowed 100–130)
- sourceNote: Runtime in minutes — Wikidata P2047 via QLever (unit-converted); director P57. Films with ≥ 45 sitelinks and 70–260 min; films whose runtimes differ by more than 10 min (theatrical vs. extended cut) and same-named remakes excluded. Retrieved 2026-12-15.
- drawRules: `{"allowEqual": false, "minGapAbs": 5}`
- normalSort: `asc` (asc: Shortest → Longest; desc: Longest → Shortest)
- Query rows: 10554; titles: 5099; eligible before enrichment: 741; enrichment asked for the top ≤ 160 only; lowest kept sitelinks: 62

**Key item check**

| check | result | item |
|---|---|---|
| The Godfather | FAIL | not in pool |
| Titanic | FAIL | not in pool |
| Inception | FAIL | not in pool |
| The Matrix | FAIL | not in pool |

**Must-be-excluded check**

| item | result |
|---|---|
| Dune | PASS — not in pool |
| The Lion King | PASS — not in pool |

**Lowest 3**

| label | sub | display | sourceRef |
|---|---|---|---|
| The Three Caballeros | Clyde Geronimi & Jack Kinney | 70 min | Wikidata Q736731 P2047 |
| Fun and Fancy Free | Hamilton Luske & Jack Kinney | 73 min | Wikidata Q853718 P2047 |
| Battleship Potemkin | Sergei Eisenstein | 74 min | Wikidata Q152350 P2047 |

**Highest 3**

| label | sub | display | sourceRef |
|---|---|---|---|
| Lawrence of Arabia | David Lean | 216 min | Wikidata Q228186 P2047 |
| Seven Samurai | Akira Kurosawa | 207 min | Wikidata Q189540 P2047 |
| Spartacus | Stanley Kubrick | 198 min | Wikidata Q108297 P2047 |

**Random 6 samples**

| label | sub | display | sourceRef |
|---|---|---|---|
| Deadpool | Tim Miller | 108 min | Wikidata Q19347291 P2047 |
| All About Eve | Joseph L. Mankiewicz | 138 min | Wikidata Q200299 P2047 |
| Spider-Man 2 | Sam Raimi | 122 min | Wikidata Q190145 P2047 |
| Spectre | Sam Mendes | 148 min | Wikidata Q18602670 P2047 |
| The Bridge on the River Kwai | David Lean | 156 min | Wikidata Q188718 P2047 |
| The Pianist | Roman Polanski | 149 min | Wikidata Q150804 P2047 |

**Excluded during verification (not draw-rule related)**

- Name with parentheses: 1 — War and Peace (film series)
- No director (P57) with an English name: 2 — Interstellar, Inception
- Runtime conflict > 10 min (e.g. theatrical vs. extended cut): 10 — The Good, the Bad and the Ugly, The Third Man, Dune, Star Trek Into Darkness, The Hateful Eight, Watchmen, Das Boot, Baahubali: The Beginning, Death Proof, Mr. Nobody
- Runtime outside 70–260 min: 6 — Saludos Amigos, The Kid, The Circus, Deep Throat, 1900, Duck Soup
- Same name as another film with ≥ 25 sitelinks (remake / ambiguous; both excluded): 61 — Psycho (Q163038; also Q979196), Scarface (Q47075; also Q471306), Casino Royale (Q151904; also Q591272), All Quiet on the Western Front (Q272599; also Q108837349), The Magnificent Seven (Q19069; also Q19983487), Halloween (Q221103; also Q20666646, Q909063), Scream (Q27411; also Q88563268), Nosferatu (Q151895; also Q116361132), The Great Gatsby (Q892735; also Q1198799), Robin Hood (Q223559; also Q28811584), Fantastic Four (Q224130; also Q16795448), RoboCop (Q372514; also Q864518), The Birth of a Nation (Q220394; also Q20022670), Resident Evil (Q153484; also Q136565785), Solaris (Q125772; also Q673195), King Kong (Q309048; also Q1142862), Mutiny on the Bounty (Q329709; also Q59084), 3:10 to Yuma (Q746029; also Q247130), Cinderella (Q15046091; also Q83973483), The Crow (Q250912; also Q113300899), A Star Is Born (Q3286391; also Q1305622, Q300568, Q873186), Passengers (Q20962283; also Q1511480), Clash of the Titans (Q192979; also Q1049545), Godzilla (Q7731172; also Q24075, Q860461), Lolita (Q536560; also Q593877), … (+36 more)

**Null/broken record test: PASS — 0 null or broken records**

### tv-series-debut — TV Series: Debut Year

- Items: **120** (allowed 100–130)
- sourceNote: Debut year — Wikidata P580 (start time), else P577 (publication date), exact year only, via QLever; genre P136 and country of origin P495 (REST Countries short names). TV, animated and miniseries with ≥ 35 sitelinks; news, talk, game, award and reality programmes, same-named adaptations (both copies) and years after 2025 excluded. Retrieved 2026-12-15.
- drawRules: `{"allowEqual": false, "minGapAbs": 1}`
- normalSort: `asc` (asc: Oldest → Newest; desc: Newest → Oldest)
- Query rows: 5230; titles: 1750; eligible before enrichment: 451; enrichment asked for the top ≤ 160 only; lowest kept sitelinks: 53
- Genre/country lookups: 2 batch(es); 0 country entries without an ISO match kept the Wikidata label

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

**Lowest 3**

| label | sub | display | sourceRef |
|---|---|---|---|
| The Flintstones | Comedy · USA | 1960 | Wikidata Q201358 P580 |
| Doctor Who | Sci-Fi · United Kingdom | 1963 | Wikidata Q34316 P580 |
| Star Trek: The Original Series | Sci-Fi · USA | 1966 | Wikidata Q1077 P580 |

**Highest 3**

| label | sub | display | sourceRef |
|---|---|---|---|
| The Last of Us | Thriller · USA | 2023 | Wikidata Q87131973 P580 |
| Terra e paixão | Series · Brazil | 2023 | Wikidata Q116957085 P580 |
| Wednesday | Fantasy · USA | 2022 | Wikidata Q105553568 P580 |

**Random 6 samples**

| label | sub | display | sourceRef |
|---|---|---|---|
| Star Trek: The Original Series | Sci-Fi · USA | 1966 | Wikidata Q1077 P580 |
| Guardian: The Lonely and Great God | Fantasy · South Korea | 2016 | Wikidata Q24859151 P580 |
| Pretty Little Liars | Thriller · USA | 2010 | Wikidata Q32450 P580 |
| 24 | Crime · USA | 2001 | Wikidata Q56194 P580 |
| Star Trek: The Next Generation | Sci-Fi · USA | 1987 | Wikidata Q16290 P580 |
| Wizards of Waverly Place | Comedy · USA | 2007 | Wikidata Q184342 P580 |

**Excluded during verification (not draw-rule related)**

- Debut after 2025: 2 — A Knight of the Seven Kingdoms (2026), Harry Potter (2026)
- News, talk, game, award or reality programme: 2 — Eurovision Song Contest (music competition), Saturday Night Live (variety show)
- Same name as another series with ≥ 20 sitelinks (adaptation / ambiguous; both excluded): 22 — The Office (Q23831; also Q23829), Avatar: The Last Airbender (Q11572; also Q109608844), iCarly (Q3013; also Q106091490), Twin Peaks (Q2085; also Q23971551), Ben 10 (Q207746; also Q27061887), House of Cards (Q3330940; also Q1055984), The Powerpuff Girls (Q1236206; also Q20107431), DuckTales (Q214107; also Q28739895), Shameless (Q23599; also Q23605), MacGyver (Q210257; also Q25397002), Teenage Mutant Ninja Turtles (Q158869; also Q249056, Q501338), Battlestar Galactica (Q237072; also Q2367132), Dallas (Q168708; also Q726735), The Office (Q23829; also Q23831), Knight Rider (Q464009; also Q838372), Queer as Folk (Q23619; also Q23623), The Smurfs (Q1216045; also Q69652877), Full House (Q465472; also Q386680), Teenage Mutant Ninja Turtles (Q249056; also Q158869, Q501338), Dynasty (Q584025; also Q29982557), DuckTales (Q28739895; also Q214107), Teenage Mutant Ninja Turtles (Q501338; also Q158869, Q249056)

**Null/broken record test: PASS — 0 null or broken records**

### tv-series-episodes — TV Series: Total Episodes

- Items: **100** (allowed 80–120)
- sourceNote: Total episodes — Wikidata P1113 via QLever; finished series only (exact P582 end year ≤ 2025); ongoing series excluded. 5–500 episodes, ≥ 30 sitelinks; episode counts must agree within max(2%, 2); talk, news, game, reality, soap opera and telenovela excluded; genre P136 and country P495. Retrieved 2026-12-15.
- drawRules: `{"allowEqual": false, "minGapPct": 10}`
- normalSort: `asc` (asc: Fewest episodes → Most episodes; desc: Most episodes → Fewest episodes)
- Query rows: 5230; titles: 1750; eligible before enrichment: 534; enrichment asked for the top ≤ 160 only; lowest kept sitelinks: 52

**Key item check**

| check | result | item |
|---|---|---|
| Breaking Bad | PASS | Breaking Bad — Crime · USA — 62 episodes |
| Friends | PASS | Friends — Comedy · USA — 236 episodes |
| Game of Thrones | PASS | Game of Thrones — Fantasy · USA — 73 episodes |
| Lost | PASS | Lost — Sci-Fi · USA — 121 episodes |
| Seinfeld | PASS | Seinfeld — Comedy · USA — 180 episodes |
| Chernobyl | PASS | Chernobyl — Historical · USA / United Kingdom — 5 episodes |

**Must-be-excluded check**

| item | result |
|---|---|
| The Simpsons | PASS — not in pool |
| One Piece | PASS — not in pool |
| Grey's Anatomy | PASS — not in pool |
| The Office | PASS — not in pool |

**Lowest 3**

| label | sub | display | sourceRef |
|---|---|---|---|
| Chernobyl | Historical · USA / United Kingdom | 5 episodes | Wikidata Q48741246 P1113 + P582 |
| WandaVision | Superhero · USA | 9 episodes | Wikidata Q65980217 P1113 + P582 |
| Band of Brothers | Historical · USA | 10 episodes | Wikidata Q208048 P1113 + P582 |

**Highest 3**

| label | sub | display | sourceRef |
|---|---|---|---|
| Family Guy | Comedy · USA | 461 episodes | Wikidata Q5930 P1113 + P582 |
| Teletubbies | Series · United Kingdom | 425 episodes | Wikidata Q41403 P1113 + P582 |
| CSI: Crime Scene Investigation | Crime · USA | 337 episodes | Wikidata Q117396 P1113 + P582 |

**Random 6 samples**

| label | sub | display | sourceRef |
|---|---|---|---|
| Pretty Little Liars | Thriller · USA | 160 episodes | Wikidata Q32450 P1113 + P582 |
| Mr. Bean | Comedy · United Kingdom | 14 episodes | Wikidata Q484020 P1113 + P582 |
| Charmed | Fantasy · USA | 178 episodes | Wikidata Q162371 P1113 + P582 |
| The Penguins of Madagascar | Comedy · USA | 80 episodes | Wikidata Q323335 P1113 + P582 |
| The Sopranos | Crime · USA | 86 episodes | Wikidata Q23628 P1113 + P582 |
| Riverdale | Drama · USA | 137 episodes | Wikidata Q23001951 P1113 + P582 |

**Excluded during verification (not draw-rule related)**

- Ends after 2025 (not finished): 5 — Scrubs, Happy Tree Friends, The Amazing Digital Circus, Heartstopper, The Bear
- Episode count conflict > max(2%, 2 episodes): 2 — Money Heist, Person of Interest
- Episode count outside 5–500: 8 — Thomas & Friends, Oggy and the Cockroaches, American Idol, It, Late Show with David Letterman, Neighbours, The Oprah Winfrey Show, Gunsmoke
- Name contains a year (would give the answer away): 1 — Reply 1988
- No episode count (P1113): 1 — Hero Elementary
- Ongoing or no end date (P582): 104 — The Simpsons, SpongeBob SquarePants, Eurovision Song Contest, As Aventuras de Gui & Estopa, Doctor Who, Sesame Street, Grey's Anatomy, Rick and Morty, Peppa Pig, Masha and the Bear, Phineas and Ferb, Black Mirror, American Horror Story, Bluey, Criminal Minds, The Last of Us, Wednesday, House of the Dragon, NCIS, Saturday Night Live, Paw Patrol, The Mandalorian, American Dad!, The Loud House, Miraculous: Tales of Ladybug & Cat Noir, … (+79 more)
- Same name as another series with ≥ 20 sitelinks (adaptation / ambiguous; both excluded): 28 — The Office (Q23831; also Q23829), Avatar: The Last Airbender (Q11572; also Q109608844), iCarly (Q3013; also Q106091490), Twin Peaks (Q2085; also Q23971551), Ben 10 (Q207746; also Q27061887), House of Cards (Q3330940; also Q1055984), The Powerpuff Girls (Q1236206; also Q20107431), DuckTales (Q214107; also Q28739895), Shameless (Q23599; also Q23605), MacGyver (Q210257; also Q25397002), Teenage Mutant Ninja Turtles (Q158869; also Q249056, Q501338), Battlestar Galactica (Q237072; also Q2367132), Dallas (Q168708; also Q726735), The Office (Q23829; also Q23831), Knight Rider (Q464009; also Q838372), Queer as Folk (Q23619; also Q23623), The Smurfs (Q1216045; also Q69652877), Full House (Q465472; also Q386680), Teenage Mutant Ninja Turtles (Q249056; also Q158869, Q501338), Dynasty (Q584025; also Q29982557), DuckTales (Q28739895; also Q214107), Teenage Mutant Ninja Turtles (Q501338; also Q158869, Q249056), One Piece (Q109526557; also Q710324), Mission: Impossible (Q369111; also Q715107), Avatar: The Last Airbender (Q109608844; also Q11572), … (+3 more)
- Soap opera or telenovela (daily serial): 3 — Desperate Housewives (soap opera), Magnificent Century (soap opera), Terra e paixão (telenovela)

**Null/broken record test: PASS — 0 null or broken records**
