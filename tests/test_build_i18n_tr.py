"""Offline tests for scripts/build_i18n_tr.py (Phase 4B-4; standard library only, no network).

Synthetic category files in a temporary folder and a fake Wikidata API (`enrich_fame._open` replaced, `_sleep`
recorded) cover: the labels request (props=labels&languages=tr, at most 50 QIDs, redirects), the enwiki title
lookup of the 4 country categories (props=labels|sitelinks, sitefilter=enwiki, normalize=yes retry, > 10 %
unmatched fails), the 3 category groups (full / selective / original), dropping labels equal to the English
one, trimming the trailing "(film)" / "(dizi)" disambiguation, Turkish first-letter capitalisation,
data/i18n/tr_overrides.json (scoped key before QID key, null keeps English, invalid file fails), bare-QID vs
"category_id:item_id" keys, the report, the caches with --offline-raw / --resume, fail-fast (nothing written)
and the committed skeleton files. Every category of the real pool must have a group.
Phase 4B-4b: the year-spoiler filter ("FC Basel" → "FC Basel 1893" rejected, a year already in the English
name kept, the card's own answer, the "Rejected as spoiler" report section) and olympic-host-cities in the
Original kept group (never asked, city names only from scoped overrides; the committed overrides name cities
without a year).

Run:  python -m unittest discover -s tests -v
"""

from __future__ import annotations

import importlib.util
import io
import json
import shutil
import sys
import tempfile
import unittest
import urllib.error
import urllib.parse
from contextlib import redirect_stderr, redirect_stdout
from pathlib import Path
from unittest import mock

REPO = Path(__file__).resolve().parent.parent
SCRIPT = REPO / "scripts" / "build_i18n_tr.py"


def load_module():
    spec = importlib.util.spec_from_file_location("build_i18n_tr", SCRIPT)
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


bi = load_module()
ef = bi.ef


def _no_network(request, timeout, source):                      # safety net: no test reaches the network
    raise AssertionError(f"unexpected network call: {request.full_url}")


ef._open = _no_network
ef._sleep = lambda seconds: None


class FakeResponse(io.BytesIO):
    status = 200

    def __enter__(self):
        return self

    def __exit__(self, *exc):
        self.close()
        return False


class FakeWikidata:
    """wbgetentities with props=labels: `labels` {QID: Turkish label or None}, `titles` {enwiki title: (QID,
    label)}; `redirects` {old QID: target}; `normalized` {asked title: real title} (only with normalize=yes)."""

    def __init__(self, labels=None, titles=None, redirects=None, normalized=None, missing=None, error=None):
        self.labels = labels or {}
        self.titles = titles or {}
        self.redirects = redirects or {}
        self.normalized = normalized or {}
        self.missing = set(missing or ())
        self.error = error
        self.requests: list[dict] = []

    @staticmethod
    def record(qid, label, title=None):
        rec = {"type": "item", "id": qid, "labels": {"tr": {"language": "tr", "value": label}} if label else {}}
        if title is not None:
            rec["sitelinks"] = {"enwiki": {"site": "enwiki", "title": title, "badges": []}}
        return rec

    def __call__(self, request, timeout, source):
        ef.check_host(request.full_url, source)
        query = {k: v[0] for k, v in urllib.parse.parse_qs(urllib.parse.urlsplit(request.full_url).query).items()}
        self.requests.append({"query": query, "ua": request.get_header("User-agent")})
        if self.error:
            return FakeResponse(json.dumps({"error": {"code": self.error, "info": "bad"}}).encode())
        entities = {}
        body: dict = {"success": 1}
        if "ids" in query:
            for qid in query["ids"].split("|"):
                if qid in self.missing:
                    entities[qid] = {"id": qid, "missing": ""}
                    continue
                target = self.redirects.get(qid, qid)
                rec = self.record(target, self.labels.get(target))
                if target != qid:
                    rec["redirects"] = {"from": qid, "to": target}
                entities[qid if target != qid else target] = rec
        else:
            asked = query["titles"].split("|")
            norm = {}
            for i, title in enumerate(asked):
                real = self.normalized.get(title, title) if query.get("normalize") == "yes" else title
                if real != title:
                    norm[title] = {"from": title, "to": real}
                if real in self.titles:
                    qid, label = self.titles[real]
                    entities[qid] = self.record(qid, label, title=real)
                else:
                    entities[f"-{i + 1}"] = {"site": "enwiki", "title": real, "missing": ""}
            if norm:
                body["normalized"] = norm
        body["entities"] = entities
        return FakeResponse(json.dumps(body).encode("utf-8"))


