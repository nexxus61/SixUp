# SixUp — Fame enrichment report (Phase 4B-3b / 4B-3c / 4B-3d / 4B-3f)

- Generator: `scripts/enrich_fame.py v1.4.0`; generated 2026-12-20T09:27:06Z.
- Field: `famePercentile` = in-category percentile rank of Wikidata sitelinks (`len(sitelinks)` from the Wikidata API `wbgetentities`, or `wikibase:sitelinks` via QLever); ties share their average rank; 1 = most known.
- Redirected QIDs count the sitelinks of their target entity.
- Country categories without QIDs (countries-gdp, countries-gdp-per-capita, country-area, country-population) are looked up by English Wikipedia title (`sites=enwiki&titles=…`, label or alias); an unmatched title keeps the category median 0.5.
- Any other category without QIDs gets the neutral 0.5 for every item.

## Categories

| Category | Items | Source | Requests | Redirects | Sitelinks min / median / max | sha256 |
|---|---:|---|---:|---:|---|---|
| albums-year | 111 | Wikidata API sitelinks | 3 | 0 | 35 / 41 / 81 | `23cba927c3e15b2aec94a859922ab59dab67eeb366bc1be79e00afd058c3adca` |
| bands-formed | 120 | Wikidata API sitelinks | 3 | 0 | 59 / 72 / 246 | `5d8becbc7dad43ba8b9451eba8ab208627107d5744fc8144805d16a0af653252` |
| books-year | 120 | Wikidata API sitelinks | 3 | 0 | 58 / 77 / 152 | `c48c61e4ca86945bdcf9d39fa6a4667b127dde893c3447fd2b4fe0d0e1173eee` |
| bridges-length | 100 | Wikidata API sitelinks | 2 | 0 | 25 / 32 / 111 | `976a06805b59fb501b942dc96a97c0e4b129585507a67c3db77fa39760073fd3` |
| capitals-latitude | 120 | Wikidata API sitelinks | 3 | 0 | 166 / 217 / 367 | `b6f54dbf15a93bae3e928cb1c40e67dca95679f5c2ccbb38b8ade3b46e31013e` |
| chemical-elements | 80 | Wikidata API sitelinks | 2 | 0 | 142 / 159 / 277 | `b827128e374ea4d83691dddac5289086e25bfd2894f16ddb82cd63af37c51020` |
| companies-founded | 120 | Wikidata API sitelinks | 3 | 0 | 63 / 77 / 212 | `e4ab6b3e4a43e5132e5b90a27f24a79b3f8747efac6c7794893237e11ff16c76` |
| countries-gdp-per-capita | 150 | Wikidata API sitelinks (enwiki titles) | 3 | 0 | 251 / 334 / 434 | `a6d4437af1471c2ec3022a6233e5ad86280fea099e572327c67b8c2fd82ea6fa` |
| countries-gdp | 150 | Wikidata API sitelinks (enwiki titles) | 3 | 0 | 251 / 334 / 434 | `326901ffeba9bf7dd76053f3e677f75b0671806eaf325f3037e5fd0d4c7cd4e1` |
| country-area | 130 | Wikidata API sitelinks (enwiki titles) | 3 | 0 | 303 / 342 / 434 | `f990a1053dab2c7172dbb52ff4874898b8f24cea984678aa98b777f58eb07122` |
| country-population | 130 | Wikidata API sitelinks (enwiki titles) | 3 | 0 | 303 / 342 / 434 | `bb8a0273631135eca20e2e46bf1e4737bb85561acea601ccf166d26bc66a0ecd` |
| famous-people-born | 125 | Wikidata API sitelinks | 3 | 0 | 181 / 208 / 336 | `12a88cfa4f8c2de26d75f72dbac0f6ce3f19c773710e430088dc0e91c3ab73ae` |
| football-clubs-founded | 120 | Wikidata API sitelinks | 3 | 0 | 68 / 81 / 155 | `9268187c1695f50510ad43bbb66a0c8f5416a224b50d0b8425f7e49693bd5454` |
| historical-events | 120 | Wikidata API sitelinks | 3 | 0 | 74 / 89 / 292 | `0a28ac21a5dcc9aeda1be57a4bfc6f35772c53e02f065da61f3c9ec9026d6596` |
| inventions | 120 | Wikidata API sitelinks | 3 | 0 | 80 / 103 / 300 | `6a3f41e0eb8d5d01bae603915345b8566cee1d69c732014cb253e0b5e40e666c` |
| islands-area | 120 | Wikidata API sitelinks | 3 | 0 | 66 / 83 / 196 | `1bcf7f749ecfb53479ac1ce90916d98fa4d2e8b52650ef2cc959356fa19edea0` |
| landmarks-built | 120 | Wikidata API sitelinks | 3 | 0 | 61 / 78 / 193 | `6a370cd92386c4c08ff79c21f54362774f309d6be639b5e1a66c2795c6789c66` |
| landmarks-height | 120 | Wikidata API sitelinks | 3 | 0 | 47 / 63 / 193 | `666d8a87054e5b6b7d7c1932804ee2140e63259b1c1398ec65496738f9a708b6` |
| mountain-peaks | 130 | Wikidata API sitelinks | 3 | 0 | 46 / 59 / 238 | `824693acf157e6ac32fcd9fef647000be1ce9d2ef139e5ee3b62a0e7978305f3` |
| movies-box-office | 110 | Wikidata API sitelinks | 3 | 0 | 77 / 88 / 170 | `4fbb91574a799197e9cf1931baf14deb4a83cbc9c0d9d9f744a2f0841d3055a9` |
| movies-runtime | 120 | Wikidata API sitelinks | 3 | 0 | 77 / 88 / 170 | `eeb170d0290cceeb4f6bd08131f47efd6ed0a870cac739d432017751f4c0c16f` |
| movies-year | 120 | Wikidata API sitelinks | 3 | 0 | 78 / 89 / 170 | `915c69950199e4608298174bb960322112509549ee9eb180c4e5aabacde2c758` |
| olympic-host-cities | 31 | Wikidata API sitelinks | 1 | 0 | 71 / 83 / 130 | `82b70ea0b0fead1fcd77fe5eb980a988ed6f48545f9685e43c36dc49594345d3` |
| paintings-year | 105 | Wikidata API sitelinks | 3 | 0 | 26 / 32 / 77 | `50fd634922ff6b6a07fa54b0b1752ef141e2cbd040dbaa8e546546ad50239b34` |
| solar-system-bodies | 45 | Wikidata API sitelinks | 1 | 0 | 72 / 100 / 370 | `ba987fc666c129ce425ccb403214ba1b59c1637b67ac40c51b191b633b98db9b` |
| stadiums-capacity | 110 | Wikidata API sitelinks | 3 | 0 | 44 / 52 / 148 | `963aedffa1292ac621668719a58ff389660605465939e82124cce5100966fce6` |
| tv-series-debut | 120 | Wikidata API sitelinks | 3 | 0 | 52 / 62 / 186 | `0ac341e89502ccffb7f79363d1230a72b9a20f9b348a4697dd393fa76234b18f` |
| tv-series-episodes | 100 | Wikidata API sitelinks | 2 | 0 | 51 / 59 / 162 | `e6520118f92c53401eb9216cdeee916037d092c83fcbdcb34fe2dcbff0e18097` |
| universities-founded | 120 | Wikidata API sitelinks | 3 | 0 | 56 / 69 / 152 | `eb407629a372bcb005d64b9af0288854c768b191ab4108b1f98e89368148e4c3` |
| video-games-year | 120 | Wikidata API sitelinks | 3 | 0 | 43 / 50 / 156 | `271cecbd6600f0f1ca805338007cfaec30353413d8b4e2c589e1ff69500efb22` |
| websites-apps-launch | 110 | Wikidata API sitelinks | 3 | 0 | 37 / 57 / 264 | `102d3a2359167a3df269f10b53bb4a5043a7416b119225081746a293c70ab2a8` |

