"""Offline tests for scripts/fetch_group3b_culture.py (standard library only, no network).

Every HTTP call is replaced by a fake QLever server. The synthetic data contains the
traps the script must catch: same-named remakes / albums / paintings (both copies out
when the rival is strong enough), names with a 4-digit number, religious texts,
encyclopedias, manga, compilation / live / soundtrack / EP releases, disputed painting
dates, generic painting titles, missing creators and @mul-only labels.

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
SCRIPT = REPO / "scripts" / "fetch_group3b_culture.py"
WORKFLOW = REPO / ".github" / "workflows" / "build-data.yml"
INVERSE = "^schema:about/wikibase:sitelinks"
WD = "http://www.wikidata.org/entity/"

CATEGORY_IDS = ["albums-year", "books-year", "paintings-year", "video-games-year"]
RANGES = {"video-games-year": (100, 130), "books-year": (100, 130), "albums-year": (100, 130),
          "paintings-year": (90, 120)}
CREATOR_PROP = {"video-games-year": "P178", "books-year": "P50", "albums-year": "P175",
                "paintings-year": "P170"}


def load_module():
    spec = importlib.util.spec_from_file_location("fetch_group3b_culture", SCRIPT)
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


def rdf_time(year: int) -> str:
    return f"{year:04d}-01-01T00:00:00Z"


# --------------------------------------------------------------------------
# Synthetic sources
# --------------------------------------------------------------------------
def build_fixtures() -> dict:
    rnd = random.Random(4)
    fx: dict = {"rows": {cid: [] for cid in CATEGORY_IDS}, "meta": {}}

    def work(cid, qid, label, sl, first, last=None, creators=None, classes=None, labels=None,
             creator_prop=None):
        """creators: [(name, sitelinks[, lang])]; labels: [(text, lang)] for @en / @mul rows."""
        for text, lang in labels or [(label, "en")]:
            fx["rows"][cid].append({"item": iri(qid), "label": lv(text, lang), "sitelinks": v(sl),
                                    "first": v(rdf_time(first)), "last": v(rdf_time(last or first))})
        prop = creator_prop or CREATOR_PROP[cid]
        fx["meta"][qid] = {"P31": list(classes or ["work"]),
                           prop: [(c[0], c[1], c[2] if len(c) > 2 else "en") for c in (creators or [])]}

    # -- Video games -------------------------------------------------------------
    g = "video-games-year"
    work(g, "Q49740", "Minecraft", 500, 2011, creators=[("Mojang Studios", 90)], classes=["video game"])
    work(g, "Q71910", "Tetris", 490, 1985, creators=[("Alexey Pajitnov", 60)],
         classes=["video game", "video game series", "arcade video game"])          # single game: stays
    work(g, "Q853344", "Super Mario Bros.", 480, 1985, creators=[("Nintendo", 150)], classes=["video game"])
    work(g, "Q17435", "Grand Theft Auto V", 470, 2013, creators=[("Rockstar North", 70)])
    work(g, "Q20500", "The Legend of Zelda: Breath of the Wild", 460, 2017,
         creators=[("Nintendo Entertainment Planning & Development", 40)])
    work(g, "Q279744", "Half-Life", 450, 1998, creators=[("Valve", 100)])
    work(g, "Q279446", "Portal", 440, 2007, creators=[("Valve", 100)])
    work(g, "Q3182559", "Cyberpunk 2077", 430, 2020, creators=[("CD Projekt Red", 60)])    # 4-digit number
    work(g, "Q513867", "Doom", 420, 1993, creators=[("id Software", 80)])                  # remake pair
    work(g, "Q20005", "Doom", 400, 2016, creators=[("id Software", 80)])
    work(g, "Q1500150", "God of War", 380, 2018, creators=[("Santa Monica Studio", 50)])
    work(g, "Q1500151", "God of War", 300, 2005, creators=[("Santa Monica Studio", 50)])   # 300 >= 40 % of 380
    work(g, "Q1500152", "Publisher Only Game", 370, 1999, creators=[("Test Publisher", 30)],
         creator_prop="P123")                                                              # no developer
    work(g, "Q1500153", "Future Game", 365, 2027, creators=[("Studio Future", 10)])
    work(g, "Q1500154", "Test Expansion", 360, 2004, creators=[("Studio Exp", 10)],
         classes=["expansion pack"])
    work(g, "Q1500157", "Test Saga", 358, 1996, creators=[("Studio Saga", 10)],
         classes=["video game", "video game series"])                                  # pure series
    work(g, "Q1500155", "Halo Test", 355, 2001, creators=[("343 Industries", 30)])         # digits ok
    work(g, "Q1500156", "Tetris", 26, 1989, creators=[("Nintendo", 150)])                  # weak rival
    for i in range(200):
        work(g, f"Q{1600000 + i}", f"Game {code(i)}", 300 - i, rnd.randint(1980, 2024),
             creators=[(f"Studio {code(i)}", 10)])

    # -- Books -------------------------------------------------------------------
    b = "books-year"
    work(b, "Q170583", "Pride and Prejudice", 500, 1813, creators=[("Jane Austen", 150)], classes=["novel"])
    work(b, "Q480", "Don Quixote", 490, 1605, creators=[("Miguel de Cervantes", 140)],
         labels=[("Don Quijote", "mul"), ("Don Quixote", "en")])                        # en wins
    work(b, "Q150827", "Frankenstein; or, The Modern Prometheus", 480, 1818, creators=[("Mary Shelley", 120)])
    work(b, "Q214371", "The Great Gatsby", 470, 1925, creators=[("F. Scott Fitzgerald", 110)])
    work(b, "Q74287", "The Hobbit", 460, 1937, creators=[("J. R. R. Tolkien", 150)])
    work(b, "Q43361", "Harry Potter and the Philosopher's Stone", 450, 1997,
         creators=[("J. K. Rowling", 150)])
    work(b, "Q161531", "Crime and Punishment", 440, 1866, creators=[("Fyodor Dostoevsky", 150, "mul")])
    work(b, "Q208460", "1984", 430, 1949, creators=[("George Orwell", 150)])                 # digits name
    work(b, "Q1845", "Bible", 420, 1455, creators=[("Various", 10)], classes=["religious text"])
    work(b, "Q455", "Encyclopædia Britannica", 410, 1768, creators=[("Various", 10)],
         classes=["encyclopedia"])
    work(b, "Q2000300", "Test Manga", 400, 1997, creators=[("Test Mangaka", 20)], classes=["manga series"])
    work(b, "Q1067", "Divine Comedy", 395, 1321, creators=[("Dante Alighieri", 120)])        # before 1450
    work(b, "Q2000301", "Authorless Book", 390, 1900, creators=[])
    # UN human rights texts (pool audit): out by class; real novels with similar words stay
    work(b, "Q7813", "Universal Declaration of Human Rights", 389, 1948,
         creators=[("United Nations General Assembly", 60)],
         classes=["declaration", "United Nations General Assembly resolution", "written work"])
    work(b, "Q457862", "International Covenant on Economic, Social and Cultural Rights", 388, 1966,
         creators=[("United Nations General Assembly", 60)],
         classes=["international treaty", "human rights treaty", "covenant"])
    work(b, "Q277072", "Convention on the Elimination of All Forms of Discrimination against Women", 387, 1979,
         creators=[("United Nations General Assembly", 60)], classes=["convention", "legal document"])
    work(b, "Q2000310", "The Charterhouse of Testa", 386, 1839, creators=[("Test Stendhal", 40)],
         classes=["novel", "literary work"])
    for i in range(200):
        work(b, f"Q{2100000 + i}", f"Book {code(i)}", 300 - i, rnd.randint(1500, 2020),
             creators=[(f"Writer {code(i)}", 10)], classes=["novel"])

    # -- Albums ------------------------------------------------------------------
    a = "albums-year"
    work(a, "Q44320", "Thriller", 480, 1982, creators=[("Michael Jackson", 200)], classes=["studio album"])
    work(a, "Q173643", "Abbey Road", 470, 1969, creators=[("The Beatles", 200)])
    work(a, "Q150901", "The Dark Side of the Moon", 460, 1973, creators=[("Pink Floyd", 150)])
    work(a, "Q192331", "Nevermind", 450, 1991, creators=[("Nirvana", 120)])
    work(a, "Q218366", "Back in Black", 440, 1980, creators=[("AC/DC", 110)])
    work(a, "Q215560", "Rumours", 33, 1977, creators=[("Fleetwood Mac", 90)])             # far down the list
    for i in range(40):                                                                 # one huge discography
        work(a, f"Q{2250000 + i}", f"Prolific Record {code(i)}", 400 - i, 1960 + i % 50,
             creators=[("Prolific Band", 300)], classes=["studio album"])
    work(a, "Q217282", "OK Computer", 420, 1997, creators=[("Radiohead", 100)])
    work(a, "Q17639", "1989", 410, 2014, creators=[("Taylor Swift", 150)])                   # digits name
    work(a, "Q2000400", "1999", 405, 1982, creators=[("Prince", 120)])
    work(a, "Q2000401", "Greatest Test Hits", 400, 1990, creators=[("Test Band", 20)],
         classes=["compilation album"])
    work(a, "Q2000402", "Live at Testhall", 395, 1985, creators=[("Test Band", 20)], classes=["live album"])
    work(a, "Q2000403", "Test Soundtrack", 390, 1995, creators=[("Test Band", 20)],
         classes=["soundtrack album"])
    work(a, "Q2000404", "Test EP", 385, 2001, creators=[("Test Band", 20)], classes=["extended play"])
    work(a, "Q2000405", "Twin Album", 380, 1975, creators=[("Band A", 20)])
    work(a, "Q2000406", "Twin Album", 200, 1988, creators=[("Band B", 20)])                 # >= 40 %
    work(a, "Q2000407", "Thriller", 21, 1995, creators=[("Other Band", 5)])                 # weak rival
    work(a, "Q2000408", "Early Album", 375, 1940, creators=[("Old Band", 10)])
    work(a, "Q2000409", "Artistless Album", 370, 1990, creators=[])
    for i in range(110):
        work(a, f"Q{2200000 + i}", f"Album {code(i)}", 300 - i, rnd.randint(1955, 2024),
             creators=[(f"Band {code(i)}", 10)], classes=["studio album"])

    # -- Paintings ---------------------------------------------------------------
    p = "paintings-year"
    work(p, "Q45585", "The Starry Night", 500, 1889, creators=[("Vincent van Gogh", 200)], classes=["painting"])
    work(p, "Q160112", "Las Meninas", 490, 1656, creators=[("Diego Velázquez", 150)])
    work(p, "Q175036", "Guernica", 480, 1937, creators=[("Pablo Picasso", 200)])
    work(p, "Q185372", "Girl with a Pearl Earring", 470, 1665, creators=[("Johannes Vermeer", 120)])
    work(p, "Q752663", "The Persistence of Memory", 460, 1931, creators=[("Salvador Dalí", 150, "mul")])
    work(p, "Q128910", "The Last Supper", 450, 1495, 1497, creators=[("Leonardo da Vinci", 200)],
         classes=["fresco", "mural"])                                               # 2 years ok
    work(p, "Q2000500", "The Last Supper", 22, 1592, creators=[("Tintoretto", 60)])        # weak rival
    work(p, "Q1426826", "American Gothic", 440, 1930, creators=[("Grant Wood", 60)])
    work(p, "Q2000501", "Self-Portrait", 430, 1660, creators=[("Rembrandt", 150)])          # generic
    work(p, "Q2000502", "The Annunciation", 420, 1472, creators=[("Leonardo da Vinci", 200)])
    work(p, "Q2000503", "The Annunciation", 410, 1426, creators=[("Fra Angelico", 80)])
    work(p, "Q2000504", "Water Lilies", 400, 1906, creators=[("Claude Monet", 150)])        # shared title
    work(p, "Q2000505", "Water Lilies", 390, 1916, creators=[("Claude Monet", 150)])
    work(p, "Q2000506", "Disputed Panel", 385, 1500, 1510, creators=[("Old Master", 30)])    # > 2 years
    work(p, "Q2000507", "Anonymous Panel", 380, 1550, creators=[("anonymous", 40)])
    work(p, "Q2000508", "Early Fresco", 375, 1250, creators=[("Giotto", 100)])
    work(p, "Q311243", "Wanderer above the Sea younes non non non ci je ne le connais plus je t envoie moi",
         372, 1818, creators=[("Caspar David Friedrich", 120)])                    # vandalized label
    for i in range(150):
        work(p, f"Q{2300000 + i}", f"Painting {code(i)}", 300 - i, rnd.randint(1400, 1990),
             creators=[(f"Painter {code(i)}", 10)])
    return fx


class FakeNetwork:
    """Imitates QLever. qlever_mode: direct / inverse / none / broken."""

    def __init__(self, module, fixtures: dict, qlever_mode: str):
        self.g3, self.fx, self.mode = module, fixtures, qlever_mode
        self.calls: list[dict] = []

    @staticmethod
    def _sparql(rows: list[dict]) -> bytes:
        return json.dumps({"head": {"vars": []}, "results": {"bindings": rows}}).encode()

    def __call__(self, url: str, *, accept: str = "application/json", label: str = ""):
        self.g3.check_host(url)
        host = urllib.parse.urlsplit(url).hostname
        query = urllib.parse.parse_qs(urllib.parse.urlsplit(url).query)["query"][0]
        call = {"host": host, "url": url, "accept": accept, "query": query}
        self.calls.append(call)
        if self.mode == "broken":
            return 200, json.dumps({"exception": "Unknown prefix", "query": "..."}).encode()
        if self.mode == "none":
            return 200, self._sparql([])
        values = re.findall(r"wd:(Q\d+)", query.split("VALUES ?item", 1)[1].split("}", 1)[0]) \
            if "VALUES ?item" in query else []
        call["values"] = values
        if "# group3b:meta:" in query:
            rows = []
            for q in values:
                for kind, vals in self.fx["meta"].get(q, {}).items():
                    for n, val in enumerate(vals):
                        name, links, lang = (val, 0, "en") if isinstance(val, str) else val
                        rows.append({"item": iri(q), "kind": v(kind), "val": iri(f"Q7{n}{len(name)}{kind}"),
                                     "valLabel": lv(name, lang), "valLinks": v(links)})
            return 200, self._sparql(rows)
        if "# group3b:trace" in query:
            names = {m.group(1) for m in re.finditer(r'"((?:[^"\\]|\\.)*)"@(?:en|mul)', query)}
            rows = []
            for cat_rows in self.fx["rows"].values():
                for r in cat_rows:
                    if r["label"]["value"] in names:
                        qid = r["item"]["value"].rsplit("/", 1)[1]
                        for cls in self.fx["meta"].get(qid, {}).get("P31", []):
                            rows.append({"name": r["label"], "item": r["item"], "sitelinks": r["sitelinks"],
                                         "clsLabel": lv(cls)})
            return 200, self._sparql(rows)
        supported = (self.mode == "inverse") == (INVERSE in query)
        for cid in CATEGORY_IDS:
            if f"# group3b:{cid}\n" in query:
                return 200, self._sparql(self.fx["rows"][cid] if supported else [])
        raise AssertionError("unexpected query: " + query[:200])


class Group3BOfflineTests(unittest.TestCase):
    def setUp(self):
        self.g3 = load_module()
        self.fixtures = build_fixtures()
        self.root = Path(tempfile.mkdtemp(prefix="sixup-g3b-test-"))

    def tearDown(self):
        shutil.rmtree(self.root, ignore_errors=True)

    def run_script(self, mode: str) -> tuple[int, FakeNetwork, str]:
        fake = FakeNetwork(self.g3, self.fixtures, mode)
        self.g3.http_fetch = fake
        exit_code = self.g3.main(["--root", str(self.root)])
        report = (self.root / "data" / "reports" / "group3b-report.md").read_text(encoding="utf-8")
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
        return [c for c in fake.calls
                if re.search(r"# group3b:(video-games-year|books-year|albums-year|paintings-year)\n", c["query"])]

    # -- Paths, budget and outputs -----------------------------------------------
    def test_direct_path_is_primary_and_enough(self):
        exit_code, fake, report = self.run_script("direct")
        self.assertEqual(exit_code, 0, report)
        calls = self.main_calls(fake)
        self.assertEqual(len(calls), 4, "one query per category")
        for call in calls:
            self.assertEqual(call["accept"], "application/sparql-results+json")
            self.assertIn("wikibase:sitelinks", call["query"])
            self.assertNotIn(INVERSE, call["query"])
            self.assertIn('FILTER(LANG(?label) IN ("en", "mul"))', call["query"])
            self.assertIn("MIN(?t) AS ?first", call["query"])
        self.assertEqual({c["host"] for c in fake.calls}, {"qlever.dev"})
        self.assertEqual([p.name for p in self.category_files()], [f"{c}.json" for c in CATEGORY_IDS])
        self.assertIn("Status: **PASSED**", report)            # every key check passes, no warnings

    def test_qlever_budget(self):
        exit_code, fake, report = self.run_script("direct")
        self.assertEqual(exit_code, 0, report)
        meta = [c for c in fake.calls if "# group3b:meta:" in c["query"]]
        self.assertEqual(len(meta), 5, "one batch per category; albums: two light batches")
        for call in meta:
            self.assertLessEqual(len(call["values"]), 160)
            self.assertIn('FILTER(LANG(?valLabel) IN ("en", "mul"))', call["query"])
        albums_meta = [c for c in meta if "# group3b:meta:albums-year" in c["query"]]
        self.assertEqual(len(albums_meta), 2)
        self.assertTrue(all(len(c["values"]) <= 150 for c in albums_meta))
        self.assertGreater(sum(len(c["values"]) for c in albums_meta), 150)      # deeper than one batch
        paintings = next(c["query"] for c in fake.calls if "# group3b:paintings-year\n" in c["query"])
        for cls in ("wd:Q3305213", "wd:Q134194", "wd:Q219423"):
            self.assertIn(cls, paintings)
        for call in self.main_calls(fake):                                      # unique items first
            self.assertIn("SELECT DISTINCT ?item ?sitelinks", call["query"])
        self.assertEqual(len(fake.calls), 9)
        for call in fake.calls:                                # no global label / alias scan
            self.assertNotIn("VALUES ?name", call["query"])
            self.assertNotIn("skos:altLabel", call["query"])
            self.assertNotIn(call["host"], {"en.wikipedia.org", "www.wikidata.org", "query.wikidata.org"})

    def test_outputs_match_spec_and_have_no_null_or_broken_values(self):
        exit_code, _, report = self.run_script("direct")
        self.assertEqual(exit_code, 0, report)
        for cid in CATEGORY_IDS:
            data = self.category(cid)
            lo, hi = RANGES[cid]
            self.assertTrue(lo <= data["itemCount"] <= hi, (cid, data["itemCount"]))
            self.assertEqual(data["drawRules"], {"allowEqual": False, "minGapAbs": 1}, cid)
            self.assertEqual(data["normalSort"], "asc")
            self.assertEqual(data["directions"], {"asc": "Oldest → Newest", "desc": "Newest → Oldest"})
            self.assertEqual(data["group"], "group3b")
            self.assertEqual(self.g3.validate_category(data), [], cid)
            self.assertTrue(data["sources"] and all(s["sha256"] for s in data["sources"]))
            for it in data["items"]:
                self.assertIsInstance(it["value"], int)
                self.assertEqual(it["display"], str(it["value"]))
                self.assertNotIn("(", it["label"])
                self.assertIsNone(re.search(r"\b\d{4}\b", it["label"]), it["label"])
        self.assertEqual(report.count("Null/broken record test: PASS — 0 null or broken records"), 4)
        for heading in ("Key item check", "Must-be-excluded check", "Lowest 3", "Highest 3",
                        "Random 6 samples", "Excluded during verification", "Raw source digests"):
            self.assertIn(heading, report)

    # -- Categories ----------------------------------------------------------------
    def test_video_games(self):
        exit_code, _, report = self.run_script("direct")
        self.assertEqual(exit_code, 0, report)
        cid = "video-games-year"
        mc = self.item(cid, "Minecraft")
        self.assertEqual((mc["value"], mc["display"], mc["sub"], mc["sourceRef"]),
                         (2011, "2011", "Mojang Studios", "Wikidata Q49740 P577"))
        tetris = self.item(cid, "Tetris")                     # weak rival ignored; series + arcade game stays
        self.assertEqual((tetris["value"], tetris["sub"]), (1985, "Alexey Pajitnov"))
        self.assertEqual(self.item(cid, "Publisher Only Game")["sub"], "Test Publisher")  # P123 fallback
        self.assertEqual(self.item(cid, "Halo Test")["sub"], "343 Industries")
        labels = self.labels(cid)
        self.assertFalse({"Cyberpunk 2077", "Doom", "God of War", "Future Game", "Test Expansion",
                          "Test Saga"} & labels)
        self.assertIn("Video game series (not a single game): 1 — Test Saga (video game series)", report)
        self.assertIn("Same name as another work with ≥ 25 sitelinks and ≥ 40% of its sitelinks "
                      "(remake / ambiguous): 4 — Doom (Q513867; also Q20005)", report)
        self.assertIn("Name contains a year (would give the answer away): 1 — Cyberpunk 2077", report)
        self.assertIn("Expansion pack or downloadable content: 1 — Test Expansion (expansion pack)", report)
        self.assertIn("After 2025: 1 — Future Game (2027)", report)

    def test_books(self):
        exit_code, _, report = self.run_script("direct")
        self.assertEqual(exit_code, 0, report)
        cid = "books-year"
        self.assertEqual(self.item(cid, "Frankenstein; or, The Modern Prometheus")["sub"], "Mary Shelley")
        self.assertIn("| Frankenstein | PASS | Frankenstein; or, The Modern Prometheus — Mary Shelley — 1818 |",
                      report)
        self.assertEqual(self.item(cid, "Don Quixote")["value"], 1605)                # en beats mul
        self.assertEqual(self.item(cid, "Crime and Punishment")["sub"], "Fyodor Dostoevsky")  # @mul name
        labels = self.labels(cid)
        self.assertFalse({"1984", "Bible", "Encyclopædia Britannica", "Test Manga", "Divine Comedy",
                          "Authorless Book", "Don Quijote"} & labels)
        self.assertIn("Religious or sacred text: 1 — Bible (religious text)", report)
        self.assertIn("Encyclopedia or dictionary: 1 — Encyclopædia Britannica (encyclopedia)", report)
        self.assertIn("Manga, comic or book series: 1 — Test Manga (manga series)", report)
        self.assertIn("Before 1450: 1 — Divine Comedy (1321)", report)
        self.assertIn("No author (P50) with an @en/@mul name: 1 — Authorless Book", report)

    def test_books_exclude_treaties_declarations_and_legal_texts(self):
        exit_code, _, report = self.run_script("direct")
        self.assertEqual(exit_code, 0, report)
        cid = "books-year"
        ids = {it["id"] for it in self.category(cid)["items"]}
        self.assertFalse({"Q7813", "Q457862", "Q277072"} & ids)
        self.assertIn("International treaty, declaration or legal text: 3 — ", report)
        for entry in ("Universal Declaration of Human Rights (", "International Covenant on Economic, Social and "
                      "Cultural Rights (", "Convention on the Elimination of All Forms of Discrimination against "
                      "Women ("):
            self.assertIn(entry, report)
        charter = self.item(cid, "The Charterhouse of Testa")                     # a real novel stays
        self.assertEqual((charter["value"], charter["sub"]), (1839, "Test Stendhal"))
        for cid_check in ("Pride and Prejudice", "The Great Gatsby", "The Hobbit"):
            self.item(cid, cid_check)
        self.assertIn("treaties, declarations or other legal texts excluded", self.category(cid)["sourceNote"])
        rules = self.g3.CATEGORIES[cid]["deny"]
        for cls in ("treaty", "international treaty", "human rights treaty", "charter", "declaration",
                    "constitution", "statute", "legislation", "covenant", "convention",
                    "United Nations General Assembly resolution", "legal document"):
            self.assertEqual(self.g3.class_problem([cls], rules)[0],
                             "International treaty, declaration or legal text", cls)
        for cls in ("novel", "literary work", "written work", "short story collection", "poem", "play"):
            self.assertIsNone(self.g3.class_problem([cls], rules), cls)

    def test_albums(self):
        exit_code, _, report = self.run_script("direct")
        self.assertEqual(exit_code, 0, report)
        cid = "albums-year"
        thriller = self.item(cid, "Thriller")
        self.assertEqual((thriller["value"], thriller["sub"]), (1982, "Michael Jackson"))
        rumours = self.item(cid, "Rumours")                                       # room thanks to the limit
        self.assertEqual((rumours["value"], rumours["sub"]), (1977, "Fleetwood Mac"))
        prolific = [it for it in self.category(cid)["items"] if it["sub"] == "Prolific Band"]
        self.assertEqual(len(prolific), 3)                                        # the top 3 by sitelinks
        self.assertEqual({it["label"] for it in prolific},
                         {"Prolific Record Axaa", "Prolific Record Axba", "Prolific Record Axca"})
        self.assertIn("Artist limit (max 3 albums per artist, by sitelinks): 37", report)
        self.assertIn("at most 3 albums per artist", self.category(cid)["sourceNote"])
        labels = self.labels(cid)
        self.assertFalse({"1989", "1999", "Greatest Test Hits", "Live at Testhall", "Test Soundtrack",
                          "Test EP", "Twin Album", "Early Album", "Artistless Album"} & labels)
        self.assertIn("Compilation, live, soundtrack, single or EP: 4", report)
        self.assertIn("Twin Album (Q2000405; also Q2000406)", report)
        self.assertIn("Before 1950: 1 — Early Album (1940)", report)

    def test_paintings(self):
        exit_code, _, report = self.run_script("direct")
        self.assertEqual(exit_code, 0, report)
        cid = "paintings-year"
        starry = self.item(cid, "The Starry Night")
        self.assertEqual((starry["value"], starry["sub"], starry["sourceRef"]),
                         (1889, "Vincent van Gogh", "Wikidata Q45585 P571"))
        self.assertEqual(self.item(cid, "The Last Supper")["value"], 1495)           # fresco, 2-year spread ok
        self.assertEqual(self.item(cid, "Las Meninas")["sub"], "Diego Velázquez")
        self.assertIn("frescos and murals", self.category(cid)["sourceNote"])
        self.assertEqual(self.item(cid, "The Persistence of Memory")["sub"], "Salvador Dalí")
        labels = self.labels(cid)
        self.assertFalse({"Self-Portrait", "The Annunciation", "Water Lilies", "Disputed Panel",
                          "Anonymous Panel", "Early Fresco"} & labels)
        self.assertIn("Generic or shared title (ambiguous): 3 — Self-Portrait, The Annunciation, "
                      "The Annunciation", report)
        self.assertIn("Year disputed (P571 values differ by more than 2 years): 1 — Disputed Panel (1500–1510)",
                      report)
        self.assertIn("No artist (P170) with an @en/@mul name: 1 — Anonymous Panel", report)
        self.assertIn("Water Lilies (Q2000504; also Q2000505)", report)
        self.assertNotIn("Q311243", {it["id"] for it in self.category(cid)["items"]})   # vandalized label
        self.assertIn("Documented exception: Upstream Wikidata English label is vandalized: 1 — "
                      "Q311243 ('Wanderer above the Sea younes non non no…')", report)
        self.assertNotIn("younes", json.dumps(self.category(cid)))
        self.assertIn("documented exceptions (Q311243: vandalized English label)", self.category(cid)["sourceNote"])

    def test_missing_key_item_is_traced(self):
        self.fixtures["meta"]["Q74287"]["P50"] = []                                # The Hobbit: no author
        exit_code, fake, report = self.run_script("direct")
        self.assertEqual(exit_code, 0, report)
        self.assertIn("Status: **PASSED with warnings**", report)
        self.assertIn("The Hobbit: Q74287, 460 sitelinks — label language: en — P31: work — "
                      "excluded — No author (P50) with an @en/@mul name", report)
        trace = [c for c in fake.calls if "# group3b:trace" in c["query"]]
        self.assertEqual(len(trace), 1)
        self.assertIn('"The Hobbit"@mul', trace[0]["query"])

    # -- Fallback and failures -----------------------------------------------------
    def test_schema_about_fallback_used_once_when_primary_gives_zero_rows(self):
        exit_code, fake, report = self.run_script("inverse")
        self.assertEqual(exit_code, 0, report)
        calls = self.main_calls(fake)
        self.assertEqual(len(calls), 8, "primary + one fallback for each of the 4 queries")
        for first, second in zip(calls[0::2], calls[1::2]):
            self.assertNotIn(INVERSE, first["query"])
            self.assertIn(INVERSE, second["query"])
        self.assertEqual(report.count("schema:about fallback used"), 4)
        self.assertTrue(all(INVERSE in c["query"] for c in fake.calls if "# group3b:meta:" in c["query"]))

    def test_zero_rows_fails_with_diagnostics_and_writes_nothing(self):
        exit_code, _, report = self.run_script("none")
        self.assertEqual(exit_code, 1)
        self.assertEqual(self.category_files(), [])
        self.assertIn("no usable rows with either sitelinks path", report)
        self.assertIn("top-level keys: head, results", report)
        self.assertIn("FAILED — no category file was written", report)

    def test_missing_bindings_fails(self):
        exit_code, _, report = self.run_script("broken")
        self.assertEqual(exit_code, 1)
        self.assertEqual(self.category_files(), [])
        self.assertIn("no results.bindings", report)

    def test_failed_validation_writes_no_category_file(self):
        self.g3.CATEGORIES["paintings-year"]["target"] = 50                       # below 90-120
        exit_code, _, report = self.run_script("direct")
        self.assertEqual(exit_code, 1)
        self.assertEqual(self.category_files(), [])
        self.assertIn("item count 50 is outside 90-120", report)

    # -- HTTP 429 -------------------------------------------------------------------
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
                headers = email.message.Message()
                raise urllib.error.HTTPError(request.full_url, 429, "Too Many Requests", headers,
                                             io.BytesIO(item.encode()))

        g3._OPENER = Opener()
        g3.time.sleep = sleeps.append
        return sleeps

    def test_rate_limit_rules(self):
        sleeps = self._http_429(["Please retry in 15s", "ok"])
        self.assertEqual(self.g3.http_fetch("https://qlever.dev/api/wikidata?query=x")[0], 200)
        self.assertEqual(sleeps, [17.0])
        sleeps = self._http_429(["Please retry in 3600s", "ok"])
        with self.assertRaises(self.g3.FetchError):
            self.g3.http_fetch("https://qlever.dev/api/wikidata?query=x")
        self.assertEqual(sleeps, [])

    # -- Units and guards -------------------------------------------------------------
    def test_helpers(self):
        g3 = self.g3
        self.assertEqual(g3.join_names(["Nintendo"]), "Nintendo")
        self.assertEqual(g3.join_names(["Lennon", "McCartney"]), "Lennon & McCartney")
        self.assertEqual(g3.join_names(["Nintendo Entertainment Planning & Development", "Monolith Soft"]),
                         "Nintendo Entertainment Planning & Development")
        for generic in ("Self-Portrait", "The Annunciation", "Still Life", "Portrait of a Young Woman"):
            self.assertTrue(g3.GENERIC_PAINTING_RE.match(generic), generic)
        for named in ("The Starry Night", "Self-Portrait with Bandaged Ear", "The Kiss"):
            self.assertIsNone(g3.GENERIC_PAINTING_RE.match(named), named)
        self.assertIsNotNone(g3.name_problem("FIFA 2002", year_category=True))
        self.assertIsNone(g3.name_problem("Halo 3", year_category=True))

    def test_key_check_names_and_class_rules(self):
        g3 = self.g3
        items = [{"label": "Frankenstein; or, The Modern Prometheus"}, {"label": "Dracula"}]
        self.assertEqual(g3.find_key_item(items, ("Frankenstein",))["label"],
                         "Frankenstein; or, The Modern Prometheus")
        self.assertIsNone(g3.find_key_item(items, ("Franken",)))
        self.assertEqual(g3.check_names("Dracula"), ("Dracula", ("Dracula",)))
        rules = g3.CATEGORIES["video-games-year"]["deny"]
        self.assertIsNone(g3.class_problem(["video game", "video game series", "arcade video game"], rules))
        self.assertEqual(g3.class_problem(["video game", "video game series"], rules)[0],
                         "Video game series (not a single game)")
        self.assertEqual(g3.class_problem(["expansion pack", "arcade video game"], rules)[0],
                         "Expansion pack or downloadable content")
        self.assertNotIn("The Scream", g3.CATEGORIES["paintings-year"]["checks"])

    def test_missing_frankenstein_trace_asks_for_both_titles(self):
        self.fixtures["meta"]["Q150827"]["P50"] = []                              # no author -> excluded
        exit_code, fake, report = self.run_script("direct")
        self.assertEqual(exit_code, 0, report)
        trace = next(c["query"] for c in fake.calls if "# group3b:trace" in c["query"])
        self.assertIn('"Frankenstein"@en', trace)
        self.assertIn('"Frankenstein; or, The Modern Prometheus"@en', trace)
        self.assertIn("Frankenstein; or, The Modern Prometheus: Q150827, 480 sitelinks", report)

    def test_blocked_and_unknown_hosts_are_refused(self):
        for url in ("https://en.wikipedia.org/x", "https://www.wikidata.org/x",
                    "https://query.wikidata.org/sparql", "https://gitlab.com/x"):
            with self.assertRaises(self.g3.FetchError):
                self.g3.check_host(url)
        self.g3.check_host("https://qlever.dev/api/wikidata")

    def test_workflow_offers_group3b(self):
        text = WORKFLOW.read_text(encoding="utf-8")
        self.assertRegex(text, r"(?m)^\s*- group3b\s*$")
        self.assertIn('group3b) script="scripts/fetch_group3b_culture.py"', text)
        self.assertIn('report=data/reports/${GROUP}-report.md', text)
        self.assertIn("GITHUB_STEP_SUMMARY", text)
        self.assertIn("data/categories/*.json data/reports/*.md", text)


if __name__ == "__main__":
    unittest.main()
