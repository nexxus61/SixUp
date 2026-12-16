# SixUp — Group 5A (Economy and Technology: GDP, Box Office, Websites, Olympics) Verification Report

- Status: **PASSED**
- Generated (UTC): 2026-12-16T07:40:54Z
- Generator: scripts/fetch_group5a_economy_tech.py v1.2.0
- Pool rule: no item is removed for small gaps or equal values; the game engine applies `drawRules` when drawing cards.
- World Bank: latest value per country (five most recent years); values 3+ years older than the reference year are excluded; years used are listed per category.
- Years: only Wikidata time precision ≥ 9 (exact year). Box office: US dollars, worldwide only.
- QLever: light stage-1 index per category; stage 2 for the top candidates only, one flat VALUES query per property (≤ 120 QIDs, no UNION).

## Summary

| category | items | allowed | drawRules | null/broken |
|---|---|---|---|---|
| countries-gdp | 150 | 130–160 | `{"allowEqual": false, "minGapPct": 10}` | 0 (PASS) |
| countries-gdp-per-capita | 150 | 130–160 | `{"allowEqual": false, "minGapPct": 10}` | 0 (PASS) |
| movies-box-office | 110 | 90–120 | `{"allowEqual": false, "minGapPct": 8}` | 0 (PASS) |
| websites-apps-launch | 110 | 85–120 | `{"allowEqual": false, "minGapAbs": 1}` | 0 (PASS) |
| olympic-host-cities | 31 | 24–45 | `{"allowEqual": false, "minGapAbs": 2}` | 0 (PASS) |

## Raw source digests (data/raw/ is not committed)

