"""Offline tests for scripts/fetch_group2_history_science.py (standard library only, no network).

Every HTTP call is replaced by a fake that imitates PubChem, GitLab (REST
Countries) and QLever. The fake QLever server returns rows only for the
sitelinks path it "supports", so the tests cover the primary direct path
(wikibase:sitelinks), the one-time ^schema:about fallback, a server that
returns 0 rows, and a malformed response. The synthetic data contains
deliberate defects (coarse dates, source conflicts, unit mix-ups, BCE years,
parentheses, unfinished buildings, ...) that the script must catch.

Run:  python -m unittest discover -s tests -v
"""

from __future__ import annotations

import importlib.util
import json
import random
import re
import shutil
import tempfile
import unittest
import urllib.parse
from pathlib import Path

REPO = Path(__file__).resolve().parent.parent
SCRIPT = REPO / "scripts" / "fetch_group2_history_science.py"
WORKFLOW = REPO / ".github" / "workflows" / "build-data.yml"
INVERSE = "^schema:about/wikibase:sitelinks"
WD = "http://www.wikidata.org/entity/"
NORMAL = "http://wikiba.se/ontology#NormalRank"
PREFERRED = "http://wikiba.se/ontology#PreferredRank"
METRE, KM, FOOT, ODD_UNIT = WD + "Q11573", WD + "Q828224", WD + "Q3710", WD + "Q99999999"

CATEGORY_IDS = ["chemical-elements", "historical-events", "inventions", "landmarks-built",
                "landmarks-height", "solar-system-bodies"]
EXPECTED = {
    # id: (range, drawRules, asc label, desc label)
    "chemical-elements": ((75, 85), {"allowEqual": False, "minGapAbs": 1},
                          "Lowest atomic number → Highest", "Highest atomic number → Lowest"),
    "solar-system-bodies": ((35, 50), {"allowEqual": False, "minGapPct": 5},
                            "Smallest → Largest", "Largest → Smallest"),
    "landmarks-height": ((100, 130), {"allowEqual": False, "minGapPct": 3},
                         "Shortest → Tallest", "Tallest → Shortest"),
    "landmarks-built": ((100, 130), {"allowEqual": False, "minGapAbs": 1},
                        "Oldest → Newest", "Newest → Oldest"),
    "historical-events": ((100, 130), {"allowEqual": False, "minGapAbs": 1},
                          "Earliest → Most recent", "Most recent → Earliest"),
    "inventions": ((80, 120), {"allowEqual": False, "minGapAbs": 1},
                   "Earliest → Most recent", "Most recent → Earliest"),
}


def load_module():
    spec = importlib.util.spec_from_file_location("fetch_group2_history_science", SCRIPT)
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


