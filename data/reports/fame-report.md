# SixUp — Fame enrichment report (Phase 4B-3b / 4B-3c)

- Generator: `scripts/enrich_fame.py v1.2.0`; generated 2026-12-19T21:27:05Z.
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
| bridges-length | 100 | Wikidata API sitelinks | 2 | 0 | 25 / 32 / 111 | `0d18f7a754af63244593158ba8074ca0f29abb6ed9f82fc56bc565c1d00e95fd` |
| capitals-latitude | 120 | Wikidata API sitelinks | 3 | 0 | 166 / 217 / 367 | `1a976d76282d765190dcf9935274731ce874294e6ef4dbc133b4ee2287b80f35` |
| chemical-elements | 80 | Wikidata API sitelinks | 2 | 0 | 142 / 159 / 277 | `7ea7a8d5febc2886b6b0f02827de5c72aaf45cc92f537515be8f44a146ee6b53` |
| companies-founded | 120 | Wikidata API sitelinks | 3 | 0 | 63 / 77 / 212 | `e4ab6b3e4a43e5132e5b90a27f24a79b3f8747efac6c7794893237e11ff16c76` |
| countries-gdp-per-capita | 150 | Wikidata API sitelinks (enwiki titles) | 3 | 0 | 251 / 334 / 434 | `3d9b5f05b182c94ea3dbbd143315b5428b02f4c64ed180eca5de6a3172630071` |
| countries-gdp | 150 | Wikidata API sitelinks (enwiki titles) | 3 | 0 | 251 / 334 / 434 | `13e3416f5afc1f104f188e44bb692d355a94b2b91067680d7204157faa50c6df` |
| country-area | 130 | Wikidata API sitelinks (enwiki titles) | 3 | 0 | 303 / 342 / 434 | `e0344a524765fce57fe03975b2a9a4289ba13bb7eab840b305b8d70d3eec081a` |
| country-population | 130 | Wikidata API sitelinks (enwiki titles) | 3 | 0 | 303 / 342 / 434 | `81273d00e5ef914fdf0905cdc4d5178a477250642da42ea515d38398a20df4c9` |
| famous-people-born | 125 | Wikidata API sitelinks | 3 | 0 | 181 / 208 / 336 | `d1974814ef38acb5dcd8562fe1057d71ae71becb6445185eef3e6d725fb02a8f` |
| football-clubs-founded | 120 | Wikidata API sitelinks | 3 | 0 | 68 / 81 / 155 | `ed4d366e791c67227bba371a925377bea3d1a892149c91d2e4f8287f4d8ba346` |
| historical-events | 120 | Wikidata API sitelinks | 3 | 0 | 74 / 89 / 292 | `0a28ac21a5dcc9aeda1be57a4bfc6f35772c53e02f065da61f3c9ec9026d6596` |
| inventions | 120 | Wikidata API sitelinks | 3 | 0 | 80 / 103 / 300 | `74eaf71bd524101f32a9858072f4b78f284fad9c0063ec2d87eb1b29fce404c8` |
| islands-area | 120 | Wikidata API sitelinks | 3 | 0 | 66 / 83 / 196 | `1bcf7f749ecfb53479ac1ce90916d98fa4d2e8b52650ef2cc959356fa19edea0` |
| landmarks-built | 120 | Wikidata API sitelinks | 3 | 0 | 61 / 78 / 193 | `6a370cd92386c4c08ff79c21f54362774f309d6be639b5e1a66c2795c6789c66` |
| landmarks-height | 120 | Wikidata API sitelinks | 3 | 0 | 47 / 63 / 193 | `666d8a87054e5b6b7d7c1932804ee2140e63259b1c1398ec65496738f9a708b6` |
| mountain-peaks | 130 | Wikidata API sitelinks | 3 | 0 | 46 / 59 / 238 | `824693acf157e6ac32fcd9fef647000be1ce9d2ef139e5ee3b62a0e7978305f3` |
| movies-box-office | 110 | Wikidata API sitelinks | 3 | 0 | 77 / 88 / 170 | `f8103d5893eb0f57538338c0eb8638be4d4c755f83b648ed44e6177f9bd0e7a0` |
| movies-runtime | 120 | Wikidata API sitelinks | 3 | 0 | 77 / 88 / 170 | `89f1bc7a14c100c00a5c0c1e627096a309a5771341c77ead1dbb98793e0d9218` |
| movies-year | 120 | Wikidata API sitelinks | 3 | 0 | 78 / 89 / 170 | `e4a02a37a3278e3c73dcbf43bf28f541972cc46ff5e59dc0030de6593b37eb29` |
| olympic-host-cities | 31 | Wikidata API sitelinks | 1 | 0 | 71 / 83 / 130 | `82b70ea0b0fead1fcd77fe5eb980a988ed6f48545f9685e43c36dc49594345d3` |
| paintings-year | 105 | Wikidata API sitelinks | 3 | 0 | 26 / 32 / 77 | `50fd634922ff6b6a07fa54b0b1752ef141e2cbd040dbaa8e546546ad50239b34` |
| solar-system-bodies | 45 | Wikidata API sitelinks | 1 | 0 | 72 / 100 / 370 | `ba987fc666c129ce425ccb403214ba1b59c1637b67ac40c51b191b633b98db9b` |
| stadiums-capacity | 110 | Wikidata API sitelinks | 3 | 0 | 44 / 52 / 148 | `963aedffa1292ac621668719a58ff389660605465939e82124cce5100966fce6` |
| tv-series-debut | 120 | Wikidata API sitelinks | 3 | 0 | 52 / 62 / 186 | `0ac341e89502ccffb7f79363d1230a72b9a20f9b348a4697dd393fa76234b18f` |
| tv-series-episodes | 100 | Wikidata API sitelinks | 2 | 0 | 51 / 59 / 162 | `e6520118f92c53401eb9216cdeee916037d092c83fcbdcb34fe2dcbff0e18097` |
| universities-founded | 120 | Wikidata API sitelinks | 3 | 0 | 56 / 69 / 152 | `41b0172660552528271d4466f226dfc445be1bd854ebc8f21a8a3a652350dc3a` |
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