| source | retrieved (UTC) | bytes | SHA-256 |
|---|---|---|---|
| REST Countries v3.1 source file (official GitLab repository) | 2026-12-16T07:40:54Z | 1,475,287 | `8209daa9fd26e842e84992739dfbfb272566b60357a6ee760955bb4e9f2cc18e` |
| World Bank Open Data API: NY.GDP.MKTP.CD (page 1 of 1) | 2026-12-16T07:40:54Z | 281,303 | `980ddafc1d6e038c66fb3454a810b4dfe50ae1bd77e806901be854ff82bd4435` |
| World Bank Open Data API: NY.GDP.PCAP.CD (page 1 of 1) | 2026-12-16T07:40:54Z | 296,412 | `2b6afaf7ddf99d0214f6e5c1274d0409fb1232a7a754e4c48266d2d88c7a65a4` |
| QLever Wikidata SPARQL: film index (QID, sitelinks, label) [direct wikibase:sitelinks] | 2026-12-16T07:40:56Z | 1,205,345 | `d664a7e8b5fb08612b39f3d219ca663871dcb3dd9b35814a7e067e92df1b40e2` |
| QLever Wikidata SPARQL: film P2142 (batch 1, 120 items) | 2026-12-16T07:40:57Z | 119,644 | `bf8a6edbc813129f4d973bfd61b910520cb7bfc7b453aaccf38234ec563439a3` |
| QLever Wikidata SPARQL: film P2142 (batch 2, 120 items) | 2026-12-16T07:40:58Z | 109,829 | `431c6bda7419c5e2ca499cb449cc1849b977cc2b0579eaec0ed4ad09d28dc750` |
| QLever Wikidata SPARQL: film P31 (batch 1, 120 items) | 2026-12-16T07:40:58Z | 25,093 | `e50b26bfc0b1f1fd315cb13e4d8ed5d1b5a681c132bc1bf12830d7460912f4a4` |
| QLever Wikidata SPARQL: film P31 (batch 2, 74 items) | 2026-12-16T07:40:59Z | 15,585 | `01481c76b07a535e58b768880a005a70ca91da76fffd628d88200cb061c5c4d3` |
| QLever Wikidata SPARQL: film P57 (batch 1, 120 items) | 2026-12-16T07:41:00Z | 87,495 | `9cd45b25c3f3ac3e283d1aef16e087ac1f4b90328754a7ed9b756acc8c1b5ca1` |
| QLever Wikidata SPARQL: film P57 (batch 2, 74 items) | 2026-12-16T07:41:00Z | 48,095 | `8c1a09ba1de4234df1d701f9855290c58fd1dd08747ee75f5b8560e5e82a45cb` |
| QLever Wikidata SPARQL: subclasses of Q35127 (stage 0) | 2026-12-16T07:41:01Z | 24,032 | `e1e940ed938146eecf5e8e52e686729d0bdfc4c19c580ccd54f6ada35b886e42` |
| QLever Wikidata SPARQL: subclasses of Q620615 (stage 0) | 2026-12-16T07:41:01Z | 5,894 | `a4851fae5c4689b012c7731cddb3758c89141ad20c7ce753184ff5f579668f8f` |
| QLever Wikidata SPARQL: website or app index (QID, sitelinks, label) [direct wikibase:sitelinks] | 2026-12-16T07:41:03Z | 97,570 | `d1583f0dc1b16299e95db6786291842fc659380f5aed94ef9ce36e1b4ad5e947` |
| QLever Wikidata SPARQL: website or app P571 (batch 1, 120 items) | 2026-12-16T07:41:03Z | 50,655 | `e0fae3cad099ee60b7a348481b792dc23067b92a4f1b3cc88979ce7622133a9b` |
| QLever Wikidata SPARQL: website or app P571 (batch 2, 86 items) | 2026-12-16T07:41:04Z | 34,870 | `28fe80ee8d2dc59349000fb507bc3d34a624c53f0ce04c8e93f18518c5a805d7` |
| QLever Wikidata SPARQL: website or app P577 (batch 1, 120 items) | 2026-12-16T07:41:05Z | 22,555 | `1ccf0e7022593f9ac4c15deb7a0fbc1c75f15eb0eeaefb22fdad32023e40a92b` |
| QLever Wikidata SPARQL: website or app P577 (batch 2, 86 items) | 2026-12-16T07:41:05Z | 10,654 | `4aa69bd75883c3dd2bf75118aef02991cc340df45b834ebc35674154b6cf6a72` |
| QLever Wikidata SPARQL: website or app P576 (batch 1, 120 items) | 2026-12-16T07:41:06Z | 1,958 | `ec176dfda026049da1c9a401958f3f7d192c05bf3f8cb448ec3eab3ec0a59a52` |
| QLever Wikidata SPARQL: website or app P576 (batch 2, 36 items) | 2026-12-16T07:41:06Z | 305 | `c3ac930c67aef09b00f9f4b4db17c6e7e6ea47261863e3efdabbdff47154f521` |
| QLever Wikidata SPARQL: website or app P31 (batch 1, 120 items) | 2026-12-16T07:41:07Z | 101,873 | `27399f540a52ffd6bcb19d1f081eef60d265e0328a86c12f016ae20cefe344e5` |
| QLever Wikidata SPARQL: website or app P31 (batch 2, 36 items) | 2026-12-16T07:41:07Z | 26,542 | `c896bcd207d50cec5a8cfdce613c7055e959aa04a186e4bd6beb25f42d5d342f` |
| QLever Wikidata SPARQL: missing key website or app trace (3 QIDs) | 2026-12-16T07:41:12Z | 4,556 | `9e17b8b559c26c73605751cb87208205f98c3789921593c1fa3e658ce97f029f` |
| QLever Wikidata SPARQL: Olympic Games index via P3450 [direct wikibase:sitelinks] | 2026-12-16T07:41:12Z | 20,602 | `3b0d4ba4fe8ab25cb58cb69a2cb1be21a609967ee3f173123217017a884309c7` |
| QLever Wikidata SPARQL: Olympic Games index via P179 [direct wikibase:sitelinks] | 2026-12-16T07:41:12Z | 1,357 | `4ccc91bd471e6b1cd22937b67de7b708f2735805c3d5f94d58ca3960d6a984cf` |
| QLever Wikidata SPARQL: Olympic Games index via P527 [direct wikibase:sitelinks] | 2026-12-16T07:41:13Z | 20,910 | `8821884b9fcef1a4a97672b81d5eb5bcffd2bda075ee6da9db296e798dfdff3a` |
| QLever Wikidata SPARQL: Olympic Games index via P361 [direct wikibase:sitelinks] | 2026-12-16T07:41:13Z | 16,099 | `e7916d83c723da7579419c1fafe3b3c93a97940fc3eb39fe0f13607b23c42b31` |
| QLever Wikidata SPARQL: Olympic Games P580 (batch 1, 64 items) | 2026-12-16T07:41:14Z | 26,858 | `35322f534724211b93cb4170436ad00f84ebebb3593fad01cb7736a4bbbd5542` |
| QLever Wikidata SPARQL: Olympic Games P585 (batch 1, 64 items) | 2026-12-16T07:41:15Z | 21,857 | `13c092b4b51d646e4141c96d6c4b45d9d974154b70cde7c78e18d1ee2aea1a94` |
| QLever Wikidata SPARQL: Olympic Games P276 (batch 1, 64 items) | 2026-12-16T07:41:15Z | 36,125 | `0c5bff61f2d55d652866f93d6441017f8353bbc53b09194d3a435ba55b9e0dd8` |
| QLever Wikidata SPARQL: Olympic Games P17 (batch 1, 64 items) | 2026-12-16T07:41:16Z | 16,471 | `e445c0a35f6fd87e7a3270d3ea519abf81079339c6d2a009d6d8d9db166677e5` |
| QLever Wikidata SPARQL: Olympic Games PLACE-P31 (batch 1, 120 items) | 2026-12-16T07:41:16Z | 65,973 | `176e9782c36fed69e3bafae9637a9e2ed239c736b32970eaf606539d38270ef8` |
| QLever Wikidata SPARQL: Olympic Games PLACE-P31 (batch 2, 3 items) | 2026-12-16T07:41:17Z | 3,098 | `9f4e1b06be6d285ca871f262920a92692d7053de0c4e8444cac3257557f5fe96` |
| QLever Wikidata SPARQL: Olympic Games PLACE-SITELINKS (batch 1, 120 items) | 2026-12-16T07:41:17Z | 19,304 | `bf2bac3357081ec835b566b6392c619c89a2a8e3798b9418ec43f878a47c6140` |
| QLever Wikidata SPARQL: Olympic Games PLACE-SITELINKS (batch 2, 3 items) | 2026-12-16T07:41:17Z | 598 | `9331f607024a5305cef08d57cf2a84e2e21dd101b578d4618571edd7bb030ccd` |
| QLever Wikidata SPARQL: Olympic Games PLACE-P17 (batch 1, 120 items) | 2026-12-16T07:41:18Z | 29,484 | `fb8444ae73b16fddcf7f6ea7326e2d48684a9c46c385a82b9a5441e8d037a0fd` |
| QLever Wikidata SPARQL: Olympic Games PLACE-P17 (batch 2, 3 items) | 2026-12-16T07:41:18Z | 877 | `3406b19bc921ba659309945e08138e3aced8be51fe2de4fe61423fba2185c9b1` |
| QLever Wikidata SPARQL: Olympic Games PLACE-P131 (batch 1, 4 items) | 2026-12-16T07:41:19Z | 1,883 | `1e9554705caeb37531fa242847578f252e56bcb9326cc9959a4a47fdc60119e0` |
| QLever Wikidata SPARQL: Olympic Games PLACE-P131-P17 (batch 1, 4 items) | 2026-12-16T07:41:21Z | 1,607 | `4a6140ccb10542b23dc2edec489d91ecac29b12a6e8e42765042bd9819812456` |

## SPARQL attempts (QLever)

