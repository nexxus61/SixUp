# SixUp — Fame audit report (Phase 4B-3d)

- Generator: `scripts/audit_fame.py v1.0.0`; generated 2026-12-20T09:27:06Z; input from `scripts/enrich_fame.py v1.4.0` (2026-12-20T09:27:06Z).
- Mode: `pageviews+vital`; pageviews window: 2025-12..2026-11.
- `famePercentile = round(min(100, pageviews_percentile + vital_bonus) / 100, 4)`; overrides from `data/fame_overrides.json` last. The old value is the in-category **sitelinks** percentile.
- Flagged: |famePercentile − sitelinks percentile| ≥ 0.35 (35 points). A flagged item is a candidate for review, not an error: correct a wrong score with `data/fame_overrides.json` (`"Q…": 0-100` or `"category_id:item_id": 0-100`).
- Totals: 31 categories, 3517 items, **692 flagged**.

## Summary

| Category | Items | enwiki titles | Pageviews | Vital | Overrides | Flagged |
|---|---:|---:|---:|---:|---:|---:|
| albums-year | 111 | 111 | 111 | 22 | 0 | 24 |
| bands-formed | 120 | 120 | 120 | 89 | 0 | 27 |
| books-year | 120 | 120 | 120 | 107 | 0 | 33 |
| bridges-length | 100 | 100 | 100 | 32 | 0 | 16 |
| capitals-latitude | 120 | 120 | 120 | 120 | 0 | 10 |
| chemical-elements | 80 | 80 | 80 | 80 | 0 | 9 |
| companies-founded | 120 | 120 | 120 | 84 | 0 | 24 |
| countries-gdp-per-capita | 150 | 150 | 150 | 150 | 0 | 22 |
| countries-gdp | 150 | 150 | 150 | 150 | 0 | 22 |
| country-area | 130 | 130 | 130 | 130 | 0 | 18 |
| country-population | 130 | 130 | 130 | 130 | 0 | 18 |
| famous-people-born | 125 | 125 | 125 | 124 | 0 | 34 |
| football-clubs-founded | 120 | 120 | 120 | 11 | 0 | 18 |
| historical-events | 120 | 120 | 120 | 116 | 0 | 25 |
| inventions | 120 | 120 | 120 | 119 | 0 | 39 |
| islands-area | 120 | 120 | 120 | 102 | 0 | 16 |
| landmarks-built | 120 | 120 | 120 | 98 | 0 | 16 |
| landmarks-height | 120 | 120 | 120 | 67 | 0 | 10 |
| mountain-peaks | 130 | 130 | 130 | 76 | 0 | 15 |
| movies-box-office | 110 | 110 | 110 | 31 | 0 | 32 |
| movies-runtime | 120 | 120 | 120 | 43 | 0 | 37 |
| movies-year | 120 | 120 | 120 | 43 | 0 | 36 |
| olympic-host-cities | 31 | 31 | 31 | 2 | 0 | 3 |
| paintings-year | 105 | 105 | 105 | 53 | 0 | 18 |
| solar-system-bodies | 45 | 45 | 45 | 40 | 0 | 1 |
| stadiums-capacity | 110 | 110 | 110 | 8 | 0 | 29 |
| tv-series-debut | 120 | 120 | 120 | 51 | 0 | 32 |
| tv-series-episodes | 100 | 100 | 100 | 40 | 0 | 27 |
| universities-founded | 120 | 120 | 120 | 82 | 0 | 35 |
| video-games-year | 120 | 120 | 120 | 35 | 0 | 30 |
| websites-apps-launch | 110 | 110 | 110 | 39 | 0 | 16 |

## albums-year — Iconic Albums: Release Year

- Most known: Abbey Road (`Q173643`) 1.00; Thriller (`Q44320`) — enwiki “Thriller (album)” 1.00; Sgt. Pepper's Lonely Hearts Club Band (`Q169226`) 1.00
- Least known: Deadache (`Q240828`) 0.00; Calling Time (`Q13521109`) 0.01; Bass Generation (`Q791231`) 0.02

24 item(s) moved by 0.35 or more:

| Item | Sitelinks | Sitelinks pct | Pageviews median | Pageviews pct | Vital | Override | Fame | Δ |
|---|---:|---:|---:|---:|---|---:|---:|---:|
| Get Heavy (`Q486113`) | 49 | 0.80 | 388 | 2.7 | — | — | 0.03 | -0.77 |
| Deadache (`Q240828`) | 47 | 0.75 | 252 | 0.0 | — | — | 0.00 | -0.75 |
| The Arockalypse (`Q486387`) | 48 | 0.78 | 582 | 3.6 | — | — | 0.04 | -0.74 |
| The Rise and Fall of Ziggy Stardust and the Spiders from Mars (`Q682846`) | 37 | 0.14 | 29,944 | 75.5 | L5 (+5) | — | 0.80 | +0.67 |
| Blood Sugar Sex Magik (`Q329396`) | 36 | 0.07 | 26,244 | 70.9 | — | — | 0.71 | +0.64 |
| Hard Candy (`Q483778`) — enwiki “Hard Candy (Madonna album)” | 50 | 0.83 | 8,830 | 19.1 | — | — | 0.19 | -0.64 |
| In the Court of the Crimson King (`Q212799`) | 38 | 0.25 | 30,939 | 80.0 | L5 (+5) | — | 0.85 | +0.60 |
| Femme Fatale (`Q167554`) — enwiki “Femme Fatale (Britney Spears album)” | 49 | 0.80 | 9,561 | 20.9 | — | — | 0.21 | -0.59 |
| Back to Black (`Q156670`) | 35 | 0.02 | 22,186 | 59.1 | — | — | 0.59 | +0.57 |
| Are You Experienced (`Q640397`) | 35 | 0.02 | 17,611 | 46.4 | L5 (+5) | — | 0.51 | +0.50 |
| Born This Way (`Q164646`) — enwiki “Born This Way (album)” | 54 | 0.93 | 17,497 | 44.5 | — | — | 0.45 | -0.48 |
| The Slim Shady LP (`Q383459`) | 37 | 0.14 | 24,296 | 61.8 | — | — | 0.62 | +0.48 |
| Never Mind the Bollocks, Here's the Sex Pistols (`Q457275`) | 36 | 0.07 | 17,864 | 48.2 | L5 (+5) | — | 0.53 | +0.46 |
| Achtung Baby (`Q308801`) | 35 | 0.02 | 17,666 | 47.3 | — | — | 0.47 | +0.45 |
| Kid A (`Q220726`) | 38 | 0.25 | 25,332 | 68.2 | — | — | 0.68 | +0.43 |
| London Calling (`Q19003`) | 38 | 0.25 | 24,341 | 62.7 | L5 (+5) | — | 0.68 | +0.43 |
| In Rainbows (`Q223295`) | 38 | 0.25 | 24,628 | 66.4 | — | — | 0.66 | +0.41 |
| The Doors (`Q201949`) — enwiki “The Doors (album)” | 53 | 0.90 | 18,240 | 50.0 | — | — | 0.50 | -0.40 |
| B'Day (`Q193950`) | 46 | 0.71 | 13,576 | 31.8 | — | — | 0.32 | -0.40 |
| I Am… Sasha Fierce (`Q147006`) — enwiki “I Am... Sasha Fierce” | 49 | 0.80 | 15,076 | 40.9 | — | — | 0.41 | -0.39 |
| Innuendo (`Q210048`) — enwiki “Innuendo (album)” | 52 | 0.88 | 17,884 | 49.1 | — | — | 0.49 | -0.39 |
| Aphrodite (`Q206848`) — enwiki “Aphrodite (Kylie Minogue album)” | 40 | 0.45 | 3,229 | 7.3 | — | — | 0.07 | -0.38 |
| The Eminem Show (`Q155339`) | 38 | 0.25 | 23,918 | 60.9 | — | — | 0.61 | +0.36 |
| The Fame (`Q131182`) | 61 | 0.95 | 22,922 | 60.0 | — | — | 0.60 | -0.35 |

## bands-formed — Famous Bands: Year Formed

- Most known: The Beatles (`Q1299`) 1.00; BTS (`Q13580495`) 1.00; Fleetwood Mac (`Q106648`) 1.00
- Least known: Lordi (`Q23471`) 0.01; The Rasmus (`Q485679`) 0.02; Kara (`Q124459`) — enwiki “Kara (South Korean group)” 0.03

27 item(s) moved by 0.35 or more:

| Item | Sitelinks | Sitelinks pct | Pageviews median | Pageviews pct | Vital | Override | Fame | Δ |
|---|---:|---:|---:|---:|---|---:|---:|---:|
| Gorillaz (`Q189991`) | 59 | 0.02 | 149,528 | 93.3 | L5 (+5) | — | 0.98 | +0.96 |
| Lordi (`Q23471`) | 143 | 0.96 | 6,328 | 0.8 | — | — | 0.01 | -0.95 |
| Lynyrd Skynyrd (`Q158462`) | 62 | 0.19 | 145,506 | 90.8 | L5 (+5) | — | 0.96 | +0.77 |
| The Carpenters (`Q223495`) | 195 | 0.99 | 44,036 | 22.7 | L5 (+5) | — | 0.28 | -0.71 |
| Nightwish (`Q43510`) | 106 | 0.87 | 32,893 | 14.3 | L5 (+5) | — | 0.19 | -0.67 |
| Motörhead (`Q19697`) | 139 | 0.94 | 49,253 | 23.5 | L5 (+5) | — | 0.29 | -0.66 |
| 30 Seconds to Mars (`Q40585`) — enwiki “Thirty Seconds to Mars” | 95 | 0.82 | 37,920 | 17.6 | — | — | 0.18 | -0.65 |
| Creedence Clearwater Revival (`Q192463`) | 62 | 0.19 | 100,182 | 76.5 | L5 (+5) | — | 0.81 | +0.63 |
| The Smashing Pumpkins (`Q184217`) | 61 | 0.13 | 95,236 | 68.9 | L5 (+5) | — | 0.74 | +0.61 |
| Fleetwood Mac (`Q106648`) | 67 | 0.40 | 226,332 | 98.3 | L5 (+5) | — | 1.00 | +0.60 |
| Van Halen (`Q190155`) | 61 | 0.13 | 88,630 | 63.9 | L5 (+5) | — | 0.69 | +0.56 |
| Lacuna Coil (`Q46573`) | 75 | 0.58 | 10,958 | 3.4 | — | — | 0.03 | -0.55 |
| Def Leppard (`Q182890`) | 59 | 0.02 | 74,102 | 50.4 | L5 (+5) | — | 0.55 | +0.53 |
| Pussy Riot (`Q7551`) | 79 | 0.66 | 22,586 | 8.4 | L5 (+5) | — | 0.13 | -0.53 |
| The Doors (`Q45354`) | 187 | 0.97 | 65,880 | 40.3 | L5 (+5) | — | 0.45 | -0.52 |
| Foo Fighters (`Q483718`) | 66 | 0.35 | 108,549 | 80.7 | L5 (+5) | — | 0.86 | +0.50 |
| Alice in Chains (`Q484255`) | 66 | 0.35 | 104,276 | 79.0 | L5 (+5) | — | 0.84 | +0.49 |
| Modern Talking (`Q27417`) | 78 | 0.64 | 29,687 | 11.8 | L5 (+5) | — | 0.17 | -0.47 |
| Genesis (`Q151012`) — enwiki “Genesis (band)” | 67 | 0.40 | 103,016 | 78.2 | L5 (+5) | — | 0.83 | +0.44 |
| The Smiths (`Q180598`) | 61 | 0.13 | 75,556 | 51.3 | L5 (+5) | — | 0.56 | +0.44 |
| Bee Gees (`Q133405`) | 72 | 0.51 | 131,758 | 89.1 | L5 (+5) | — | 0.94 | +0.43 |
| Destiny's Child (`Q153056`) | 59 | 0.02 | 64,078 | 39.5 | L5 (+5) | — | 0.45 | +0.42 |
| Yes (`Q184386`) — enwiki “Yes (band)” | 63 | 0.24 | 81,633 | 58.8 | L5 (+5) | — | 0.64 | +0.40 |
| Måneskin (`Q56884561`) | 76 | 0.61 | 43,839 | 21.9 | — | — | 0.22 | -0.39 |
| Deftones (`Q485039`) | 62 | 0.19 | 79,622 | 56.3 | — | — | 0.56 | +0.37 |
| Boney M. (`Q156298`) | 64 | 0.29 | 83,586 | 60.5 | L5 (+5) | — | 0.66 | +0.37 |
| Paramore (`Q473466`) | 143 | 0.96 | 79,094 | 54.6 | L5 (+5) | — | 0.60 | -0.37 |

## books-year — Famous Books: First Published

- Most known: Wuthering Heights (`Q202975`) 1.00; The Count of Monte Cristo (`Q191838`) 1.00; Nineteen Eighty-Four (`Q208460`) 1.00
- Least known: Twilight (`Q189378`) — enwiki “Twilight (Meyer novel)” 0.02; The Two Towers (`Q332388`) 0.03; Père Goriot (`Q240617`) 0.05

33 item(s) moved by 0.35 or more:

| Item | Sitelinks | Sitelinks pct | Pageviews median | Pageviews pct | Vital | Override | Fame | Δ |
|---|---:|---:|---:|---:|---|---:|---:|---:|
| Lord of the Flies (`Q271764`) | 62 | 0.16 | 87,537 | 91.6 | L5 (+5) | — | 0.97 | +0.80 |
| Of Mice and Men (`Q457977`) | 59 | 0.05 | 65,498 | 78.2 | L5 (+5) | — | 0.83 | +0.79 |
| Heart of Darkness (`Q129778`) | 58 | 0.01 | 53,898 | 68.9 | L4 (+10) | — | 0.79 | +0.78 |
| Harry Potter and the Chamber of Secrets (`Q47209`) | 98 | 0.84 | 15,941 | 13.4 | — | — | 0.13 | -0.71 |
| Harry Potter and the Prisoner of Azkaban (`Q47598`) | 93 | 0.81 | 14,772 | 10.9 | — | — | 0.11 | -0.70 |
| Kalevala (`Q130924`) | 99 | 0.86 | 15,064 | 11.8 | L5 (+5) | — | 0.17 | -0.69 |
| Strange Case of Dr Jekyll and Mr Hyde (`Q217352`) | 60 | 0.08 | 54,750 | 70.6 | L5 (+5) | — | 0.76 | +0.68 |
| To Kill a Mockingbird (`Q212340`) | 68 | 0.35 | 87,042 | 90.8 | L4 (+10) | — | 1.00 | +0.65 |
| Harry Potter and the Order of the Phoenix (`Q80817`) | 93 | 0.81 | 18,404 | 20.2 | — | — | 0.20 | -0.61 |
| Harry Potter and the Goblet of Fire (`Q46751`) | 91 | 0.77 | 17,415 | 16.8 | — | — | 0.17 | -0.60 |
| Harry Potter and the Half-Blood Prince (`Q46887`) | 91 | 0.77 | 18,408 | 21.0 | — | — | 0.21 | -0.56 |
| The Grapes of Wrath (`Q215983`) | 65 | 0.25 | 54,381 | 69.8 | L4 (+10) | — | 0.80 | +0.55 |
| The Little Mermaid (`Q11859`) | 107 | 0.92 | 27,114 | 33.6 | L5 (+5) | — | 0.39 | -0.53 |
| Fahrenheit 451 (`Q202009`) | 67 | 0.32 | 67,998 | 79.8 | L5 (+5) | — | 0.85 | +0.52 |
| Dream of the Red Chamber (`Q8265`) | 117 | 0.94 | 26,118 | 32.8 | L4 (+10) | — | 0.43 | -0.51 |
| Jane Eyre (`Q182961`) | 70 | 0.40 | 65,793 | 79.0 | L4 (+10) | — | 0.89 | +0.49 |
| Brave New World (`Q191949`) | 74 | 0.47 | 76,374 | 85.7 | L4 (+10) | — | 0.96 | +0.49 |
| A Game of Thrones (`Q1751870`) | 62 | 0.16 | 51,222 | 64.7 | — | — | 0.65 | +0.48 |
| Dune (`Q190192`) — enwiki “Dune (novel)” | 77 | 0.52 | 101,236 | 95.8 | L4 (+10) | — | 1.00 | +0.48 |
| Lolita (`Q127149`) | 77 | 0.52 | 96,892 | 94.1 | L4 (+10) | — | 1.00 | +0.48 |
| The Communist Manifesto (`Q40591`) | 144 | 0.98 | 29,865 | 40.3 | L4 (+10) | — | 0.50 | -0.48 |
| Dracula (`Q41542`) | 77 | 0.52 | 83,894 | 89.1 | L4 (+10) | — | 0.99 | +0.47 |
| Paradise Lost (`Q28754`) | 74 | 0.47 | 72,714 | 84.0 | L4 (+10) | — | 0.94 | +0.47 |
| The War of the Worlds (`Q213019`) | 65 | 0.25 | 42,000 | 59.7 | L4 (+10) | — | 0.70 | +0.45 |
| The Count of Monte Cristo (`Q191838`) | 79 | 0.56 | 153,119 | 99.2 | L5 (+5) | — | 1.00 | +0.44 |
| On the Origin of Species (`Q20124`) | 86 | 0.71 | 18,263 | 19.3 | L4 (+10) | — | 0.29 | -0.42 |
| The Kite Runner (`Q637839`) | 61 | 0.12 | 35,060 | 48.7 | L5 (+5) | — | 0.54 | +0.42 |
| A Tale of Two Cities (`Q308918`) | 67 | 0.32 | 53,580 | 68.1 | L5 (+5) | — | 0.73 | +0.41 |
| Siddhartha (`Q457289`) — enwiki “Siddhartha (novel)” | 60 | 0.08 | 31,634 | 43.7 | L5 (+5) | — | 0.49 | +0.41 |
| Philosophiæ Naturalis Principia Mathematica (`Q205921`) | 80 | 0.60 | 14,319 | 10.1 | L4 (+10) | — | 0.20 | -0.40 |
| Wuthering Heights (`Q202975`) | 80 | 0.60 | 221,510 | 100.0 | L4 (+10) | — | 1.00 | +0.40 |
| The Adventures of Pinocchio (`Q8065468`) | 84 | 0.66 | 20,044 | 21.9 | L5 (+5) | — | 0.27 | -0.39 |
| Snow White (`Q11831`) | 97 | 0.83 | 29,273 | 39.5 | L5 (+5) | — | 0.45 | -0.38 |

