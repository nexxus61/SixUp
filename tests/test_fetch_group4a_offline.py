"""Offline tests for scripts/fetch_group4a_world.py (standard library only, no network).

Every HTTP call is replaced by a fake that imitates QLever and GitLab (REST
Countries). The synthetic data contains the traps the script must catch:
dissolved companies, clubs and universities (P576), newspapers, government bodies
and sports clubs typed as businesses, faculties and university systems, national,
women's, youth and reserve teams, names with a four-digit year, conflicting or
coarse dates, monarchs, dictators, religious and fictional figures, same-named
rivals, @mul-only labels, items found only through the newer index classes,
normal-rank re-founding years beside a preferred one, bot-inflated sitelinks
(few statements), polymaths and historical states.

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
SCRIPT = REPO / "scripts" / "fetch_group4a_world.py"
WORKFLOW = REPO / ".github" / "workflows" / "build-data.yml"
INVERSE = "^schema:about/wikibase:sitelinks"
WD = "http://www.wikidata.org/entity/"
NORMAL = "http://wikiba.se/ontology#NormalRank"
PREFERRED = "http://wikiba.se/ontology#PreferredRank"
DEPRECATED = "http://wikiba.se/ontology#DeprecatedRank"

MARKERS = {"companies-founded": "companies", "universities-founded": "universities",
           "football-clubs-founded": "clubs", "famous-people-born": "people"}
CATEGORY_IDS = list(MARKERS)
YEAR_PROP = {"companies": "P571", "universities": "P571", "clubs": "P571", "people": "P569"}
EXPECTED_COUNTS = {"companies-founded": (110, 130), "universities-founded": (100, 130),
                   "football-clubs-founded": (100, 130), "famous-people-born": (120, 130)}
USA, UK = ("United States of America", "USA"), ("United Kingdom", "GBR")


def load_module():
    spec = importlib.util.spec_from_file_location("fetch_group4a_world", SCRIPT)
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
    rnd = random.Random(4)
    fx: dict = {m: {} for m in MARKERS.values()}

    def ent(marker, qid, label, sl, year=None, *, prec=11, years=None, labels=None, ended=False,
            p31=None, countries=(USA,), industries=(), occupations=(), positions=(), births=(),
            cls=None, statements=200):
        """years: [(year, precision, rank)] overrides the single `year`; cls: stage-1 index class."""
        if years is None:
            years = [(year, prec, NORMAL)] if year is not None else []
        default_p31 = {"companies": "business", "universities": "university",
                       "clubs": "association football club", "people": "human"}[marker]
        default_cls = {"companies": "Q4830453", "universities": "Q3918", "clubs": "Q476028", "people": "Q5"}
        fx[marker][qid] = {"labels": labels or [(label, "en")], "sl": sl, "years": years, "ended": ended,
                           "cls": cls or default_cls[marker], "statements": statements,
                           "P31": list(p31 or (default_p31,)), "countries": list(countries),
                           "P452": list(industries), "P106": list(occupations), "P39": list(positions),
                           "births": list(births)}

    # -- Companies ----------------------------------------------------------------
    c = "companies"
    ent(c, "Q312", "Apple Inc.", 400, 1976, labels=[("Apple", "mul"), ("Apple Inc.", "en")],
        industries=("consumer electronics", "software industry"))
    ent(c, "Q2283", "Microsoft", 395, 1975, industries=("software industry", "industrial"))   # Tech first
    ent(c, "Q8093", "Nintendo", 390, years=[(1889, 11, PREFERRED), (1933, 11, NORMAL), (1947, 11, NORMAL)],
        industries=("video game industry",), countries=(("Japan", "JPN"),))           # preferred wins
    ent(c, "Q53268", "Toyota", 385, 1937, industries=("automotive industry",), countries=(("Japan", "JPN"),))
    ent(c, "Q3295867", "The Coca-Cola Company", 380, years=[(1892, 11, PREFERRED), (1886, 11, NORMAL)],
        industries=("beverage industry", "food industry"))
    ent(c, "Q54078", "IKEA", 375, 1943, industries=("retail", "furniture"), countries=(("Sweden", "SWE"),),
        cls="Q161726", p31=("multinational corporation",))                  # only the newer classes
    ent(c, "Q1063455", "The Lego Group", 370, 1932, industries=("toy industry",),
        countries=(("Denmark", "DNK"),), cls="Q167037", p31=("corporation",))
    ent(c, "Q41187", "Sony", 365, 1946, industries=("consumer electronics", "video game industry"),
        countries=(("Japan", "JPN"),))
    ent(c, "Q20718", "Samsung", 360, 1938, industries=("conglomerate", "electronics"),
        countries=(("South Korea", "KOR"),), cls="Q778575", p31=("conglomerate",))
    ent(c, "Q483915", "Nike, Inc.", 355, 1964, industries=("sportswear", "footwear"))
    ent(c, "Q212405", "Procter & Gamble", 354, 1837,
        industries=("pharmaceutical industry", "personal care", "consumer goods"))
    ent(c, "Q81230", "Siemens", 353, 1847, countries=(("Germany", "DEU"),),
        industries=("telecommunication", "industrial", "conglomerate"))
    ent(c, "Q44294", "Ford Motor Company", 352, 1903, industries=("automotive industry",))
    ent(c, "Q328840", "Visa Inc.", 351, 1958, industries=("financial services",))
    ent(c, "Q20800404", "Alphabet Inc.", 350, 2015, p31=("public company", "conglomerate"),
        industries=("internet", "conglomerate"))
    ent(c, "Q58024", "eBay", 349, 1995, p31=("public company", "website"), industries=("e-commerce",))
    ent(c, "Q1359568", "Alibaba Group", 348, 1999, p31=("multinational corporation", "website"),
        cls="Q161726", industries=("e-commerce",), countries=(("China", "CHN"),))
    ent(c, "Q4000022", "Test Tech Portal", 352, 1998, p31=("technology company", "website"),
        industries=("internet",))                                            # tech company: stays
    # traps
    ent(c, "Q4000001", "Lehman Brothers", 350, 1850, ended=True, industries=("financial services",))
    ent(c, "Q4000002", "Enron", 349, 1985, ended=True, industries=("energy industry",))
    ent(c, "Q4000003", "Pan Am", 348, 1927, ended=True, industries=("airline",))
    ent(c, "Q4000004", "The New York Times", 347, 1851, p31=("business", "newspaper"))
    ent(c, "Q4000005", "BBC", 346, 1922, p31=("business", "public broadcaster"), countries=(UK,))
    ent(c, "Q4000006", "Test Federal Agency", 345, 1950, p31=("enterprise", "government agency"))
    ent(c, "Q4000007", "Test College Corp", 344, 1950, p31=("business", "private college"))
    ent(c, "Q4000008", "Test Party", 343, 1950, p31=("business", "political party"))
    ent(c, "Q4000009", "Test Football Business", 342, 1950, p31=("business", "football club"))
    ent(c, "Q4000010", "Conflict Co", 341, years=[(1900, 11, NORMAL), (1905, 11, NORMAL)])
    ent(c, "Q4000011", "Near Co", 340, years=[(1902, 11, NORMAL), (1900, 11, NORMAL)],
        industries=("chemical industry",))
    ent(c, "Q4000012", "Coarse Co", 339, 1900, prec=8)
    ent(c, "Q4000013", "Late Co", 338, 2023)
    ent(c, "Q4000014", "Old Guild", 337, 1650)
    ent(c, "Q4000015", "Acme Holdings (disambiguation)", 336, 1950)
    ent(c, "Q4000016", "Company 1886", 335, 1886)
    ent(c, "Q4000017", "Mercury", 334, 1920)
    ent(c, "Q4000018", "Mercury", 300, 1960)                                  # same name, >= 40 %
    ent(c, "Q4000019", "Nowhere Co", 333, 1950, countries=())                # neither sector nor country
    ent(c, "Q4000020", "Plain Country Co", 332, 1955)                        # no sector: country only
    ent(c, "Q4000021", "Deprecated Year Co", 331,
        years=[(1801, 11, DEPRECATED), (1950, 11, NORMAL)], industries=("bank",))
    ent(c, "Q37312", "IMDb", 330, 1990, p31=("business", "online database", "website"))
    ent(c, "Q4000024", "Test Wiki Co", 328, 2001, p31=("public company", "wiki"))
    ent(c, "Q4000025", "Film Index Inc", 327, 1999, p31=("public company", "film database"))
    ent(c, "Q4000026", "Plain Website", 326, 2004, p31=("business", "website"))
    ent(c, "Q4000023", "Preferred Conflict Co", 329,
        years=[(1900, 11, PREFERRED), (1910, 11, PREFERRED)])                 # preferred years disagree
    sectors = ("software industry", "automotive industry", "retail", "bank", "", "food industry")
    places = (USA, UK, ("Japan", "JPN"), ("Germany", "DEU"), ("France", "FRA"))
    for i in range(220):
        ent(c, f"Q{4100000 + i}", f"Company {code(i)}", 299 - i, rnd.randint(1750, 2015),
            industries=(sectors[i % 6],) if sectors[i % 6] else (), countries=(places[i % 5],))

    # -- Universities --------------------------------------------------------------
    u = "universities"
    ent(u, "Q34433", "University of Oxford", 400, 1096, countries=(UK,))
    ent(u, "Q131262", "University of Bologna", 395, 1088, countries=(("Italy", "ITA"),))
    ent(u, "Q13371", "Harvard University", 390, 1636, p31=("private university",))
    ent(u, "Q49108", "Massachusetts Institute of Technology", 385, 1861,
        p31=("private university", "institute of technology"))
    ent(u, "Q41506", "Stanford University", 380, 1885, p31=("private university",))
    ent(u, "Q7842", "University of Tokyo", 375, 1877, p31=("national university",), cls="Q62078547",
        labels=[("University of Tokyo", "mul")], countries=(("Japan", "JPN"),))          # @mul only
    ent(u, "Q2050221", "Sorbonne University", 370, 2018, countries=(("France", "FRA"),),
        cls="Q15936437", p31=("research university",))
    ent(u, "Q193727", "Johns Hopkins University", 369, 1876,
        p31=("private university", "research institute"))                  # university + institute
    ent(u, "Q214341", "University of Amsterdam", 368, 1632, p31=("public university", "research institute"),
        countries=(("Netherlands", "NLD"),))
    ent(u, "Q309350", "Northwestern University", 367, 1851, cls="Q23002054",
        p31=("private research university", "research institute"))
    ent(u, "Q35794", "University of Cambridge", 366, 1209, countries=(UK,))
    ent(u, "Q165980", "University of Vienna", 364, 1365, countries=(("Austria", "AUT"),))
    ent(u, "Q5000009", "Baku Test University", 363, 1919,
        countries=(("Azerbaijan", "AZE"), ("Soviet Union", "")))        # present-day country only
    # traps
    ent(u, "Q209842", "University of Paris", 365, 1150, ended=True, countries=(("France", "FRA"),))
    ent(u, "Q49121", "Harvard Medical School", 360, 1782, p31=("university", "medical school"))
    ent(u, "Q5000001", "Faculty of Law, University of Test", 355, 1900)
    ent(u, "Q5000002", "University of Testifornia", 354, 1869, p31=("public university system",))
    ent(u, "Q5000003", "Old Test Academy", 353, 859)
    ent(u, "Q5000004", "Conflict University", 352, years=[(1450, 11, NORMAL), (1460, 11, NORMAL)])
    ent(u, "Q5000005", "Countryless University", 351, 1950, countries=())
    ent(u, "Q5000006", "Coarse University", 350, 1300, prec=7)
    ent(u, "Q5000007", "Pure Test Institute", 349, 1950, p31=("research institute",))
    ent(u, "Q5000008", "Refounded Test University", 348,
        years=[(1425, 11, PREFERRED), (1834, 11, NORMAL)])                    # preferred founding wins
    places = (USA, UK, ("Germany", "DEU"), ("Italy", "ITA"), ("Spain", "ESP"))
    for i in range(210):
        ent(u, f"Q{5100000 + i}", f"University {code(i)}", 299 - i, rnd.randint(1100, 2015),
            countries=(places[i % 5],))

    # -- Football clubs -------------------------------------------------------------
    f = "clubs"
    spain, germany = (("Spain", "ESP"),), (("Germany", "DEU"),)
    ent(f, "Q8682", "Real Madrid Club de Fútbol", 400, 1902, countries=spain, cls="Q15944511",
        p31=("association football team",))                                  # only the newer classes
    ent(f, "Q7156", "FC Barcelona", 395, 1899, countries=spain, cls="Q103229495",
        p31=("men's association football team",))
    ent(f, "Q18656", "Manchester United F.C.", 390, 1878, countries=(UK,))
    ent(f, "Q1130849", "Liverpool F.C.", 385, 1892, countries=(UK,))
    ent(f, "Q15789", "FC Bayern Munich", 380, 1900, countries=germany)
    ent(f, "Q1543", "AC Milan", 375, 1899, countries=(("Italy", "ITA"),))
    ent(f, "Q1422", "Juventus FC", 370, 1897, countries=(("Italy", "ITA"),))
    ent(f, "Q2626", "Galatasaray S.K.", 365, 1905, countries=(("Turkey", "TUR"),))
    ent(f, "Q170703", "Club Atlético Boca Juniors", 360, 1905, countries=(("Argentina", "ARG"),),
        cls="Q15944511", p31=("association football team",))
    ent(f, "Q32494", "FC Schalke 04", 355, 1904, countries=germany)             # two digits: stays
    ent(f, "Q2641", "SSC Napoli", 354, years=[(1926, 11, PREFERRED), (1904, 11, NORMAL)],
        countries=(("Italy", "ITA"),))
    ent(f, "Q6000020", "Sevilla FC", 353, years=[(1890, 11, PREFERRED), (1905, 11, NORMAL)], countries=spain)
    ent(f, "Q10333", "Valencia CF", 352, 1919, countries=spain)
    ent(f, "Q6000021", "Hamburger SV", 351, 1887, countries=germany)
    ent(f, "Q6000022", "Torino FC", 351, years=[(1906, 11, NORMAL), (2005, 11, PREFERRED)],
        countries=(("Italy", "ITA"),))                                     # re-founded after bankruptcy
    # traps
    ent(f, "Q7139", "TSV 1860 Munich", 350, 1860, countries=germany)
    ent(f, "Q8247", "TSG 1899 Hoffenheim", 349, 1899, countries=germany)
    ent(f, "Q83459", "Brazil national football team", 348, 1914,
        p31=("national association football team",), countries=(("Brazil", "BRA"),))
    ent(f, "Q6000001", "FC Barcelona Femení", 347, 1988, countries=spain)
    ent(f, "Q6000002", "Bayern Munich II", 346, 1900, countries=germany)
    ent(f, "Q6000003", "Real Testilla", 345, 1930, p31=("association football club", "reserve team"),
        countries=spain)
    ent(f, "Q6000004", "Dissolved Test FC", 344, 1900, ended=True)
    ent(f, "Q6000005", "Ancient Test FC", 343, 1840)
    ent(f, "Q6000006", "Conflict Test FC", 342, years=[(1900, 11, NORMAL), (1903, 11, NORMAL)])
    ent(f, "Q6000007", "Racing Club", 341, 1903, countries=(("Argentina", "ARG"),))
    ent(f, "Q6000008", "Racing Club", 330, 1910, countries=(("France", "FRA"),))
    ent(f, "Q6000009", "Galaxy United (disambiguation)", 329, 1950)
    ent(f, "Q6000010", "Test Juniors U19", 328, 1990, countries=(("Argentina", "ARG"),))   # youth: U19
    lithuania = (("Lithuania", "LTU"),)
    for n, (qid, name, year, st) in enumerate([("Q6000011", "DFK Dainava", 2016, 31),
                                                ("Q6000012", "FK Panevėžys", 2015, 40),
                                                ("Q6000013", "FC Džiugas", 2014, 28),
                                                ("Q6000014", "FK Riteriai", 2005, 54)]):
        ent(f, qid, name, 398 - n, year, countries=lithuania, statements=st)   # bot-inflated sitelinks
    ent(f, "Q6000015", "Edge Statements FC", 327, 1920, statements=55)       # exactly at the floor
    places = ((("Spain", "ESP")), UK, (("Italy", "ITA")), (("Germany", "DEU")), (("France", "FRA")))
    for i in range(215):
        ent(f, f"Q{6100000 + i}", f"Club {code(i)}", 299 - i, rnd.randint(1855, 2015),
            countries=(places[i % 5],))

    # -- People ---------------------------------------------------------------------
    p = "people"
    ent(p, "Q762", "Leonardo da Vinci", 400, 1452, countries=(("Republic of Florence", ""),),
        births=(("Italy", "ITA"),),
        occupations=("painter", "engineer", "inventor", "sculptor", "architect", "composer", "anatomist"))
    ent(p, "Q937", "Albert Einstein", 399, 1879,
        countries=(("German Empire", ""), ("Weimar Republic", ""), ("Switzerland", "CHE"), USA),
        births=(("Germany", "DEU"),),
        occupations=("theoretical physicist", "physicist", "philosopher of science", "university teacher"))
    ent(p, "Q935", "Isaac Newton", 398, years=[(1643, 11, PREFERRED), (1642, 11, NORMAL)],
        countries=(("Kingdom of England", ""),), births=(UK,),
        occupations=("physicist", "mathematician", "astronomer", "philosopher", "natural philosopher",
                     "theologian", "politician"))
    ent(p, "Q692", "William Shakespeare", 397, 1564, countries=(("Kingdom of England", ""),),
        births=(UK,), occupations=("playwright", "poet", "actor"))
    ent(p, "Q7186", "Marie Curie", 396, 1867, countries=(("Poland", "POL"), ("France", "FRA")),
        births=(("Poland", "POL"),), occupations=("physicist", "chemist"))
    ent(p, "Q254", "Wolfgang Amadeus Mozart", 395, 1756,
        countries=(("Archbishopric of Salzburg", ""),), births=(("Austria", "AUT"),),
        occupations=("composer", "pianist", "violinist"))
    ent(p, "Q9036", "Nikola Tesla", 394, 1856, countries=(("Austria-Hungary", ""), USA),
        births=(("Croatia", "HRV"),), occupations=("inventor", "electrical engineer", "physicist"))
    ent(p, "Q615", "Lionel Messi", 393, 1987, countries=(("Argentina", "ARG"), ("Spain", "ESP")),
        births=(("Argentina", "ARG"),), occupations=("association football player",))
    ent(p, "Q619", "Nicolaus Copernicus", 392, 1473, countries=(("Kingdom of Poland", ""),),
        births=(("Poland", "POL"),),
        occupations=("painter", "astronomer", "mathematician", "physician", "economist", "translator"))
    ent(p, "Q9312", "Immanuel Kant", 391, 1724, countries=(("Kingdom of Prussia", ""),),
        births=(("Russia", "RUS"),),
        occupations=("philosopher", "physicist", "mathematician", "anthropologist", "university teacher"))
    ent(p, "Q7251", "Alan Turing", 390, 1912, countries=(UK,), births=(UK,),
        occupations=("computer scientist", "mathematician", "cryptographer", "philosopher", "logician"))
    ent(p, "Q1399", "Niccolò Machiavelli", 389, 1469, countries=(("Republic of Florence", ""),),
        occupations=("philosopher", "playwright", "historian", "diplomat", "politician"))
    ent(p, "Q535", "Victor Hugo", 388, 1802, countries=(("France", "FRA"),),
        occupations=("poet", "novelist", "playwright", "politician"),
        positions=("president of the Société des gens de lettres", "member of the French Senate"))
    ent(p, "Q7327", "Yuri Gagarin", 387, 1934, countries=(("Soviet Union", ""),), births=(("Russia", "RUS"),),
        occupations=("cosmonaut", "military officer", "politician"))
    # traps
    ent(p, "Q352", "Adolf Hitler", 386, 1889, countries=(("Germany", "DEU"),),
        occupations=("politician", "painter", "soldier", "writer"), positions=("Führer", "Chancellor of Germany"))
    ent(p, "Q855", "Joseph Stalin", 385, 1878, occupations=("politician", "revolutionary", "poet"),
        positions=("General Secretary of the Communist Party of the Soviet Union",))
    ent(p, "Q517", "Napoleon", 384, 1769, countries=(("France", "FRA"),),
        occupations=("military officer", "politician", "monarch"))
    ent(p, "Q302", "Jesus", 383, -4, occupations=("preacher", "prophet"))
    ent(p, "Q9458", "Muhammad", 382, 570, occupations=("prophet", "merchant"))
    ent(p, "Q9682", "Elizabeth II", 381, 1926, occupations=("monarch",))
    ent(p, "Q4653", "Sherlock Holmes", 380, 1854, p31=("human", "fictional human"),
        occupations=("detective",))
    ent(p, "Q7000001", "Winston Testchill", 379, 1874, countries=(UK,),
        occupations=("politician", "writer", "painter", "historian"),
        positions=("Prime Minister of the United Kingdom",))
    ent(p, "Q7000013", "President Testperson", 378, 1900, countries=(("France", "FRA"),),
        occupations=("lawyer", "writer", "historian"), positions=("President of France",))
    ent(p, "Q7000002", "Test Priest", 377, 1500, occupations=("Catholic priest", "mathematician"))
    ent(p, "Q7000003", "Politician Painter", 376, 1800, occupations=("politician", "diplomat", "painter"))
    ent(p, "Q7000004", "Unknown Occupation", 375, 1800, occupations=("nobleman",))
    ent(p, "Q7000005", "Conflict Person", 374, years=[(1900, 11, NORMAL), (1902, 11, NORMAL)],
        occupations=("painter",))
    ent(p, "Q7000006", "Julian Person", 373, years=[(1701, 11, NORMAL), (1700, 11, NORMAL)],
        occupations=("composer",), countries=(("Germany", "DEU"),))
    ent(p, "Q7000007", "Young Person", 372, 2001, occupations=("singer",))
    ent(p, "Q7000008", "Medieval Person", 371, 1300, occupations=("poet",))
    ent(p, "Q7000009", "Michael Jordan", 370, 1963, occupations=("basketball player",))
    ent(p, "Q7000010", "Michael Jordan", 250, 1956, occupations=("computer scientist",))
    ent(p, "Q7000011", "Saint Testus", 369, 1500, occupations=("monk",))
    ent(p, "Q7000012", "Royal Society Person", 368, 1700, countries=(UK,),
        occupations=("physicist",), positions=("President of the Royal Society",))  # not a head of state
    ent(p, "Q4617", "Corbin Bleu", 367, 1989, occupations=("actor", "singer", "dancer"),
        statements=120)                                  # documented exception despite many statements
    ent(p, "Q7000014", "Low Statement Person", 366, 1950, occupations=("painter",), statements=40)
    ent(p, "Q26876", "Taylor Swift", 365, 1989, occupations=("singer", "composer", "actor", "guitarist"))
    ent(p, "Q905", "Franz Kafka", 364, 1883, countries=(("Austria-Hungary", ""), ("Czechoslovakia", "")),
        births=(("Czechia", "CZE"),), occupations=("novelist", "writer", "poet", "lawyer"))
    ent(p, "Q9358", "Friedrich Nietzsche", 363, 1844, countries=(("Germany", "DEU"),),
        occupations=("philosopher", "poet", "composer", "philologist"))
    ent(p, "Q9191", "René Descartes", 362, 1596, countries=(("France", "FRA"),),
        occupations=("mathematician", "physicist", "philosopher", "writer"))
    ent(p, "Q9047", "Gottfried Wilhelm Leibniz", 361, 1646, countries=(("Germany", "DEU"),),
        occupations=("mathematician", "physicist", "philosopher", "diplomat"))
    ent(p, "Q34670", "Albert Camus", 359, 1913, countries=(("France", "FRA"),),
        occupations=("association football player", "philosopher", "novelist", "playwright", "journalist"))
    ent(p, "Q7000016", "Writer Footballer", 358, 1960, countries=(("Brazil", "BRA"),),
        occupations=("association football player", "writer"))           # plain writer: sport stays
    ent(p, "Q7000015", "Unlisted Natural Philosopher", 360, 1700, countries=(UK,),
        occupations=("philosopher", "physicist"))                          # not in the override list
    jobs = ("physicist", "composer", "association football player", "painter", "novelist")
    places = (USA, UK, ("France", "FRA"), ("Germany", "DEU"), ("Italy", "ITA"))
    for i in range(400):
        ent(p, f"Q{7100000 + i}", f"Person {code(i)}", 299 - (i // 2), rnd.randint(1400, 1995),
            occupations=(jobs[i % 5],), countries=(places[i % 5],))

    fx["rest"] = [{"cca3": iso, "name": {"common": name}} for iso, name in
                  [("USA", "United States"), ("GBR", "United Kingdom"), ("JPN", "Japan"), ("SWE", "Sweden"),
                   ("DNK", "Denmark"), ("KOR", "South Korea"), ("DEU", "Germany"), ("FRA", "France"),
                   ("ITA", "Italy"), ("ESP", "Spain"), ("TUR", "Turkey"), ("ARG", "Argentina"),
                   ("BRA", "Brazil"), ("POL", "Poland"), ("AUT", "Austria"), ("CHE", "Switzerland"),
                   ("HRV", "Croatia"), ("NLD", "Netherlands"), ("LTU", "Lithuania"), ("RUS", "Russia"),
                   ("AZE", "Azerbaijan"), ("CZE", "Czechia"), ("CHN", "China")]] + [
                  {"cca3": f"X{code(i)[:2].upper()}", "name": {"common": f"Filler {i}"}} for i in range(160)]
    return fx


class FakeNetwork:
    """Imitates QLever and GitLab. qlever_mode: direct / inverse / none / broken;
    statements=False answers the statement-count queries with no rows."""

    def __init__(self, module, fixtures: dict, qlever_mode: str, statements: bool = True):
        self.g4, self.fx, self.mode, self.with_statements = module, fixtures, qlever_mode, statements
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
        m = re.search(r"# group4a:(companies|universities|clubs|people)-([a-z0-9-]+)\n", query)
        if not m:
            raise AssertionError("unexpected query: " + query[:200])
        marker, tag = m.group(1), m.group(2)
        data = self.fx[marker]
        call["marker"], call["tag"] = marker, tag
        vm = re.search(r"VALUES \?item \{([^}]*)\}", query)
        values = re.findall(r"wd:(Q\d+)", vm.group(1)) if vm else []
        call["values"] = values
        if tag == "index":                  # only the asked classes; one row per label; companies twice
            supported = (self.mode == "inverse") == (INVERSE in query)
            classes = set(re.findall(r"wd:(Q\d+)", query))
            repeat = 2 if marker == "companies" else 1
            rows = [{"item": iri(q), "sl": v(e["sl"]), "label": lv(text, lang)}
                    for q, e in data.items() if e["cls"] in classes
                    for text, lang in e["labels"] for _ in range(repeat)]
            return 200, self._sparql(rows if supported else [])
        if tag == YEAR_PROP[marker].lower():                 # SPARQL filter: precision >= 9, not deprecated
            rows = [{"item": iri(q), "st": v(f"{q}-y{n}"), "t": v(f"{y:+05d}-06-01T00:00:00Z"),
                     "prec": v(prec), "rank": v(rank)}
                    for q in values for n, (y, prec, rank) in enumerate(data[q]["years"])
                    if prec >= 9 and rank != DEPRECATED]
            return 200, self._sparql(rows)
        if tag == "statements":
            rows = [{"item": iri(q), "stmts": v(data[q]["statements"])} for q in values]
            return 200, self._sparql(rows if self.with_statements else [])
        if tag == "trace":
            rows = []
            for q in values:
                e = data.get(q)
                if e:
                    rows += [{"item": iri(q), "label": lv(e["labels"][0][0]), "sl": v(e["sl"]),
                              "cls": iri("Q9"), "clsLabel": lv(t)} for t in e["P31"]]
            return 200, self._sparql(rows)
        if tag == "p576":
            return 200, self._sparql([{"item": iri(q), "end": v("2008-01-01T00:00:00Z")}
                                      for q in values if data[q]["ended"]])
        if tag in ("p31", "p452", "p106", "p39"):
            rows = [{"item": iri(q), "val": iri(f"Q9{zlib.crc32(t.encode()) % 99999}"), "valLabel": lv(t)}
                    for q in values for t in data[q][tag.upper()]]
            return 200, self._sparql(rows)
        if tag in ("p17", "p27", "p19-p17"):
            field = "births" if tag == "p19-p17" else "countries"
            rows = []
            for q in values:
                for name, iso in data[q][field]:
                    row = {"item": iri(q), "val": iri(f"Q8{zlib.crc32(name.encode()) % 99999}"), "valLabel": lv(name)}
                    if iso:
                        row["iso"] = v(iso)
                    rows.append(row)
            return 200, self._sparql(rows)
        raise AssertionError("unexpected query: " + query[:200])


class Group4AOfflineTests(unittest.TestCase):
    def setUp(self):
        self.g4 = load_module()
        self.fixtures = build_fixtures()
        self.root = Path(tempfile.mkdtemp(prefix="sixup-g4a-test-"))

    def tearDown(self):
        shutil.rmtree(self.root, ignore_errors=True)

    def run_script(self, mode: str = "direct", statements: bool = True) -> tuple[int, FakeNetwork, str]:
        fake = FakeNetwork(self.g4, self.fixtures, mode, statements)
        self.g4.http_fetch = fake
        exit_code = self.g4.main(["--root", str(self.root)])
        report = (self.root / "data" / "reports" / "group4a-report.md").read_text(encoding="utf-8")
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

    def assertItem(self, cid, label, value, sub):
        it = self.item(cid, label)
        self.assertEqual((it["value"], it["display"], it["sub"]), (value, str(value), sub), label)
        self.assertEqual(it["sourceRef"], f"Wikidata {it['id']} {'P569' if cid.startswith('famous') else 'P571'}")

    # -- QLever architecture ---------------------------------------------------------
    def test_stage_one_indexes_are_light(self):
        fake, _ = self.ok_run()
        for cid, marker in MARKERS.items():
            index = [c for c in fake.calls if c.get("marker") == marker and c.get("tag") == "index"]
            self.assertEqual(len(index), 1, marker)                         # direct path is enough
            q = index[0]["query"]
            for banned in ("P571", "P569", "P576", "P17", "P27", "GROUP BY", "UNION", "VALUES ?item",
                           "timeValue", "OPTIONAL", "wikibase:statements"):
                self.assertNotIn(banned, q, (marker, banned))
            self.assertIn("wikibase:sitelinks ?sl", q)
            self.assertNotIn(INVERSE, q)
            self.assertIn('FILTER(LANG(?label) IN ("en", "mul"))', q)
            self.assertIn(f"FILTER(?sl >= {self.g4.CATEGORIES[cid]['minSitelinks']})", q)
        people = next(c["query"] for c in fake.calls if c.get("tag") == "index" and c["marker"] == "people")
        self.assertIn("?item wdt:P31 wd:Q5 .", people)
        self.assertIn("FILTER(?sl >= 110)", people)
        expected = {"companies": ("Q161726", "Q778575", "Q167037"),
                    "universities": ("Q15936437", "Q23002054", "Q62078547"),
                    "clubs": ("Q476028", "Q15944511", "Q103229495")}
        for marker, classes in expected.items():
            q = next(c["query"] for c in fake.calls if c.get("tag") == "index" and c["marker"] == marker)
            for cls in classes:
                self.assertIn(f"wd:{cls}", q, marker)
        companies = next(c["query"] for c in fake.calls if c.get("tag") == "index" and c["marker"] == "companies")
        for cls in ("Q2079981", "Q431289"):
            self.assertNotIn(cls, companies)

    def test_no_values_query_uses_union(self):
        fake, _ = self.ok_run()
        values_calls = [c for c in fake.calls if "VALUES ?item" in c["query"]]
        self.assertGreaterEqual(len(values_calls), 30)
        self.assertTrue(any(c.get("tag") == "statements" for c in values_calls))
        for call in values_calls:
            body = call["query"].split("# group4a:", 1)[1]
            self.assertNotIn("UNION", body, body[:40])
            self.assertEqual(len(re.findall(r"\?item (p|wdt|wikibase):", body)), 1, body[:40])  # one chain
            self.assertLessEqual(len(call["values"]), 120, body[:40])
        builders = (self.g4.year_query("x", "P571", "VALUES ?item { wd:Q1 }"),
                    self.g4.exists_query("x", "P576", "VALUES ?item { wd:Q1 }"),
                    self.g4.label_query("x", "P106", "VALUES ?item { wd:Q1 }"),
                    self.g4.country_query("x", "p19-p17", "wdt:P19/wdt:P17", "VALUES ?item { wd:Q1 }"),
                    self.g4.statements_query("x", "VALUES ?item { wd:Q1 }"),
                    self.g4.trace_query("x", "VALUES ?item { wd:Q1 }"))
        for query in builders:
            self.assertNotIn("UNION", query)
        self.assertIn("FILTER(?prec >= 9 && ?rank != wikibase:DeprecatedRank)", builders[0])

    def test_stage_two_only_for_top_candidates(self):
        fake, report = self.ok_run()
        for cid, marker in MARKERS.items():
            prop = YEAR_PROP[marker].lower()
            year_calls = [c for c in fake.calls if c.get("marker") == marker and c.get("tag") == prop]
            limit = 360 if marker == "people" else 200
            self.assertEqual([len(c["values"]) for c in year_calls],
                             [120, 120, 120] if marker == "people" else [120, 80], marker)
            asked = {q for c in year_calls for q in c["values"]}
            self.assertEqual(len(asked), limit, marker)
            lowest = min(self.fixtures[marker], key=lambda q: self.fixtures[marker][q]["sl"])
            self.assertNotIn(lowest, asked, marker)                          # never asked
            others = [c for c in fake.calls if c.get("marker") == marker and c.get("tag") not in ("index", prop)]
            self.assertTrue(others)
            for c in others:                                                 # only dated candidates
                self.assertLessEqual(set(c["values"]), asked, (marker, c["tag"]))
            self.assertIn(f"stage 2 asked for the top {limit} only (limit {limit})", report)
        clubs = {q for c in fake.calls if c.get("marker") == "clubs" for q in c["values"]}
        for qid in ("Q7139", "Q8247", "Q6000001", "Q6000002", "Q6000009", "Q6000007", "Q6000008"):
            self.assertNotIn(qid, clubs)                                     # decided in stage 1
        tags = {(c["marker"], c["tag"]) for c in fake.calls if c.get("marker")}
        self.assertIn(("companies", "p452"), tags)
        self.assertIn(("people", "p106"), tags)
        self.assertIn(("people", "p39"), tags)
        self.assertIn(("people", "p19-p17"), tags)
        self.assertNotIn(("people", "p576"), tags)
        self.assertIn(("clubs", "statements"), tags)
        self.assertIn(("people", "statements"), tags)
        self.assertNotIn(("companies", "statements"), tags)
        self.assertNotIn(("universities", "statements"), tags)
        self.assertFalse([t for t in tags if t[1] == "trace"])               # nothing missing: no trace

    def test_outputs_match_spec_and_have_no_null_or_broken_values(self):
        _, report = self.ok_run()
        self.assertEqual(sorted(p.stem for p in self.category_files()), sorted(CATEGORY_IDS))
        for cid in CATEGORY_IDS:
            data = self.category(cid)
            lo, hi = EXPECTED_COUNTS[cid]
            self.assertTrue(lo <= data["itemCount"] <= hi, (cid, data["itemCount"]))
            self.assertEqual(data["drawRules"], {"allowEqual": False, "minGapAbs": 1}, cid)
            self.assertEqual(data["normalSort"], "asc", cid)
            self.assertEqual(data["directions"], {"asc": "Oldest → Newest", "desc": "Newest → Oldest"})
            self.assertEqual(data["group"], "group4a")
            self.assertEqual(self.g4.validate_category(data), [], cid)
            self.assertTrue(data["sources"] and all(s["sha256"] for s in data["sources"]))
            self.assertTrue(any("REST Countries" in s["name"] for s in data["sources"]))
            for it in data["items"]:
                self.assertIsInstance(it["value"], int)
                self.assertEqual(it["display"], str(it["value"]))
                self.assertNotIn("(", it["label"])
                self.assertIsNone(re.search(r"\d", it["sub"]), it["sub"])
                self.assertIsNone(re.search(r"\b(1\d{3}|20\d\d)\b", it["label"]), it["label"])
        self.assertEqual(self.category("companies-founded")["title"], "Famous Companies: Year Founded")
        self.assertEqual(self.category("famous-people-born")["title"], "Famous People: Birth Year")
        self.assertEqual(report.count("Null/broken record test: PASS — 0 null or broken records"), 4)
        for heading in ("Key item check", "Must-be-excluded check", "Lowest 3", "Highest 3",
                        "Random 6 samples", "Excluded during verification", "Raw source digests",
                        "sourceNote:", "drawRules:"):
            self.assertIn(heading, report)
        self.assertNotIn("| FAIL", report)

    # -- Categories ------------------------------------------------------------------
    def test_companies_founded(self):
        _, report = self.ok_run()
        cid = "companies-founded"
        self.assertItem(cid, "Apple Inc.", 1976, "Tech · USA")                  # en label beats mul
        self.assertItem(cid, "Nintendo", 1889, "Video games · Japan")           # preferred P571 wins
        self.assertItem(cid, "Samsung", 1938, "Tech · South Korea")             # Tech before Conglomerate
        self.assertItem(cid, "Microsoft", 1975, "Tech · USA")                   # not Industrial
        self.assertItem(cid, "eBay", 1995, "Tech · USA")                        # public company + website
        self.assertItem(cid, "Alibaba Group", 1999, "Tech · China")             # multinational + website
        self.assertItem(cid, "Procter & Gamble", 1837, "Consumer goods · USA")  # not Pharma
        self.assertItem(cid, "Siemens", 1847, "Conglomerate · Germany")         # not Telecom
        self.assertItem(cid, "Test Tech Portal", 1998, "Tech · USA")            # tech company website
        self.assertItem(cid, "Toyota", 1937, "Automotive · Japan")
        self.assertItem(cid, "IKEA", 1943, "Retail · Sweden")
        self.assertItem(cid, "The Coca-Cola Company", 1892, "Beverages · USA")  # preferred 1892
        self.assertItem(cid, "The Lego Group", 1932, "Toys · Denmark")
        self.assertItem(cid, "Nike, Inc.", 1964, "Sportswear · USA")
        self.assertItem(cid, "Plain Country Co", 1955, "USA")                   # no sector: country only
        self.assertItem(cid, "Near Co", 1900, "Chemicals · USA")                # 2 years apart: earliest
        self.assertEqual(self.item(cid, "Deprecated Year Co")["value"], 1950)
        self.assertFalse({"Lehman Brothers", "Enron", "Pan Am", "The New York Times", "BBC",
                          "Test Federal Agency", "Test College Corp", "Test Party", "Test Football Business",
                          "Conflict Co", "Coarse Co", "Late Co", "Old Guild", "Mercury", "Nowhere Co",
                          "IMDb", "Preferred Conflict Co", "Test Wiki Co", "Film Index Inc", "Plain Website"}
                         & self.labels(cid))
        self.assertIn("Dissolved or closed (P576): 3 — Lehman Brothers, Enron, Pan Am", report)
        self.assertIn("Newspaper, magazine or media outlet (P31): 2", report)
        self.assertIn("Government body or public agency (P31): 1 — Test Federal Agency: government agency", report)
        self.assertIn("Political party (P31): 1", report)
        self.assertIn("Sports club or team (P31): 1", report)
        self.assertIn("University or school (P31): 1", report)
        self.assertIn("P571 values differ by more than 2 years: 2 — Conflict Co 1900 / 1905, "
                      "Preferred Conflict Co 1900 / 1910", report)
        self.assertIn("Online database, directory or wiki, not a company (P31): 3 — IMDb: online database, "
                      "Test Wiki Co: wiki, Film Index Inc: film database", report)
        self.assertIn("Website, not a company (P31): 1 — Plain Website: website", report)
        self.assertIn("| Nintendo | PASS |", report)                            # info check still shown
        self.assertIn("No exact year (P571, time precision ≥ 9): 1 — Coarse Co", report)
        self.assertIn("Year outside 1700–2020: 2 — Late Co 2023, Old Guild 1650", report)
        self.assertIn("Name with parentheses: 1 — Acme Holdings (disambiguation)", report)
        self.assertIn("Name contains a four-digit year (would give the answer away): 1 — Company 1886", report)
        self.assertIn("Same name as another company with ≥ 40% of its sitelinks (ambiguous; both excluded): 2",
                      report)
        self.assertIn("No sector (P452) or country (P17): 1 — Nowhere Co", report)
        self.assertIn("| Apple | PASS | Apple Inc.", report)                     # report name matching
        self.assertIn("| Lehman Brothers | PASS — not in pool |", report)

    def test_universities_founded(self):
        _, report = self.ok_run()
        cid = "universities-founded"
        self.assertItem(cid, "University of Oxford", 1096, "UK")
        self.assertItem(cid, "University of Bologna", 1088, "Italy")
        self.assertItem(cid, "Harvard University", 1636, "USA")
        self.assertItem(cid, "Massachusetts Institute of Technology", 1861, "USA")  # "institute" class ok
        self.assertItem(cid, "University of Tokyo", 1877, "Japan")                  # @mul-only label
        self.assertItem(cid, "Sorbonne University", 2018, "France")                 # research university
        self.assertItem(cid, "Johns Hopkins University", 1876, "USA")               # + research institute
        self.assertItem(cid, "University of Amsterdam", 1632, "Netherlands")
        self.assertItem(cid, "Northwestern University", 1851, "USA")
        self.assertItem(cid, "Refounded Test University", 1425, "USA")              # preferred P571
        self.assertItem(cid, "Baku Test University", 1919, "Azerbaijan")           # no "/ Russia"
        self.assertItem(cid, "University of Cambridge", 1209, "UK")
        self.assertFalse({"University of Paris", "Harvard Medical School", "Faculty of Law, University of Test",
                          "University of Testifornia", "Old Test Academy", "Conflict University",
                          "Countryless University", "Coarse University", "Pure Test Institute"}
                         & self.labels(cid))
        self.assertIn("Research institute, not a university (P31): 1 — Pure Test Institute: research institute",
                      report)
        self.assertIn("Dissolved or closed (P576): 1 — University of Paris", report)
        self.assertIn("Faculty, department or school of a university (P31): 1 — "
                      "Harvard Medical School: medical school", report)
        self.assertIn("Faculty, department or institute of a university (name): 1", report)
        self.assertIn("Multi-campus university system (P31): 1", report)
        self.assertIn("Year outside 1000–2020: 1 — Old Test Academy 859", report)
        self.assertIn("No country (P17): 1 — Countryless University", report)

    def test_football_clubs_founded(self):
        _, report = self.ok_run()
        cid = "football-clubs-founded"
        self.assertItem(cid, "Real Madrid Club de Fútbol", 1902, "Spain")
        self.assertItem(cid, "Manchester United F.C.", 1878, "UK")
        self.assertItem(cid, "FC Bayern Munich", 1900, "Germany")
        self.assertItem(cid, "Galatasaray S.K.", 1905, "Turkey")
        self.assertItem(cid, "Club Atlético Boca Juniors", 1905, "Argentina")
        self.assertItem(cid, "FC Schalke 04", 1904, "Germany")                     # two-digit number stays
        self.assertItem(cid, "FC Barcelona", 1899, "Spain")                         # men's team class
        self.assertItem(cid, "Sevilla FC", 1890, "Spain")                           # preferred, older
        self.assertItem(cid, "Real Madrid Club de Fútbol", 1902, "Spain")
        self.assertFalse({"Torino FC", "SSC Napoli"} & self.labels(cid))            # 2005 / 1926 re-foundings
        self.assertIn("Preferred P571 more than 20 years after an earlier exact year (re-founded; conflict): 2 — "
                      "SSC Napoli 1904 / 1926, Torino FC 1906 / 2005", report)
        self.assertIn("| Real Madrid Club de Fútbol | PASS |", report)                # matched by QID
        self.assertRegex(report, r"\| Napoli \| INFO \| not in pool: Preferred P571")
        self.assertItem(cid, "Edge Statements FC", 1920, "USA")                     # 55 statements: stays
        self.assertFalse({"DFK Dainava", "FK Panevėžys", "FC Džiugas", "FK Riteriai"} & self.labels(cid))
        self.assertIn("Few Wikidata statements (< 55): sitelinks inflated by bot-made articles: 4 — "
                      "DFK Dainava 31, FK Panevėžys 40, FC Džiugas 28, FK Riteriai 54", report)
        self.assertIn("Statements filter (wikibase:statements ≥ 55):", report)
        self.assertFalse({"TSV 1860 Munich", "TSG 1899 Hoffenheim", "Brazil national football team",
                          "FC Barcelona Femení", "Bayern Munich II", "Real Testilla", "Dissolved Test FC",
                          "Ancient Test FC", "Conflict Test FC", "Racing Club"} & self.labels(cid))
        self.assertIn("Name contains a four-digit year (would give the answer away): 2 — "
                      "TSV 1860 Munich, TSG 1899 Hoffenheim", report)
        self.assertIn("Women's, youth or reserve team (name): 3 — FC Barcelona Femení, Bayern Munich II, "
                      "Test Juniors U19", report)
        self.assertIn("Women's, youth or reserve team (P31): 1 — Real Testilla: reserve team", report)
        self.assertIn("National team (P31): 1 — Brazil national football team", report)
        self.assertIn("Dissolved or closed (P576): 1 — Dissolved Test FC", report)
        self.assertIn("Year outside 1850–2020: 1 — Ancient Test FC 1840", report)
        self.assertIn("P571 values differ by more than 2 years: 1 — Conflict Test FC 1900 / 1903", report)
        for name in ("Boca Juniors", "Liverpool", "Galatasaray", "Bayern Munich", "FC Schalke 04",
                     "Valencia CF", "Hamburger SV", "Sevilla"):
            self.assertRegex(report, rf"\| {name} \| PASS \|")
        self.assertIn("| TSV 1860 Munich | PASS — not in pool |", report)

    def test_famous_people_born(self):
        _, report = self.ok_run()
        cid = "famous-people-born"
        self.assertItem(cid, "Leonardo da Vinci", 1452, "Polymath · Italy")       # art + engineering + more
        self.assertItem(cid, "Albert Einstein", 1879, "Physicist · Germany")      # German Empire -> Germany
        self.assertItem(cid, "Nicolaus Copernicus", 1473, "Astronomer · Poland")  # astronomer before painter
        self.assertItem(cid, "Immanuel Kant", 1724, "Philosopher · Germany")      # Kingdom of Prussia
        self.assertItem(cid, "Alan Turing", 1912, "Computer scientist · UK")
        self.assertItem(cid, "Niccolò Machiavelli", 1469, "Philosopher · Italy")  # before playwright
        self.assertItem(cid, "Victor Hugo", 1802, "Writer · France")              # novelist; society president
        self.assertItem(cid, "Taylor Swift", 1989, "Singer · USA")                # singer before composer
        self.assertItem(cid, "Franz Kafka", 1883, "Writer · Czechia")             # writer before poet
        self.assertItem(cid, "Friedrich Nietzsche", 1844, "Philosopher · Germany")
        self.assertItem(cid, "René Descartes", 1596, "Philosopher · France")      # documented main identity
        self.assertItem(cid, "Gottfried Wilhelm Leibniz", 1646, "Philosopher · Germany")
        self.assertItem(cid, "Unlisted Natural Philosopher", 1700, "Physicist · UK")  # science first
        self.assertItem(cid, "Albert Camus", 1913, "Philosopher · France")        # not Footballer
        self.assertItem(cid, "Writer Footballer", 1960, "Footballer · Brazil")
        self.assertItem(cid, "Lionel Messi", 1987, "Footballer · Argentina")
        self.assertItem(cid, "Yuri Gagarin", 1934, "Astronaut · Russia")          # Soviet Union -> Russia
        self.assertItem(cid, "Isaac Newton", 1643, "Physicist · UK")              # preferred rank wins
        self.assertItem(cid, "William Shakespeare", 1564, "Playwright · UK")
        self.assertItem(cid, "Marie Curie", 1867, "Physicist · Poland")
        self.assertItem(cid, "Wolfgang Amadeus Mozart", 1756, "Composer · Austria")
        self.assertItem(cid, "Nikola Tesla", 1856, "Physicist · USA")             # present-day citizenship
        self.assertItem(cid, "Lionel Messi", 1987, "Footballer · Argentina")
        self.assertItem(cid, "Julian Person", 1700, "Composer · Germany")         # 1 year apart: kept
        self.assertItem(cid, "Royal Society Person", 1700, "Physicist · UK")
        self.assertFalse({"Adolf Hitler", "Joseph Stalin", "Napoleon", "Jesus", "Muhammad", "Elizabeth II",
                          "Sherlock Holmes", "Winston Testchill", "Test Priest", "Politician Painter",
                          "Unknown Occupation", "Conflict Person", "Young Person", "Medieval Person",
                          "Michael Jordan", "Saint Testus", "Corbin Bleu", "President Testperson",
                          "Low Statement Person"}
                         & self.labels(cid))
        self.assertIn("Few Wikidata statements (< 75): sitelinks inflated by bot-made articles: 1 — "
                      "Low Statement Person 40", report)
        self.assertIn("Documented exception: Famous Wikipedia cross-wiki translation anomaly (artificially "
                      "inflated sitelinks): 1 — Corbin Bleu Q4617", report)
        self.assertIn("Head of state or government (P39): 3 — Adolf Hitler: Chancellor of Germany, "
                      "Winston Testchill: Prime Minister of the United Kingdom, "
                      "President Testperson: President of France", report)
        self.assertIn("Monarch, dictator or revolutionary (P106): 2 — Joseph Stalin: revolutionary, "
                      "Napoleon: monarch", report)
        self.assertIn("Religious figure: prophet, saint or clergy (P106): 1 — Test Priest: Catholic priest",
                      report)
        self.assertIn("Fictional, mythological or legendary figure (P31): 1 — Sherlock Holmes", report)
        self.assertIn("Monarch, pope or saint (title or regnal number in the name): 2 — Elizabeth II, "
                      "Saint Testus", report)
        self.assertIn("Mainly a political, military or religious figure (P106): 1 — Politician Painter", report)
        self.assertIn("No occupation in science, arts, literature, music, philosophy, sport, exploration, "
                      "film, business or history (P106): 1 — Unknown Occupation: nobleman", report)
        self.assertIn("P569 values differ by more than 1 year: 1 — Conflict Person 1900 / 1902", report)
        self.assertIn("Year outside 1400–1995: 4", report)
        for name in ("Jesus -5",                # RDF year -4 = 5 BCE
                      "Muhammad 570", "Young Person 2001", "Medieval Person 1300"):
            self.assertIn(name, report)
        self.assertIn("Same name as another person with ≥ 40% of its sitelinks (ambiguous; both excluded): 2",
                      report)

    # -- Paths and failures ----------------------------------------------------------
    def test_schema_about_fallback_used_once_when_primary_gives_zero_rows(self):
        exit_code, fake, report = self.run_script("inverse")
        self.assertEqual(exit_code, 0, report)
        index = [c for c in fake.calls if c.get("tag") == "index"]
        self.assertEqual(len(index), 8, "primary + one fallback for each of the 4 indexes")
        for first, second in zip(index[0::2], index[1::2]):
            self.assertNotIn(INVERSE, first["query"])
            self.assertIn(INVERSE, second["query"])
        self.assertEqual(report.count("schema:about fallback used"), 4)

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
        self.g4.CATEGORIES["famous-people-born"]["target"] = 60                   # below 120-130
        exit_code, _, report = self.run_script("direct")
        self.assertEqual(exit_code, 1)
        self.assertEqual(self.category_files(), [])
        self.assertIn("item count 60 is outside 120-130", report)

    def test_missing_key_item_reports_reason(self):
        self.fixtures["companies"]["Q312"]["ended"] = True                         # Apple: key check
        _, report = self.ok_run()
        self.assertIn("| Apple | FAIL | not in pool: Dissolved or closed (P576) — Apple Inc. |", report)
        self.assertIn("PASSED with warnings", report)

    def test_info_checks_are_traced_without_warnings(self):
        self.fixtures["companies"]["Q8093"]["years"] = [(1889, 11, NORMAL), (1947, 11, NORMAL)]   # live structure
        _, report = self.ok_run()
        self.assertIn("| Nintendo | INFO | not in pool: P571 values differ by more than 2 years — "
                      "Nintendo 1889 / 1947 |", report)
        self.assertIn("| Nintendo | Q8093 | Nintendo |", report)                    # traced
        self.assertIn("- Status: **PASSED**", report)                               # no warning
        self.assertNotIn("## Warnings", report)

    def test_missing_key_item_trace_shows_qid_p31_and_reason(self):
        classes = self.g4.CATEGORIES["companies-founded"]["classes"]
        self.g4.CATEGORIES["companies-founded"]["classes"] = tuple(c for c in classes if c != "Q161726")
        self.fixtures["companies"]["Q8093"]["ended"] = True                        # Nintendo
        fake, report = self.ok_run()
        self.assertNotIn("IKEA", self.labels("companies-founded"))
        trace = [c for c in fake.calls if c.get("tag") == "trace"]
        self.assertEqual([(c["marker"], c["values"]) for c in trace], [("companies", ["Q54078"])])
        self.assertIn("**Missing key item trace**", report)
        self.assertIn("| IKEA | Q54078 | IKEA | multinational corporation | not in the stage-1 index: none of its "
                      "P31 classes is in the class list", report)
        self.assertIn("| Nintendo | Q8093 | Nintendo | business | Dissolved or closed (P576) — Nintendo |", report)
        self.assertIn("| Sorbonne University | PASS |", report)                   # found: not traced

    def test_trace_reports_rank_cut_and_failed_trace_is_not_fatal(self):
        self.fixtures["people"]["Q7327"]["sl"] = 100                                # Gagarin: deep in the index
        self.fixtures["people"]["Q7327"]["cls"] = "Q0"                              # and not in it at all
        self.fixtures["people"]["Q9312"]["sl"] = 111                                # Kant: ranked too low
        fake = FakeNetwork(self.g4, self.fixtures, "direct")

        def flaky(url, **kw):
            if "-trace\n" in urllib.parse.unquote_plus(url):
                raise self.g4.FetchError("trace: HTTP 429 (retry in 3600s)")
            return fake(url, **kw)

        self.g4.http_fetch = flaky
        self.assertEqual(self.g4.main(["--root", str(self.root)]), 0)
        report = (self.root / "data" / "reports" / "group4a-report.md").read_text(encoding="utf-8")
        self.assertRegex(report, r"\| Immanuel Kant \| Q9312 \| Immanuel Kant \| not asked \(no exact year in "
                                 r"range\) \| ranked #\d+ in the stage-1 index; stage 2 asks only the top 360")
        self.assertIn("| Yuri Gagarin | Q7327 | – | – | not in the stage-1 index; trace query failed: "
                      "trace: HTTP 429", report)

    def test_trace_below_sitelink_floor(self):
        self.fixtures["clubs"]["Q1543"]["cls"] = "Q0"
        self.fixtures["clubs"]["Q1543"]["sl"] = 12
        _, report = self.ok_run()
        self.assertIn("| AC Milan | Q1543 | AC Milan | association football club | not in the stage-1 index: "
                      "12 sitelinks, below the floor of 40 |", report)

    def test_empty_statement_counts_skip_the_filter_safely(self):
        exit_code, _, report = self.run_script("direct", statements=False)
        self.assertEqual(exit_code, 0, report)
        self.assertIn("DFK Dainava", self.labels("football-clubs-founded"))
        self.assertIn("Statements filter (wikibase:statements ≥ 55): no counts returned — filter skipped safely",
                      report)
        self.assertNotIn("Few Wikidata statements", report)

    def test_without_new_index_classes_the_giants_are_missed(self):
        """Regression: the classes added after the live run are what bring these items in."""
        for cid, drop in (("universities-founded", ("Q15936437", "Q23002054", "Q62078547")),
                          ("football-clubs-founded", ("Q15944511", "Q103229495"))):
            spec = self.g4.CATEGORIES[cid]
            spec["classes"] = tuple(c for c in spec["classes"] if c not in drop)
        _, report = self.ok_run()
        for cid, names in (("universities-founded", ("University of Tokyo", "Sorbonne University",
                                                     "Northwestern University")),
                           ("football-clubs-founded", ("Real Madrid Club de Fútbol", "FC Barcelona",
                                                       "Club Atlético Boca Juniors"))):
            self.assertFalse(set(names) & self.labels(cid), cid)
        self.assertIn("| Real Madrid Club de Fútbol | Q8682 | Real Madrid Club de Fútbol | association football "
                      "team | not in the stage-1 index: none of its P31 classes is in the class list Q476028 |", report)
        self.assertIn("| Sorbonne University | – | – | – | not in the stage-1 index (no QID configured", report)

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
        sleeps = self._http_429([(None, 35), "ok"])
        self.assertEqual(self.g4.http_fetch("https://qlever.dev/api/wikidata?query=x")[0], 200)
        self.assertEqual(sleeps, [37.0])

    def test_rate_limit_long_wait_fails_fast(self):
        sleeps = self._http_429([("Please retry in 3600s", None), "ok"])
        with self.assertRaises(self.g4.FetchError) as ctx:
            self.g4.http_fetch("https://qlever.dev/api/wikidata?query=x", label="q")
        self.assertIn("rate limited for 3600 s", str(ctx.exception))
        self.assertEqual(sleeps, [])

    def test_failure_lists_every_attempt(self):
        sleeps = self._http_429(["timeout", ("Please retry in 15s", None), ("Please retry in 15s", None)])
        with self.assertRaises(self.g4.FetchError) as ctx:
            self.g4.http_fetch("https://qlever.dev/api/wikidata?query=x", label="people")
        message = str(ctx.exception)
        self.assertIn("failed after 3 attempts", message)
        self.assertIn("attempt 1: timeout", message)
        self.assertIn("attempt 3: HTTP 429", message)
        self.assertEqual(sleeps, [1.5, 17.0])

    # -- Units and guards --------------------------------------------------------------
    def test_helpers(self):
        g4 = self.g4
        self.assertEqual(g4.check_key("Apple Inc."), "apple")
        self.assertEqual(g4.check_key("Club Atlético Boca Juniors"), "boca juniors")
        self.assertEqual(g4.check_key("Liverpool F.C."), g4.check_key("Liverpool"))
        self.assertEqual(g4.choose_year({"a": (1900, False), "b": (1902, False)}, 2), (1900, None))
        self.assertEqual(g4.choose_year({"a": (1900, False), "b": (1903, False)}, 2), (None, "1900 / 1903"))
        self.assertEqual(g4.choose_year({"a": (1643, True), "b": (1642, False)}, 1), (1643, None))
        self.assertEqual(g4.choose_year({}, 1), (None, "none"))
        nintendo = {"a": (1889, True), "b": (1933, False), "c": (1947, False)}
        self.assertEqual(g4.choose_year(nintendo, 2, True), (1889, None))
        self.assertEqual(g4.choose_year(nintendo, 2, False), (None, "1889 / 1933 / 1947"))
        self.assertEqual(g4.choose_year({"a": (1900, True), "b": (1910, True)}, 2, True), (None, "1900 / 1910"))
        names, counter = {"DEU": "Germany", "RUS": "Russia", "POL": "Poland", "USA": "United States"}, {}
        found = {"Q1": {"a": {"label": "Kingdom of Prussia"}, "b": {"label": "Polish–Lithuanian Commonwealth"},
                        "c": {"label": "Soviet Union"}, "d": {"label": "Atlantis"}, "e": {"label": "x", "iso": "USA"}}}
        self.assertEqual(g4.country_names(found, "Q1", names, counter),
                         [("Atlantis", "", False), ("Germany", "DEU", True), ("Poland", "POL", True),
                          ("Russia", "RUS", True), ("United States", "USA", False)])
        self.assertEqual(counter["unmapped"], 1)
        self.assertEqual(g4.person_place([("Austria", "AUT", True), ("USA", "USA", False)], [("Croatia", "HRV", False)]),
                         "USA")
        self.assertEqual(g4.occupation_of(["painter", "astronomer", "mathematician", "physician"]), "Astronomer")
        self.assertEqual(g4.occupation_of(["painter", "engineer", "anatomist"]), "Polymath")
        self.assertEqual(g4.occupation_of(["painter", "sculptor", "architect", "poet"]), "Painter")  # no engineering
        self.assertEqual(g4.occupation_of(["philosopher", "physicist"]), "Physicist")      # science first
        self.assertEqual(g4.occupation_of(["philosopher", "physicist"], "Q9312"), "Philosopher")  # Kant
        self.assertEqual(g4.occupation_of(["physicist"], "Q9312"), "Physicist")  # override needs the label
        self.assertEqual(g4.occupation_of(["composer", "singer"]), "Singer")
        self.assertEqual(g4.occupation_of(["poet", "novelist", "playwright"]), "Writer")
        self.assertEqual(g4.occupation_of(["poet", "playwright", "actor"]), "Playwright")
        self.assertEqual(g4.occupation_of(["association football player", "philosopher", "novelist"]),
                         "Philosopher")                                    # Camus
        self.assertEqual(g4.occupation_of(["association football player", "novelist"]), "Writer")
        self.assertEqual(g4.occupation_of(["association football player"]), "Footballer")
        self.assertEqual(g4.occupation_of(["physicist", "astronomer", "philosopher"]), "Physicist")  # Newton
        self.assertEqual(g4.sector_of(["industrial", "conglomerate", "software industry"]), "Tech")
        self.assertEqual(g4.sector_of(["consumer goods", "pharmaceutical industry"]), "Consumer goods")
        self.assertEqual(g4.choose_year({"a": (2005, True), "b": (1906, False)}, 2, True, 20),
                         (None, "refounded 1906 / 2005"))
        self.assertEqual(g4.choose_year({"a": (1892, True), "b": (1886, False)}, 2, True, 20), (1892, None))
        self.assertEqual(g4.choose_year({"a": (2005, True), "b": (1906, False)}, 2, True), (2005, None))
        self.assertEqual(g4.place_of([("Azerbaijan", "AZE", False), ("Russia", "RUS", True)]), "Azerbaijan")
        self.assertEqual(g4.place_of([("Russia", "RUS", True)]), "Russia")
        self.assertEqual(g4.find_label([{"id": "Q8682", "label": "Real Madrid Club de Fútbol"}],
                                       "Real Madrid", "Q8682")["id"], "Q8682")
        self.assertEqual(g4.occupation_of(["astronomer", "physicist", "mathematician"]), "Physicist")
        self.assertEqual(g4.occupation_of(["physicist", "philosopher of science"]), "Physicist")
        self.assertEqual(g4.occupation_of(["mathematician", "philosopher", "computer scientist"]), "Computer scientist")
        countries = {"france", "united states", "united kingdom"}
        for pos, denied in (("President of France", True), ("President of the United States", True),
                            ("President of the French Republic", True), ("Prime Minister of Italy", True),
                            ("president of the Société des gens de lettres", False),
                            ("President of the Royal Society", False), ("member of the French Senate", False)):
            self.assertEqual(g4.position_denied(pos, countries), denied, pos)
        self.assertIsNone(g4.person_problem(["cosmonaut", "military officer", "politician"], []))
        self.assertIsNotNone(g4.class_problem(["research institute"], g4.CLASS_DENY["universities-founded"]))
        self.assertIsNone(g4.class_problem(["private university", "research institute"],
                                           g4.CLASS_DENY["universities-founded"]))
        self.assertEqual(g4.place_of([("UK", "GBR", False), ("USA", "USA", False)]), "USA / UK")
        self.assertEqual(g4.place_of([("Kingdom of Testland", "", False)]), "Kingdom of Testland")
        self.assertEqual(g4.person_place([("Republic of Florence", "", False)], [("Italy", "ITA", False)]), "Italy")
        self.assertEqual(g4.person_place([("Germany", "DEU", False), ("USA", "USA", False)],
                                         [("Germany", "DEU", False)]), "Germany")
        self.assertEqual(g4.sector_of(["software industry", "retail"]), "Tech")
        self.assertEqual(g4.sector_of([]), "")
        self.assertEqual(g4.occupation_of(["poet", "playwright"]), "Playwright")
        self.assertIsNone(g4.stage1_problem("football-clubs-founded", "FC Schalke 04"))
        self.assertIsNone(g4.stage1_problem("famous-people-born", "Jet Li"))       # not a regnal number
        self.assertIsNotNone(g4.stage1_problem("famous-people-born", "Louis XIV"))
        self.assertIsNotNone(g4.stage1_problem("famous-people-born", "Pope Francis"))
        self.assertIsNone(g4.person_problem(["physicist"], ["President of the Royal Society"]))
        self.assertEqual(g4.person_problem(["lawyer"], ["President of the United States"])[0],
                         "Head of state or government (P39)")

    def test_blocked_and_unknown_hosts_are_refused(self):
        for url in ("https://en.wikipedia.org/wiki/X", "https://www.wikidata.org/wiki/Q1",
                    "https://query.wikidata.org/sparql", "https://example.com/"):
            with self.assertRaises(self.g4.FetchError):
                self.g4.check_host(url)
        for url in ("https://qlever.dev/api/wikidata", "https://gitlab.com/x"):
            self.g4.check_host(url)

    def test_no_wikimedia_host_is_contacted(self):
        fake, _ = self.ok_run()
        self.assertTrue(fake.calls)
        for call in fake.calls:
            self.assertIn(call["host"], {"qlever.dev", "gitlab.com"})
            self.assertNotIn(call["host"], {"en.wikipedia.org", "www.wikidata.org", "query.wikidata.org"})
            if call["host"] == "qlever.dev":
                self.assertEqual(call["accept"], "application/sparql-results+json")

    def test_workflow_offers_group4a(self):
        text = WORKFLOW.read_text(encoding="utf-8")
        self.assertRegex(text, r"(?m)^\s*- group4a\s*$")
        self.assertIn('group4a) script="scripts/fetch_group4a_world.py"', text)
        self.assertIn('report=data/reports/${GROUP}-report.md', text)
        self.assertIn("GITHUB_STEP_SUMMARY", text)
        self.assertIn("data/categories/*.json data/reports/*.md", text)


if __name__ == "__main__":
    unittest.main()