def code(n: int) -> str:
    """Letters-only code (labels in year categories must not contain numbers)."""
    return chr(65 + (n // 26) % 26) + "x" + chr(97 + n % 26) + chr(97 + (n // 676) % 26)


def v(value) -> dict:
    return {"value": str(value)}


def iri(qid: str) -> dict:
    return {"value": WD + qid}


def rdf_time(year: int, month: int = 1, day: int = 1) -> str:
    """Historical year -> RDF (astronomical) literal: 44 BCE (-44) -> '-0043-...'."""
    astro = year if year > 0 else year + 1
    sign = "-" if astro < 0 else ""
    return f"{sign}{abs(astro):04d}-{month:02d}-{day:02d}T00:00:00Z"


def time_row(qid, label, sitelinks, prop, st, year, prec, rank=NORMAL, month=1, day=1,
             use=None, raw=None) -> dict:
    row = {"item": iri(qid), "label": v(label), "sitelinks": v(sitelinks), "prop": v(prop),
           "st": v(st), "t": v(raw or rdf_time(year, month, day)), "prec": v(prec), "rank": v(rank)}
    if use:
        row["useLabel"] = v(use)
    return row


# --------------------------------------------------------------------------
# Synthetic sources
# --------------------------------------------------------------------------
def build_fixtures() -> dict:
    rnd = random.Random(2)
    fx: dict = {"types": {}}

    # -- PubChem + element sitelinks ------------------------------------------
    known = {1: ("H", "Hydrogen", "Nonmetal"), 2: ("He", "Helium", "Noble gas"),
             6: ("C", "Carbon", "Nonmetal"), 7: ("N", "Nitrogen", "Nonmetal"),
             8: ("O", "Oxygen", "Nonmetal"), 26: ("Fe", "Iron", "Transition metal"),
             29: ("Cu", "Copper", "Transition metal"), 47: ("Ag", "Silver", "Transition metal"),
             79: ("Au", "Gold", "Transition metal"), 80: ("Hg", "Mercury", "Transition metal"),
             82: ("Pb", "Lead", "Post-transition metal"), 92: ("U", "Uranium", "Actinide"),
             94: ("Pu", "Plutonium", "Actinide")}
    groups = ["Alkali metal", "alkaline earth metal", "Lanthanide", "Metalloid", "Halogen",
              "post-transition  metal"]
    columns = ["AtomicNumber", "Symbol", "Name", "AtomicMass", "GroupBlock", "YearDiscovered"]
    pub_rows, el_rows = [], []
    for z in range(1, 119):
        sym, name, group = known.get(z, (f"X{code(z)[1:]}", f"Testium {code(z)}", groups[z % 6]))
        if z == 50:
            group = ""                                                   # no group -> excluded
        pub_rows.append({"Cell": [str(z), sym, name, f"{z * 2.1:.3f}", group, "Ancient"]})
        if z == 44:
            continue                                                     # no Wikidata match
        row = {"el": iri(f"Q{5000 + z}"), "z": v(z), "sitelinks": v(300 - z)}
        if z == 33:
            row["symbols"] = v("Zz")                                     # symbol mismatch
        elif z != 60:                                                    # z=60: no symbol at all
            row["symbols"] = v(sym)
        el_rows.append(row)
        if z % 10 == 0:                                                  # isotope, same Z
            el_rows.append({"el": iri(f"Q{9000 + z}"), "z": v(z), "sitelinks": v(3),
                            "symbols": v("Iso")})
    fx["pubchem"] = {"Table": {"Columns": {"Column": columns}, "Row": pub_rows}}
    fx["element_rows"] = el_rows

    # -- Solar system bodies ----------------------------------------------------
    solar: list[dict] = []

    def body(qid, label, sl, parent, parent_label, measures, types):
        for n, m in enumerate(measures):
            kind, amount, unit = m[0], m[1], m[2]
            rank = m[3] if len(m) > 3 else NORMAL
            part = m[4] if len(m) > 4 else None
            row = {"body": iri(qid), "label": v(label), "sitelinks": v(sl), "parent": iri(parent),
                   "parentLabel": v(parent_label), "kind": v(kind), "st": v(f"{qid}-s{n}"),
                   "amount": v(amount), "unit": v(unit), "rank": v(rank)}
            if part:
                row["part"] = iri("Q1" + str(abs(hash(part)) % 9999))
                row["partLabel"] = v(part)
            solar.append(row)
        fx["types"][qid] = types

    body("Q525", "Sun", 250, "Q525", "Sun", [("radius", 696342, KM)], ["G-type main-sequence star"])
    body("Q308", "Mercury", 200, "Q525", "Sun", [("diameter", 4879, KM)], ["inner planet"])
    body("Q313", "Venus", 205, "Q525", "Sun", [("diameter", 12104, KM)], ["inner planet"])
    body("Q2", "Earth", 300, "Q525", "Sun",
         [("radius", 6371, KM), ("radius", 6378.137, KM, NORMAL, "equator"),
          ("radius", 6356.752, KM, NORMAL, "geographical pole")], ["inner planet"])
    body("Q111", "Mars", 210, "Q525", "Sun", [("diameter", 6779, KM)], ["inner planet"])
    body("Q319", "Jupiter", 240, "Q525", "Sun",
         [("radius", 71492, KM, NORMAL, "equator"), ("radius", 66854, KM, NORMAL, "geographical pole")],
         ["gas giant", "outer planet"])
    body("Q193", "Saturn", 230, "Q525", "Sun",
         [("diameter", 116460, KM, PREFERRED), ("diameter", 116464, KM)], ["gas giant"])
    body("Q324", "Uranus", 190, "Q525", "Sun", [("diameter", 50724, KM)], ["ice giant"])
    body("Q332", "Neptune", 190, "Q525", "Sun", [("diameter", 49244, KM)], ["ice giant"])
    body("Q405", "Moon", 260, "Q2", "Earth", [("radius", 1737.4, KM)], ["natural satellite"])
    body("Q2565", "Titan", 150, "Q193", "Saturn", [("diameter", 5149.46, KM)], ["regular moon"])
    body("Q339", "Pluto", 220, "Q525", "Sun", [("diameter", 2376.6, KM)], ["dwarf planet", "plutoid"])
    body("Q596", "Ceres", 140, "Q525", "Sun", [("diameter", 939.4, KM)], ["dwarf planet", "asteroid"])
    body("Q3030", "Vesta", 100, "Q525", "Sun", [("diameter", 525.4, KM)], ["main-belt asteroid"])
    body("Q11", "Halley's Comet", 120, "Q525", "Sun", [("diameter", 11, KM)], ["periodic comet"])
    body("Q7547", "Phobos", 110, "Q111", "Mars", [("diameter", 22.5, KM)], ["natural satellite"])
    body("Q7548", "Deimos", 105, "Q111", "Mars", [("diameter", 12.4, KM)], ["natural satellite"])
    body("Q7600", "Pebble", 40, "Q111", "Mars", [("diameter", 6.3, KM)], ["natural satellite"])
    for i in range(40):
        parent, plabel = (("Q319", "Jupiter") if i % 2 else ("Q193", "Saturn"))
        body(f"Q{70000 + i}", f"Moonlet {code(i)}", 130 - i, parent, plabel,
             [("diameter", rnd.randint(20, 3000), KM)], ["irregular moon" if i % 3 else "regular moon"])
    # deliberate defects
    body("Q71000", "Conflictia", 180, "Q525", "Sun",
         [("diameter", 100, KM), ("diameter", 120, KM)], ["asteroid"])               # > 5 % conflict
    body("Q71001", "Spaceprobe One", 175, "Q2", "Earth", [("diameter", 0.005, KM)],
         ["artificial satellite"])                                                     # not a body
    body("Q71002", "Odd Unit Rock", 170, "Q525", "Sun", [("diameter", 50, ODD_UNIT)], ["asteroid"])
    body("Q71003", "Halfbody", 165, "Q525", "Sun",
         [("radius", 300, KM, NORMAL, "equator")], ["asteroid"])                      # only partial
    body("Q71004", "Dust (moon)", 160, "Q193", "Saturn", [("diameter", 30, KM)], ["natural satellite"])
    body("Q71005", "Metric Rock", 155, "Q525", "Sun", [("diameter", 500000, METRE)], ["asteroid"])
    for i in range(200):                                     # low-ranked fragments (not classified)
        body(f"Q{72000 + i}", f"Fragment {code(i)}", 31, "Q525", "Sun",
             [("diameter", 1 + i % 50, KM)], ["asteroid"])
    fx["solar_rows"] = solar

    # -- Countries (REST Countries + Wikidata P17) -------------------------------
    fx["rest"] = [{"cca3": iso, "name": {"common": name}} for iso, name in
                  [("FRA", "France"), ("USA", "United States"), ("ARE", "United Arab Emirates"),
                   ("CHN", "China")]] + [
                  {"cca3": f"X{code(i)[:2].upper()}", "name": {"common": f"Filler {i}"}}
                  for i in range(160)]
    countries = {
        "Q142": ("French Republic", "FRA"), "Q30": ("United States of America", "USA"),
        "Q878": ("United Arab Emirates", "ARE"), "Q148": ("People's Republic of China", "CHN"),
        "Q999": ("Kingdom of Testland", None),
    }
    country_cycle = list(countries)

    # -- Landmarks ----------------------------------------------------------------
    height_rows, built_rows, country_of = [], [], {}

    def hrow(qid, label, sl, st, amount, unit=METRE, rank=NORMAL, qual=None, pit=None, use=None,
             qual_qid=None):
        row = {"item": iri(qid), "label": v(label), "sitelinks": v(sl), "st": v(st),
               "amount": v(amount), "unit": v(unit), "rank": v(rank)}
        if qual_qid:
            row["qual"] = iri(qual_qid)                                  # qualifier IRI
        if qual:
            row["qualLabel"] = v(qual)                                   # its English label (if any)
        if pit:
            row["pit"] = v(pit)
        if use:
            row["useLabel"] = v(use)
        height_rows.append(row)

    specials = {
        0: ("Q243", "Eiffel Tower", 500, "Q142"),
        1: ("Q12495", "Burj Khalifa", 450, "Q878"),
        2: ("Q9202", "Statue of Liberty", 440, "Q30"),
        3: ("Q9188", "Empire State Building", 430, "Q30"),
        4: ("Q80004", "Great Pyramid of Testa", 420, "Q999"),
        5: ("Q80005", "Parthenon Testum", 410, "Q148"),
        6: ("Q80006", "Feet Tower", 400, "Q30"),
        7: ("Q80007", "Short Kiosk", 399, "Q142"),
        8: ("Q80008", "Tower (disambiguation)", 398, "Q142"),
        9: ("Q80009", "Unfinished Spire", 397, "Q142"),
        10: ("Q80010", "Expo 2010 Tower", 396, "Q148"),
        11: ("Q80011", "Twin Date Hall", 395, "Q142"),
        12: ("Q80012", "Preferred Date Hall", 394, "Q142"),
        13: ("Q80013", "Fallback Opening Hall", 393, "Q142"),
        14: ("Q80014", "Future Tower", 392, "Q142"),
        15: ("Q80015", "Homeless Tower", 391, None),
        16: ("Q80016", "Eiffel Tower", 5, "Q142"),
        17: ("Q80017", "Odd Unit Tower", 389, "Q142"),
        18: ("Q180", "Big Ben", 388, "Q999"),
        19: ("Q39054", "Leaning Tower of Pisa", 387, "Q999"),
        20: ("Q45178", "Sydney Opera House", 386, "Q999"),
        # data traps of the 2026-12-15 live run
        21: ("Q131301", "Homs", 385, "Q999"),                            # city
        22: ("Q13706", "Principality of Sealand", 384, "Q999"),         # micronation (+ sea fort)
        23: ("Q1035213", "Dong Hoi Airport", 383, "Q999"),              # airport
        24: ("Q2981", "Notre-Dame de Paris", 382, "Q142"),              # 2024 reopening
        25: ("Q80025", "Reopened Hall", 381, "Q142"),                   # two openings
        26: ("Q151374", "Olympiastadion", 380, "Q999"),                 # generic name
        27: ("Q80027", "Twin Name Hall", 379, "Q142"),                  # shared name
        28: ("Q80028", "Rare Name Tower", 378, "Q142"),                 # shared with a minor item
        29: ("Q80029", "Overshoot Tower", 377, "Q142"),                 # main height above tip
        30: ("Q80030", "Testing Museum", 376, "Q142"),                  # institution, no structure
        31: ("Q80031", "Long Build Minster", 375, "Q142"),              # 1248 -> opened 1880
        32: ("Q156238", "ExxonMobil", 374, "Q30"),                       # company (live leak)
    }
    special_types = {
        0: ["lattice tower", "observation tower"], 1: ["skyscraper"], 2: ["colossal statue"],
        3: ["skyscraper"], 4: ["pyramid"], 5: ["temple"], 6: ["tower"], 7: ["kiosk", "building"],
        18: ["clock tower"], 19: ["bell tower"], 20: ["opera house", "concert hall"],
        21: ["city", "big city"], 22: ["micronation", "sea fort"], 23: ["airport"],
        24: ["cathedral"], 26: ["stadium"], 29: ["skyscraper"], 30: ["art museum"],
        31: ["cathedral"],
        32: ["public company", "oil company", "headquarters"],         # deny wins over a structure
    }
    for i in range(200):
        qid, label, sl, country = specials.get(
            i, (f"Q{80000 + i}", f"Landmark {code(i)}", 300 - i, country_cycle[i % 5]))
        if country:
            country_of[qid] = country
        fx["types"][qid] = special_types.get(i, [["skyscraper"], ["cathedral"], ["castle", "museum"]][i % 3])
        use = "under construction" if i == 9 else None
        # heights
        if i == 0:
            hrow(qid, label, sl, "h0a", 330, pit="2022-03-15T00:00:00Z")
            hrow(qid, label, sl, "h0b", 300, pit="1889-03-31T00:00:00Z")
        elif i == 1:
            hrow(qid, label, sl, "h1a", 828, qual="architectural height")
            hrow(qid, label, sl, "h1b", 829.8, qual="tip height")
        elif i == 2:
            hrow(qid, label, sl, "h2a", 46)                              # statue only
            hrow(qid, label, sl, "h2b", 93, qual="including pedestal")   # with pedestal
        elif i == 3:
            # 453 m reproduces the live anomaly: a qualifier with no English label used to make
            # this statement look "unqualified", so it beat the labelled roof and antenna values.
            hrow(qid, label, sl, "h3a", 381, qual="architectural height")
            hrow(qid, label, sl, "h3b", 443.2, rank=PREFERRED, qual="antenna")
            hrow(qid, label, sl, "h3c", 453, qual_qid="Q123456789")
        elif i == 29:
            hrow(qid, label, sl, "h29a", 460)
            hrow(qid, label, sl, "h29b", 443, qual="antenna")
        elif i == 4:
            hrow(qid, label, sl, "h4a", 138.5)
            hrow(qid, label, sl, "h4b", 146.6)                          # conflict
        elif i == 6:
            hrow(qid, label, sl, "h6", 1000, unit=FOOT)                  # 305 m
        elif i == 7:
            hrow(qid, label, sl, "h7", 15)                               # < 20 m
        elif i == 17:
            hrow(qid, label, sl, "h17", 120, unit=ODD_UNIT)
        else:
            hrow(qid, label, sl, f"h{i}", rnd.randint(25, 800), use=use)
        # completion years
        if i == 0:
            built_rows.append(time_row(qid, label, sl, "P1619", "b0a", 1889, 11, month=3, day=31))
            built_rows.append(time_row(qid, label, sl, "P571", "b0b", 1887, 9))
        elif i == 1:
            built_rows.append(time_row(qid, label, sl, "P1619", "b1", 2010, 11))
        elif i == 2:
            built_rows.append(time_row(qid, label, sl, "P571", "b2", 1886, 9))
        elif i == 3:
            built_rows.append(time_row(qid, label, sl, "P1619", "b3", 1931, 11))
        elif i == 4:
            built_rows.append(time_row(qid, label, sl, "P571", "b4", -2560, 7))   # century estimate
        elif i == 5:
            built_rows.append(time_row(qid, label, sl, "P571", "b5", -438, 9))    # 438 BCE
        elif i == 11:
            built_rows.append(time_row(qid, label, sl, "P571", "b11a", 1900, 9))
            built_rows.append(time_row(qid, label, sl, "P571", "b11b", 1905, 9))  # conflict
        elif i == 12:
            built_rows.append(time_row(qid, label, sl, "P571", "b12a", 1900, 9))
            built_rows.append(time_row(qid, label, sl, "P571", "b12b", 1905, 9, rank=PREFERRED))
        elif i == 13:
            built_rows.append(time_row(qid, label, sl, "P1619", "b13a", 1950, 8))  # decade only
            built_rows.append(time_row(qid, label, sl, "P571", "b13b", 1950, 9))
        elif i == 14:
            built_rows.append(time_row(qid, label, sl, "P1619", "b14", 2031, 9))
        elif i == 20:
            built_rows.append(time_row(qid, label, sl, "P1619", "b20", 1973, 11, month=10, day=20))
        elif i == 23:
            built_rows.append(time_row(qid, label, sl, "P1619", "b23", 1932, 11))
        elif i == 24:
            built_rows.append(time_row(qid, label, sl, "P571", "b24a", 1163, 9))
            built_rows.append(time_row(qid, label, sl, "P1619", "b24b", 2024, 11, month=12, day=7))
        elif i == 25:
            built_rows.append(time_row(qid, label, sl, "P571", "b25a", 1100, 9))
            built_rows.append(time_row(qid, label, sl, "P1619", "b25b", 1345, 9))
            built_rows.append(time_row(qid, label, sl, "P1619", "b25c", 2024, 11, rank=PREFERRED))
        elif i == 31:
            built_rows.append(time_row(qid, label, sl, "P571", "b31a", 1248, 9))
            built_rows.append(time_row(qid, label, sl, "P1619", "b31b", 1880, 11))
        else:
            built_rows.append(time_row(qid, label, sl, "P571", f"b{i}", rnd.randint(1100, 2020),
                                       9, use=use))
    # Same-named rivals inside the fetched rows (no extra name query is made):
    for qid, label, sl in (("Q88027", "Twin Name Hall", 360),       # 360 >= 50 % of 379: ambiguous
                           ("Q88028", "Rare Name Tower", 60)):      # 60 < 50 % of 378: minor copy
        hrow(qid, label, sl, f"h-{qid}", 120)
        built_rows.append(time_row(qid, label, sl, "P571", f"b-{qid}", 1901, 9))
        fx["types"][qid] = ["building"]
    fx["height_rows"], fx["built_rows"] = height_rows, built_rows
    fx["country_rows"] = {}
    for qid, cq in country_of.items():
        clabel, iso = countries[cq]
        row = {"item": iri(qid), "c": iri(cq), "cLabel": v(clabel)}
        if iso:
            row["iso"] = v(iso)
        fx["country_rows"][qid] = [row]

    # -- Historical events --------------------------------------------------------
    templates = [("Battle of {}", ["battle"]), ("Treaty of {}", ["peace treaty"]),
                 ("{} Revolution", ["revolution"]), ("Siege of {}", ["siege"]),
                 ("{} Affair", ["20th-century war"])]
    ev_rows = []
    ev_specials = {
        0: ("Q43653", "Apollo 11", 500, [("P619", 1969, 11, 7, 16)], ["crewed spaceflight", "space mission"]),
        1: ("Q2061", "Fall of the Berlin Wall", 490, [("P585", 1989, 11, 11, 9)], ["historical event"]),
        2: ("Q1100", "Assassination of Julius Caesar", 480, [("P585", -44, 11, 3, 15)], ["assassination"]),
        # typed as an event AND a period: must stay (was lost to the old period MINUS)
        3: ("Q362", "World War II", 470, [("P580", 1939, 11, 9, 1), ("P582", 1945, 11, 9, 2)],
            ["world war", "historical period"]),
        4: ("Q6534", "French Revolution", 460, [("P580", 1789, 9, 1, 1), ("P582", 1799, 9, 1, 1)],
            ["revolution", "historical period"]),
        5: ("Q8736", "Treaty of Versailles", 450, [("P585", 1919, 11, 6, 28)], ["peace treaty"]),
        6: ("Q90006", "Vague Uprising", 440, [("P585", 1650, 8, 1, 1)], ["rebellion"]),
        7: ("Q90007", "1906 Testquake", 430, [("P585", 1906, 11, 4, 18)], ["earthquake"]),
        8: ("Q90008", "Testing century", 420, [("P580", 1800, 9, 1, 1)], ["historical event"]),
        9: ("Q90009", "Twin Battle", 410, [("P585", 1500, 9, 1, 1), ("P585", 1501, 9, 1, 1)], ["battle"]),
        10: ("Q90010", "Future Summit", 400, [("P585", 2030, 11, 1, 1)], ["conference"]),
        11: ("Q90011", "Battle of (Disambig)", 399, [("P585", 1600, 9, 1, 1)], ["battle"]),
        12: ("Q90012", "Moonless Mission", 398, [("P580", 1970, 7, 1, 1), ("P619", 1971, 11, 5, 1)],
             ["space mission"]),
        # data traps of the 2026-12-15 live run
        13: ("Q8740", "Vietnam War", 397, [("P585", 1975, 11, 4, 30), ("P580", 1955, 11, 11, 1),
                                           ("P582", 1975, 11, 4, 30)], ["war"]),
        14: ("Q42937", "Trojan War", 396, [("P580", -1258, 9, 1, 1)], ["war"]),
        15: ("Q124086054", "Gaza genocide", 395, [("P580", 2023, 11, 10, 7)], ["genocide"]),
        16: ("Q127600000", "attempted assassination of Donald Trump in Pennsylvania", 394,
             [("P585", 2024, 11, 7, 13)], ["assassination attempt"]),
        17: ("Q134900605", "Twelve-Day War", 393, [("P585", 2025, 11, 6, 13)], ["war"]),
        18: ("Q90018", "Siege of Mythica", 392, [("P585", 500, 9, 1, 1)], ["siege", "mythological event"]),
        19: ("Q90019", "Black Testday", 391, [("P585", 1900, 11, 1, 1)], ["massacre"]),
        20: ("Q90020", "Grand Testing Times", 390, [("P580", 1850, 9, 1, 1)], ["historical period"]),
        21: ("Q90021", "Testcup Final", 389, [("P585", 1966, 11, 7, 30)], ["sports event"]),
        22: ("Q90022", "atomic bombings of Testville", 388, [("P585", 1945, 11, 8, 6)], ["nuclear bombing"]),
        23: ("Q90023", "Treaty of Lasting Friendship and Testing Cooperation", 387,
             [("P585", 1950, 11, 1, 1)], ["treaty"]),
        24: ("Q90024", "Testland genocide", 386, [("P585", 1900, 9, 1, 1)], ["historical event"]),
        25: ("Q61873090", "Christchurch mosque shootings", 385, [("P585", 2019, 11, 3, 15)],
             ["terrorist attack", "mass shooting"]),
        26: ("Q90026", "Testville Bombing", 384, [("P585", 1995, 11, 4, 19)], ["terrorist attack"]),
        27: ("Q361", "World War I", 383, [("P580", 1914, 11, 7, 28), ("P582", 1918, 11, 11, 11)],
             ["world war"]),
    }
    for i in range(200):
        if i in ev_specials:
            qid, label, sl, dates, types = ev_specials[i]
        else:
            tpl, types = templates[i % len(templates)]
            qid, label, sl = f"Q{90000 + i}", tpl.format(code(i)), 300 - i
            year = rnd.choice([y for y in range(-500, 2021) if y != 0])
            dates = [("P585" if i % 4 else "P580", year, 9 + i % 3, 1, 1)]
        for n, (prop, year, prec, month, day) in enumerate(dates):
            ev_rows.append(time_row(qid, label, sl, prop, f"e{i}-{n}", year, prec, month=month, day=day))
        fx["types"][qid] = types
    fx["event_rows"] = ev_rows

    # -- Inventions -----------------------------------------------------------------
    inv_types = [["telecommunications device"], ["medication"], ["software"], ["vehicle"],
                 ["optical instrument"], ["machine"]]
    inv_rows = []
    inv_specials = {
        0: ("Q12190", "penicillin", 500, [("P575", 1928, 9)], ["antibiotic", "medication"]),
        1: ("Q11035", "Telephone", 490, [("P571", 1876, 9)], ["telecommunications device"]),
        2: ("Q4213", "telescope", 480, [("P575", 1608, 9)], ["optical instrument"]),
        3: ("Q466", "World Wide Web", 470, [("P575", 1989, 11)], ["information system"]),
        4: ("Q185091", "Printing press", 460, [("P575", 1440, 9)], ["machine"]),
        5: ("Q47089", "Incandescent light bulb", 450, [("P575", 1879, 9)], ["electric light"]),
        6: ("Q95006", "Ancient Gizmo", 440, [("P575", 1200, 9)], ["machine"]),
        7: ("Q95007", "Wheel of Testing", 430, [("P575", -3500, 6)], ["machine"]),
        8: ("Q95008", "Future Gizmo", 420, [("P575", 2035, 9)], ["machine"]),
        9: ("Q95009", "Model 1900 Gadget", 410, [("P575", 1900, 9)], ["machine"]),
        10: ("Q5859", "Boeing 747", 400, [("P571", 1969, 11)], ["wide-body aircraft"]),
        # data traps of the 2026-12-15 live run
        11: ("Q84263196", "COVID-19", 399, [("P575", 2019, 11)], ["disease", "coronavirus disease"]),
        12: ("Q14090", "bikini", 398, [("P571", 1946, 9)], ["swimsuit"]),
        13: ("Q2766", "iPhone", 397, [("P571", 2007, 11)], ["smartphone"]),
        14: ("Q79757", "barometer", 396, [("P575", 1643, 9)], ["measuring instrument"]),
        15: ("Q95015", "Testcola", 395, [("P575", 1886, 9)], ["soft drink", "brand"]),
        16: ("Q95016", "Testpox", 394, [("P575", 1980, 9)], ["infectious disease"]),
        17: ("Q23702848", "Panama Papers", 393, [("P571", 2015, 11)], ["document leak", "scandal"]),
    }
    for i in range(180):
        if i in inv_specials:
            qid, label, sl, dates, types = inv_specials[i]
        else:
            qid, label, sl = f"Q{95000 + i}", f"Gadget {code(i)}", 300 - i
            dates, types = [("P575", rnd.randint(1400, 2020), 9)], inv_types[i % len(inv_types)]
        for n, (prop, year, prec) in enumerate(dates):
            inv_rows.append(time_row(qid, label, sl, prop, f"i{i}-{n}", year, prec))
        fx["types"][qid] = types
    fx["invention_rows"] = inv_rows
    return fx


class FakeNetwork:
    """Imitates PubChem, GitLab and QLever.

    qlever_mode:
      "direct"  - only the direct wikibase:sitelinks predicate returns rows (real qlever.dev)
      "inverse" - only ^schema:about/wikibase:sitelinks returns rows
      "none"    - every query returns 0 rows
      "broken"  - QLever answers JSON without results.bindings
    """

    def __init__(self, module, fixtures: dict, qlever_mode: str):
        self.g2, self.fx, self.mode = module, fixtures, qlever_mode
        self.calls: list[dict] = []

    @staticmethod
    def _sparql(rows: list[dict]) -> bytes:
        return json.dumps({"head": {"vars": []}, "results": {"bindings": rows}}).encode()

    def __call__(self, url: str, *, accept: str = "application/json", label: str = ""):
        self.g2.check_host(url)
        host = urllib.parse.urlsplit(url).hostname
        call = {"host": host, "url": url, "accept": accept, "query": ""}
        self.calls.append(call)
        if host == "pubchem.ncbi.nlm.nih.gov":
            return 200, json.dumps(self.fx["pubchem"]).encode()
        if host == "gitlab.com":
            return 200, json.dumps(self.fx["rest"]).encode()
        query = urllib.parse.parse_qs(urllib.parse.urlsplit(url).query)["query"][0]
        call["query"] = query
        if self.mode == "broken":
            return 200, json.dumps({"exception": "Unknown prefix", "query": "..."}).encode()
        if self.mode == "none":
            return 200, self._sparql([])
        if "sitelinks-probe" in query:
            return 200, self._sparql([{"path": {"value": "schema:about"}, "count": {"value": "1"}}])
        values = re.findall(r"wd:(Q\d+)", query.split("VALUES ?item", 1)[1].split("}", 1)[0]) \
            if "VALUES ?item" in query else []
        if "# group2:types:" in query:
            rows = [{"item": iri(q), "types": v("|".join(self.fx["types"][q]))}
                    for q in values if self.fx["types"].get(q)]
            return 200, self._sparql(rows)
        if "# group2:landmark-countries" in query:
            rows = [r for q in values for r in self.fx["country_rows"].get(q, [])]
            return 200, self._sparql(rows)
        names = [n.replace('\\"', '"').replace("\\\\", "\\")
                 for n in re.findall(r'"((?:[^"\\]|\\.)*)"@en', query)]
        if "# group2:trace" in query:
            rows = []
            for key in ("event_rows", "invention_rows", "built_rows"):
                for r in self.fx[key]:
                    if r["label"]["value"] in names:
                        rows.append({"name": r["label"], "item": r["item"], "sitelinks": r["sitelinks"],
                                     "prop": r["prop"], "t": r["t"], "prec": r["prec"], "rank": r["rank"]})
            return 200, self._sparql(rows)
        uses_inverse = INVERSE in query
        supported = (self.mode == "inverse") == uses_inverse
        for marker, key in (("# group2:elements", "element_rows"), ("# group2:solar", "solar_rows"),
                            ("# group2:landmarks-height", "height_rows"),
                            ("# group2:landmarks-built", "built_rows"),
                            ("# group2:events", "event_rows"), ("# group2:inventions", "invention_rows")):
            if marker in query:
                return 200, self._sparql(self.fx[key] if supported else [])
        raise AssertionError("unexpected query: " + query[:200])


class Group2OfflineTests(unittest.TestCase):
    def setUp(self):
        self.g2 = load_module()
        self.fixtures = build_fixtures()
        self.root = Path(tempfile.mkdtemp(prefix="sixup-g2-test-"))

    def tearDown(self):
        shutil.rmtree(self.root, ignore_errors=True)

    def run_script(self, mode: str) -> tuple[int, FakeNetwork, str]:
        fake = FakeNetwork(self.g2, self.fixtures, mode)
        self.g2.http_fetch = fake
        exit_code = self.g2.main(["--root", str(self.root)])
        report = (self.root / "data" / "reports" / "group2-report.md").read_text(encoding="utf-8")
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

    MAIN_QUERY_RE = re.compile(r"# group2:(elements|solar|landmarks-height|landmarks-built|events|"
                               r"inventions)\n")

    def sitelink_calls(self, fake: FakeNetwork) -> list[dict]:
        """The six main category queries (helper queries reuse the working path)."""
        return [c for c in fake.calls if c["host"] == "qlever.dev"
                and "wikibase:sitelinks" in c["query"] and self.MAIN_QUERY_RE.search(c["query"])]

    # -- QLever path and outputs ---------------------------------------------
    def test_direct_path_is_primary_and_enough(self):
        exit_code, fake, report = self.run_script("direct")
        self.assertEqual(exit_code, 0, report)
        calls = self.sitelink_calls(fake)
        self.assertEqual(len(calls), 6, "one sitelinks query per category")
        for call in calls:
            self.assertEqual(call["accept"], "application/sparql-results+json")
            self.assertNotIn(INVERSE, call["query"])
            self.assertIn("PREFIX schema: <http://schema.org/>", call["query"])
            self.assertNotIn("%SITELINKS%", call["query"])
        hosts = {c["host"] for c in fake.calls}
        self.assertEqual(hosts, {"qlever.dev", "pubchem.ncbi.nlm.nih.gov", "gitlab.com"})
        self.assertEqual([p.name for p in self.category_files()],
                         [f"{cid}.json" for cid in CATEGORY_IDS])
        self.assertNotIn("fallback used", report)
        self.assertIn("Status: **PASSED**", report)            # no warnings: every key item found

    def test_outputs_match_spec_and_have_no_null_or_broken_values(self):
        exit_code, _, report = self.run_script("direct")
        self.assertEqual(exit_code, 0, report)
        for cid in CATEGORY_IDS:
            data = self.category(cid)
            (lo, hi), rules, asc, desc = EXPECTED[cid]
            self.assertTrue(lo <= data["itemCount"] <= hi, cid)
            self.assertEqual(data["drawRules"], rules, cid)
            self.assertEqual(data["normalSort"], "asc", cid)
            self.assertEqual(data["directions"], {"asc": asc, "desc": desc}, cid)
            self.assertEqual(data["group"], "group2")
            self.assertEqual(self.g2.validate_category(data, (lo, hi)), [], cid)
            for it in data["items"]:
                self.assertIsNone(re.search(r"\d", it["sub"]), f"{cid}: {it['sub']}")
                self.assertNotIn("(", it["label"])
        self.assertEqual(report.count("Null/broken record test: PASS — 0 null or broken records"), 6)
        for heading in ("Lowest 3", "Highest 3", "Random 6 samples", "Key item check",
                        "Excluded during verification", "Raw source digests"):
            self.assertIn(heading, report)

    # -- Categories ----------------------------------------------------------
    def test_chemical_elements(self):
        exit_code, _, report = self.run_script("direct")
        self.assertEqual(exit_code, 0, report)
        iron = self.item("chemical-elements", "Iron")
        self.assertEqual((iron["value"], iron["display"], iron["sub"]), (26, "Atomic #26", "Fe · Transition metal"))
        labels = self.labels("chemical-elements")
        self.assertTrue({"Hydrogen", "Oxygen", "Gold", "Iron", "Uranium", "Plutonium"} <= labels)
        values = [it["value"] for it in self.category("chemical-elements")["items"]]
        self.assertTrue(all(isinstance(z, int) and z <= 103 for z in values))
        self.assertEqual(len(self.category("chemical-elements")["items"]), 80)
        self.assertIn("Superheavy synthetic element (Z > 103): 15", report)
        self.assertIn("Symbol mismatch (PubChem vs Wikidata P246)", report)
        self.assertIn("No Wikidata match for recognition rank (P1086)", report)
        self.assertIn("No chemical group in PubChem", report)
        self.assertIn("Anchor elements added (atomic numbers): 92, 94", report)
        self.assertIn("Alkaline earth metal", json.dumps(self.category("chemical-elements")))

    def test_solar_system_bodies(self):
        exit_code, _, report = self.run_script("direct")
        self.assertEqual(exit_code, 0, report)
        cid = "solar-system-bodies"
        earth = self.item(cid, "Earth")
        self.assertEqual((earth["value"], earth["display"], earth["sub"]), (12742, "12,742 km", "Planet"))
        self.assertEqual(self.item(cid, "Jupiter")["value"], 139892)       # (2 x eq + polar) / 3
        self.assertEqual(self.item(cid, "Saturn")["value"], 116460)        # preferred rank
        self.assertEqual(self.item(cid, "Sun")["display"], "1,392,684 km")
        self.assertEqual(self.item(cid, "Sun")["sub"], "Star")
        self.assertEqual(self.item(cid, "Moon")["sub"], "Moon of Earth")
        self.assertEqual(self.item(cid, "Titan")["sub"], "Moon of Saturn")
        self.assertEqual(self.item(cid, "Pluto")["sub"], "Dwarf Planet")
        self.assertEqual(self.item(cid, "Ceres")["sub"], "Dwarf Planet")
        self.assertEqual(self.item(cid, "Halley's Comet")["sub"], "Comet")
        self.assertEqual(self.item(cid, "Metric Rock")["value"], 500)      # metres -> km
        self.assertEqual(self.item(cid, "Phobos")["sub"], "Moon of Mars")
        labels = self.labels(cid)
        self.assertFalse({"Conflictia", "Spaceprobe One", "Odd Unit Rock", "Halfbody", "Dust (moon)"} & labels)
        self.assertIn("Diameter source conflict > 5%: 1 — Conflictia", report)
        self.assertIn("No mean diameter (only partial measurements): 1 — Halfbody", report)
        self.assertIn("Spaceprobe One", report)
        self.assertIn("Mean derived from equatorial/polar values: Jupiter", report)

    def test_landmark_heights(self):
        exit_code, _, report = self.run_script("direct")
        self.assertEqual(exit_code, 0, report)
        cid = "landmarks-height"
        eiffel = self.item(cid, "Eiffel Tower")
        self.assertEqual((eiffel["value"], eiffel["display"], eiffel["sub"]), (330, "330 m", "France"))
        burj = self.item(cid, "Burj Khalifa")
        self.assertEqual((burj["value"], burj["sub"]), (828, "United Arab Emirates"))
        # live Wikidata lists 453 m: reasoned exclusion, never a hand-typed value
        self.assertIn("Upstream Wikidata height data is factually incorrect (lists 453 m): 1 — "
                      "Empire State Building (Q9188)", report)
        self.assertIn("| Empire State Building | PASS — not in pool |", report)
        self.assertIn("Company, organisation or brand (P31): 1 — ExxonMobil (public company, oil company, "
                      "headquarters)", report)
        self.assertEqual(self.item(cid, "Feet Tower")["value"], 305)
        self.assertEqual(self.item(cid, "Parthenon Testum")["sub"], "China")   # REST short name
        self.assertEqual(self.item(cid, "Expo 2010 Tower")["sub"], "China")    # years allowed here
        labels = self.labels(cid)
        self.assertFalse({"Great Pyramid of Testa", "Short Kiosk", "Tower (disambiguation)",
                          "Unfinished Spire", "Homeless Tower", "Odd Unit Tower", "Statue of Liberty",
                          "Olympiastadion", "Twin Name Hall", "Overshoot Tower", "Homs",
                          "Principality of Sealand", "Dong Hoi Airport", "Testing Museum",
                          "Empire State Building", "ExxonMobil"} & labels)
        self.assertIn("Rare Name Tower", labels)            # same-named item is far less known
        self.assertNotIn("People's Republic of China", json.dumps(self.category(cid)))
        self.assertIn("Height source conflict > max(1%, 2 m): 1 — Great Pyramid of Testa", report)
        self.assertIn("Lower than 20 m: 1 — Short Kiosk (15 m)", report)
        self.assertIn("Not completed (state of use P5817)", report)
        self.assertIn("No current country (P17): 1 — Homeless Tower", report)
        self.assertIn("Duplicate name (lower-ranked copy): 3 — Twin Name Hall, Rare Name Tower, "
                      "Eiffel Tower", report)
        self.assertIn("| Eiffel Tower | PASS |", report)
        self.assertIn("| Burj Khalifa | PASS |", report)
        self.assertIn("Statue height ambiguous (statue vs. pedestal): 1 — Statue of Liberty (46 m, 93 m)",
                      report)
        self.assertIn("Generic name without a place (ambiguous): 1 — Olympiastadion", report)
        self.assertIn("Ambiguous name (another well-known structure in the results has the same "
                      "name): 1 — Twin Name Hall (also Q88027)", report)
        self.assertIn("Height above the stated tip/antenna height (inconsistent sources): 1 — "
                      "Overshoot Tower", report)
        self.assertIn("Settlement, country or micronation (P31): 2 — Homs (city, big city), "
                      "Principality of Sealand (micronation, sea fort)", report)
        self.assertIn("Airport or spaceport (P31): 1 — Dong Hoi Airport (airport)", report)
        self.assertIn("Not a building or monument (P31 names no structure): 1 — Testing Museum", report)
        self.assertIn("Empire State Building: 381.0 m [architectural: architectural height]; "
                      "443.2 m [tip: antenna] preferred; 453.0 m [unlabelled: q123456789] → "
                      "excluded: Upstream Wikidata height data is factually incorrect (lists 453 m)", report)
        self.assertIn("| Statue of Liberty | PASS — not in pool |", report)

    def test_landmark_years(self):
        exit_code, _, report = self.run_script("direct")
        self.assertEqual(exit_code, 0, report)
        cid = "landmarks-built"
        eiffel = self.item(cid, "Eiffel Tower")
        self.assertEqual((eiffel["value"], eiffel["display"], eiffel["sourceRef"]),
                         (1889, "1889", "Wikidata Q243 P1619"))
        parthenon = self.item(cid, "Parthenon Testum")
        self.assertEqual((parthenon["value"], parthenon["display"]), (-438, "438 BCE"))
        self.assertEqual(self.item(cid, "Preferred Date Hall")["value"], 1905)
        fallback = self.item(cid, "Fallback Opening Hall")
        self.assertEqual((fallback["value"], fallback["sourceRef"]), (1950, "Wikidata Q80013 P571"))
        notre = self.item(cid, "Notre-Dame de Paris")                   # 2024 reopening ignored
        self.assertEqual((notre["value"], notre["sourceRef"]), (1163, "Wikidata Q2981 P571"))
        reopened = self.item(cid, "Reopened Hall")                      # earliest of two openings
        self.assertEqual((reopened["value"], reopened["sourceRef"]), (1345, "Wikidata Q80025 P1619"))
        self.assertEqual(self.item(cid, "Long Build Minster")["value"], 1248)
        self.assertEqual(self.item(cid, "Statue of Liberty")["value"], 1886)
        labels = self.labels(cid)
        self.assertFalse({"Great Pyramid of Testa", "Twin Date Hall", "Future Tower", "Expo 2010 Tower",
                          "Unfinished Spire", "Homs", "Principality of Sealand", "Dong Hoi Airport",
                          "Olympiastadion", "Testing Museum", "ExxonMobil"} & labels)
        self.assertEqual(self.category(cid)["title"], "World Landmarks: Year Built")
        self.assertIn("| ExxonMobil | PASS — not in pool |", report)
        self.assertIn("| Notre-Dame de Paris | PASS |", report)
        self.assertIn("| Dong Hoi Airport | PASS — not in pool |", report)
        self.assertIn("Date not exact to the year (decade/century estimate): 1 — Great Pyramid of Testa", report)
        self.assertIn("Conflicting years in P1619 / P571 (no preferred value): 1 — Twin Date Hall", report)
        self.assertIn("Date in the future: 1 — Future Tower (2031)", report)
        self.assertIn("Name contains a year (would give the answer away): 1 — Expo 2010 Tower", report)

    def test_historical_events(self):
        exit_code, _, report = self.run_script("direct")
        self.assertEqual(exit_code, 0, report)
        cid = "historical-events"
        apollo = self.item(cid, "Apollo 11")
        self.assertEqual((apollo["value"], apollo["display"], apollo["sub"]), (1969, "1969", "Spaceflight"))
        self.assertEqual(self.item(cid, "Fall of the Berlin Wall")["value"], 1989)
        caesar = self.item(cid, "Assassination of Julius Caesar")
        self.assertEqual((caesar["value"], caesar["display"], caesar["sub"]), (-44, "44 BCE", "Assassination"))
        ww2 = self.item(cid, "World War II")                            # event + period: kept
        self.assertEqual((ww2["value"], ww2["sub"]), (1939, "World War"))
        self.assertEqual(self.item(cid, "French Revolution")["value"], 1789)
        vietnam = self.item(cid, "Vietnam War")                         # P580 beats P585
        self.assertEqual((vietnam["value"], vietnam["sourceRef"]), (1955, "Wikidata Q8740 P580"))
        bombing = self.item(cid, "Atomic bombings of Testville")         # capitalised
        self.assertEqual((bombing["value"], bombing["sub"]), (1945, "Bombing"))
        self.assertIn("Start year used for multi-year events", self.category(cid)["sourceNote"])
        values = [it["value"] for it in self.category(cid)["items"]]
        self.assertTrue(all(-776 <= y <= 2020 for y in values))
        self.assertTrue(all(len(it["label"]) <= 45 for it in self.category(cid)["items"]))
        self.assertEqual(self.item(cid, "Treaty of Versailles")["sub"], "Treaty")
        self.assertEqual(self.item(cid, "Moonless Mission")["value"], 1971)       # P580 coarse -> P619
        subs = {it["sub"] for it in self.category(cid)["items"]}
        self.assertIn("War", subs)                                                # "20th-century war"
        labels = self.labels(cid)
        self.assertFalse({"Vague Uprising", "1906 Testquake", "Testing century", "Twin Battle",
                          "Future Summit", "Battle of (Disambig)", "Trojan War", "Gaza genocide",
                          "Twelve-Day War", "Siege of Mythica", "Black Testday", "Grand Testing Times",
                          "Testcup Final", "Testland genocide",
                          "Attempted assassination of Donald Trump in Pennsylvania",
                          "Treaty of Lasting Friendship and Testing Cooperation"} & labels)
        self.assertIn("Before 776 BCE (legendary or unverifiable date): 1 — Trojan War (1258 BCE)", report)
        self.assertIn("After 2020 (too recent for the pool): 1 — Twelve-Day War (2025)", report)
        self.assertIn("Mythological or legendary event (P31): 1 — Siege of Mythica", report)
        self.assertIn("Sensitive event (genocide, massacre, assassination attempt, terrorist attack or "
                      "shooting): 5 — Gaza genocide, Testland genocide, Christchurch mosque shootings, "
                      "Black Testday (massacre), Testville Bombing (terrorist attack)", report)
        self.assertIn("| Christchurch mosque shootings | PASS — not in pool |", report)
        self.assertIn("| World War I | PASS | World War I — World War — 1914 |", report)
        self.assertNotIn("| Fall of the Berlin Wall | PASS", report)        # no longer a key check
        self.assertIn("Historical period, not a single event (P31): 1 — Grand Testing Times", report)
        self.assertIn("Not a historical event (sport, festival, ceremony, media, election ...): 1 — "
                      "Testcup Final", report)
        self.assertIn("Name longer than 45 characters: 2", report)
        self.assertIn("| Vietnam War | PASS | Vietnam War — War — 1955 |", report)
        self.assertIn("Long period or era (not a single event): 1 — Testing century", report)
        self.assertIn("| Moon Landing | PASS | Apollo 11", report)

    def test_inventions(self):
        exit_code, _, report = self.run_script("direct")
        self.assertEqual(exit_code, 0, report)
        cid = "inventions"
        self.assertEqual(self.item(cid, "Penicillin")["display"], "1928")    # was "penicillin"
        self.assertEqual(self.item(cid, "Penicillin")["sub"], "Medicine")
        phone = self.item(cid, "Telephone")
        self.assertEqual((phone["value"], phone["sub"], phone["sourceRef"]),
                         (1876, "Communication", "Wikidata Q11035 P571"))
        self.assertEqual(self.item(cid, "Telescope")["sub"], "Astronomy")    # was "telescope"
        self.assertEqual(self.item(cid, "Barometer")["sub"], "Measurement")
        self.assertEqual(self.item(cid, "iPhone")["sub"], "Communication")   # inner capital kept
        self.assertEqual(self.item(cid, "World Wide Web")["sub"], "Computing")
        self.assertEqual(self.item(cid, "Incandescent light bulb")["sub"], "Electricity")
        self.assertEqual(self.item(cid, "Boeing 747")["sub"], "Transport")        # model number kept
        self.assertTrue(all(it["value"] >= 1400 for it in self.category(cid)["items"]))
        labels = self.labels(cid)
        self.assertFalse({"Ancient Gizmo", "Wheel of Testing", "Future Gizmo", "Model 1900 Gadget",
                          "COVID-19", "Bikini", "bikini", "Testcola", "Testpox", "Panama Papers"} & labels)
        self.assertIn("Not an invention or discovery: leak, scandal, journalism, dataset or archive: 1 — "
                      "Panama Papers (document leak)", report)
        self.assertIn("| Panama Papers | PASS — not in pool |", report)
        self.assertFalse({"penicillin", "telescope", "barometer"} & labels)
        self.assertIn("Not an invention or discovery: disease, virus or pandemic: 2 — COVID-19 (disease), "
                      "Testpox (infectious disease)", report)
        self.assertIn("Not an invention or discovery: clothing or fashion: 1 — bikini (swimsuit)", report)
        self.assertIn("Not an invention or discovery: food or drink: 1 — Testcola (soft drink)", report)
        self.assertIn("Before 1400 (ancient or undatable): 1 — Ancient Gizmo (1200)", report)
        self.assertIn("| Light bulb | PASS | Incandescent light bulb", report)
        self.assertEqual(self.category(cid)["itemCount"], 120)                  # target = upper limit
        self.assertIn("| Printing press | PASS | Printing press", report)

    def test_queries_carry_the_critical_filters(self):
        exit_code, fake, report = self.run_script("direct")
        self.assertEqual(exit_code, 0, report)
        queries = {m: c["query"] for c in fake.calls if c["query"]
                   for m in re.findall(r"# group2:([a-z-]+)", c["query"])[:1]}
        for name in ("landmarks-built", "events", "inventions"):
            self.assertIn("wikibase:timePrecision", queries[name])
        self.assertIn("FILTER(?sitelinks >= 35)", queries["landmarks-height"])
        self.assertIn("FILTER(?sitelinks >= 35)", queries["landmarks-built"])
        self.assertIn("FILTER(?sitelinks >= 40)", queries["events"])
        self.assertIn("FILTER(?sitelinks >= 30)", queries["inventions"])
        # periods are judged in Python (an event typed also as a period must survive)
        for period in ("wd:Q11514315", "wd:Q6428674", "wd:Q578"):
            self.assertNotIn(period, queries["events"])
        for cls in ("wd:Q13406554", "wd:Q40231", "wd:Q1656682"):          # sports, election, event
            self.assertIn(cls, queries["events"])
        self.assertIn("psv:P582", queries["events"])                         # end time for multi-year
        self.assertIn("?qual ?qualLabel", queries["landmarks-height"])     # unlabelled qualifiers seen
        self.assertIn("wdt:P279+ ?tech", queries["inventions"])
        self.assertIn("wd:Q12280", queries["landmarks-height"])                  # bridges excluded
        self.assertIn("MINUS { ?item wdt:P1086 ?atomicNumber }", queries["inventions"])
        self.assertIn("P2386", queries["solar"])
        self.assertIn("P2120", queries["solar"])
        for call in fake.calls:
            self.assertNotIn("wikipedia.org", call["url"])
            self.assertNotIn("query.wikidata.org", call["url"])

    # -- Fallback and diagnostics ---------------------------------------------
    def test_schema_about_fallback_used_once_when_primary_gives_zero_rows(self):
        exit_code, fake, report = self.run_script("inverse")
        self.assertEqual(exit_code, 0, report)
        calls = self.sitelink_calls(fake)
        self.assertEqual(len(calls), 12, "primary + one fallback for each of the 6 queries")
        for first, second in zip(calls[0::2], calls[1::2]):
            self.assertNotIn(INVERSE, first["query"])
            self.assertIn(INVERSE, second["query"])
        self.assertEqual(report.count("schema:about fallback used"), 6)

    def test_zero_rows_everywhere_fails_with_diagnostics(self):
        exit_code, fake, report = self.run_script("none")
        self.assertEqual(exit_code, 1)
        self.assertEqual(self.category_files(), [])
        qlever = [c for c in fake.calls if c["host"] == "qlever.dev"]
        self.assertEqual(len(qlever), 3, "primary + fallback + probe, then stop")
        self.assertIn("no usable rows with either sitelinks path", report)
        self.assertIn("HTTP 200", report)
        self.assertIn("top-level keys: head, results", report)
        self.assertIn("first 300 chars", report)
        self.assertIn("FAILED — no category file was written", report)

    def test_missing_bindings_fails_with_status_keys_and_raw_text(self):
        exit_code, _, report = self.run_script("broken")
        self.assertEqual(exit_code, 1)
        self.assertEqual(self.category_files(), [])
        self.assertIn("no results.bindings", report)
        self.assertIn("top-level keys: exception, query", report)
        self.assertIn("Unknown prefix", report)

    def test_failed_validation_writes_no_category_file(self):
        self.g2.ELEMENT_TARGET = 60                                               # below 75-85
        exit_code, _, report = self.run_script("direct")
        self.assertEqual(exit_code, 1)
        self.assertEqual(self.category_files(), [])
        self.assertIn("item count 60 is outside 75-85", report)

    def test_missing_key_item_is_traced_in_the_report(self):
        rows = self.fixtures["invention_rows"]
        for row in rows:
            if row["label"]["value"] == "Printing press":
                row["prec"] = v(8)                                        # decade only
        exit_code, fake, report = self.run_script("direct")
        self.assertEqual(exit_code, 0, report)
        self.assertIn("Status: **PASSED with warnings**", report)
        self.assertIn("| Printing press | FAIL | not in pool |", report)
        self.assertIn("Missing key item trace (live Wikidata via QLever)", report)
        self.assertIn("Printing press: Printing press (Q185091, 460 sitelinks) — P31: machine — dates: "
                      "P575 1440 (precision 8) — excluded — Date not exact to the year", report)
        self.assertTrue(any("# group2:trace" in c["query"] for c in fake.calls))

    def test_invention_tie_break_prefers_p575_and_older_year(self):
        key = self.g2.invention_rank_key
        items = [{"label": "Newer gadget", "sitelinks": 80, "prop": "P575", "value": 1990},
                 {"label": "Inception thing", "sitelinks": 80, "prop": "P571", "value": 1200},
                 {"label": "Printing press", "sitelinks": 80, "prop": "P575", "value": 1439},
                 {"label": "Famous thing", "sitelinks": 81, "prop": "P571", "value": 2000}]
        self.assertEqual([it["label"] for it in sorted(items, key=key)],
                         ["Famous thing", "Printing press", "Newer gadget", "Inception thing"])

    def test_printing_press_wins_a_tie_at_the_cut_off(self):
        # Move Printing press down so it ties with the first item below the cut-off for the
        # last slot. By name alone "Gadget ..." would win; P575 + older year must win instead.
        exit_code, _, _ = self.run_script("direct")
        self.assertEqual(exit_code, 0)
        kept = {it["id"] for it in self.category("inventions")["items"]}
        rows = self.fixtures["invention_rows"]
        links = {r["item"]["value"].rsplit("/", 1)[1]: int(r["sitelinks"]["value"]) for r in rows}
        cut = min(links[q] for q in kept)
        rival = next(r for r in rows if int(r["sitelinks"]["value"]) == cut - 1
                     and r["label"]["value"].startswith("Gadget"))
        rival_label = rival["label"]["value"]
        rival["t"] = v(rdf_time(2000))                                    # newer than 1440
        for row in rows:
            if row["label"]["value"] == "Printing press":
                row["sitelinks"] = v(cut - 1)
        self.root = Path(tempfile.mkdtemp(prefix="sixup-g2-test-"))
        exit_code, _, report = self.run_script("direct")
        self.assertEqual(exit_code, 0, report)
        labels = self.labels("inventions")
        self.assertIn("Printing press", labels)
        self.assertNotIn(rival_label, labels)

    def test_light_bulb_check_is_info_only(self):
        self.fixtures["invention_rows"] = [r for r in self.fixtures["invention_rows"]
                                           if r["label"]["value"] != "Incandescent light bulb"]
        exit_code, _, report = self.run_script("direct")
        self.assertEqual(exit_code, 0, report)
        self.assertIn("Status: **PASSED**", report)                           # no warning
        self.assertIn("| Light bulb | INFO | not in pool (below the cut-off; no warning) |", report)

    def test_height_resolution_rules(self):
        g2 = self.g2

        def st(m, quals=(), preferred=False, pit=None):
            return {"m": m, "quals": {q.casefold() for q in quals}, "preferred": preferred, "pit": pit}

        # the live 453 m anomaly: an unlabelled qualifier never counts as "unqualified"
        self.assertEqual(g2.resolve_height_m([st(381, ["architectural height"]),
                                              st(443.2, ["antenna"], preferred=True),
                                              st(453, ["Q123456789"])]), (381, "architectural"))
        self.assertEqual(g2.resolve_height_m([st(453, ["Q123456789"])])[0], None)
        self.assertEqual(g2.resolve_height_m([st(381), st(443, preferred=True)]), (443, "unqualified"))
        self.assertEqual(g2.resolve_height_m([st(540, ["antenna"])]), (540, "tip"))
        self.assertIsNone(g2.resolve_height_m([st(460), st(443, ["antenna"])])[0])
        self.assertIsNone(g2.resolve_height_m([st(93, ["including pedestal"])])[0])
        self.assertEqual(g2.height_kind({"without pedestal"}), "statue")
        self.assertEqual(g2.height_kind({"pedestal"}), "pedestal")
        self.assertEqual(g2.height_kind({"roof"}), "architectural")
        self.assertEqual(g2.height_kind(set()), "unqualified")

    def test_year_resolution_rules(self):
        g2 = self.g2

        def st(prop, year, prec=9, preferred=False):
            return {"prop": prop, "time": rdf_time(year), "precision": prec, "preferred": preferred}

        # Notre-Dame: the only opening is a reopening 861 years after the inception
        self.assertEqual(g2.resolve_built_year([st("P571", 1163), st("P1619", 2024, 11)])[:2], (1163, "P571"))
        self.assertEqual(g2.resolve_built_year([st("P571", 1163), st("P1619", 1345),
                                                st("P1619", 2024, 11, True)])[:2], (1345, "P1619"))
        self.assertEqual(g2.resolve_built_year([st("P571", 1887), st("P1619", 1889, 11)])[:2], (1889, "P1619"))
        self.assertEqual(g2.resolve_built_year([st("P571", 1163, 7), st("P1619", 2024, 11)])[0], None)
        # Vietnam War: start year of a multi-year event, not its point in time
        self.assertEqual(g2.resolve_event_year([st("P585", 1975, 11), st("P580", 1955, 11),
                                                st("P582", 1975, 11)])[:2], (1955, "P580"))
        self.assertEqual(g2.resolve_event_year([st("P585", 1989, 11), st("P580", 1988)])[:2], (1989, "P585"))

    def test_label_capitalisation(self):
        cap = self.g2.capitalize_label
        self.assertEqual(cap("penicillin"), "Penicillin")
        self.assertEqual(cap("atomic bombings of Hiroshima and Nagasaki"),
                         "Atomic bombings of Hiroshima and Nagasaki")
        self.assertEqual(cap("full-scale Russo-Ukrainian war"), "Full-scale Russo-Ukrainian war")
        for kept in ("iPhone", "eBay", "pH meter", "World Wide Web", "COVID-19", ""):
            self.assertEqual(cap(kept), kept)

    def test_class_and_name_rules(self):
        g2 = self.g2
        problem = g2.landmark_class_problem
        self.assertIsNone(problem(["skyscraper"]))
        self.assertIsNone(problem(["city gate"]))                          # a gate, not a city
        self.assertIsNone(problem(["palace", "museum"]))
        self.assertIsNotNone(problem(["city", "big city"]))
        self.assertIsNotNone(problem(["micronation", "sea fort"]))         # deny wins over the fort
        self.assertIsNotNone(problem(["international airport"]))
        self.assertIsNotNone(problem(["art museum"]))
        self.assertIsNotNone(problem([]))
        for generic in ("Olympiastadion", "Olympic Stadium", "National Stadium", "Grand Mosque"):
            self.assertTrue(g2.GENERIC_LANDMARK_NAME_RE.match(generic), generic)
        for named in ("Eiffel Tower", "Old Trafford", "Blue Mosque", "Pantheon"):
            self.assertIsNone(g2.GENERIC_LANDMARK_NAME_RE.match(named), named)
        self.assertEqual(g2.event_class_problem(["world war", "historical period"]), None)
        self.assertIsNotNone(g2.event_class_problem(["historical period"]))
        self.assertIsNotNone(g2.event_class_problem(["genocide"]))
        self.assertIsNotNone(g2.event_class_problem(["legendary war"]))

    # -- QLever query budget (30 s of query time per 60 s) -----------------------
    def test_no_global_name_search_and_one_solar_class_batch(self):
        exit_code, fake, report = self.run_script("direct")
        self.assertEqual(exit_code, 0, report)
        qlever = [c["query"] for c in fake.calls if c["host"] == "qlever.dev"]
        self.assertFalse([q for q in qlever if "landmark-names" in q or "skos:altLabel" in q])
        self.assertNotIn("same-named structures", report)
        solar_types = [q for q in qlever if "# group2:types:qlever-solar-types" in q]
        self.assertEqual(len(solar_types), 1, "one P31 batch for solar bodies")
        asked = re.findall(r"wd:(Q\d+)", solar_types[0].split("VALUES ?item", 1)[1].split("}", 1)[0])
        self.assertEqual(len(asked), 150)
        self.assertIn("Q525", asked)                                  # the Sun is a top candidate
        self.assertFalse({f"Q{72000 + i}" for i in range(200)} >= set(asked))
        self.assertIn("classified (P31, top by sitelinks): 150", report)
        self.assertEqual(self.item("solar-system-bodies", "Sun")["sub"], "Star")

    def test_generic_names_need_no_query(self):
        rx = self.g2.GENERIC_LANDMARK_NAME_RE
        for generic in ("Olympiastadion", "Olympic Stadium", "National Stadium", "City Hall",
                        "Central Station", "Grand Mosque", "The National Theatre", "Main Square"):
            self.assertTrue(rx.match(generic), generic)
        for named in ("Eiffel Tower", "Wembley Stadium", "Grand Central Terminal", "Hagia Sophia"):
            self.assertIsNone(rx.match(named), named)
        index = self.g2.NameIndex()
        index.add([{"qid": "Q1", "label": "Twin", "sitelinks": 100},
                   {"qid": "Q2", "label": "twin", "sitelinks": 60},
                   {"qid": "Q3", "label": "Solo", "sitelinks": 100},
                   {"qid": "Q4", "label": "Solo", "sitelinks": 40}])
        self.assertEqual(index.rivals({"qid": "Q1", "label": "Twin", "sitelinks": 100}), [("Q2", 60)])
        self.assertEqual(index.rivals({"qid": "Q3", "label": "Solo", "sitelinks": 100}), [])

    def _http_429(self, responses):
        """Replaces the opener: each response is (retry text or None, Retry-After or None) or 'ok'."""
        import email.message
        import io
        import urllib.error
        g2, sleeps, queue = self.g2, [], list(responses)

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
                body = (text or "Too Many Requests").encode()
                raise urllib.error.HTTPError(request.full_url, 429, "Too Many Requests", headers,
                                             io.BytesIO(body))

        g2._OPENER = Opener()
        g2.time.sleep = sleeps.append
        return sleeps

    def test_rate_limit_short_wait_is_honoured(self):
        sleeps = self._http_429([("30s of query time per 60s exceeded. Please retry in 15s", None), "ok"])
        status, body = self.g2.http_fetch("https://qlever.dev/api/wikidata?query=x", label="q")
        self.assertEqual((status, body), (200, b'{"ok": true}'))
        self.assertEqual(sleeps, [17.0])                                 # N + 2 s
        sleeps = self._http_429([(None, 20), "ok"])                      # Retry-After header
        self.assertEqual(self.g2.http_fetch("https://qlever.dev/api/wikidata?query=x")[0], 200)
        self.assertEqual(sleeps, [22.0])

    def test_rate_limit_long_wait_fails_fast(self):
        sleeps = self._http_429([("Please retry in 3600s", None), "ok"])
        with self.assertRaises(self.g2.FetchError) as ctx:
            self.g2.http_fetch("https://qlever.dev/api/wikidata?query=x", label="q")
        self.assertIn("rate limited for 3600 s", str(ctx.exception))
        self.assertEqual(sleeps, [])                                     # no waiting at all

    def test_rate_limit_keeps_the_retry_budget(self):
        sleeps = self._http_429([("Please retry in 15s", None)] * 3)
        with self.assertRaises(self.g2.FetchError):
            self.g2.http_fetch("https://qlever.dev/api/wikidata?query=x", label="q")
        self.assertEqual(sleeps, [17.0, 17.0])                           # 2 retries, then stop

    # -- Units and guards ------------------------------------------------------
    def test_year_conversion_and_display(self):
        g2 = self.g2
        self.assertEqual(g2.parse_rdf_year("-0437-01-01T00:00:00Z"), -438)
        self.assertEqual(g2.parse_rdf_year("-0043-03-15T00:00:00Z"), -44)
        self.assertEqual(g2.parse_rdf_year("0000-01-01T00:00:00Z"), -1)
        self.assertEqual(g2.parse_rdf_year("1889-03-31T00:00:00Z"), 1889)
        self.assertEqual(g2.parse_rdf_year("+1969"), 1969)
        self.assertIsNone(g2.parse_rdf_year("not a date"))
        self.assertEqual(g2.fmt_year(-438), "438 BCE")
        self.assertEqual(g2.fmt_year(1889), "1889")
        self.assertEqual(g2.fmt_km(1392684), "1,392,684 km")
        self.assertEqual(g2.fmt_km(6.3), "6.3 km")

    def test_blocked_and_unknown_hosts_are_refused(self):
        for url in ("https://en.wikipedia.org/x", "https://www.wikidata.org/x",
                    "https://query.wikidata.org/sparql", "https://example.com/"):
            with self.assertRaises(self.g2.FetchError):
                self.g2.check_host(url)
        for url in ("https://qlever.dev/api/wikidata", self.g2.PUBCHEM_URL, "https://gitlab.com/x"):
            self.g2.check_host(url)

    def test_workflow_offers_group2(self):
        text = WORKFLOW.read_text(encoding="utf-8")
        self.assertRegex(text, r"(?m)^\s*- group2\s*$")
        self.assertIn('group2) script="scripts/fetch_group2_history_science.py"', text)
        self.assertIn('report=data/reports/${GROUP}-report.md', text)
        self.assertIn("GITHUB_STEP_SUMMARY", text)
        self.assertIn("data/categories/*.json data/reports/*.md", text)


if __name__ == "__main__":
    unittest.main()