def category(cid: str, items: list[dict]) -> dict:
    return {"id": cid, "title": cid, "prompt": "Sort.", "unit": "", "normalSort": "asc",
            "directions": {"asc": "Low → High", "desc": "High → Low"}, "itemCount": len(items), "items": items}


def qitem(qid: str, label: str) -> dict:
    return {"id": qid, "label": label, "sub": "", "value": 1, "display": "1", "sourceRef": f"Wikidata {qid} P1"}


def country(iso: str, label: str) -> dict:
    return {"id": iso, "label": label, "sub": "", "value": 1, "display": "1", "sourceRef": "World Bank"}


class Helpers(unittest.TestCase):
    def test_groups_cover_31_categories_and_3_groups(self):
        groups = bi.CATEGORY_GROUPS
        self.assertEqual(len(groups), 31)
        counts = {g: sum(1 for v in groups.values() if v == g) for g in (bi.GROUP_FULL, bi.GROUP_SELECTIVE, bi.GROUP_ORIGINAL)}
        self.assertEqual(counts, {bi.GROUP_FULL: 15, bi.GROUP_SELECTIVE: 10, bi.GROUP_ORIGINAL: 6})
        for cid in ("bands-formed", "albums-year", "video-games-year", "websites-apps-launch", "companies-founded",
                    "olympic-host-cities"):
            self.assertEqual(groups[cid], bi.GROUP_ORIGINAL, cid)
        for cid in ("books-year", "paintings-year", "movies-year", "movies-runtime", "movies-box-office",
                    "tv-series-debut", "tv-series-episodes", "universities-founded", "stadiums-capacity",
                    "football-clubs-founded"):
            self.assertEqual(groups[cid], bi.GROUP_SELECTIVE, cid)
        self.assertTrue(bi.TITLE_CATEGORIES <= {c for c, g in groups.items() if g == bi.GROUP_FULL})

    def test_every_real_category_has_a_group(self):
        ids = {json.loads(p.read_text(encoding="utf-8"))["id"] for p in (REPO / "data" / "categories").glob("*.json")}
        self.assertEqual(ids, set(bi.CATEGORY_GROUPS))
        # 27 categories are looked up by QID (26 by item id, the capitals by sourceRef), 4 by enwiki title
        cats = [json.loads(p.read_text(encoding="utf-8")) for p in (REPO / "data" / "categories").glob("*.json")]
        by_qid = [c["id"] for c in cats if c["id"] not in bi.TITLE_CATEGORIES
                  and all(ef.item_qid(i) for i in c["items"])]
        self.assertEqual(len(by_qid), 27)

    def test_disambiguation_is_trimmed_unless_english_has_one(self):
        self.assertEqual(bi.strip_disambiguation("Titanik (film)", "Titanic"), "Titanik")
        self.assertEqual(bi.strip_disambiguation("Lost (dizi)", "Lost"), "Lost")
        self.assertEqual(bi.strip_disambiguation("Merkür (gezegen)", "Mercury"), "Merkür")
        self.assertEqual(bi.strip_disambiguation("Beyrut (Lübnan) (şehir)", "Beirut"), "Beyrut (Lübnan)")
        self.assertEqual(bi.strip_disambiguation("Zafer (1945)", "Victory (1945)"), "Zafer (1945)")
        self.assertEqual(bi.strip_disambiguation("(film)", "X"), "(film)")      # never empties a label

    def test_turkish_capitalisation(self):
        self.assertEqual(bi.turkish_capitalize("hidrojen"), "Hidrojen")
        self.assertEqual(bi.turkish_capitalize("iyot"), "İyot")
        self.assertEqual(bi.turkish_capitalize("ışık"), "Işık")
        self.assertEqual(bi.turkish_capitalize("Çin"), "Çin")
        self.assertEqual(bi.turkish_capitalize("1. Dünya Savaşı"), "1. Dünya Savaşı")

    def test_clean_label_rules_per_group(self):
        full, sel, orig = bi.GROUP_FULL, bi.GROUP_SELECTIVE, bi.GROUP_ORIGINAL
        self.assertEqual(bi.clean_label("  Everest   Dağı ", "Mount Everest", full), "Everest Dağı")
        self.assertIsNone(bi.clean_label("Albert Einstein", "Albert Einstein", full))      # identical → dropped
        self.assertIsNone(bi.clean_label("", "Paris", full))
        self.assertIsNone(bi.clean_label(None, "Paris", full))
        self.assertEqual(bi.clean_label("Dövüş Kulübü (film)", "Fight Club", sel), "Dövüş Kulübü")
        self.assertIsNone(bi.clean_label("Amelie", "Amélie", sel))                       # accents only
        self.assertIsNone(bi.clean_label("Fight club", "Fight Club", sel))                # case only
        self.assertIsNone(bi.clean_label("Star Wars (film)", "Star Wars", sel))           # same after trimming
        self.assertEqual(bi.clean_label("Fıght Club", "Fight Club", full), "Fıght Club")  # full: any difference
        self.assertIsNone(bi.clean_label("Beatles", "The Beatles", orig))                  # original: never
        self.assertIsNone(bi.clean_label("x" * (bi.MAX_LABEL + 1), "X", full))

    def test_urls(self):
        url = bi.wbgetentities_labels_url(["Q1", "Q42"])
        q = {k: v[0] for k, v in urllib.parse.parse_qs(urllib.parse.urlsplit(url).query).items()}
        self.assertTrue(url.startswith("https://www.wikidata.org/w/api.php?"))
        self.assertEqual(q, {"action": "wbgetentities", "ids": "Q1|Q42", "props": "labels", "languages": "tr",
                             "redirects": "yes", "format": "json"})
        url = bi.wbgetentities_title_labels_url(["Turkey", "Czech Republic"])
        q = {k: v[0] for k, v in urllib.parse.parse_qs(urllib.parse.urlsplit(url).query).items()}
        self.assertEqual(q, {"action": "wbgetentities", "sites": "enwiki", "titles": "Turkey|Czech Republic",
                             "props": "labels|sitelinks", "languages": "tr", "sitefilter": "enwiki",
                             "redirects": "yes", "format": "json"})
        self.assertEqual(urllib.parse.parse_qs(urllib.parse.urlsplit(
            bi.wbgetentities_title_labels_url(["Turkiye"], normalize=True)).query)["normalize"], ["yes"])
        with self.assertRaises(bi.DataError):
            bi.wbgetentities_labels_url([f"Q{i}" for i in range(1, 52)])
        with self.assertRaises(bi.DataError):
            bi.wbgetentities_labels_url(["X1"])
        with self.assertRaises(bi.DataError):
            bi.wbgetentities_title_labels_url(["A", "B"], normalize=True)

    def test_parse_labels_with_redirect_and_missing(self):
        fake = FakeWikidata(labels={"Q2": "Dünya", "Q5": None}, redirects={"Q9": "Q2"}, missing={"Q7"})
        with mock.patch.object(ef, "_open", fake):
            labels, missing, responses = bi.fetch_qid_labels(["Q2", "Q5", "Q9", "Q7"], user_agent="UA",
                                                             label="t", pacer=ef.Pacer(0.25))
        self.assertEqual(labels, {"Q2": "Dünya", "Q5": None, "Q9": "Dünya"})
        self.assertEqual(missing, ["Q7"])
        self.assertEqual(len(responses), 1)

    def test_api_error_raises(self):
        with mock.patch.object(ef, "_open", FakeWikidata(error="badvalue")):
            with self.assertRaises(bi.FetchError):
                bi.fetch_qid_labels(["Q1"], user_agent="UA", label="t", pacer=ef.Pacer(0))

    def test_batches_of_50_and_pause(self):
        sleeps = []
        fake = FakeWikidata(labels={f"Q{i}": f"Öğe {i}" for i in range(1, 121)})
        with mock.patch.object(ef, "_open", fake), mock.patch.object(ef, "_sleep", sleeps.append):
            labels, _, _ = bi.fetch_qid_labels([f"Q{i}" for i in range(1, 121)], user_agent="SixUpTest/1",
                                               label="t", pacer=ef.Pacer(0.25))
        self.assertEqual(len(labels), 120)
        self.assertEqual([len(r["query"]["ids"].split("|")) for r in fake.requests], [50, 50, 20])
        self.assertEqual(sleeps, [0.25, 0.25])
        self.assertTrue(all(r["ua"] == "SixUpTest/1" for r in fake.requests))

    def test_title_lookup_with_normalize_retry(self):
        fake = FakeWikidata(titles={"Turkey": ("Q43", "Türkiye"), "Czech Republic": ("Q213", "Çekya")},
                            normalized={"Czechia": "Czech Republic"})
        with mock.patch.object(ef, "_open", fake):
            labels, qids, unmatched, _ = bi.fetch_title_labels(["Turkey", "Czechia", "Atlantis"], user_agent="UA",
                                                               label="t", pacer=ef.Pacer(0))
        self.assertEqual(labels, {"Turkey": "Türkiye", "Czechia": "Çekya"})
        self.assertEqual(qids, {"Turkey": "Q43", "Czechia": "Q213"})
        self.assertEqual(unmatched, ["Atlantis"])
        self.assertEqual([r["query"].get("normalize") for r in fake.requests], [None, "yes", "yes"])