## bridges-length — Famous Bridges: Total Length

- Most known: Golden Gate Bridge (`Q44440`) 1.00; Brooklyn Bridge (`Q125006`) 1.00; London Bridge (`Q130206`) 1.00
- Least known: Gamla bron (`Q3603782`) 0.00; Europabrücke (`Q520543`) — enwiki “Europa Bridge” 0.01; Öland Bridge (`Q296799`) — enwiki “Öland bridge” 0.02

16 item(s) moved by 0.35 or more:

| Item | Sitelinks | Sitelinks pct | Pageviews median | Pageviews pct | Vital | Override | Fame | Δ |
|---|---:|---:|---:|---:|---|---:|---:|---:|
| Chenab Bridge (`Q4855911`) — enwiki “Chenab Rail Bridge” | 25 | 0.03 | 8,972 | 82.8 | — | — | 0.83 | +0.80 |
| Golden Bridge (`Q55954790`) — enwiki “Golden Bridge (Vietnam)” | 25 | 0.03 | 8,198 | 81.8 | — | — | 0.82 | +0.79 |
| Mackinac Bridge (`Q12568`) | 28 | 0.28 | 14,073 | 89.9 | L5 (+5) | — | 0.95 | +0.67 |
| Clifton Suspension Bridge (`Q162170`) | 27 | 0.19 | 9,290 | 83.8 | — | — | 0.84 | +0.65 |
| Huajiang Canyon Bridge (`Q117857889`) | 29 | 0.35 | 14,330 | 90.9 | — | — | 0.91 | +0.56 |
| Öland Bridge (`Q296799`) — enwiki “Öland bridge” | 34 | 0.56 | 240 | 2.0 | — | — | 0.02 | -0.54 |
| Hammersmith Bridge (`Q1573860`) | 25 | 0.03 | 3,212 | 56.6 | — | — | 0.57 | +0.54 |
| Danube Bridge (`Q203004`) | 35 | 0.61 | 634 | 10.1 | — | — | 0.10 | -0.51 |
| Forth Road Bridge (`Q933000`) | 27 | 0.19 | 3,880 | 61.6 | — | — | 0.62 | +0.42 |
| Severn Bridge (`Q1850537`) | 28 | 0.28 | 5,281 | 70.7 | — | — | 0.71 | +0.42 |
| Gamla bron (`Q3603782`) | 30 | 0.40 | 26 | 0.0 | — | — | 0.00 | -0.40 |
| Mehmed Paša Sokolović Bridge (`Q210055`) | 52 | 0.87 | 2,132 | 43.4 | L5 (+5) | — | 0.48 | -0.39 |
| Southwark Bridge (`Q1324578`) | 33 | 0.53 | 788 | 15.2 | — | — | 0.15 | -0.38 |
| Confederation Bridge (`Q865076`) | 32 | 0.49 | 8,072 | 80.8 | L5 (+5) | — | 0.86 | +0.36 |
| Bridge of the Slovak National Uprising (`Q837291`) — enwiki “Most SNP” | 36 | 0.65 | 1,258 | 29.3 | — | — | 0.29 | -0.36 |
| pont de l'Alma (`Q1621256`) — enwiki “Pont de l'Alma” | 30 | 0.40 | 6,697 | 75.8 | — | — | 0.76 | +0.35 |

## capitals-latitude — Capital Latitude

- Most known: Singapore (`SGP`) 1.00; London (`GBR`) 1.00; Washington, D.C. (`USA`) 1.00
- Least known: Andorra la Vella (`AND`) 0.05; Vaduz (`LIE`) 0.08; Thimphu (`BTN`) 0.08

10 item(s) moved by 0.35 or more:

| Item | Sitelinks | Sitelinks pct | Pageviews median | Pageviews pct | Vital | Override | Fame | Δ |
|---|---:|---:|---:|---:|---|---:|---:|---:|
| Abu Dhabi (`ARE`) | 189 | 0.25 | 56,492 | 74.8 | L4 (+10) | — | 0.85 | +0.60 |
| Tirana (`ALB`) | 280 | 0.86 | 26,168 | 28.6 | L5 (+5) | — | 0.34 | -0.52 |
| Riyadh (`SAU`) | 197 | 0.34 | 57,109 | 75.6 | L4 (+10) | — | 0.86 | +0.52 |
| Ulan Bator (`MNG`) — enwiki “Ulaanbaatar” | 191 | 0.27 | 48,182 | 63.9 | L4 (+10) | — | 0.74 | +0.47 |
| Brussels (`BEL`) — enwiki “City of Brussels” | 241 | 0.69 | 23,768 | 19.3 | L5 (+5) | — | 0.24 | -0.45 |
| Kuala Lumpur (`MYS`) | 214 | 0.48 | 65,174 | 79.8 | L4 (+10) | — | 0.90 | +0.42 |
| Mogadishu (`SOM`) | 172 | 0.07 | 33,612 | 37.8 | L4 (+10) | — | 0.48 | +0.41 |
| Addis Ababa (`ETH`) | 200 | 0.37 | 49,058 | 65.5 | L4 (+10) | — | 0.76 | +0.39 |
| Wellington (`NZL`) | 187 | 0.21 | 41,561 | 53.8 | L5 (+5) | — | 0.59 | +0.38 |
| Manila (`PHL`) | 210 | 0.45 | 53,522 | 71.4 | L4 (+10) | — | 0.81 | +0.36 |

## chemical-elements — Chemical Elements (Atomic Number)

- Most known: Gold (`Q897`) 1.00; Aluminum (`Q663`) — enwiki “Aluminium” 1.00; Mercury (`Q925`) — enwiki “Mercury (element)” 1.00
- Least known: Europium (`Q1396`) 0.10; Actinium (`Q1121`) 0.11; Lanthanum (`Q1801`) 0.13

9 item(s) moved by 0.35 or more:

| Item | Sitelinks | Sitelinks pct | Pageviews median | Pageviews pct | Vital | Override | Fame | Δ |
|---|---:|---:|---:|---:|---|---:|---:|---:|
| Tungsten (`Q743`) | 151 | 0.30 | 45,762 | 93.7 | L4 (+10) | — | 1.00 | +0.70 |
| Antimony (`Q1099`) | 153 | 0.35 | 34,000 | 81.0 | L4 (+10) | — | 0.91 | +0.56 |
| Bismuth (`Q942`) | 152 | 0.32 | 27,718 | 69.6 | L4 (+10) | — | 0.80 | +0.48 |
| Plutonium (`Q1102`) | 150 | 0.27 | 25,992 | 64.6 | L4 (+10) | — | 0.75 | +0.47 |
| Palladium (`Q1089`) | 149 | 0.24 | 22,964 | 55.7 | L4 (+10) | — | 0.66 | +0.42 |
| Xenon (`Q1106`) | 153 | 0.35 | 27,040 | 65.8 | L4 (+10) | — | 0.76 | +0.40 |
| Platinum (`Q880`) | 162 | 0.56 | 35,110 | 83.5 | L4 (+10) | — | 0.94 | +0.38 |
| Osmium (`Q751`) | 148 | 0.22 | 22,374 | 49.4 | L4 (+10) | — | 0.59 | +0.37 |
| Iridium (`Q877`) | 150 | 0.27 | 22,832 | 54.4 | L4 (+10) | — | 0.64 | +0.37 |

## companies-founded — Famous Companies: Year Founded

- Most known: Google (`Q95`) 1.00; Yandex (`Q5281`) 1.00; Nvidia (`Q182477`) 1.00
- Least known: GMM Grammy (`Q4923294`) 0.00; Baku Metro (`Q213271`) 0.01; TV Azteca (`Q1281055`) 0.02

24 item(s) moved by 0.35 or more:

| Item | Sitelinks | Sitelinks pct | Pageviews median | Pageviews pct | Vital | Override | Fame | Δ |
|---|---:|---:|---:|---:|---|---:|---:|---:|
| Baskin-Robbins (`Q584601`) | 116 | 0.91 | 16,083 | 10.1 | — | — | 0.10 | -0.81 |
| Grupo Televisa (`Q47099`) — enwiki “Televisa” | 105 | 0.84 | 8,395 | 4.2 | — | — | 0.04 | -0.80 |
| Guinness (`Q194297`) | 63 | 0.01 | 46,796 | 62.2 | L5 (+5) | — | 0.67 | +0.66 |
| PepsiCo (`Q334800`) | 66 | 0.11 | 55,365 | 69.8 | L5 (+5) | — | 0.75 | +0.64 |
| TV Azteca (`Q1281055`) | 85 | 0.65 | 2,928 | 1.7 | — | — | 0.02 | -0.63 |
| Unilever (`Q157062`) | 65 | 0.08 | 46,934 | 63.0 | L5 (+5) | — | 0.68 | +0.60 |
| Yamaha Motor Company (`Q158888`) | 94 | 0.79 | 19,847 | 15.1 | L5 (+5) | — | 0.20 | -0.58 |
| Yandex (`Q5281`) | 74 | 0.42 | 181,612 | 99.2 | L5 (+5) | — | 1.00 | +0.58 |
| Procter & Gamble (`Q212405`) | 63 | 0.01 | 40,352 | 51.3 | L5 (+5) | — | 0.56 | +0.55 |
| BP (`Q152057`) | 66 | 0.11 | 45,450 | 59.7 | L5 (+5) | — | 0.65 | +0.54 |
| Baku Metro (`Q213271`) | 78 | 0.53 | 2,822 | 0.8 | — | — | 0.01 | -0.52 |
| Volkswagen Group (`Q156578`) | 69 | 0.24 | 61,402 | 74.0 | — | — | 0.74 | +0.50 |
| Lockheed Martin (`Q7240`) | 70 | 0.27 | 57,238 | 71.4 | L5 (+5) | — | 0.76 | +0.50 |
| Alphabet Inc. (`Q20800404`) | 76 | 0.48 | 96,174 | 89.1 | L5 (+5) | — | 0.94 | +0.46 |
| SAP (`Q552581`) | 64 | 0.05 | 38,350 | 46.2 | L5 (+5) | — | 0.51 | +0.46 |
| Universal Music Group (`Q38903`) | 65 | 0.08 | 39,181 | 47.9 | L5 (+5) | — | 0.53 | +0.45 |
| Delta Air Lines (`Q188920`) | 75 | 0.45 | 74,798 | 83.2 | L5 (+5) | — | 0.88 | +0.44 |
| Fiat (`Q27597`) | 88 | 0.70 | 25,396 | 21.9 | L5 (+5) | — | 0.27 | -0.43 |
| Gazprom (`Q102673`) | 78 | 0.53 | 12,572 | 8.4 | L5 (+5) | — | 0.13 | -0.40 |
| Huawei (`Q160120`) | 96 | 0.80 | 32,488 | 37.0 | L5 (+5) | — | 0.42 | -0.38 |
| Ryanair (`Q170614`) | 75 | 0.45 | 65,112 | 76.5 | L5 (+5) | — | 0.81 | +0.37 |
| Oracle Corporation (`Q19900`) | 79 | 0.57 | 88,669 | 88.2 | L5 (+5) | — | 0.93 | +0.36 |
| United Airlines (`Q174769`) | 79 | 0.57 | 86,322 | 87.4 | L5 (+5) | — | 0.92 | +0.35 |
| Electronic Arts (`Q173941`) | 71 | 0.31 | 46,668 | 61.3 | L5 (+5) | — | 0.66 | +0.35 |

## countries-gdp-per-capita — Countries: GDP per Capita

- Most known: USA (`USA`) — enwiki “United States” 1.00; UK (`GBR`) — enwiki “United Kingdom” 1.00; India (`IND`) 1.00
- Least known: Togo (`TGO`) 0.10; Malawi (`MWI`) 0.11; Guinea (`GIN`) 0.11

22 item(s) moved by 0.35 or more:

| Item | Sitelinks | Sitelinks pct | Pageviews median | Pageviews pct | Vital | Override | Fame | Δ |
|---|---:|---:|---:|---:|---|---:|---:|---:|
| Mauritius (`MUS`) | 285 | 0.05 | 201,246 | 78.5 | L4 (+10) | — | 0.89 | +0.83 |
| United Arab Emirates (`ARE`) | 319 | 0.35 | 264,876 | 89.3 | L4 (+10) | — | 0.99 | +0.64 |
| Myanmar (`MMR`) | 318 | 0.34 | 187,812 | 73.8 | L3 (+20) | — | 0.94 | +0.60 |
| Guyana (`GUY`) | 287 | 0.06 | 152,815 | 55.0 | L4 (+10) | — | 0.65 | +0.59 |
| Sri Lanka (`LKA`) | 311 | 0.26 | 187,809 | 73.2 | L4 (+10) | — | 0.83 | +0.57 |
| Oman (`OMN`) | 298 | 0.12 | 154,242 | 59.1 | L4 (+10) | — | 0.69 | +0.57 |
| Maldives (`MDV`) | 290 | 0.08 | 147,684 | 50.3 | L4 (+10) | — | 0.60 | +0.52 |
| Singapore (`SGP`) | 333 | 0.49 | 325,819 | 93.3 | L3 (+20) | — | 1.00 | +0.51 |
| Dominican Republic (`DOM`) | 282 | 0.02 | 125,203 | 40.3 | L4 (+10) | — | 0.50 | +0.48 |
| Uzbekistan (`UZB`) | 310 | 0.26 | 163,414 | 63.1 | L4 (+10) | — | 0.73 | +0.48 |
| Philippines (`PHL`) | 335 | 0.53 | 260,814 | 88.6 | L3 (+20) | — | 1.00 | +0.47 |
| Qatar (`QAT`) | 291 | 0.09 | 135,768 | 44.3 | L4 (+10) | — | 0.54 | +0.46 |
| Chile (`CHL`) | 384 | 0.85 | 116,912 | 32.2 | L4 (+10) | — | 0.42 | -0.42 |
| Cyprus (`CYP`) | 327 | 0.45 | 189,464 | 75.2 | L4 (+10) | — | 0.85 | +0.41 |
| Bangladesh (`BGD`) | 349 | 0.60 | 215,256 | 81.9 | L3 (+20) | — | 1.00 | +0.40 |
| Malaysia (`MYS`) | 343 | 0.57 | 197,700 | 76.5 | L3 (+20) | — | 0.97 | +0.39 |
| Haiti (`HTI`) | 294 | 0.10 | 121,302 | 36.9 | L4 (+10) | — | 0.47 | +0.37 |
| Malta (`MLT`) | 326 | 0.43 | 182,212 | 69.8 | L4 (+10) | — | 0.80 | +0.37 |
| Papua New Guinea (`PNG`) | 289 | 0.07 | 118,700 | 33.6 | L4 (+10) | — | 0.44 | +0.37 |
| Bahamas (`BHS`) — enwiki “The Bahamas” | 281 | 0.01 | 106,614 | 27.5 | L4 (+10) | — | 0.38 | +0.36 |
| Morocco (`MAR`) | 335 | 0.53 | 179,596 | 69.1 | L3 (+20) | — | 0.89 | +0.36 |
| Saudi Arabia (`SAU`) | 351 | 0.64 | 246,264 | 85.9 | L3 (+20) | — | 1.00 | +0.36 |