## Title lookups (categories without QIDs)

- **countries-gdp-per-capita** — matched 150/150; aliases: DR Congo → Democratic Republic of the Congo, Georgia → Georgia (country), Czechia → Czech Republic, Bahamas → The Bahamas, UK → United Kingdom, USA → United States, Ireland → Republic of Ireland; unmatched (median 0.5): none
- **countries-gdp** — matched 150/150; aliases: Bahamas → The Bahamas, Georgia → Georgia (country), DR Congo → Democratic Republic of the Congo, Czechia → Czech Republic, Ireland → Republic of Ireland, UK → United Kingdom, USA → United States; unmatched (median 0.5): none
- **country-area** — matched 130/130; aliases: Georgia → Georgia (country), Ireland → Republic of Ireland, Czechia → Czech Republic, DR Congo → Democratic Republic of the Congo; unmatched (median 0.5): none
- **country-population** — matched 130/130; aliases: Georgia → Georgia (country), Ireland → Republic of Ireland, Czechia → Czech Republic, DR Congo → Democratic Republic of the Congo; unmatched (median 0.5): none

## Most and least known (by sitelinks)

- **albums-year** — most: Sgt. Pepper's Lonely Hearts Club Band (81), Abbey Road (67), A Night at the Opera (66); least: Back to Black (35), Calling Time (35), Christina Aguilera (35)
- **bands-formed** — most: The Beatles (246), The Carpenters (195), Queen (190); least: Gorillaz (59), Sonic Youth (59), The Rasmus (59)
- **books-year** — most: The Little Prince (152), Don Quixote (147), The Communist Manifesto (144); least: Steppenwolf (58), The Two Towers (58), Town Musicians of Bremen (58)
- **bridges-length** — most: Golden Gate Bridge (111), Tower Bridge (86), Brooklyn Bridge (84); least: Golden Bridge (25), Hammersmith Bridge (25), Kazungula Bridge (25)
- **capitals-latitude** — most: Paris (367), London (357), Rome (344); least: Lusaka (166), Maputo (166), N'Djamena (166)
- **chemical-elements** — most: Gold (277), Iron (255), Silver (239); least: Rhenium (143), Thallium (143), Europium (142)
- **companies-founded** — most: Google (212), Apple Inc. (184), Microsoft (178); least: Jack in the Box (63), Maserati (63), Procter & Gamble (63)
- **countries-gdp-per-capita** — most: Turkey (434), France (428), USA (427); least: Bahamas (281), Barbados (278), Trinidad and Tobago (251)
- **countries-gdp** — most: Turkey (434), France (428), USA (427); least: Bahamas (281), Barbados (278), Trinidad and Tobago (251)
- **country-area** — most: Turkey (434), France (428), United States (427); least: Panama (304), Rwanda (304), Costa Rica (303)
- **country-population** — most: Turkey (434), France (428), United States (427); least: Panama (304), Rwanda (304), Costa Rica (303)
- **famous-people-born** — most: William Shakespeare (336), Michael Jackson (325), Albert Einstein (323); least: Giuseppe Verdi (181), Justin Bieber (181), Louis Armstrong (181)
- **football-clubs-founded** — most: FC Barcelona (155), Real Madrid Club de Fútbol (153), Manchester United F.C. (149); least: FC Dinamo Moscow (68), Reading F.C. (68), Sheffield United F.C. (68)
- **historical-events** — most: World War II (292), World War I (267), COVID-19 pandemic (215); least: Stonewall riots (75), Anglo-Zanzibar War (74), Battle of Berlin (74)
- **inventions** — most: Computer (300), Internet (300), Association football (296); least: Gyroscope (80), Nitroglycerin (80), Printing press (80)
- **islands-area** — most: Guam (196), Réunion (183), Great Britain (173); least: North Sentinel Island (67), Bougainville Island (66), Hong Kong Island (66)
- **landmarks-built** — most: Eiffel Tower (193), Taj Mahal (188), Suez Canal (177); least: Mosque-Cathedral of Cordoba (62), FNB Stadium (61), Fallingwater (61)
- **landmarks-height** — most: Eiffel Tower (193), Taj Mahal (188), Colosseum (148); least: Basilica of Our Lady of Peace of Yamoussoukro (47), Church of Saint Sava (47), Church of the Savior on Blood (47)
- **mountain-peaks** — most: Mount Everest (238), Mount Fuji (148), Mount Vesuvius (136); least: Fansipan (46), Lenin Peak (46), Montserrat (46)
- **movies-box-office** — most: Madagascar (170), Titanic (139), Forrest Gump (138); least: Brother Bear (77), Joker (77), Tarzan (77)
- **movies-runtime** — most: Madagascar (170), Titanic (139), Forrest Gump (138); least: The Prestige (78), Thor (78), Black Panther (77)
- **movies-year** — most: Madagascar (170), Titanic (139), Forrest Gump (138); least: Brave (78), Die Hard (78), Lawrence of Arabia (78)
- **olympic-host-cities** — most: Rio de Janeiro (130), Sochi (110), Vancouver (105); least: Garmisch-Partenkirchen (72), Grenoble (72), Placer County (71)
- **paintings-year** — most: The Starry Night (77), Girl with a Pearl Earring (72), Guernica (71); least: Belshazzar's Feast (26), Campbell's Soup Cans (26), Music in the Tuileries (26)
- **solar-system-bodies** — most: Earth (370), Sun (363), Moon (360); least: Thebe (74), 433 Eros (72), Proteus (72)
- **stadiums-capacity** — most: Colosseum (148), Camp Nou (89), Maracanã Stadium (89); least: Arena Cidade da Copa (44), Arena Lviv (44), Arena das Dunas (44)
- **tv-series-debut** — most: The Simpsons (186), SpongeBob SquarePants (163), Go, Dog. Go! (162); least: WandaVision (53), ALF (52), Barney & Friends (52)
- **tv-series-episodes** — most: Go, Dog. Go! (162), Game of Thrones (139), Liv and Maddie (118); least: Dexter's Laboratory (51), Kim Possible (51), The 100 (51)
- **universities-founded** — most: Harvard University (152), University of Oxford (149), University of Cambridge (134); least: Ohio State University (56), Seoul National University (56), University of Bristol (56)
- **video-games-year** — most: Minecraft (156), Grand Theft Auto V (97), Tetris (95); least: Civilization (43), Diablo (43), Final Fantasy VIII (43)
- **websites-apps-launch** — most: Facebook (264), YouTube (246), X (208); least: Gboard (38), Academia.edu (37), Alipay (37)