def yitem(qid: str, label: str, value: int) -> dict:
    return {**qitem(qid, label), "value": value, "display": str(value)}


class YearSpoilers(unittest.TestCase):
    def year_category(self, cid, items, unit="year"):
        return {**category(cid, items), "unit": unit}

    def test_year_context(self):
        clubs = self.year_category("football-clubs-founded", [])
        self.assertTrue(bi.is_year_context(clubs, yitem("Q1", "FC Basel", 1893)))
        self.assertTrue(bi.is_year_context(clubs, yitem("Q1", "Battle", -499)))          # BCE years too
        bridges = self.year_category("bridges-length", [], unit="m")
        self.assertTrue(bi.is_year_context(bridges, yitem("Q1", "Bridge", 1560)))       # answer in 1000–2099
        self.assertFalse(bi.is_year_context(bridges, yitem("Q1", "Bridge", 2277)))
        self.assertFalse(bi.is_year_context(bridges, yitem("Q1", "Bridge", 999)))
        self.assertFalse(bi.is_year_context(bridges, {**qitem("Q1", "Bridge"), "value": "1900"}))

    def test_spoiler_reason(self):
        self.assertEqual(bi.spoiler_reason("FC Basel 1893", "FC Basel", 1893), "year 1893")
        self.assertEqual(bi.spoiler_reason("2008 Güney Osetya Savaşı", "Russo-Georgian War", 2008), "year 2008")
        self.assertEqual(bi.spoiler_reason("1904 Yaz Olimpiyatları", "St. Louis", 1904), "year 1904")
        self.assertEqual(bi.spoiler_reason("Kulüp 1900", "Club", 1893), "year 1900")      # any new year
        self.assertEqual(bi.spoiler_reason("MÖ 499 İyon İsyanı", "Ionian Revolt", -499), "answer 499")
        # a year the English name already shows is kept
        self.assertIsNone(bi.spoiler_reason("2001: Bir Uzay Destanı", "2001: A Space Odyssey", 1968))
        self.assertIsNone(bi.spoiler_reason("Bin Dokuz Yüz Seksen Dört", "Nineteen Eighty-Four", 1949))
        self.assertIsNone(bi.spoiler_reason("1860 Münih", "TSV 1860 Munich", 1860))
        # digits of a longer number, and small numbers that are no year, do not count
        self.assertIsNone(bi.spoiler_reason("101 Dalmaçyalı", "One Hundred and One Dalmatians", 1961))
        self.assertIsNone(bi.spoiler_reason("Uçuş 18930", "Flight", 1893))
        self.assertIsNone(bi.spoiler_reason("Basel Futbol Kulübü", "FC Basel", 1893))

    def test_resolve_rejects_spoilers_and_keeps_english(self):
        clubs = self.year_category("football-clubs-founded", [
            yitem("Q201", "FC Basel", 1893), yitem("Q202", "TSV 1860 Munich", 1860), yitem("Q203", "Galatasaray", 1905)])
        raw = {"Q201": "FC Basel 1893", "Q202": "TSV 1860 Münih", "Q203": "Galatasaray SK 1905"}
        result = bi.resolve_category(clubs, raw, {})
        self.assertEqual([r["label"] for r in result["rows"]], [None, "TSV 1860 Münih", None])
        self.assertEqual([r["via"] for r in result["rows"]], ["spoiler", "wikidata", "spoiler"])
        self.assertEqual(result["rows"][0]["spoiler"], {"label": "FC Basel 1893", "reason": "year 1893"})
        # an override is an explicit decision: it wins and is not filtered; the rejection stays in the report
        result = bi.resolve_category(clubs, raw, {"Q203": "Galatasaray SK"})
        self.assertEqual(result["rows"][2]["label"], "Galatasaray SK")
        self.assertEqual(bi.category_stats(result)["spoilers"],
                         [("FC Basel", "FC Basel 1893", "year 1893", None),
                          ("Galatasaray", "Galatasaray SK 1905", "year 1905", "Galatasaray SK")])

    def test_non_year_cards_keep_numbers(self):
        bridges = self.year_category("bridges-length", [yitem("Q301", "Bosphorus Bridge", 1560),
                                                         yitem("Q302", "Golden Horn Bridge", 2277)], unit="m")
        raw = {"Q301": "15 Temmuz Şehitler Köprüsü", "Q302": "1974 Haliç Köprüsü"}
        rows = bi.resolve_category(bridges, raw, {})["rows"]
        self.assertEqual([r["label"] for r in rows], ["15 Temmuz Şehitler Köprüsü", "1974 Haliç Köprüsü"])

    def test_olympic_host_cities_use_only_overrides(self):
        olympics = self.year_category("olympic-host-cities", [yitem("Q8128", "Antwerp", 1920),
                                                              yitem("Q8150", "Berlin", 1936)])
        self.assertEqual(bi.lookups_of(olympics), [])                                    # never asked
        raw = {"Q8128": "1920 Yaz Olimpiyatları", "Q8150": "1936 Yaz Olimpiyatları"}
        result = bi.resolve_category(olympics, raw, {"olympic-host-cities:Q8128": "Anvers"})
        self.assertEqual([r["label"] for r in result["rows"]], ["Anvers", None])
        self.assertEqual([r["via"] for r in result["rows"]], ["override", "group"])

    def test_committed_olympic_overrides_name_cities_without_years(self):
        overrides = bi.load_overrides(REPO / "data" / "i18n" / "tr_overrides.json")
        olympics = json.loads((REPO / "data" / "categories" / "olympic-host-cities.json").read_text(encoding="utf-8"))
        result = bi.resolve_category(olympics, {}, overrides)
        labels = {r["english"]: r["label"] for r in result["rows"]}
        for english, turkish in {"Antwerp": "Anvers", "Rome": "Roma", "Munich": "Münih", "Moscow": "Moskova",
                                 "Mexico City": "Meksiko", "Stockholm": "Stokholm", "Seoul": "Seul",
                                 "Turin": "Torino", "Sochi": "Soçi", "Sarajevo": "Saraybosna"}.items():
            self.assertEqual(labels[english], turkish, english)
        for row in result["rows"]:
            shown = row["label"] or row["english"]
            self.assertIsNone(bi.YEAR_RE.search(shown), shown)
            self.assertNotIn(str(row["item"]["value"]), shown)
        # scoped keys only: the QIDs are the Games, not the cities
        self.assertTrue(all(k.startswith("olympic-host-cities:") for k in result["used_overrides"]))
        self.assertEqual(labels["Pyeongchang County"], None)                         # English name kept

    def test_committed_historical_overrides_carry_no_year(self):
        overrides = bi.load_overrides(REPO / "data" / "i18n" / "tr_overrides.json")
        events = json.loads((REPO / "data" / "categories" / "historical-events.json").read_text(encoding="utf-8"))
        rows = {r["english"]: r for r in bi.resolve_category(events, {}, overrides)["rows"]}
        for english, turkish in {"Tenth Russo-Turkish War": "Onuncu Osmanlı-Rus Savaşı",
                                 "Yom Kippur War": "Yom Kippur Savaşı", "Russo-Georgian War": "Rusya-Gürcistan Savaşı",
                                 "Russo-Ukrainian war": "Rusya-Ukrayna Savaşı"}.items():
            row = rows[english]
            self.assertEqual(row["label"], turkish, english)
            self.assertIsNone(bi.spoiler_reason(turkish, english, row["item"]["value"]), turkish)
            self.assertNotIn(str(row["item"]["value"])[-2:], turkish)                  # no "93"-style short year