- QLever Wikidata SPARQL: film index (QID, sitelinks, label) [direct wikibase:sitelinks]: 5224 rows (HTTP 200)
- QLever Wikidata SPARQL: film P2142 (batch 1, 120 items): 240 rows (HTTP 200)
- QLever Wikidata SPARQL: film P2142 (batch 2, 120 items): 221 rows (HTTP 200)
- QLever Wikidata SPARQL: film P31 (batch 1, 120 items): 121 rows (HTTP 200)
- QLever Wikidata SPARQL: film P31 (batch 2, 74 items): 75 rows (HTTP 200)
- QLever Wikidata SPARQL: film P57 (batch 1, 120 items): 285 rows (HTTP 200)
- QLever Wikidata SPARQL: film P57 (batch 2, 74 items): 156 rows (HTTP 200)
- QLever Wikidata SPARQL: subclasses of Q35127 (stage 0): 162 rows (HTTP 200)
- QLever Wikidata SPARQL: subclasses of Q620615 (stage 0): 39 rows (HTTP 200)
- QLever Wikidata SPARQL: website or app index (QID, sitelinks, label) [direct wikibase:sitelinks]: 434 rows (HTTP 200)
- QLever Wikidata SPARQL: website or app P571 (batch 1, 120 items): 111 rows (HTTP 200)
- QLever Wikidata SPARQL: website or app P571 (batch 2, 86 items): 76 rows (HTTP 200)
- QLever Wikidata SPARQL: website or app P577 (batch 1, 120 items): 49 rows (HTTP 200)
- QLever Wikidata SPARQL: website or app P577 (batch 2, 86 items): 23 rows (HTTP 200)
- QLever Wikidata SPARQL: website or app P576 (batch 1, 120 items): 10 rows (HTTP 200)
- QLever Wikidata SPARQL: website or app P576 (batch 2, 36 items): 1 rows (HTTP 200)
- QLever Wikidata SPARQL: website or app P31 (batch 1, 120 items): 470 rows (HTTP 200)
- QLever Wikidata SPARQL: website or app P31 (batch 2, 36 items): 123 rows (HTTP 200)
- QLever Wikidata SPARQL: missing key website or app trace (3 QIDs): 12 rows (HTTP 200)
- QLever Wikidata SPARQL: Olympic Games index via P3450 [direct wikibase:sitelinks]: 67 rows (HTTP 200)
- QLever Wikidata SPARQL: Olympic Games index via P179 [direct wikibase:sitelinks]: 4 rows (HTTP 200)
- QLever Wikidata SPARQL: Olympic Games index via P527 [direct wikibase:sitelinks]: 68 rows (HTTP 200)
- QLever Wikidata SPARQL: Olympic Games index via P361 [direct wikibase:sitelinks]: 50 rows (HTTP 200)
- QLever Wikidata SPARQL: Olympic Games P580 (batch 1, 64 items): 59 rows (HTTP 200)
- QLever Wikidata SPARQL: Olympic Games P585 (batch 1, 64 items): 48 rows (HTTP 200)
- QLever Wikidata SPARQL: Olympic Games P276 (batch 1, 64 items): 170 rows (HTTP 200)
- QLever Wikidata SPARQL: Olympic Games P17 (batch 1, 64 items): 68 rows (HTTP 200)
- QLever Wikidata SPARQL: Olympic Games PLACE-P31 (batch 1, 120 items): 308 rows (HTTP 200)
- QLever Wikidata SPARQL: Olympic Games PLACE-P31 (batch 2, 3 items): 14 rows (HTTP 200)
- QLever Wikidata SPARQL: Olympic Games PLACE-SITELINKS (batch 1, 120 items): 120 rows (HTTP 200)
- QLever Wikidata SPARQL: Olympic Games PLACE-SITELINKS (batch 2, 3 items): 3 rows (HTTP 200)
- QLever Wikidata SPARQL: Olympic Games PLACE-P17 (batch 1, 120 items): 120 rows (HTTP 200)
- QLever Wikidata SPARQL: Olympic Games PLACE-P17 (batch 2, 3 items): 3 rows (HTTP 200)
- QLever Wikidata SPARQL: Olympic Games PLACE-P131 (batch 1, 4 items): 8 rows (HTTP 200)
- QLever Wikidata SPARQL: Olympic Games PLACE-P131-P17 (batch 1, 4 items): 6 rows (HTTP 200)

## Categories

### countries-gdp — Countries: Total GDP

- Items: **150** (allowed 130–160)
- sourceNote: Total GDP in current US dollars — World Bank Open Data API, indicator NY.GDP.MKTP.CD (latest value per country of the five most recent years; values 3+ years older than the reference year excluded). Independent states only (REST Countries `independent`; aggregates and regions excluded); region and short names from REST Countries. The 150 largest economies. Retrieved 2026-12-16.
- drawRules: `{"allowEqual": false, "minGapPct": 10}`
- normalSort: `asc` (asc: Smallest → Largest; desc: Largest → Smallest)
- World Bank NY.GDP.MKTP.CD: 261 economies; 188 independent states with data; reference year 2025 (latest year of most countries); latest years of eligible states: 2025: 180, 2024: 6, 2023: 1, 2022: 1
- Years used in the pool: 2025: 144, 2024: 6; selection: top 150 by value

**Key item check**

| check | result | item |
|---|---|---|
| USA | PASS | USA — Americas — $30.8T |
| China | PASS | China — Asia — $19.5T |
| Germany | PASS | Germany — Europe — $5.05T |
| Japan | PASS | Japan — Asia — $4.44T |
| India | PASS | India — Asia — $3.96T |
| UK | PASS | UK — Europe — $4.00T |
| France | PASS | France — Europe — $3.37T |
| Brazil | PASS | Brazil — Americas — $2.28T |
| Turkey | PASS | Turkey — Asia — $1.60T |

**Must-be-excluded check**

| item | result |
|---|---|
| World | PASS — not in pool |
| European Union | PASS — not in pool |
| Puerto Rico | PASS — not in pool |
| Hong Kong | PASS — not in pool |

**Lowest 3**