## Popularity layer (Phase 4B-3d)

- Mode: `pageviews+vital`; pageviews window 2025-12..2026-11 (12 complete months, `user` agent, median of the monthly views).
- `score100 = min(100, pageviews_percentile + vital_bonus)`; `famePercentile = round(score100 / 100, 4)`. pageviews_percentile = in-category percentile (0-100, ties share their average rank) of the 12-month median; without an enwiki title or pageviews (404) the item's sitelinks percentile stands in.
- Vital Articles bonus: level 1-3 +20, level 4 +10, level 5 +5.
- Redirects (Phase 4B-3f): every enwiki title is resolved first (`action=query&redirects=1`, 50 titles per request); pageviews and the Vital Articles lookup use the target article's title.
- Overrides (`data/fame_overrides.json`) are applied last (value / 100).

| Category | Items | enwiki titles | Pageviews | Fallback (sitelinks) | Vital 1-3 / 4 / 5 | Overrides |
|---|---:|---:|---:|---:|---|---:|
| albums-year | 111 | 111 | 111 | 0 | 0 / 2 / 20 | 0 |
| bands-formed | 120 | 120 | 120 | 0 | 1 / 7 / 81 | 0 |
| books-year | 120 | 120 | 120 | 0 | 0 / 55 / 52 | 0 |
| bridges-length | 100 | 100 | 100 | 0 | 0 / 3 / 29 | 0 |
| capitals-latitude | 120 | 120 | 120 | 0 | 11 / 88 / 21 | 0 |
| chemical-elements | 80 | 80 | 80 | 0 | 9 / 71 / 0 | 0 |
| companies-founded | 120 | 120 | 120 | 0 | 0 / 13 / 71 | 0 |
| countries-gdp-per-capita | 150 | 150 | 150 | 0 | 40 / 110 / 0 | 0 |
| countries-gdp | 150 | 150 | 150 | 0 | 40 / 110 / 0 | 0 |
| country-area | 130 | 130 | 130 | 0 | 40 / 90 / 0 | 0 |
| country-population | 130 | 130 | 130 | 0 | 40 / 90 / 0 | 0 |
| famous-people-born | 125 | 125 | 125 | 0 | 38 / 82 / 4 | 0 |
| football-clubs-founded | 120 | 120 | 120 | 0 | 0 / 0 / 11 | 0 |
| historical-events | 120 | 120 | 120 | 0 | 8 / 58 / 50 | 0 |
| inventions | 120 | 120 | 120 | 0 | 25 / 75 / 19 | 0 |
| islands-area | 120 | 120 | 120 | 0 | 1 / 30 / 71 | 0 |
| landmarks-built | 120 | 120 | 120 | 0 | 0 / 28 / 70 | 0 |
| landmarks-height | 120 | 120 | 120 | 0 | 0 / 16 / 51 | 0 |
| mountain-peaks | 130 | 130 | 130 | 0 | 0 / 17 / 59 | 0 |
| movies-box-office | 110 | 110 | 110 | 0 | 0 / 5 / 26 | 0 |
| movies-runtime | 120 | 120 | 120 | 0 | 0 / 10 / 33 | 0 |
| movies-year | 120 | 120 | 120 | 0 | 0 / 9 / 34 | 0 |
| olympic-host-cities | 31 | 31 | 31 | 0 | 0 / 0 / 2 | 0 |
| paintings-year | 105 | 105 | 105 | 0 | 0 / 10 / 43 | 0 |
| solar-system-bodies | 45 | 45 | 45 | 0 | 10 / 11 / 19 | 0 |
| stadiums-capacity | 110 | 110 | 110 | 0 | 0 / 1 / 7 | 0 |
| tv-series-debut | 120 | 120 | 120 | 0 | 0 / 4 / 47 | 0 |
| tv-series-episodes | 100 | 100 | 100 | 0 | 0 / 1 / 39 | 0 |
| universities-founded | 120 | 120 | 120 | 0 | 0 / 26 / 56 | 0 |
| video-games-year | 120 | 120 | 120 | 0 | 0 / 2 / 33 | 0 |
| websites-apps-launch | 110 | 110 | 110 | 0 | 0 / 4 / 35 | 0 |