class Overrides(unittest.TestCase):
    def setUp(self):
        self.tmp = Path(tempfile.mkdtemp())
        self.addCleanup(shutil.rmtree, self.tmp)

    def write(self, data) -> Path:
        path = self.tmp / "o.json"
        path.write_text(json.dumps(data, ensure_ascii=False), encoding="utf-8")
        return path

    def test_load(self):
        path = self.write({"_note": "comment", "Q1": " Evren ", "country-area:USA": "ABD", "Q2": None})
        self.assertEqual(bi.load_overrides(path), {"Q1": "Evren", "country-area:USA": "ABD", "Q2": None})
        self.assertEqual(bi.load_overrides(self.tmp / "none.json"), {})

    def test_invalid(self):
        for bad in ({"q1": "x"}, {"Q1": ""}, {"Q1": 5}, {"Q1": "x" * (bi.MAX_LABEL + 1)}, ["Q1"]):
            with self.assertRaises(bi.DataError, msg=repr(bad)):
                bi.load_overrides(self.write(bad))
        path = self.tmp / "broken.json"
        path.write_text("{", encoding="utf-8")
        with self.assertRaises(bi.DataError):
            bi.load_overrides(path)

    def test_priority_and_groups(self):
        cat = category("bands-formed", [qitem("Q1", "The Beatles"), qitem("Q2", "Queen")])
        result = bi.resolve_category(cat, {}, {"Q1": "Beatles"})
        self.assertEqual([r["label"] for r in result["rows"]], ["Beatles", None])     # original + override
        movies = category("movies-year", [qitem("Q10", "Fight Club"), qitem("Q11", "Up")])
        overrides = {"Q10": "Dövüş Kulübü!", "movies-year:Q10": "Dövüş Kulübü", "Q11": None}
        result = bi.resolve_category(movies, {"Q10": "Dövüş Kulübü (film)", "Q11": "Yukarı Bak"}, overrides)
        self.assertEqual([r["label"] for r in result["rows"]], ["Dövüş Kulübü", None])  # scoped first; null → English
        self.assertEqual(result["used_overrides"], {"movies-year:Q10", "Q11"})


