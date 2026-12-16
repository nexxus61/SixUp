# SixUp — Group 4A (World: Companies, Universities, Football Clubs, People) Verification Report

- Status: **PASSED**
- Generated (UTC): 2026-12-16T07:01:34Z
- Generator: scripts/fetch_group4a_world.py v1.2.1
- Pool rule: no item is removed for small gaps or equal values; the game engine applies `drawRules` when drawing cards.
- Years: only Wikidata time precision ≥ 9 (exact year).
- QLever: light stage-1 index per category; stage 2 for the top ≤ 200 candidates only (people: 360), one flat VALUES query per property (≤ 120 QIDs, no UNION).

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
| REST Countries v3.1 source file (official GitLab repository) | 2026-12-16T07:01:34Z | 1,475,287 | `8209daa9fd26e842e84992739dfbfb272566b60357a6ee760955bb4e9f2cc18e` |
| QLever Wikidata SPARQL: company index (QID, sitelinks, label) [direct wikibase:sitelinks] | 2026-12-16T07:01:36Z | 287,368 | `7fc2c346bf3b7bf5b1e0130d7c5747ace9870d813460cd9379030cfc31d066e8` |
| QLever Wikidata SPARQL: company P571 (batch 1, 120 items) | 2026-12-16T07:01:37Z | 67,403 | `6e5684f78f7c133a65026f3801b981e5d1bb848933d260ef4e09db250e376895` |
| QLever Wikidata SPARQL: company P571 (batch 2, 80 items) | 2026-12-16T07:01:37Z | 42,961 | `53b23ce2a11c9c7be4c76ec180868dad6992e178d49fed9408dc4dad9f59d2eb` |
| QLever Wikidata SPARQL: company P576 (batch 1, 120 items) | 2026-12-16T07:01:38Z | 671 | `0e27d7d1d0f1f304030f12d7221f51fe4754d18c7001f58ca57fdef1793da01f` |
| QLever Wikidata SPARQL: company P576 (batch 2, 57 items) | 2026-12-16T07:01:38Z | 488 | `72b6471da436ae15894717911d5f13d316b47007db02fbe94674e5011f4500f4` |
| QLever Wikidata SPARQL: company P31 (batch 1, 120 items) | 2026-12-16T07:01:39Z | 95,197 | `91992fa1d2fb1f3ded8276a74cd9c5914b75ad612e3fb76ac1b5077905d8e1eb` |
| QLever Wikidata SPARQL: company P31 (batch 2, 57 items) | 2026-12-16T07:01:39Z | 38,913 | `93f481bcbe88dc3a6003947f6ebbe7f392215ee5915a198a406e879c6c826c35` |
| QLever Wikidata SPARQL: company P452 (batch 1, 120 items) | 2026-12-16T07:01:40Z | 52,676 | `aae368ffc30f41811f58adbe9d974d636217e32aff4c23d9d01816ec69a317d1` |
| QLever Wikidata SPARQL: company P452 (batch 2, 57 items) | 2026-12-16T07:01:41Z | 21,651 | `dbe0947b15a8a4a9ca4df54271971098e36cdaa0b0d5110e77d91e2bb61a6180` |
| QLever Wikidata SPARQL: company P17 (batch 1, 120 items) | 2026-12-16T07:01:42Z | 30,621 | `d801c8965fabf4d01e7e15e774f4f6fe16a20c6c7c99828cbfb556d9a304de58` |
| QLever Wikidata SPARQL: company P17 (batch 2, 57 items) | 2026-12-16T07:01:42Z | 14,832 | `fa61b8472fc1d8fcfc3037dac3d4967df81553a7b383e42e45846d7a1cbf6230` |
| QLever Wikidata SPARQL: missing key company trace (2 QIDs) | 2026-12-16T07:01:44Z | 2,344 | `c10ed6ae33653fdff248a5c9732e5f96187849562da12d35a6e29f7bcb75a17f` |
| QLever Wikidata SPARQL: university index (QID, sitelinks, label) [direct wikibase:sitelinks] | 2026-12-16T07:01:45Z | 122,034 | `9f084a597ee072835048bff0aa420dc2da060421f35a1315d916430928d852a8` |
| QLever Wikidata SPARQL: university P571 (batch 1, 120 items) | 2026-12-16T07:01:46Z | 60,234 | `9f82b1fd4b098d6bac96d22ff2fb21ad154c470b883549526fb8a3ec0ca0d76f` |
| QLever Wikidata SPARQL: university P571 (batch 2, 80 items) | 2026-12-16T07:01:46Z | 38,392 | `a59013ac05cbccb53d23a304a0a941697025e8b58b930adda92bfb55ec5a94ae` |
| QLever Wikidata SPARQL: university P576 (batch 1, 120 items) | 2026-12-16T07:01:47Z | 122 | `1598c2af639bf361d559911af93a9dfd8532e6978248155cc1422a78aae8f01c` |
| QLever Wikidata SPARQL: university P576 (batch 2, 75 items) | 2026-12-16T07:01:47Z | 305 | `626764f9b40c3c01917195aad06224cc0ed4205ef99a496a7fa3aa6d7e5e2214` |
| QLever Wikidata SPARQL: university P31 (batch 1, 120 items) | 2026-12-16T07:01:48Z | 87,437 | `b29717438bdd2ba8e46dfb207eb16378b4400a6467338c84b69ab1597bea8a1b` |
| QLever Wikidata SPARQL: university P31 (batch 2, 75 items) | 2026-12-16T07:01:48Z | 45,821 | `13697971b32342826b24a1df18b05122fae650e25d22c1db1bec883852f91fe3` |
| QLever Wikidata SPARQL: university P17 (batch 1, 120 items) | 2026-12-16T07:01:49Z | 31,555 | `ced74c4e733368eaab9b34690a9aa353674c6aa1d19add9df4aa16ae25a626d9` |
| QLever Wikidata SPARQL: university P17 (batch 2, 75 items) | 2026-12-16T07:01:50Z | 18,549 | `84748f69e0b59825699c26bd7fb9f868d731710ef028c353ec9be17a8ae502a8` |
| QLever Wikidata SPARQL: missing key university trace (1 QIDs) | 2026-12-16T07:01:57Z | 524 | `e29f583546e8bfe3a53c7c2200178ac3aafe00b1585a0977fafc842591ca8d16` |
| QLever Wikidata SPARQL: football club index (QID, sitelinks, label) [direct wikibase:sitelinks] | 2026-12-16T07:01:58Z | 187,241 | `593f55775643a21d609fbeaa797b497558231a244d087ecf06b4d266399cf8e4` |
| QLever Wikidata SPARQL: football club P571 (batch 1, 120 items) | 2026-12-16T07:01:59Z | 60,493 | `857d932e69639ae9b02450ad6f00d2dbac074b787564923dec1098611663a598` |
| QLever Wikidata SPARQL: football club P571 (batch 2, 80 items) | 2026-12-16T07:02:00Z | 37,848 | `f7e3c0df1455058341f487b8b0d9617503ae76a22af7bd41476086f40171c9ae` |
| QLever Wikidata SPARQL: football club P576 (batch 1, 120 items) | 2026-12-16T07:02:00Z | 122 | `bee49769fa35eec6a0eb9a8a1a59c49992b91286eb33bf7a4a1e62d3d750df58` |
| QLever Wikidata SPARQL: football club P576 (batch 2, 69 items) | 2026-12-16T07:02:01Z | 122 | `74798f289d427f4f97dad0713e0437feb6f519fdc59f0e15fd642ae6af138a53` |
| QLever Wikidata SPARQL: football club STATEMENTS (batch 1, 120 items) | 2026-12-16T07:02:01Z | 19,633 | `77daf73ee217dbf8a741d6d8b3c85f635127756209aac88a86f257e58970bb20` |
| QLever Wikidata SPARQL: football club STATEMENTS (batch 2, 69 items) | 2026-12-16T07:02:02Z | 11,339 | `13036f373a5dd9df554ee099cfdaab818584c6fa218aab0dff1914f59c54c990` |
| QLever Wikidata SPARQL: football club P31 (batch 1, 120 items) | 2026-12-16T07:02:03Z | 36,827 | `dcec527b648e7fad0d563fa83f2acd3f4356a73e79120b1ff3ab93c9b3633153` |
| QLever Wikidata SPARQL: football club P31 (batch 2, 69 items) | 2026-12-16T07:02:04Z | 21,373 | `562a88575ab3b896b788ca50bc6f2eb564a9d10a15572adf3cb97620f9da12b1` |
| QLever Wikidata SPARQL: football club P17 (batch 1, 120 items) | 2026-12-16T07:02:05Z | 29,237 | `dfda94be2b4560d07b0ee2e09ffa7cf6e0eee07352b23ca9bbc78b649308ad0a` |
| QLever Wikidata SPARQL: football club P17 (batch 2, 69 items) | 2026-12-16T07:02:06Z | 16,839 | `3c1f4931374806e48425af53d5f7774e63afa869fe891871d66b66f7d50aab05` |
| QLever Wikidata SPARQL: missing key football club trace (1 QIDs) | 2026-12-16T07:02:14Z | 511 | `f437f21b77a1097f045af717609908d1b2b5af7e9012f7009d630f57f62411ab` |
| QLever Wikidata SPARQL: person index (QID, sitelinks, label) [direct wikibase:sitelinks] | 2026-12-16T07:02:15Z | 445,636 | `17fe9c6e2187680ea47983711d21f0b926f81043e5f79ee4337e6c5cf8178dd2` |
| QLever Wikidata SPARQL: person P569 (batch 1, 120 items) | 2026-12-16T07:02:16Z | 83,343 | `885e0e0e7aa924bbfa57bfbdb6f85110db9ab8943fc80e2e21ed06b3c27d6716` |
| QLever Wikidata SPARQL: person P569 (batch 2, 120 items) | 2026-12-16T07:02:18Z | 69,927 | `58b082fce258b5ae2a0332e3eb48d05e0020c68db6fa561be63a96b740ce1ea4` |
| QLever Wikidata SPARQL: person P569 (batch 3, 120 items) | 2026-12-16T07:02:18Z | 80,395 | `08940d0d6e9dfafc4b89ddbee657b1b1783c9f80899a82d22eb94be6d09b2571` |
| QLever Wikidata SPARQL: person STATEMENTS (batch 1, 120 items) | 2026-12-16T07:02:19Z | 19,565 | `1754b07a8e23fd41885a53cf99ec8fef3a1fc3ca33f9407ea54fcb4fda1da77f` |
| QLever Wikidata SPARQL: person STATEMENTS (batch 2, 120 items) | 2026-12-16T07:02:19Z | 19,610 | `605d6fa5098f26c103ede77deda9137ae14fedab17b8b5e3f81668cab2f9e640` |
| QLever Wikidata SPARQL: person STATEMENTS (batch 3, 63 items) | 2026-12-16T07:02:20Z | 10,370 | `174d569d54b1f431a4b0637d248f9451cce533d9df299571aca0f0288da66fae` |
| QLever Wikidata SPARQL: person P31 (batch 1, 120 items) | 2026-12-16T07:02:20Z | 23,894 | `01747961114d6e012fe3c40646a4b8ecb6d93eff4f8f51ab2e854e35f9de4c9f` |
| QLever Wikidata SPARQL: person P31 (batch 2, 120 items) | 2026-12-16T07:02:21Z | 23,941 | `84b51d6bac48e809a8b20a1d25417dd682a746c2db4644ab3fbdfbe8c066e343` |
| QLever Wikidata SPARQL: person P31 (batch 3, 63 items) | 2026-12-16T07:02:21Z | 12,649 | `7b5a12db962666b9f68c46fc679f25ad8ede8ea741bb405437aa35e51195206d` |
| QLever Wikidata SPARQL: person P106 (batch 1, 120 items) | 2026-12-16T07:02:22Z | 241,640 | `2da26df2402760dc2cecb87fcc03b2b8150c4987f597464c3685b140e12956c9` |
| QLever Wikidata SPARQL: person P106 (batch 2, 120 items) | 2026-12-16T07:02:23Z | 192,630 | `bded895146d4a9628c3392c2a85dad9ea078841e6bccdd89fec353915b19cbed` |
| QLever Wikidata SPARQL: person P106 (batch 3, 63 items) | 2026-12-16T07:02:24Z | 96,692 | `f4e498ee0d8d01d0ac1129d9adb1f889279223d53cbca2a8e25436c139983641` |
| QLever Wikidata SPARQL: person P39 (batch 1, 120 items) | 2026-12-16T07:02:24Z | 75,269 | `d0cbcbe4efc5c6d3f3afe19e3bc1745e7cf12406266651180f46e77720579702` |
| QLever Wikidata SPARQL: person P39 (batch 2, 120 items) | 2026-12-16T07:02:25Z | 56,080 | `bb6c9a946842978af6cda6d999dcac67adf63de7abe54cc23d8325af5804ea36` |
| QLever Wikidata SPARQL: person P39 (batch 3, 63 items) | 2026-12-16T07:02:26Z | 34,983 | `bc13e523e420c1a0490ff46876c65aff5157fc307a2772ec50be2c6044857e68` |
| QLever Wikidata SPARQL: person P27 (batch 1, 120 items) | 2026-12-16T07:02:26Z | 47,516 | `394ea23e31eb94832b26eeea7a1b9974a39364076c489d6c0a616536123f7c8d` |
| QLever Wikidata SPARQL: person P27 (batch 2, 120 items) | 2026-12-16T07:02:27Z | 44,401 | `48abb8e91fb200a1febae3ccf8227cd948b4ad023c887330ac4f769bd3ee7924` |
| QLever Wikidata SPARQL: person P27 (batch 3, 63 items) | 2026-12-16T07:02:27Z | 25,351 | `c2dadb70b447a0fd1303e3bbc92a9fd552de40f64bf491612745ef3bc77e5fe0` |
| QLever Wikidata SPARQL: person P19-P17 (batch 1, 120 items) | 2026-12-16T07:02:28Z | 34,701 | `e33d768d02950a63170a58263ef3a1638b07524594b93491216936219efcec4a` |
| QLever Wikidata SPARQL: person P19-P17 (batch 2, 120 items) | 2026-12-16T07:02:28Z | 31,715 | `0d6160a557bfcab9f35d2df964305ba9866400419bc959a381443f4bae4b413b` |
| QLever Wikidata SPARQL: person P19-P17 (batch 3, 63 items) | 2026-12-16T07:02:29Z | 15,699 | `d3f86c682473d85d4eab82c69fbbd62e198e3ad7c804b31d2e9255680fccaffa` |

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
- QLever Wikidata SPARQL: football club P576 (batch 2, 69 items): 0 rows (HTTP 200)
- QLever Wikidata SPARQL: football club STATEMENTS (batch 1, 120 items): 120 rows (HTTP 200)
- QLever Wikidata SPARQL: football club STATEMENTS (batch 2, 69 items): 69 rows (HTTP 200)
- QLever Wikidata SPARQL: football club P31 (batch 1, 120 items): 164 rows (HTTP 200)
- QLever Wikidata SPARQL: football club P31 (batch 2, 69 items): 95 rows (HTTP 200)
- QLever Wikidata SPARQL: football club P17 (batch 1, 120 items): 120 rows (HTTP 200)
- QLever Wikidata SPARQL: football club P17 (batch 2, 69 items): 69 rows (HTTP 200)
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
- QLever Wikidata SPARQL: person P106 (batch 1, 120 items): 1154 rows (HTTP 200)
- QLever Wikidata SPARQL: person P106 (batch 2, 120 items): 917 rows (HTTP 200)
- QLever Wikidata SPARQL: person P106 (batch 3, 63 items): 460 rows (HTTP 200)
- QLever Wikidata SPARQL: person P39 (batch 1, 120 items): 323 rows (HTTP 200)
- QLever Wikidata SPARQL: person P39 (batch 2, 120 items): 243 rows (HTTP 200)
- QLever Wikidata SPARQL: person P39 (batch 3, 63 items): 149 rows (HTTP 200)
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
| Microsoft | PASS | Microsoft — Tech · USA — 1975 |
| Toyota | PASS | Toyota — Automotive · Japan — 1937 |
| Coca-Cola | PASS | The Coca-Cola Company — Consumer goods · USA — 1886 |
| Sony | PASS | Sony Group — Tech · Japan — 1946 |
| Nike | PASS | Nike — Fashion · USA — 1964 |
| Procter & Gamble | PASS | Procter & Gamble — Consumer goods · USA — 1837 |
| Siemens | PASS | Siemens — Tech · Germany — 1847 |
| Ford Motor Company | PASS | Ford Motor Company — Automotive · USA — 1903 |
| Visa Inc. | PASS | Visa Inc. — Finance · USA — 1958 |
| Alphabet Inc. | PASS | Alphabet Inc. — Tech · USA — 2015 |
| eBay | PASS | eBay — Tech · USA — 1995 |
| Nintendo | INFO | not in pool: P571 values differ by more than 2 years — Nintendo 1889 / 1947 |
| IKEA | INFO | not in pool: not in the stage-1 index: none of its P31 classes is in the class list Q4830453 / Q891723 / Q783794 / Q6881511 / Q161726 / Q778575 / Q167037 |
| LEGO | INFO | not in pool: not in the stage-1 index: none of its P31 classes is in the class list Q4830453 / Q891723 / Q783794 / Q6881511 / Q161726 / Q778575 / Q167037 |
| Samsung | INFO | not in pool: passed every check, but the pool was already full (120 items) |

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
| IMDb | PASS — not in pool |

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
| Amazon | Tech · USA | 1994 | Wikidata Q3884 P571 |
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
- Online database, directory or wiki, not a company (P31): 2 — IMDb: online film database, Rotten Tomatoes: online film database
- P571 values differ by more than 2 years: 14 — Nintendo 1889 / 1947, Adidas AG 1924 / 1949, Lufthansa 1926 / 1953, Walmart 1962 / 1969, VfL Wolfsburg 1945 / 2001, Škoda Auto 1895 / 1990, American Airlines 1926 / 1936, Mitsubishi 1870 / 1950, Cisco 1984 / 2021, Saudi Aramco 1932 / 1933 / 1988, Mastercard 1966 / 1979, JPMorgan Chase 1968 / 2000, WarnerMedia 1990 / 2016, Czech Airlines 1923 / 1992
- Sports club or team (P31): 3 — Juventus FC: association football club, AFC Ajax: association football club, Major League Soccer: association football league
- Website, not a company (P31): 1 — Tumblr: website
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
| University of Cambridge | PASS | University of Cambridge — UK — 1209 |
| University of Vienna | PASS | University of Vienna — Austria — 1365 |
| Johns Hopkins University | PASS | Johns Hopkins University — USA — 1876 |
| University of Amsterdam | PASS | University of Amsterdam — Netherlands — 1632 |
| Northwestern University | PASS | Northwestern University — USA — 1851 |
| University of Tokyo | INFO | not in pool: not in the stage-1 index: none of its P31 classes is in the class list Q3918 / Q875538 / Q902104 / Q15936437 / Q23002054 / Q62078547 |
| Sorbonne University | INFO | not in pool: ranked #273 in the stage-1 index; stage 2 asks only the top 200 candidates |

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
| Baku State University | Azerbaijan | 1919 | Wikidata Q1633799 P571 |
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
- sourceNote: Founding year — Wikidata P571 (inception, exact year, all values within 2 years) via QLever; country P17 (REST Countries short names). Association football clubs and men's teams (P31 Q476028 / Q15944511 / Q103229495) with ≥ 40 sitelinks and ≥ 55 Wikidata statements (bot-inflated sitelinks), founded 1850–2020; national teams, women's, youth and reserve teams, dissolved clubs (P576), names with a four-digit year or parentheses and same-named rivals excluded; a preferred founding year more than 20 years after an earlier one (re-founded club) counts as a conflict. Retrieved 2026-12-16.
- drawRules: `{"allowEqual": false, "minGapAbs": 1}`
- normalSort: `asc` (asc: Oldest → Newest; desc: Newest → Oldest)
- Stage 1 index rows: 816; distinct items: 675; stage 2 asked for the top 200 only (limit 200); exact year in range: 189; lowest kept sitelinks: 68
- Stage 2: 10 flat VALUES query(ies), no UNION (QIDs asked per property: P571 200, P576 189, STATEMENTS 189, P31 189, P17 189); 4 country entries without an ISO or historical-state match kept the Wikidata label
- Statements filter (wikibase:statements ≥ 55): 189 of 189 counts received