## countries-gdp — Countries: Total GDP

- Most known: USA (`USA`) — enwiki “United States” 1.00; UK (`GBR`) — enwiki “United Kingdom” 1.00; India (`IND`) 1.00
- Least known: Togo (`TGO`) 0.10; Malawi (`MWI`) 0.11; Guinea (`GIN`) 0.11

22 item(s) moved by 0.35 or more:

| Item | Sitelinks | Sitelinks pct | Pageviews median | Pageviews pct | Vital | Override | Fame | Δ |
|---|---:|---:|---:|---:|---|---:|---:|---:|
| Mauritius (`MUS`) | 285 | 0.05 | 201,246 | 78.5 | L4 (+10) | — | 0.89 | +0.83 |
| United Arab Emirates (`ARE`) | 319 | 0.35 | 264,876 | 89.3 | L4 (+10) | — | 0.99 | +0.65 |
| Myanmar (`MMR`) | 318 | 0.33 | 187,812 | 73.2 | L3 (+20) | — | 0.93 | +0.60 |
| Guyana (`GUY`) | 287 | 0.06 | 152,815 | 54.4 | L4 (+10) | — | 0.64 | +0.58 |
| Oman (`OMN`) | 298 | 0.11 | 154,242 | 58.4 | L4 (+10) | — | 0.68 | +0.58 |
| Sri Lanka (`LKA`) | 311 | 0.25 | 187,809 | 72.5 | L4 (+10) | — | 0.82 | +0.58 |
| Singapore (`SGP`) | 333 | 0.49 | 325,819 | 93.3 | L3 (+20) | — | 1.00 | +0.51 |
| Monaco (`MCO`) | 321 | 0.37 | 192,274 | 75.2 | L4 (+10) | — | 0.85 | +0.48 |
| Uzbekistan (`UZB`) | 310 | 0.24 | 163,414 | 62.4 | L4 (+10) | — | 0.72 | +0.48 |
| Dominican Republic (`DOM`) | 282 | 0.02 | 125,203 | 39.6 | L4 (+10) | — | 0.50 | +0.48 |
| Philippines (`PHL`) | 335 | 0.53 | 260,814 | 88.6 | L3 (+20) | — | 1.00 | +0.47 |
| Qatar (`QAT`) | 291 | 0.08 | 135,768 | 43.6 | L4 (+10) | — | 0.54 | +0.46 |
| Chile (`CHL`) | 384 | 0.85 | 116,912 | 31.5 | L4 (+10) | — | 0.42 | -0.43 |
| Bangladesh (`BGD`) | 349 | 0.60 | 215,256 | 81.9 | L3 (+20) | — | 1.00 | +0.40 |
| Cyprus (`CYP`) | 327 | 0.45 | 189,464 | 74.5 | L4 (+10) | — | 0.84 | +0.40 |
| Malaysia (`MYS`) | 343 | 0.57 | 197,700 | 76.5 | L3 (+20) | — | 0.97 | +0.39 |
| Haiti (`HTI`) | 294 | 0.09 | 121,302 | 36.2 | L4 (+10) | — | 0.46 | +0.38 |
| Malta (`MLT`) | 326 | 0.43 | 182,212 | 69.1 | L4 (+10) | — | 0.79 | +0.37 |
| Saudi Arabia (`SAU`) | 351 | 0.64 | 246,264 | 85.9 | L3 (+20) | — | 1.00 | +0.36 |
| Papua New Guinea (`PNG`) | 289 | 0.07 | 118,700 | 32.9 | L4 (+10) | — | 0.43 | +0.36 |
| Bahamas (`BHS`) — enwiki “The Bahamas” | 281 | 0.01 | 106,614 | 26.9 | L4 (+10) | — | 0.37 | +0.36 |
| Morocco (`MAR`) | 335 | 0.53 | 179,596 | 68.5 | L3 (+20) | — | 0.88 | +0.35 |

## country-area — Country Area

- Most known: United States (`USA`) 1.00; United Kingdom (`GBR`) 1.00; India (`IND`) 1.00
- Least known: Zambia (`ZMB`) 0.10; Burundi (`BDI`) 0.11; Chad (`TCD`) 0.12

18 item(s) moved by 0.35 or more:

| Item | Sitelinks | Sitelinks pct | Pageviews median | Pageviews pct | Vital | Override | Fame | Δ |
|---|---:|---:|---:|---:|---|---:|---:|---:|
| North Korea (`PRK`) | 314 | 0.17 | 219,118 | 80.6 | L4 (+10) | — | 0.91 | +0.74 |
| United Arab Emirates (`ARE`) | 319 | 0.24 | 264,876 | 87.6 | L4 (+10) | — | 0.98 | +0.74 |
| Myanmar (`MMR`) | 318 | 0.22 | 187,812 | 70.5 | L3 (+20) | — | 0.91 | +0.69 |
| Sri Lanka (`LKA`) | 311 | 0.12 | 187,809 | 69.8 | L4 (+10) | — | 0.80 | +0.68 |
| Singapore (`SGP`) | 333 | 0.41 | 325,819 | 92.2 | L3 (+20) | — | 1.00 | +0.59 |
| Uzbekistan (`UZB`) | 310 | 0.11 | 163,414 | 58.1 | L4 (+10) | — | 0.68 | +0.57 |
| Philippines (`PHL`) | 335 | 0.46 | 260,814 | 86.8 | L3 (+20) | — | 1.00 | +0.54 |
| Cyprus (`CYP`) | 327 | 0.35 | 189,464 | 72.1 | L4 (+10) | — | 0.82 | +0.47 |
| Chile (`CHL`) | 384 | 0.82 | 116,912 | 26.4 | L4 (+10) | — | 0.36 | -0.46 |
| Bangladesh (`BGD`) | 349 | 0.55 | 215,256 | 79.1 | L3 (+20) | — | 0.99 | +0.44 |
| Malta (`MLT`) | 326 | 0.33 | 182,212 | 65.9 | L4 (+10) | — | 0.76 | +0.43 |
| Malaysia (`MYS`) | 343 | 0.51 | 197,700 | 73.6 | L3 (+20) | — | 0.94 | +0.42 |
| Saudi Arabia (`SAU`) | 351 | 0.59 | 246,264 | 83.7 | L3 (+20) | — | 1.00 | +0.41 |
| Morocco (`MAR`) | 335 | 0.46 | 179,596 | 65.1 | L3 (+20) | — | 0.85 | +0.39 |
| Cuba (`CUB`) | 312 | 0.14 | 140,210 | 41.1 | L4 (+10) | — | 0.51 | +0.38 |
| Burkina Faso (`BFA`) | 309 | 0.09 | 134,812 | 36.4 | L4 (+10) | — | 0.46 | +0.38 |
| Finland (`FIN`) | 402 | 0.93 | 149,524 | 45.7 | L4 (+10) | — | 0.56 | -0.37 |
| DR Congo (`COD`) — enwiki “Democratic Republic of the Congo” | 335 | 0.46 | 172,519 | 62.0 | L3 (+20) | — | 0.82 | +0.36 |

## country-population — Country Population

- Most known: United States (`USA`) 1.00; United Kingdom (`GBR`) 1.00; India (`IND`) 1.00
- Least known: Zambia (`ZMB`) 0.10; Burundi (`BDI`) 0.11; Chad (`TCD`) 0.12

18 item(s) moved by 0.35 or more:

| Item | Sitelinks | Sitelinks pct | Pageviews median | Pageviews pct | Vital | Override | Fame | Δ |
|---|---:|---:|---:|---:|---|---:|---:|---:|
| North Korea (`PRK`) | 314 | 0.17 | 219,118 | 80.6 | L4 (+10) | — | 0.91 | +0.74 |
| United Arab Emirates (`ARE`) | 319 | 0.24 | 264,876 | 87.6 | L4 (+10) | — | 0.98 | +0.74 |
| Myanmar (`MMR`) | 318 | 0.22 | 187,812 | 70.5 | L3 (+20) | — | 0.91 | +0.69 |
| Sri Lanka (`LKA`) | 311 | 0.12 | 187,809 | 69.8 | L4 (+10) | — | 0.80 | +0.68 |
| Singapore (`SGP`) | 333 | 0.41 | 325,819 | 92.2 | L3 (+20) | — | 1.00 | +0.59 |
| Uzbekistan (`UZB`) | 310 | 0.11 | 163,414 | 58.1 | L4 (+10) | — | 0.68 | +0.57 |
| Philippines (`PHL`) | 335 | 0.46 | 260,814 | 86.8 | L3 (+20) | — | 1.00 | +0.54 |
| Cyprus (`CYP`) | 327 | 0.35 | 189,464 | 72.1 | L4 (+10) | — | 0.82 | +0.47 |
| Chile (`CHL`) | 384 | 0.82 | 116,912 | 26.4 | L4 (+10) | — | 0.36 | -0.46 |
| Bangladesh (`BGD`) | 349 | 0.55 | 215,256 | 79.1 | L3 (+20) | — | 0.99 | +0.44 |
| Malta (`MLT`) | 326 | 0.33 | 182,212 | 65.9 | L4 (+10) | — | 0.76 | +0.43 |
| Malaysia (`MYS`) | 343 | 0.51 | 197,700 | 73.6 | L3 (+20) | — | 0.94 | +0.42 |
| Saudi Arabia (`SAU`) | 351 | 0.59 | 246,264 | 83.7 | L3 (+20) | — | 1.00 | +0.41 |
| Morocco (`MAR`) | 335 | 0.46 | 179,596 | 65.1 | L3 (+20) | — | 0.85 | +0.39 |
| Cuba (`CUB`) | 312 | 0.14 | 140,210 | 41.1 | L4 (+10) | — | 0.51 | +0.38 |
| Burkina Faso (`BFA`) | 309 | 0.09 | 134,812 | 36.4 | L4 (+10) | — | 0.46 | +0.38 |
| Finland (`FIN`) | 402 | 0.93 | 149,524 | 45.7 | L4 (+10) | — | 0.56 | -0.37 |
| DR Congo (`COD`) — enwiki “Democratic Republic of the Congo” | 335 | 0.46 | 172,519 | 62.0 | L3 (+20) | — | 0.82 | +0.36 |

## famous-people-born — Famous People: Birth Year

- Most known: Michael Jackson (`Q2831`) 1.00; Cristiano Ronaldo (`Q11571`) 1.00; Elon Musk (`Q317521`) 1.00
- Least known: Basshunter (`Q383541`) 0.01; Matsuo Bashō (`Q5676`) 0.10; Friedrich Schiller (`Q22670`) 0.12

34 item(s) moved by 0.35 or more:

| Item | Sitelinks | Sitelinks pct | Pageviews median | Pageviews pct | Vital | Override | Fame | Δ |
|---|---:|---:|---:|---:|---|---:|---:|---:|
| Taylor Swift (`Q26876`) | 183 | 0.06 | 409,704 | 96.0 | L4 (+10) | — | 1.00 | +0.94 |
| Justin Bieber (`Q34086`) | 181 | 0.02 | 201,930 | 84.7 | L5 (+5) | — | 0.90 | +0.88 |
| Muhammad Ali (`Q36107`) | 185 | 0.11 | 260,964 | 88.7 | L4 (+10) | — | 0.99 | +0.88 |
| Bob Dylan (`Q392`) | 186 | 0.13 | 315,376 | 92.7 | L4 (+10) | — | 1.00 | +0.87 |
| John Lennon (`Q1203`) | 186 | 0.13 | 279,720 | 89.5 | L4 (+10) | — | 1.00 | +0.86 |
| J. K. Rowling (`Q34660`) | 184 | 0.08 | 183,390 | 82.3 | L5 (+5) | — | 0.87 | +0.79 |
| Andy Warhol (`Q5603`) | 181 | 0.02 | 136,284 | 67.7 | L4 (+10) | — | 0.78 | +0.76 |
| Alan Turing (`Q7251`) | 193 | 0.27 | 175,086 | 79.8 | L3 (+20) | — | 1.00 | +0.72 |
| Madonna (`Q1744`) | 195 | 0.31 | 376,374 | 95.2 | L4 (+10) | — | 1.00 | +0.69 |
| Louis Armstrong (`Q1779`) | 181 | 0.02 | 73,690 | 49.2 | L3 (+20) | — | 0.69 | +0.68 |
| Pelé (`Q12897`) | 185 | 0.11 | 125,368 | 64.5 | L4 (+10) | — | 0.75 | +0.64 |
| Basshunter (`Q383541`) | 221 | 0.61 | 11,578 | 0.8 | — | — | 0.01 | -0.60 |
| Elon Musk (`Q317521`) | 204 | 0.42 | 689,960 | 98.4 | L4 (+10) | — | 1.00 | +0.58 |
| Lady Gaga (`Q19848`) | 199 | 0.35 | 253,294 | 87.9 | L5 (+5) | — | 0.93 | +0.57 |
| Stephen Hawking (`Q17714`) | 204 | 0.42 | 216,702 | 86.3 | L4 (+10) | — | 0.96 | +0.54 |
| Molière (`Q687`) | 227 | 0.65 | 15,506 | 2.4 | L4 (+10) | — | 0.12 | -0.53 |
| Alfred Hitchcock (`Q7374`) | 190 | 0.22 | 110,990 | 62.1 | L4 (+10) | — | 0.72 | +0.50 |
| J. R. R. Tolkien (`Q892`) | 206 | 0.46 | 206,622 | 85.5 | L4 (+10) | — | 0.95 | +0.50 |
| Jimmy Wales (`Q181`) | 242 | 0.71 | 35,704 | 16.1 | L5 (+5) | — | 0.21 | -0.50 |
| Johann Wolfgang von Goethe (`Q5879`) | 281 | 0.95 | 56,410 | 35.5 | L4 (+10) | — | 0.45 | -0.49 |
| Miguel de Cervantes (`Q5682`) | 251 | 0.78 | 31,328 | 11.3 | L3 (+20) | — | 0.31 | -0.47 |
| Frida Kahlo (`Q5588`) | 201 | 0.38 | 157,586 | 74.2 | L4 (+10) | — | 0.84 | +0.46 |
| Cristiano Ronaldo (`Q11571`) | 215 | 0.55 | 769,853 | 99.2 | L4 (+10) | — | 1.00 | +0.45 |
| Agatha Christie (`Q35064`) | 200 | 0.37 | 145,602 | 71.8 | L4 (+10) | — | 0.82 | +0.45 |
| Alexander Pushkin (`Q7200`) | 245 | 0.74 | 42,104 | 21.0 | L4 (+10) | — | 0.31 | -0.43 |
| Elvis Presley (`Q303`) | 216 | 0.57 | 422,296 | 96.8 | L4 (+10) | — | 1.00 | +0.43 |
| Arthur Conan Doyle (`Q35610`) | 185 | 0.11 | 63,288 | 43.5 | L4 (+10) | — | 0.54 | +0.43 |
| Victor Hugo (`Q535`) | 269 | 0.91 | 60,960 | 41.1 | L4 (+10) | — | 0.51 | -0.40 |
| Ernest Hemingway (`Q23434`) | 210 | 0.52 | 182,608 | 81.5 | L4 (+10) | — | 0.91 | +0.40 |
| Noam Chomsky (`Q9049`) | 191 | 0.25 | 85,396 | 52.4 | L4 (+10) | — | 0.62 | +0.38 |
| Rudyard Kipling (`Q34743`) | 190 | 0.22 | 69,742 | 48.4 | L4 (+10) | — | 0.58 | +0.36 |
| Walt Disney (`Q8704`) | 219 | 0.59 | 158,590 | 75.0 | L3 (+20) | — | 0.95 | +0.36 |
| Anton Chekhov (`Q5685`) | 240 | 0.69 | 42,854 | 23.4 | L4 (+10) | — | 0.33 | -0.36 |
| Jane Austen (`Q36322`) | 207 | 0.48 | 150,308 | 73.4 | L4 (+10) | — | 0.83 | +0.35 |