- Redirects resolved (Phase 4B-3f): 3 item(s) in 2 categories (3 unique enwiki titles, 0 to a section) were read under their target title — e.g. Airbus Commercial Aircraft → Airbus, Bali (island) → Bali, Taiwan (island) → Geography of Taiwan.

## Redirected enwiki titles (Phase 4B-3f: pageviews of the target)

- **companies-founded** — 1: Airbus Commercial Aircraft → Airbus
- **islands-area** — 2: Bali (island) → Bali, Taiwan (island) → Geography of Taiwan

- Overrides applied to no item (no match, or a `category_id:item_id` key took precedence): none.

## Most and least known (famePercentile)

- **albums-year** — most: Abbey Road (1.00), Nevermind (1.00), Sgt. Pepper's Lonely Hearts Club Band (1.00); least: Bass Generation (0.02), Calling Time (0.01), Deadache (0.00)
- **bands-formed** — most: BTS (1.00), Fleetwood Mac (1.00), Led Zeppelin (1.00); least: Kara (0.03), The Rasmus (0.02), Lordi (0.01)
- **books-year** — most: Don Quixote (1.00), Dune (1.00), Frankenstein; or, The Modern Prometheus (1.00); least: Père Goriot (0.05), The Two Towers (0.03), Twilight (0.02)
- **bridges-length** — most: Brooklyn Bridge (1.00), Golden Gate Bridge (1.00), London Bridge (1.00); least: Öland Bridge (0.02), Europabrücke (0.01), Gamla bron (0.00)
- **capitals-latitude** — most: Bangkok (1.00), Beijing (1.00), Berlin (1.00); least: Thimphu (0.08), Vaduz (0.08), Andorra la Vella (0.05)
- **chemical-elements** — most: Aluminum (1.00), Carbon (1.00), Copper (1.00); least: Lanthanum (0.13), Actinium (0.11), Europium (0.10)
- **companies-founded** — most: Amazon (1.00), Apple Inc. (1.00), Google (1.00); least: TV Azteca (0.02), Baku Metro (0.01), GMM Grammy (0.00)
- **countries-gdp-per-capita** — most: Australia (1.00), Bangladesh (1.00), Brazil (1.00); least: Guinea (0.11), Malawi (0.11), Togo (0.10)
- **countries-gdp** — most: Australia (1.00), Bangladesh (1.00), Brazil (1.00); least: Guinea (0.11), Malawi (0.11), Togo (0.10)
- **country-area** — most: Australia (1.00), Brazil (1.00), Canada (1.00); least: Chad (0.12), Burundi (0.11), Zambia (0.10)
- **country-population** — most: Australia (1.00), Brazil (1.00), Canada (1.00); least: Chad (0.12), Burundi (0.11), Zambia (0.10)
- **famous-people-born** — most: Albert Einstein (1.00), Bob Dylan (1.00), Charlie Chaplin (1.00); least: Friedrich Schiller (0.12), Matsuo Bashō (0.10), Basshunter (0.01)
- **football-clubs-founded** — most: Arsenal F.C. (1.00), FC Barcelona (1.00), Manchester United F.C. (1.00); least: Club de Gimnasia y Esgrima La Plata (0.02), Nea Salamis Famagusta FC (0.01), Deportivo de A Coruña (0.00)
- **historical-events** — most: American Civil War (1.00), American Revolutionary War (1.00), Atomic bombings of Hiroshima and Nagasaki (1.00); least: Ramsar Convention (0.03), Schengen Agreement (0.01), Azərbaycan marşı (0.00)
- **inventions** — most: Association football (1.00), Basketball (1.00), Big Bang (1.00); least: Weighing scale (0.11), Escalator (0.07), Glosa (0.00)
- **islands-area** — most: Bali Island (1.00), Borneo (1.00), Crete (1.00); least: Usedom (0.03), Hiiumaa (0.02), Borkum (0.00)
- **landmarks-built** — most: Basilica and Expiatory Church of the Holy Family (1.00), Burj Khalifa (1.00), Colosseum (1.00); least: Château de Montsoreau (0.02), Etihad Stadium (0.01), Mirante do Vale (0.00)
- **landmarks-height** — most: Basilica and Expiatory Church of the Holy Family (1.00), Burj Khalifa (1.00), Colosseum (1.00); least: Tournai Cathedral (0.02), Mirante do Vale (0.01), Edifício Itália (0.00)
- **mountain-peaks** — most: Denali (1.00), K2 (1.00), Mont Blanc (1.00); least: Tungurahua (0.02), Mount Sanqing (0.01), Monte San Giorgio (0.00)
- **movies-box-office** — most: 2001: A Space Odyssey (1.00), Avatar (1.00), Interstellar (1.00); least: Oliver & Company (0.02), The Rescuers (0.01), A Beautiful Mind (0.00)
- **movies-runtime** — most: 2001: A Space Odyssey (1.00), Avatar (1.00), Interstellar (1.00); least: Rock Dog (0.03), A Beautiful Mind (0.02), Bad Cat (0.01)
- **movies-year** — most: Avatar (1.00), Interstellar (1.00), The Godfather (1.00); least: Rock Dog (0.03), A Beautiful Mind (0.02), Bad Cat (0.01)
- **olympic-host-cities** — most: Berlin (1.00), Rio de Janeiro (1.00), Atlanta (0.93); least: Sapporo (0.07), Grenoble (0.03), Oslo (0.00)
- **paintings-year** — most: A Sunday Afternoon on the Island of La Grande Jatte (1.00), American Gothic (1.00), Girl with a Pearl Earring (1.00); least: Sunset at Montmajour (0.03), The Magpie on the Gallows (0.02), The Blind Leading the Blind (0.01)
- **solar-system-bodies** — most: Earth (1.00), Jupiter (1.00), Mars (1.00); least: Proteus (0.05), Adrastea (0.02), Thebe (0.00)
- **stadiums-capacity** — most: Colosseum (1.00), Wembley Stadium (1.00), Estadio Azteca (0.99); least: Samara Arena (0.02), Castelão (0.01), Stadion Maksimir (0.00)
- **tv-series-debut** — most: Breaking Bad (1.00), Game of Thrones (1.00), Grey's Anatomy (1.00); least: Father of the Pride (0.02), Go, Dog. Go! (0.01), As Aventuras de Gui & Estopa (0.00)
- **tv-series-episodes** — most: Breaking Bad (1.00), Game of Thrones (1.00), The Big Bang Theory (1.00); least: The Penguins of Madagascar (0.03), Father of the Pride (0.01), Go, Dog. Go! (0.00)
- **universities-founded** — most: Columbia University (1.00), Harvard University (1.00), Massachusetts Institute of Technology (1.00); least: University of Pula (0.02), University of the Bío-Bío (0.01), State University of Minas Gerais (0.00)
- **video-games-year** — most: Grand Theft Auto V (1.00), Minecraft (1.00), Roblox (1.00); least: Age of Empires III (0.02), Agar.io (0.01), Travian (0.00)
- **websites-apps-launch** — most: ChatGPT (1.00), Facebook (1.00), Google Chrome (1.00); least: postcrossing (0.02), Knol (0.01), BookCrossing (0.00)
