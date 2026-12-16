"""Offline tests for scripts/fetch_group5a_economy_tech.py (standard library only, no network).

Every HTTP call is replaced by a fake that imitates the World Bank Open Data API,
QLever and GitLab (REST Countries). The synthetic data contains the traps the script
must catch: aggregates and dependent territories, stale and empty World Bank values,
micro-states, country-level box office next to the worldwide gross, non-dollar
grosses, conflicting grosses, short films, remakes, closed websites, news sites,
video games and adult sites, cancelled and future Olympic Games and cities that
hosted more than one Games.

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
SCRIPT = REPO / "scripts" / "fetch_group5a_economy_tech.py"
WORKFLOW = REPO / ".github" / "workflows" / "build-data.yml"
INVERSE = "^schema:about/wikibase:sitelinks"
WD = "http://www.wikidata.org/entity/"
NORMAL = "http://wikiba.se/ontology#NormalRank"
PREFERRED = "http://wikiba.se/ontology#PreferredRank"
DEPRECATED = "http://wikiba.se/ontology#DeprecatedRank"
USD, EUR = "Q4917", "Q4916"
GDP, PCAP = "NY.GDP.MKTP.CD", "NY.GDP.PCAP.CD"
SUMMER, WINTER = "Q159821", "Q82414"
CATEGORY_IDS = ["countries-gdp", "countries-gdp-per-capita", "movies-box-office", "websites-apps-launch",
                "olympic-host-cities"]
EXPECTED = {
    "countries-gdp": ((130, 160), {"allowEqual": False, "minGapPct": 10}, "Smallest → Largest"),
    "countries-gdp-per-capita": ((130, 160), {"allowEqual": False, "minGapPct": 10}, "Lowest → Highest"),
    "movies-box-office": ((90, 120), {"allowEqual": False, "minGapPct": 8}, "Lowest → Highest"),
    "websites-apps-launch": ((85, 120), {"allowEqual": False, "minGapAbs": 1}, "Oldest → Newest"),
    "olympic-host-cities": ((24, 45), {"allowEqual": False, "minGapAbs": 2}, "Oldest → Newest"),
}


def load_module():
    spec = importlib.util.spec_from_file_location("fetch_group5a_economy_tech", SCRIPT)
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


def hq(text: str) -> str:
    return f"Q9{zlib.crc32(text.encode()) % 99999}"


# --------------------------------------------------------------------------
# Synthetic sources
# --------------------------------------------------------------------------
def build_fixtures() -> dict:
    rnd = random.Random(5)
    fx: dict = {"rest": [], "wb": {GDP: [], PCAP: []}, "movies": {}, "websites": {}, "olympics": {}, "places": {},
                "directors": {}, "subclasses": {}}

    # -- REST Countries + World Bank ---------------------------------------------------
    regions = ("Africa", "Americas", "Asia", "Europe", "Oceania")

    def country(iso, name, region, population, gdp, pcap, *, independent=True, years=(2019, 2020, 2021, 2022, 2023),
                rest=True, nulls=()):
        if rest:
            fx["rest"].append({"cca3": iso, "name": {"common": name}, "region": region,
                               "population": population, "independent": independent})
        for ind, value in ((GDP, gdp), (PCAP, pcap)):
            for year in range(2019, 2024):
                fx["wb"][ind].append({"indicator": {"id": ind, "value": ind}, "country": {"id": iso[:2], "value": name},
                                      "countryiso3code": iso, "date": str(year),
                                      "value": (value * (0.95 + 0.01 * (year - 2019))
                                                if year in years and year not in nulls and value is not None else None),
                                      "unit": "", "obs_status": "", "decimal": 0})

    # value given = the 2023 value / (0.99) roughly; display tests use exact 2023 values below
    def exact(value):        # the generator multiplies 2023 by 0.99: undo that for exact displays
        return value / 0.99

    country("USA", "United States", "Americas", 334_000_000, exact(27.36e12), exact(80412))
    country("CHN", "China", "Asia", 1_410_000_000, exact(17.79e12), exact(12614))
    country("DEU", "Germany", "Europe", 84_000_000, exact(4.46e12), exact(52746))
    country("JPN", "Japan", "Asia", 124_000_000, exact(4.21e12), exact(33834))
    country("IND", "India", "Asia", 1_430_000_000, exact(3.55e12), exact(2485))
    country("GBR", "United Kingdom", "Europe", 68_000_000, exact(3.34e12), exact(48867))
    country("FRA", "France", "Europe", 68_000_000, exact(3.03e12), exact(44461))
    country("BRA", "Brazil", "Americas", 216_000_000, exact(2.17e12), exact(10044))
    country("TUR", "Turkey", "Asia", 85_000_000, exact(1.108e12), exact(12986))
    country("LUX", "Luxembourg", "Europe", 660_000, exact(85.76e9), exact(128259))
    country("CHE", "Switzerland", "Europe", 8_800_000, exact(884.9e9), exact(99995))
    country("NOR", "Norway", "Europe", 5_500_000, exact(485.5e9), exact(87962))
    country("SGP", "Singapore", "Asia", 5_900_000, exact(501.4e9), exact(84734))
    country("XFT", "Format Test Land", "Africa", 9_000_000, exact(450.3e9), exact(5000))     # $450B
    country("XFS", "Small Format Land", "Africa", 9_000_000, exact(18.43e9), exact(5100))    # $18.4B
    country("XFR", "Rounding Land", "Asia", 9_000_000, exact(999.7e9), exact(5200))          # $1.00T
    # traps
    country("MCO", "Monaco", "Europe", 39_000, exact(9.0e9), exact(240862))
    country("LIE", "Liechtenstein", "Europe", 38_000, exact(7.0e9), exact(197505))
    country("SMR", "San Marino", "Europe", 34_000, exact(1.9e9), exact(52000))
    country("PRI", "Puerto Rico", "Americas", 3_200_000, exact(117e9), exact(36000), independent=False)
    country("HKG", "Hong Kong", "Asia", 7_500_000, exact(382e9), exact(50000), independent=False)
    country("WLD", "World", "", 0, exact(105e12), exact(13000), rest=False)                   # aggregate
    country("EUU", "European Union", "", 0, exact(18.3e12), exact(41000), rest=False)         # aggregate
    country("XST", "Staleland", "Africa", 3_000_000, exact(50e9), exact(4000), years=(2019, 2020))   # 3 years old
    country("XTW", "Twoyearland", "Africa", 3_000_000, exact(60e9), exact(4100), years=(2019, 2020, 2021))
    country("XNU", "Nullland", "Africa", 3_000_000, None, None)
    for i in range(160):
        country(f"Y{chr(65 + i // 26)}{chr(65 + i % 26)}", f"Country {code(i)}", regions[i % 5],
                1_000_000 + i * 50_000, exact(rnd.uniform(1e9, 2e11)), exact(rnd.uniform(500, 60000)))

    # -- Movies ----------------------------------------------------------------------
    def film(qid, label, sl, stmts, *, directors=(("Q7100001", "Test Director", 50),), p31=(("Q11424", "film"),),
             cls="Q11424"):
        fx["movies"][qid] = {"labels": [(label, "en")], "sl": sl, "stmts": list(stmts), "P31": list(p31),
                             "cls": cls}
        fx["directors"][qid] = list(directors)

    world, us = ("Q16502",), ("Q30",)
    film("Q24871", "Avatar", 400, [(2923706026, USD, NORMAL, ())], directors=(("Q42574", "James Cameron", 90),))
    film("Q23781155", "Avengers: Endgame", 399, [(2799439100, USD, PREFERRED, ()), (2797800564, USD, NORMAL, ())],
         directors=(("Q7100002", "Joe Russo", 60), ("Q7100003", "Anthony Russo", 60)))
    film("Q44578", "Titanic", 398, [(2264750694, USD, NORMAL, world), (659363944, USD, NORMAL, us)],
         directors=(("Q42574", "James Cameron", 90),))
    film("Q9000100", "Titanic", 32, [(500000, USD, NORMAL, ())])              # 1953: far fewer sitelinks
    film("Q167726", "Jurassic Park", 397, [(1058000000, USD, NORMAL, ()), (1100000000, USD, NORMAL, ())])
    film("Q163872", "The Dark Knight", 396, [(1006234167, USD, NORMAL, ())])
    film("Q25188", "Inception", 395, [(836800000, USD, NORMAL, ("Q2",))])     # Earth = worldwide
    film("Q246283", "Frozen", 394, [(1290000000, USD, NORMAL, ("Q13780930",))], cls="Q202866",
         p31=(("Q202866", "animated film"),))
    film("Q108839994", "Oppenheimer", 393, [(975800000, USD, NORMAL, ()), (12000000, USD, DEPRECATED, ())])
    film("Q9000101", "Three Directors Film", 392, [(300000000, USD, NORMAL, ())],
         directors=(("Q7100004", "Alpha Director", 10), ("Q7100005", "Beta Director", 80),
                    ("Q7100006", "Gamma Director", 40)))
    # traps
    film("Q9000110", "Local Only Film", 391, [(400000000, USD, NORMAL, us)])
    film("Q9000111", "Euro Film", 390, [(300000000, EUR, NORMAL, ())])
    film("Q9000112", "Conflict Gross Film", 389, [(500000000, USD, NORMAL, ()), (700000000, USD, NORMAL, ())])
    film("Q9000113", "Small Film", 388, [(50000000, USD, NORMAL, ())])
    film("Q9000114", "Short Hit", 387, [(150000000, USD, NORMAL, ())], p31=(("Q11424", "film"), ("Q24862", "short film")))
    film("Q9000115", "No Director Film", 386, [(150000000, USD, NORMAL, ())], directors=())
    film("Q9000116", "Movie (disambiguation)", 385, [(150000000, USD, NORMAL, ())])
    film("Q9000117", "The Lion King", 384, [(968000000, USD, NORMAL, ())])
    film("Q9000118", "The Lion King", 300, [(1657000000, USD, NORMAL, ())])
    film("Q9000119", "Solaris", 100, [(150000000, USD, NORMAL, ())])
    film("Q9000120", "Solaris", 40, [(9000000, USD, NORMAL, ())])            # rival below the 45 floor
    film("Q9000121", "Preferred Gross Film", 384, [(800000000, USD, PREFERRED, world), (400000000, USD, NORMAL, ())])
    film("Q9000122", "No Gross Film", 383, [])
    for i in range(240):
        film(f"Q{9100000 + i}", f"Film {code(i)}", 299 - i, [(int(rnd.uniform(1.2e8, 2e9)), USD, NORMAL, ())],
             directors=((f"Q{7200000 + i}", f"Director {code(i)}", 20),))

    # -- Websites and apps -------------------------------------------------------------
    fx["subclasses"]["websites"] = {
        "Q35127": [("Q9910001", "online streaming service"), ("Q9910002", "news website"),
                   ("Q9910003", "online shop"), ("Q9910004", "blog"), ("Q9910005", "online encyclopedia"),
                   ("Q9910006", "software forge")],
        "Q620615": [("Q9910010", "instant messaging client"), ("Q9910011", "mobile game")],
    }

    def site(qid, label, sl, p571=None, *, years=None, p577=(), p31=("website",), cls="Q35127", ended=False):
        years = years if years is not None else ([(p571, 11, NORMAL)] if p571 else [])
        fx["websites"][qid] = {"labels": [(label, "en")], "sl": sl, "P571": years,
                               "P577": [(y, 11, NORMAL) for y in p577], "ended": ended,
                               "P31": [(hq(t), t) for t in p31], "cls": cls}

    site("Q9366", "Google Search", 400, 1997, p31=("web search engine", "website"), cls="Q4182287")
    site("Q866", "YouTube", 399, 2005, p31=("video hosting service", "website"), cls="Q1268865")
    site("Q52", "Wikipedia", 398, 2001, p31=("online encyclopedia", "wiki", "website"), cls="Q9910005")
    site("Q355", "Facebook", 397, 2004, p31=("social networking service", "website"), cls="Q3220391")
    site("Q209330", "Instagram", 396, 2010, p31=("social networking service", "mobile app"), cls="Q3220391")
    site("Q1049511", "WhatsApp", 395, 2009, p31=("instant messaging client", "mobile app"), cls="Q9910010")
    site("Q1136", "Reddit", 394, 2005, p31=("social news website", "website"))
    site("Q364", "GitHub", 393, 2008, p31=("software forge", "social networking service", "website"),
         cls="Q9910006")                                   # live: tagged Social Media before the fix
    site("Q115564437", "ChatGPT", 369, 2022, p31=("chatbot", "web application"))
    site("Q9500126", "Threads", 368, 2023, p31=("social networking service", "mobile app"), cls="Q3220391")
    site("Q213660", "LinkedIn", 392, 2003, p31=("social networking service",), cls="Q3220391")
    site("Q48938223", "TikTok", 391, 2016, p31=("video sharing platform", "mobile app"), cls="Q620615")
    site("Q689141", "Spotify", 390, None, p577=(2008,), p31=("online streaming service",), cls="Q9910001")
    site("Q907311", "Netflix", 389, 1997, p31=("online streaming service",), cls="Q9910001")
    site("Q9500100", "Discord", 388, 2015, p31=("instant messaging client", "VoIP software"), cls="Q9910010")
    site("Q3884", "Amazon", 387, 1994, p31=("online shop", "website"), cls="Q9910003")
    site("Q337535", "Steam", 386, 2003, p31=("digital distribution platform", "website"))
    site("Q6368", "Test Browser", 385, 2008, p31=("web browser",), cls="Q6368")
    # traps
    site("Q9500110", "Google+", 384, 2011, p31=("social networking service",), cls="Q3220391", ended=True)
    site("Q9500111", "Vine", 383, 2013, p31=("video hosting service",), cls="Q1268865", ended=True)
    site("Q9500112", "The New York Times", 382, 1996, p31=("newspaper", "website"))
    site("Q9500113", "Gov Portal", 381, 2000, p31=("government website", "website"))
    site("Q9500114", "Uni Site", 380, 1999, p31=("university website", "website"))
    site("Q9500115", "World of Warcraft", 379, 2004, p31=("video game", "website"))
    site("Q9500116", "Pornhub", 378, 2007, p31=("pornographic website", "website"))
    site("Q9500117", "Web 2000 Portal", 377, 2000)
    site("Q9500118", "Site (disambiguation)", 376, 2000)
    site("Q9500119", "Old Archive", 375, 1980)
    site("Q9500120", "Future App", 374, 2024, p31=("mobile app",), cls="Q620615")
    site("Q9500121", "Conflict Site", 373, years=[(2000, 11, NORMAL), (2005, 11, NORMAL)])
    site("Q9500122", "Coarse Site", 372, years=[(2000, 8, NORMAL)])
    site("Q9500123", "Indexed News Site", 371, 2001, p31=("news website",), cls="Q9910002")   # dropped subclass
    site("Q9500124", "Mixer", 370, 2016)
    site("Q9500125", "Mixer", 300, 2012)
    kinds = (("social networking service",), ("web search engine",), ("online streaming service",),
             ("instant messaging client",), ("online shop",), ("website",), ("mobile app",))
    for i in range(220):
        site(f"Q{9600000 + i}", f"Site {code(i)}", 299 - i, rnd.randint(1995, 2022), p31=kinds[i % 7])

    # -- Olympic Games -----------------------------------------------------------------
    def place(name, classes=("city",), sl=150, country=None, p131=None):
        qid = f"Q{8700000 + zlib.crc32(name.encode()) % 90000}"
        fx["places"][qid] = {"label": name, "classes": list(classes), "sl": sl,
                             "country": [country] if country else [], "p131": p131}
        return qid, name

    host_sl = {"Sochi": 150, "Krasnaya Polyana": 40, "Turin": 180, "Sestriere": 60, "Vancouver": 200,
               "Whistler": 90, "Melbourne": 200, "Stockholm": 190}
    host_cls = {"Krasnaya Polyana": ("urban-type settlement",), "Sestriere": ("comune",),
                "Whistler": ("resort municipality",)}              # a settlement despite "resort"
    city_cty = {"Helsinki": ("Finland", "FIN"), "Garmisch-Partenkirchen": ("Germany", "DEU")}   # cancelled 1940

    def games(year, kind, cities, *, country=None, city_country=None, sl=None, label=None, rel=None, venues=()):
        qid = f"Q{8800000 + year * 2 + (kind == 'Winter')}"
        cls = SUMMER if kind == "Summer" else WINTER
        # Summer Games via P3450, Winter Games via P179, some also via P361 (merged by QID);
        # nothing via P527, so that relation query comes back empty.
        rel = rel if rel is not None else (("P3450",) if kind == "Summer" else ("P179",)) + \
            (("P361",) if year % 12 == 0 else ())
        p276 = [place(n, host_cls.get(n, ("city",)), host_sl.get(n, 150), city_cty.get(n, city_country))
                for n in cities]
        p276 += [place(n, vcls, 30, city_country, p131) for n, vcls, p131 in venues]
        fx["olympics"][qid] = {
            "labels": [(label or f"{year} {kind} Olympics", "en")], "sl": sl or (200 - (2024 - year) // 2),
            "P580": [(year, 11, NORMAL)], "P585": [], "cls": cls, "rel": list(rel),
            "P31": [("Q1656682", "event")],
            "P276": p276,
            "countries": [country] if country else [], "cityCountries": [city_country] if city_country else []}

    def c(name, iso):
        return (name, iso)

    usa, uk, fra, ger, jpn, ita = c("United States", "USA"), c("United Kingdom", "GBR"), c("France", "FRA"), \
        c("Germany", "DEU"), c("Japan", "JPN"), c("Italy", "ITA")
    summer = [(1896, ["Athens"], c("Greece", "GRC")), (1900, ["Paris"], fra), (1904, ["St. Louis"], usa),
              (1908, ["London"], uk), (1912, ["Stockholm"], c("Sweden", "SWE")), (1916, ["Berlin"], ger),
              (1920, ["Antwerp"], c("Belgium", "BEL")), (1924, ["Paris"], fra), (1928, ["Amsterdam"], c("Netherlands", "NLD")),
              (1932, ["Los Angeles"], usa), (1936, ["Berlin"], ger), (1940, ["Tokyo", "Helsinki"], jpn),
              (1944, ["London"], uk),
              (1948, ["London"], uk), (1952, ["Helsinki"], c("Finland", "FIN")), (1956, ["Melbourne", "Stockholm"], c("Australia", "AUS")),
              (1960, ["Rome"], ita), (1964, ["Tokyo"], jpn), (1968, ["Mexico City"], c("Mexico", "MEX")),
              (1972, [], ger), (1976, ["Montreal"], c("Canada", "CAN")), (1980, ["Moscow"], c("Russia", "RUS")),
              (1984, ["Los Angeles"], usa), (1988, ["Seoul"], c("South Korea", "KOR")), (1992, ["Barcelona"], c("Spain", "ESP")),
              (1996, ["Atlanta"], usa), (2000, ["Sydney"], c("Australia", "AUS")), (2004, ["Athens"], c("Greece", "GRC")),
              (2008, ["Beijing"], c("China", "CHN")), (2012, ["London"], uk), (2016, ["Rio de Janeiro"], c("Brazil", "BRA")),
              (2020, ["Tokyo"], jpn), (2024, ["Paris"], fra), (2028, ["Los Angeles"], usa)]
    winter = [(1924, ["Chamonix"], fra), (1928, ["St. Moritz"], c("Switzerland", "CHE")),
              (1932, ["Lake Placid"], usa), (1936, ["Garmisch-Partenkirchen"], ger),
              (1940, ["Sapporo", "Garmisch-Partenkirchen"], jpn),
              (1944, ["Cortina d'Ampezzo"], ita), (1948, ["St. Moritz"], c("Switzerland", "CHE")),
              (1952, ["Oslo"], c("Norway", "NOR")), (1956, ["Cortina d'Ampezzo"], ita),
              (1960, ["Squaw Valley"], usa), (1964, ["Innsbruck"], c("Austria", "AUT")), (1968, ["Grenoble"], fra),
              (1972, ["Sapporo"], jpn), (1976, ["Innsbruck"], c("Austria", "AUT")), (1980, ["Lake Placid"], usa),
              (1984, ["Sarajevo"], c("Bosnia and Herzegovina", "BIH")), (1988, ["Calgary"], c("Canada", "CAN")),
              (1992, ["Albertville"], fra), (1994, [], c("Norway", "NOR")), (1998, ["Nagano"], jpn),
              (2002, ["Salt Lake City"], usa), (2006, ["Turin", "Sestriere"], ita),
              (2010, ["Vancouver", "Whistler"], c("Canada", "CAN")),
              (2014, ["Sochi", "Krasnaya Polyana"], c("Russia", "RUS")), (2018, ["PyeongChang"], c("South Korea", "KOR")),
              (2022, ["Beijing"], c("China", "CHN")), (2026, ["Milan", "Cortina d'Ampezzo"], ita),
              (2034, ["Salt Lake City"], usa)]
    venues = {  # (name, P31 classes, P131 town)
        (1972, "Summer"): [("Munich Olympic Stadium", ("stadium",), (("Q8799101", "Munich"), ("Germany", "DEU")))],
        (2000, "Summer"): [("Stadium Australia", ("stadium",), None)],
        (1994, "Winter"): [("Lysgårdsbakken", ("ski jumping hill",), None), ("Håkons Hall", ("indoor arena",), None),
                           ("Hamar Olympic Hall", ("speed skating oval",), None)],
    }
    for year, cities, country_ in summer:
        games(year, "Summer", cities, city_country=country_, country=country_, venues=venues.get((year, "Summer"), ()))
    for year, cities, country_ in winter:
        games(year, "Winter", cities, city_country=country_, venues=venues.get((year, "Winter"), ()),
              country=("Yugoslavia", "") if year == 1984 else country_)          # games P17: historical
    games(1992, "Summer", ["Barcelona"], city_country=("Spain", "ESP"), country=("Spain", "ESP"),
          rel=("P361",))                                                         # only via P361
    noise = ["Swimming at the 2024 Summer Olympics", "Turkey at the 1992 Summer Olympics",
             "2024 Summer Olympics medal table", "Bids for the 2024 Summer Olympics", "2020 Summer Paralympics",
             "2010 Summer Youth Olympics"]
    for n, label in enumerate(noise):
        fx["olympics"][f"Q{8900000 + n}"] = {"labels": [(label, "en")], "sl": 300 - n, "P580": [(2024, 11, NORMAL)],
                                             "P585": [], "cls": SUMMER, "rel": ["P361"], "P31": [],
                                             "P276": [("Q8799000", "Paris")], "countries": [], "cityCountries": []}
    return fx


class FakeNetwork:
    """World Bank, QLever and GitLab. mode: direct / inverse / none / broken / wb-broken."""

    def __init__(self, module, fixtures: dict, mode: str = "direct", pcap_pages: int = 2):
        self.g5, self.fx, self.mode, self.pcap_pages = module, fixtures, mode, pcap_pages
        self.calls: list[dict] = []

    @staticmethod
    def _sparql(rows: list[dict]) -> bytes:
        return json.dumps({"head": {"vars": []}, "results": {"bindings": rows}}).encode()

    def _world_bank(self, url: str) -> tuple[int, bytes]:
        parts = urllib.parse.urlsplit(url)
        indicator = parts.path.rsplit("/", 1)[-1]
        query = urllib.parse.parse_qs(parts.query)
        assert query["format"] == ["json"] and query["per_page"] == ["2000"] and query["mrv"] == ["5"], url
        if self.mode == "wb-broken":
            return 200, json.dumps([{"message": [{"id": "120", "key": "Invalid value"}]}]).encode()
        rows = self.fx["wb"][indicator]
        pages = self.pcap_pages if indicator == PCAP else 1
        page = int(query.get("page", ["1"])[0])
        size = -(-len(rows) // pages)
        part = rows[(page - 1) * size: page * size]
        return 200, json.dumps([{"page": page, "pages": pages, "per_page": 2000, "total": len(rows)}, part]).encode()

    def __call__(self, url: str, *, accept: str = "application/json", label: str = ""):
        self.g5.check_host(url)
        host = urllib.parse.urlsplit(url).hostname
        call = {"host": host, "url": url, "accept": accept, "query": "", "values": []}
        self.calls.append(call)
        if host == "gitlab.com":
            return 200, json.dumps(self.fx["rest"]).encode()
        if host == "api.worldbank.org":
            return self._world_bank(url)
        query = urllib.parse.parse_qs(urllib.parse.urlsplit(url).query)["query"][0]
        call["query"] = query
        if self.mode == "broken":
            return 200, json.dumps({"exception": "Unknown prefix", "query": "..."}).encode()
        if self.mode == "none":
            return 200, self._sparql([])
        m = re.search(r"# group5a:(movies|websites|olympics)-([a-z0-9-]+)\n", query)
        if not m:
            raise AssertionError("unexpected query: " + query[:200])
        marker, tag = m.group(1), m.group(2)
        data = self.fx[marker]
        call["marker"], call["tag"] = marker, tag
        vm = re.search(r"VALUES \?item \{([^}]*)\}", query)
        values = re.findall(r"wd:(Q\d+)", vm.group(1)) if vm else []
        call["values"] = values
        if tag == "subclasses":
            parent = re.search(r"wdt:P279 wd:(Q\d+)", query).group(1)
            call["parent"] = parent
            return 200, self._sparql([{"cls": iri(q), "clsLabel": lv(t)}
                                      for q, t in self.fx["subclasses"][marker][parent]])
        if tag.startswith("index-"):            # olympics: one relation to the Summer / Winter series
            supported = (self.mode == "inverse") == (INVERSE in query)
            prop = tag.split("-", 1)[1].upper()
            assert "VALUES ?series { wd:Q159821 wd:Q82414 }" in query, query
            rows = [{"item": iri(q), "series": iri(e["cls"]), "sl": v(e["sl"]), "label": lv(t, lang)}
                    for q, e in data.items() if prop in e.get("rel", []) for t, lang in e["labels"]]
            return 200, self._sparql(rows if supported else [])
        if tag == "index":
            supported = (self.mode == "inverse") == (INVERSE in query)
            classes = set(re.findall(r"wd:(Q\d+)", query))
            rows = [{"item": iri(q), "sl": v(e["sl"]), "label": lv(t, lang)}
                    for q, e in data.items() if e["cls"] in classes for t, lang in e["labels"]]
            return 200, self._sparql(rows if supported else [])
        if tag == "p2142":
            rows = []
            for q in values:
                for n, (amount, unit, rank, places) in enumerate(data[q]["stmts"]):
                    if rank == DEPRECATED:
                        continue
                    base = {"item": iri(q), "st": v(f"{q}-g{n}"), "amount": v(f"+{amount}"), "unit": iri(unit),
                            "rank": v(rank)}
                    rows += [{**base, "place": iri(p)} for p in places] or [base]
            return 200, self._sparql(rows)
        if tag == "p57":
            rows = [{"item": iri(q), "dir": iri(d), "dirLabel": lv(name), "dirLinks": v(links)}
                    for q in values for d, name, links in self.fx["directors"].get(q, [])]
            return 200, self._sparql(rows)
        if tag in ("p571", "p577", "p580", "p585"):
            rows = [{"item": iri(q), "st": v(f"{q}-{tag}-{n}"), "t": v(f"{y:+05d}-07-01T00:00:00Z"),
                     "prec": v(prec), "rank": v(rank)}
                    for q in values for n, (y, prec, rank) in enumerate(data[q].get(tag.upper(), []))
                    if prec >= 9 and rank != DEPRECATED]
            return 200, self._sparql(rows)
        if tag == "p576":
            return 200, self._sparql([{"item": iri(q), "end": v("2019-01-01T00:00:00Z")}
                                      for q in values if data[q].get("ended")])
        if tag.startswith("place-"):            # olympics: the P276 places (and P131 towns of venues)
            places = self.fx["places"]
            if tag == "place-p31":
                rows = [{"item": iri(q), "val": iri(hq(t)), "valLabel": lv(t)} for q in values for t in places[q]["classes"]]
            elif tag == "place-sitelinks":
                rows = [{"item": iri(q), "sl": v(places[q]["sl"])} for q in values]
            elif tag == "place-p131":
                rows = [{"item": iri(q), "val": iri(places[q]["p131"][0][0]), "valLabel": lv(places[q]["p131"][0][1])}
                        for q in values if places[q]["p131"]]
            else:                                # place-p17 / place-p131-p17
                rows = []
                for q in values:
                    src = places[q]["country"] if tag == "place-p17" else (
                        [places[q]["p131"][1]] if places[q]["p131"] else [])
                    rows += [{"item": iri(q), "val": iri(hq(n)), "valLabel": lv(n), "iso": v(i)} for n, i in src]
            return 200, self._sparql(rows)
        if tag in ("p31", "p276"):
            rows = [{"item": iri(q), "val": iri(qid), "valLabel": lv(text)}
                    for q in values for qid, text in data[q][tag.upper()]]
            return 200, self._sparql(rows)
        if tag in ("p17", "p276-p17"):
            field = "countries" if tag == "p17" else "cityCountries"
            rows = []
            for q in values:
                for name, iso in data[q][field]:
                    row = {"item": iri(q), "val": iri(hq(name)), "valLabel": lv(name)}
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
                              "cls": iri(qid), "clsLabel": lv(t)} for qid, t in e["P31"]]
            return 200, self._sparql(rows)
        raise AssertionError("unexpected query: " + query[:200])


class Group5AOfflineTests(unittest.TestCase):
    def setUp(self):
        self.g5 = load_module()
        self.fixtures = build_fixtures()
        self.root = Path(tempfile.mkdtemp(prefix="sixup-g5a-test-"))

    def tearDown(self):
        shutil.rmtree(self.root, ignore_errors=True)

    def run_script(self, mode: str = "direct") -> tuple[int, FakeNetwork, str]:
        fake = FakeNetwork(self.g5, self.fixtures, mode)
        self.g5.http_fetch = fake
        exit_code = self.g5.main(["--root", str(self.root)])
        report = (self.root / "data" / "reports" / "group5a-report.md").read_text(encoding="utf-8")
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

    # -- Sources and architecture -----------------------------------------------------
    def test_world_bank_requests_and_pages(self):
        fake, report = self.ok_run()
        wb = [c["url"] for c in fake.calls if c["host"] == "api.worldbank.org"]
        self.assertEqual(wb, [
            "https://api.worldbank.org/v2/country/all/indicator/NY.GDP.MKTP.CD?format=json&per_page=2000&mrv=5",
            "https://api.worldbank.org/v2/country/all/indicator/NY.GDP.PCAP.CD?format=json&per_page=2000&mrv=5",
            "https://api.worldbank.org/v2/country/all/indicator/NY.GDP.PCAP.CD?format=json&per_page=2000&mrv=5&page=2",
        ])                                                                    # GDP fetched once, reused
        self.assertIn("World Bank Open Data API: NY.GDP.PCAP.CD (page 2 of 2)", report)
        self.assertEqual(self.category("countries-gdp-per-capita")["itemCount"], 150)

    def test_stage_one_indexes_are_light(self):
        fake, _ = self.ok_run()
        for marker in ("movies", "websites", "olympics"):
            index = [c for c in fake.calls if c.get("marker") == marker and c.get("tag", "").startswith("index")]
            self.assertTrue(index, marker)
            for call in index:
                q = call["query"]
                for banned in ("P2142", "P571", "P577", "P580", "P585", "P276", "P3005", "quantityAmount",
                               "timeValue", "GROUP BY", "UNION", "VALUES ?item", "OPTIONAL"):
                    self.assertNotIn(banned, q, (marker, banned))
                self.assertIn('FILTER(LANG(?label) IN ("en", "mul"))', q)
        index = {c["marker"]: c["query"] for c in fake.calls if c.get("tag") == "index"}
        self.assertIn("FILTER(?sl >= 30)", index["movies"])                   # rivals down to 30
        self.assertIn("FILTER(?sl >= 35)", index["websites"])
        self.assertNotIn("olympics", index)                                   # no P31 index for the Games
        for cls in ("Q11424", "Q202866", "Q20650540"):
            self.assertIn(f"wd:{cls}", index["movies"])
        for cls in ("Q35127", "Q3220391", "Q4182287", "Q6368", "Q620615", "Q193424", "Q1268865",
                    "Q9910001", "Q9910003", "Q9910005", "Q9910006", "Q9910010"):
            self.assertIn(f"wd:{cls}", index["websites"])
        for cls in ("Q9910002", "Q9910004", "Q9910011", "Q42253"):
            self.assertNotIn(f"wd:{cls}", index["websites"])

    def test_olympics_stage_one_is_four_flat_relation_queries(self):
        fake, report = self.ok_run()
        calls = [c for c in fake.calls if c.get("marker") == "olympics" and c["tag"].startswith("index-")]
        self.assertEqual(sorted({c["tag"] for c in calls}),
                         ["index-p179", "index-p3450", "index-p361", "index-p527"])
        links = {"index-p3450": "?item wdt:P3450 ?series .", "index-p179": "?item wdt:P179 ?series .",
                 "index-p527": "?series wdt:P527 ?item .", "index-p361": "?item wdt:P361 ?series ."}
        for c in calls:
            q = c["query"]
            self.assertIn("VALUES ?series { wd:Q159821 wd:Q82414 }", q)
            self.assertIn(links[c["tag"]], q)
            self.assertIn("SELECT ?item ?series ?sl ?label", q)
            self.assertIn("FILTER(?sl >= 25)", q)
            for banned in ("UNION", "wdt:P31", "OPTIONAL", "GROUP BY"):
                self.assertNotIn(banned, q)
        self.assertIn("Stage 1 relation queries (merged by QID): P3450: ", report)
        self.assertIn("P527: 0 rows", report)                                 # one empty query is fine
        self.assertFalse([c for c in fake.calls if c.get("marker") == "olympics" and c.get("tag") == "p31"])

    def test_no_union_anywhere_and_flat_values_batches(self):
        fake, _ = self.ok_run()
        qlever = [c for c in fake.calls if c["host"] == "qlever.dev"]
        for call in qlever:
            self.assertNotIn("UNION", call["query"])
        values_calls = [c for c in qlever if "VALUES ?item" in c["query"]]
        self.assertGreaterEqual(len(values_calls), 15)
        for call in values_calls:
            body = call["query"].split("# group5a:", 1)[1]
            self.assertEqual(len(re.findall(r"\?item (p|wdt|wikibase):", body)), 1, body[:40])
            self.assertLessEqual(len(call["values"]), 120)
        first = {}
        for c in values_calls:
            first.setdefault((c["marker"], c["tag"]), []).append(len(c["values"]))
        self.assertEqual(first[("movies", "p2142")], [120, 120])               # top 240 films
        self.assertEqual(first[("websites", "p571")], [120, 100])              # top 220 sites
        games = [q for q, e in self.fixtures["olympics"].items() if not q.startswith("Q89")]
        self.assertEqual(sum(first[("olympics", "p580")]), len(games))        # sub-pages never reach stage 2
        stage0 = [c for c in qlever if c.get("tag") == "subclasses"]
        self.assertEqual(sorted(c["parent"] for c in stage0), ["Q35127", "Q620615"])
        for c in stage0:
            for banned in ("VALUES", "OPTIONAL", "sitelinks"):
                self.assertNotIn(banned, c["query"])
        q = self.g5.boxoffice_query("x", "VALUES ?item { wd:Q1 }")
        self.assertIn("OPTIONAL { ?st pq:P3005 ?place }", q)
        self.assertIn("OPTIONAL { ?qv wikibase:quantityUnit ?unit }", q)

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
            self.assertEqual(data["group"], "group5a")
            self.assertEqual(self.g5.validate_category(data), [], cid)
            self.assertTrue(data["sources"] and all(s["sha256"] for s in data["sources"]))
            for it in data["items"]:
                self.assertIsInstance(it["value"], int)
                self.assertNotIn("(", it["label"])
        self.assertEqual(report.count("Null/broken record test: PASS — 0 null or broken records"), 5)
        for heading in ("Key item check", "Must-be-excluded check", "Lowest 3", "Highest 3", "Random 6 samples",
                        "Excluded during verification", "Raw source digests", "## Summary", "Group 5A"):
            self.assertIn(heading, report)
        self.assertNotIn("| FAIL", report)
        self.assertNotIn("## Warnings", report)

    # -- Categories ------------------------------------------------------------------
    def test_countries_gdp(self):
        _, report = self.ok_run()
        cid = "countries-gdp"
        self.assertEqual(self.category(cid)["itemCount"], 150)
        self.assertItem(cid, "USA", 27360000000000, "$27.4T", "Americas")
        self.assertItem(cid, "China", 17790000000000, "$17.8T", "Asia")
        self.assertItem(cid, "Turkey", 1108000000000, "$1.11T", "Asia")
        self.assertItem(cid, "UK", 3340000000000, "$3.34T", "Europe")
        self.assertItem(cid, "Format Test Land", 450300000000, "$450B", "Africa")
        self.assertIn("Small Format Land", report)                          # $18.4B: below the top 150
        self.assertItem(cid, "Rounding Land", 999700000000, "$1.00T", "Asia")
        self.assertEqual(self.item(cid, "Twoyearland")["sourceRef"], "World Bank NY.GDP.MKTP.CD XTW 2021")
        self.assertEqual(self.item(cid, "USA")["sourceRef"], "World Bank NY.GDP.MKTP.CD USA 2023")
        self.assertFalse({"World", "European Union", "Puerto Rico", "Hong Kong", "Staleland", "Nullland"}
                         & self.labels(cid))
        self.assertIn("Aggregate or region code (not in REST Countries): 2 — European Union, World", report)
        self.assertIn("Not an independent state (REST Countries): 2 — Hong Kong, Puerto Rico", report)
        self.assertIn("Latest value 3+ years older than 2023: 1 — Staleland 2020", report)
        self.assertIn("No value in the five most recent years: 1 — Nullland", report)
        self.assertIn("reference year 2023 (latest year of most countries)", report)
        self.assertRegex(report, r"Years used in the pool: 2023: \d+, 2021: 1; selection: top 150 by value")
        self.assertIn("Outside the top 150 by value:", report)

    def test_countries_gdp_per_capita(self):
        _, report = self.ok_run()
        cid = "countries-gdp-per-capita"
        self.assertItem(cid, "Luxembourg", 128259, "$128,259", "Europe")
        self.assertItem(cid, "USA", 80412, "$80,412", "Americas")
        self.assertItem(cid, "India", 2485, "$2,485", "Asia")
        self.assertFalse({"Monaco", "Liechtenstein", "San Marino"} & self.labels(cid))
        self.assertIn("Population under 50,000 (REST Countries micro-state): 3 — Liechtenstein 38,000, "
                      "Monaco 39,000, San Marino 34,000", report)
        self.assertIn("selection: top 150 by total GDP", report)
        self.assertIn("Outside the top 150 by total GDP:", report)
        self.assertEqual(self.item(cid, "Luxembourg")["sourceRef"], "World Bank NY.GDP.PCAP.CD LUX 2023")

    def test_movies_box_office(self):
        _, report = self.ok_run()
        cid = "movies-box-office"
        self.assertItem(cid, "Avatar", 2923706026, "$2.92B", "James Cameron")
        self.assertItem(cid, "Avengers: Endgame", 2799439100, "$2.80B", "Anthony Russo & Joe Russo")  # preferred
        self.assertItem(cid, "Titanic", 2264750694, "$2.26B", "James Cameron")    # worldwide, not the US gross
        self.assertItem(cid, "Jurassic Park", 1100000000, "$1.10B", "Test Director")   # within 10 %: largest
        self.assertItem(cid, "Inception", 836800000, "$837M", "Test Director")         # P3005 Earth
        self.assertItem(cid, "Frozen", 1290000000, "$1.29B", "Test Director")         # P3005 worldwide
        self.assertItem(cid, "Oppenheimer", 975800000, "$976M", "Test Director")      # deprecated ignored
        self.assertItem(cid, "Three Directors Film", 300000000, "$300M", "Beta Director & Gamma Director")
        self.assertItem(cid, "Preferred Gross Film", 800000000, "$800M", "Test Director")
        self.assertFalse({"Local Only Film", "Euro Film", "Conflict Gross Film", "Small Film", "Short Hit",
                          "No Director Film", "Movie (disambiguation)", "The Lion King", "Solaris", "No Gross Film"}
                         & self.labels(cid))
        self.assertIn("Only country or region box office (P3005), no worldwide gross: 1 — Local Only Film", report)
        self.assertIn("Box office not in US dollars (P2142 unit): 1 — Euro Film", report)
        self.assertIn("Worldwide US dollar values differ by more than 10%: 1 — Conflict Gross Film $500M / $700M",
                      report)
        self.assertIn("Worldwide gross under $100M: 1 — Small Film $50.0M", report)
        self.assertIn("Short film (P31 Q24862): 1 — Short Hit", report)
        self.assertIn("No director (P57): 1 — No Director Film", report)
        self.assertIn("No box office (P2142): 1 — No Gross Film", report)
        self.assertIn("Same name as another film with ≥ 40% of its sitelinks (ambiguous; both excluded): 3 — "
                      "The Lion King Q9000117, The Lion King Q9000118, Solaris Q9000119", report)

    def test_websites_apps_launch(self):
        _, report = self.ok_run()
        cid = "websites-apps-launch"
        self.assertItem(cid, "Google Search", 1997, "1997", "Search Engine")
        self.assertItem(cid, "YouTube", 2005, "2005", "Streaming")
        self.assertItem(cid, "Wikipedia", 2001, "2001", "Web Platform")           # online encyclopedia
        self.assertItem(cid, "Facebook", 2004, "2004", "Social Media")
        self.assertItem(cid, "WhatsApp", 2009, "2009", "Messaging")                # stage-0 subclass
        self.assertItem(cid, "Spotify", 2008, "2008", "Streaming")                 # P577 fallback
        self.assertEqual(self.item(cid, "Spotify")["sourceRef"], "Wikidata Q689141 P577")
        self.assertItem(cid, "Amazon", 1994, "1994", "E-Commerce")
        self.assertItem(cid, "Test Browser", 2008, "2008", "Browser")
        self.assertItem(cid, "TikTok", 2016, "2016", "Streaming")
        self.assertFalse({"Google+", "Vine", "The New York Times", "Gov Portal", "Uni Site", "World of Warcraft",
                          "Pornhub", "Web 2000 Portal", "Site (disambiguation)", "Old Archive", "Future App",
                          "Conflict Site", "Coarse Site", "Indexed News Site", "Mixer"} & self.labels(cid))
        self.assertIn("Closed or discontinued (P576): 2 — Google+, Vine", report)
        self.assertIn("Newspaper, news site or TV channel (P31): 1 — The New York Times: newspaper", report)
        self.assertIn("Government website or body (P31): 1 — Gov Portal: government website", report)
        self.assertIn("University or school (P31): 1 — Uni Site: university website", report)
        self.assertIn("Video game (P31): 1 — World of Warcraft: video game", report)
        self.assertIn("Pornographic or adult website (P31): 1 — Pornhub: pornographic website", report)
        self.assertIn("Name contains a four-digit year (would give the answer away): 1 — Web 2000 Portal", report)
        self.assertIn("Year outside 1990–2023: 2 — Old Archive 1980, Future App 2024", report)
        self.assertIn("P571 values differ by more than 2 years: 1 — Conflict Site 2000 / 2005", report)
        self.assertIn("No exact launch year (P571 / P577, time precision ≥ 9): 1 — Coarse Site", report)
        self.assertIn("Stage 0: 5 subclass(es) added (online streaming service Q9910001, online shop Q9910003, "
                      "online encyclopedia Q9910005, software forge Q9910006, instant messaging client Q9910010); "
                      "3 not used", report)
        self.assertItem(cid, "GitHub", 2008, "2008", "Web Platform")              # software forge, not social
        self.assertItem(cid, "Facebook", 2004, "2004", "Social Media")
        self.assertItem(cid, "ChatGPT", 2022, "2022", "Web Platform")
        self.assertItem(cid, "Threads", 2023, "2023", "Social Media")
        self.assertIn("| Wikipedia | PASS | Wikipedia — Web Platform — 2001 |", report)
        self.assertItem(cid, "Reddit", 2005, "2005", "Social Media")              # social news: not a newspaper
        self.assertIn("| Discord | PASS |", report)

    def test_olympic_host_cities(self):
        _, report = self.ok_run()
        cid = "olympic-host-cities"
        data = self.category(cid)
        self.assertEqual(data["itemCount"], 29)
        self.assertItem(cid, "Barcelona", 1992, "1992", "Summer Olympics · Spain")   # only via P361
        self.assertItem(cid, "Sarajevo", 1984, "1984", "Winter Olympics · Bosnia and Herzegovina")  # city country
        self.assertItem(cid, "Seoul", 1988, "1988", "Summer Olympics · South Korea")
        for it in data["items"]:                                         # the card never names the Games
            self.assertNotIn("Olympic", it["label"])
            self.assertIsNone(re.search(r"\d", it["label"]), it["label"])
            self.assertRegex(it["sourceRef"], r"^Wikidata Q\d+ P580$")
        repeated = {"Paris", "London", "Tokyo", "Los Angeles", "Athens", "Beijing", "St. Moritz", "Lake Placid",
                    "Innsbruck", "Cortina d'Ampezzo", "Salt Lake City", "Stockholm", "Milan"}
        self.assertFalse(repeated & self.labels(cid))
        self.assertIn("Future Games (after 2024): 3 — Salt Lake City — 2034 Winter Olympics, Los Angeles — 2028 "
                      "Summer Olympics, 2026 Winter Olympics", report)
        dup = re.search(r"Host city of more than one Olympic Games \(ambiguous; every copy excluded\): (\d+) — "
                        r"([^\n]*)", report)
        for entry in ("Paris — 1900 Summer Olympics", "Tokyo — 1964 Summer Olympics", "Cortina d'Ampezzo — 1956 "
                      "Winter Olympics", "Salt Lake City — 2002 Winter Olympics", "Stockholm — 1912 Summer Olympics"):
            self.assertIn(entry, dup.group(2))
        self.assertIn("| Paris | PASS — not in pool |", report)
        self.assertIn("Not a main Games item (sub-page, results, bid, Paralympics or Youth Games): 6 — "
                      "Swimming at the 2024 Summer Olympics, Turkey at the 1992 Summer Olympics, 2024 Summer "
                      "Olympics medal table, Bids for the 2024 Summer Olympics, 2020 Summer Paralympics, 2010 "
                      "Summer Youth Olympics", report)
        winter = [it for it in data["items"] if it["sub"].startswith("Winter")]
        self.assertTrue(winter and all(self.fixtures["olympics"][it["id"]]["cls"] == WINTER for it in winter))

    def test_venues_are_removed_and_dominant_host_wins(self):
        fake, report = self.ok_run()
        cid = "olympic-host-cities"
        self.assertItem(cid, "Sydney", 2000, "2000", "Summer Olympics · Australia")      # + Stadium Australia
        self.assertItem(cid, "Sochi", 2014, "2014", "Winter Olympics · Russia")          # 150 vs 40 sitelinks
        self.assertItem(cid, "Turin", 2006, "2006", "Winter Olympics · Italy")           # 180 vs 60
        self.assertItem(cid, "Vancouver", 2010, "2010", "Winter Olympics · Canada")      # 200 vs 90 (resort town)
        self.assertNotIn("Krasnaya Polyana", self.labels(cid))
        self.assertNotIn("Melbourne", self.labels(cid))                                  # 200 vs 190: not dominant
        self.assertIn("Several host settlements, none dominant (P276): 1 — 1956 Summer Olympics: Melbourne, "
                      "Stockholm", report)
        self.assertNotIn("Lillehammer", self.labels(cid))                                # three venues, no town
        self.assertIn("Only venues in P276, more than one (no single host city): 1 — 1994 Winter Olympics: ", report)
        self.assertIn("| Lillehammer | INFO | not in pool", report)
        places = [c for c in fake.calls if c.get("marker") == "olympics" and c.get("tag", "").startswith("place-")]
        self.assertEqual(sorted({c["tag"] for c in places}),
                         ["place-p131", "place-p131-p17", "place-p17", "place-p31", "place-sitelinks"])
        for c in places:
            self.assertNotIn("UNION", c["query"])
            self.assertIn("VALUES ?item", c["query"])
            self.assertLessEqual(len(c["values"]), 120)
        sitelinks = next(c for c in places if c["tag"] == "place-sitelinks")["query"]
        self.assertIn("?item wikibase:sitelinks ?sl .", sitelinks)
        self.assertRegex(report, r"Host city: \d+ P276 places checked; venues removed by P31; kept Games by rule: "
                                 r"dominant 3, single \d+, venue-p131 1")

    def test_single_venue_falls_back_to_its_p131_town(self):
        fake, report = self.ok_run()
        self.assertItem("olympic-host-cities", "Munich", 1972, "1972", "Summer Olympics · Germany")
        p131 = [c for c in fake.calls if c.get("tag") == "place-p131"]
        self.assertEqual(len(p131), 1)
        stadium = next(q for q, e in self.fixtures["places"].items() if e["label"] == "Munich Olympic Stadium")
        self.assertEqual(p131[0]["values"], [stadium])                    # only the single-venue Games ask
        self.assertIn("?item wdt:P131 ?val .", p131[0]["query"])

    def test_cancelled_games_do_not_count_as_a_hosting(self):
        _, report = self.ok_run()
        cid = "olympic-host-cities"
        self.assertItem(cid, "Berlin", 1936, "1936", "Summer Olympics · Germany")        # 1916 cancelled
        self.assertItem(cid, "Helsinki", 1952, "1952", "Summer Olympics · Finland")      # 1940 cancelled
        self.assertItem(cid, "Sapporo", 1972, "1972", "Winter Olympics · Japan")         # 1940 cancelled
        self.assertItem(cid, "Garmisch-Partenkirchen", 1936, "1936", "Winter Olympics · Germany")
        self.assertIn("Cancelled Games (1916, 1940, 1944): 5 — London — 1944 Summer Olympics, Cortina d'Ampezzo "
                      "— 1944 Winter Olympics, 1940 Summer Olympics, 1940 Winter Olympics, Berlin — 1916 Summer "
                      "Olympics", report)
        self.assertNotIn("Berlin — 1936", report)

    def test_helpers_for_host_places(self):
        g5 = self.g5
        self.assertTrue(g5.is_venue(["stadium"]))
        self.assertTrue(g5.is_venue(["ski jumping hill"]))
        self.assertFalse(g5.is_venue(["city"]))
        self.assertFalse(g5.is_venue(["resort municipality"]))           # a settlement class wins
        self.assertFalse(g5.is_venue([]))
        classes = {"Q1": {"a": {"label": "city"}}, "Q2": {"b": {"label": "urban-type settlement"}},
                   "Q3": {"c": {"label": "stadium"}}, "Q4": {"d": {"label": "indoor arena"}}}
        self.assertEqual(g5.host_city([("Q1", "Sochi"), ("Q2", "Krasnaya Polyana")], classes, {"Q1": 150, "Q2": 40}),
                         ("Q1", "dominant", ["Q1", "Q2"]))
        self.assertEqual(g5.host_city([("Q1", "A"), ("Q2", "B")], classes, {"Q1": 150, "Q2": 90})[1], "several")
        self.assertEqual(g5.host_city([("Q1", "A"), ("Q3", "S")], classes, {})[:2], ("Q1", "single"))
        self.assertEqual(g5.host_city([("Q3", "S")], classes, {})[:2], ("Q3", "venue-p131"))
        self.assertEqual(g5.host_city([("Q3", "S"), ("Q4", "H")], classes, {})[:2], (None, "venues"))
        self.assertEqual(g5.host_city([], classes, {})[:2], (None, "none"))
        self.assertEqual(g5.platform_of(["software forge", "social networking service"]), "Web Platform")
        self.assertEqual(g5.platform_of(["social networking service"]), "Social Media")

    def test_all_four_relation_queries_empty_fails(self):
        for e in self.fixtures["olympics"].values():
            e["rel"] = []
        exit_code, _, report = self.run_script("direct")
        self.assertEqual(exit_code, 1)
        self.assertEqual(self.category_files(), [])
        self.assertIn("all four relation queries (P3450, P179, P527, P361) returned 0 rows", report)

    # -- Failures and traces -----------------------------------------------------------
    def test_missing_key_items_are_traced(self):
        self.fixtures["movies"]["Q44578"]["stmts"] = [(659363944, USD, NORMAL, ("Q30",))]   # Titanic: US only
        self.fixtures["websites"]["Q52"]["cls"] = "Q0"                                     # Wikipedia: no class
        for rec in self.fixtures["wb"][GDP]:
            if rec["countryiso3code"] == "TUR":
                rec["value"] = rec["value"] if rec["date"] in ("2019", "2020") else None   # stale
        fake, report = self.ok_run()
        self.assertIn("| Titanic | FAIL | not in pool: Only country or region box office (P3005), no worldwide "
                      "gross — Titanic |", report)
        self.assertEqual([(c["marker"], c["values"]) for c in fake.calls if c.get("tag") == "trace"],
                         [("websites", ["Q52"])])
        self.assertIn("| Wikipedia | Q52 | Wikipedia | online encyclopedia, website, wiki | not in the stage-1 "
                      "index: none of its P31 classes is in the class list", report)
        self.assertIn("| Turkey | TUR | Turkey | – | Latest value 3+ years older than 2023 — Turkey 2020 |", report)
        self.assertIn("PASSED with warnings", report)

    def test_world_bank_broken_response_fails_and_writes_nothing(self):
        exit_code, _, report = self.run_script("wb-broken")
        self.assertEqual(exit_code, 1)
        self.assertEqual(self.category_files(), [])
        self.assertIn("World Bank NY.GDP.MKTP.CD: unexpected structure", report)
        self.assertIn("FAILED — no category file was written", report)

    def test_qlever_zero_rows_fails_and_writes_nothing(self):
        exit_code, _, report = self.run_script("none")
        self.assertEqual(exit_code, 1)
        self.assertEqual(self.category_files(), [])
        self.assertIn("no usable rows with either sitelinks path", report)

    def test_schema_about_fallback_used_once(self):
        exit_code, fake, report = self.run_script("inverse")
        self.assertEqual(exit_code, 0, report)
        index = [c for c in fake.calls if c.get("tag", "").startswith("index")]
        self.assertEqual(len(index), 12)                                      # 6 queries x (primary + fallback)
        self.assertEqual(report.count("schema:about fallback used"), 5)       # P527 stays empty either way

    def test_failed_validation_writes_no_category_file(self):
        self.g5.CATEGORIES["olympic-host-cities"]["target"] = 10
        exit_code, _, report = self.run_script("direct")
        self.assertEqual(exit_code, 1)
        self.assertEqual(self.category_files(), [])
        self.assertIn("item count 10 is outside 24-45", report)

    # -- HTTP 429 ----------------------------------------------------------------------
    def _http_429(self, responses):
        g5, sleeps, queue = self.g5, [], list(responses)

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
                text, retry_after = item
                headers = email.message.Message()
                if retry_after is not None:
                    headers["Retry-After"] = str(retry_after)
                raise urllib.error.HTTPError(request.full_url, 429, "Too Many Requests", headers,
                                             io.BytesIO((text or "Too Many Requests").encode()))

        g5._OPENER = Opener()
        g5.time.sleep = sleeps.append
        return sleeps

    def test_rate_limit_short_wait_is_honoured_and_long_wait_fails_fast(self):
        sleeps = self._http_429([("Please retry in 15s", None), "ok"])
        self.assertEqual(self.g5.http_fetch("https://api.worldbank.org/v2/x")[0], 200)
        self.assertEqual(sleeps, [17.0])
        sleeps = self._http_429([("Please retry in 3600s", None), "ok"])
        with self.assertRaises(self.g5.FetchError):
            self.g5.http_fetch("https://qlever.dev/api/wikidata?query=x")
        self.assertEqual(sleeps, [])

    # -- Units and guards --------------------------------------------------------------
    def test_helpers(self):
        g5 = self.g5
        for value, text in ((27_360_000_000_000, "$27.4T"), (1_120_000_000_000, "$1.12T"), (450_300_000_000, "$450B"),
                            (18_430_000_000, "$18.4B"), (2_923_706_026, "$2.92B"), (836_000_000, "$836M"),
                            (999_700_000_000, "$1.00T"), (999_999_999, "$1.00B")):
            self.assertEqual(g5.fmt_usd_short(value), text, value)
        st = lambda amount, unit=USD, pref=False, places=(): {"amount": amount, "unit": unit, "preferred": pref,
                                                              "places": set(places)}
        self.assertEqual(g5.choose_box_office({"a": st(1e9, places=("Q30",))}, 10), (None, "local"))
        self.assertEqual(g5.choose_box_office({"a": st(1e9, unit=EUR)}, 10), (None, "currency"))
        self.assertEqual(g5.choose_box_office({"a": st(1e9, places=("Q16502", "Q2"))}, 10), (1e9, None))
        self.assertEqual(g5.choose_box_office({"a": st(1e9), "b": st(2e8, places=("Q30",))}, 10), (1e9, None))
        self.assertEqual(g5.choose_box_office({"a": st(9e8, pref=True), "b": st(5e8)}, 10), (9e8, None))
        self.assertEqual(g5.choose_box_office({"a": st(5e8), "b": st(6e8)}, 10), (None, "$500M / $600M"))
        self.assertEqual(g5.choose_box_office({}, 10), (None, "none"))
        self.assertEqual(g5.platform_of(["social networking service", "mobile app"]), "Social Media")
        self.assertEqual(g5.platform_of(["mobile app"]), "App")
        self.assertEqual(g5.platform_of(["digital distribution platform"]), "Web Platform")
        for label, ok in (("1992 Summer Olympics", True), ("1994 Winter Olympics", True),
                          ("Swimming at the 2024 Summer Olympics", False), ("2020 Summer Paralympics", False),
                          ("2010 Summer Youth Olympics", False), ("Bids for the 2024 Summer Olympics", False),
                          ("2024 Summer Olympics medal table", False), ("2012 Summer Olympics opening ceremony", False)):
            self.assertEqual(g5.main_games(label), ok, label)
        series = g5.world_bank_series([
            {"countryiso3code": "AAA", "country": {"value": "A"}, "date": "2023", "value": None},
            {"countryiso3code": "AAA", "country": {"value": "A"}, "date": "2022", "value": 5.5},
            {"countryiso3code": "", "country": {"value": "x"}, "date": "2023", "value": 1}])
        self.assertEqual(series, {"AAA": {"name": "A", "values": {2022: 5.5}}})

    def test_blocked_and_unknown_hosts_are_refused(self):
        for url in ("https://en.wikipedia.org/wiki/X", "https://www.wikidata.org/wiki/Q1",
                    "https://query.wikidata.org/sparql", "https://example.com/"):
            with self.assertRaises(self.g5.FetchError):
                self.g5.check_host(url)
        for url in ("https://api.worldbank.org/v2", "https://qlever.dev/api/wikidata", "https://gitlab.com/x"):
            self.g5.check_host(url)

    def test_no_wikimedia_host_is_contacted(self):
        fake, _ = self.ok_run()
        for call in fake.calls:
            self.assertIn(call["host"], {"api.worldbank.org", "qlever.dev", "gitlab.com"})
            if call["host"] == "qlever.dev":
                self.assertEqual(call["accept"], "application/sparql-results+json")

    def test_workflow_offers_group5a(self):
        text = WORKFLOW.read_text(encoding="utf-8")
        self.assertRegex(text, r"(?m)^\s*- group5a\s*$")
        self.assertIn('group5a) script="scripts/fetch_group5a_economy_tech.py"', text)
        self.assertIn('report=data/reports/${GROUP}-report.md', text)
        self.assertIn("GITHUB_STEP_SUMMARY", text)
        self.assertIn("data/categories/*.json data/reports/*.md", text)


if __name__ == "__main__":
    unittest.main()