class Pipeline(unittest.TestCase):
    def setUp(self):
        self.root = Path(tempfile.mkdtemp())
        self.addCleanup(shutil.rmtree, self.root)
        cats = self.root / "data" / "categories"
        cats.mkdir(parents=True)
        self.categories = {
            "chemical-elements": category("chemical-elements", [qitem("Q556", "Hydrogen"), qitem("Q560", "Helium"),
                                                                 qitem("Q1385", "Iodine")]),
            "movies-year": category("movies-year", [qitem("Q190050", "Fight Club"), qitem("Q25188", "Amélie"),
                                                     qitem("Q44578", "Titanic")]),
            "movies-runtime": category("movies-runtime", [qitem("Q44578", "Titanic")]),
            "inventions": category("inventions", [qitem("Q44578", "Titanic")]),
            "bands-formed": category("bands-formed", [qitem("Q1299", "The Beatles")]),
            "football-clubs-founded": {**category("football-clubs-founded", [
                yitem("Q201", "FC Basel", 1893), yitem("Q202", "TSV 1860 Munich", 1860)]), "unit": "year"},
            "capitals-latitude": category("capitals-latitude", [
                {"id": "TUR", "label": "Ankara", "sub": "", "value": 1, "display": "1",
                 "sourceRef": "Wikidata Q3640 P625"},
                {"id": "DEU", "label": "Berlin", "sub": "", "value": 1, "display": "1",
                 "sourceRef": "Wikidata Q64 P625"}]),
            "country-area": category("country-area", [country("TUR", "Turkey"), country("CZE", "Czechia"),
                                                      country("DEU", "Germany")]),
        }
        for cid, data in self.categories.items():
            (cats / f"{cid}.json").write_text(json.dumps(data, ensure_ascii=False), encoding="utf-8")
        self.originals = {p.name: p.read_bytes() for p in cats.glob("*.json")}
        (self.root / "data" / "i18n").mkdir(parents=True)
        (self.root / "data" / "i18n" / "tr_overrides.json").write_text(
            json.dumps({"_note": "test", "country-area:DEU": "Almanya Federal Cumhuriyeti", "Q999": "Yok"}),
            encoding="utf-8")
        self.fake = FakeWikidata(
            labels={"Q556": "hidrojen", "Q560": "helyum", "Q1385": "iyot", "Q190050": "Dövüş Kulübü (film)",
                    "Q25188": "Amelie", "Q44578": "Titanik (film)", "Q1299": "Beatles", "Q3640": "Ankara",
                    "Q64": "Berlin", "Q201": "FC Basel 1893", "Q202": "TSV 1860 Münih"},
            titles={"Turkey": ("Q43", "Türkiye"), "Czech Republic": ("Q213", "Çekya"), "Germany": ("Q183", "Almanya")})

    def run_main(self, *args, fake=None):
        out, err = io.StringIO(), io.StringIO()
        with mock.patch.object(ef, "_open", fake or self.fake), redirect_stdout(out), redirect_stderr(err):
            code = bi.main(["--root", str(self.root), *args])
        return code, out.getvalue(), err.getvalue()

    def output(self) -> dict:
        return json.loads((self.root / "data" / "i18n" / "tr.json").read_text(encoding="utf-8"))

    def test_full_run(self):
        code, out, err = self.run_main()
        self.assertEqual(code, 0, err)
        doc = self.output()
        self.assertEqual(doc["version"], 1)
        self.assertTrue(doc["generator"].startswith("scripts/build_i18n_tr.py"))
        self.assertEqual(doc["items"], {
            "Q556": "Hidrojen", "Q560": "Helyum", "Q1385": "İyot",           # full group, capitalised
            "Q190050": "Dövüş Kulübü",                                      # selective: real local title
            "Q44578": "Titanik",                                             # 3 categories agree → bare QID
            "Q202": "TSV 1860 Münih",                                        # year already in English → kept
            "country-area:CZE": "Çekya", "country-area:DEU": "Almanya Federal Cumhuriyeti",
            "country-area:TUR": "Türkiye",
        })
        self.assertEqual(list(doc["items"]), sorted(doc["items"]))
        # never touches the pool
        cats = self.root / "data" / "categories"
        self.assertEqual({p.name: p.read_bytes() for p in cats.glob("*.json")}, self.originals)
        # countries looked up by title (aliases from enrich_fame: Czechia → Czech Republic)
        title_requests = [r["query"]["titles"] for r in self.fake.requests if "titles" in r["query"]]
        self.assertEqual(title_requests, ["Turkey|Czech Republic|Germany"])
        # the original group asks nothing
        asked = "|".join(r["query"].get("ids", "") for r in self.fake.requests)
        self.assertNotIn("Q1299", asked)
        report = (self.root / "data" / "reports" / "i18n-tr-report.md").read_text(encoding="utf-8")
        self.assertIn("| `chemical-elements` | Full Turkish | 3 | 3 | 0 | 100.0 % |", report)
        self.assertIn("| `movies-year` | Selective / culture | 3 | 2 | 1 | 66.7 % |", report)
        self.assertIn("| `bands-formed` | Original kept | 1 | 0 | 1 | 0.0 % |", report)
        self.assertIn("| `capitals-latitude` | Full Turkish | 2 | 0 | 2 | 0.0 % |", report)
        self.assertIn("`Q999`", report)                                    # unused override listed
        self.assertIn("Fight Club → Dövüş Kulübü", report)
        self.assertIn("Long Turkish names (45+ characters)", report)
        self.assertIn("None.", report)
        # year-spoiler filter: FC Basel 1893 rejected, listed in its own section
        self.assertNotIn("Q201", doc["items"])
        self.assertIn("| `football-clubs-founded` | Selective / culture | 2 | 1 | 1 | 50.0 % | 1 | 0 | 0 | 0 | 0 | 1 |",
                      report)
        self.assertIn("## Rejected as spoiler", report)
        self.assertIn("| `football-clubs-founded` | FC Basel | FC Basel 1893 | year 1893 | FC Basel |", report)
        self.assertIn("Year-spoiler filter: **1** Wikidata labels rejected", report)

    def test_shared_qid_with_different_results_gets_scoped_keys(self):
        self.fake.labels["Q44578"] = "Titanic (film)"     # after trimming the same as English in all 3 categories
        code, _, err = self.run_main()
        self.assertEqual(code, 0, err)
        items = self.output()["items"]
        self.assertNotIn("Q44578", items)
        self.assertNotIn("inventions:Q44578", items)      # "Titanic" == English everywhere → nothing

        (self.root / "data" / "i18n" / "tr_overrides.json").write_text(
            json.dumps({"inventions:Q44578": "Titanik buharlı gemisi"}), encoding="utf-8")
        code, _, err = self.run_main()
        self.assertEqual(code, 0, err)
        items = self.output()["items"]
        self.assertEqual(items.get("inventions:Q44578"), "Titanik buharlı gemisi")
        self.assertNotIn("Q44578", items)
        self.assertNotIn("movies-year:Q44578", items)

    def test_long_labels_are_reported(self):
        long = "Çok Uzun Bir Türkçe Kimyasal Element Adı Örneği Burada"
        self.fake.labels["Q560"] = long
        code, _, err = self.run_main()
        self.assertEqual(code, 0, err)
        report = (self.root / "data" / "reports" / "i18n-tr-report.md").read_text(encoding="utf-8")
        self.assertIn(f"| `chemical-elements` | Helium | {long} | {len(long)} |", report)

    def test_offline_and_resume_use_the_caches(self):
        self.assertEqual(self.run_main()[0], 0)
        first = self.output()["items"]
        raw = self.root / "data" / "raw" / "i18n"
        self.assertTrue((raw / "chemical-elements.json").exists())
        self.assertFalse((raw / "bands-formed.json").exists())
        code, out, err = self.run_main("--offline-raw", str(raw), fake=_no_network)
        self.assertEqual(code, 0, err)
        self.assertEqual(self.output()["items"], first)
        code, out, err = self.run_main("--resume", fake=_no_network)
        self.assertEqual(code, 0, err)
        self.assertIn("[cache]", out)

    def test_offline_without_cache_fails_and_writes_nothing(self):
        code, _, err = self.run_main("--offline-raw", str(self.root / "nowhere"), fake=_no_network)
        self.assertEqual(code, 1)
        self.assertIn("Nothing was written", err)
        self.assertFalse((self.root / "data" / "i18n" / "tr.json").exists())

    def test_fetch_failure_writes_nothing(self):
        def failing(request, timeout, source):
            raise urllib.error.HTTPError(request.full_url, 400, "bad", None, io.BytesIO(b"bad request"))
        code, _, err = self.run_main(fake=failing)
        self.assertEqual(code, 1)
        self.assertFalse((self.root / "data" / "i18n" / "tr.json").exists())
        self.assertFalse((self.root / "data" / "reports" / "i18n-tr-report.md").exists())

    def test_too_many_unmatched_country_titles_fail(self):
        self.fake.titles.pop("Germany")
        code, _, err = self.run_main()
        self.assertEqual(code, 1)
        self.assertIn("country-area", err)

    def test_invalid_overrides_fail(self):
        (self.root / "data" / "i18n" / "tr_overrides.json").write_text('{"bad key": "x"}', encoding="utf-8")
        code, _, err = self.run_main(fake=_no_network)
        self.assertEqual(code, 1)
        self.assertIn("invalid key", err)

    def test_unknown_category_fails(self):
        (self.root / "data" / "categories" / "new-thing.json").write_text(
            json.dumps(category("new-thing", [qitem("Q1", "Universe")])), encoding="utf-8")
        code, _, err = self.run_main(fake=_no_network)
        self.assertEqual(code, 1)
        self.assertIn("new-thing", err)