| label | sub | display | sourceRef |
|---|---|---|---|
| Barbados | Americas | $8.02B | World Bank NY.GDP.MKTP.CD BRB 2025 |
| Liechtenstein | Europe | $8.91B | World Bank NY.GDP.MKTP.CD LIE 2024 |
| Montenegro | Europe | $9.23B | World Bank NY.GDP.MKTP.CD MNE 2025 |

**Highest 3**

| label | sub | display | sourceRef |
|---|---|---|---|
| USA | Americas | $30.8T | World Bank NY.GDP.MKTP.CD USA 2025 |
| China | Asia | $19.5T | World Bank NY.GDP.MKTP.CD CHN 2025 |
| Germany | Europe | $5.05T | World Bank NY.GDP.MKTP.CD DEU 2025 |

**Random 6 samples**

| label | sub | display | sourceRef |
|---|---|---|---|
| Togo | Africa | $11.9B | World Bank NY.GDP.MKTP.CD TGO 2025 |
| Laos | Asia | $18.3B | World Bank NY.GDP.MKTP.CD LAO 2025 |
| Barbados | Americas | $8.02B | World Bank NY.GDP.MKTP.CD BRB 2025 |
| Kuwait | Asia | $157B | World Bank NY.GDP.MKTP.CD KWT 2025 |
| Ecuador | Americas | $130B | World Bank NY.GDP.MKTP.CD ECU 2025 |
| Bahrain | Asia | $49.0B | World Bank NY.GDP.MKTP.CD BHR 2025 |

**Excluded during verification (not draw-rule related)**

- Aggregate or region code (not in REST Countries): 46 — Africa Eastern and Southern, Africa Western and Central, Arab World, Caribbean small states, Central Europe and the Baltics, Channel Islands, Early-demographic dividend, East Asia & Pacific, East Asia & Pacific (IDA & IBRD countries), East Asia & Pacific (excluding high income), Euro area, Europe & Central Asia, Europe & Central Asia (IDA & IBRD countries), Europe & Central Asia (excluding high income), European Union, Fragility, Conflict, and Violence (FCV) situations, Heavily indebted poor countries (HIPC), IBRD only, IDA & IBRD total, IDA blend, IDA only, IDA total, Kosovo, Late-demographic dividend, Latin America & Caribbean, … (+21 more)
- Latest value 3+ years older than 2025: 1 — Syria 2022
- No value in the five most recent years: 7 — British Virgin Islands, Cuba, Eritrea, Gibraltar, Korea, Dem. People's Rep., South Sudan, Yemen, Rep.
- Not an independent state (REST Countries): 20 — American Samoa, Aruba, Bermuda, Cayman Islands, Curaçao, Faroe Islands, French Polynesia, Greenland, Guam, Hong Kong, Isle of Man, Macau, New Caledonia, Northern Mariana Islands, Puerto Rico, Sint Maarten, Saint Martin, Turks and Caicos Islands, United States Virgin Islands, Palestine
- Outside the top 150 by value: 37 — Maldives, Sierra Leone, Fiji, Liberia, Eswatini, Djibouti, Suriname, Andorra, Bhutan, Burundi, Belize, Central African Republic, Cape Verde, Saint Lucia, Gambia, Lesotho, Guinea-Bissau, Seychelles, Antigua and Barbuda, San Marino, Timor-Leste, Comoros, Solomon Islands, Grenada, Vanuatu, … (+12 more)

**Null/broken record test: PASS — 0 null or broken records**

### countries-gdp-per-capita — Countries: GDP per Capita

- Items: **150** (allowed 130–160)
- sourceNote: GDP per person in current US dollars — World Bank Open Data API, indicator NY.GDP.PCAP.CD (latest value per country of the five most recent years; values 3+ years older than the reference year excluded). Independent states with at least 50,000 people (REST Countries), the 150 largest economies by total GDP; region and short names from REST Countries. Retrieved 2026-12-16.
- drawRules: `{"allowEqual": false, "minGapPct": 10}`
- normalSort: `asc` (asc: Lowest → Highest; desc: Highest → Lowest)
- World Bank NY.GDP.PCAP.CD: 261 economies; 181 independent states with data; reference year 2025 (latest year of most countries); latest years of eligible states: 2025: 176, 2024: 4, 2022: 1
- Years used in the pool: 2025: 146, 2024: 4; selection: top 150 by total GDP

**Key item check**

| check | result | item |
|---|---|---|
| Luxembourg | PASS | Luxembourg — Europe — $147,252 |
| Switzerland | PASS | Switzerland — Europe — $114,769 |
| Norway | PASS | Norway — Europe — $94,594 |
| USA | PASS | USA — Americas — $90,027 |
| Singapore | PASS | Singapore — Asia — $98,814 |
| Germany | PASS | Germany — Europe — $60,496 |
| Japan | PASS | Japan — Asia — $35,951 |
| Turkey | PASS | Turkey — Asia — $18,599 |
| Brazil | PASS | Brazil — Americas — $10,713 |
| India | PASS | India — Asia — $2,702 |

**Must-be-excluded check**

| item | result |
|---|---|
| Monaco | PASS — not in pool |
| Liechtenstein | PASS — not in pool |
| San Marino | PASS — not in pool |

**Lowest 3**

| label | sub | display | sourceRef |
|---|---|---|---|
| Afghanistan | Asia | $417 | World Bank NY.GDP.PCAP.CD AFG 2024 |
| Madagascar | Africa | $599 | World Bank NY.GDP.PCAP.CD MDG 2025 |
| Mozambique | Africa | $627 | World Bank NY.GDP.PCAP.CD MOZ 2025 |

**Highest 3**

| label | sub | display | sourceRef |
|---|---|---|---|
| Luxembourg | Europe | $147,252 | World Bank NY.GDP.PCAP.CD LUX 2025 |
| Ireland | Europe | $131,592 | World Bank NY.GDP.PCAP.CD IRL 2025 |
| Switzerland | Europe | $114,769 | World Bank NY.GDP.PCAP.CD CHE 2025 |

**Random 6 samples**