## football-clubs-founded — Football Clubs: Year Founded

- Most known: Manchester United F.C. (`Q18656`) 1.00; Arsenal F.C. (`Q9617`) 1.00; FC Barcelona (`Q7156`) 1.00
- Least known: Deportivo de A Coruña (`Q8760`) 0.00; Nea Salamis Famagusta FC (`Q714581`) 0.01; Club de Gimnasia y Esgrima La Plata (`Q18640`) 0.02

18 item(s) moved by 0.35 or more:

| Item | Sitelinks | Sitelinks pct | Pageviews median | Pageviews pct | Vital | Override | Fame | Δ |
|---|---:|---:|---:|---:|---|---:|---:|---:|
| Nea Salamis Famagusta FC (`Q714581`) | 89 | 0.74 | 1,936 | 0.8 | — | — | 0.01 | -0.73 |
| Brentford F.C. (`Q19571`) | 68 | 0.03 | 76,840 | 73.1 | — | — | 0.73 | +0.71 |
| São Paulo FC (`Q38568`) | 95 | 0.80 | 21,412 | 16.8 | — | — | 0.17 | -0.63 |
| S.C. Corinthians Paulista (`Q35933`) — enwiki “SC Corinthians Paulista” | 104 | 0.88 | 27,564 | 26.1 | — | — | 0.26 | -0.62 |
| Al-Nassr (`Q482764`) — enwiki “Al-Nassr FC” | 72 | 0.25 | 112,548 | 84.9 | — | — | 0.85 | +0.60 |
| Ipswich Town F.C. (`Q9653`) | 69 | 0.08 | 63,079 | 64.7 | — | — | 0.65 | +0.57 |
| FC Dynamo Kyiv (`Q179075`) | 84 | 0.60 | 14,674 | 6.7 | — | — | 0.07 | -0.53 |
| Eintracht Frankfurt (`Q38245`) | 103 | 0.85 | 34,892 | 35.3 | — | — | 0.35 | -0.50 |
| U.C. Sampdoria (`Q1457`) — enwiki “UC Sampdoria” | 85 | 0.65 | 20,555 | 15.1 | — | — | 0.15 | -0.50 |
| Hull City A.F.C. (`Q19477`) | 70 | 0.14 | 59,576 | 63.0 | — | — | 0.63 | +0.49 |
| Middlesbrough F.C. (`Q18661`) | 70 | 0.14 | 56,086 | 61.3 | — | — | 0.61 | +0.47 |
| Genoa CFC (`Q2074`) | 87 | 0.70 | 25,355 | 24.4 | — | — | 0.24 | -0.46 |
| Brighton & Hove Albion F.C. (`Q19453`) | 75 | 0.35 | 103,182 | 79.8 | — | — | 0.80 | +0.45 |
| Olympiacos F.C. (`Q19628`) | 69 | 0.08 | 47,196 | 50.4 | — | — | 0.50 | +0.43 |
| Sheffield United F.C. (`Q19607`) | 68 | 0.03 | 40,338 | 43.7 | — | — | 0.44 | +0.41 |
| FC Zenit Saint Petersburg (`Q29108`) | 83 | 0.56 | 21,644 | 17.6 | — | — | 0.18 | -0.39 |
| Queens Park Rangers F.C. (`Q18723`) | 70 | 0.14 | 48,234 | 51.3 | — | — | 0.51 | +0.37 |
| VfB Stuttgart (`Q4512`) | 87 | 0.70 | 34,484 | 33.6 | — | — | 0.34 | -0.37 |

## historical-events — Historical Events

- Most known: World War II (`Q362`) 1.00; World War I (`Q361`) 1.00; Chernobyl disaster (`Q486`) 1.00
- Least known: Azərbaycan marşı (`Q483968`) — enwiki “State Anthem of the Republic of Azerbaijan” 0.00; Schengen Agreement (`Q2822795`) 0.01; Ramsar Convention (`Q170170`) 0.03

25 item(s) moved by 0.35 or more:

| Item | Sitelinks | Sitelinks pct | Pageviews median | Pageviews pct | Vital | Override | Fame | Δ |
|---|---:|---:|---:|---:|---|---:|---:|---:|
| Azərbaycan marşı (`Q483968`) — enwiki “State Anthem of the Republic of Azerbaijan” | 117 | 0.82 | 1,581 | 0.0 | — | — | 0.00 | -0.82 |
| Hurricane Katrina (`Q16422`) | 76 | 0.11 | 97,302 | 79.8 | L5 (+5) | — | 0.85 | +0.73 |
| Charter of the United Nations (`Q171328`) | 112 | 0.79 | 8,538 | 4.2 | L5 (+5) | — | 0.09 | -0.69 |
| Mexican-American War (`Q6683`) — enwiki “Mexican–American War” | 76 | 0.11 | 73,531 | 66.4 | L4 (+10) | — | 0.76 | +0.65 |
| Wars of the Roses (`Q127751`) | 81 | 0.32 | 90,191 | 77.3 | L4 (+10) | — | 0.87 | +0.55 |
| Pacific War (`Q184425`) | 75 | 0.05 | 50,839 | 47.9 | L4 (+10) | — | 0.58 | +0.53 |
| Watergate scandal (`Q42761`) | 84 | 0.42 | 149,182 | 89.9 | L5 (+5) | — | 0.95 | +0.53 |
| Battle of Berlin (`Q154182`) | 74 | 0.00 | 49,290 | 47.1 | L5 (+5) | — | 0.52 | +0.52 |
| Arab–Israeli conflict (`Q8669`) | 121 | 0.84 | 25,321 | 23.5 | L4 (+10) | — | 0.34 | -0.51 |
| Convention on the Rights of the Child (`Q466087`) | 92 | 0.57 | 6,819 | 1.7 | L5 (+5) | — | 0.07 | -0.50 |
| Boxer Rebellion (`Q150229`) | 79 | 0.25 | 72,414 | 65.5 | L4 (+10) | — | 0.76 | +0.50 |
| Kyoto Protocol (`Q47359`) | 94 | 0.61 | 10,600 | 6.7 | L5 (+5) | — | 0.12 | -0.49 |
| Gallipoli Campaign (`Q164983`) — enwiki “Gallipoli campaign” | 76 | 0.11 | 59,326 | 55.5 | L5 (+5) | — | 0.60 | +0.49 |
| Battle of France (`Q151340`) | 75 | 0.05 | 51,286 | 48.7 | L5 (+5) | — | 0.54 | +0.49 |
| Stonewall riots (`Q51402`) | 75 | 0.05 | 48,538 | 46.2 | L5 (+5) | — | 0.51 | +0.47 |
| Attack on Pearl Harbor (`Q52418`) | 90 | 0.53 | 148,742 | 89.1 | L4 (+10) | — | 0.99 | +0.47 |
| Kristallnacht (`Q36756`) | 75 | 0.05 | 43,654 | 41.2 | L5 (+5) | — | 0.46 | +0.42 |
| Battle of Austerlitz (`Q134114`) | 75 | 0.05 | 43,228 | 40.3 | L5 (+5) | — | 0.45 | +0.41 |
| Congress of Vienna (`Q46362`) | 100 | 0.68 | 21,435 | 17.6 | L4 (+10) | — | 0.28 | -0.40 |
| Schengen Agreement (`Q2822795`) | 83 | 0.39 | 6,591 | 0.8 | — | — | 0.01 | -0.38 |
| Battle of Trafalgar (`Q171416`) | 78 | 0.21 | 58,314 | 53.8 | L5 (+5) | — | 0.59 | +0.38 |
| Fall of Constantinople (`Q160077`) | 81 | 0.32 | 66,316 | 60.5 | L4 (+10) | — | 0.70 | +0.38 |
| I Have a Dream (`Q192341`) | 75 | 0.05 | 36,699 | 36.1 | L5 (+5) | — | 0.41 | +0.37 |
| Paris Agreement (`Q21707860`) | 90 | 0.53 | 17,078 | 11.8 | L5 (+5) | — | 0.17 | -0.36 |
| Libyan Civil War (`Q81545`) — enwiki “Libyan civil war (2011)” | 89 | 0.49 | 15,274 | 8.4 | L5 (+5) | — | 0.13 | -0.36 |

## inventions — Famous Inventions & Discoveries

- Most known: QR code (`Q12203`) 1.00; Periodic table (`Q10693`) 1.00; Association football (`Q2736`) 1.00
- Least known: Glosa (`Q1138529`) 0.00; Escalator (`Q15003`) 0.07; Weighing scale (`Q134566`) 0.11

39 item(s) moved by 0.35 or more:

| Item | Sitelinks | Sitelinks pct | Pageviews median | Pageviews pct | Vital | Override | Fame | Δ |
|---|---:|---:|---:|---:|---|---:|---:|---:|
| QR code (`Q12203`) | 84 | 0.16 | 305,054 | 100.0 | L5 (+5) | — | 1.00 | +0.84 |
| Printing press (`Q144334`) | 80 | 0.02 | 33,570 | 73.1 | L4 (+10) | — | 0.83 | +0.81 |
| Köppen climate classification (`Q124095`) | 88 | 0.29 | 66,458 | 90.8 | L4 (+10) | — | 1.00 | +0.71 |
| Lysergic acid diethylamide (`Q23118`) — enwiki “LSD” | 86 | 0.23 | 56,630 | 88.2 | L5 (+5) | — | 0.93 | +0.71 |
| Blu-ray Disc (`Q47770`) — enwiki “Blu-ray” | 83 | 0.10 | 35,018 | 75.6 | L5 (+5) | — | 0.81 | +0.70 |
| Emoji (`Q1049294`) | 86 | 0.23 | 47,588 | 86.5 | L5 (+5) | — | 0.92 | +0.69 |
| Planck constant (`Q122894`) | 85 | 0.21 | 40,094 | 81.5 | L5 (+5) | — | 0.87 | +0.66 |
| Adenosine triphosphate (`Q80863`) | 82 | 0.08 | 29,688 | 63.9 | L4 (+10) | — | 0.74 | +0.65 |
| Nitroglycerin (`Q162867`) | 80 | 0.02 | 27,930 | 61.3 | L5 (+5) | — | 0.66 | +0.65 |
| Floppy disk (`Q5293`) | 81 | 0.05 | 30,326 | 64.7 | L5 (+5) | — | 0.70 | +0.64 |
| Citric acid (`Q159683`) | 80 | 0.02 | 23,047 | 52.9 | L4 (+10) | — | 0.63 | +0.61 |
| Fermat's Last Theorem (`Q132469`) | 84 | 0.16 | 30,741 | 66.4 | L4 (+10) | — | 0.76 | +0.61 |
| Cosmic microwave background (`Q15605`) | 81 | 0.05 | 24,896 | 55.5 | L4 (+10) | — | 0.65 | +0.60 |
| iPod (`Q9479`) — enwiki “IPod” | 89 | 0.33 | 47,920 | 87.4 | L5 (+5) | — | 0.92 | +0.59 |
| Barbie (`Q167447`) | 92 | 0.37 | 38,790 | 79.8 | L4 (+10) | — | 0.90 | +0.53 |
| Mass–energy equivalence (`Q35875`) | 85 | 0.21 | 29,542 | 63.0 | L4 (+10) | — | 0.73 | +0.52 |
| Telescope (`Q4213`) | 149 | 0.77 | 9,382 | 5.0 | L3 (+20) | — | 0.25 | -0.52 |
| Higgs boson (`Q402`) | 96 | 0.43 | 44,490 | 84.9 | L4 (+10) | — | 0.95 | +0.52 |
| Coriolis force (`Q169973`) | 80 | 0.02 | 19,709 | 38.7 | L4 (+10) | — | 0.49 | +0.47 |
| Morse code (`Q79897`) | 107 | 0.53 | 65,941 | 89.9 | L4 (+10) | — | 1.00 | +0.47 |
| Permian (`Q76402`) | 89 | 0.33 | 31,468 | 69.8 | L4 (+10) | — | 0.80 | +0.47 |
| Quaternary (`Q26185`) | 81 | 0.05 | 20,030 | 41.2 | L4 (+10) | — | 0.51 | +0.46 |
| USB (`Q42378`) | 92 | 0.37 | 35,338 | 76.5 | L5 (+5) | — | 0.81 | +0.45 |
| Hormone (`Q11364`) | 142 | 0.74 | 10,332 | 10.1 | L3 (+20) | — | 0.30 | -0.44 |
| Bicycle (`Q11442`) | 209 | 0.92 | 17,406 | 29.4 | L3 (+20) | — | 0.49 | -0.43 |
| Morphine (`Q81225`) | 93 | 0.39 | 32,715 | 71.4 | L4 (+10) | — | 0.81 | +0.43 |
| Hypertext Transfer Protocol (`Q8777`) — enwiki “HTTP” | 97 | 0.45 | 35,472 | 77.3 | L4 (+10) | — | 0.87 | +0.42 |
| Pulsar (`Q4360`) | 87 | 0.26 | 26,501 | 58.0 | L4 (+10) | — | 0.68 | +0.42 |
| Sewing machine (`Q49013`) | 112 | 0.58 | 9,866 | 5.9 | L4 (+10) | — | 0.16 | -0.42 |
| Guillotine (`Q128015`) | 99 | 0.47 | 44,008 | 84.0 | L5 (+5) | — | 0.89 | +0.42 |
| Weighing scale (`Q134566`) | 105 | 0.52 | 7,016 | 0.8 | L4 (+10) | — | 0.11 | -0.41 |
| Steam locomotive (`Q171043`) | 84 | 0.16 | 21,786 | 45.4 | L4 (+10) | — | 0.55 | +0.40 |
| Video game console (`Q8076`) | 82 | 0.08 | 19,432 | 37.0 | L4 (+10) | — | 0.47 | +0.39 |
| Newspaper (`Q11032`) | 204 | 0.92 | 21,140 | 43.7 | L4 (+10) | — | 0.54 | -0.38 |
| Radio (`Q872`) | 192 | 0.90 | 18,724 | 32.8 | L3 (+20) | — | 0.53 | -0.37 |
| Computer mouse (`Q7987`) | 143 | 0.76 | 16,690 | 28.6 | L4 (+10) | — | 0.39 | -0.37 |
| Inductor (`Q5325`) | 107 | 0.53 | 10,030 | 6.7 | L4 (+10) | — | 0.17 | -0.37 |
| Telephone (`Q11035`) | 218 | 0.95 | 19,930 | 39.5 | L3 (+20) | — | 0.59 | -0.35 |
| Diode (`Q11656`) | 131 | 0.71 | 16,172 | 25.2 | L4 (+10) | — | 0.35 | -0.35 |

## islands-area — World Islands: Surface Area

- Most known: Ireland (`Q22890`) 1.00; North Sentinel Island (`Q1260331`) 1.00; Bali Island (`Q4648`) — enwiki “Bali (island)” 1.00
- Least known: Borkum (`Q25082`) 0.00; Hiiumaa (`Q146530`) 0.02; Usedom (`Q3255`) 0.03

16 item(s) moved by 0.35 or more:

| Item | Sitelinks | Sitelinks pct | Pageviews median | Pageviews pct | Vital | Override | Fame | Δ |
|---|---:|---:|---:|---:|---|---:|---:|---:|
| North Sentinel Island (`Q1260331`) | 67 | 0.03 | 109,064 | 99.2 | L5 (+5) | — | 1.00 | +0.97 |
| Diego Garcia (`Q184851`) | 70 | 0.15 | 43,588 | 84.9 | L5 (+5) | — | 0.90 | +0.75 |
| Bougainville Island (`Q201766`) | 66 | 0.00 | 21,766 | 66.4 | L5 (+5) | — | 0.71 | +0.71 |
| Antigua (`Q316390`) | 70 | 0.15 | 28,017 | 71.4 | L5 (+5) | — | 0.76 | +0.62 |
| Maui (`Q188705`) | 72 | 0.23 | 20,896 | 63.9 | L5 (+5) | — | 0.69 | +0.46 |
| Isle of Skye (`Q107393`) | 73 | 0.24 | 20,908 | 64.7 | L5 (+5) | — | 0.70 | +0.45 |
| Tarawa (`Q2486`) | 70 | 0.15 | 16,746 | 53.8 | L5 (+5) | — | 0.59 | +0.44 |
| Kauaʻi (`Q201026`) | 71 | 0.20 | 18,426 | 58.8 | L5 (+5) | — | 0.64 | +0.44 |
| Saaremaa (`Q951302`) | 84 | 0.52 | 5,328 | 8.4 | — | — | 0.08 | -0.43 |
| Macquarie Island (`Q46650`) | 67 | 0.03 | 13,326 | 40.3 | L5 (+5) | — | 0.45 | +0.43 |
| Long Island (`Q18438`) | 89 | 0.56 | 49,040 | 89.9 | L5 (+5) | — | 0.95 | +0.39 |
| Taiwan Island (`Q22502`) — enwiki “Taiwan (island)” | 97 | 0.65 | 9,706 | 26.9 | — | — | 0.27 | -0.38 |
| Bornholm (`Q769680`) | 96 | 0.63 | 9,036 | 21.0 | L5 (+5) | — | 0.26 | -0.37 |
| Socotra (`Q82859`) | 93 | 0.60 | 47,484 | 86.5 | L4 (+10) | — | 0.97 | +0.36 |
| North Island (`Q118863`) | 102 | 0.71 | 9,578 | 25.2 | L4 (+10) | — | 0.35 | -0.36 |
| Hong Kong Island (`Q19483`) | 66 | 0.00 | 10,830 | 31.1 | L5 (+5) | — | 0.36 | +0.36 |

## landmarks-built — World Landmarks: Year Built

- Most known: Basilica and Expiatory Church of the Holy Family (`Q48435`) — enwiki “Sagrada Família” 1.00; Taj Mahal (`Q9141`) 1.00; Burj Khalifa (`Q12495`) 1.00
- Least known: Mirante do Vale (`Q42258`) 0.00; Etihad Stadium (`Q48159`) 0.01; Château de Montsoreau (`Q1143049`) 0.02

16 item(s) moved by 0.35 or more:

| Item | Sitelinks | Sitelinks pct | Pageviews median | Pageviews pct | Vital | Override | Fame | Δ |
|---|---:|---:|---:|---:|---|---:|---:|---:|
| Château de Montsoreau (`Q1143049`) | 100 | 0.84 | 820 | 1.7 | — | — | 0.02 | -0.82 |
| Rock and Roll Hall of Fame (`Q179191`) | 63 | 0.07 | 54,852 | 83.2 | L5 (+5) | — | 0.88 | +0.81 |
| Fallingwater (`Q463179`) | 61 | 0.00 | 31,704 | 55.5 | L5 (+5) | — | 0.60 | +0.60 |
| Mode Gakuen Cocoon Tower (`Q1030463`) | 83 | 0.60 | 1,484 | 2.5 | — | — | 0.03 | -0.57 |
| One World Trade Center (`Q11245`) | 74 | 0.37 | 64,476 | 90.8 | — | — | 0.91 | +0.54 |
| Balmoral Castle (`Q42049`) | 62 | 0.03 | 29,576 | 54.6 | — | — | 0.55 | +0.51 |
| Lenin's Mausoleum (`Q191414`) | 62 | 0.03 | 28,459 | 52.9 | — | — | 0.53 | +0.50 |
| Trevi Fountain (`Q185382`) | 68 | 0.20 | 35,060 | 63.0 | L5 (+5) | — | 0.68 | +0.48 |
| Mosque-Cathedral of Cordoba (`Q33200`) — enwiki “Mosque–Cathedral of Córdoba” | 62 | 0.03 | 20,540 | 45.4 | L5 (+5) | — | 0.50 | +0.47 |
| Arlington National Cemetery (`Q216344`) | 64 | 0.10 | 32,072 | 57.1 | — | — | 0.57 | +0.47 |
| The Little Mermaid (`Q214619`) — enwiki “The Little Mermaid (statue)” | 84 | 0.61 | 8,224 | 13.4 | L5 (+5) | — | 0.18 | -0.42 |
| Wembley Stadium (`Q128468`) | 78 | 0.49 | 59,288 | 86.5 | L5 (+5) | — | 0.92 | +0.42 |
| Statue of Unity (`Q7604504`) | 72 | 0.32 | 41,584 | 68.9 | L5 (+5) | — | 0.74 | +0.42 |
| St Paul's Cathedral (`Q173882`) | 74 | 0.37 | 44,027 | 70.6 | L5 (+5) | — | 0.76 | +0.39 |
| Church of the Holy Sepulchre (`Q187702`) | 77 | 0.44 | 51,331 | 77.3 | L5 (+5) | — | 0.82 | +0.38 |
| Washington Monument (`Q178114`) | 70 | 0.26 | 33,757 | 58.0 | L5 (+5) | — | 0.63 | +0.37 |

## landmarks-height — World Landmarks: Height

- Most known: Basilica and Expiatory Church of the Holy Family (`Q48435`) — enwiki “Sagrada Família” 1.00; Taj Mahal (`Q9141`) 1.00; Burj Khalifa (`Q12495`) 1.00
- Least known: Edifício Itália (`Q170610`) 0.00; Mirante do Vale (`Q42258`) 0.01; Tournai Cathedral (`Q391229`) 0.02

10 item(s) moved by 0.35 or more:

| Item | Sitelinks | Sitelinks pct | Pageviews median | Pageviews pct | Vital | Override | Fame | Δ |
|---|---:|---:|---:|---:|---|---:|---:|---:|
| Mode Gakuen Cocoon Tower (`Q1030463`) | 83 | 0.77 | 1,484 | 3.4 | — | — | 0.03 | -0.74 |
| Minaret of Jam (`Q192981`) | 76 | 0.68 | 3,314 | 9.2 | — | — | 0.09 | -0.59 |
| Mirante do Vale (`Q42258`) | 71 | 0.60 | 406 | 0.8 | — | — | 0.01 | -0.59 |
| Flatiron Building (`Q220728`) | 51 | 0.18 | 23,328 | 68.1 | L5 (+5) | — | 0.73 | +0.55 |
| Abeno Harukas (`Q16318627`) | 67 | 0.52 | 1,510 | 4.2 | — | — | 0.04 | -0.48 |
| Headquarters of the United Nations (`Q11297`) | 50 | 0.13 | 19,756 | 60.5 | — | — | 0.60 | +0.48 |
| 30 St Mary Axe (`Q191161`) — enwiki “The Gherkin” | 49 | 0.08 | 18,348 | 55.5 | — | — | 0.55 | +0.47 |
| Lincoln Cathedral (`Q390169`) | 49 | 0.08 | 18,222 | 54.6 | — | — | 0.55 | +0.46 |
| Prambanan (`Q47721`) | 75 | 0.66 | 6,988 | 19.3 | L5 (+5) | — | 0.24 | -0.42 |
| Cave of Altamira (`Q133575`) | 76 | 0.68 | 8,102 | 26.9 | L5 (+5) | — | 0.32 | -0.36 |

## mountain-peaks — Mountain Peaks

- Most known: Mount Everest (`Q513`) 1.00; Mount Rushmore (`Q83497`) 1.00; K2 (`Q43512`) 1.00
- Least known: Monte San Giorgio (`Q16648`) 0.00; Mount Sanqing (`Q873358`) 0.01; Tungurahua (`Q207421`) 0.02

15 item(s) moved by 0.35 or more:

| Item | Sitelinks | Sitelinks pct | Pageviews median | Pageviews pct | Vital | Override | Fame | Δ |
|---|---:|---:|---:|---:|---|---:|---:|---:|
| Devils Tower (`Q306201`) | 51 | 0.27 | 27,648 | 86.0 | L5 (+5) | — | 0.91 | +0.64 |
| Montserrat (`Q732115`) — enwiki “Montserrat (mountain)” | 46 | 0.01 | 7,918 | 62.0 | — | — | 0.62 | +0.61 |
| Carrauntoohil (`Q503368`) | 48 | 0.15 | 8,726 | 67.4 | — | — | 0.67 | +0.52 |
| Snowdon (`Q217142`) | 50 | 0.23 | 11,695 | 73.6 | — | — | 0.74 | +0.51 |
| Mount Aragats (`Q203568`) | 69 | 0.65 | 2,212 | 17.8 | — | — | 0.18 | -0.47 |
| Fansipan (`Q123782`) | 46 | 0.01 | 5,208 | 47.3 | — | — | 0.47 | +0.46 |
| Burkhan Khaldun (`Q1010335`) | 47 | 0.07 | 5,618 | 51.2 | — | — | 0.51 | +0.44 |
| Mount Yamantau (`Q1514176`) | 47 | 0.07 | 5,576 | 50.4 | — | — | 0.50 | +0.43 |
| Terich Mir (`Q207132`) | 59 | 0.50 | 1,244 | 7.8 | — | — | 0.08 | -0.43 |
| Mount Whitney (`Q235539`) | 62 | 0.55 | 38,508 | 92.2 | L5 (+5) | — | 0.97 | +0.42 |
| Hoverla (`Q627508`) | 59 | 0.50 | 1,592 | 10.8 | — | — | 0.11 | -0.40 |
| Sakurajima (`Q128841`) | 51 | 0.27 | 6,987 | 60.5 | L5 (+5) | — | 0.65 | +0.39 |
| Volcán de Fuego (`Q859376`) | 49 | 0.20 | 6,632 | 56.6 | — | — | 0.57 | +0.36 |
| Mount Bromo (`Q679590`) | 48 | 0.15 | 5,196 | 46.5 | L5 (+5) | — | 0.52 | +0.36 |
| Gasherbrum II (`Q186853`) | 70 | 0.67 | 2,744 | 26.4 | L5 (+5) | — | 0.31 | -0.36 |

## movies-box-office — Movies: Worldwide Box Office

- Most known: Interstellar (`Q13417189`) — enwiki “Interstellar (film)” 1.00; The Godfather (`Q47703`) 1.00; Avatar (`Q24871`) — enwiki “Avatar (2009 film)” 1.00
- Least known: A Beautiful Mind (`Q164103`) 0.00; The Rescuers (`Q39722`) 0.01; Oliver & Company (`Q216929`) 0.02

32 item(s) moved by 0.35 or more:

| Item | Sitelinks | Sitelinks pct | Pageviews median | Pageviews pct | Vital | Override | Fame | Δ |
|---|---:|---:|---:|---:|---|---:|---:|---:|
| Bambi (`Q43051`) | 113 | 0.92 | 32,061 | 4.6 | — | — | 0.05 | -0.88 |
| No Country for Old Men (`Q183081`) | 79 | 0.13 | 163,905 | 94.5 | — | — | 0.94 | +0.82 |
| Madagascar (`Q174555`) — enwiki “Madagascar (2005 film)” | 170 | 1.00 | 47,164 | 18.4 | — | — | 0.18 | -0.82 |
| Oliver & Company (`Q216929`) | 100 | 0.83 | 27,613 | 1.8 | — | — | 0.02 | -0.81 |
| Inglourious Basterds (`Q153723`) | 80 | 0.17 | 154,136 | 93.6 | — | — | 0.94 | +0.77 |
| The Prestige (`Q46551`) | 78 | 0.07 | 125,466 | 83.5 | — | — | 0.83 | +0.77 |
| Oppenheimer (`Q108839994`) — enwiki “Oppenheimer (film)” | 82 | 0.25 | 210,878 | 99.1 | — | — | 0.99 | +0.74 |
| The Rescuers (`Q39722`) | 97 | 0.74 | 23,058 | 0.9 | — | — | 0.01 | -0.73 |
| Pinocchio (`Q4341553`) — enwiki “Pinocchio (1940 film)” | 99 | 0.81 | 31,455 | 3.7 | L5 (+5) | — | 0.09 | -0.72 |
| The Little Mermaid (`Q190135`) — enwiki “The Little Mermaid (1989 film)” | 116 | 0.95 | 50,596 | 25.7 | — | — | 0.26 | -0.69 |
| The Green Mile (`Q208263`) — enwiki “The Green Mile (film)” | 79 | 0.13 | 112,480 | 80.7 | — | — | 0.81 | +0.68 |
| The Departed (`Q172975`) | 81 | 0.20 | 134,812 | 87.2 | — | — | 0.87 | +0.67 |
| One Hundred and One Dalmatians (`Q165512`) | 94 | 0.68 | 34,814 | 7.3 | — | — | 0.07 | -0.61 |
| One Flew Over the Cuckoo's Nest (`Q171669`) — enwiki “One Flew Over the Cuckoo's Nest (film)” | 78 | 0.07 | 86,052 | 61.5 | L5 (+5) | — | 0.66 | +0.60 |
| Skyfall (`Q4941`) | 79 | 0.13 | 97,407 | 69.7 | — | — | 0.70 | +0.57 |
| Joker (`Q42759035`) — enwiki “Joker (2019 film)” | 77 | 0.01 | 77,788 | 56.0 | — | — | 0.56 | +0.55 |
| Black Panther (`Q23780734`) — enwiki “Black Panther (film)” | 77 | 0.01 | 74,419 | 55.0 | — | — | 0.55 | +0.54 |
| Raiders of the Lost Ark (`Q174284`) | 80 | 0.17 | 91,398 | 64.2 | L5 (+5) | — | 0.69 | +0.52 |
| Harry Potter and the Chamber of Secrets (`Q102244`) — enwiki “Harry Potter and the Chamber of Secrets (film)” | 94 | 0.68 | 46,545 | 16.5 | — | — | 0.17 | -0.52 |
| Parasite (`Q61448040`) — enwiki “Parasite (2019 film)” | 83 | 0.30 | 105,365 | 76.2 | L5 (+5) | — | 0.81 | +0.51 |
| A Beautiful Mind (`Q164103`) | 87 | 0.48 | 3,506 | 0.0 | — | — | 0.00 | -0.48 |
| Alien (`Q103569`) — enwiki “Alien (film)” | 84 | 0.35 | 108,196 | 78.0 | L5 (+5) | — | 0.83 | +0.48 |
| Cars (`Q182153`) — enwiki “Cars (film)” | 82 | 0.25 | 98,548 | 71.6 | — | — | 0.72 | +0.47 |
| American Beauty (`Q25139`) — enwiki “American Beauty (1999 film)” | 80 | 0.17 | 87,623 | 63.3 | — | — | 0.63 | +0.46 |
| 2001: A Space Odyssey (`Q103474`) | 90 | 0.57 | 139,010 | 91.7 | L4 (+10) | — | 1.00 | +0.43 |
| 12 Years a Slave (`Q3023357`) — enwiki “12 Years a Slave (film)” | 78 | 0.07 | 68,944 | 49.5 | — | — | 0.50 | +0.43 |
| Avengers: Endgame (`Q23781155`) | 90 | 0.57 | 206,868 | 98.2 | — | — | 0.98 | +0.41 |
| Frozen (`Q246283`) — enwiki “Frozen (2013 film)” | 110 | 0.90 | 71,773 | 50.5 | — | — | 0.50 | -0.40 |
| Kung Fu Panda (`Q129193`) — enwiki “Kung Fu Panda (film)” | 87 | 0.48 | 35,668 | 8.3 | — | — | 0.08 | -0.39 |
| V for Vendetta (`Q5890`) — enwiki “V for Vendetta (film)” | 98 | 0.78 | 62,178 | 40.4 | — | — | 0.40 | -0.38 |
| Harry Potter and the Order of the Phoenix (`Q102235`) — enwiki “Harry Potter and the Order of the Phoenix (film)” | 89 | 0.52 | 45,940 | 14.7 | — | — | 0.15 | -0.38 |
| Saving Private Ryan (`Q165817`) | 87 | 0.48 | 109,869 | 78.9 | L5 (+5) | — | 0.84 | +0.36 |

## movies-runtime — Movies: Runtime

