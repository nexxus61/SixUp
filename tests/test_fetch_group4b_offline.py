"""Offline tests for scripts/fetch_group4b_places_music.py (standard library only, no network).

Every HTTP call is replaced by a fake that imitates QLever and GitLab (REST
Countries). The synthetic data contains the traps the script must catch:
generic stadium names, demolished or unfinished stadiums and bridges (P576,
P5817), conflicting measurements (with and without a preferred rank), length and
area units that need converting or cannot be converted, continents, archipelagos,
fictional islands and country entries, orchestras, choirs, fictional bands and
solo artists, re-founded bands, names with a year or parentheses, same-named
rivals, two-country bridges, items found only through stage-0 subclasses,
aqueducts, UK constituent countries and a P571 statement dump.

Run:  python -m unittest discover -s tests -v
"""

from __future__ import annotations

import email.message
import importlib.util
import io
import json
import random
import re
import shutil
import tempfile
import unittest
import urllib.error
import urllib.parse
import zlib
from pathlib import Path

REPO = Path(__file__).resolve().parent.parent
SCRIPT = REPO / "scripts" / "fetch_group4b_places_music.py"
WORKFLOW = REPO / ".github" / "workflows" / "build-data.yml"
INVERSE = "^schema:about/wikibase:sitelinks"
WD = "http://www.wikidata.org/entity/"
NORMAL = "http://wikiba.se/ontology#NormalRank"
PREFERRED = "http://wikiba.se/ontology#PreferredRank"
DEPRECATED = "http://wikiba.se/ontology#DeprecatedRank"
M, KM, FT, MI = "Q11573", "Q828224", "Q3710", "Q253276"
KM2, SQMI, HA = "Q712226", "Q232291", "Q35852"

MARKERS = {"stadiums-capacity": "stadiums", "bridges-length": "bridges",
           "islands-area": "islands", "bands-formed": "bands"}
CATEGORY_IDS = list(MARKERS)
PROP = {"stadiums": "P1083", "bridges": "P2043", "islands": "P2046", "bands": "P571"}
DEFAULT_CLS = {"stadiums": "Q483110", "bridges": "Q12280", "islands": "Q23442", "bands": "Q215380"}
PARENT = {"stadiums": "Q483110", "bridges": "Q12280", "islands": "Q23442"}
SUBCLASSES = {   # stage 0: direct subclasses (QID, English label)
    "stadiums": [("Q9900020", "multi-purpose stadium"), ("Q9900021", "indoor arena"),
                 ("Q9900022", "association football venue"), ("Q9900023", "racecourse")],
    "bridges": [("Q9900001", "steel arch bridge"), ("Q9900002", "aqueduct"), ("Q9900003", "truss bridge"),
                ("Q9900004", "proposed bridge"), ("Q9900005", "canal bridge")],
    "islands": [("Q9900010", "island of Japan"), ("Q9900011", "archipelago"), ("Q9900012", "artificial island"),
                ("Q9900013", "lake island")],
}
DEFAULT_P31 = {"stadiums": "stadium", "bridges": "bridge", "islands": "island", "bands": "musical group"}
EXPECTED = {
    "stadiums-capacity": ((100, 120), {"allowEqual": False, "minGapPct": 5}, "Smallest → Largest"),
    "bridges-length": ((90, 110), {"allowEqual": False, "minGapPct": 5}, "Shortest → Longest"),
    "islands-area": ((100, 130), {"allowEqual": False, "minGapPct": 10}, "Smallest → Largest"),
    "bands-formed": ((110, 130), {"allowEqual": False, "minGapAbs": 1}, "Oldest → Newest"),
}
USA, UK = ("United States of America", "USA"), ("United Kingdom", "GBR")


def load_module():
    spec = importlib.util.spec_from_file_location("fetch_group4b_places_music", SCRIPT)
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