**Key item check**

| check | result | item |
|---|---|---|
| Real Madrid Club de Fútbol | PASS | Real Madrid Club de Fútbol — Spain — 1902 |
| FC Barcelona | PASS | FC Barcelona — Spain — 1899 |
| Manchester United | PASS | Manchester United F.C. — UK — 1878 |
| Liverpool | PASS | Liverpool F.C. — UK — 1892 |
| Bayern Munich | PASS | FC Bayern Munich — Germany — 1900 |
| AC Milan | PASS | AC Milan — Italy — 1899 |
| Juventus | PASS | Juventus FC — Italy — 1897 |
| Galatasaray | PASS | Galatasaray S.K. — Turkey — 1905 |
| FC Schalke 04 | PASS | Schalke 04 — Germany — 1904 |
| Valencia CF | PASS | Valencia CF — Spain — 1919 |
| Hamburger SV | PASS | Hamburger SV — Germany — 1887 |
| Boca Juniors | INFO | not in pool: not in the stage-1 index: none of its P31 classes is in the class list Q476028 / Q15944511 / Q103229495 |
| Napoli | INFO | not in pool: P571 values differ by more than 2 years — SSC Napoli 1926 / 2004 |
| Sevilla | INFO | not in pool: P571 values differ by more than 2 years — Sevilla FC 1890 / 1905 |