| label | sub | display | sourceRef |
|---|---|---|---|
| USA | Americas | $90,027 | World Bank NY.GDP.PCAP.CD USA 2025 |
| Zimbabwe | Africa | $3,021 | World Bank NY.GDP.PCAP.CD ZWE 2025 |
| Mongolia | Asia | $7,108 | World Bank NY.GDP.PCAP.CD MNG 2025 |
| Saudi Arabia | Asia | $34,537 | World Bank NY.GDP.PCAP.CD SAU 2025 |
| Ireland | Europe | $131,592 | World Bank NY.GDP.PCAP.CD IRL 2025 |
| Malawi | Africa | $672 | World Bank NY.GDP.PCAP.CD MWI 2025 |

**Excluded during verification (not draw-rule related)**

- Aggregate or region code (not in REST Countries): 46 — Africa Eastern and Southern, Africa Western and Central, Arab World, Caribbean small states, Central Europe and the Baltics, Channel Islands, Early-demographic dividend, East Asia & Pacific, East Asia & Pacific (IDA & IBRD countries), East Asia & Pacific (excluding high income), Euro area, Europe & Central Asia, Europe & Central Asia (IDA & IBRD countries), Europe & Central Asia (excluding high income), European Union, Fragility, Conflict, and Violence (FCV) situations, Heavily indebted poor countries (HIPC), IBRD only, IDA & IBRD total, IDA blend, IDA only, IDA total, Kosovo, Late-demographic dividend, Latin America & Caribbean, … (+21 more)
- Latest value 3+ years older than 2025: 1 — Syria 2022
- No value in the five most recent years: 7 — British Virgin Islands, Cuba, Eritrea, Gibraltar, Korea, Dem. People's Rep., South Sudan, Yemen, Rep.
- Not an independent state (REST Countries): 20 — American Samoa, Aruba, Bermuda, Cayman Islands, Curaçao, Faroe Islands, French Polynesia, Greenland, Guam, Hong Kong, Isle of Man, Macau, New Caledonia, Northern Mariana Islands, Puerto Rico, Sint Maarten, Saint Martin, Turks and Caicos Islands, United States Virgin Islands, Palestine
- Outside the top 150 by total GDP: 30 — Fiji, Liberia, Eswatini, Djibouti, Suriname, Andorra, Bhutan, Burundi, Belize, Central African Republic, Cape Verde, Saint Lucia, Gambia, Lesotho, Guinea-Bissau, Seychelles, Antigua and Barbuda, Timor-Leste, Comoros, Solomon Islands, Grenada, Vanuatu, Samoa, Saint Vincent and the Grenadines, Saint Kitts and Nevis, … (+5 more)
- Population under 50,000 (REST Countries micro-state): 7 — Liechtenstein 40,900, Marshall Islands 42,418, Monaco 38,423, Nauru 11,680, Palau 16,733, San Marino 34,132, Tuvalu 10,643

**Null/broken record test: PASS — 0 null or broken records**

### movies-box-office — Movies: Worldwide Box Office

- Items: **110** (allowed 90–120)
- sourceNote: Worldwide box office — Wikidata P2142 via QLever, US dollar values (Q4917) only, without a P3005 place qualifier or with a worldwide one (world / Earth / worldwide); country or region grosses are never used; preferred rank first, values more than 10% apart excluded. Films (P31 Q11424 / Q202866 / Q20650540) with ≥ 45 sitelinks and ≥ $100M; short films, names with parentheses and same-named remakes excluded; director P57 (at most two). Retrieved 2026-12-16.
- drawRules: `{"allowEqual": false, "minGapPct": 8}`
- normalSort: `asc` (asc: Lowest → Highest; desc: Highest → Lowest)
- Stage 1 index rows: 5224; distinct items: 4458; stage 2 asked for the top 240 only (limit 240); valid value in range: 194; lowest kept sitelinks: 77
- Stage 2: 6 flat VALUES query(ies), no UNION (QIDs asked per property: P2142 240, P31 194, P57 194)

**Key item check**

| check | result | item |
|---|---|---|
| Avatar | PASS | Avatar — James Cameron — $2.85B |
| Avengers: Endgame | PASS | Avengers: Endgame — Anthony Russo & Joe Russo — $2.80B |
| Titanic | PASS | Titanic — James Cameron — $1.85B |
| Jurassic Park | PASS | Jurassic Park — Steven Spielberg — $1.03B |
| The Dark Knight | PASS | The Dark Knight — Christopher Nolan — $1.01B |
| Inception | PASS | Inception — Christopher Nolan — $837M |
| Frozen | PASS | Frozen — Jennifer Lee & Chris Buck — $1.28B |
| Oppenheimer | PASS | Oppenheimer — Christopher Nolan — $955M |

**Must-be-excluded check**

| item | result |
|---|---|

**Lowest 3**

| label | sub | display | sourceRef |
|---|---|---|---|
| Fight Club | David Fincher | $101M | Wikidata Q190050 P2142 |
| Alien | Ridley Scott | $106M | Wikidata Q103569 P2142 |
| One Flew Over the Cuckoo's Nest | Miloš Forman | $109M | Wikidata Q171669 P2142 |

**Highest 3**

| label | sub | display | sourceRef |
|---|---|---|---|
| Avatar | James Cameron | $2.85B | Wikidata Q24871 P2142 |
| Avengers: Endgame | Anthony Russo & Joe Russo | $2.80B | Wikidata Q23781155 P2142 |
| Avengers: Infinity War | Anthony Russo & Joe Russo | $2.05B | Wikidata Q23780914 P2142 |

**Random 6 samples**

| label | sub | display | sourceRef |
|---|---|---|---|
| Iron Man | Jon Favreau | $585M | Wikidata Q192724 P2142 |
| Avengers: Age of Ultron | Joss Whedon | $1.40B | Wikidata Q14171368 P2142 |
| Harry Potter and the Order of the Phoenix | David Yates | $942M | Wikidata Q102235 P2142 |
| One Hundred and One Dalmatians | Wolfgang Reitherman & Clyde Geronimi | $216M | Wikidata Q165512 P2142 |
| Pirates of the Caribbean: The Curse of the Black Pearl | Gore Verbinski | $654M | Wikidata Q46717 P2142 |
| Pirates of the Caribbean: At World's End | Gore Verbinski | $961M | Wikidata Q54274 P2142 |