class CommittedFiles(unittest.TestCase):
    def test_tr_json_and_overrides_are_valid(self):
        doc = json.loads((REPO / "data" / "i18n" / "tr.json").read_text(encoding="utf-8"))
        self.assertEqual(doc.get("version"), 1)
        self.assertIsInstance(doc.get("items"), dict)
        ids = {}
        for path in (REPO / "data" / "categories").glob("*.json"):
            cat = json.loads(path.read_text(encoding="utf-8"))
            for item in cat["items"]:
                ids.setdefault(item["id"], set()).add(cat["id"])
        for key, value in doc["items"].items():
            self.assertTrue(isinstance(value, str) and value.strip(), key)
            if ":" in key:
                cid, item_id = key.split(":", 1)
                self.assertIn(cid, ids.get(item_id, set()), key)
            else:
                self.assertRegex(key, r"^Q[1-9]\d*$")
                self.assertIn(key, ids)
        bi.load_overrides(REPO / "data" / "i18n" / "tr_overrides.json")     # raises when invalid

    def test_workflow(self):
        text = (REPO / ".github" / "workflows" / "build-i18n.yml").read_text(encoding="utf-8")
        for needle in ("workflow_dispatch:", "dry_run:", "python -u scripts/build_i18n_tr.py", "GITHUB_STEP_SUMMARY",
                       "git add -- data/i18n/tr.json data/reports/i18n-tr-report.md", 'if [ "$DRY_RUN" = "true" ]',
                       "git push origin HEAD:main", "group: build-data"):
            self.assertIn(needle, text)
        self.assertNotIn("git add -- data/categories", text)


if __name__ == "__main__":
    unittest.main()