**Missing key item trace**

| check | QID | label | P31 | reason |
|---|---|---|---|---|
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
| Torino FC | PASS — not in pool |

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
| Paris Saint-Germain FC | France | 1970 | Wikidata Q483020 P571 |
| 1. FC Union Berlin | Germany | 1966 | Wikidata Q141971 P571 |

**Random 6 samples**

| label | sub | display | sourceRef |
|---|---|---|---|
| Hamburger SV | Germany | 1887 | Wikidata Q51974 P571 |
| Norwich City F.C. | UK | 1902 | Wikidata Q18721 P571 |
| Borussia Mönchengladbach | Germany | 1900 | Wikidata Q101959 P571 |
| Leeds United F.C. | UK | 1919 | Wikidata Q1128631 P571 |
| Brentford F.C. | UK | 1889 | Wikidata Q19571 P571 |
| Club Brugge K.V. | Belgium | 1891 | Wikidata Q190916 P571 |

**Excluded during verification (not draw-rule related)**

- Few Wikidata statements (< 55): sitelinks inflated by bot-made articles: 16 — Coritiba F.C. 35, Club Social y Deportivo Colo-Colo 43, Persepolis F.C. 35, FK Žalgiris 51, FK Kauno Žalgiris 29, FK Panevėžys 26, FK Sūduva 37, FK Riteriai 34, FK Banga Gargždai 21, FC Augsburg 44, FC Hegelmann 22, DFK Dainava 28, FA Šiauliai 20, FC Džiugas 18, GNK Dinamo Zagreb 53, FK Jonava 25
- Name contains a four-digit year (would give the answer away): 3 — Bologna F.C. 1909, Parma Calcio 1913, TSG 1899 Hoffenheim
- P571 values differ by more than 2 years: 10 — SSC Napoli 1926 / 2004, Palermo F.C. 1900 / 1920 / 1928 / 1941 / 1987 / 2019, ACF Fiorentina 1926 / 2002, Atalanta BC 1907 / 1920, Sevilla FC 1890 / 1905, VfL Wolfsburg 1945 / 2001, US Sassuolo Calcio 1920 / 1974, Hellas Verona FC 1903 / 1991, Levante UD 1909 / 1939, Sociedad Deportiva Compostela 1928 / 1962
- Preferred P571 more than 20 years after an earlier exact year (re-founded; conflict): 1 — Torino FC 1906 / 2005