**Excluded during verification (not draw-rule related)**

- Box office not in US dollars (P2142 unit): 1 — Seven Samurai
- No box office (P2142): 9 — Bad Cat, Casablanca, Citizen Kane, 12 Angry Men, Saludos Amigos, Charlotte's Web 2: Wilbur's Great Adventure, The Sound of Music, The Three Caballeros, The Odyssey
- Only country or region box office (P3005), no worldwide gross: 3 — The Fox and the Hound, The Great Mouse Detective, The Rescuers Down Under
- Same name as another film with ≥ 40% of its sitelinks (ambiguous; both excluded): 19 — The Lion King Q36479, Dumbo Q40895, Aladdin Q215518, Cinderella Q191753, Beauty and the Beast Q179673, Charlotte's Web Q37785, The Jungle Book Q199839, Mulan Q537407, Robin Hood Q19090, Hercules Q271189, Ben-Hur Q180098, Alice in Wonderland Q189875, Peter Pan Q270470, Alice in Wonderland Q174385, Lilo & Stitch Q36092, Scarface Q47075, Casino Royale Q151904, Dune Q60834962, The Mummy Q202508
- Worldwide US dollar values differ by more than 10%: 3 — The Good, the Bad and the Ugly $6.10M / $38.9M, Blade Runner $27.6M / $41.7M, Ant-Man $105M / $519M
- Worldwide gross under $100M: 30 — Snow White and the Seven Dwarfs $83.0M, The Shawshank Redemption $28.8M, Lady and the Tramp $93.9M, The Terminator $78.4M, Sleeping Beauty $5.30M, The Godfather Part II $48.0M, Apocalypse Now $92.2M, Fantasia $76.4M, Some Like It Hot $25.0M, The Great Dictator $5.00M, Rock Dog $24.1M, Taxi Driver $28.6M, Lawrence of Arabia $45.7M, Psycho $50.0M, Dr. No $59.6M, The Shining $47.3M, Amadeus $90.0M, Goodfellas $47.0M, Léon: The Professional $45.3M, A Clockwork Orange $26.6M, Dr. Strangelove $9.52M, Memento $39.7M, The Bridge on the River Kwai $27.2M, Battleship Potemkin $46.7K, My Neighbor Totoro $30.6M, … (+5 more)

**Null/broken record test: PASS — 0 null or broken records**

### websites-apps-launch — Websites & Apps: Launch Year

- Items: **110** (allowed 85–120)
- sourceNote: Launch year — Wikidata P571 (inception; else P577 publication date), exact year, values within 2 years, via QLever. Websites, social networks, search engines, browsers, mobile apps, video hosting and stage-0 subclasses (streaming, messaging, e-commerce, encyclopedia, wiki, software ...) with ≥ 35 sitelinks, launched 1990–2023; closed services (P576), news sites and TV channels, government sites, universities, video games, adult sites, names with a year or parentheses and same-named rivals excluded. Platform type from P31. Retrieved 2026-12-16.
- drawRules: `{"allowEqual": false, "minGapAbs": 1}`
- normalSort: `asc` (asc: Oldest → Newest; desc: Newest → Oldest)
- Stage 1 index rows: 434; distinct items: 206; stage 2 asked for the top 206 only (limit 220); valid value in range: 156; lowest kept sitelinks: 37
- Stage 2: 8 flat VALUES query(ies), no UNION (QIDs asked per property: P571 206, P577 206, P576 156, P31 156)
- Stage 0: 17 subclass(es) added (social media landing page service Q113308943, chat website Q125750904, Pitchy software Q136979949, 3D printing marketplace Q16001076, wiki Q171, e-commerce platform Q18450215, web application Q189210, streaming webpage Q21087288, online marketplace Q3390477, online shop Q4382945, bullet screen video website Q63247979, Wikimedia app Q106471136 …); 183 not used

**Key item check**

| check | result | item |
|---|---|---|
| Google | PASS | Google Search — Search Engine — 1997 |
| YouTube | PASS | YouTube — Streaming — 2005 |
| ChatGPT | PASS | ChatGPT — Web Platform — 2022 |
| Threads | PASS | Threads — Social Media — 2023 |
| Wikipedia | INFO | not in pool: not in the stage-1 index: none of its P31 classes is in the class list Q35127 / Q3220391 / Q4182287 / Q6368 / Q620615 / Q193424 / Q1268865 / Q113308943 … (24 classes) |
| Facebook | PASS | Facebook — Social Media — 2004 |
| Instagram | PASS | Instagram — Social Media — 2010 |
| WhatsApp | PASS | WhatsApp — Messaging — 2009 |
| Reddit | PASS | Reddit — Social Media — 2005 |
| GitHub | PASS | GitHub — Web Platform — 2007 |
| LinkedIn | PASS | LinkedIn — Social Media — 2002 |
| TikTok | PASS | TikTok — Social Media — 2016 |
| Spotify | PASS | Spotify — Streaming — 2006 |
| Netflix | PASS | Netflix — Streaming — 2007 |
| Discord | INFO | not in pool: not in the stage-1 index (no QID configured for a trace query) |
| Amazon | INFO | not in pool: not in the stage-1 index: none of its P31 classes is in the class list Q35127 / Q3220391 / Q4182287 / Q6368 / Q620615 / Q193424 / Q1268865 / Q113308943 … (24 classes) |
| Steam | INFO | not in pool: not in the stage-1 index: none of its P31 classes is in the class list Q35127 / Q3220391 / Q4182287 / Q6368 / Q620615 / Q193424 / Q1268865 / Q113308943 … (24 classes) |

**Missing key item trace**