def code(n: int) -> str:
    """Letters-only code (labels must not contain numbers)."""
    return chr(65 + (n // 26) % 26) + "x" + chr(97 + n % 26) + chr(97 + (n // 676) % 26)


def v(value) -> dict:
    return {"value": str(value)}


def lv(text, lang: str = "en") -> dict:
    return {"type": "literal", "value": str(text), "xml:lang": lang}


def iri(qid: str) -> dict:
    return {"value": WD + qid}


# --------------------------------------------------------------------------
# Synthetic sources
# --------------------------------------------------------------------------
def build_fixtures() -> dict:
    rnd = random.Random(42)
    fx: dict = {m: {} for m in MARKERS.values()}

    def ent(marker, qid, label, sl, value=None, *, unit=None, stmts=None, years=None, labels=None,
            ended=False, state=(), p31=None, countries=(USA,), genres=(), cls=None):
        """stmts: [(amount, unit QID or None, rank)]; years: [(year, precision, rank)] (bands)."""
        if marker == "bands":
            years = years if years is not None else ([(value, 11, NORMAL)] if value is not None else [])
            stmts = []
        else:
            stmts = stmts if stmts is not None else ([(value, unit, NORMAL)] if value is not None else [])
            years = []
        fx[marker][qid] = {"labels": labels or [(label, "en")], "sl": sl, "stmts": stmts, "years": years,
                           "ended": ended, "P5817": list(state), "P31": list(p31 or (DEFAULT_P31[marker],)),
                           "countries": list(countries), "P136": list(genres), "cls": cls or DEFAULT_CLS[marker]}

    # -- Stadiums --------------------------------------------------------------------
    s = "stadiums"
    spain, brazil, italy, germany = (("Spain", "ESP"),), (("Brazil", "BRA"),), (("Italy", "ITA"),), (("Germany", "DEU"),)
    ent(s, "Q8000001", "Wembley Stadium", 400, stmts=[(90000, None, PREFERRED), (82000, None, NORMAL)],
        countries=(UK,), cls="Q1154710")
    ent(s, "Q8000002", "Estádio do Maracanã", 399, 78838, countries=brazil)
    ent(s, "Q164027", "Estadio Santiago Bernabéu", 398, 83186, countries=spain, cls="Q9900022")
    ent(s, "Q8000004", "Old Trafford", 397, 74310, countries=(UK,))
    ent(s, "Q133566", "Stadio Giuseppe Meazza", 396, 75817, countries=italy, cls="Q9900020")
    ent(s, "Q8000006", "Allianz Arena", 395, 75024, countries=germany)
    ent(s, "Q8000007", "Spotify Camp Nou", 394, 99354, countries=spain)
    ent(s, "Q8000008", "Near Stadium", 393, stmts=[(51500, "Q199", NORMAL), (50000, "Q199", NORMAL)])
    # traps
    ent(s, "Q8000020", "Olympic Stadium", 392, 60000)
    ent(s, "Q8000021", "National Stadium", 391, 55000)
    ent(s, "Q8000022", "Olympiastadion", 390, 74475, countries=germany)
    ent(s, "Q8000023", "Estadio Olímpico", 389, 57000, countries=spain)
    ent(s, "Q8000024", "Demolished Arena", 388, 40000, ended=True)
    ent(s, "Q8000025", "Rising Stadium", 387, 45000, state=("under construction",))
    ent(s, "Q8000026", "Old Ground", 386, 35000, state=("demolished",))
    ent(s, "Q8000027", "Tiny Ground", 385, 12000)
    ent(s, "Q8000028", "Mega Bowl", 384, 200000)
    ent(s, "Q8000029", "Paren Park (old)", 383, 40000)
    ent(s, "Q8000030", "Stadium of Light", 382, 49000, countries=(UK,))
    ent(s, "Q8000031", "Stadium of Light", 300, 30000, countries=(("Portugal", "PRT"),))
    ent(s, "Q8000032", "Countryless Stadium", 381, 30000, countries=())
    ent(s, "Q8000033", "Conflict Stadium", 380, stmts=[(50000, None, NORMAL), (60000, None, NORMAL)])
    ent(s, "Q8000034", "Former Test Stadium", 379, 30000, p31=("stadium", "former stadium"))
    ent(s, "Q8000036", "Indoor Test Arena", 377, 30000, cls="Q9900021")       # dropped subclass
    ent(s, "Q8000037", "Test Racecourse", 376, 120000, cls="Q9900023")        # dropped subclass
    ent(s, "Q641448", "Arena Pantaloneta", 375, 44000, countries=brazil)      # vandalized label upstream
    ent(s, "Q8000035", "Deprecated Capacity Park", 378,
        stmts=[(99000, None, DEPRECATED), (41000, None, NORMAL)])
    places = (USA, UK, (("Germany", "DEU")), (("Italy", "ITA")), (("Spain", "ESP")))
    for i in range(220):
        ent(s, f"Q{8100000 + i}", f"Stadium {code(i)}", 299 - i, rnd.randint(26000, 150000),
            countries=(places[i % 5],))

    # -- Bridges ---------------------------------------------------------------------
    b = "bridges"
    ent(b, "Q44440", "Golden Gate Bridge", 400, 2737, unit=M, cls="Q12570")
    ent(b, "Q125006", "Brooklyn Bridge", 399, 1834, unit=M, cls="Q12570")
    ent(b, "Q83125", "Tower Bridge", 398, 244, unit=M, countries=(UK,))
    ent(b, "Q9000001", "Sydney Harbour Bridge", 397, 1149, unit=M, cls="Q9900001",    # steel arch bridge
        countries=(("Australia", "AUS"),))
    ent(b, "Q9000002", "Millau Viaduct", 396, 2460, unit=M, cls="Q181348", countries=(("France", "FRA"),))
    ent(b, "Q9000003", "Akashi Kaikyō Bridge", 395, 3911, unit=M, cls="Q12570", countries=(("Japan", "JPN"),))
    ent(b, "Q9000004", "Øresund Bridge", 394, 7845, unit=M, cls="Q158555",
        countries=(("Denmark", "DNK"), ("Sweden", "SWE")))
    ent(b, "Q9000005", "Bosphorus Bridge", 393, 1560, unit=M, countries=(("Turkey", "TUR"),))
    ent(b, "Q9000006", "Feet Test Bridge", 392, 8981, unit=FT)                     # -> 2,737 m
    ent(b, "Q9000007", "Kilometre Test Viaduct", 391, 2.46, unit=KM, cls="Q181348")  # -> 2,460 m
    ent(b, "Q9000008", "Mile Test Causeway", 390, 23.83, unit=MI)                  # -> 38,351 m
    ent(b, "Q9000009", "Preferred Length Bridge", 389, stmts=[(2000, M, PREFERRED), (1100, M, NORMAL)])
    # traps
    ent(b, "Q9000020", "Ponte Morandi", 388, 1182, unit=M, ended=True, countries=(("Italy", "ITA"),))
    ent(b, "Q9000021", "Planned Test Bridge", 387, 5000, unit=M, state=("planned",))
    ent(b, "Q9000022", "Span Mix Bridge", 386, stmts=[(1991, M, NORMAL), (3911, M, NORMAL)])
    ent(b, "Q9000023", "Weird Unit Bridge", 385, 900, unit="Q999999")
    ent(b, "Q9000024", "Short Test Bridge", 384, 80, unit=M)
    ent(b, "Q9000029", "Mehmed Paša Sokolović Bridge", 376, 179, unit=M, cls="Q9900001",
        countries=(("Bosnia and Herzegovina", "BIH"),))                 # 15+ sitelinks, 100+ m
    ent(b, "Q9000030", "Aqueduct of Segovia", 380, 17000, unit=M, p31=("bridge", "aqueduct"),
        countries=(("Spain", "ESP"),))
    ent(b, "Q9000031", "Roman Water Crossing", 379, 900, unit=M, p31=("bridge", "Roman aqueduct"))
    ent(b, "Q9000032", "Test Truss Bridge", 378, 450, unit=M, cls="Q9900003")
    ent(b, "Q9000033", "Canal Test Bridge", 377, 300, unit=M, cls="Q9900005")    # dropped subclass
    ent(b, "Q9000025", "Victoria Bridge", 383, 600, unit=M)
    ent(b, "Q9000026", "Victoria Bridge", 300, 700, unit=M, countries=(("Canada", "CAN"),))
    ent(b, "Q9000027", "Bridge (disambiguation)", 382, 500, unit=M)
    ent(b, "Q9000028", "Edge Tolerance Bridge", 381, stmts=[(1000, M, NORMAL), (1050, M, NORMAL)])  # 5 %: ok
    places = (USA, UK, (("Japan", "JPN")), (("China", "CHN")), (("France", "FRA")))
    for i in range(220):
        ent(b, f"Q{9100000 + i}", f"Bridge {code(i)}", 299 - i, rnd.randint(250, 50000), unit=M,
            countries=(places[i % 5],))

    # -- Islands ---------------------------------------------------------------------
    il = "islands"
    ent(il, "Q223", "Greenland", 400, 2166086, unit=KM2, countries=(("Kingdom of Denmark", ""),))
    ent(il, "Q23666", "Great Britain", 399, 209331, unit=KM2, countries=(UK,))
    ent(il, "Q13989", "Honshu", 398, 227960, unit=KM2, countries=(("Japan", "JPN"),), cls="Q9900010")
    ent(il, "Q36117", "Borneo", 397, 743330, unit=KM2,
        countries=(("Indonesia", "IDN"), ("Malaysia", "MYS"), ("Brunei", "BRN")))
    ent(il, "Q3757", "Java", 396, 138794, unit=KM2, countries=(("Indonesia", "IDN"),))
    ent(il, "Q3492", "Sumatra", 395, 473481, unit=KM2, countries=(("Indonesia", "IDN"),))
    ent(il, "Q34374", "Crete", 394, 8336 * 1, unit=KM2, countries=(("Greece", "GRC"),))
    ent(il, "Q9500001", "Madagascar", 393, 587041, unit=KM2, countries=(("Madagascar", "MDG"),))
    ent(il, "Q9500002", "Iceland", 392, 101826, unit=KM2, countries=(("Iceland", "ISL"),))
    ent(il, "Q9500003", "Cuba", 391, 104556, unit=KM2, countries=(("Cuba", "CUB"),))
    ent(il, "Q9500004", "Sicily", 390, 25711, unit=KM2, countries=(("Italy", "ITA"),))
    ent(il, "Q9500005", "Cyprus", 389, 9251, unit=KM2, countries=(("Cyprus", "CYP"),))
    ent(il, "Q9500006", "Square Mile Isle", 388, 100, unit=SQMI)                    # -> 259 km²
    ent(il, "Q9500007", "Hectare Isle", 387, 5000, unit=HA)                         # -> 50 km²
    ent(il, "Q9500008", "Preferred Area Isle", 386, stmts=[(1000, KM2, PREFERRED), (1500, KM2, NORMAL)])
    # traps
    ent(il, "Q3960", "Australia", 385, 7688287, unit=KM2, p31=("island", "continent"),
        countries=(("Australia", "AUS"),))
    ent(il, "Q51", "Antarctica", 384, 14200000, unit=KM2, p31=("continent",))
    ent(il, "Q9500028", "Test Mainland", 376, 50000, unit=KM2, p31=("island", "mainland"))
    ent(il, "Q9500020", "British Isles", 383, 315159, unit=KM2, p31=("island", "archipelago"), countries=(UK,))
    ent(il, "Q9500021", "Atlantis", 382, 5000, unit=KM2, p31=("legendary island",))
    ent(il, "Q9500022", "Testland", 381, 900, unit=KM2, p31=("island", "sovereign state"))
    ent(il, "Q9500023", "Malta Mix", 380, stmts=[(246, KM2, NORMAL), (316, KM2, NORMAL)],
        countries=(("Malta", "MLT"),))                         # island vs whole country: conflict
    ent(il, "Q9500024", "Tiny Isle", 379, 5, unit=KM2)
    ent(il, "Q9500025", "Saint Island", 378, 400, unit=KM2)
    ent(il, "Q9500026", "Saint Island", 300, 500, unit=KM2)
    ent(il, "Q9500027", "Unitless Isle", 377, 300, unit=None)  # no unit: not convertible
    ent(il, "Q9500029", "Artificial Test Isle", 376, 20, unit=KM2, cls="Q9900012")   # dropped subclass
    ent(il, "Q9500030", "Test Lake Isle", 375, 120, unit=KM2, cls="Q9900013")
    places = ((("Indonesia", "IDN")), (("Japan", "JPN")), (("Greece", "GRC")), UK, (("Canada", "CAN")))
    for i in range(220):
        ent(il, f"Q{9600000 + i}", f"Island {code(i)}", 299 - i, rnd.randint(15, 200000), unit=KM2,
            countries=(places[i % 5],))

    # -- Bands -----------------------------------------------------------------------
    bd = "bands"
    ent(bd, "Q1299", "The Beatles", 400, 1960, countries=(UK,), genres=("rock music", "pop music", "pop rock"),
        cls="Q5741069")
    ent(bd, "Q2306", "Pink Floyd", 399, 1965, countries=(UK,), genres=("progressive rock", "psychedelic rock"))
    ent(bd, "Q15862", "Queen", 398, 1970, countries=(UK,),
        genres=("rock music", "hard rock", "glam rock", "heavy metal"))
    ent(bd, "Q11036", "The Rolling Stones", 397, 1962, countries=(UK,), genres=("rock music", "blues rock"))
    ent(bd, "Q2331", "Led Zeppelin", 396, 1968, countries=(("England", ""),),
        genres=("hard rock", "blues rock", "heavy metal"))
    ent(bd, "Q15920", "Metallica", 395, 1981, genres=("heavy metal", "thrash metal", "hard rock"))
    ent(bd, "Q11649", "Nirvana", 394, 1987, genres=("grunge", "alternative rock", "punk rock"))
    ent(bd, "Q44190", "Radiohead", 393, 1985, countries=(UK,), genres=("alternative rock", "art rock"))
    ent(bd, "Q45188", "Coldplay", 392, 1996, countries=(UK,), genres=("alternative rock", "pop rock", "pop music"))
    ent(bd, "Q261", "Linkin Park", 391, 1996, genres=("nu metal", "alternative metal", "alternative rock"))
    ent(bd, "Q1394", "ABBA", 390, years=[(1972, 11, NORMAL), (2016, 11, PREFERRED)], countries=(("Sweden", "SWE"),),
        genres=("pop music", "europop", "disco", "pop rock"), cls="Q2088357")
    ent(bd, "Q185828", "Daft Punk", 389, 1993, countries=(("France", "FRA"),),
        genres=("French house", "electronic music", "disco"))
    ent(bd, "Q13580495", "BTS", 388, 2013, countries=(("South Korea", "KOR"),),
        genres=("K-pop", "hip hop music", "pop music", "R&B"))
    ent(bd, "Q9700001", "Kino", 387, 1981, countries=(("Soviet Union", ""),), genres=("post-punk", "new wave"))
    ent(bd, "Q9700004", "Exo", 372, 2012, countries=(("South Korea", "KOR"), ("China", "CHN")),
        genres=("K-pop", "electronic dance music", "R&B"))
    ent(bd, "Q9700005", "Scottish Test Band", 371, 1977, countries=(("Scotland", ""), UK), genres=("rock music",))
    ent(bd, "Q44892", "Kraftwerk", 370, years=[(1961, 11, PREFERRED), (1970, 11, NORMAL), (1968, 7, DEPRECATED)],
        countries=(("Germany", "DEU"),), genres=("electronic music", "krautrock", "synth-pop"))
    ent(bd, "Q9700002", "Genreless Group", 386, 1990)                              # country only
    ent(bd, "Q9700003", "Preferred Year Band", 385, years=[(1969, 11, PREFERRED), (1967, 11, NORMAL)])
    # traps
    ent(bd, "Q9700020", "Berlin Philharmonic", 384, 1960, p31=("orchestra",), countries=(("Germany", "DEU"),))
    ent(bd, "Q9700021", "Vienna Boys' Choir", 383, 1960, p31=("choir",), countries=(("Austria", "AUT"),))
    ent(bd, "Q9700022", "Spinal Tap", 382, 1979, p31=("fictional musical group",))
    ent(bd, "Q9700023", "Solo Singer", 381, 1980, p31=("human",))
    ent(bd, "Q9700024", "Blink 1982", 380, 1992)
    ent(bd, "Q9700025", "Band (disambiguation)", 379, 1990)
    ent(bd, "Q9700026", "Refounded Band", 378, years=[(1962, 11, NORMAL), (1990, 11, PREFERRED)])
    ent(bd, "Q9700027", "Conflict Band", 377, years=[(1970, 11, NORMAL), (1975, 11, NORMAL)])
    ent(bd, "Q9700028", "Old Jazz Band", 376, 1925, genres=("jazz",))
    ent(bd, "Q9700029", "Nowhere Band", 375, 1990, countries=())                   # no genre, no country
    ent(bd, "Q9700030", "Coarse Band", 374, years=[(1970, 8, NORMAL)])
    ent(bd, "Q9700031", "Genesis", 373, 1967, countries=(UK,), genres=("progressive rock",))
    ent(bd, "Q9700032", "Genesis", 280, 1990, genres=("rock music",))
    genres = ("rock music", "pop music", "heavy metal", "electronic music", "hip hop music")
    places = (USA, UK, (("Germany", "DEU")), (("Japan", "JPN")), (("Sweden", "SWE")))
    for i in range(220):
        ent(bd, f"Q{9800000 + i}", f"Band {code(i)}", 299 - i, rnd.randint(1956, 2019),
            genres=(genres[i % 5],), countries=(places[i % 5],))

    fx["subclasses"] = SUBCLASSES
    fx["rest"] = [{"cca3": iso, "name": {"common": name}} for iso, name in
                  [("USA", "United States"), ("GBR", "United Kingdom"), ("ESP", "Spain"), ("BRA", "Brazil"),
                   ("ITA", "Italy"), ("DEU", "Germany"), ("PRT", "Portugal"), ("AUS", "Australia"),
                   ("FRA", "France"), ("JPN", "Japan"), ("DNK", "Denmark"), ("SWE", "Sweden"),
                   ("TUR", "Turkey"), ("CAN", "Canada"), ("CHN", "China"), ("IDN", "Indonesia"),
                   ("MYS", "Malaysia"), ("BRN", "Brunei"), ("GRC", "Greece"), ("MDG", "Madagascar"),
                   ("ISL", "Iceland"), ("CUB", "Cuba"), ("CYP", "Cyprus"), ("MLT", "Malta"),
                   ("KOR", "South Korea"), ("AUT", "Austria"), ("RUS", "Russia"),
                   ("BIH", "Bosnia and Herzegovina")]] + [
                  {"cca3": f"X{code(i)[:2].upper()}", "name": {"common": f"Filler {i}"}} for i in range(160)]
    return fx


class FakeNetwork:
    """Imitates QLever and GitLab. qlever_mode: direct / inverse / none / broken."""

    def __init__(self, module, fixtures: dict, qlever_mode: str):
        self.g4, self.fx, self.mode = module, fixtures, qlever_mode
        self.calls: list[dict] = []

    @staticmethod
    def _sparql(rows: list[dict]) -> bytes:
        return json.dumps({"head": {"vars": []}, "results": {"bindings": rows}}).encode()

    def __call__(self, url: str, *, accept: str = "application/json", label: str = ""):
        self.g4.check_host(url)
        host = urllib.parse.urlsplit(url).hostname
        call = {"host": host, "url": url, "accept": accept, "query": "", "values": []}
        self.calls.append(call)
        if host == "gitlab.com":
            return 200, json.dumps(self.fx["rest"]).encode()
        query = urllib.parse.parse_qs(urllib.parse.urlsplit(url).query)["query"][0]
        call["query"] = query
        if self.mode == "broken":
            return 200, json.dumps({"exception": "Unknown prefix", "query": "..."}).encode()
        if self.mode == "none":
            return 200, self._sparql([])
        m = re.search(r"# group4b:(stadiums|bridges|islands|bands)-([a-z0-9-]+)\n", query)
        if not m:
            raise AssertionError("unexpected query: " + query[:200])
        marker, tag = m.group(1), m.group(2)
        data = self.fx[marker]
        call["marker"], call["tag"] = marker, tag
        vm = re.search(r"VALUES \?item \{([^}]*)\}", query)
        values = re.findall(r"wd:(Q\d+)", vm.group(1)) if vm else []
        call["values"] = values
        if tag == "subclasses":                 # stage 0
            self.assertParent = re.search(r"wdt:P279 wd:(Q\d+)", query).group(1)
            assert self.assertParent == PARENT[marker], query
            rows = [{"cls": iri(q), "clsLabel": lv(label)} for q, label in self.fx["subclasses"][marker]]
            return 200, self._sparql(rows)
        if tag == "dump":                       # unfiltered: every precision and rank
            rows = [{"item": iri(q), "st": v(f"{WD}statement/{q}-y{n}"), "t": v(f"{y:+05d}-01-01T00:00:00Z"),
                     "prec": v(prec), "rank": v(rank)}
                    for q in values for n, (y, prec, rank) in enumerate(data.get(q, {}).get("years", []))]
            return 200, self._sparql(rows)
        if tag == "index":                     # only the asked classes; one row per label
            supported = (self.mode == "inverse") == (INVERSE in query)
            classes = set(re.findall(r"wd:(Q\d+)", query))
            rows = [{"item": iri(q), "sl": v(e["sl"]), "label": lv(text, lang)}
                    for q, e in data.items() if e["cls"] in classes for text, lang in e["labels"]]
            return 200, self._sparql(rows if supported else [])
        if tag == "p571" and marker == "bands":   # SPARQL filter: precision >= 9, not deprecated
            rows = [{"item": iri(q), "st": v(f"{q}-y{n}"), "t": v(f"{y:+05d}-06-01T00:00:00Z"),
                     "prec": v(prec), "rank": v(rank)}
                    for q in values for n, (y, prec, rank) in enumerate(data[q]["years"])
                    if prec >= 9 and rank != DEPRECATED]
            return 200, self._sparql(rows)
        if tag == PROP[marker].lower():           # SPARQL filter: not deprecated
            rows = []
            for q in values:
                for n, (amount, unit, rank) in enumerate(data[q]["stmts"]):
                    if rank == DEPRECATED:
                        continue
                    row = {"item": iri(q), "st": v(f"{q}-q{n}"), "amount": v(f"+{amount}"), "rank": v(rank)}
                    if unit:
                        row["unit"] = iri(unit)
                    rows.append(row)
            return 200, self._sparql(rows)
        if tag == "p576":
            return 200, self._sparql([{"item": iri(q), "end": v("2019-01-01T00:00:00Z")}
                                      for q in values if data[q]["ended"]])
        if tag in ("p31", "p136", "p5817"):
            rows = [{"item": iri(q), "val": iri(f"Q9{zlib.crc32(t.encode()) % 99999}"), "valLabel": lv(t)}
                    for q in values for t in data[q][tag.upper()]]
            return 200, self._sparql(rows)
        if tag in ("p17", "p495"):
            rows = []
            for q in values:
                for name, iso in data[q]["countries"]:
                    row = {"item": iri(q), "val": iri(f"Q8{zlib.crc32(name.encode()) % 99999}"),
                           "valLabel": lv(name)}
                    if iso:
                        row["iso"] = v(iso)
                    rows.append(row)
            return 200, self._sparql(rows)
        if tag == "trace":
            rows = []
            for q in values:
                e = data.get(q)
                if e:
                    rows += [{"item": iri(q), "label": lv(e["labels"][0][0]), "sl": v(e["sl"]),
                              "cls": iri("Q9"), "clsLabel": lv(t)} for t in e["P31"]]
            return 200, self._sparql(rows)
        raise AssertionError("unexpected query: " + query[:200])


class Group4BOfflineTests(unittest.TestCase):
    def setUp(self):
        self.g4 = load_module()
        self.fixtures = build_fixtures()
        self.root = Path(tempfile.mkdtemp(prefix="sixup-g4b-test-"))

    def tearDown(self):
        shutil.rmtree(self.root, ignore_errors=True)

    def run_script(self, mode: str = "direct") -> tuple[int, FakeNetwork, str]:
        fake = FakeNetwork(self.g4, self.fixtures, mode)
        self.g4.http_fetch = fake
        exit_code = self.g4.main(["--root", str(self.root)])
        report = (self.root / "data" / "reports" / "group4b-report.md").read_text(encoding="utf-8")
        return exit_code, fake, report

    def ok_run(self) -> tuple[FakeNetwork, str]:
        exit_code, fake, report = self.run_script("direct")
        self.assertEqual(exit_code, 0, report)
        return fake, report

    def category(self, cid: str) -> dict:
        return json.loads((self.root / "data" / "categories" / f"{cid}.json").read_text(encoding="utf-8"))

    def item(self, cid: str, label: str) -> dict:
        found = [it for it in self.category(cid)["items"] if it["label"] == label]
        self.assertEqual(len(found), 1, f"{label} in {cid}")
        return found[0]

    def labels(self, cid: str) -> set[str]:
        return {it["label"] for it in self.category(cid)["items"]}

    def category_files(self) -> list[Path]:
        return sorted((self.root / "data" / "categories").glob("*.json"))

    def assertItem(self, cid, label, value, display, sub):
        it = self.item(cid, label)
        self.assertEqual((it["value"], it["display"], it["sub"]), (value, display, sub), label)
        self.assertEqual(it["sourceRef"], f"Wikidata {it['id']} {PROP[MARKERS[cid]]}")

    # -- QLever architecture ---------------------------------------------------------
    def test_stage_one_indexes_are_light(self):
        fake, _ = self.ok_run()
        for cid, marker in MARKERS.items():
            index = [c for c in fake.calls if c.get("marker") == marker and c.get("tag") == "index"]
            self.assertEqual(len(index), 1, marker)
            q = index[0]["query"]
            for banned in ("P1083", "P2043", "P2046", "P571", "P576", "P5817", "P17", "P495", "P136",
                           "quantityAmount", "timeValue", "GROUP BY", "UNION", "VALUES ?item", "OPTIONAL"):
                self.assertNotIn(banned, q, (marker, banned))
            self.assertIn("wikibase:sitelinks ?sl", q)
            self.assertIn('FILTER(LANG(?label) IN ("en", "mul"))', q)
            self.assertIn(f"FILTER(?sl >= {self.g4.CATEGORIES[cid]['minSitelinks']})", q)
            for cls in self.g4.CATEGORIES[cid]["classes"]:
                self.assertIn(f"wd:{cls}", q)
        floors = {m: self.g4.CATEGORIES[c]["minSitelinks"] for c, m in MARKERS.items()}
        self.assertEqual(floors, {"stadiums": 35, "bridges": 15, "islands": 50, "bands": 50})
        index = {c["marker"]: c["query"] for c in fake.calls if c.get("tag") == "index"}
        for marker, subclasses in SUBCLASSES.items():               # stage-0 classes in stage 1
            kept = {"stadiums": {"Q9900020", "Q9900022"}, "bridges": {"Q9900001", "Q9900003"},
                    "islands": {"Q9900010", "Q9900013"}}[marker]
            for qid, _ in subclasses:
                (self.assertIn if qid in kept else self.assertNotIn)(f"wd:{qid}", index[marker], marker)
        self.assertNotIn("Q1076486", index["stadiums"])                # sports venue: too broad

    def test_stage_zero_is_one_flat_subclass_query(self):
        fake, report = self.ok_run()
        stage0 = [c for c in fake.calls if c.get("tag") == "subclasses"]
        self.assertEqual(sorted(c["marker"] for c in stage0), ["bridges", "islands", "stadiums"])
        for c in stage0:
            q = c["query"]
            for banned in ("UNION", "VALUES", "OPTIONAL", "GROUP BY", "sitelinks", "P31"):
                self.assertNotIn(banned, q, banned)
            self.assertIn(f"?cls wdt:P279 wd:{PARENT[c['marker']]} .", q)
            self.assertIn('FILTER(LANG(?clsLabel) = "en")', q)
        first_index = next(n for n, c in enumerate(fake.calls) if c.get("tag") == "index")
        bridge0 = next(n for n, c in enumerate(fake.calls) if c.get("tag") == "subclasses" and c["marker"] == "bridges")
        bridge1 = next(n for n, c in enumerate(fake.calls) if c.get("tag") == "index" and c["marker"] == "bridges")
        self.assertLess(bridge0, bridge1)
        self.assertLess(first_index, bridge1)
        self.assertFalse([c for c in fake.calls if c.get("marker") == "bands" and c.get("tag") == "subclasses"])
        self.assertIn("Stage 0: 2 direct subclass(es) of Q12280 added to the 5 base class(es) (steel arch bridge "
                      "Q9900001, truss bridge Q9900003); 3 dropped (aqueduct Q9900002, canal bridge Q9900005, "
                      "proposed bridge Q9900004)", report)

    def test_no_values_query_uses_union(self):
        fake, _ = self.ok_run()
        for call in fake.calls:                                          # stage 0, 1 and 2
            if call["host"] == "qlever.dev":
                self.assertNotIn("UNION", call["query"])
        values_calls = [c for c in fake.calls if "VALUES ?item" in c["query"]]
        self.assertGreaterEqual(len(values_calls), 30)
        for call in values_calls:
            body = call["query"].split("# group4b:", 1)[1]
            self.assertNotIn("UNION", body, body[:40])
            self.assertEqual(len(re.findall(r"\?item (p|wdt|wikibase):", body)), 1, body[:40])
            self.assertLessEqual(len(call["values"]), 120, body[:40])
        q = self.g4.quantity_query("x", "P2043", "VALUES ?item { wd:Q1 }")
        self.assertIn("wikibase:quantityUnit ?unit", q)
        self.assertIn("FILTER(?rank != wikibase:DeprecatedRank)", q)
        for query in (q, self.g4.year_query("x", "P571", "VALUES ?item { wd:Q1 }"),
                      self.g4.label_query("x", "P5817", "VALUES ?item { wd:Q1 }"),
                      self.g4.country_query("x", "p495", "wdt:P495", "VALUES ?item { wd:Q1 }"),
                      self.g4.trace_query("x", "VALUES ?item { wd:Q1 }")):
            self.assertNotIn("UNION", query)

    def test_stage_two_only_for_top_200(self):
        fake, report = self.ok_run()
        for cid, marker in MARKERS.items():
            prop = PROP[marker].lower()
            calls = [c for c in fake.calls if c.get("marker") == marker and c.get("tag") == prop]
            self.assertEqual([len(c["values"]) for c in calls], [120, 80], marker)
            asked = {q for c in calls for q in c["values"]}
            lowest = min(self.fixtures[marker], key=lambda q: self.fixtures[marker][q]["sl"])
            self.assertNotIn(lowest, asked, marker)
            others = [c for c in fake.calls if c.get("marker") == marker
                      and c.get("tag") not in ("index", prop, "dump")]     # the dump is diagnostic
            self.assertTrue(others)
            for c in others:
                self.assertLessEqual(set(c["values"]), asked, (marker, c["tag"]))
            self.assertIn("stage 2 asked for the top 200 only (limit 200)", report)
        tags = {(c["marker"], c["tag"]) for c in fake.calls if c.get("marker")}
        for expected in (("stadiums", "p5817"), ("bridges", "p576"), ("bands", "p136"), ("bands", "p495"),
                         ("islands", "p17")):
            self.assertIn(expected, tags)
        self.assertIn(("bands", "dump"), tags)
        for unexpected in (("islands", "p576"), ("bands", "p576"), ("islands", "p5817")):
            self.assertNotIn(unexpected, tags)
        self.assertFalse([t for t in tags if t[1] == "trace"])               # nothing missing: no trace
        stadiums = {q for c in fake.calls if c.get("marker") == "stadiums" for q in c["values"]}
        for qid in ("Q8000020", "Q8000021", "Q8000022", "Q8000023", "Q8000029", "Q8000030", "Q8000031"):
            self.assertNotIn(qid, stadiums)                                  # decided in stage 1

    def test_outputs_match_spec_and_have_no_null_or_broken_values(self):
        _, report = self.ok_run()
        self.assertEqual(sorted(p.stem for p in self.category_files()), sorted(CATEGORY_IDS))
        for cid in CATEGORY_IDS:
            data = self.category(cid)
            (lo, hi), rules, asc = EXPECTED[cid]
            self.assertTrue(lo <= data["itemCount"] <= hi, (cid, data["itemCount"]))
            self.assertEqual(data["drawRules"], rules, cid)
            self.assertEqual(data["normalSort"], "asc")
            self.assertEqual(data["directions"]["asc"], asc)
            self.assertEqual(data["group"], "group4b")
            self.assertEqual(self.g4.validate_category(data), [], cid)
            self.assertTrue(data["sources"] and all(s["sha256"] for s in data["sources"]))
            for it in data["items"]:
                self.assertIsInstance(it["value"], int)
                self.assertNotIn("(", it["label"])
                self.assertIsNone(re.search(r"\d", it["sub"]), it["sub"])
                self.assertLessEqual(it["sub"].count(" / "), 1)
        self.assertEqual(self.category("stadiums-capacity")["title"], "World Stadiums: Seating Capacity")
        self.assertEqual(self.category("bridges-length")["directions"]["desc"], "Longest → Shortest")
        self.assertEqual(report.count("Null/broken record test: PASS — 0 null or broken records"), 4)
        for heading in ("Key item check", "Must-be-excluded check", "Lowest 3", "Highest 3",
                        "Random 6 samples", "Excluded during verification", "Raw source digests",
                        "sourceNote:", "drawRules:", "## Summary", "Group 4B"):
            self.assertIn(heading, report)
        self.assertNotIn("| FAIL", report)
        self.assertNotIn("## Warnings", report)

    # -- Categories ------------------------------------------------------------------
    def test_stadiums_capacity(self):
        _, report = self.ok_run()
        cid = "stadiums-capacity"
        self.assertItem(cid, "Wembley Stadium", 90000, "90,000 seats", "UK")          # preferred value
        self.assertItem(cid, "Estádio do Maracanã", 78838, "78,838 seats", "Brazil")
        self.assertItem(cid, "Estadio Santiago Bernabéu", 83186, "83,186 seats", "Spain")
        self.assertItem(cid, "Near Stadium", 50000, "50,000 seats", "USA")            # within 2,000
        self.assertItem(cid, "Deprecated Capacity Park", 41000, "41,000 seats", "USA")
        self.assertFalse({"Olympic Stadium", "National Stadium", "Olympiastadion", "Estadio Olímpico",
                          "Demolished Arena", "Rising Stadium", "Old Ground", "Tiny Ground", "Mega Bowl",
                          "Paren Park (old)", "Stadium of Light", "Countryless Stadium", "Conflict Stadium",
                          "Former Test Stadium"} & self.labels(cid))
        self.assertIn("Generic stadium name (Olympic Stadium, National Stadium, Olympiastadion): 4 — "
                      "Olympic Stadium, National Stadium, Olympiastadion, Estadio Olímpico", report)
        self.assertIn("Demolished, dissolved or closed (P576): 1 — Demolished Arena", report)
        self.assertIn("Demolished, closed or under construction (P5817): 2 — Rising Stadium: under construction, "
                      "Old Ground: demolished", report)
        self.assertIn("P1083 values differ by more than max(5%, 2,000 seats): 1 — Conflict Stadium 50,000 / 60,000",
                      report)
        self.assertIn("Value outside 25,000–160,000 seats: 2 — Tiny Ground 12,000, Mega Bowl 200,000", report)
        self.assertIn("Same name as another stadium with ≥ 40% of its sitelinks (ambiguous; both excluded): 2",
                      report)
        self.assertIn("No country (P17): 1 — Countryless Stadium", report)
        self.assertIn("Demolished, former or planned stadium (P31): 1 — Former Test Stadium: former stadium", report)
        self.assertIn("| Maracanã | PASS | Estádio do Maracanã", report)              # word match
        self.assertIn("| Camp Nou | PASS | Spotify Camp Nou", report)
        self.assertNotIn("Arena Pantaloneta", self.labels(cid))
        self.assertIn("Documented exception: Upstream Wikidata English label is vandalized (Arena Pantaloneta): "
                      "1 — Arena Pantaloneta Q641448", report)
        self.assertIn("| Olympic Stadium | PASS — not in pool |", report)

    def test_bridges_length(self):
        _, report = self.ok_run()
        cid = "bridges-length"
        self.assertItem(cid, "Golden Gate Bridge", 2737, "2,737 m", "USA")
        self.assertItem(cid, "Tower Bridge", 244, "244 m", "UK")
        self.assertItem(cid, "Øresund Bridge", 7845, "7,845 m", "Denmark / Sweden")    # two countries
        self.assertItem(cid, "Feet Test Bridge", 2737, "2,737 m", "USA")               # foot -> metre
        self.assertItem(cid, "Kilometre Test Viaduct", 2460, "2,460 m", "USA")         # km -> metre
        self.assertItem(cid, "Mile Test Causeway", 38351, "38,351 m", "USA")            # mile -> metre
        self.assertItem(cid, "Preferred Length Bridge", 2000, "2,000 m", "USA")
        self.assertItem(cid, "Edge Tolerance Bridge", 1000, "1,000 m", "USA")          # within 5 %
        self.assertItem(cid, "Sydney Harbour Bridge", 1149, "1,149 m", "Australia")    # stage-0 subclass
        self.assertItem(cid, "Mehmed Paša Sokolović Bridge", 179, "179 m", "Bosnia and Herzegovina")
        self.assertItem(cid, "Test Truss Bridge", 450, "450 m", "USA")
        self.assertFalse({"Ponte Morandi", "Planned Test Bridge", "Span Mix Bridge", "Weird Unit Bridge",
                          "Short Test Bridge", "Victoria Bridge", "Bridge (disambiguation)", "Aqueduct of Segovia",
                          "Roman Water Crossing", "Canal Test Bridge"} & self.labels(cid))
        self.assertIn("Aqueduct, not a bridge (name): 1 — Aqueduct of Segovia", report)
        self.assertIn("Aqueduct, not a bridge (P31): 1 — Roman Water Crossing: Roman aqueduct", report)
        self.assertIn("| Aqueduct of Segovia | PASS — not in pool |", report)
        self.assertIn("Demolished, dissolved or closed (P576): 1 — Ponte Morandi", report)
        self.assertIn("Demolished, closed or under construction (P5817): 1 — Planned Test Bridge: planned", report)
        self.assertIn("P2043 values differ by more than max(5%, 20 m): 1 — Span Mix Bridge 1,991 / 3,911", report)
        self.assertIn("P2043 unit not convertible to m: 1 — Weird Unit Bridge Q999999", report)
        self.assertIn("Value outside 100–200,000 m: 1 — Short Test Bridge 80", report)
        self.assertIn("| Ponte Morandi | PASS — not in pool |", report)

    def test_islands_area(self):
        _, report = self.ok_run()
        cid = "islands-area"
        self.assertItem(cid, "Greenland", 2166086, "2,166,086 km²", "Denmark")         # Kingdom of Denmark
        self.assertItem(cid, "Great Britain", 209331, "209,331 km²", "UK")
        self.assertItem(cid, "Honshu", 227960, "227,960 km²", "Japan")                 # island of Japan
        self.assertItem(cid, "Cyprus", 9251, "9,251 km²", "Cyprus")
        self.assertItem(cid, "Test Lake Isle", 120, "120 km²", "USA")
        self.assertEqual(self.category(cid)["itemCount"], 120)
        self.assertItem(cid, "Borneo", 743330, "743,330 km²", "Brunei / Indonesia")    # at most two
        self.assertItem(cid, "Square Mile Isle", 259, "259 km²", "USA")                # sq mi -> km²
        self.assertItem(cid, "Hectare Isle", 50, "50 km²", "USA")                      # hectare -> km²
        self.assertItem(cid, "Preferred Area Isle", 1000, "1,000 km²", "USA")
        self.assertFalse({"Australia", "Antarctica", "British Isles", "Atlantis", "Testland", "Malta Mix",
                          "Test Mainland",
                          "Tiny Isle", "Saint Island", "Unitless Isle", "Artificial Test Isle"} & self.labels(cid))
        self.assertIn("Continent or mainland, not an island (P31): 1 — Test Mainland: mainland", report)
        self.assertIn("Archipelago or island group, not a single island (P31): 1 — British Isles: archipelago",
                      report)
        self.assertIn("Fictional, legendary or phantom island (P31): 1 — Atlantis: legendary island", report)
        self.assertIn("Country entry, not a single island (P31): 1 — Testland: sovereign state", report)
        self.assertIn("P2046 values differ by more than 5%: 1 — Malta Mix 246 / 316", report)
        self.assertIn("Value outside 10–2,500,000 km²: 3 — Australia 7,688,287, Antarctica 14,200,000, "
                      "Tiny Isle 5", report)                                   # continents: too large anyway
        self.assertIn("P2046 unit not convertible to km²: 1 — Unitless Isle Q199", report)

    def test_bands_formed(self):
        _, report = self.ok_run()
        cid = "bands-formed"
        self.assertItem(cid, "The Beatles", 1960, "1960", "Rock · UK")
        self.assertItem(cid, "Queen", 1970, "1970", "Rock · UK")                       # 3 rock, 1 metal
        self.assertItem(cid, "Metallica", 1981, "1981", "Metal · USA")
        self.assertItem(cid, "Nirvana", 1987, "1987", "Rock · USA")
        self.assertItem(cid, "Linkin Park", 1996, "1996", "Metal · USA")
        self.assertItem(cid, "Led Zeppelin", 1968, "1968", "Rock · UK")                  # England -> UK
        self.assertItem(cid, "Scottish Test Band", 1977, "1977", "Rock · UK")
        self.assertItem(cid, "Exo", 2012, "2012", "Pop · China / South Korea")          # Pop before Electronic
        self.assertNotIn("Kraftwerk", self.labels(cid))
        self.assertIn("Documented exception: Upstream Wikidata P571 is factually incorrect (lists 1961 instead of "
                      "1970): 1 — Kraftwerk Q44892", report)
        self.assertNotIn("ABBA", self.labels(cid))
        self.assertIn("| ABBA | INFO | not in pool: Preferred P571 more than 20 years after an earlier exact year "
                      "(re-founded; conflict) — ABBA 1972 / 2016 |", report)
        self.assertItem(cid, "Daft Punk", 1993, "1993", "Electronic · France")
        self.assertItem(cid, "BTS", 2013, "2013", "Pop · South Korea")
        self.assertItem(cid, "Kino", 1981, "1981", "Punk · Russia")                    # Soviet Union -> Russia
        self.assertItem(cid, "Genreless Group", 1990, "1990", "USA")
        self.assertItem(cid, "Preferred Year Band", 1969, "1969", "USA")
        self.assertFalse({"Berlin Philharmonic", "Vienna Boys' Choir", "Spinal Tap", "Solo Singer", "Blink 1982",
                          "Band (disambiguation)", "Refounded Band", "Conflict Band", "Old Jazz Band",
                          "Nowhere Band", "Coarse Band", "Genesis"} & self.labels(cid))
        self.assertIn("Orchestra or choir, not a band (P31): 2 — Berlin Philharmonic: orchestra, "
                      "Vienna Boys' Choir: choir", report)
        self.assertIn("Fictional band (P31): 1 — Spinal Tap: fictional musical group", report)
        self.assertIn("Solo artist, not a group (P31): 1 — Solo Singer: human", report)
        self.assertIn("Name contains a four-digit year (would give the answer away): 1 — Blink 1982", report)
        self.assertIn("P571 values differ by more than 2 years: 1 — Conflict Band 1970 / 1975", report)
        self.assertIn("Preferred P571 more than 20 years after an earlier exact year (re-founded; conflict): 2 — "
                      "ABBA 1972 / 2016, Refounded Band 1962 / 1990", report)
        self.assertIn("Year outside 1955–2020: 1 — Old Jazz Band 1925", report)
        self.assertIn("No exact year (P571, time precision ≥ 9): 1 — Coarse Band", report)
        self.assertIn("No genre (P136) or country of origin (P495): 1 — Nowhere Band", report)
        self.assertIn("| Spinal Tap | PASS — not in pool |", report)

    def test_kraftwerk_p571_dump_lists_every_statement(self):
        fake, report = self.ok_run()
        dump = [c for c in fake.calls if c.get("tag") == "dump"]
        self.assertEqual([(c["marker"], c["values"]) for c in dump], [("bands", ["Q44892"])])
        q = dump[0]["query"]
        self.assertNotIn("FILTER", q)                                    # every precision and rank
        self.assertNotIn("UNION", q)
        self.assertIn("**P571 statement dump: Kraftwerk (Q44892)** — pool value: not in pool", report)
        for line in ("| Q44892-y0 | 1961 | +1961-01-01T00:00:00Z | 11 | PreferredRank |",
                     "| Q44892-y2 | 1968 | +1968-01-01T00:00:00Z | 7 | DeprecatedRank |",
                     "| Q44892-y1 | 1970 | +1970-01-01T00:00:00Z | 11 | NormalRank |"):
            self.assertIn(line, report)

    def test_failed_dump_is_not_fatal(self):
        fake = FakeNetwork(self.g4, self.fixtures, "direct")

        def flaky(url, **kw):
            if "-dump\n" in urllib.parse.unquote_plus(url):
                raise self.g4.FetchError("dump: HTTP 429 (retry in 3600s)")
            return fake(url, **kw)

        self.g4.http_fetch = flaky
        self.assertEqual(self.g4.main(["--root", str(self.root)]), 0)
        report = (self.root / "data" / "reports" / "group4b-report.md").read_text(encoding="utf-8")
        self.assertIn("- dump query failed: dump: HTTP 429", report)

    def test_info_checks_never_warn(self):
        for qid in ("Q133566",):
            self.fixtures["stadiums"][qid]["cls"] = "Q0"                       # San Siro missing
        self.fixtures["islands"]["Q9500004"]["stmts"] = [(25711, KM2, NORMAL), (30000, KM2, NORMAL)]  # Sicily
        self.fixtures["islands"]["Q9500005"]["ended"] = True                  # (ignored for islands)
        self.fixtures["islands"]["Q9500005"]["P31"] = ["island", "archipelago"]   # Cyprus
        _, report = self.ok_run()
        for name in ("San Siro", "Sicily", "Cyprus"):
            self.assertRegex(report, rf"\| {name} \| INFO \| not in pool")
        self.assertIn("- Status: **PASSED**", report)
        self.assertNotIn("## Warnings", report)

    def test_stadium_checks_match_other_names_and_trace_by_qid(self):
        _, report = self.ok_run()
        self.assertIn("| Santiago Bernabéu | PASS | Estadio Santiago Bernabéu", report)
        self.assertIn("| San Siro | PASS | Stadio Giuseppe Meazza", report)
        self.fixtures["stadiums"]["Q133566"]["cls"] = "Q0"                 # San Siro: not indexed
        shutil.rmtree(self.root / "data", ignore_errors=True)
        fake, report = self.ok_run()
        self.assertEqual([(c["marker"], c["values"]) for c in fake.calls if c.get("tag") == "trace"],
                         [("stadiums", ["Q133566"])])
        self.assertIn("| San Siro | Q133566 | Stadio Giuseppe Meazza |", report)

    # -- Paths, trace and failures ---------------------------------------------------
    def test_missing_key_item_trace(self):
        self.fixtures["bands"]["Q15920"]["cls"] = "Q0"                             # Metallica: not indexed
        self.fixtures["bridges"]["Q9000003"]["stmts"] = [(1991, M, NORMAL), (3911, M, NORMAL)]  # Akashi
        self.fixtures["stadiums"]["Q8000007"]["P5817"] = ["under construction"]    # Camp Nou: info
        fake, report = self.ok_run()
        self.assertEqual([(c["marker"], c["values"]) for c in fake.calls if c.get("tag") == "trace"],
                         [("bands", ["Q15920"])])
        self.assertIn("| Metallica | Q15920 | Metallica | musical group | not in the stage-1 index: none of its "
                      "P31 classes is in the class list", report)
        self.assertIn("| Akashi Kaikyō Bridge | FAIL | not in pool: P2043 values differ by more than "
                      "max(5%, 20 m) — Akashi Kaikyō Bridge 1,991 / 3,911 |", report)
        self.assertIn("| Camp Nou | INFO | not in pool:", report)
        warnings = report.split("## Warnings", 1)[1].split("## Summary", 1)[0]
        self.assertIn("Metallica", warnings)
        self.assertNotIn("Camp Nou", warnings)                                     # info: no warning

    def test_schema_about_fallback_used_once_when_primary_gives_zero_rows(self):
        exit_code, fake, report = self.run_script("inverse")
        self.assertEqual(exit_code, 0, report)
        index = [c for c in fake.calls if c.get("tag") == "index"]
        self.assertEqual(len(index), 8)
        for first, second in zip(index[0::2], index[1::2]):
            self.assertNotIn(INVERSE, first["query"])
            self.assertIn(INVERSE, second["query"])
        self.assertEqual(report.count("schema:about fallback used"), 4)

    def test_zero_rows_fails_with_diagnostics_and_writes_nothing(self):
        exit_code, _, report = self.run_script("none")
        self.assertEqual(exit_code, 1)
        self.assertEqual(self.category_files(), [])
        self.assertIn("no usable rows with either sitelinks path", report)
        self.assertIn("FAILED — no category file was written", report)

    def test_missing_bindings_fails(self):
        exit_code, _, report = self.run_script("broken")
        self.assertEqual(exit_code, 1)
        self.assertEqual(self.category_files(), [])
        self.assertIn("no results.bindings", report)

    def test_failed_validation_writes_no_category_file(self):
        self.g4.CATEGORIES["islands-area"]["target"] = 50                          # below 100-120
        exit_code, _, report = self.run_script("direct")
        self.assertEqual(exit_code, 1)
        self.assertEqual(self.category_files(), [])
        self.assertIn("item count 50 is outside 100-130", report)

    # -- HTTP 429 ----------------------------------------------------------------------
    def _http_429(self, responses):
        g4, sleeps, queue = self.g4, [], list(responses)

        class Ok:
            status = 200

            def __init__(self):
                self.data = [b'{"ok": true}', b""]

            def read(self, _n):
                return self.data.pop(0)

            def __enter__(self):
                return self

            def __exit__(self, *exc):
                return False

        class Opener:
            def open(self, request, timeout):
                item = queue.pop(0)
                if item == "ok":
                    return Ok()
                if item == "timeout":
                    raise TimeoutError("The read operation timed out")
                text, retry_after = item
                headers = email.message.Message()
                if retry_after is not None:
                    headers["Retry-After"] = str(retry_after)
                raise urllib.error.HTTPError(request.full_url, 429, "Too Many Requests", headers,
                                             io.BytesIO((text or "Too Many Requests").encode()))

        g4._OPENER = Opener()
        g4.time.sleep = sleeps.append
        return sleeps

    def test_rate_limit_short_wait_is_honoured(self):
        sleeps = self._http_429([("30s of query time per 60s. Please retry in 15s", None), "ok"])
        self.assertEqual(self.g4.http_fetch("https://qlever.dev/api/wikidata?query=x"), (200, b'{"ok": true}'))
        self.assertEqual(sleeps, [17.0])

    def test_rate_limit_long_wait_fails_fast(self):
        sleeps = self._http_429([("Please retry in 3600s", None), "ok"])
        with self.assertRaises(self.g4.FetchError) as ctx:
            self.g4.http_fetch("https://qlever.dev/api/wikidata?query=x", label="q")
        self.assertIn("rate limited for 3600 s", str(ctx.exception))
        self.assertEqual(sleeps, [])

    def test_failure_lists_every_attempt(self):
        sleeps = self._http_429(["timeout", ("Please retry in 15s", None), ("Please retry in 15s", None)])
        with self.assertRaises(self.g4.FetchError) as ctx:
            self.g4.http_fetch("https://qlever.dev/api/wikidata?query=x", label="bands")
        message = str(ctx.exception)
        self.assertIn("failed after 3 attempts", message)
        self.assertIn("attempt 1: timeout", message)
        self.assertIn("attempt 3: HTTP 429", message)
        self.assertEqual(sleeps, [1.5, 17.0])

    # -- Units and guards --------------------------------------------------------------
    def test_helpers(self):
        g4 = self.g4
        bridges, stadiums = g4.CATEGORIES["bridges-length"], g4.CATEGORIES["stadiums-capacity"]
        self.assertEqual(g4.choose_measure({"a": (1000.0, False, M), "b": (1050.0, False, M)}, bridges),
                         (1000.0, None))
        self.assertEqual(g4.choose_measure({"a": (1000.0, False, M), "b": (1060.0, False, M)}, bridges),
                         (None, "1,000 / 1,060"))
        self.assertEqual(g4.choose_measure({"a": (300.0, False, M), "b": (318.0, False, M)}, bridges),
                         (300.0, None))                                       # 20 m floor
        self.assertEqual(g4.choose_measure({"a": (60000.0, True, "Q199"), "b": (40000.0, False, "Q199")},
                                           stadiums), (60000.0, None))         # preferred first
        self.assertEqual(g4.choose_measure({"a": (None, False, "Q5")}, bridges), (None, "unit: Q5"))
        self.assertEqual(g4.choose_measure({}, bridges), (None, "none"))
        rows = [{"item": iri("Q1"), "st": v("s1"), "amount": v("+2.5"), "unit": iri(KM), "rank": v(NORMAL)},
                {"item": iri("Q1"), "st": v("s2"), "amount": v("+100"), "unit": iri("Q5"), "rank": v(NORMAL)},
                {"item": iri("Q1"), "st": v("s3"), "amount": v("+9"), "unit": iri(M), "rank": v(DEPRECATED)}]
        got = g4.collect_quantities(rows, g4.LENGTH_UNITS_TO_M)["Q1"]
        self.assertEqual(got, {"s1": (2500.0, False, KM), "s2": (None, False, "Q5")})
        self.assertEqual(g4.collect_quantities(rows[:1], None)["Q1"]["s1"][0], 2.5)    # a count: no unit
        self.assertEqual(g4.genre_of(["rock music", "hard rock", "heavy metal"]), "Rock")
        self.assertEqual(g4.genre_of(["heavy metal", "thrash metal", "hard rock"]), "Metal")
        self.assertEqual(g4.genre_of(["K-pop", "hip hop music", "pop music"]), "Pop")
        self.assertEqual(g4.genre_of(["rock music", "pop music"]), "Pop")              # tie: Pop first now
        self.assertEqual(g4.genre_of(["rock music", "pop rock", "pop music"]), "Rock")  # pop rock is rock
        self.assertEqual(g4.genre_of(["K-pop", "electronic dance music"]), "Pop")
        self.assertEqual(g4.genre_of(["hard rock", "blues rock", "heavy metal"]), "Rock")   # Led Zeppelin
        self.assertEqual(g4.genre_of(["electronic music", "krautrock", "synth-pop"]), "Electronic")  # Kraftwerk
        self.assertEqual(g4.genre_of(["French house", "electronic music", "disco"]), "Electronic")
        names = {"GBR": "UK", "DEU": "Germany"}
        found = {"Q1": {"a": {"label": "England"}, "b": {"label": "Wales"}}}
        self.assertEqual(g4.country_names(found, "Q1", names, {}), [("UK", "GBR", False)])
        self.assertEqual(g4.genre_of(["polka"]), "")
        self.assertEqual(g4.fmt_value(stadiums, 90000), "90,000 seats")
        self.assertEqual(g4.fmt_value(g4.CATEGORIES["islands-area"], 2166086), "2,166,086 km²")
        self.assertEqual(g4.fmt_value(g4.CATEGORIES["bands-formed"], 1970), "1970")
        self.assertIsNotNone(g4.stage1_problem("stadiums-capacity", "Estadio Olímpico"))
        self.assertIsNone(g4.stage1_problem("stadiums-capacity", "Olympic Stadium of Testville"))
        self.assertIsNone(g4.stage1_problem("bridges-length", "25 de Abril Bridge"))
        self.assertIsNotNone(g4.stage1_problem("bands-formed", "Blink 1982"))
        self.assertIsNone(g4.stage1_problem("islands-area", "Island 1914"))           # year rule: bands only
        self.assertEqual(g4.place_of([("Azerbaijan", "AZE", False), ("Russia", "RUS", True)]), "Azerbaijan")

    def test_blocked_and_unknown_hosts_are_refused(self):
        for url in ("https://en.wikipedia.org/wiki/X", "https://www.wikidata.org/wiki/Q1",
                    "https://query.wikidata.org/sparql", "https://example.com/"):
            with self.assertRaises(self.g4.FetchError):
                self.g4.check_host(url)
        for url in ("https://qlever.dev/api/wikidata", "https://gitlab.com/x"):
            self.g4.check_host(url)

    def test_no_wikimedia_host_is_contacted(self):
        fake, _ = self.ok_run()
        for call in fake.calls:
            self.assertIn(call["host"], {"qlever.dev", "gitlab.com"})
            if call["host"] == "qlever.dev":
                self.assertEqual(call["accept"], "application/sparql-results+json")

    def test_workflow_offers_group4b(self):
        text = WORKFLOW.read_text(encoding="utf-8")
        self.assertRegex(text, r"(?m)^\s*- group4b\s*$")
        self.assertIn('group4b) script="scripts/fetch_group4b_places_music.py"', text)
        self.assertIn('report=data/reports/${GROUP}-report.md', text)
        self.assertIn("GITHUB_STEP_SUMMARY", text)
        self.assertIn("data/categories/*.json data/reports/*.md", text)


if __name__ == "__main__":
    unittest.main()