**Null/broken record test: PASS — 0 null or broken records**

### famous-people-born — Famous People: Birth Year

- Items: **125** (allowed 120–130)
- sourceNote: Birth year — Wikidata P569 (date of birth, exact year, all values within 1 year) via QLever; occupation P106 and country of citizenship P27 (historical states mapped to today's country; else country of the place of birth P19/P17; REST Countries short names). Humans (P31 Q5) with ≥ 110 sitelinks and ≥ 75 Wikidata statements, born 1400–1995, whose occupations are in science, arts, literature, music, philosophy, sport, exploration, film, business or history; heads of state or government (P39), monarchs, dictators, revolutionaries, religious figures, mainly political or military figures, fictional or legendary figures, same-named rivals and documented sitelink anomalies excluded. Retrieved 2026-12-16.
- drawRules: `{"allowEqual": false, "minGapAbs": 1}`
- normalSort: `asc` (asc: Oldest → Newest; desc: Newest → Oldest)
- Stage 1 index rows: 1952; distinct items: 1103; stage 2 asked for the top 360 only (limit 360); exact year in range: 303; lowest kept sitelinks: 181
- Stage 2: 21 flat VALUES query(ies), no UNION (QIDs asked per property: P569 360, STATEMENTS 303, P31 303, P106 303, P39 303, P27 303, P19-P17 303); 75 country entries without an ISO or historical-state match kept the Wikidata label
- Statements filter (wikibase:statements ≥ 75): 303 of 303 counts received

**Key item check**

| check | result | item |
|---|---|---|
| Leonardo da Vinci | PASS | Leonardo da Vinci — Polymath · Italy — 1452 |
| Albert Einstein | PASS | Albert Einstein — Physicist · Germany — 1879 |
| Isaac Newton | PASS | Isaac Newton — Mathematician · UK — 1643 |
| William Shakespeare | PASS | William Shakespeare — Playwright · UK — 1564 |
| Marie Curie | PASS | Marie Curie — Physicist · France — 1867 |
| Wolfgang Amadeus Mozart | PASS | Wolfgang Amadeus Mozart — Composer · Austria — 1756 |
| Nikola Tesla | PASS | Nikola Tesla — Physicist · USA / Hungary — 1856 |
| Lionel Messi | PASS | Lionel Messi — Footballer · Argentina — 1987 |
| Immanuel Kant | PASS | Immanuel Kant — Philosopher · Germany — 1724 |
| Nicolaus Copernicus | PASS | Nicolaus Copernicus — Physicist · Poland — 1473 |
| Alan Turing | PASS | Alan Turing — Computer scientist · UK — 1912 |
| Victor Hugo | PASS | Victor Hugo — Writer · France — 1802 |
| Yuri Gagarin | PASS | Yuri Gagarin — Astronaut · Russia — 1934 |
| Niccolò Machiavelli | PASS | Niccolò Machiavelli — Philosopher · Italy — 1469 |
| Taylor Swift | PASS | Taylor Swift — Singer · USA — 1989 |
| Franz Kafka | PASS | Franz Kafka — Writer · Czechia — 1883 |
| Friedrich Nietzsche | PASS | Friedrich Nietzsche — Philosopher · Germany — 1844 |
| René Descartes | PASS | René Descartes — Philosopher · France — 1596 |
| Gottfried Wilhelm Leibniz | PASS | Gottfried Wilhelm Leibniz — Philosopher · Germany — 1646 |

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
| Corbin Bleu | PASS — not in pool |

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
| Taylor Swift | Singer · USA | 1989 | Wikidata Q26876 P569 |
| Lionel Messi | Footballer · Argentina | 1987 | Wikidata Q615 P569 |

**Random 6 samples**

| label | sub | display | sourceRef |
|---|---|---|---|
| René Descartes | Philosopher · France | 1596 | Wikidata Q9191 P569 |
| Franz Kafka | Writer · Czechia | 1883 | Wikidata Q905 P569 |
| Victor Hugo | Writer · France | 1802 | Wikidata Q535 P569 |
| Gottfried Wilhelm Leibniz | Philosopher · Germany | 1646 | Wikidata Q9047 P569 |
| Albert Camus | Philosopher · France | 1913 | Wikidata Q34670 P569 |
| Friedrich Nietzsche | Philosopher · Germany | 1844 | Wikidata Q9358 P569 |

**Excluded during verification (not draw-rule related)**

- Documented exception: Famous Wikipedia cross-wiki translation anomaly (artificially inflated sitelinks): 1 — Corbin Bleu Q4617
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