| check | ID | label | P31 | reason |
|---|---|---|---|---|
| Wikipedia | Q52 | Wikipedia | Wikimedia content project | not in the stage-1 index: none of its P31 classes is in the class list Q35127 / Q3220391 / Q4182287 / Q6368 / Q620615 / Q193424 / Q1268865 / Q113308943 … (24 classes) |
| Discord | – | – | – | not in the stage-1 index (no QID configured for a trace query) |
| Amazon | Q3884 | Amazon | business, enterprise, public company, very large online platform | not in the stage-1 index: none of its P31 classes is in the class list Q35127 / Q3220391 / Q4182287 / Q6368 / Q620615 / Q193424 / Q1268865 / Q113308943 … (24 classes) |
| Steam | Q337535 | Steam | video game distribution platform | not in the stage-1 index: none of its P31 classes is in the class list Q35127 / Q3220391 / Q4182287 / Q6368 / Q620615 / Q193424 / Q1268865 / Q113308943 … (24 classes) |

**Must-be-excluded check**

| item | result |
|---|---|
| Vine | PASS — not in pool |
| The New York Times | PASS — not in pool |
| World of Warcraft | PASS — not in pool |
| Pornhub | PASS — not in pool |

**Lowest 3**

| label | sub | display | sourceRef |
|---|---|---|---|
| AllMusic | Web Platform | 1991 | Wikidata Q31181 P571 |
| arXiv | Web Platform | 1991 | Wikidata Q118398 P571 |
| Mosaic | Browser | 1993 | Wikidata Q381047 P571 |

**Highest 3**

| label | sub | display | sourceRef |
|---|---|---|---|
| Threads | Social Media | 2023 | Wikidata Q120281745 P571 |
| Temu | E-Commerce | 2022 | Wikidata Q114258161 P571 |
| ChatGPT | Web Platform | 2022 | Wikidata Q115564437 P577 |

**Random 6 samples**

| label | sub | display | sourceRef |
|---|---|---|---|
| Anna's Archive | Search Engine | 2022 | Wikidata Q115288326 P571 |
| Tumblr | Social Media | 2007 | Wikidata Q384060 P571 |
| Instagram | Social Media | 2010 | Wikidata Q209330 P571 |
| Wikitravel | Web Platform | 2003 | Wikidata Q2017 P571 |
| Academia.edu | Web Platform | 2008 | Wikidata Q2777905 P571 |
| Goodreads | Social Media | 2006 | Wikidata Q2359213 P571 |

**Excluded during verification (not draw-rule related)**

- Closed or discontinued (P576): 10 — Skype, Wikinews, Nupedia, Google+, Vine, Vevo, Orkut, Omegle, TV.com, 15.ai
- Newspaper, news site or TV channel (P31): 6 — RT: television network, JTBC: television station, France 24: television station, Chess.com: news website, Pitchfork: magazine, Deadline Hollywood: news website
- No exact launch year (P571 / P577, time precision ≥ 9): 12 — Duolingo, Microsoft PowerPoint, Microsoft Outlook, MedlinePlus, AliExpress, Avast Antivirus, World Digital Library, Google Calendar, Huggle, software as a service, Semantic Scholar, Jerusalem Light Rail
- P571 values differ by more than 2 years: 2 — ABS-CBN Corporation 1946 / 1986, Agence France-Presse 1835 / 1944
- Video game (P31): 1 — Pokémon Go: video game
- Year outside 1990–2023: 36 — Forbes 1917, Guinness World Records 1955, Time 1923, The Washington Post 1877, The Wall Street Journal 1889, Project Gutenberg 1971, Billboard 1894, St. Augustine 1565, The Economist 1843, Rolling Stone 1967, Los Angeles Times 1881, TED 1984, Vogue 1892, WorldCat 1971, USA Today 1982, Chicago Tribune 1847, The New Yorker 1925, The Hollywood Reporter 1930, Variety 1905, AOL 1983, Fortune 1929, People 1974, Cosmopolitan 1886, New York Post 1801, Docklands Light Railway 1987, … (+11 more)

**Null/broken record test: PASS — 0 null or broken records**

### olympic-host-cities — Olympic Host Cities: Year

- Items: **31** (allowed 24–45)
- sourceNote: Year of the Games — Wikidata P580 (else P585), exact year, via QLever; host city P276 (the card shows the city only) and its country (P276/P17, else P17 of the Games; REST Countries short names). Summer and Winter Olympic Games (linked to Q159821 / Q82414 by P3450, P179, P527 or P361; main Games items only) with ≥ 25 sitelinks, 1896–2024; cancelled Games (1916, 1940, 1944) and future Games excluded; venues in P276 removed by their P31 class (a settlement with ≥ 1.8 x the sitelinks of the next one is the host; one venue alone -> its P131 town); every city that hosted more than one Games (cancelled Games not counted, future and awarded Games counted) excluded. Retrieved 2026-12-16.
- drawRules: `{"allowEqual": false, "minGapAbs": 2}`
- normalSort: `asc` (asc: Oldest → Newest; desc: Newest → Oldest)
- Stage 1 index rows: 189; distinct items: 115; stage 2 asked for the top 64 only (limit 120); valid value in range: 31; lowest kept sitelinks: 71
- Stage 2: 12 flat VALUES query(ies), no UNION (QIDs asked per property: P580 64, P585 64, P276 64, P17 64, PLACE-P31 123, PLACE-SITELINKS 123, PLACE-P17 123, PLACE-P131 4, PLACE-P131-P17 4)
- Stage 1 relation queries (merged by QID): P3450: 67 rows; P179: 4 rows; P527: 68 rows; P361: 50 rows
- Host city: 123 P276 places checked; venues removed by P31; kept Games by rule: dominant 2, single 26, venue-p131 3 (dominant = ≥ 1.8 x the sitelinks of the next settlement)

**Key item check**

