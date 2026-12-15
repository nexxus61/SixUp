"""Offline tests for scripts/fetch_group3a_screen.py (standard library only, no network).

Every HTTP call is replaced by a fake that imitates QLever and GitLab (REST
Countries). The synthetic data contains the traps the script must catch:
same-named remakes and adaptations (both copies out), names with a year,
runtime conflicts (theatrical vs. extended cut), ongoing series, coarse end
dates, episode-count conflicts, news/talk/soap programmes and future years.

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
from pathlib import Path

REPO = Path(__file__).resolve().parent.parent
SCRIPT = REPO / "scripts" / "fetch_group3a_screen.py"
WORKFLOW = REPO / ".github" / "workflows" / "build-data.yml"
INVERSE = "^schema:about/wikibase:sitelinks"
WD = "http://www.wikidata.org/entity/"
NORMAL = "http://wikiba.se/ontology#NormalRank"
PREFERRED = "http://wikiba.se/ontology#PreferredRank"
MINUTE, HOUR = WD + "Q7727", WD + "Q25235"

FILM_CLASS_QIDS = {"film": "Q11424", "animated feature film": "Q202866", "anime film": "Q20650540",
                   "short film": "Q24862"}
# Stage-1 index classes: the fake returns a series only if its class is in the query's VALUES ?cls.
SERIES_INDEX_CLASS = {"television series": "Q5398426", "animated series": "Q581714",
                      "miniseries": "Q1259759", "anime television series": "Q63952888",
                      "animated television series": "Q117467246"}
CATEGORY_IDS = ["movies-runtime", "movies-year", "tv-series-debut", "tv-series-episodes"]
EXPECTED = {
    "movies-year": ((110, 130), {"allowEqual": False, "minGapAbs": 1}, "Oldest → Newest", "Newest → Oldest"),
    "movies-runtime": ((100, 130), {"allowEqual": False, "minGapAbs": 5},
                       "Shortest → Longest", "Longest → Shortest"),
    "tv-series-debut": ((100, 130), {"allowEqual": False, "minGapAbs": 1},
                        "Oldest → Newest", "Newest → Oldest"),
    "tv-series-episodes": ((80, 120), {"allowEqual": False, "minGapPct": 10},
                           "Fewest episodes → Most episodes", "Most episodes → Fewest episodes"),
}


def load_module():
    spec = importlib.util.spec_from_file_location("fetch_group3a_screen", SCRIPT)
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


def code(n: int) -> str:
    """Letters-only code (labels must not contain numbers)."""
    return chr(65 + (n // 26) % 26) + "x" + chr(97 + n % 26) + chr(97 + (n // 676) % 26)


def v(value) -> dict:
    return {"value": str(value)}


def lv(text, lang: str = "en") -> dict:
    """Language-tagged literal binding, as QLever returns it."""
    return {"type": "literal", "value": str(text), "xml:lang": lang}


def iri(qid: str) -> dict:
    return {"value": WD + qid}


def rdf_time(year: int, month: int = 1, day: int = 1) -> str:
    return f"{year:04d}-{month:02d}-{day:02d}T00:00:00Z"


# --------------------------------------------------------------------------
# Synthetic sources
# --------------------------------------------------------------------------
def build_fixtures() -> dict:
    rnd = random.Random(3)
    fx: dict = {"directors": {}, "meta": {}, "films": {}, "series": {}}

    # -- Films --------------------------------------------------------------------
    def film(qid, label, sl, year, runtimes, directors, labels=None, classes=("film",), year_prec=11):
        """runtimes: (amount, unit[, rank]); directors: (name, sitelinks[, lang[, other-lang name]]).

        labels: [(text, lang)] — @en / @mul labels. The fake builds the stage-1 index rows and the
        stage-2 detail rows (P577 statements: a later re-release too, P2047, P31) from this.
        """
        fx["films"][qid] = {"labels": labels or [(label, "en")], "sl": sl, "year": year,
                            "year_prec": year_prec, "runtimes": list(runtimes), "classes": list(classes)}
        dirs = []
        for d in directors:
            dqid = f"Q{7000000 + sum(map(ord, d[0])) * 7 % 999999}"
            dirs.append((dqid, d[0], d[1], d[2] if len(d) > 2 else "en"))
            if len(d) > 3:                                                # same person, other label
                dirs.append((dqid, d[3], d[1], "mul"))
        fx["directors"][qid] = dirs

    film("Q47703", "The Godfather", 500, 1972, [(175, MINUTE)], [("Francis Ford Coppola", 120, "mul")],
         labels=[("The Godfather", "mul")])                                 # title only as @mul
    film("Q44578", "Titanic", 490, 1997, [(194, MINUTE)], [("James Cameron", 110)])
    film("Q25188", "Inception", 480, 2010, [(148, MINUTE)], [("Christopher Nolan", 115, "mul")])  # @mul name
    film("Q83495", "The Matrix", 470, 1999, [(136, MINUTE)],
         [("Lana Wachowski", 60), ("Lilly Wachowski", 55)])
    film("Q167726", "Jurassic Park", 460, 1993, [(127, MINUTE)], [("Steven Spielberg", 130)])
    film("Q155653", "Spirited Away", 450, 2001, [(125, MINUTE)], [("Hayao Miyazaki", 100, "en", "宮崎駿")],
         labels=[("Sen to Chihiro no Kamikakushi", "mul"), ("Spirited Away", "en")],   # en wins
         classes=("animated feature film", "anime film"))
    # traps
    film("Q190050", "Dune", 440, 1984, [(137, MINUTE)], [("David Lynch", 90)])          # remake pair
    film("Q63985561", "Dune", 430, 2021, [(155, MINUTE)], [("Denis Villeneuve", 80)])
    film("Q36479", "The Lion King", 420, 1994, [(88, MINUTE)], [("Roger Allers", 40)])
    film("Q27959221", "The Lion King", 410, 2019, [(118, MINUTE)], [("Jon Favreau", 70)])
    film("Q103474", "2001: A Space Odyssey", 400, 1968, [(149, MINUTE)], [("Stanley Kubrick", 120)])
    film("Q47029066", "1917", 399, 2019, [(119, MINUTE)], [("Sam Mendes", 70)])
    film("Q61448040", "Parasite", 398, 2019, [(132, MINUTE)], [("Bong Joon-ho", 90)])
    film("Q100001", "Parasite", 26, 1982, [(85, MINUTE)], [("Charles Band", 20)])       # weak rival: < 40 %
    film("Q100010", "Titanic", 30, 1953, [(98, MINUTE)], [("Jean Negulesco", 20)])       # weak rival: < 40 %
    film("Q182692", "Apocalypse Testnow", 397, 1979, [(147, MINUTE), (196, MINUTE)],
         [("Francis Ford Coppola", 120)])                                               # cut conflict
    film("Q100002", "Future Film", 396, 2027, [(120, MINUTE)], [("Some Director", 10)])
    film("Q100003", "Short Testfilm", 395, 1950, [(40, MINUTE)], [("Some Director", 10)])
    film("Q100004", "Film (disambiguation)", 394, 1960, [(100, MINUTE)], [("Some Director", 10)])
    film("Q100005", "Directorless Film", 393, 1961, [(100, MINUTE)], [])
    film("Q100006", "Hour Film", 392, 1962, [(2, HOUR)], [("Hour Director", 10)])
    film("Q100007", "Coarse Year Film", 391, 1960, [(101, MINUTE)], [("Coarse Director", 10)],
         year_prec=8)                                                                    # decade only
    film("Q100011", "Tiny Testfilm", 388, 1990, [(95, MINUTE)], [("Tiny Director", 10)],
         classes=("film", "short film"))                                                # short film
    film("Q100008", "Brothers Film", 390, 1984, [(99, MINUTE)],
         [("Joel Coen", 70), ("Ethan Coen", 65), ("Third Person", 5)])
    film("Q100009", "Preferred Cut Film", 389, 1985, [(130, MINUTE), (134, MINUTE, PREFERRED)],
         [("Cut Director", 10)])
    for i in range(200):
        film(f"Q{200000 + i}", f"Film {code(i)}", 300 - i, rnd.randint(1920, 2024),
             [(rnd.randint(80, 200), MINUTE)], [(f"Director {code(i)}", 10)])

    # -- TV series ---------------------------------------------------------------
    def series(qid, label, sl, start=None, end=None, episodes=(), p31=("television series",),
               genres=("drama",), countries=(("United States of America", "USA"),),
               start_prop="P580", end_prec=11, start_prec=11, extra_starts=()):
        statements = []

        def row(prop, st, **extra):
            r = {"series": iri(qid), "prop": v(prop), "st": v(f"{qid}-{st}"), "rank": v(NORMAL)}
            r.update(extra)
            statements.append(r)
        index_cls = next((SERIES_INDEX_CLASS[c] for c in p31 if c in SERIES_INDEX_CLASS), "Q5398426")
        fx["series"][qid] = {"label": label, "sl": sl, "statements": statements, "cls": index_cls}
        if start is not None:
            row(start_prop, "s", t=v(rdf_time(start)), prec=v(start_prec))
        for n, again in enumerate(extra_starts):                       # revived after a cancellation
            row("P580", f"s{n + 2}", t=v(rdf_time(again)), prec=v(11))
        if end is not None:
            row("P582", "e", t=v(rdf_time(end, 12, 1)), prec=v(end_prec))
        for n, count in enumerate(episodes):
            row("P1113", f"n{n}", amount=v(count))
        fx["meta"][qid] = {"P31": list(p31), "P136": list(genres), "P495": list(countries)}

    usa = (("United States of America", "USA"),)
    series("Q1079", "Breaking Bad", 500, 2008, 2013, [62], genres=("crime drama", "thriller"))
    series("Q79784", "Friends", 490, 1994, 2004, [236], genres=("sitcom",))
    series("Q23572", "Game of Thrones", 480, 2011, 2019, [73], genres=("fantasy", "drama"))
    series("Q886", "The Simpsons", 470, 1989, None, [790], p31=("animated television series",),
           genres=("animated sitcom",))                       # ongoing; only P31 Q117467246
    series("Q20012345", "Stranger Things", 460, 2016, 2025, [42], genres=("science fiction",))
    series("Q107350000", "Squid Game", 450, 2021, 2025, [22], genres=("thriller", "survival drama"),
           countries=(("South Korea", "KOR"),))
    series("Q23567", "Lost", 440, 2004, 2010, [121], genres=("mystery", "drama"))
    series("Q23733", "Seinfeld", 430, 1989, 1998, [180], genres=("sitcom",))
    series("Q60739191", "Chernobyl", 420, 2019, 2019, [5], p31=("miniseries",),
           genres=("historical drama",), countries=usa + (("United Kingdom", "GBR"),))
    # traps
    series("Q23831", "The Office", 410, 2005, 2013, [201])                               # US
    series("Q23826", "The Office", 400, 2001, 2003, [14], countries=(("United Kingdom", "GBR"),))
    series("Q2000001", "Shameless", 380, 2011, 2021, [134])
    series("Q2000002", "Shameless", 21, 2004, 2013, [139], countries=(("United Kingdom", "GBR"),))
    series("Q673", "One Piece", 370, 1999, None, [1100], p31=("anime television series",),
           genres=("adventure",), countries=(("Japan", "JPN"),))                           # ongoing
    series("Q438406", "Grey's Anatomy", 360, 2005, None, [440], genres=("medical drama",))  # ongoing
    series("Q2000003", "Testnews Tonight", 350, 1980, 2015, [300], p31=("television news program",))
    series("Q2000004", "Late Test Show", 345, 1990, 2010, [400], p31=("talk show",))
    series("Q2000005", "Test Soap", 340, 1985, 2010, [450], p31=("soap opera",))
    series("Q2000006", "Conflict Series", 335, 1995, 2000, [50, 60])
    series("Q2000007", "Vague End Series", 330, 1996, 2001, [40], end_prec=8)
    series("Q2000008", "Future Series", 325, 2027, None, [10])
    series("Q2000009", "Revival 2010", 322, 2010, 2012, [20])
    series("Q2000010", "Ending Soon", 320, 2020, 2026, [30])
    series("Q2000011", "Premiere Only Series", 318, 1977, 1980, [60], start_prop="P577")
    series("Q5930", "Family Guy", 316, 1999, 2002, [461], p31=("animated series",),
           genres=("animated sitcom",), extra_starts=(2005,))                # cancelled, revived
    series("Q110000001", "Terra e paixão", 314, 2023, 2024, [221], p31=("telenovela",),
           countries=(("Brazil", "BRA"),))
    genre_cycle = ("drama", "comedy", "crime drama", "animated series", "science fiction")
    country_cycle = (("United States of America", "USA"), ("United Kingdom", "GBR"),
                     ("Japan", "JPN"), ("South Korea", "KOR"), ("France", "FRA"))
    for i in range(200):
        start = rnd.randint(1950, 2018)
        series(f"Q{3000000 + i}", f"Series {code(i)}", 300 - i, start,
               min(start + rnd.randint(1, 10), 2025), [rnd.randint(6, 300)],
               genres=(genre_cycle[i % 5],), countries=(country_cycle[i % 5],))

    fx["rest"] = [{"cca3": iso, "name": {"common": name}} for iso, name in
                  [("USA", "United States"), ("GBR", "United Kingdom"), ("JPN", "Japan"),
                   ("KOR", "South Korea"), ("FRA", "France")]] + [
                  {"cca3": f"X{code(i)[:2].upper()}", "name": {"common": f"Filler {i}"}}
                  for i in range(160)]
    return fx


class FakeNetwork:
    """Imitates QLever and GitLab. qlever_mode: direct / inverse / none / broken."""

    def __init__(self, module, fixtures: dict, qlever_mode: str):
        self.g3, self.fx, self.mode = module, fixtures, qlever_mode
        self.calls: list[dict] = []

    @staticmethod
    def _sparql(rows: list[dict]) -> bytes:
        return json.dumps({"head": {"vars": []}, "results": {"bindings": rows}}).encode()

    def __call__(self, url: str, *, accept: str = "application/json", label: str = ""):
        self.g3.check_host(url)
        host = urllib.parse.urlsplit(url).hostname
        call = {"host": host, "url": url, "accept": accept, "query": ""}
        self.calls.append(call)
        if host == "gitlab.com":
            return 200, json.dumps(self.fx["rest"]).encode()
        query = urllib.parse.parse_qs(urllib.parse.urlsplit(url).query)["query"][0]
        call["query"] = query
        if self.mode == "broken":
            return 200, json.dumps({"exception": "Unknown prefix", "query": "..."}).encode()
        if self.mode == "none":
            return 200, self._sparql([])
        m = re.search(r"VALUES \?(item|film|series) \{([^}]*)\}", query)
        values = re.findall(r"wd:(Q\d+)", m.group(2)) if m else []
        call["values"] = values
        # Stage 2: one flat single-property query each; the fake applies the same filters
        # as the SPARQL (precision >= 9 for dates, no deprecated rank).
        if "# group3a:films-p577\n" in query:
            rows = []
            for q in values:
                f = self.fx["films"][q]
                if f["year"] is not None:                # first release, plus a later re-release
                    dates = [(f["year"], f["year_prec"])] + ([(f["year"] + 3, 11)] if f["year_prec"] >= 9 else [])
                    for n, (year, prec) in enumerate(dates):
                        if prec >= 9:
                            rows.append({"film": iri(q), "st": v(f"{q}-d{n}"), "t": v(rdf_time(year, 3, 1)),
                                         "prec": v(prec), "rank": v(NORMAL)})
            return 200, self._sparql(rows)
        if "# group3a:films-p2047\n" in query:
            rows = [{"film": iri(q), "st": v(f"{q}-rt{n}"), "amount": v(rt[0]), "unit": v(rt[1]),
                     "rank": v(rt[2] if len(rt) > 2 else NORMAL)}
                    for q in values for n, rt in enumerate(self.fx["films"][q]["runtimes"])]
            return 200, self._sparql(rows)
        if "# group3a:films-p31\n" in query:
            rows = [{"film": iri(q), "cls": iri(FILM_CLASS_QIDS[cls])}
                    for q in values for cls in self.fx["films"][q]["classes"]]
            return 200, self._sparql(rows)
        for prop in ("P580", "P577", "P582", "P1113"):
            if f"# group3a:series-{prop.lower()}\n" in query:
                rows = [r for q in values for r in self.fx["series"][q]["statements"]
                        if r["prop"]["value"] == prop
                        and (prop == "P1113" or int(r["prec"]["value"]) >= 9)]
                return 200, self._sparql(rows)
        if "# group3a:directors" in query:
            rows = [{"item": iri(q), "dir": iri(d), "dirLabel": lv(name, lang), "dirLinks": v(links)}
                    for q in values for d, name, links, lang in self.fx["directors"].get(q, [])]
            return 200, self._sparql(rows)
        for kind in ("P31", "P136"):
            if f"# group3a:series-{kind.lower()}\n" in query:
                rows = [{"item": iri(q), "val": iri(f"Q9{n}{len(label_)}"), "valLabel": lv(label_)}
                        for q in values for n, label_ in enumerate(self.fx["meta"].get(q, {}).get(kind, []))]
                return 200, self._sparql(rows)
        if "# group3a:series-p495\n" in query:
            rows = [{"item": iri(q), "val": iri(f"Q8{len(name)}"), "valLabel": lv(name), "iso": v(iso)}
                    for q in values for name, iso in self.fx["meta"].get(q, {}).get("P495", [])]
            return 200, self._sparql(rows)
        if "# group3a:trace" in query:
            names = {(m.group(1), m.group(2)) for m in re.finditer(r'"((?:[^"\\]|\\.)*)"@(en|mul)', query)}
            rows, seen = [], set()
            for qid, f in self.fx["films"].items():
                for text, lang in f["labels"]:
                    if (text, lang) in names and (qid, text, lang) not in seen:
                        seen.add((qid, text, lang))
                        for cls in f["classes"]:
                            rows.append({"name": lv(text, lang), "item": iri(qid), "sitelinks": v(f["sl"]),
                                         "cls": iri(FILM_CLASS_QIDS[cls]), "clsLabel": lv(cls)})
            return 200, self._sparql(rows)
        supported = (self.mode == "inverse") == (INVERSE in query)
        if "# group3a:films-index" in query:            # one row per class x label language
            rows = [{"film": iri(q), "sl": v(f["sl"]), "label": lv(text, lang)}
                    for q, f in self.fx["films"].items() for _ in f["classes"] for text, lang in f["labels"]]
            return 200, self._sparql(rows if supported else [])
        if "# group3a:series-index" in query:
            m_cls = re.search(r"VALUES \?cls \{([^}]*)\}", query)
            classes = set(re.findall(r"wd:(Q\d+)", m_cls.group(1))) if m_cls else set()
            rows = [{"series": iri(q), "sl": v(it["sl"]), "label": lv(it["label"])}
                    for q, it in self.fx["series"].items() if it["cls"] in classes]
            return 200, self._sparql(rows if supported else [])
        raise AssertionError("unexpected query: " + query[:200])


class Group3AOfflineTests(unittest.TestCase):
    def setUp(self):
        self.g3 = load_module()
        self.fixtures = build_fixtures()
        self.root = Path(tempfile.mkdtemp(prefix="sixup-g3a-test-"))

    def tearDown(self):
        shutil.rmtree(self.root, ignore_errors=True)

    def run_script(self, mode: str) -> tuple[int, FakeNetwork, str]:
        fake = FakeNetwork(self.g3, self.fixtures, mode)
        self.g3.http_fetch = fake
        exit_code = self.g3.main(["--root", str(self.root)])
        report = (self.root / "data" / "reports" / "group3a-report.md").read_text(encoding="utf-8")
        return exit_code, fake, report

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

    @staticmethod
    def main_calls(fake: FakeNetwork) -> list[dict]:
        return [c for c in fake.calls if re.search(r"# group3a:(films|series)-index\n", c["query"])]

    # -- Paths, budget and outputs -----------------------------------------------
    def test_direct_path_is_primary_and_enough(self):
        exit_code, fake, report = self.run_script("direct")
        self.assertEqual(exit_code, 0, report)
        calls = self.main_calls(fake)
        self.assertEqual(len(calls), 2, "one light film index and one light series index")
        for call in calls:
            self.assertEqual(call["accept"], "application/sparql-results+json")
            self.assertIn("wikibase:sitelinks", call["query"])
            self.assertNotIn(INVERSE, call["query"])
            self.assertNotIn("%SITELINKS%", call["query"])
        self.assertEqual({c["host"] for c in fake.calls}, {"qlever.dev", "gitlab.com"})
        self.assertEqual([p.name for p in self.category_files()], [f"{c}.json" for c in CATEGORY_IDS])
        self.assertIn("Status: **PASSED**", report)            # every key check passes, no warnings

    def test_stage_one_indexes_are_light(self):
        exit_code, fake, report = self.run_script("direct")
        self.assertEqual(exit_code, 0, report)
        for call in self.main_calls(fake):
            q = call["query"].split("# group3a:", 1)[1]                  # without the PREFIX lines
            for heavy in ("P577", "P2047", "P580", "P582", "P1113", "GROUP BY", "UNION", "MIN(",
                          "OPTIONAL"):
                self.assertNotIn(heavy, q, heavy)
            self.assertIn('FILTER(LANG(?label) IN ("en", "mul"))', q)
        films = next(c["query"] for c in fake.calls if "# group3a:films-index\n" in c["query"])
        self.assertIn("SELECT ?film ?sl ?label", films)
        self.assertIn("FILTER(?sl >= 30)", films)
        for cls in ("wd:Q11424", "wd:Q202866", "wd:Q20650540"):
            self.assertIn(cls, films)
        self.assertNotIn("wd:Q24869", films)
        series = next(c["query"] for c in fake.calls if "# group3a:series-index\n" in c["query"])
        self.assertIn("SELECT ?series ?sl ?label", series)
        self.assertIn("FILTER(?sl >= 20)", series)
        self.assertNotIn("wdt:P279*", series)

    def test_qlever_budget_stage_two_only_for_top_candidates(self):
        exit_code, fake, report = self.run_script("direct")
        self.assertEqual(exit_code, 0, report)
        qlever = [c for c in fake.calls if c["host"] == "qlever.dev"]

        def batches(marker):
            return [c for c in qlever if f"# group3a:{marker}\n" in c["query"]]
        directors = batches("directors")
        for prop in ("p577", "p2047", "p31"):                                 # one flat query per property
            calls = batches(f"films-{prop}")
            self.assertEqual(len(calls), 2, prop)
            self.assertTrue(all(len(c["values"]) <= 100 for c in calls), prop)
            detailed = [q for c in calls for q in c["values"]]
            self.assertEqual(len(detailed), 200, prop)                         # top 200 films only
        self.assertTrue(all(len(c["values"]) <= 100 for c in directors))
        ranked = sorted(self.fixtures["films"], key=lambda q: -self.fixtures["films"][q]["sl"])
        self.assertNotIn(ranked[-1], detailed)                                  # low-ranked never asked
        self.assertNotIn("Q100004", detailed)                                   # parentheses: decided in stage 1
        self.assertNotIn("Q190050", detailed)                                   # remake pair: decided in stage 1
        for prop in ("p580", "p582", "p1113"):
            calls = batches(f"series-{prop}")
            self.assertTrue(all(len(c["values"]) <= 120 for c in calls), prop)
            self.assertLessEqual(sum(len(c["values"]) for c in calls), 320, prop)
        p577 = [q for c in batches("series-p577") for q in c["values"]]       # only without exact P580
        self.assertIn("Q2000011", p577)                                         # Premiere Only Series
        self.assertNotIn("Q1079", p577)                                         # Breaking Bad has P580
        for kind in ("p31", "p136", "p495"):
            self.assertTrue(batches(f"series-{kind}"), kind)
            self.assertTrue(all(len(c["values"]) <= 160 for c in batches(f"series-{kind}")), kind)
        for marker in ("films-index", "directors", "series-index", "series-p31", "series-p136",
                       "series-p495"):                                           # @en + @mul labels
            q = batches(marker)[0]["query"]
            self.assertIn('IN ("en", "mul")', q, marker)
            self.assertNotIn('LANG(?label) = "en"', q, marker)
        for call in qlever:                                    # no global label / alias scan
            self.assertNotIn("VALUES ?name", call["query"])
            self.assertNotIn("skos:altLabel", call["query"])
        for call in fake.calls:                                # PREFIX IRIs are text, not hosts
            self.assertNotIn(call["host"], {"en.wikipedia.org", "www.wikidata.org", "query.wikidata.org"})
        self.assertIn("stage 2 details asked for the top 200 only", report)

    def test_no_values_query_uses_union(self):
        """QLever does not push VALUES into UNION branches: every VALUES query must be flat."""
        exit_code, fake, report = self.run_script("direct")
        self.assertEqual(exit_code, 0, report)
        values_calls = [c for c in fake.calls if c["host"] == "qlever.dev" and "VALUES ?" in c["query"]
                        and "# group3a:trace" not in c["query"]]
        self.assertGreater(len(values_calls), 10)
        for call in values_calls:
            body = call["query"].split("# group3a:", 1)[1]
            self.assertNotIn("UNION", body, body[:40])
            self.assertEqual(body.count(" p:"), min(body.count(" p:"), 1), body[:40])   # one statement chain
        g3 = self.g3
        for templates in (g3.FILM_PROP_QUERIES, g3.SERIES_PROP_QUERIES, g3.SERIES_META_QUERIES):
            for prop, template in templates.items():
                self.assertNotIn("UNION", template, prop)
        self.assertNotIn("UNION", g3.DIRECTORS_QUERY)

    def test_outputs_match_spec_and_have_no_null_or_broken_values(self):
        exit_code, _, report = self.run_script("direct")
        self.assertEqual(exit_code, 0, report)
        for cid in CATEGORY_IDS:
            data = self.category(cid)
            (lo, hi), rules, asc, desc = EXPECTED[cid]
            self.assertTrue(lo <= data["itemCount"] <= hi, (cid, data["itemCount"]))
            self.assertEqual(data["drawRules"], rules, cid)
            self.assertEqual(data["normalSort"], "asc", cid)
            self.assertEqual(data["directions"], {"asc": asc, "desc": desc}, cid)
            self.assertEqual(data["group"], "group3a")
            self.assertEqual(self.g3.validate_category(data), [], cid)
            self.assertTrue(data["sources"] and all(s["sha256"] for s in data["sources"]))
            for it in data["items"]:
                self.assertIsInstance(it["value"], int)
                self.assertNotIn("(", it["label"])
                self.assertIsNone(re.search(r"\d", it["sub"]), it["sub"])
        self.assertEqual(report.count("Null/broken record test: PASS — 0 null or broken records"), 4)
        for heading in ("Key item check", "Must-be-excluded check", "Lowest 3", "Highest 3",
                        "Random 6 samples", "Excluded during verification", "Raw source digests"):
            self.assertIn(heading, report)

    # -- Categories ------------------------------------------------------------
    def test_movies_year(self):
        exit_code, _, report = self.run_script("direct")
        self.assertEqual(exit_code, 0, report)
        cid = "movies-year"
        godfather = self.item(cid, "The Godfather")
        self.assertEqual((godfather["value"], godfather["display"], godfather["sub"], godfather["sourceRef"]),
                         (1972, "1972", "Francis Ford Coppola", "Wikidata Q47703 P577"))
        self.assertEqual(self.item(cid, "The Matrix")["sub"], "Lana & Lilly Wachowski")
        self.assertEqual(self.item(cid, "Inception")["sub"], "Christopher Nolan")      # @mul director
        spirited = self.item(cid, "Spirited Away")                                    # en beats mul
        self.assertEqual((spirited["value"], spirited["sub"]), (2001, "Hayao Miyazaki"))
        titanic = self.item(cid, "Titanic")                                           # weak rival ignored
        self.assertEqual((titanic["value"], titanic["sub"]), (1997, "James Cameron"))
        self.assertEqual(self.item(cid, "Parasite")["value"], 2019)
        self.assertEqual(self.item(cid, "Brothers Film")["sub"], "Joel & Ethan Coen")   # max 2
        labels = self.labels(cid)
        self.assertFalse({"Dune", "The Lion King", "2001: A Space Odyssey", "1917",
                          "Future Film", "Film (disambiguation)", "Directorless Film",
                          "Coarse Year Film", "Sen to Chihiro no Kamikakushi"} & labels)
        self.assertIn("Same name as another film with ≥ 30 sitelinks and ≥ 40% of its sitelinks "
                      "(remake / ambiguous): 4 — Dune (Q190050; also Q63985561), "
                      "Dune (Q63985561; also Q190050)", report)
        self.assertNotIn("Parasite (Q61448040", report)
        self.assertNotIn("Titanic (Q44578", report)
        self.assertIn("Name contains a year (would give the answer away): 2 — 2001: A Space Odyssey, 1917",
                      report)
        self.assertIn("Release year after 2025: 1 — Future Film (2027)", report)
        self.assertIn("No director (P57) with an English name: 1 — Directorless Film", report)
        self.assertIn("Short film (P31 Q24862): 1 — Tiny Testfilm", report)        # found in stage 2
        self.assertIn("No exact release year (P577, precision ≥ year): 1 — Coarse Year Film", report)
        self.assertIn("| Dune | PASS — not in pool |", report)

    def test_movies_runtime(self):
        exit_code, _, report = self.run_script("direct")
        self.assertEqual(exit_code, 0, report)
        cid = "movies-runtime"
        titanic = self.item(cid, "Titanic")
        self.assertEqual((titanic["value"], titanic["display"], titanic["sub"]), (194, "194 min", "James Cameron"))
        self.assertEqual(self.item(cid, "Hour Film")["value"], 120)                  # hours -> minutes
        self.assertEqual(self.item(cid, "Preferred Cut Film")["value"], 134)         # within 10 min
        self.assertEqual(self.item(cid, "1917")["value"], 119)                       # years fine here
        labels = self.labels(cid)
        self.assertFalse({"Apocalypse Testnow", "Short Testfilm", "Dune", "The Lion King"} & labels)
        self.assertIn("Runtime conflict > 10 min (e.g. theatrical vs. extended cut): 1 — Apocalypse Testnow",
                      report)
        self.assertIn("Runtime outside 70–260 min: 1 — Short Testfilm", report)
        self.assertTrue(all(70 <= it["value"] <= 260 for it in self.category(cid)["items"]))

    def test_tv_series_debut(self):
        exit_code, _, report = self.run_script("direct")
        self.assertEqual(exit_code, 0, report)
        cid = "tv-series-debut"
        bb = self.item(cid, "Breaking Bad")
        self.assertEqual((bb["value"], bb["display"], bb["sub"], bb["sourceRef"]),
                         (2008, "2008", "Crime · USA", "Wikidata Q1079 P580"))
        self.assertEqual(self.item(cid, "Friends")["sub"], "Comedy · USA")
        self.assertEqual(self.item(cid, "One Piece")["sub"], "Anime · Japan")
        self.assertEqual(self.item(cid, "Squid Game")["sub"], "Thriller · South Korea")
        self.assertEqual(self.item(cid, "The Simpsons")["value"], 1989)               # ongoing is fine here
        premiere = self.item(cid, "Premiere Only Series")                             # P577 fallback
        self.assertEqual((premiere["value"], premiere["sourceRef"]), (1977, "Wikidata Q2000011 P577"))
        labels = self.labels(cid)
        self.assertFalse({"The Office", "Shameless", "Testnews Tonight", "Late Test Show",
                          "Future Series", "Revival 2010"} & labels)
        self.assertFalse({"Test Soap", "Terra e paixão"} & labels)                   # soaps out here too
        self.assertIn("Soap opera or telenovela (daily serial): 2 — Test Soap (soap opera), "
                      "Terra e paixão (telenovela)", report)
        self.assertEqual(self.item(cid, "Series Bxaa")["sub"].split(" · ")[1], "UK")   # GBR -> UK
        self.assertIn("Same name as another series with ≥ 20 sitelinks (adaptation / ambiguous; both excluded)",
                      report)
        self.assertIn("News, talk, game, award or reality programme: 2", report)
        self.assertIn("Debut after 2025: 1 — Future Series (2027)", report)

    def test_animated_television_series_class_in_stage_one(self):
        """The Simpsons has only P31 Q117467246 (animated television series)."""
        self.assertIn("Q117467246", self.g3.SERIES_CLASSES)
        exit_code, fake, report = self.run_script("direct")
        self.assertEqual(exit_code, 0, report)
        index = next(c["query"] for c in fake.calls if "# group3a:series-index\n" in c["query"])
        self.assertIn("wd:Q117467246", index)
        simpsons = self.item("tv-series-debut", "The Simpsons")
        self.assertEqual((simpsons["value"], simpsons["sub"], simpsons["sourceRef"]),
                         (1989, "Comedy · USA", "Wikidata Q886 P580"))   # P136 animated sitcom
        # Without the class the stage-1 index never sees it (the live-run regression).
        self.g3.SERIES_INDEX_QUERY = self.g3.SERIES_INDEX_QUERY.replace(" wd:Q117467246", "")
        shutil.rmtree(self.root / "data", ignore_errors=True)
        _, fake, _ = self.run_script("direct")
        index = next(c["query"] for c in fake.calls if "# group3a:series-index\n" in c["query"])
        self.assertNotIn("Q117467246", index)
        self.assertNotIn("The Simpsons", self.labels("tv-series-debut"))

    def test_tv_series_episodes_only_finished_series(self):
        exit_code, _, report = self.run_script("direct")
        self.assertEqual(exit_code, 0, report)
        cid = "tv-series-episodes"
        bb = self.item(cid, "Breaking Bad")
        self.assertEqual((bb["value"], bb["display"], bb["sourceRef"]), (62, "62 episodes", "Wikidata Q1079 P1113 + P582"))
        chernobyl = self.item(cid, "Chernobyl")
        self.assertEqual((chernobyl["value"], chernobyl["sub"]), (5, "Historical · USA / UK"))
        self.assertFalse(any("miniseries" in it["sub"].casefold() for it in self.category(cid)["items"]))
        labels = self.labels(cid)
        self.assertFalse({"The Simpsons", "One Piece", "Grey's Anatomy", "The Office", "Shameless",
                          "Test Soap", "Conflict Series", "Vague End Series", "Ending Soon",
                          "Family Guy"} & labels)
        self.assertIn("Cancelled and revived (P580 after the last P582): ongoing or unclear: 1 — Family Guy",
                      report)
        self.assertIn("| Family Guy | PASS — not in pool |", report)
        self.assertIn("Ongoing, or no exact end year (P582)", report)
        self.assertIn("Ends after 2025 (not finished): 1 — Ending Soon", report)
        self.assertRegex(report, r"Ongoing, or no exact end year \(P582\): \d+ — [^\n]*Vague End Series")
        self.assertIn("Episode count conflict > max(2%, 2 episodes): 1 — Conflict Series", report)
        self.assertEqual(report.count("Soap opera or telenovela (daily serial): 2 — Test Soap (soap opera), "
                                      "Terra e paixão (telenovela)"), 2)                # debut + episodes
        self.assertIn("| The Simpsons | PASS — not in pool |", report)
        self.assertTrue(all(5 <= it["value"] <= 500 for it in self.category(cid)["items"]))

    def test_missing_key_film_is_traced(self):
        self.fixtures["films"]["Q167726"]["year"] = None                       # no exact P577 any more
        exit_code, fake, report = self.run_script("direct")
        self.assertEqual(exit_code, 0, report)
        self.assertIn("Status: **PASSED with warnings**", report)
        self.assertIn("Missing key item trace (live Wikidata via QLever)", report)
        self.assertIn("Jurassic Park: Q167726, 460 sitelinks — label language: en — P31: film — "
                      "excluded — No exact release year (P577, precision ≥ year)", report)
        trace = [c for c in fake.calls if "# group3a:trace" in c["query"]]
        self.assertEqual(len(trace), 1)                                    # movies-year only
        self.assertIn('"Jurassic Park"@en', trace[0]["query"])
        self.assertIn('"Jurassic Park"@mul', trace[0]["query"])

    # -- Fallback and failures --------------------------------------------------
    def test_schema_about_fallback_used_once_when_primary_gives_zero_rows(self):
        exit_code, fake, report = self.run_script("inverse")
        self.assertEqual(exit_code, 0, report)
        calls = self.main_calls(fake)
        self.assertEqual(len(calls), 4, "primary + one fallback for each of the 2 main queries")
        for first, second in zip(calls[0::2], calls[1::2]):
            self.assertNotIn(INVERSE, first["query"])
            self.assertIn(INVERSE, second["query"])
        self.assertEqual(report.count("schema:about fallback used"), 2)
        directors = [c for c in fake.calls if "# group3a:directors" in c["query"]]
        self.assertTrue(all(INVERSE in c["query"] for c in directors))

    def test_zero_rows_fails_with_diagnostics_and_writes_nothing(self):
        exit_code, _, report = self.run_script("none")
        self.assertEqual(exit_code, 1)
        self.assertEqual(self.category_files(), [])
        self.assertIn("no usable rows with either sitelinks path", report)
        self.assertIn("top-level keys: head, results", report)
        self.assertIn("first 300 chars", report)
        self.assertIn("FAILED — no category file was written", report)

    def test_missing_bindings_fails(self):
        exit_code, _, report = self.run_script("broken")
        self.assertEqual(exit_code, 1)
        self.assertEqual(self.category_files(), [])
        self.assertIn("no results.bindings", report)
        self.assertIn("Unknown prefix", report)

    def test_failed_validation_writes_no_category_file(self):
        self.g3.MOVIE_YEAR_TARGET = 60                                           # below 110-130
        exit_code, _, report = self.run_script("direct")
        self.assertEqual(exit_code, 1)
        self.assertEqual(self.category_files(), [])
        self.assertIn("item count 60 is outside 110-130", report)

    # -- HTTP 429 -----------------------------------------------------------------
    def _http_429(self, responses):
        g3, sleeps, queue = self.g3, [], list(responses)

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

        g3._OPENER = Opener()
        g3.time.sleep = sleeps.append
        return sleeps

    def test_rate_limit_short_wait_is_honoured(self):
        sleeps = self._http_429([("30s of query time per 60s. Please retry in 15s", None), "ok"])
        self.assertEqual(self.g3.http_fetch("https://qlever.dev/api/wikidata?query=x"), (200, b'{"ok": true}'))
        self.assertEqual(sleeps, [17.0])
        sleeps = self._http_429([(None, 35), "ok"])
        self.assertEqual(self.g3.http_fetch("https://qlever.dev/api/wikidata?query=x")[0], 200)
        self.assertEqual(sleeps, [37.0])

    def test_failure_lists_every_attempt(self):
        sleeps = self._http_429(["timeout", ("Please retry in 15s", None), ("Please retry in 15s", None)])
        with self.assertRaises(self.g3.FetchError) as ctx:
            self.g3.http_fetch("https://qlever.dev/api/wikidata?query=x", label="films")
        message = str(ctx.exception)
        self.assertIn("failed after 3 attempts", message)
        self.assertIn("attempt 1: timeout", message)                          # not hidden by the 429s
        self.assertIn("attempt 2: HTTP 429", message)
        self.assertIn("attempt 3: HTTP 429", message)
        self.assertEqual(sleeps, [1.5, 17.0])                                  # backoff, then N + 2 s

    def test_rate_limit_long_wait_fails_fast(self):
        sleeps = self._http_429([("Please retry in 3600s", None), "ok"])
        with self.assertRaises(self.g3.FetchError) as ctx:
            self.g3.http_fetch("https://qlever.dev/api/wikidata?query=x", label="q")
        self.assertIn("rate limited for 3600 s", str(ctx.exception))
        self.assertEqual(sleeps, [])

    # -- Units and guards ---------------------------------------------------------
    def test_helpers(self):
        g3 = self.g3
        self.assertEqual(g3.director_sub(["Christopher Nolan"]), "Christopher Nolan")
        self.assertEqual(g3.director_sub(["Lana Wachowski", "Lilly Wachowski"]), "Lana & Lilly Wachowski")
        self.assertEqual(g3.director_sub(["Francis Ford Coppola", "Someone With A Very Long Name"]),
                         "Francis Ford Coppola")                                      # too long -> first
        self.assertIsNone(g3.director_sub([]))
        films = [{"qid": "Q1", "label": "Dune", "sitelinks": 90},
                 {"qid": "Q2", "label": "dune", "sitelinks": 40},
                 {"qid": "Q3", "label": "Alien", "sitelinks": 90},
                 {"qid": "Q4", "label": "Titanic", "sitelinks": 130},
                 {"qid": "Q5", "label": "Titanic", "sitelinks": 25}]
        self.assertEqual(g3.rival_names(films, 25), {"Q1": ["Q2"], "Q2": ["Q1"], "Q4": ["Q5"], "Q5": ["Q4"]})
        self.assertEqual(g3.rival_names(films, 25, 0.4), {"Q1": ["Q2"], "Q2": ["Q1"], "Q5": ["Q4"]})
        self.assertEqual(g3.series_place(["France", "UK", "USA"]), "USA / UK")
        self.assertEqual(g3.series_place(["France", "Germany"]), "France")
        record = {}
        g3.take_label(record, "Sen to Chihiro", "mul")
        g3.take_label(record, "Spirited Away", "en")
        g3.take_label(record, "Other", "mul")
        self.assertEqual(record["label"], "Spirited Away")
        self.assertEqual(g3.parse_rdf_year("1999-03-31T00:00:00Z"), 1999)
        self.assertEqual(g3.series_sub({"P31": ["miniseries"], "P136": [], "P495": ["USA"]}), "Series · USA")
        self.assertEqual(g3.series_sub({"P31": ["anime television series"], "P136": ["action"],
                                        "P495": ["Japan"]}), "Anime · Japan")

    def test_blocked_and_unknown_hosts_are_refused(self):
        for url in ("https://en.wikipedia.org/x", "https://www.wikidata.org/x",
                    "https://query.wikidata.org/sparql", "https://example.com/"):
            with self.assertRaises(self.g3.FetchError):
                self.g3.check_host(url)
        for url in ("https://qlever.dev/api/wikidata", "https://gitlab.com/x"):
            self.g3.check_host(url)

    def test_workflow_offers_group3a(self):
        text = WORKFLOW.read_text(encoding="utf-8")
        self.assertRegex(text, r"(?m)^\s*- group3a\s*$")
        self.assertIn('group3a) script="scripts/fetch_group3a_screen.py"', text)
        self.assertIn('report=data/reports/${GROUP}-report.md', text)
        self.assertIn("GITHUB_STEP_SUMMARY", text)
        self.assertIn("data/categories/*.json data/reports/*.md", text)


if __name__ == "__main__":
    unittest.main()