- Most known: Interstellar (`Q13417189`) — enwiki “Interstellar (film)” 1.00; The Godfather (`Q47703`) 1.00; Avatar (`Q24871`) — enwiki “Avatar (2009 film)” 1.00
- Least known: Bad Cat (`Q11252497`) 0.01; A Beautiful Mind (`Q164103`) 0.02; Rock Dog (`Q20751338`) 0.03

37 item(s) moved by 0.35 or more:

| Item | Sitelinks | Sitelinks pct | Pageviews median | Pageviews pct | Vital | Override | Fame | Δ |
|---|---:|---:|---:|---:|---|---:|---:|---:|
| Bad Cat (`Q11252497`) | 121 | 0.95 | 1,259 | 0.8 | — | — | 0.01 | -0.94 |
| Snow White and the Seven Dwarfs (`Q134430`) — enwiki “Snow White and the Seven Dwarfs (film)” | 121 | 0.95 | 9 | 0.0 | L4 (+10) | — | 0.10 | -0.85 |
| The Fox and the Hound (`Q40302`) | 135 | 0.97 | 38,308 | 13.4 | — | — | 0.13 | -0.84 |
| No Country for Old Men (`Q183081`) | 79 | 0.11 | 163,905 | 94.1 | — | — | 0.94 | +0.83 |
| The Prestige (`Q46551`) | 78 | 0.05 | 125,466 | 83.2 | — | — | 0.83 | +0.79 |
| Madagascar (`Q174555`) — enwiki “Madagascar (2005 film)” | 170 | 1.00 | 47,164 | 21.9 | — | — | 0.22 | -0.78 |
| Inglourious Basterds (`Q153723`) | 80 | 0.16 | 154,136 | 93.3 | — | — | 0.93 | +0.77 |
| Lady and the Tramp (`Q172284`) | 102 | 0.82 | 28,254 | 5.9 | — | — | 0.06 | -0.76 |
| Oliver & Company (`Q216929`) | 100 | 0.79 | 27,613 | 5.0 | — | — | 0.05 | -0.74 |
| Oppenheimer (`Q108839994`) — enwiki “Oppenheimer (film)” | 82 | 0.25 | 210,878 | 99.2 | — | — | 0.99 | +0.74 |
| Lawrence of Arabia (`Q228186`) — enwiki “Lawrence of Arabia (film)” | 78 | 0.05 | 93,910 | 67.2 | L4 (+10) | — | 0.77 | +0.73 |
| The Green Mile (`Q208263`) — enwiki “The Green Mile (film)” | 79 | 0.11 | 112,480 | 80.7 | — | — | 0.81 | +0.69 |
| The Rescuers (`Q39722`) | 97 | 0.72 | 23,058 | 3.4 | — | — | 0.03 | -0.68 |
| The Departed (`Q172975`) | 81 | 0.20 | 134,812 | 87.4 | — | — | 0.87 | +0.67 |
| Pinocchio (`Q4341553`) — enwiki “Pinocchio (1940 film)” | 99 | 0.77 | 31,455 | 6.7 | L5 (+5) | — | 0.12 | -0.66 |
| The Little Mermaid (`Q190135`) — enwiki “The Little Mermaid (1989 film)” | 116 | 0.93 | 50,596 | 28.6 | — | — | 0.29 | -0.64 |
| Taxi Driver (`Q47221`) | 79 | 0.11 | 94,661 | 68.1 | L5 (+5) | — | 0.73 | +0.62 |
| One Flew Over the Cuckoo's Nest (`Q171669`) — enwiki “One Flew Over the Cuckoo's Nest (film)” | 78 | 0.05 | 86,052 | 60.5 | L5 (+5) | — | 0.66 | +0.61 |
| Skyfall (`Q4941`) | 79 | 0.11 | 97,407 | 69.8 | — | — | 0.70 | +0.58 |
| Psycho (`Q163038`) — enwiki “Psycho (1960 film)” | 78 | 0.05 | 73,549 | 52.1 | L4 (+10) | — | 0.62 | +0.57 |
| Sleeping Beauty (`Q215617`) — enwiki “Sleeping Beauty (1959 film)” | 93 | 0.65 | 31,467 | 7.6 | — | — | 0.08 | -0.57 |
| One Hundred and One Dalmatians (`Q165512`) | 94 | 0.67 | 34,814 | 10.1 | — | — | 0.10 | -0.57 |
| Black Panther (`Q23780734`) — enwiki “Black Panther (film)” | 77 | 0.00 | 74,419 | 54.6 | — | — | 0.55 | +0.55 |
| Raiders of the Lost Ark (`Q174284`) | 80 | 0.16 | 91,398 | 63.0 | L5 (+5) | — | 0.68 | +0.52 |
| Parasite (`Q61448040`) — enwiki “Parasite (2019 film)” | 83 | 0.31 | 105,365 | 75.6 | L5 (+5) | — | 0.81 | +0.50 |
| Blade Runner (`Q184843`) | 85 | 0.41 | 128,548 | 84.0 | L5 (+5) | — | 0.89 | +0.48 |
| A Beautiful Mind (`Q164103`) | 87 | 0.49 | 3,506 | 1.7 | — | — | 0.02 | -0.47 |
| Harry Potter and the Chamber of Secrets (`Q102244`) — enwiki “Harry Potter and the Chamber of Secrets (film)” | 94 | 0.67 | 46,545 | 20.2 | — | — | 0.20 | -0.47 |
| Cars (`Q182153`) — enwiki “Cars (film)” | 82 | 0.25 | 98,548 | 71.4 | — | — | 0.71 | +0.46 |
| American Beauty (`Q25139`) — enwiki “American Beauty (1999 film)” | 80 | 0.16 | 87,623 | 62.2 | — | — | 0.62 | +0.46 |
| Alien (`Q103569`) — enwiki “Alien (film)” | 84 | 0.36 | 108,196 | 77.3 | L5 (+5) | — | 0.82 | +0.46 |
| 12 Years a Slave (`Q3023357`) — enwiki “12 Years a Slave (film)” | 78 | 0.05 | 68,944 | 49.6 | — | — | 0.50 | +0.45 |
| 2001: A Space Odyssey (`Q103474`) | 90 | 0.56 | 139,010 | 91.6 | L4 (+10) | — | 1.00 | +0.44 |
| Avengers: Endgame (`Q23781155`) | 90 | 0.56 | 206,868 | 98.3 | — | — | 0.98 | +0.42 |
| Frozen (`Q246283`) — enwiki “Frozen (2013 film)” | 110 | 0.90 | 71,773 | 50.4 | — | — | 0.50 | -0.39 |
| Kung Fu Panda (`Q129193`) — enwiki “Kung Fu Panda (film)” | 87 | 0.49 | 35,668 | 10.9 | — | — | 0.11 | -0.38 |
| Saving Private Ryan (`Q165817`) | 87 | 0.49 | 109,869 | 79.0 | L5 (+5) | — | 0.84 | +0.35 |

## movies-year — Movies: Release Year

- Most known: Interstellar (`Q13417189`) — enwiki “Interstellar (film)” 1.00; The Godfather (`Q47703`) 1.00; Avatar (`Q24871`) — enwiki “Avatar (2009 film)” 1.00
- Least known: Bad Cat (`Q11252497`) 0.01; A Beautiful Mind (`Q164103`) 0.02; Rock Dog (`Q20751338`) 0.03

36 item(s) moved by 0.35 or more:

| Item | Sitelinks | Sitelinks pct | Pageviews median | Pageviews pct | Vital | Override | Fame | Δ |
|---|---:|---:|---:|---:|---|---:|---:|---:|
| Bad Cat (`Q11252497`) | 121 | 0.95 | 1,259 | 0.8 | — | — | 0.01 | -0.94 |
| No Country for Old Men (`Q183081`) | 79 | 0.06 | 163,905 | 94.1 | — | — | 0.94 | +0.88 |
| Snow White and the Seven Dwarfs (`Q134430`) — enwiki “Snow White and the Seven Dwarfs (film)” | 121 | 0.95 | 9 | 0.0 | L4 (+10) | — | 0.10 | -0.85 |
| The Fox and the Hound (`Q40302`) | 135 | 0.97 | 38,308 | 14.3 | — | — | 0.14 | -0.83 |
| Inglourious Basterds (`Q153723`) | 80 | 0.11 | 154,136 | 93.3 | — | — | 0.93 | +0.82 |
| Bambi (`Q43051`) | 113 | 0.90 | 32,061 | 8.4 | — | — | 0.08 | -0.82 |
| Oppenheimer (`Q108839994`) — enwiki “Oppenheimer (film)” | 82 | 0.20 | 210,878 | 99.2 | — | — | 0.99 | +0.79 |
| Madagascar (`Q174555`) — enwiki “Madagascar (2005 film)” | 170 | 1.00 | 47,164 | 22.7 | — | — | 0.23 | -0.77 |
| Lawrence of Arabia (`Q228186`) — enwiki “Lawrence of Arabia (film)” | 78 | 0.02 | 93,910 | 67.2 | L4 (+10) | — | 0.77 | +0.76 |
| The Green Mile (`Q208263`) — enwiki “The Green Mile (film)” | 79 | 0.06 | 112,480 | 81.5 | — | — | 0.82 | +0.75 |
| Lady and the Tramp (`Q172284`) | 102 | 0.81 | 28,254 | 5.9 | — | — | 0.06 | -0.75 |
| Oliver & Company (`Q216929`) | 100 | 0.79 | 27,613 | 5.0 | — | — | 0.05 | -0.74 |
| The Departed (`Q172975`) | 81 | 0.15 | 134,812 | 88.2 | — | — | 0.88 | +0.73 |
| The Rescuers (`Q39722`) | 97 | 0.71 | 23,058 | 3.4 | — | — | 0.03 | -0.67 |
| Taxi Driver (`Q47221`) | 79 | 0.06 | 94,661 | 68.1 | L5 (+5) | — | 0.73 | +0.67 |
| Pinocchio (`Q4341553`) — enwiki “Pinocchio (1940 film)” | 99 | 0.76 | 31,455 | 6.7 | L5 (+5) | — | 0.12 | -0.65 |
| The Little Mermaid (`Q190135`) — enwiki “The Little Mermaid (1989 film)” | 116 | 0.93 | 50,596 | 28.6 | — | — | 0.29 | -0.64 |
| Skyfall (`Q4941`) | 79 | 0.06 | 97,407 | 69.8 | — | — | 0.70 | +0.63 |
| Raiders of the Lost Ark (`Q174284`) | 80 | 0.11 | 91,398 | 62.2 | L5 (+5) | — | 0.67 | +0.56 |
| Parasite (`Q61448040`) — enwiki “Parasite (2019 film)” | 83 | 0.26 | 105,365 | 76.5 | L5 (+5) | — | 0.81 | +0.56 |
| Sleeping Beauty (`Q215617`) — enwiki “Sleeping Beauty (1959 film)” | 93 | 0.62 | 31,467 | 7.6 | — | — | 0.08 | -0.54 |
| One Hundred and One Dalmatians (`Q165512`) | 94 | 0.64 | 34,814 | 10.9 | — | — | 0.11 | -0.53 |
| Blade Runner (`Q184843`) | 85 | 0.37 | 128,548 | 84.9 | L5 (+5) | — | 0.90 | +0.53 |
| Alien (`Q103569`) — enwiki “Alien (film)” | 84 | 0.31 | 108,196 | 78.2 | L5 (+5) | — | 0.83 | +0.52 |
| Apocalypse Now (`Q182692`) | 85 | 0.37 | 114,632 | 83.2 | L5 (+5) | — | 0.88 | +0.52 |
| Cars (`Q182153`) — enwiki “Cars (film)” | 82 | 0.20 | 98,548 | 71.4 | — | — | 0.71 | +0.51 |
| American Beauty (`Q25139`) — enwiki “American Beauty (1999 film)” | 80 | 0.11 | 87,623 | 61.3 | — | — | 0.61 | +0.50 |
| 12 Years a Slave (`Q3023357`) — enwiki “12 Years a Slave (film)” | 78 | 0.02 | 68,944 | 49.6 | — | — | 0.50 | +0.48 |
| Avengers: Endgame (`Q23781155`) | 90 | 0.53 | 206,868 | 98.3 | — | — | 0.98 | +0.45 |
| A Beautiful Mind (`Q164103`) | 87 | 0.45 | 3,506 | 1.7 | — | — | 0.02 | -0.44 |
| Harry Potter and the Chamber of Secrets (`Q102244`) — enwiki “Harry Potter and the Chamber of Secrets (film)” | 94 | 0.64 | 46,545 | 21.0 | — | — | 0.21 | -0.43 |
| Saving Private Ryan (`Q165817`) | 87 | 0.45 | 109,869 | 79.8 | L5 (+5) | — | 0.85 | +0.39 |
| The Godfather Part II (`Q184768`) | 86 | 0.42 | 102,849 | 75.6 | L5 (+5) | — | 0.81 | +0.39 |
| Frozen (`Q246283`) — enwiki “Frozen (2013 film)” | 110 | 0.89 | 71,773 | 50.4 | — | — | 0.50 | -0.38 |
| Brokeback Mountain (`Q160618`) | 85 | 0.37 | 95,106 | 68.9 | L5 (+5) | — | 0.74 | +0.37 |
| Citizen Kane (`Q24815`) | 84 | 0.31 | 81,646 | 57.1 | L4 (+10) | — | 0.67 | +0.36 |

## olympic-host-cities — Olympic Host Cities: Year

- Most known: Rio de Janeiro (`Q8613`) — enwiki “2016 Summer Olympics” 1.00; Berlin (`Q8150`) — enwiki “1936 Summer Olympics” 1.00; Atlanta (`Q8531`) — enwiki “1996 Summer Olympics” 0.93
- Least known: Oslo (`Q9623`) — enwiki “1952 Winter Olympics” 0.00; Grenoble (`Q9642`) — enwiki “1968 Winter Olympics” 0.03; Sapporo (`Q9646`) — enwiki “1972 Winter Olympics” 0.07

3 item(s) moved by 0.35 or more:

| Item | Sitelinks | Sitelinks pct | Pageviews median | Pageviews pct | Vital | Override | Fame | Δ |
|---|---:|---:|---:|---:|---|---:|---:|---:|
| Turin (`Q9672`) — enwiki “2006 Winter Olympics” | 96 | 0.87 | 7,570 | 36.7 | — | — | 0.37 | -0.50 |
| Berlin (`Q8150`) — enwiki “1936 Summer Olympics” | 86 | 0.58 | 27,513 | 96.7 | L5 (+5) | — | 1.00 | +0.42 |
| Stockholm (`Q8118`) — enwiki “1912 Summer Olympics” | 89 | 0.65 | 7,134 | 26.7 | — | — | 0.27 | -0.38 |

## paintings-year — Famous Paintings: Year Created

- Most known: The Starry Night (`Q45585`) 1.00; Saturn Devouring His Son (`Q1150997`) 1.00; Guernica (`Q175036`) — enwiki “Guernica (Picasso)” 1.00
- Least known: The Blind Leading the Blind (`Q1192570`) — enwiki “The Parable of the Blind” 0.01; The Magpie on the Gallows (`Q1122842`) 0.02; Sunset at Montmajour (`Q14866847`) 0.03

18 item(s) moved by 0.35 or more:

| Item | Sitelinks | Sitelinks pct | Pageviews median | Pageviews pct | Vital | Override | Fame | Δ |
|---|---:|---:|---:|---:|---|---:|---:|---:|
| Campbell's Soup Cans (`Q2697937`) | 26 | 0.02 | 17,090 | 83.7 | L4 (+10) | — | 0.94 | +0.92 |
| Madame X (`Q2664039`) — enwiki “Portrait of Madame X” | 27 | 0.08 | 15,606 | 78.8 | L5 (+5) | — | 0.84 | +0.76 |
| An Experiment on a Bird in the Air Pump (`Q1167796`) | 26 | 0.02 | 4,163 | 51.0 | — | — | 0.51 | +0.49 |
| At Eternity's Gate (`Q500554`) | 29 | 0.24 | 11,570 | 72.1 | — | — | 0.72 | +0.49 |
| The Astronomer (`Q544315`) | 33 | 0.52 | 772 | 3.9 | — | — | 0.04 | -0.49 |
| The Treachery of Images (`Q1061035`) | 32 | 0.49 | 23,770 | 91.3 | L5 (+5) | — | 0.96 | +0.48 |
| Ophelia (`Q1065493`) — enwiki “Ophelia (Millais)” | 33 | 0.52 | 26 | 0.0 | L5 (+5) | — | 0.05 | -0.47 |
| The Church at Auvers (`Q1213917`) | 37 | 0.64 | 2,114 | 20.2 | — | — | 0.20 | -0.44 |
| The Yellow Christ (`Q500951`) | 32 | 0.49 | 918 | 5.8 | — | — | 0.06 | -0.43 |
| The Yellow House (`Q2200610`) | 37 | 0.64 | 2,225 | 21.1 | — | — | 0.21 | -0.43 |
| Judith Beheading Holofernes (`Q2470123`) — enwiki “Judith Beheading Holofernes (Caravaggio)” | 29 | 0.24 | 8,600 | 65.4 | — | — | 0.65 | +0.42 |
| A Sunday Afternoon on the Island of La Grande Jatte (`Q1044742`) | 36 | 0.60 | 28,125 | 92.3 | L4 (+10) | — | 1.00 | +0.40 |
| The Turkish Bath (`Q2027662`) | 27 | 0.08 | 3,499 | 43.3 | L5 (+5) | — | 0.48 | +0.40 |
| Sunset at Montmajour (`Q14866847`) | 31 | 0.43 | 550 | 2.9 | — | — | 0.03 | -0.40 |
| The Storm on the Sea of Galilee (`Q2246489`) | 32 | 0.49 | 16,838 | 82.7 | L5 (+5) | — | 0.88 | +0.39 |
| Whistler's Mother (`Q687182`) | 31 | 0.43 | 13,164 | 75.0 | L5 (+5) | — | 0.80 | +0.37 |
| Saturn Devouring His Son (`Q1150997`) | 37 | 0.64 | 68,266 | 99.0 | L5 (+5) | — | 1.00 | +0.36 |
| Madonna of the Carnation (`Q698015`) | 31 | 0.43 | 1,021 | 7.7 | — | — | 0.08 | -0.35 |

## solar-system-bodies — Solar System Bodies (Mean Diameter)

- Most known: Earth (`Q2`) 1.00; Sun (`Q525`) 1.00; Moon (`Q405`) 1.00
- Least known: Thebe (`Q16765`) — enwiki “Thebe (moon)” 0.00; Adrastea (`Q16757`) — enwiki “Adrastea (moon)” 0.02; Proteus (`Q16081`) — enwiki “Proteus (moon)” 0.05

1 item(s) moved by 0.35 or more:

| Item | Sitelinks | Sitelinks pct | Pageviews median | Pageviews pct | Vital | Override | Fame | Δ |
|---|---:|---:|---:|---:|---|---:|---:|---:|
| 433 Eros (`Q16711`) | 72 | 0.01 | 6,696 | 31.8 | L5 (+5) | — | 0.37 | +0.36 |

## stadiums-capacity — World Stadiums: Seating Capacity

- Most known: Colosseum (`Q10285`) 1.00; Wembley Stadium (`Q128468`) 1.00; Estadio Azteca (`Q320454`) 0.99
- Least known: Stadion Maksimir (`Q723603`) — enwiki “Maksimir Stadium” 0.00; Castelão (`Q958185`) — enwiki “Castelão (Fortaleza)” 0.01; Samara Arena (`Q4439099`) — enwiki “Solidarnost Samara Arena” 0.02

29 item(s) moved by 0.35 or more:

| Item | Sitelinks | Sitelinks pct | Pageviews median | Pageviews pct | Vital | Override | Fame | Δ |
|---|---:|---:|---:|---:|---|---:|---:|---:|
| Mercedes-Benz Stadium (`Q7007552`) | 45 | 0.08 | 26,822 | 89.0 | — | — | 0.89 | +0.81 |
| Hard Rock Stadium (`Q864339`) | 46 | 0.18 | 30,568 | 92.7 | — | — | 0.93 | +0.75 |
| Ak Bars Arena (`Q33993`) | 59 | 0.80 | 987 | 6.4 | — | — | 0.06 | -0.74 |
| Tottenham Hotspur Stadium (`Q55074091`) | 47 | 0.25 | 39,144 | 95.4 | — | — | 0.95 | +0.71 |
| Mordovia Arena (`Q4533552`) | 55 | 0.72 | 668 | 2.8 | — | — | 0.03 | -0.69 |
| Lincoln Financial Field (`Q1052370`) | 45 | 0.08 | 14,534 | 75.2 | — | — | 0.75 | +0.67 |
| Lumen Field (`Q612736`) | 46 | 0.18 | 23,300 | 85.3 | — | — | 0.85 | +0.67 |
| Craven Cottage (`Q318043`) | 45 | 0.08 | 14,274 | 74.3 | — | — | 0.74 | +0.67 |
| Rostov Arena (`Q4439101`) | 56 | 0.74 | 1,076 | 7.3 | — | — | 0.07 | -0.67 |
| Lukoil Arena (`Q1190634`) | 61 | 0.84 | 1,644 | 18.4 | — | — | 0.18 | -0.66 |
| Samara Arena (`Q4439099`) — enwiki “Solidarnost Samara Arena” | 54 | 0.67 | 568 | 1.8 | — | — | 0.02 | -0.65 |
| Gillette Stadium (`Q373355`) | 48 | 0.31 | 37,464 | 93.6 | — | — | 0.94 | +0.62 |
| Arrowhead Stadium (`Q544553`) | 46 | 0.18 | 16,255 | 78.0 | — | — | 0.78 | +0.60 |
| Central Stadium Yekaterinburg (`Q190779`) — enwiki “Central Stadium (Yekaterinburg)” | 54 | 0.67 | 1,142 | 10.1 | — | — | 0.10 | -0.57 |
| Melbourne Cricket Ground (`Q330136`) | 48 | 0.31 | 19,089 | 82.6 | L5 (+5) | — | 0.88 | +0.56 |
| Aviva Stadium (`Q244402`) | 46 | 0.18 | 12,381 | 71.6 | — | — | 0.72 | +0.54 |
| Volgograd Arena (`Q4366184`) | 53 | 0.58 | 954 | 4.6 | — | — | 0.05 | -0.54 |
| Cardiff City Stadium (`Q867902`) | 45 | 0.08 | 7,503 | 58.7 | — | — | 0.59 | +0.51 |
| Rostec Arena (`Q4439098`) — enwiki “Kaliningrad Stadium” | 54 | 0.67 | 1,634 | 17.4 | — | — | 0.17 | -0.50 |
| Estádio Couto Pereira (`Q1327235`) | 53 | 0.58 | 1,112 | 9.2 | — | — | 0.09 | -0.49 |
| Castelão (`Q958185`) — enwiki “Castelão (Fortaleza)” | 51 | 0.48 | 465 | 0.9 | — | — | 0.01 | -0.47 |
| MetLife Stadium (`Q10862290`) | 52 | 0.51 | 54,300 | 98.2 | — | — | 0.98 | +0.47 |
| SoFi Stadium (`Q19520501`) | 52 | 0.51 | 54,076 | 97.2 | — | — | 0.97 | +0.46 |
| Estadio Centenario (`Q498245`) | 46 | 0.18 | 8,274 | 63.3 | — | — | 0.63 | +0.45 |
| Şükrü Saracoğlu Stadium (`Q222865`) | 46 | 0.18 | 8,108 | 61.5 | — | — | 0.61 | +0.44 |
| Arena Lviv (`Q215399`) | 44 | 0.01 | 3,790 | 38.5 | — | — | 0.39 | +0.37 |
| Celtic Park (`Q216037`) | 48 | 0.31 | 10,882 | 67.9 | — | — | 0.68 | +0.37 |
| Mineirão (`Q910370`) | 57 | 0.77 | 4,132 | 41.3 | — | — | 0.41 | -0.36 |
| Allianz Riviera (`Q127372`) | 44 | 0.01 | 3,643 | 36.7 | — | — | 0.37 | +0.35 |

## tv-series-debut — TV Series: Debut Year

- Most known: Game of Thrones (`Q23572`) 1.00; Breaking Bad (`Q1079`) 1.00; Grey's Anatomy (`Q438406`) 1.00
- Least known: As Aventuras de Gui & Estopa (`Q16494556`) 0.00; Go, Dog. Go! (`Q104750296`) — enwiki “Go, Dog. Go! (TV series)” 0.01; Father of the Pride (`Q2668662`) 0.02

32 item(s) moved by 0.35 or more:

| Item | Sitelinks | Sitelinks pct | Pageviews median | Pageviews pct | Vital | Override | Fame | Δ |
|---|---:|---:|---:|---:|---|---:|---:|---:|
| Go, Dog. Go! (`Q104750296`) — enwiki “Go, Dog. Go! (TV series)” | 162 | 0.98 | 2,420 | 0.8 | — | — | 0.01 | -0.97 |
| As Aventuras de Gui & Estopa (`Q16494556`) | 107 | 0.92 | 430 | 0.0 | — | — | 0.00 | -0.92 |
| Liv and Maddie (`Q8172269`) | 118 | 0.96 | 16,236 | 6.7 | — | — | 0.07 | -0.89 |
| Gilmore Girls (`Q193462`) | 55 | 0.18 | 130,065 | 87.4 | — | — | 0.87 | +0.69 |
| Band of Brothers (`Q208048`) — enwiki “Band of Brothers (miniseries)” | 55 | 0.18 | 129,532 | 86.5 | — | — | 0.87 | +0.68 |
| The Penguins of Madagascar (`Q323335`) | 70 | 0.69 | 12,368 | 3.4 | — | — | 0.03 | -0.66 |
| Downton Abbey (`Q83071`) | 54 | 0.13 | 105,979 | 72.3 | L5 (+5) | — | 0.77 | +0.64 |
| Bones (`Q207803`) — enwiki “Bones (TV series)” | 53 | 0.06 | 84,268 | 61.3 | — | — | 0.61 | +0.55 |
| House of the Dragon (`Q72930269`) | 60 | 0.44 | 247,195 | 99.2 | — | — | 0.99 | +0.55 |
| Better Call Saul (`Q14925221`) | 58 | 0.37 | 163,372 | 91.6 | — | — | 0.92 | +0.55 |
| ER (`Q207375`) — enwiki “ER (TV series)” | 57 | 0.30 | 122,061 | 79.8 | L5 (+5) | — | 0.85 | +0.55 |
| Suits (`Q370185`) — enwiki “Suits (American TV series)” | 56 | 0.23 | 114,365 | 77.3 | — | — | 0.77 | +0.54 |
| The Mentalist (`Q204228`) | 59 | 0.41 | 177,092 | 94.1 | — | — | 0.94 | +0.53 |
| Thomas & Friends (`Q501663`) | 85 | 0.82 | 39,886 | 24.4 | L5 (+5) | — | 0.29 | -0.53 |
| Masha and the Bear (`Q2667119`) | 67 | 0.63 | 22,495 | 10.9 | — | — | 0.11 | -0.52 |
| The Mandalorian (`Q56876444`) | 55 | 0.18 | 97,040 | 68.1 | — | — | 0.68 | +0.50 |
| Teletubbies (`Q41403`) | 107 | 0.92 | 53,388 | 41.2 | L5 (+5) | — | 0.46 | -0.46 |
| The Adventures of Jimmy Neutron, Boy Genius (`Q838588`) | 62 | 0.50 | 13,886 | 4.2 | — | — | 0.04 | -0.45 |
| NCIS (`Q4525`) — enwiki “NCIS (TV series)” | 59 | 0.41 | 129,046 | 85.7 | — | — | 0.86 | +0.45 |
| Xena: Warrior Princess (`Q38497`) | 82 | 0.81 | 45,574 | 31.1 | L5 (+5) | — | 0.36 | -0.45 |
| The Crown (`Q20707362`) — enwiki “The Crown (TV series)” | 57 | 0.30 | 109,014 | 74.8 | — | — | 0.75 | +0.45 |
| Seinfeld (`Q23733`) | 57 | 0.30 | 96,162 | 66.4 | L5 (+5) | — | 0.71 | +0.41 |
| Star Trek: The Next Generation (`Q16290`) | 56 | 0.23 | 77,986 | 58.8 | L5 (+5) | — | 0.64 | +0.41 |
| Hannah Montana (`Q126631`) | 69 | 0.67 | 41,867 | 26.9 | — | — | 0.27 | -0.40 |
| Castle (`Q386880`) — enwiki “Castle (TV series)” | 54 | 0.13 | 64,040 | 52.9 | — | — | 0.53 | +0.40 |
| American Dad! (`Q210311`) | 53 | 0.06 | 56,106 | 45.4 | — | — | 0.45 | +0.39 |
| Vikings (`Q2579463`) — enwiki “Vikings (TV series)” | 54 | 0.13 | 63,602 | 52.1 | — | — | 0.52 | +0.39 |
| Star Trek: The Original Series (`Q1077`) | 56 | 0.23 | 74,852 | 57.1 | L5 (+5) | — | 0.62 | +0.39 |
| Westworld (`Q17572811`) — enwiki “Westworld (TV series)” | 56 | 0.23 | 79,053 | 59.7 | — | — | 0.60 | +0.37 |
| Dora the Explorer (`Q331031`) — enwiki “Dora the Explorer (TV series)” | 61 | 0.47 | 15,537 | 5.9 | L5 (+5) | — | 0.11 | -0.36 |
| Prison Break (`Q80044`) | 89 | 0.84 | 61,127 | 48.7 | — | — | 0.49 | -0.36 |
| The Last of Us (`Q87131973`) — enwiki “The Last of Us (TV series)” | 63 | 0.53 | 139,854 | 88.2 | — | — | 0.88 | +0.35 |

## tv-series-episodes — TV Series: Total Episodes

- Most known: Game of Thrones (`Q23572`) 1.00; Breaking Bad (`Q1079`) 1.00; The Sopranos (`Q23628`) 1.00
- Least known: Go, Dog. Go! (`Q104750296`) — enwiki “Go, Dog. Go! (TV series)” 0.00; Father of the Pride (`Q2668662`) 0.01; The Penguins of Madagascar (`Q323335`) 0.03

27 item(s) moved by 0.35 or more:

| Item | Sitelinks | Sitelinks pct | Pageviews median | Pageviews pct | Vital | Override | Fame | Δ |
|---|---:|---:|---:|---:|---|---:|---:|---:|
| Go, Dog. Go! (`Q104750296`) — enwiki “Go, Dog. Go! (TV series)” | 162 | 1.00 | 2,420 | 0.0 | — | — | 0.00 | -1.00 |
| Liv and Maddie (`Q8172269`) | 118 | 0.98 | 16,236 | 8.1 | — | — | 0.08 | -0.90 |
| Mad Men (`Q223977`) | 52 | 0.10 | 132,225 | 91.9 | L5 (+5) | — | 0.97 | +0.87 |
| The Penguins of Madagascar (`Q323335`) | 70 | 0.76 | 12,368 | 3.0 | — | — | 0.03 | -0.73 |
| 13 Reasons Why (`Q18464203`) | 51 | 0.02 | 70,555 | 62.6 | — | — | 0.63 | +0.61 |
| Gilmore Girls (`Q193462`) | 55 | 0.32 | 130,065 | 90.9 | — | — | 0.91 | +0.59 |
| Downton Abbey (`Q83071`) | 54 | 0.27 | 105,979 | 80.8 | L5 (+5) | — | 0.86 | +0.59 |
| Band of Brothers (`Q208048`) — enwiki “Band of Brothers (miniseries)” | 55 | 0.32 | 129,532 | 89.9 | — | — | 0.90 | +0.58 |
| The Adventures of Jimmy Neutron, Boy Genius (`Q838588`) | 62 | 0.60 | 13,886 | 4.0 | — | — | 0.04 | -0.56 |
| Bones (`Q207803`) — enwiki “Bones (TV series)” | 53 | 0.19 | 84,268 | 70.7 | — | — | 0.71 | +0.52 |
| ER (`Q207375`) — enwiki “ER (TV series)” | 57 | 0.42 | 122,061 | 84.8 | L5 (+5) | — | 0.90 | +0.48 |
| Better Call Saul (`Q14925221`) | 58 | 0.48 | 163,372 | 93.9 | — | — | 0.94 | +0.46 |
| Fringe (`Q3815`) — enwiki “Fringe (TV series)” | 52 | 0.10 | 58,352 | 54.5 | — | — | 0.55 | +0.45 |
| Xena: Warrior Princess (`Q38497`) | 82 | 0.86 | 45,574 | 36.4 | L5 (+5) | — | 0.41 | -0.45 |
| Dora the Explorer (`Q331031`) — enwiki “Dora the Explorer (TV series)” | 61 | 0.57 | 15,537 | 7.1 | L5 (+5) | — | 0.12 | -0.44 |
| The Mentalist (`Q204228`) | 59 | 0.52 | 177,092 | 95.0 | — | — | 0.95 | +0.43 |
| Hannah Montana (`Q126631`) | 69 | 0.73 | 41,867 | 31.3 | — | — | 0.31 | -0.42 |
| Father of the Pride (`Q2668662`) | 57 | 0.42 | 4,644 | 1.0 | — | — | 0.01 | -0.41 |
| The Crown (`Q20707362`) — enwiki “The Crown (TV series)” | 57 | 0.42 | 109,014 | 82.8 | — | — | 0.83 | +0.41 |
| The 100 (`Q13098946`) — enwiki “The 100 (TV series)” | 51 | 0.02 | 48,732 | 42.4 | — | — | 0.42 | +0.40 |
| Seinfeld (`Q23733`) | 57 | 0.42 | 96,162 | 75.8 | L5 (+5) | — | 0.81 | +0.39 |
| Teletubbies (`Q41403`) | 107 | 0.94 | 53,388 | 50.5 | L5 (+5) | — | 0.56 | -0.38 |
| The Fairly OddParents (`Q39037`) | 62 | 0.60 | 32,675 | 21.2 | — | — | 0.21 | -0.38 |
| Star Trek: The Next Generation (`Q16290`) | 56 | 0.36 | 77,986 | 67.7 | L5 (+5) | — | 0.73 | +0.37 |
| The Penthouse: War in Life (`Q85987403`) | 57 | 0.42 | 14,885 | 6.1 | — | — | 0.06 | -0.36 |
| Mr. Robot (`Q18844729`) | 52 | 0.10 | 51,430 | 45.5 | — | — | 0.45 | +0.36 |
| Steven Universe (`Q7615342`) | 62 | 0.60 | 34,700 | 24.2 | — | — | 0.24 | -0.35 |