| check | result | item |
|---|---|---|
| Barcelona | PASS | Barcelona — Summer Olympics · Spain — 1992 |
| Sydney | PASS | Sydney — Summer Olympics · Australia — 2000 |
| Rio de Janeiro | PASS | Rio de Janeiro — Summer Olympics · Brazil — 2016 |
| Seoul | PASS | Seoul — Summer Olympics · South Korea — 1988 |
| Munich | PASS | Munich — Summer Olympics · Germany — 1972 |
| Sarajevo | PASS | Sarajevo — Winter Olympics · Bosnia and Herzegovina — 1984 |
| Sochi | PASS | Sochi — Winter Olympics · Russia — 2014 |
| Montreal | PASS | Montreal — Summer Olympics · Canada — 1976 |
| Atlanta | PASS | Atlanta — Summer Olympics · USA — 1996 |
| Nagano | PASS | Nagano — Winter Olympics · Japan — 1998 |
| Vancouver | PASS | Vancouver — Winter Olympics · Canada — 2010 |
| Lillehammer | INFO | not in pool: not in the source data |

**Missing key item trace**

| check | ID | label | P31 | reason |
|---|---|---|---|---|
| Lillehammer | – | Lillehammer | – | not in the source data |

**Must-be-excluded check**

| item | result |
|---|---|
| Paris | PASS — not in pool |
| London | PASS — not in pool |
| Tokyo | PASS — not in pool |
| Los Angeles | PASS — not in pool |
| Athens | PASS — not in pool |
| Beijing | PASS — not in pool |
| St. Moritz | PASS — not in pool |
| Lake Placid | PASS — not in pool |
| Innsbruck | PASS — not in pool |
| Cortina d'Ampezzo | PASS — not in pool |

**Lowest 3**

| label | sub | display | sourceRef |
|---|---|---|---|
| St. Louis | Summer Olympics · USA | 1904 | Wikidata Q8098 P580 |
| Stockholm | Summer Olympics · Sweden | 1912 | Wikidata Q8118 P580 |
| Antwerp | Summer Olympics · Belgium | 1920 | Wikidata Q8128 P580 |

**Highest 3**

| label | sub | display | sourceRef |
|---|---|---|---|
| Pyeongchang County | Winter Olympics · South Korea | 2018 | Wikidata Q9680 P580 |
| Rio de Janeiro | Summer Olympics · Brazil | 2016 | Wikidata Q8613 P580 |
| Sochi | Winter Olympics · Russia | 2014 | Wikidata Q9678 P580 |

**Random 6 samples**

| label | sub | display | sourceRef |
|---|---|---|---|
| Pyeongchang County | Winter Olympics · South Korea | 2018 | Wikidata Q9680 P580 |
| Sarajevo | Winter Olympics · Bosnia and Herzegovina | 1984 | Wikidata Q9657 P580 |
| Barcelona | Summer Olympics · Spain | 1992 | Wikidata Q8488 P580 |
| Munich | Summer Olympics · Germany | 1972 | Wikidata Q8438 P580 |
| Turin | Winter Olympics · Italy | 2006 | Wikidata Q9672 P580 |
| Calgary | Winter Olympics · Canada | 1988 | Wikidata Q9658 P580 |

**Excluded during verification (not draw-rule related)**

- Cancelled Games (1916, 1940, 1944): 5 — Berlin — 1916 Summer Olympics, 1940 Summer Olympics, London — 1944 Summer Olympics, 1940 Winter Olympics, 1944 Winter Olympics
- Future Games (after 2024): 5 — 2026 Winter Olympics, Los Angeles — 2028 Summer Olympics, Brisbane — 2032 Summer Olympics, 2030 Winter Olympics, Salt Lake City — 2034 Winter Olympics
- Host city of more than one Olympic Games (ambiguous; every copy excluded): 22 — London — 2012 Summer Olympics, Beijing — 2008 Summer Olympics, Tokyo — 2020 Summer Olympics, Paris — 2024 Summer Olympics, Athens — 1896 Summer Olympics, Beijing — 2022 Winter Olympics, Paris — 1900 Summer Olympics, Athens — 2004 Summer Olympics, London — 1908 Summer Olympics, Tokyo — 1964 Summer Olympics, Los Angeles — 1984 Summer Olympics, Paris — 1924 Summer Olympics, London — 1948 Summer Olympics, Los Angeles — 1932 Summer Olympics, Salt Lake City — 2002 Winter Olympics, Innsbruck — 1976 Winter Olympics, Lake Placid — 1932 Winter Olympics, Cortina d'Ampezzo — 1956 Winter Olympics, Innsbruck — 1964 Winter Olympics, Lake Placid — 1980 Winter Olympics, St. Moritz — 1928 Winter Olympics, St. Moritz — 1948 Winter Olympics
- Not a main Games item (sub-page, results, bid, Paralympics or Youth Games): 51 — association football at the Summer Olympics, 1906 Intercalated Games, volleyball at the Summer Olympics, athletics at the Summer Olympics, tennis at the Summer Olympics, basketball at the Summer Olympics, swimming at the Summer Olympics, cycling at the Summer Olympics, field hockey at the Summer Olympics, rowing at the Summer Olympics, badminton at the Summer Olympics, handball at the Summer Olympics, archery at the Summer Olympics, ice hockey at the Olympic Games, water polo at the Summer Olympics, boxing at the Summer Olympics, judo at the Summer Olympics, baseball at the Summer Olympics, fencing at the Summer Olympics, gymnastics at the Summer Olympics, shooting at the Summer Olympics, triathlon at the Summer Olympics, weightlifting at the Summer Olympics, wrestling at the Summer Olympics, Dubai golf, … (+26 more)
- Only venues in P276, more than one (no single host city): 1 — 1994 Winter Olympics: CC Amfi, Gjøvik Olympic Cavern Hall, Hafjell, Kanthaugen Freestyle Arena, Kvitfjell, Lillehammer Olympic Bobsleigh and Luge Track, Lysgårdsbakken, Vikingskipet

**Null/broken record test: PASS — 0 null or broken records**
