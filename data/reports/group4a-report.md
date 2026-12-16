# SixUp — Group 4A (World: Companies, Universities, Football Clubs, People) Verification Report

- Status: **PASSED with warnings**
- Generated (UTC): 2026-12-16T06:05:23Z
- Generator: scripts/fetch_group4a_world.py v1.1.0
- Pool rule: no item is removed for small gaps or equal values; the game engine applies `drawRules` when drawing cards.
- Years: only Wikidata time precision ≥ 9 (exact year).
- QLever: light stage-1 index per category; stage 2 for the top ≤ 200 candidates only (people: 360), one flat VALUES query per property (≤ 120 QIDs, no UNION).

## Warnings

- companies-founded check: 'Nintendo' is not in the pool (P571 values differ by more than 2 years — Nintendo 1889 / 1947)
- companies-founded check: 'IKEA' is not in the pool (not in the stage-1 index: none of its P31 classes is in the class list Q4830453 / Q891723 / Q783794 / Q6881511 / Q161726 / Q778575 / Q167037)
- companies-founded check: 'LEGO' is not in the pool (not in the stage-1 index: none of its P31 classes is in the class list Q4830453 / Q891723 / Q783794 / Q6881511 / Q161726 / Q778575 / Q167037)
- companies-founded check: 'Samsung' is not in the pool (passed every check, but the pool was already full (120 items))
- companies-founded check: 'IMDb' must not be in the pool
- universities-founded check: 'University of Tokyo' is not in the pool (not in the stage-1 index: none of its P31 classes is in the class list Q3918 / Q875538 / Q902104 / Q15936437 / Q23002054 / Q62078547)
- universities-founded check: 'Sorbonne University' is not in the pool (ranked #273 in the stage-1 index; stage 2 asks only the top 200 candidates)
- football-clubs-founded check: 'Real Madrid' is not in the pool (passed every check, but the pool was already full (120 items))
- football-clubs-founded check: 'Boca Juniors' is not in the pool (not in the stage-1 index: none of its P31 classes is in the class list Q476028 / Q15944511 / Q103229495)
- football-clubs-founded check: 'Napoli' is not in the pool (P571 values differ by more than 2 years — SSC Napoli 1926 / 2004)
- football-clubs-founded check: 'Sevilla' is not in the pool (P571 values differ by more than 2 years — Sevilla FC 1890 / 1905)
- famous-people-born check: 'Corbin Bleu' must not be in the pool

## Summary

| category | items | allowed | drawRules | null/broken |
|---|---|---|---|---|
| companies-founded | 120 | 110–130 | `{"allowEqual": false, "minGapAbs": 1}` | 0 (PASS) |
| universities-founded | 120 | 100–130 | `{"allowEqual": false, "minGapAbs": 1}` | 0 (PASS) |
| football-clubs-founded | 120 | 100–130 | `{"allowEqual": false, "minGapAbs": 1}` | 0 (PASS) |
| famous-people-born | 125 | 120–130 | `{"allowEqual": false, "minGapAbs": 1}` | 0 (PASS) |

## Raw source digests (data/raw/ is not committed)

| source | retrieved (UTC) | bytes | SHA-256 |
|---|---|---|---|
| REST Countries v3.1 source file (official GitLab repository) | 2026-12-16T06:05:23Z | 1,475,287 | `8209daa9fd26e842e84992739dfbfb272566b60357a6ee760955bb4e9f2cc18e` |
| QLever Wikidata SPARQL: company index (QID, sitelinks, label) [direct wikibase:sitelinks] | 2026-12-16T06:05:24Z | 287,368 | `6b74f8856db8888ac2dfd9b8e653b6fcd740fdf378a80bed708a6e7561215195` |
| QLever Wikidata SPARQL: company P571 (batch 1, 120 items) | 2026-12-16T06:05:24Z | 67,402 | `898ea07ba385b3c37b39adfe20905cd9c9a1b8e008cfb2789f2440a1fc15cb02` |
| QLever Wikidata SPARQL: company P571 (batch 2, 80 items) | 2026-12-16T06:05:25Z | 42,961 | `9bf3b709a845238314bc3affbbe76b67d027cbdd668fe54af08532ba9ff18195` |
| QLever Wikidata SPARQL: company P576 (batch 1, 120 items) | 2026-12-16T06:05:25Z | 671 | `ad37ec633962807081f6e91b3a8377ed6d71427c3cc74cc068d094e25c84398c` |
| QLever Wikidata SPARQL: company P576 (batch 2, 57 items) | 2026-12-16T06:05:26Z | 488 | `72b6471da436ae15894717911d5f13d316b47007db02fbe94674e5011f4500f4` |
| QLever Wikidata SPARQL: company P31 (batch 1, 120 items) | 2026-12-16T06:05:26Z | 95,197 | `91992fa1d2fb1f3ded8276a74cd9c5914b75ad612e3fb76ac1b5077905d8e1eb` |
| QLever Wikidata SPARQL: company P31 (batch 2, 57 items) | 2026-12-16T06:05:27Z | 38,913 | `66465bab3905bfcf1898521ea2d6f463d51904d2969aaf776e55cec87231bb5f` |
| QLever Wikidata SPARQL: company P452 (batch 1, 120 items) | 2026-12-16T06:05:27Z | 52,676 | `1744e9df186c0ec3d926e3ecb7dabfc3b1ada5d05ed003f01d666346a7b83317` |
| QLever Wikidata SPARQL: company P452 (batch 2, 57 items) | 2026-12-16T06:05:28Z | 21,651 | `377e6f584712963f335e9488593e08e4c424d12b116b7eaafcb4fab7d049e30b` |
| QLever Wikidata SPARQL: company P17 (batch 1, 120 items) | 2026-12-16T06:05:28Z | 30,621 | `a42f1a7d78e6560f6c331ad58b80b187e168c0dc6dcc9c5148da63ab0b5becd2` |
| QLever Wikidata SPARQL: company P17 (batch 2, 57 items) | 2026-12-16T06:05:29Z | 14,832 | `a80b3a46f7b6421f1d6a3167f739e2121764935ada2fe51114498adb3aa93ef8` |
| QLever Wikidata SPARQL: missing key company trace (2 QIDs) | 2026-12-16T06:05:30Z | 2,344 | `900505d76405507fb18e06dc30950f697cfb0a509c75739dae752f52e4674819` |
| QLever Wikidata SPARQL: university index (QID, sitelinks, label) [direct wikibase:sitelinks] | 2026-12-16T06:05:31Z | 122,034 | `cf582d5f26aca89f0421ff996c9bb14a4afdc2decb89cf3dbe329f2213331f71` |
| QLever Wikidata SPARQL: university P571 (batch 1, 120 items) | 2026-12-16T06:05:32Z | 60,234 | `8ae7973a087733a858147dd238a969e3cb29d2d9a863d8b739cac67d4e2619ba` |
| QLever Wikidata SPARQL: university P571 (batch 2, 80 items) | 2026-12-16T06:05:32Z | 38,392 | `2fb7fd3d9fe557065ecb602840c8ff1c9d812b50a7fcf330982451794698a060` |
| QLever Wikidata SPARQL: university P576 (batch 1, 120 items) | 2026-12-16T06:05:33Z | 122 | `f46e7838fccdd0ea6d317db03a384d93d751bfbbb94f3ef0ee9fe3b5ece85848` |
| QLever Wikidata SPARQL: university P576 (batch 2, 75 items) | 2026-12-16T06:05:33Z | 305 | `371ffc5f76d56d3bfdc1a493a83fa3b2d348a3d542653a5cdfec874c36b1d806` |
| QLever Wikidata SPARQL: university P31 (batch 1, 120 items) | 2026-12-16T06:05:34Z | 87,437 | `e62b525ea79b0cb79e085d61d019cfd3576316cb0bb86ffbc7fe21b63fd1f5d1` |
| QLever Wikidata SPARQL: university P31 (batch 2, 75 items) | 2026-12-16T06:05:34Z | 45,821 | `db6a16b4e548e40e0ae4c17ac7660b1c940fc94895b7d20c5451f0d20b680933` |
| QLever Wikidata SPARQL: university P17 (batch 1, 120 items) | 2026-12-16T06:05:35Z | 31,555 | `62d5cdcbe4dfeb260602734e1f81a4e08a1440ff2b2ba278a74505b6ec6caa2b` |
| QLever Wikidata SPARQL: university P17 (batch 2, 75 items) | 2026-12-16T06:05:35Z | 18,549 | `9b12a7b974118a939c9db78f0fe94a04190d74deac893656dd0824b7157b6266` |
| QLever Wikidata SPARQL: missing key university trace (1 QIDs) | 2026-12-16T06:05:37Z | 524 | `1e683ad9ebafee1f8f41af41215ee24ac6320ab48cfc1cd9fe69df0ac8aee11b` |
| QLever Wikidata SPARQL: football club index (QID, sitelinks, label) [direct wikibase:sitelinks] | 2026-12-16T06:05:37Z | 187,240 | `0b95715803430a0391ce37b32d5608b701ccc672e4f7561b7c101aedae857903` |
| QLever Wikidata SPARQL: football club P571 (batch 1, 120 items) | 2026-12-16T06:05:38Z | 60,492 | `052778f3a214211a9ad916cabad332183f95cc68f0e4cb8828e84b7814a16d0a` |
| QLever Wikidata SPARQL: football club P571 (batch 2, 80 items) | 2026-12-16T06:05:39Z | 37,847 | `a31fcd60aa79480ee9ca5326483b687b4dba1e07cefae0e9caf65c6db123e00e` |
| QLever Wikidata SPARQL: football club P576 (batch 1, 120 items) | 2026-12-16T06:05:39Z | 121 | `f5c243b2e62cd428f06d01f5f23ce7ad8836b171b95088317643d0e700a7f920` |
| QLever Wikidata SPARQL: football club P576 (batch 2, 70 items) | 2026-12-16T06:05:41Z | 121 | `2a0f70bb926643732c82118fc7a0a0fe4e755f04540a066363fc3b7fb2ae32ca` |
| QLever Wikidata SPARQL: football club STATEMENTS (batch 1, 120 items) | 2026-12-16T06:05:41Z | 19,631 | `b3f3adc850e8489b82f803279352ac8cffe01c548746ee38d29a36adf99fbf6c` |
| QLever Wikidata SPARQL: football club STATEMENTS (batch 2, 70 items) | 2026-12-16T06:05:42Z | 11,500 | `d7ea81012239f782d124ab2236c1d7786b20fd6388db31896136d77ee5d83815` |
| QLever Wikidata SPARQL: football club P31 (batch 1, 120 items) | 2026-12-16T06:05:42Z | 37,058 | `4aa2a1526b1021cde402a8a2b0dc369d1684e7a8a651d11c646227ab0f5514fa` |
| QLever Wikidata SPARQL: football club P31 (batch 2, 70 items) | 2026-12-16T06:05:45Z | 21,595 | `f8f6184f20a95ef335be693e14521078ece97ec2652f116921b1ece926ef99f8` |
| QLever Wikidata SPARQL: football club P17 (batch 1, 120 items) | 2026-12-16T06:05:45Z | 29,236 | `92c315f7b611bb9b1aabd9d9d42c638386439e9c6554508c1fd314a54a8389fe` |
| QLever Wikidata SPARQL: football club P17 (batch 2, 70 items) | 2026-12-16T06:05:46Z | 17,076 | `e3fae18aaa9ba69d7e3fe3973f8b58cf2a3f9cccdc73f7d00ac7ee2db03fae31` |
| QLever Wikidata SPARQL: missing key football club trace (1 QIDs) | 2026-12-16T06:05:49Z | 511 | `5ad30b8aa1d6a537acbc39b17d3b8df7b0f7ed5b3ff27fcb2023a6f868d93742` |
| QLever Wikidata SPARQL: person index (QID, sitelinks, label) [direct wikibase:sitelinks] | 2026-12-16T06:05:50Z | 445,636 | `faf5ae2d4ce6e86ad5980e50a6c53430d3186dacfd2eb52edec6af241b7c0a3d` |
| QLever Wikidata SPARQL: person P569 (batch 1, 120 items) | 2026-12-16T06:05:51Z | 83,346 | `48c5183de00194a5d30b050a69534d8258f8a5af21c068517dea302a53274cbc` |
| QLever Wikidata SPARQL: person P569 (batch 2, 120 items) | 2026-12-16T06:05:51Z | 69,924 | `bb59c41a1adb94a93264dad027a677d711daf69d30f694ba9424645f9181c4bf` |
| QLever Wikidata SPARQL: person P569 (batch 3, 120 items) | 2026-12-16T06:05:52Z | 80,395 | `8c4ab614a07b1fb50afddf81bc60b11030774f6d8561d9ba47fee8a2a975d3dc` |
| QLever Wikidata SPARQL: person STATEMENTS (batch 1, 120 items) | 2026-12-16T06:05:52Z | 19,564 | `79069967a9232b64266738421d36b75a796de02041caf374f4069eb8dc6bf995` |
| QLever Wikidata SPARQL: person STATEMENTS (batch 2, 120 items) | 2026-12-16T06:05:53Z | 19,610 | `a23cb3a71fa8703d6d4d7b9db825bb24b3a868f924c4adfc23b0f7207d36699e` |
| QLever Wikidata SPARQL: person STATEMENTS (batch 3, 63 items) | 2026-12-16T06:05:55Z | 10,371 | `b1879b5d5ec630fa2d40f22389795dec805e991cf7afac3ea99c3de475e5204d` |
| QLever Wikidata SPARQL: person P31 (batch 1, 120 items) | 2026-12-16T06:05:56Z | 23,893 | `01abbb1547758266b08637fc024f24b7ebb99eff2ecef921a0f87fd4cf1d8f79` |
| QLever Wikidata SPARQL: person P31 (batch 2, 120 items) | 2026-12-16T06:05:56Z | 23,941 | `ba24c86f3999376d30666149b166f29016286928100ff3ce94ee0b3e1fb575f5` |
| QLever Wikidata SPARQL: person P31 (batch 3, 63 items) | 2026-12-16T06:05:56Z | 12,651 | `e01ee19b64a4c8ca0e7e19cc4be6eaf4693a41630398550e7487e975a75a6d09` |
| QLever Wikidata SPARQL: person P106 (batch 1, 120 items) | 2026-12-16T06:05:59Z | 242,684 | `e55f587ac64a07b211af1cc4521c81c496b10cbfb9e51d03cba810d230705073` |
| QLever Wikidata SPARQL: person P106 (batch 2, 120 items) | 2026-12-16T06:06:00Z | 192,844 | `50fa291f346f615486ba8983c5aba97cfa55f69ec4f1fe98aaeb4a47773ef1b8` |
| QLever Wikidata SPARQL: person P106 (batch 3, 63 items) | 2026-12-16T06:06:00Z | 96,687 | `0730ab65326f9d197295e6e1e869cae6f6b72396df9eafab2ddec79f51605cc1` |
| QLever Wikidata SPARQL: person P39 (batch 1, 120 items) | 2026-12-16T06:06:01Z | 73,915 | `d8a9c4968782c1642423f863cb6ec885a5077f6842e2880f80ca9f612b2f6fa7` |
| QLever Wikidata SPARQL: person P39 (batch 2, 120 items) | 2026-12-16T06:06:03Z | 56,992 | `428a25c79b880c38e7f6b73734c8e3148aae371335dc5df53d58c3967206ed4b` |
| QLever Wikidata SPARQL: person P39 (batch 3, 63 items) | 2026-12-16T06:06:03Z | 34,514 | `2cc91a733f2181cd58b033f4df7cbb6b63c1824a4a1d4c9678b23657bba29248` |
| QLever Wikidata SPARQL: person P27 (batch 1, 120 items) | 2026-12-16T06:06:04Z | 47,515 | `3c1b3db50d2b99090c338c426f19fc991c46aea74f3b5136beb2f40dfb6642da` |
| QLever Wikidata SPARQL: person P27 (batch 2, 120 items) | 2026-12-16T06:06:05Z | 44,443 | `ec82db38439706c7388a3eb84149cf8ed3763539ec2a89f58301a106a03e0d03` |
| QLever Wikidata SPARQL: person P27 (batch 3, 63 items) | 2026-12-16T06:06:07Z | 25,315 | `c1d69f3e29e87de25385089759efd824026e3b05f2da0ca567ebb29c803dadc2` |
| QLever Wikidata SPARQL: person P19-P17 (batch 1, 120 items) | 2026-12-16T06:06:07Z | 34,700 | `4165bd5f4214c5455fa8163fc73b1ccebb17bbb7acbcf7e00ee56df64c2c57bd` |
| QLever Wikidata SPARQL: person P19-P17 (batch 2, 120 items) | 2026-12-16T06:06:08Z | 31,701 | `14a36b15b5d3788bdb9b13415039d06e4c42964e54d52cae8bda608f0eda049a` |
| QLever Wikidata SPARQL: person P19-P17 (batch 3, 63 items) | 2026-12-16T06:06:10Z | 15,719 | `2927726d9d60b1cab3e2823a6d483b3fd5b83f79ce1d6ff84cd68b44534a7407` |

## SPARQL attempts (QLever)

- QLever Wikidata SPARQL: company index (QID, sitelinks, label) [direct wikibase:sitelinks]: 1276 rows (HTTP 200)
- QLever Wikidata SPARQL: company P571 (batch 1, 120 items): 148 rows (HTTP 200)
- QLever Wikidata SPARQL: company P571 (batch 2, 80 items): 94 rows (HTTP 200)
- QLever Wikidata SPARQL: company P576 (batch 1, 120 items): 3 rows (HTTP 200)
- QLever Wikidata SPARQL: company P576 (batch 2, 57 items): 2 rows (HTTP 200)
- QLever Wikidata SPARQL: company P31 (batch 1, 120 items): 444 rows (HTTP 200)
- QLever Wikidata SPARQL: company P31 (batch 2, 57 items): 181 rows (HTTP 200)
- QLever Wikidata SPARQL: company P452 (batch 1, 120 items): 240 rows (HTTP 200)
- QLever Wikidata SPARQL: company P452 (batch 2, 57 items): 96 rows (HTTP 200)
- QLever Wikidata SPARQL: company P17 (batch 1, 120 items): 125 rows (HTTP 200)
- QLever Wikidata SPARQL: company P17 (batch 2, 57 items): 60 rows (HTTP 200)
- QLever Wikidata SPARQL: missing key company trace (2 QIDs): 6 rows (HTTP 200)
- QLever Wikidata SPARQL: university index (QID, sitelinks, label) [direct wikibase:sitelinks]: 512 rows (HTTP 200)
- QLever Wikidata SPARQL: university P571 (batch 1, 120 items): 132 rows (HTTP 200)
- QLever Wikidata SPARQL: university P571 (batch 2, 80 items): 84 rows (HTTP 200)
- QLever Wikidata SPARQL: university P576 (batch 1, 120 items): 0 rows (HTTP 200)
- QLever Wikidata SPARQL: university P576 (batch 2, 75 items): 1 rows (HTTP 200)
- QLever Wikidata SPARQL: university P31 (batch 1, 120 items): 390 rows (HTTP 200)
- QLever Wikidata SPARQL: university P31 (batch 2, 75 items): 204 rows (HTTP 200)
- QLever Wikidata SPARQL: university P17 (batch 1, 120 items): 129 rows (HTTP 200)
- QLever Wikidata SPARQL: university P17 (batch 2, 75 items): 75 rows (HTTP 200)
- QLever Wikidata SPARQL: missing key university trace (1 QIDs): 1 rows (HTTP 200)
- QLever Wikidata SPARQL: football club index (QID, sitelinks, label) [direct wikibase:sitelinks]: 816 rows (HTTP 200)
- QLever Wikidata SPARQL: football club P571 (batch 1, 120 items): 133 rows (HTTP 200)
- QLever Wikidata SPARQL: football club P571 (batch 2, 80 items): 83 rows (HTTP 200)
- QLever Wikidata SPARQL: football club P576 (batch 1, 120 items): 0 rows (HTTP 200)
- QLever Wikidata SPARQL: football club P576 (batch 2, 70 items): 0 rows (HTTP 200)
- QLever Wikidata SPARQL: football club STATEMENTS (batch 1, 120 items): 120 rows (HTTP 200)
- QLever Wikidata SPARQL: football club STATEMENTS (batch 2, 70 items): 70 rows (HTTP 200)
- QLever Wikidata SPARQL: football club P31 (batch 1, 120 items): 165 rows (HTTP 200)
- QLever Wikidata SPARQL: football club P31 (batch 2, 70 items): 96 rows (HTTP 200)
- QLever Wikidata SPARQL: football club P17 (batch 1, 120 items): 120 rows (HTTP 200)
- QLever Wikidata SPARQL: football club P17 (batch 2, 70 items): 70 rows (HTTP 200)
- QLever Wikidata SPARQL: missing key football club trace (1 QIDs): 1 rows (HTTP 200)
- QLever Wikidata SPARQL: person index (QID, sitelinks, label) [direct wikibase:sitelinks]: 1952 rows (HTTP 200)
- QLever Wikidata SPARQL: person P569 (batch 1, 120 items): 184 rows (HTTP 200)
- QLever Wikidata SPARQL: person P569 (batch 2, 120 items): 154 rows (HTTP 200)
- QLever Wikidata SPARQL: person P569 (batch 3, 120 items): 177 rows (HTTP 200)
- QLever Wikidata SPARQL: person STATEMENTS (batch 1, 120 items): 120 rows (HTTP 200)
- QLever Wikidata SPARQL: person STATEMENTS (batch 2, 120 items): 120 rows (HTTP 200)
- QLever Wikidata SPARQL: person STATEMENTS (batch 3, 63 items): 63 rows (HTTP 200)
- QLever Wikidata SPARQL: person P31 (batch 1, 120 items): 120 rows (HTTP 200)
- QLever Wikidata SPARQL: person P31 (batch 2, 120 items): 120 rows (HTTP 200)
- QLever Wikidata SPARQL: person P31 (batch 3, 63 items): 63 rows (HTTP 200)
- QLever Wikidata SPARQL: person P106 (batch 1, 120 items): 1159 rows (HTTP 200)
- QLever Wikidata SPARQL: person P106 (batch 2, 120 items): 918 rows (HTTP 200)
- QLever Wikidata SPARQL: person P106 (batch 3, 63 items): 460 rows (HTTP 200)
- QLever Wikidata SPARQL: person P39 (batch 1, 120 items): 317 rows (HTTP 200)
- QLever Wikidata SPARQL: person P39 (batch 2, 120 items): 247 rows (HTTP 200)
- QLever Wikidata SPARQL: person P39 (batch 3, 63 items): 147 rows (HTTP 200)
- QLever Wikidata SPARQL: person P27 (batch 1, 120 items): 206 rows (HTTP 200)
- QLever Wikidata SPARQL: person P27 (batch 2, 120 items): 191 rows (HTTP 200)
- QLever Wikidata SPARQL: person P27 (batch 3, 63 items): 108 rows (HTTP 200)
- QLever Wikidata SPARQL: person P19-P17 (batch 1, 120 items): 145 rows (HTTP 200)
- QLever Wikidata SPARQL: person P19-P17 (batch 2, 120 items): 130 rows (HTTP 200)
- QLever Wikidata SPARQL: person P19-P17 (batch 3, 63 items): 64 rows (HTTP 200)

## Categories

### companies-founded — Famous Companies: Year Founded

- Items: **120** (allowed 110–130)
- sourceNote: Founding year — Wikidata P571 (inception, exact year; preferred-rank years first, else all values within 2 years) via QLever; sector P452 and country P17 (REST Countries short names). Businesses, companies, public companies, enterprises, multinationals, conglomerates and corporations (P31 Q4830453 / Q783794 / Q891723 / Q6881511 / Q161726 / Q778575 / Q167037) with ≥ 45 sitelinks, founded 1700–2020; dissolved companies (P576), government bodies, universities, sports clubs, political parties, newspapers and other media outlets, websites and online databases, names with a year or parentheses and same-named rivals excluded. Retrieved 2026-12-16.
- drawRules: `{"allowEqual": false, "minGapAbs": 1}`
- normalSort: `asc` (asc: Oldest → Newest; desc: Newest → Oldest)
- Stage 1 index rows: 1276; distinct items: 411; stage 2 asked for the top 200 only (limit 200); exact year in range: 177; lowest kept sitelinks: 63
- Stage 2: 10 flat VALUES query(ies), no UNION (QIDs asked per property: P571 200, P576 177, P31 177, P452 177, P17 177); 4 country entries without an ISO or historical-state match kept the Wikidata label

**Key item check**

| check | result | item |
|---|---|---|
| Apple | PASS | Apple Inc. — Tech · USA — 1976 |
| Microsoft | PASS | Microsoft — Industrial · USA — 1975 |
| Nintendo | FAIL | not in pool: P571 values differ by more than 2 years — Nintendo 1889 / 1947 |
| Toyota | PASS | Toyota — Automotive · Japan — 1937 |
| Coca-Cola | PASS | The Coca-Cola Company — Consumer goods · USA — 1886 |
| IKEA | FAIL | not in pool: not in the stage-1 index: none of its P31 classes is in the class list Q4830453 / Q891723 / Q783794 / Q6881511 / Q161726 / Q778575 / Q167037 |
| LEGO | FAIL | not in pool: not in the stage-1 index: none of its P31 classes is in the class list Q4830453 / Q891723 / Q783794 / Q6881511 / Q161726 / Q778575 / Q167037 |
| Sony | PASS | Sony Group — Tech · Japan — 1946 |
| Samsung | FAIL | not in pool: passed every check, but the pool was already full (120 items) |
| Nike | PASS | Nike — Fashion · USA — 1964 |
| Procter & Gamble | PASS | Procter & Gamble — Consumer goods · USA — 1837 |
| Siemens | PASS | Siemens — Tech · Germany — 1847 |

**Missing key item trace**

| check | QID | label | P31 | reason |
|---|---|---|---|---|
| Nintendo | Q8093 | Nintendo | not asked (no exact year in range) | P571 values differ by more than 2 years — Nintendo 1889 / 1947 |
| IKEA | Q54078 | IKEA | brand, furniture store chain | not in the stage-1 index: none of its P31 classes is in the class list Q4830453 / Q891723 / Q783794 / Q6881511 / Q161726 / Q778575 / Q167037 |
| LEGO | Q1063455 | The Lego Group | privately held company | not in the stage-1 index: none of its P31 classes is in the class list Q4830453 / Q891723 / Q783794 / Q6881511 / Q161726 / Q778575 / Q167037 |
| Samsung | Q20718 | Samsung Electronics | business, enterprise, organization, public company | passed every check, but the pool was already full (120 items) |

**Must-be-excluded check**

| item | result |
|---|---|
| Lehman Brothers | PASS — not in pool |
| Enron | PASS — not in pool |
| Pan Am | PASS — not in pool |
| The New York Times | PASS — not in pool |
| BBC | PASS — not in pool |
| IMDb | FAIL — still in pool (1990) |

**Lowest 3**

| label | sub | display | sourceRef |
|---|---|---|---|
| Guinness | Ireland | 1759 | Wikidata Q194297 P571 |
| Procter & Gamble | Consumer goods · USA | 1837 | Wikidata Q212405 P571 |
| Siemens | Tech · Germany | 1847 | Wikidata Q81230 P571 |

**Highest 3**

| label | sub | display | sourceRef |
|---|---|---|---|
| Togg | Automotive · Turkey | 2018 | Wikidata Q6039733 P571 |
| Bamboo Airways | Vietnam | 2018 | Wikidata Q51779763 P571 |
| Alphabet Inc. | Tech · USA | 2015 | Wikidata Q20800404 P571 |

**Random 6 samples**

| label | sub | display | sourceRef |
|---|---|---|---|
| TV Azteca | Media · Mexico | 1993 | Wikidata Q1281055 P571 |
| Visa Inc. | Finance · USA | 1958 | Wikidata Q328840 P571 |
| Ford Motor Company | Automotive · USA | 1903 | Wikidata Q44294 P571 |
| Unilever | Consumer goods · UK / Netherlands | 1929 | Wikidata Q157062 P571 |
| AMD | Tech · USA | 1969 | Wikidata Q128896 P571 |
| Dell Inc. | Tech · USA | 1989 | Wikidata Q30873 P571 |

**Excluded during verification (not draw-rule related)**

- Dissolved or closed (P576): 4 — Motorola, Sun Microsystems, Alexa Internet, Sony Mobile Communications
- Government body or public agency (P31): 2 — Reuters: news agency, Qantas Airways: Australian Government body
- Newspaper, magazine or media outlet (P31): 1 — Seoul Broadcasting System: radio network
- No exact year (P571, time precision ≥ 9): 3 — General Electric, Aston Martin Lagonda, Chevron Corporation
- Non-profit, international or religious organisation (P31): 1 — OpenAI: nonprofit organization
- P571 values differ by more than 2 years: 14 — Nintendo 1889 / 1947, Adidas AG 1924 / 1949, Lufthansa 1926 / 1953, Walmart 1962 / 1969, VfL Wolfsburg 1945 / 2001, Škoda Auto 1895 / 1990, American Airlines 1926 / 1936, Mitsubishi 1870 / 1950, Cisco 1984 / 2021, Saudi Aramco 1932 / 1933 / 1988, Mastercard 1966 / 1979, JPMorgan Chase 1968 / 2000, WarnerMedia 1990 / 2016, Czech Airlines 1923 / 1992
- Sports club or team (P31): 3 — Juventus FC: association football club, AFC Ajax: association football club, Major League Soccer: association football league
- Website or online database, not a company (P31): 4 — eBay: classified advertising website, Tumblr: website, Alibaba Group: website, Coursera: website
- Year outside 1700–2020: 6 — East India Company 1600, Dutch East India Company 1602, Bank of England 1694, Tata Motors Limited 2024, Anthropic 2021, Warner Bros. Discovery 2022

**Null/broken record test: PASS — 0 null or broken records**

### universities-founded — World Universities: Year Founded

- Items: **120** (allowed 100–130)
- sourceNote: Founding year — Wikidata P571 (inception, exact year; preferred-rank years first, else all values within 2 years) via QLever; country P17 (REST Countries short names). Universities (P31 Q3918 / Q875538 / Q902104 / Q15936437 / Q23002054 / Q62078547) with ≥ 40 sitelinks, founded 1000–2020; closed universities (P576), faculties, departments, schools, pure research institutes and university systems, names with a year or parentheses and same-named rivals excluded. Retrieved 2026-12-16.
- drawRules: `{"allowEqual": false, "minGapAbs": 1}`
- normalSort: `asc` (asc: Oldest → Newest; desc: Newest → Oldest)
- Stage 1 index rows: 512; distinct items: 297; stage 2 asked for the top 200 only (limit 200); exact year in range: 195; lowest kept sitelinks: 56
- Stage 2: 8 flat VALUES query(ies), no UNION (QIDs asked per property: P571 200, P576 195, P31 195, P17 195); 5 country entries without an ISO or historical-state match kept the Wikidata label

**Key item check**

| check | result | item |
|---|---|---|
| University of Oxford | PASS | University of Oxford — UK — 1096 |
| University of Bologna | PASS | University of Bologna — Italy — 1088 |
| Harvard University | PASS | Harvard University — USA — 1636 |
| Massachusetts Institute of Technology | PASS | Massachusetts Institute of Technology — USA — 1861 |
| Stanford University | PASS | Stanford University — USA — 1885 |
| University of Tokyo | FAIL | not in pool: not in the stage-1 index: none of its P31 classes is in the class list Q3918 / Q875538 / Q902104 / Q15936437 / Q23002054 / Q62078547 |
| Sorbonne University | FAIL | not in pool: ranked #273 in the stage-1 index; stage 2 asks only the top 200 candidates |
| Johns Hopkins University | PASS | Johns Hopkins University — USA — 1876 |
| University of Amsterdam | PASS | University of Amsterdam — Netherlands — 1632 |
| Northwestern University | PASS | Northwestern University — USA — 1851 |

**Missing key item trace**

| check | QID | label | P31 | reason |
|---|---|---|---|---|
| University of Tokyo | Q7842 | University of Tokyo | national university | not in the stage-1 index: none of its P31 classes is in the class list Q3918 / Q875538 / Q902104 / Q15936437 / Q23002054 / Q62078547 |
| Sorbonne University | Q41497113 | Sorbonne University | not asked (no exact year in range) | ranked #273 in the stage-1 index; stage 2 asks only the top 200 candidates |

**Must-be-excluded check**

| item | result |
|---|---|
| University of Paris | PASS — not in pool |
| Harvard Medical School | PASS — not in pool |

**Lowest 3**

| label | sub | display | sourceRef |
|---|---|---|---|
| University of Bologna | Italy | 1088 | Wikidata Q131262 P571 |
| University of Oxford | UK | 1096 | Wikidata Q34433 P571 |
| University of Cambridge | UK | 1209 | Wikidata Q35794 P571 |

**Highest 3**

| label | sub | display | sourceRef |
|---|---|---|---|
| Paris-Saclay University | France | 2019 | Wikidata Q109409389 P571 |
| University of Pula | Croatia | 2006 | Wikidata Q633782 P571 |
| University of Versailles Saint-Quentin-en-Yvelines | France | 1991 | Wikidata Q186638 P571 |

**Random 6 samples**

| label | sub | display | sourceRef |
|---|---|---|---|
| University of Chile | Chile | 1842 | Wikidata Q232141 P571 |
| Brown University | USA | 1765 | Wikidata Q49114 P571 |
| University of Vienna | Austria | 1365 | Wikidata Q165980 P571 |
| Baku State University | Azerbaijan / Russia | 1919 | Wikidata Q1633799 P571 |
| University of Padua | Italy | 1222 | Wikidata Q193510 P571 |
| Harvard University | USA | 1636 | Wikidata Q13371 P571 |

**Excluded during verification (not draw-rule related)**

- Faculty, department or school of a university (P31): 2 — King's College London: constituent college, ESCP Business School: business school
- No exact year (P571, time precision ≥ 9): 1 — Nalanda mahavihara
- P571 values differ by more than 2 years: 3 — Federal University of Science and Innovation of Minas Gerais 1910 / 1934, Istanbul University 1453 / 1846 / 1933, University of California, Santa Barbara 1891 / 1909
- Year outside 1000–2020: 1 — University of al-Qarawiyyin 859

**Null/broken record test: PASS — 0 null or broken records**

### football-clubs-founded — Football Clubs: Year Founded

- Items: **120** (allowed 100–130)
- sourceNote: Founding year — Wikidata P571 (inception, exact year, all values within 2 years) via QLever; country P17 (REST Countries short names). Association football clubs and men's teams (P31 Q476028 / Q15944511 / Q103229495) with ≥ 40 sitelinks and ≥ 55 Wikidata statements (bot-inflated sitelinks), founded 1850–2020; national teams, women's, youth and reserve teams, dissolved clubs (P576), names with a four-digit year or parentheses and same-named rivals excluded. Retrieved 2026-12-16.
- drawRules: `{"allowEqual": false, "minGapAbs": 1}`
- normalSort: `asc` (asc: Oldest → Newest; desc: Newest → Oldest)
- Stage 1 index rows: 816; distinct items: 675; stage 2 asked for the top 200 only (limit 200); exact year in range: 190; lowest kept sitelinks: 68
- Stage 2: 10 flat VALUES query(ies), no UNION (QIDs asked per property: P571 200, P576 190, STATEMENTS 190, P31 190, P17 190); 4 country entries without an ISO or historical-state match kept the Wikidata label
- Statements filter (wikibase:statements ≥ 55): 190 of 190 counts received

**Key item check**

| check | result | item |
|---|---|---|
| Real Madrid | FAIL | not in pool: passed every check, but the pool was already full (120 items) |
| FC Barcelona | PASS | FC Barcelona — Spain — 1899 |
| Manchester United | PASS | Manchester United F.C. — UK — 1878 |
| Liverpool | PASS | Liverpool F.C. — UK — 1892 |
| Bayern Munich | PASS | FC Bayern Munich — Germany — 1900 |
| AC Milan | PASS | AC Milan — Italy — 1899 |
| Juventus | PASS | Juventus FC — Italy — 1897 |
| Galatasaray | PASS | Galatasaray S.K. — Turkey — 1905 |
| Boca Juniors | FAIL | not in pool: not in the stage-1 index: none of its P31 classes is in the class list Q476028 / Q15944511 / Q103229495 |
| FC Schalke 04 | PASS | Schalke 04 — Germany — 1904 |
| Napoli | FAIL | not in pool: P571 values differ by more than 2 years — SSC Napoli 1926 / 2004 |
| Sevilla | FAIL | not in pool: P571 values differ by more than 2 years — Sevilla FC 1890 / 1905 |

**Missing key item trace**

| check | QID | label | P31 | reason |
|---|---|---|---|---|
| Real Madrid | Q8682 | Real Madrid Club de Fútbol | association football club | passed every check, but the pool was already full (120 items) |
| Boca Juniors | Q170703 | Boca Juniors | sports club | not in the stage-1 index: none of its P31 classes is in the class list Q476028 / Q15944511 / Q103229495 |
| Napoli | Q2641 | SSC Napoli | not asked (no exact year in range) | P571 values differ by more than 2 years — SSC Napoli 1926 / 2004 |
| Sevilla | Q10329 | Sevilla FC | not asked (no exact year in range) | P571 values differ by more than 2 years — Sevilla FC 1890 / 1905 |

**Must-be-excluded check**

| item | result |
|---|---|
| TSV 1860 Munich | PASS — not in pool |
| TSG 1899 Hoffenheim | PASS — not in pool |
| Brazil national football team | PASS — not in pool |
| FC Barcelona Femení | PASS — not in pool |
| DFK Dainava | PASS — not in pool |
| FK Panevėžys | PASS — not in pool |
| FC Džiugas | PASS — not in pool |
| FK Riteriai | PASS — not in pool |

**Lowest 3**

| label | sub | display | sourceRef |
|---|---|---|---|
| Stoke City F.C. | UK | 1863 | Wikidata Q18736 P571 |
| Nottingham Forest F.C. | UK | 1865 | Wikidata Q19490 P571 |
| Reading F.C. | UK | 1871 | Wikidata Q18729 P571 |

**Highest 3**

| label | sub | display | sourceRef |
|---|---|---|---|
| RB Leipzig | Germany | 2009 | Wikidata Q702455 P571 |
| Torino FC | Italy | 2005 | Wikidata Q2768 P571 |
| Paris Saint-Germain FC | France | 1970 | Wikidata Q483020 P571 |

**Random 6 samples**

| label | sub | display | sourceRef |
|---|---|---|---|
| Hamburger SV | Germany | 1887 | Wikidata Q51974 P571 |
| Real Madrid Club de Fútbol | Spain | 1902 | Wikidata Q8682 P571 |
| FC Bayern Munich | Germany | 1900 | Wikidata Q15789 P571 |
| Valencia CF | Spain | 1919 | Wikidata Q10333 P571 |
| Brentford F.C. | UK | 1889 | Wikidata Q19571 P571 |
| Hertha BSC | Germany | 1892 | Wikidata Q102720 P571 |

**Excluded during verification (not draw-rule related)**

- Few Wikidata statements (< 55): sitelinks inflated by bot-made articles: 16 — Coritiba F.C. 35, Club Social y Deportivo Colo-Colo 43, Persepolis F.C. 35, FK Žalgiris 51, FK Kauno Žalgiris 29, FK Panevėžys 26, FK Sūduva 37, FK Riteriai 34, FK Banga Gargždai 21, FC Augsburg 44, FC Hegelmann 22, DFK Dainava 28, FA Šiauliai 20, FC Džiugas 18, GNK Dinamo Zagreb 53, FK Jonava 25
- Name contains a four-digit year (would give the answer away): 3 — Bologna F.C. 1909, Parma Calcio 1913, TSG 1899 Hoffenheim
- P571 values differ by more than 2 years: 10 — SSC Napoli 1926 / 2004, Palermo F.C. 1900 / 1920 / 1928 / 1941 / 1987 / 2019, ACF Fiorentina 1926 / 2002, Atalanta BC 1907 / 1920, Sevilla FC 1890 / 1905, VfL Wolfsburg 1945 / 2001, US Sassuolo Calcio 1920 / 1974, Hellas Verona FC 1903 / 1991, Levante UD 1909 / 1939, Sociedad Deportiva Compostela 1928 / 1962

**Null/broken record test: PASS — 0 null or broken records**

### famous-people-born — Famous People: Birth Year

- Items: **125** (allowed 120–130)
- sourceNote: Birth year — Wikidata P569 (date of birth, exact year, all values within 1 year) via QLever; occupation P106 and country of citizenship P27 (historical states mapped to today's country; else country of the place of birth P19/P17; REST Countries short names). Humans (P31 Q5) with ≥ 110 sitelinks and ≥ 75 Wikidata statements, born 1400–1995, whose occupations are in science, arts, literature, music, philosophy, sport, exploration, film, business or history; heads of state or government (P39), monarchs, dictators, revolutionaries, religious figures, mainly political or military figures, fictional or legendary figures and same-named rivals excluded. Retrieved 2026-12-16.
- drawRules: `{"allowEqual": false, "minGapAbs": 1}`
- normalSort: `asc` (asc: Oldest → Newest; desc: Newest → Oldest)
- Stage 1 index rows: 1952; distinct items: 1103; stage 2 asked for the top 360 only (limit 360); exact year in range: 303; lowest kept sitelinks: 181
- Stage 2: 21 flat VALUES query(ies), no UNION (QIDs asked per property: P569 360, STATEMENTS 303, P31 303, P106 303, P39 303, P27 303, P19-P17 303); 77 country entries without an ISO or historical-state match kept the Wikidata label
- Statements filter (wikibase:statements ≥ 75): 303 of 303 counts received

**Key item check**

| check | result | item |
|---|---|---|
| Leonardo da Vinci | PASS | Leonardo da Vinci — Polymath · Italy — 1452 |
| Albert Einstein | PASS | Albert Einstein — Philosopher · Germany — 1879 |
| Isaac Newton | PASS | Isaac Newton — Philosopher · UK — 1643 |
| William Shakespeare | PASS | William Shakespeare — Playwright · UK — 1564 |
| Marie Curie | PASS | Marie Curie — Physicist · France — 1867 |
| Wolfgang Amadeus Mozart | PASS | Wolfgang Amadeus Mozart — Composer · Austria — 1756 |
| Nikola Tesla | PASS | Nikola Tesla — Physicist · USA / Hungary — 1856 |
| Lionel Messi | PASS | Lionel Messi — Footballer · Argentina — 1987 |
| Immanuel Kant | PASS | Immanuel Kant — Philosopher · Germany — 1724 |
| Nicolaus Copernicus | PASS | Nicolaus Copernicus — Philosopher · Poland — 1473 |
| Alan Turing | PASS | Alan Turing — Computer scientist · UK — 1912 |
| Victor Hugo | PASS | Victor Hugo — Playwright · France — 1802 |
| Yuri Gagarin | PASS | Yuri Gagarin — Astronaut · Russia — 1934 |
| Niccolò Machiavelli | PASS | Niccolò Machiavelli — Philosopher · Italy — 1469 |

**Must-be-excluded check**

| item | result |
|---|---|
| Adolf Hitler | PASS — not in pool |
| Joseph Stalin | PASS — not in pool |
| Napoleon | PASS — not in pool |
| Jesus | PASS — not in pool |
| Muhammad | PASS — not in pool |
| Elizabeth II | PASS — not in pool |
| Sherlock Holmes | PASS — not in pool |
| Corbin Bleu | FAIL — still in pool (1989) |

**Lowest 3**

| label | sub | display | sourceRef |
|---|---|---|---|
| Johannes Gutenberg | Inventor · Germany | 1400 | Wikidata Q8958 P569 |
| Christopher Columbus | Explorer · Italy | 1451 | Wikidata Q7322 P569 |
| Leonardo da Vinci | Polymath · Italy | 1452 | Wikidata Q762 P569 |

**Highest 3**

| label | sub | display | sourceRef |
|---|---|---|---|
| Justin Bieber | Singer · Canada | 1994 | Wikidata Q34086 P569 |
| Taylor Swift | Composer · USA | 1989 | Wikidata Q26876 P569 |
| Corbin Bleu | Actor · USA | 1989 | Wikidata Q4617 P569 |

**Random 6 samples**

| label | sub | display | sourceRef |
|---|---|---|---|
| René Descartes | Philosopher · France | 1596 | Wikidata Q9191 P569 |
| Franz Kafka | Poet · Czechia | 1883 | Wikidata Q905 P569 |
| Victor Hugo | Playwright · France | 1802 | Wikidata Q535 P569 |
| Gottfried Wilhelm Leibniz | Philosopher · Germany | 1646 | Wikidata Q9047 P569 |
| Marilyn Monroe | Actor · USA | 1926 | Wikidata Q4616 P569 |
| Friedrich Nietzsche | Philosopher · Germany | 1844 | Wikidata Q9358 P569 |

**Excluded during verification (not draw-rule related)**

- Few Wikidata statements (< 75): sitelinks inflated by bot-made articles: 1 — Sung Jae-gi 29
- Head of state or government (P39): 37 — Barack Obama: President of the United States, Donald Trump: President of the United States, Adolf Hitler: president of Germany, Vladimir Putin: President of Russia, Ronald Reagan: President of the United States, Nelson Mandela: President of South Africa, Abraham Lincoln: President of the United States, George W. Bush: President of the United States, Joe Biden: President of the United States, Winston Churchill: Prime Minister of the United Kingdom, John F. Kennedy: President of the United States, Franklin Delano Roosevelt: Governor-General of the Philippines, Bill Clinton: President of the United States, Thomas Jefferson: President of the United States, Charles de Gaulle: President of the French Republic, Angela Merkel: Federal Chancellor of Germany, François Hollande: President of the French Republic, Volodymyr Zelenskyy: President of Ukraine, Margaret Thatcher: Prime Minister of the United Kingdom, Emmanuel Macron: President of the French Republic, Mikhail Gorbachev: General Secretary of the Communist Party of the Soviet Union, Benito Mussolini: Prime Minister of the Kingdom of Italy, Jimmy Carter: President of the United States, Harry S. Truman: Governor-General of the Philippines, George H. W. Bush: President of the United States, … (+12 more)
- Mainly a political, military or religious figure (P106): 4 — Otto von Bismarck: diplomat, military officer, politician, Benjamin Franklin: diplomat, politician, Kamala Harris: lawyer, politician, James Cook: naval officer
- Monarch, dictator or revolutionary (P106): 16 — Karl Marx: revolutionary, Vladimir Lenin: revolutionary, Napoleon: emperor, Mahatma Gandhi: revolutionary, Joseph Stalin: revolutionary, George Washington: revolutionary, Mustafa Kemal Atatürk: revolutionary, Mao Zedong: revolutionary, Che Guevara: revolutionary, Fidel Castro: dictator, Friedrich Engels: revolutionary, Rosa Luxemburg: revolutionary, Elizabeth I of England: queen, Naruhito: monarch, Leon Trotsky: revolutionary, Louis XIV of France: monarch
- Monarch, pope or saint (title or regnal number in the name): 6 — Elizabeth II, Pope Francis, John Paul II, Benedict XVI, Charles III, Leo XIV
- No exact year (P569, time precision ≥ 9): 2 — Kalidasa, Seneca
- No occupation in science, arts, literature, music, philosophy, sport, exploration, film, business or history (P106): 1 — Hillary Clinton: autobiographer, diplomat, film producer
- P569 values differ by more than 1 year: 15 — Jesus Christ -7 / -2, Plato -429 / -427, Julius Caesar -102 / -100, The Buddha -623 / -563, Archimedes -287 / -286 / -285, Laozi -604 / -571, Pythagoras -582 / -580 / -575 / -572 / -571 / -570, Charlemagne 742 / 747 / 748, Vasco da Gama 1460 / 1469, Kim Jong-un 1982 / 1983 / 1984, Abu Nuwas 756 / 762, Murasaki Shikibu 970 / 972 / 973 / 974 / 975 / 978, Plutarch 45 / 46 / 47 / 50, Thales -640 / -639 / -634 / -630 / -625 / -624 / -620, Euripides -485 / -484 / -481 / -480
- Religious figure: prophet, saint or clergy (P106): 4 — Martin Luther: Catholic priest, Martin Luther King Jr.: cleric, Mother Teresa: Christian nun, Joan of Arc: religious leader
- Year outside 1400–1995: 40 — Aristotle -384, Confucius -551, Muhammad 571, Socrates -470, Dante Alighieri 1265, Alexander the Great -356, Augustus -63, Virgil -70, Augustine of Hippo 354, Sophocles -496, Marco Polo 1254, Genghis Khan 1162, Thomas Aquinas 1225, Ovid -43, Cicero -107, Euclid -323, Qin Shi Huang -259, Herodotus -484, Li Bai 701, Paul the Apostle 5, Avicenna 980, Geoffrey Chaucer 1343, Ashoka -304, Marcus Aurelius 121, Hippocrates -460, … (+15 more)

**Null/broken record test: PASS — 0 null or broken records**