## universities-founded — World Universities: Year Founded

- Most known: Harvard University (`Q13371`) 1.00; University of Oxford (`Q34433`) 1.00; Stanford University (`Q41506`) 1.00
- Least known: State University of Minas Gerais (`Q2495760`) — enwiki “Minas Gerais State University” 0.00; University of the Bío-Bío (`Q38779`) — enwiki “University of the Bío Bío” 0.01; University of Pula (`Q633782`) 0.02

35 item(s) moved by 0.35 or more:

| Item | Sitelinks | Sitelinks pct | Pageviews median | Pageviews pct | Vital | Override | Fame | Δ |
|---|---:|---:|---:|---:|---|---:|---:|---:|
| State University of Minas Gerais (`Q2495760`) — enwiki “Minas Gerais State University” | 102 | 0.92 | 86 | 0.0 | — | — | 0.00 | -0.92 |
| Federal University of Minas Gerais (`Q132140`) | 105 | 0.93 | 847 | 5.9 | — | — | 0.06 | -0.87 |
| Pontifícia Universidade Católica de Minas Gerais (`Q923610`) — enwiki “Pontifical Catholic University of Minas Gerais” | 96 | 0.89 | 288 | 3.4 | — | — | 0.03 | -0.86 |
| Northwestern University (`Q309350`) | 57 | 0.06 | 45,202 | 89.9 | — | — | 0.90 | +0.84 |
| Ohio State University (`Q309331`) | 56 | 0.02 | 25,098 | 77.3 | — | — | 0.77 | +0.76 |
| Georgetown University (`Q333886`) | 58 | 0.16 | 32,738 | 83.2 | L5 (+5) | — | 0.88 | +0.73 |
| Universidade Federal de Goiás (`Q7894375`) — enwiki “Federal University of Goiás” | 82 | 0.73 | 232 | 2.5 | — | — | 0.03 | -0.71 |
| University of Notre Dame (`Q178848`) | 58 | 0.16 | 40,808 | 85.7 | — | — | 0.86 | +0.70 |
| University of the Bío-Bío (`Q38779`) — enwiki “University of the Bío Bío” | 79 | 0.68 | 128 | 0.8 | — | — | 0.01 | -0.67 |
| University of Versailles Saint-Quentin-en-Yvelines (`Q186638`) | 80 | 0.70 | 422 | 4.2 | — | — | 0.04 | -0.66 |
| Dartmouth College (`Q49116`) | 64 | 0.35 | 47,002 | 91.6 | L5 (+5) | — | 0.97 | +0.61 |
| Durham University (`Q458393`) | 57 | 0.06 | 14,096 | 63.9 | — | — | 0.64 | +0.58 |
| American Film Institute (`Q207460`) | 57 | 0.06 | 13,724 | 61.3 | — | — | 0.61 | +0.55 |
| University of Tübingen (`Q153978`) | 86 | 0.81 | 4,405 | 22.7 | L5 (+5) | — | 0.28 | -0.53 |
| Seoul National University (`Q39913`) | 56 | 0.02 | 8,362 | 46.2 | L5 (+5) | — | 0.51 | +0.50 |
| University of Minnesota (`Q238101`) | 58 | 0.16 | 15,694 | 64.7 | — | — | 0.65 | +0.49 |
| University of Pula (`Q633782`) | 69 | 0.51 | 186 | 1.7 | — | — | 0.02 | -0.49 |
| Paris-Saclay University (`Q109409389`) | 78 | 0.66 | 3,574 | 16.8 | — | — | 0.17 | -0.49 |
| University of Bristol (`Q459506`) | 56 | 0.02 | 9,764 | 50.4 | — | — | 0.50 | +0.49 |
| University of Geneva (`Q503473`) | 76 | 0.63 | 3,258 | 14.3 | — | — | 0.14 | -0.49 |
| Kyoto University (`Q336264`) | 85 | 0.78 | 4,025 | 20.2 | L4 (+10) | — | 0.30 | -0.48 |
| University of Pittsburgh (`Q235034`) | 58 | 0.16 | 13,878 | 63.0 | — | — | 0.63 | +0.47 |
| Baku State University (`Q1633799`) | 70 | 0.52 | 727 | 5.0 | — | — | 0.05 | -0.47 |
| University of North Carolina at Chapel Hill (`Q192334`) | 60 | 0.26 | 20,327 | 72.3 | — | — | 0.72 | +0.47 |
| National Autonomous University of Mexico (`Q222738`) | 58 | 0.16 | 9,666 | 49.6 | L4 (+10) | — | 0.60 | +0.44 |
| University of Wisconsin–Madison (`Q838330`) | 59 | 0.23 | 17,280 | 66.4 | — | — | 0.66 | +0.43 |
| University of Southern California (`Q4614`) | 67 | 0.46 | 40,965 | 86.5 | — | — | 0.87 | +0.41 |
| University of Delhi (`Q665105`) — enwiki “Delhi University” | 58 | 0.16 | 11,678 | 56.3 | — | — | 0.56 | +0.41 |
| University of Melbourne (`Q319078`) | 58 | 0.16 | 10,016 | 51.3 | L5 (+5) | — | 0.56 | +0.41 |
| University of Tartu (`Q204181`) | 71 | 0.54 | 3,337 | 15.1 | — | — | 0.15 | -0.39 |
| University of British Columbia (`Q391028`) | 60 | 0.26 | 12,906 | 58.8 | L5 (+5) | — | 0.64 | +0.38 |
| University of Vienna (`Q165980`) | 88 | 0.86 | 6,601 | 38.7 | L4 (+10) | — | 0.49 | -0.37 |
| University of Birmingham (`Q223429`) | 58 | 0.16 | 11,201 | 52.9 | — | — | 0.53 | +0.37 |
| Fudan University (`Q495015`) | 56 | 0.02 | 5,760 | 33.6 | L5 (+5) | — | 0.39 | +0.37 |
| Imperial College London (`Q189022`) | 65 | 0.37 | 18,212 | 68.9 | L5 (+5) | — | 0.74 | +0.37 |

## video-games-year — Video Games: Release Year

- Most known: Wordle (`Q110367996`) 1.00; Roblox (`Q692989`) 1.00; Grand Theft Auto V (`Q17452`) 1.00
- Least known: Travian (`Q170331`) 0.00; Agar.io (`Q20012932`) 0.01; Age of Empires III (`Q34869`) 0.02

30 item(s) moved by 0.35 or more:

| Item | Sitelinks | Sitelinks pct | Pageviews median | Pageviews pct | Vital | Override | Fame | Δ |
|---|---:|---:|---:|---:|---|---:|---:|---:|
| Clash of Clans (`Q13399098`) | 68 | 0.85 | 10,670 | 11.8 | — | — | 0.12 | -0.73 |
| StarCraft (`Q165929`) — enwiki “StarCraft (video game)” | 71 | 0.87 | 9,698 | 9.2 | L5 (+5) | — | 0.14 | -0.72 |
| Elden Ring (`Q64826862`) | 46 | 0.29 | 80,970 | 95.0 | — | — | 0.95 | +0.66 |
| The Sims 3 (`Q185482`) | 55 | 0.71 | 7,128 | 5.0 | — | — | 0.05 | -0.66 |
| Travian (`Q170331`) | 53 | 0.64 | 2,092 | 0.0 | — | — | 0.00 | -0.64 |
| The Sims (`Q184816`) — enwiki “The Sims (video game)” | 60 | 0.77 | 11,186 | 13.4 | — | — | 0.13 | -0.63 |
| Final Fantasy X (`Q223381`) | 44 | 0.10 | 27,157 | 68.1 | — | — | 0.68 | +0.58 |
| Call of Duty: Black Ops II (`Q380918`) | 44 | 0.10 | 27,123 | 67.2 | — | — | 0.67 | +0.58 |
| The Sims 2 (`Q182771`) | 53 | 0.64 | 8,928 | 8.4 | — | — | 0.08 | -0.56 |
| Assassin's Creed IV: Black Flag (`Q6052688`) | 45 | 0.18 | 35,630 | 74.0 | — | — | 0.74 | +0.55 |
| Fallout 4 (`Q10493813`) | 44 | 0.10 | 26,682 | 63.9 | — | — | 0.64 | +0.54 |
| Quake (`Q217423`) — enwiki “Quake (video game)” | 44 | 0.10 | 24,122 | 58.8 | L5 (+5) | — | 0.64 | +0.54 |
| Clash Royale (`Q22095476`) | 52 | 0.60 | 7,930 | 5.9 | — | — | 0.06 | -0.54 |
| Stardew Valley (`Q23013817`) | 46 | 0.29 | 36,396 | 76.5 | L5 (+5) | — | 0.81 | +0.52 |
| The Last of Us Part II (`Q27950674`) | 46 | 0.29 | 44,390 | 80.7 | — | — | 0.81 | +0.52 |
| Counter-Strike (`Q163628`) — enwiki “Counter-Strike (video game)” | 65 | 0.83 | 16,002 | 31.9 | — | — | 0.32 | -0.51 |
| Final Fantasy VII (`Q214232`) | 49 | 0.45 | 54,943 | 89.1 | L5 (+5) | — | 0.94 | +0.49 |
| Age of Empires II: The Age of Kings (`Q34852`) — enwiki “Age of Empires II” | 54 | 0.68 | 13,318 | 19.3 | — | — | 0.19 | -0.48 |
| Call of Duty: Black Ops (`Q207986`) | 46 | 0.29 | 34,192 | 71.4 | — | — | 0.71 | +0.42 |
| Mafia (`Q213217`) — enwiki “Mafia (video game)” | 54 | 0.68 | 14,018 | 25.2 | — | — | 0.25 | -0.42 |
| Age of Empires (`Q220767`) — enwiki “Age of Empires (video game)” | 49 | 0.45 | 5,824 | 3.4 | — | — | 0.03 | -0.42 |
| Red Dead Redemption (`Q548203`) | 50 | 0.50 | 65,944 | 91.6 | — | — | 0.92 | +0.41 |
| Counter-Strike: Global Offensive (`Q842146`) | 60 | 0.77 | 17,794 | 37.0 | — | — | 0.37 | -0.40 |
| Spore (`Q210844`) — enwiki “Spore (2008 video game)” | 50 | 0.50 | 10,760 | 12.6 | — | — | 0.13 | -0.38 |
| The Legend of Zelda (`Q12395`) — enwiki “The Legend of Zelda (video game)” | 46 | 0.29 | 26,136 | 61.3 | L5 (+5) | — | 0.66 | +0.37 |
| Agar.io (`Q20012932`) | 47 | 0.38 | 4,980 | 0.8 | — | — | 0.01 | -0.37 |
| Tamagotchi (`Q207786`) | 46 | 0.29 | 25,952 | 60.5 | L5 (+5) | — | 0.66 | +0.37 |
| Wordle (`Q110367996`) | 53 | 0.64 | 742,178 | 100.0 | — | — | 1.00 | +0.36 |
| Pokémon Go (`Q20966579`) | 75 | 0.92 | 20,908 | 51.3 | L5 (+5) | — | 0.56 | -0.35 |
| The Elder Scrolls IV: Oblivion (`Q49607`) | 45 | 0.18 | 21,836 | 53.8 | — | — | 0.54 | +0.35 |

## websites-apps-launch — Websites & Apps: Launch Year

- Most known: ChatGPT (`Q115564437`) 1.00; YouTube (`Q866`) 1.00; Instagram (`Q209330`) 1.00
- Least known: BookCrossing (`Q324286`) 0.00; Knol (`Q185179`) 0.01; postcrossing (`Q643420`) — enwiki “Postcrossing” 0.02

16 item(s) moved by 0.35 or more:

| Item | Sitelinks | Sitelinks pct | Pageviews median | Pageviews pct | Vital | Override | Fame | Δ |
|---|---:|---:|---:|---:|---|---:|---:|---:|
| Wikispecies (`Q13679`) | 104 | 0.84 | 1,696 | 8.3 | — | — | 0.08 | -0.76 |
| Anna's Archive (`Q115288326`) | 46 | 0.29 | 1,421,774 | 99.1 | — | — | 0.99 | +0.70 |
| Virtual International Authority File (`Q54919`) | 78 | 0.72 | 1,245 | 5.5 | — | — | 0.06 | -0.67 |
| Microsoft Edge (`Q18698690`) — enwiki “Microsoft Edge (series of web browsers)” | 73 | 0.67 | 1,344 | 6.4 | — | — | 0.06 | -0.61 |
| Dailymotion (`Q769222`) | 42 | 0.18 | 49,351 | 73.4 | — | — | 0.73 | +0.55 |
| Wikimedia Commons (`Q565`) | 181 | 0.97 | 18,385 | 42.2 | — | — | 0.42 | -0.55 |
| Crunchyroll (`Q1142035`) | 40 | 0.07 | 32,816 | 59.6 | — | — | 0.60 | +0.52 |
| Google Classroom (`Q16927658`) | 40 | 0.07 | 32,714 | 58.7 | — | — | 0.59 | +0.51 |
| Shein (`Q107377209`) | 41 | 0.12 | 36,227 | 60.5 | — | — | 0.61 | +0.48 |
| Wikitravel (`Q2017`) | 57 | 0.50 | 1,051 | 3.7 | — | — | 0.04 | -0.46 |
| HBO Max (`Q65359104`) | 47 | 0.32 | 55,824 | 74.3 | — | — | 0.74 | +0.43 |
| LINE (`Q602471`) — enwiki “Line (software)” | 40 | 0.07 | 18,524 | 44.0 | L5 (+5) | — | 0.49 | +0.42 |
| archive.today (`Q13515725`) — enwiki “Archive.today” | 45 | 0.27 | 39,180 | 65.1 | — | — | 0.65 | +0.39 |
| Blogger (`Q171186`) — enwiki “Blogger (service)” | 74 | 0.69 | 7,584 | 26.6 | L5 (+5) | — | 0.32 | -0.38 |
| PubMed (`Q180686`) | 72 | 0.66 | 8,666 | 29.4 | — | — | 0.29 | -0.37 |
| Flickr (`Q103204`) | 74 | 0.69 | 10,548 | 33.9 | — | — | 0.34 | -0.35 |
