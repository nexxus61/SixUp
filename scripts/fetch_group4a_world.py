#!/usr/bin/env python3
"""SixUp - Phase 3, Group 4A (world): verified data pool builder.

Builds four categories in data/categories/:

  companies-founded.json       Famous Companies: Year Founded    (P571; sector P452 + country P17)
  universities-founded.json    World Universities: Year Founded  (P571; country P17)
  football-clubs-founded.json  Football Clubs: Year Founded      (P571; country P17)
  famous-people-born.json      Famous People: Birth Year         (P569; occupation P106 + country P27)

Rules (docs/data-pipeline-standards.md):
  * Python standard library only. Hosts: qlever.dev (Wikidata SPARQL) and gitlab.com
    (REST Countries source file). en.wikipedia.org, www.wikidata.org and
    query.wikidata.org are never contacted (also not through redirects).
  * Every request: 25 s limit, at most 2 retries. HTTP 429 asking for <= 35 s is waited
    out (N + 2 s, inside the retry budget); a longer requested wait fails fast.
  * Sitelinks: the direct `wikibase:sitelinks` predicate is primary;
    `^schema:about/wikibase:sitelinks` is a one-time fallback.
  * QLever budget (30 s of query time per 60 s), two light stages per category:
      1. an index of QID + sitelinks + label (@en / @mul) only — no dates, GROUP BY or
         UNION; labels deduplicated (en > mul); parentheses, a year in the name, title /
         team-type names and same-named rivals are decided in Python with no query;
      2. for the top <= 200 candidates only (people: 360): one flat VALUES query per
         property (<= 120 QIDs per batch, never UNION — QLever does not push VALUES into
         UNION branches): P571 / P569, then P576, wikibase:statements (clubs, people),
         P31, P17 / P27, P452, P106, P39, P19/P17.
  * P571: preferred-rank exact years (agreeing within 2 years) win over normal-rank
    re-founding years; without them every exact value must agree within 2 years.
  * Clubs and people: a low statement count (wikibase:statements) marks sitelinks
    inflated by bot-made articles; an empty answer skips the filter safely.
  * Clubs: a preferred P571 more than 20 years after an earlier exact year is a
    re-founding (Torino FC 1906 / 2005): excluded as a conflict.
  * Company, university and club countries: present-day ISO countries first; a
    historical state is mapped only when no present-day country is given.
  * Missing key items are traced (QID, P31, reason) in the report; "info" checks are
    traced but never raise a warning.
    No global rdfs:label search. Failed requests list every attempt (timeout vs. 429).
  * Country names: REST Countries short common names (USA, UK, ...), mapped by ISO alpha-3.
  * The pool keeps small gaps and equal values; `drawRules` tell the game engine.
  * Fail-fast: if any fetch or validation fails, no category file is written.

Usage:
  python scripts/fetch_group4a_world.py [--root PATH]
"""

from __future__ import annotations

import argparse
import datetime as dt
import hashlib
import http.client
import json
import math
import random
import re
import socket
import sys
import time
import traceback
import unicodedata
import urllib.error
import urllib.parse
import urllib.request
from pathlib import Path

SCRIPT_VERSION = "1.2.1"
GROUP = "group4a"
GENERATOR = f"scripts/fetch_group4a_world.py v{SCRIPT_VERSION}"

# --------------------------------------------------------------------------
# Network settings (fail-fast)
# --------------------------------------------------------------------------
HTTP_TIMEOUT_S = 25
HTTP_MAX_RETRIES = 2
RETRY_BACKOFF_S = (1.5, 3.0)
RETRYABLE_HTTP_CODES = {408, 425, 429, 500, 502, 503, 504}
RATE_LIMIT_MAX_WAIT_S = 35
RATE_LIMIT_MARGIN_S = 2
RETRY_IN_RE = re.compile(r"retry in\s*(\d+(?:\.\d+)?)\s*s", re.IGNORECASE)
USER_AGENT = "SixUp-DataBuilder/1.0 (+https://github.com/nexxus61/sixup)"

ALLOWED_HOSTS = frozenset({"qlever.dev", "gitlab.com"})
BLOCKED_HOSTS = frozenset({"en.wikipedia.org", "www.wikidata.org", "query.wikidata.org"})

QLEVER_URL = "https://qlever.dev/api/wikidata"
REST_COUNTRIES_URLS = (
    "https://gitlab.com/restcountries/restcountries/-/raw/master/"
    "src/main/resources/countriesV3.1.json",
    "https://gitlab.com/api/v4/projects/restcountries%2Frestcountries/repository/files/"
    "src%2Fmain%2Fresources%2FcountriesV3.1.json/raw?ref=master",
)

SITELINK_PATHS = (
    ("direct wikibase:sitelinks", "wikibase:sitelinks"),
    ("schema:about fallback", "^schema:about/wikibase:sitelinks"),
)
SITELINKS_TOKEN = "%SITELINKS%"

# --------------------------------------------------------------------------
# Category settings
# --------------------------------------------------------------------------
DETAIL_LIMIT = 200                       # stage 2 only for the top <= 200 candidates per category
VALUES_BATCH = 120                       # QIDs per stage-2 VALUES query
RIVAL_RATIO = 0.4                        # a same-named rival must have >= 40 % of the sitelinks
MIN_TIME_PRECISION = 9                   # 9 = exact year
RANK_DEPRECATED = "http://wikiba.se/ontology#DeprecatedRank"
RANK_PREFERRED = "http://wikiba.se/ontology#PreferredRank"
YEAR_IN_NAME_RE = re.compile(r"\b(1\d{3}|20\d{2})\b")   # four-digit years only: "Schalke 04" stays
PAREN_RE = re.compile(r"[()\[\]]")
DRAW_RULES = {"allowEqual": False, "minGapAbs": 1}
DIRECTIONS = {"asc": "Oldest → Newest", "desc": "Newest → Oldest"}

COUNTRY_SHORT_OVERRIDES = {"USA": "USA", "GBR": "UK"}
SHORT_COUNTRY_ORDER = ("USA", "UK")      # shown together as "USA / UK" when both apply

CATEGORIES = {
    "companies-founded": {
        "marker": "companies", "noun": "company",
        "title": "Famous Companies: Year Founded",
        "prompt": "Sort these companies by the year they were founded.",
        # business, public company, company, enterprise, multinational corporation,
        # conglomerate, corporation
        "classes": ("Q4830453", "Q891723", "Q783794", "Q6881511", "Q161726", "Q778575", "Q167037"),
        "yearProp": "P571", "range": (1700, 2020), "minSitelinks": 45,
        "count": (110, 130), "target": 120, "conflict": 2, "dissolved": True, "preferRank": True,
        "detailLimit": DETAIL_LIMIT, "minStatements": None,
        "countryProp": "P17", "labelProps": ("P31", "P452"),
    },
    "universities-founded": {
        "marker": "universities", "noun": "university",
        "title": "World Universities: Year Founded",
        "prompt": "Sort these universities by the year they were founded.",
        # university, public / private university, research university, public research
        # university, national university
        "classes": ("Q3918", "Q875538", "Q902104", "Q15936437", "Q23002054", "Q62078547"),
        "yearProp": "P571", "range": (1000, 2020), "minSitelinks": 40,
        "count": (100, 130), "target": 120, "conflict": 2, "dissolved": True, "preferRank": True,
        "detailLimit": DETAIL_LIMIT, "minStatements": None,
        "countryProp": "P17", "labelProps": ("P31",),
    },
    "football-clubs-founded": {
        "marker": "clubs", "noun": "football club",
        "title": "Football Clubs: Year Founded",
        "prompt": "Sort these football clubs by the year they were founded.",
        # association football club, association football team, men's association football team
        "classes": ("Q476028", "Q15944511", "Q103229495"),
        "yearProp": "P571", "range": (1850, 2020), "minSitelinks": 40,
        "count": (100, 130), "target": 120, "conflict": 2, "dissolved": True, "preferRank": True,
        "detailLimit": DETAIL_LIMIT, "minStatements": 55, "refoundGap": 20,
        "countryProp": "P17", "labelProps": ("P31",),
    },
    "famous-people-born": {
        "marker": "people", "noun": "person",
        "title": "Famous People: Birth Year",
        "prompt": "Sort these people by the year they were born.",
        "classes": ("Q5",),  # human; the high floor keeps the light index fast
        "yearProp": "P569", "range": (1400, 1995), "minSitelinks": 110,
        "count": (120, 130), "target": 125, "conflict": 1, "dissolved": False, "preferRank": False,
        "detailLimit": 360, "minStatements": 75,
        "countryProp": "P27", "labelProps": ("P31", "P106", "P39"), "birthCountry": True,
    },
}
CATEGORY_IDS = tuple(CATEGORIES)

# -- Name rules (stage 1, no query) -----------------------------------------
# "Juniors" is not a youth marker in names: Boca Juniors and Argentinos Juniors are senior clubs.
NAME_RULES = {
    "football-clubs-founded": (
        ("Women's, youth or reserve team (name)",
         r"\b(women|womens|ladies|femen\w*|f[ée]minin\w*|frauen|youth|reserves?|academy|"
         r"u-?\d\d|under-\d\d|sub-\d\d)\b|\s(b|ii)$"),
    ),
    "universities-founded": (
        ("Faculty, department or institute of a university (name)",
         r"^(faculty|department|school|college|institute|centre|center)\s+of\b.*\buniversit|"
         r",\s*universit"),
    ),
    "famous-people-born": (
        ("Monarch, pope or saint (title or regnal number in the name)",
         r"^(pope|saint|st\.?|king|queen|emperor|empress|prince|princess|sultan|tsar|czar|caliph|imam|"
         r"prophet)\b|\s(i{1,3}|iv|vi{0,3}|ix|xi{0,3}|xiv|xvi{0,3}|xix|xxi{0,3})\.?$"),
    ),
}

# -- Class (P31) traps, matched on @en / @mul class labels ---------------------------
CLASS_DENY = {
    "companies-founded": (
        ("Government body or public agency (P31)",
         r"government|ministry|\bagency\b|public body|state organ|regulator|central bank|"
         r"public administration|\bauthority\b"),
        ("University or school (P31)", r"universit|college|\bschool\b|academy|educational institution"),
        ("Sports club or team (P31)",
         r"sports? club|sports team|football club|association football|basketball|baseball team|"
         r"ice hockey|multi-sport"),
        ("Political party (P31)", r"political party|political organi"),
        ("Newspaper, magazine or media outlet (P31)",
         r"newspaper|magazine|periodical|news agency|publication|\bjournal\b|broadcaster|"
         r"television (channel|network|station)|radio (station|network)|news website"),
        ("Non-profit, international or religious organisation (P31)",
         r"non-?profit|non-governmental|charit|\bfoundation\b|international organi|intergovernmental|"
         r"religious|church|museum|hospital|trade union"),
        ("Defunct or former company (P31)", r"defunct|former\b|dissolved|bankrupt"),
        # Always out, whatever company class it also carries (IMDb).
        ("Online database, directory or wiki, not a company (P31)",
         r"online database|film database|web directory|\bwiki\b"),
        # A website label alone does not remove a real company (eBay, Alibaba Group).
        ("Website, not a company (P31)", r"\bwebsite\b|web portal",
         r"public company|multinational corporation|technology company|internet company|"
         r"software company|tech company|e-commerce company|video game (company|developer|publisher)"),
    ),
    "universities-founded": (
        ("Faculty, department or school of a university (P31)",
         r"\bfaculty\b|academic department|university department|constituent college|medical school|"
         r"law school|business school|graduate school|school of|university hospital"),
        # Johns Hopkins, Amsterdam, Northwestern also carry "research institute": a university
        # class exempts them; only pure institutes are excluded.
        ("Research institute, not a university (P31)", r"research institute|\binstitute\b",
         r"^(public |private |national |state |research |public research |private research )*university$"),
        ("Multi-campus university system (P31)", r"university system"),
        ("Defunct or former university (P31)", r"defunct|former\b|historical universit"),
    ),
    "football-clubs-founded": (
        ("National team (P31)", r"national (association )?football team|national team|national under"),
        ("Women's, youth or reserve team (P31)",
         r"women'?s|ladies|youth|reserve|under-\d|\bu-?\d\d\b|junior|\bb team|second team|academy"),
        ("Futsal or beach soccer team (P31)", r"futsal|beach soccer"),
        ("Defunct or former club (P31)", r"defunct|former\b"),
    ),
    "famous-people-born": (
        ("Fictional, mythological or legendary figure (P31)",
         r"fictional|mythical|mythological|legendary|deity|\bgod\b|goddess|character"),
    ),
}

# -- Companies: short sector from P452 (first rule that any industry label matches) --------
SECTOR_RULES = (
    (r"software|internet|information technology|computer|computing|semiconductor|electronics|"
     r"technology|e-commerce|online|social media|search engine|cloud", "Tech"),     # Microsoft
    (r"conglomerate", "Conglomerate"),
    (r"consumer goods|fast-moving consumer|household (goods|products)", "Consumer goods"),
    (r"\bindustrial\b|heavy industry|machinery|electrical equipment|automation", "Industrial"),
    (r"video game", "Video games"),
    (r"automotive|automobile|motor vehicle|car manufactur|\bvehicle", "Automotive"),
    (r"aerospace|aircraft|defen[cs]e industry|arms industry", "Aerospace"),
    (r"airline|air transport", "Airline"),
    (r"\btoy", "Toys"),
    (r"sportswear|sporting goods", "Sportswear"),
    (r"fashion|clothing|apparel|textile|footwear|luxury", "Fashion"),
    (r"beverage|soft drink|brewing|\bbeer\b|brewery|distill|\bwine|coffee", "Beverages"),
    (r"fast food|restaurant", "Restaurants"),
    (r"\bfood|confection|chocolate|dairy", "Food"),
    (r"retail|supermarket|department store|furniture|hypermarket|wholesale", "Retail"),
    (r"petroleum|\boil\b|natural gas|energy|electric utility|electricity|electric power", "Energy"),
    (r"\bbank", "Banking"),
    (r"insurance", "Insurance"),
    (r"financ|investment|asset management|payment", "Finance"),
    (r"telecommunication|mobile network|telecom", "Telecom"),
    (r"pharmaceutic|biotech|health ?care|medical", "Pharma"),
    (r"cosmetic|personal care", "Cosmetics"),
    (r"media|publishing|entertainment|\bfilm|television|broadcasting|music industry", "Media"),
    (r"chemical", "Chemicals"),
    (r"steel|metal|mining", "Mining & metals"),
    (r"logistics|shipping|courier|transport|railway", "Logistics"),
    (r"hotel|hospitality|tourism", "Hospitality"),
    (r"construction|engineering", "Construction"),
)

# -- People: occupation (P106) — science, arts, literature, music, philosophy, sport,
#    exploration, film, business and history only. The first rule (in this order) that
#    any occupation label matches becomes the short occupation.
OCCUPATION_RULES = (
    (r"astronaut|cosmonaut", "Astronaut"),
    (r"explorer|navigator", "Explorer"),
    # Natural science and computing always before philosopher (Einstein, Newton, Copernicus).
    (r"computer scientist", "Computer scientist"),
    (r"cryptographer", "Cryptographer"),
    (r"physicist", "Physicist"),
    (r"astronomer", "Astronomer"),                         # before painter (Copernicus)
    (r"mathematician", "Mathematician"),
    (r"chemist", "Chemist"),
    (r"biologist|naturalist|botanist|zoologist|geneticist", "Biologist"),
    (r"psychoanalyst", "Psychoanalyst"),
    (r"psychologist|psychiatrist|neurologist", "Psychologist"),
    (r"physician", "Physician"),
    (r"economist", "Economist"),
    (r"^(political |moral )?philosopher$", "Philosopher"),  # before playwright (Machiavelli)
    (r"novelist", "Writer"),                                # before poet, painter and sport (Hugo, Camus)
    # Sport after philosopher and novelist: Albert Camus kept goal as a youth, he is a
    # philosopher / writer. Pure athletes (Messi, Federer) carry neither label.
    (r"association football player|footballer|soccer player", "Footballer"),
    (r"basketball player", "Basketball player"),
    (r"tennis player", "Tennis player"),
    (r"racing driver|formula one driver", "Racing driver"),
    (r"\bboxer\b", "Boxer"),
    (r"chess player", "Chess player"),
    (r"golfer", "Golfer"),
    (r"cyclist", "Cyclist"),
    (r"swimmer", "Swimmer"),
    (r"athlete|sprinter|runner", "Athlete"),
    (r"singer", "Singer"),                                  # before composer (Taylor Swift)
    (r"rapper", "Rapper"),
    (r"composer", "Composer"),
    (r"painter", "Painter"),
    (r"sculptor", "Sculptor"),
    (r"playwright|dramatist", "Playwright"),                # Shakespeare: no novelist label
    (r"writer|author|essayist", "Writer"),                  # before poet (Franz Kafka)
    (r"\bpoet\b", "Poet"),
    (r"inventor", "Inventor"),
    (r"engineer", "Engineer"),
    (r"philosopher", "Philosopher"),                       # "philosopher of science" etc. come late
    (r"architect", "Architect"),
    (r"film director|filmmaker", "Film director"),
    (r"\bactor\b|\bactress\b", "Actor"),
    (r"musician|guitarist|pianist|violinist", "Musician"),
    (r"dancer|choreographer", "Dancer"),
    (r"entrepreneur|businessperson|business magnate|industrialist|business executive", "Entrepreneur"),
    (r"historian", "Historian"),
)
# Main identity is philosophy although P106 also lists physics or mathematics. Applied only
# when the item's P106 really contains "philosopher"; documented, not inferred.
PHILOSOPHER_FIRST_QIDS = {
    "Q9312": "Immanuel Kant", "Q9358": "Friedrich Nietzsche", "Q9191": "René Descartes",
    "Q1399": "Niccolò Machiavelli", "Q9047": "Gottfried Wilhelm Leibniz",
}
# Documented exceptions, decided before any stage-2 query (like Group 2's Q9188).
DOCUMENTED_EXCLUSIONS = {
    "famous-people-born": {
        "Q4617": "Famous Wikipedia cross-wiki translation anomaly (artificially inflated sitelinks)",
    },
}
# "Polymath": visual art AND engineering AND at least three fields (Leonardo da Vinci),
# so an astronomer who also painted (Copernicus) stays an astronomer.
OCCUPATION_FIELDS = (
    ("art", r"painter|sculptor|drawer|illustrator"),
    ("architecture", r"architect"),
    ("engineering", r"engineer|inventor"),
    ("science", r"physicist|chemist|mathematician|astronomer|biologist|naturalist|botanist|anatomist|"
                r"scientist|geologist|physician"),
    ("music", r"composer|musician|singer|pianist|violinist"),
    ("literature", r"writer|poet|playwright|novelist"),
    ("philosophy", r"philosopher"),
)
# Any of these: excluded at once (religious figures, monarchs, dictators, crime).
OCCUPATION_STRONG_DENY = (
    ("Religious figure: prophet, saint or clergy (P106)",
     r"prophet|\bpope\b|\bsaint\b|religious leader|cleric|\bpriest|\bimam\b|\brabbi\b|\bbishop|"
     r"archbishop|cardinal|preacher|pastor|missionary|\bmonk\b|\bnun\b|friar|religious reformer|caliph"),
    ("Monarch, dictator or revolutionary (P106)",
     r"monarch|sovereign|emperor|empress|\bking\b|\bqueen\b|\btsar\b|sultan|dictator|revolutionary|"
     r"warlord|military leader|military commander|guerrilla"),
    ("Crime or violence (P106)",
     r"criminal|terrorist|murderer|serial killer|mobster|gangster|drug lord|assassin"),
)
# Counted against the allowed occupations: excluded when they are at least as many.
OCCUPATION_WEAK_DENY = (r"politician|statesperson|statesman|diplomat|activist|military officer|"
                        r"army officer|naval officer|\bsoldier\b|military personnel|theologian|lawyer")
# Head of state or government (P39): excluded. "President of" counts only for a country
# (REST Countries name) or a republic / state / government — not for societies or academies
# (Victor Hugo: president of the Société des gens de lettres).
POSITION_DENY = (r"prime minister|chancellor of (germany|austria|the federal republic)|"
                 r"head of (state|government)|monarch|^king of|^queen of|emperor|empress|\btsar\b|"
                 r"\bczar\b|sultan|caliph|^pope$|f[uü]hrer|dictator|chairman of the (central committee|"
                 r"communist|chinese communist|council of people)|general secretary of the|premier of|"
                 r"supreme leader|governor-general")
PRESIDENT_STATE_RE = (r"\b(republic|united states|confederation|federation|government|state of|"
                      r"council of ministers|people's)\b")
# Historical states (no ISO code) -> today's country (ISO alpha-3, named via REST Countries).
HISTORICAL_COUNTRY_ISO = {
    "kingdom of prussia": "DEU", "duchy of prussia": "DEU", "weimar republic": "DEU", "german empire": "DEU",
    "german reich": "DEU", "nazi germany": "DEU", "west germany": "DEU", "east germany": "DEU",
    "german confederation": "DEU", "north german confederation": "DEU", "kingdom of bavaria": "DEU",
    "kingdom of saxony": "DEU", "electorate of saxony": "DEU", "kingdom of württemberg": "DEU",
    "kingdom of hanover": "DEU",
    "austrian empire": "AUT", "austria-hungary": "AUT", "archduchy of austria": "AUT",
    "habsburg monarchy": "AUT", "archbishopric of salzburg": "AUT", "first republic of austria": "AUT",
    "russian empire": "RUS", "soviet union": "RUS", "tsardom of russia": "RUS",
    "russian soviet federative socialist republic": "RUS",
    "republic of florence": "ITA", "kingdom of italy": "ITA", "grand duchy of tuscany": "ITA",
    "republic of venice": "ITA", "duchy of milan": "ITA", "papal states": "ITA", "kingdom of naples": "ITA",
    "kingdom of sardinia": "ITA", "kingdom of the two sicilies": "ITA", "republic of genoa": "ITA",
    "kingdom of great britain": "GBR", "kingdom of england": "GBR", "kingdom of scotland": "GBR",
    "united kingdom of great britain and ireland": "GBR",
    "polish-lithuanian commonwealth": "POL", "kingdom of poland": "POL", "congress poland": "POL",
    "second polish republic": "POL",
    "ottoman empire": "TUR",
    "kingdom of france": "FRA", "french first republic": "FRA", "first french empire": "FRA",
    "second french empire": "FRA", "french third republic": "FRA",
    "crown of castile": "ESP", "kingdom of castile": "ESP", "spanish empire": "ESP",
    "dutch republic": "NLD", "kingdom of hungary": "HUN", "kingdom of bohemia": "CZE",
    "swedish empire": "SWE", "kingdom of portugal": "PRT", "denmark-norway": "DNK",
    "czechoslovakia": "CZE",
}

# (name, QID or None, level). "key": a missing item is a warning; "info": traced only
# (Wikidata structure keeps some famous items out on purpose). Matched by QID first,
# then by name.
REPORT_CHECKS = {
    "companies-founded": (("Apple", "Q312", "key"), ("Microsoft", "Q2283", "key"), ("Toyota", "Q53268", "key"),
                          ("Coca-Cola", "Q3295867", "key"), ("Sony", "Q41187", "key"), ("Nike", "Q483915", "key"),
                          ("Procter & Gamble", "Q212405", "key"), ("Siemens", "Q81230", "key"),
                          ("Ford Motor Company", "Q44294", "key"), ("Visa Inc.", "Q328840", "key"),
                          ("Alphabet Inc.", "Q20800404", "key"), ("eBay", "Q58024", "key"),
                          ("Nintendo", "Q8093", "info"), ("IKEA", "Q54078", "info"),
                          ("LEGO", "Q1063455", "info"), ("Samsung", "Q20718", "info")),
    "universities-founded": (("University of Oxford", "Q34433", "key"), ("University of Bologna", "Q131262", "key"),
                             ("Harvard University", "Q13371", "key"),
                             ("Massachusetts Institute of Technology", "Q49108", "key"),
                             ("Stanford University", "Q41506", "key"), ("University of Cambridge", "Q35794", "key"),
                             ("University of Vienna", "Q165980", "key"),
                             ("Johns Hopkins University", "Q193727", "key"),
                             ("University of Amsterdam", "Q214341", "key"),
                             ("Northwestern University", "Q309350", "key"),
                             ("University of Tokyo", "Q7842", "info"), ("Sorbonne University", None, "info")),
    "football-clubs-founded": (("Real Madrid Club de Fútbol", "Q8682", "key"), ("FC Barcelona", "Q7156", "key"),
                               ("Manchester United", "Q18656", "key"), ("Liverpool", "Q1130849", "key"),
                               ("Bayern Munich", "Q15789", "key"), ("AC Milan", "Q1543", "key"),
                               ("Juventus", "Q1422", "key"), ("Galatasaray", None, "key"),
                               ("FC Schalke 04", "Q32494", "key"), ("Valencia CF", "Q10333", "key"),
                               ("Hamburger SV", None, "key"),
                               ("Boca Juniors", "Q170703", "info"), ("Napoli", "Q2641", "info"),
                               ("Sevilla", None, "info")),
    "famous-people-born": (("Leonardo da Vinci", "Q762", "key"), ("Albert Einstein", "Q937", "key"),
                           ("Isaac Newton", "Q935", "key"), ("William Shakespeare", "Q692", "key"),
                           ("Marie Curie", "Q7186", "key"), ("Wolfgang Amadeus Mozart", "Q254", "key"),
                           ("Nikola Tesla", "Q9036", "key"), ("Lionel Messi", "Q615", "key"),
                           ("Immanuel Kant", "Q9312", "key"), ("Nicolaus Copernicus", "Q619", "key"),
                           ("Alan Turing", "Q7251", "key"), ("Victor Hugo", "Q535", "key"),
                           ("Yuri Gagarin", "Q7327", "key"), ("Niccolò Machiavelli", "Q1399", "key"),
                           ("Taylor Swift", "Q26876", "info"), ("Franz Kafka", "Q905", "info"),
                           ("Friedrich Nietzsche", "Q9358", "info"), ("René Descartes", "Q9191", "info"),
                           ("Gottfried Wilhelm Leibniz", "Q9047", "info")),
}
REPORT_ABSENT_CHECKS = {
    "companies-founded": ("Lehman Brothers", "Enron", "Pan Am", "The New York Times", "BBC", "IMDb"),
    "universities-founded": ("University of Paris", "Harvard Medical School"),
    "football-clubs-founded": ("TSV 1860 Munich", "TSG 1899 Hoffenheim", "Brazil national football team",
                               "FC Barcelona Femení", "DFK Dainava", "FK Panevėžys", "FC Džiugas", "FK Riteriai",
                               "Torino FC"),
    "famous-people-born": ("Adolf Hitler", "Joseph Stalin", "Napoleon", "Jesus", "Muhammad",
                           "Elizabeth II", "Sherlock Holmes", "Corbin Bleu"),
}
# Words ignored when a report check name is matched to a label ("Apple" = "Apple Inc.").
CHECK_STOPWORDS = frozenset({"the", "inc", "company", "corporation", "corp", "co", "ltd", "group", "plc",
                             "ag", "se", "sa", "motor", "electronics", "fc", "f", "c", "cf", "sk", "s", "k",
                             "afc", "club", "atletico", "calcio", "ac", "ssc", "university"})


class FetchError(RuntimeError):
    """A source could not be fetched or returned unusable data."""


class DataError(RuntimeError):
    """Fetched data does not meet the category requirements."""


# --------------------------------------------------------------------------
# HTTP (standard library only, host allow-list, fail-fast)
# --------------------------------------------------------------------------
def check_host(url: str) -> None:
    host = (urllib.parse.urlsplit(url).hostname or "").lower()
    if host in BLOCKED_HOSTS:
        raise FetchError(f"Blocked host refused: {host}")
    if host not in ALLOWED_HOSTS:
        raise FetchError(f"Host not on the allow-list: {host or '(none)'}")


class _SafeRedirectHandler(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, req, fp, code, msg, headers, newurl):  # noqa: D401
        check_host(newurl)
        return super().redirect_request(req, fp, code, msg, headers, newurl)


_OPENER = urllib.request.build_opener(_SafeRedirectHandler())


def rate_limit_wait_s(headers, body: str) -> float | None:
    """Seconds a 429 response asks for (Retry-After header or 'retry in Ns'), if given."""
    value = None
    try:
        header = (headers.get("Retry-After") if headers is not None else None) or ""
        value = float(header.strip()) if header.strip() else None
    except (TypeError, ValueError, AttributeError):
        value = None
    match = RETRY_IN_RE.search(body or "")
    if match:
        value = max(value or 0.0, float(match.group(1)))
    return value


def http_fetch(url: str, *, accept: str = "application/json", label: str = "") -> tuple[int, bytes]:
    """GET with a 25 s limit per attempt and at most HTTP_MAX_RETRIES retries.

    HTTP 429 with a short requested wait (<= 35 s) sleeps N + 2 s and retries; a longer
    requested wait raises FetchError at once. Returns (HTTP status, body).
    """
    check_host(url)
    name = label or url
    last_error = "unknown error"
    history: list[str] = []          # one short line per attempt: "attempt 1: timeout"

    def summary() -> str:
        return "; ".join(history)

    for attempt in range(HTTP_MAX_RETRIES + 1):
        started = time.monotonic()
        try:
            request = urllib.request.Request(url, headers={
                "User-Agent": USER_AGENT, "Accept": accept, "Accept-Encoding": "identity"})
            with _OPENER.open(request, timeout=HTTP_TIMEOUT_S) as response:
                chunks = []
                while True:
                    if time.monotonic() - started > HTTP_TIMEOUT_S:
                        raise TimeoutError(f"download exceeded {HTTP_TIMEOUT_S} s")
                    chunk = response.read(65536)
                    if not chunk:
                        break
                    chunks.append(chunk)
                status = int(getattr(response, "status", 0) or 0)
                print(f"  [ok] {name} (HTTP {status}, {time.monotonic() - started:.1f} s)", flush=True)
                return status, b"".join(chunks)
        except urllib.error.HTTPError as exc:
            try:
                body = exc.read(300).decode("utf-8", "replace").strip()
            except Exception:  # pragma: no cover - best effort only
                body = ""
            last_error = f"HTTP {exc.code}" + (f"; first 300 chars: {body!r}" if body else "")
            history.append(f"attempt {attempt + 1}: HTTP {exc.code}"
                           + (f" ({body[:80]!r})" if body else ""))
            if exc.code not in RETRYABLE_HTTP_CODES:
                raise FetchError(f"{name}: {last_error} [{summary()}]") from exc
            if exc.code == 429:
                asked = rate_limit_wait_s(getattr(exc, "headers", None), body)
                if asked is not None and asked > RATE_LIMIT_MAX_WAIT_S:
                    raise FetchError(f"{name}: rate limited for {asked:g} s (> "
                                     f"{RATE_LIMIT_MAX_WAIT_S} s), not waiting; {last_error} "
                                     f"[{summary()}]") from exc
                if asked is not None and attempt < HTTP_MAX_RETRIES:
                    wait = asked + RATE_LIMIT_MARGIN_S
                    print(f"  [rate limit {attempt + 1}/{HTTP_MAX_RETRIES}] {name}: waiting "
                          f"{wait:g} s ({last_error})", flush=True)
                    time.sleep(wait)
                    continue
        except (urllib.error.URLError, TimeoutError, socket.timeout,
                ConnectionError, http.client.HTTPException) as exc:
            last_error = f"{type(exc).__name__}: {exc}"
            kind = "timeout" if isinstance(exc, (TimeoutError, socket.timeout)) or "timed out" in str(exc) \
                else type(exc).__name__
            history.append(f"attempt {attempt + 1}: {kind} ({str(exc)[:80]})")
        if attempt < HTTP_MAX_RETRIES:
            wait = RETRY_BACKOFF_S[min(attempt, len(RETRY_BACKOFF_S) - 1)]
            print(f"  [retry {attempt + 1}/{HTTP_MAX_RETRIES}] {name}: {last_error}", flush=True)
            time.sleep(wait)
    raise FetchError(f"{name}: failed after {HTTP_MAX_RETRIES + 1} attempts ({summary()}); "
                     f"last error: {last_error}")


def utc_now_iso() -> str:
    return dt.datetime.now(dt.timezone.utc).replace(microsecond=0).isoformat().replace("+00:00", "Z")


# --------------------------------------------------------------------------
# Raw store (data/raw/ is git-ignored; digests go into the JSON files and the report)
# --------------------------------------------------------------------------
class RawStore:
    def __init__(self, root: Path):
        self.dir = root / "data" / "raw" / GROUP
        self.records: dict[str, dict] = {}
        self.sparql_log: list[str] = []
        self.sitelinks_path = SITELINK_PATHS[0][1]

    def save(self, key: str, filename: str, url: str, data: bytes, name: str) -> None:
        self.dir.mkdir(parents=True, exist_ok=True)
        (self.dir / filename).write_bytes(data)
        self.records[key] = {"name": name, "url": url, "retrievedAt": utc_now_iso(),
                             "sha256": hashlib.sha256(data).hexdigest(), "bytes": len(data)}

    def pick(self, *prefixes: str) -> list[dict]:
        return [dict(rec) for key, rec in self.records.items()
                if any(key == p or key.startswith(p + ":") for p in prefixes)]


# --------------------------------------------------------------------------
# SPARQL helpers
# --------------------------------------------------------------------------
SPARQL_PREFIXES = """PREFIX wd: <http://www.wikidata.org/entity/>
PREFIX wdt: <http://www.wikidata.org/prop/direct/>
PREFIX p: <http://www.wikidata.org/prop/>
PREFIX ps: <http://www.wikidata.org/prop/statement/>
PREFIX psv: <http://www.wikidata.org/prop/statement/value/>
PREFIX pq: <http://www.wikidata.org/prop/qualifier/>
PREFIX wikibase: <http://wikiba.se/ontology#>
PREFIX schema: <http://schema.org/>
PREFIX rdfs: <http://www.w3.org/2000/01/rdf-schema#>
"""


def bval(row: dict, key: str) -> str | None:
    cell = row.get(key)
    return cell.get("value") if isinstance(cell, dict) else None


def bval_lang(row: dict, key: str) -> str:
    """Language tag of a literal binding ('en', 'mul', ...), '' if none."""
    cell = row.get(key)
    return (cell.get("xml:lang") or "") if isinstance(cell, dict) else ""


def lang_rank(lang: str) -> int:
    """Lower is better: an English label beats the multilingual default (@mul)."""
    return {"en": 0, "mul": 1}.get(lang, 2)


def take_label(record: dict, label: str, lang: str) -> None:
    """Keeps the best label seen so far on record['label'] / record['labelLang']."""
    if not label:
        return
    if not record.get("label") or lang_rank(lang) < lang_rank(record.get("labelLang", "")):
        record["label"], record["labelLang"] = label, lang


def qid_of(uri: str | None) -> str | None:
    if not uri:
        return None
    tail = uri.rsplit("/", 1)[-1]
    return tail if re.fullmatch(r"Q\d+", tail) else None


def to_float(text) -> float | None:
    try:
        value = float(text)
    except (TypeError, ValueError):
        return None
    return value if math.isfinite(value) else None


def describe_response(status: int, data: bytes) -> str:
    text = data[:300].decode("utf-8", "replace")
    try:
        parsed = json.loads(data.decode("utf-8"))
        keys = ", ".join(sorted(parsed)) if isinstance(parsed, dict) else type(parsed).__name__
        res = parsed.get("results") if isinstance(parsed, dict) else None
        extra = f"; results keys: {', '.join(sorted(res))}" if isinstance(res, dict) else ""
    except ValueError:
        keys, extra = "(not JSON)", ""
    return f"HTTP {status}; top-level keys: {keys}{extra}; first 300 chars: {text!r}"


def run_sparql(store: RawStore, key: str, filename: str, description: str,
               query: str) -> tuple[list[dict], str]:
    url = QLEVER_URL + "?" + urllib.parse.urlencode({"query": SPARQL_PREFIXES + query})
    status, data = http_fetch(url, accept="application/sparql-results+json", label=description)
    diag = describe_response(status, data)
    try:
        parsed = json.loads(data.decode("utf-8"))
    except ValueError as exc:
        raise FetchError(f"{description}: response is not JSON — {diag}") from exc
    rows = (parsed.get("results") or {}).get("bindings") if isinstance(parsed, dict) else None
    if not isinstance(rows, list):
        raise FetchError(f"{description}: response has no results.bindings — {diag}")
    store.save(key, filename, QLEVER_URL, data, description)
    store.sparql_log.append(f"{description}: {len(rows)} rows (HTTP {status})")
    return rows, diag


def run_sparql_sitelinks(store: RawStore, key: str, filename: str, description: str,
                         template: str) -> list[dict]:
    """Direct wikibase:sitelinks first; ^schema:about/wikibase:sitelinks once as fallback."""
    attempts = []
    for i, (path_name, path) in enumerate(SITELINK_PATHS):
        query = template.replace(SITELINKS_TOKEN, path)
        rows, diag = run_sparql(store, f"{key}:{i}", filename.replace(".json", f"-{i}.json"),
                                f"{description} [{path_name}]", query)
        if rows:
            store.sitelinks_path = path
            if i > 0:
                store.sparql_log.append(f"{description}: schema:about fallback used")
            return rows
        print(f"  [warn] {description} [{path_name}]: 0 rows — {diag}", flush=True)
        attempts.append(f"[{path_name}] 0 rows, {diag}")
    raise DataError(f"{description}: no usable rows with either sitelinks path. "
                    + " || ".join(attempts))


def values_clause(var: str, qids: list[str]) -> str:
    return f"VALUES ?{var} {{ " + " ".join(f"wd:{q}" for q in qids) + " }"


def parse_rdf_year(text: str | None) -> int | None:
    """RDF (astronomical) year -> historical year (no year 0)."""
    m = re.match(r"^\s*([+-]?)(\d{1,})-", text or "") or re.match(r"^\s*([+-]?)(\d{1,})$", text or "")
    if not m:
        return None
    year = int(m.group(2)) * (-1 if m.group(1) == "-" else 1)
    return year if year > 0 else year - 1


def add_exclusion(exclusions: dict, reason: str, entry: str) -> None:
    exclusions.setdefault(reason, []).append(entry)


def rival_names(items: list[dict], min_sitelinks: int,
                ratio: float | None = None) -> dict[str, list[str]]:
    """Same name inside the fetched rows (no extra query): qid -> rival QIDs.

    An item is excluded when another item with the same name has >= min_sitelinks and, if
    `ratio` is set, at least ratio x the item's own sitelinks. So Dune 1984 / 2021 both go,
    but a 25-sitelink older film does not remove a 130-sitelink Titanic.
    """
    by_label: dict[str, list[dict]] = {}
    for it in items:
        by_label.setdefault(it["label"].strip().casefold(), []).append(it)
    out = {}
    for group in by_label.values():
        for it in group:
            rivals = sorted(o["qid"] for o in group if o["qid"] != it["qid"]
                            and o["sitelinks"] >= min_sitelinks
                            and (ratio is None or o["sitelinks"] >= ratio * it["sitelinks"]))
            if rivals:
                out[it["qid"]] = rivals
    return out


def first_rule_match(texts: list[str], rules) -> tuple[str, str] | None:
    for reason, pattern in rules:
        for text in texts:
            if text and re.search(pattern, text.casefold()):
                return reason, text
    return None


def fmt_year(year: int) -> str:
    return str(year) if year > 0 else f"{-year} BCE"


# --------------------------------------------------------------------------
# REST Countries (short common names by ISO alpha-3)
# --------------------------------------------------------------------------
def fetch_rest_countries(store: RawStore) -> dict[str, str]:
    """{ISO alpha-3: REST Countries short common name}."""
    print("Fetching REST Countries v3.1 source file (GitLab)...", flush=True)
    errors = []
    for url in REST_COUNTRIES_URLS:
        try:
            _, data = http_fetch(url, label="REST Countries countriesV3.1.json")
            parsed = json.loads(data.decode("utf-8"))
        except FetchError as exc:
            errors.append(str(exc))
            continue
        except ValueError:
            errors.append(f"{url}: response is not valid JSON")
            continue
        if not isinstance(parsed, list) or len(parsed) < 150:
            errors.append(f"{url}: unexpected structure")
            continue
        store.save("rest", "rest-countries-v3.1.json", url, data,
                   "REST Countries v3.1 source file (official GitLab repository)")
        names = {}
        for c in parsed:
            if isinstance(c, dict):
                iso = str(c.get("cca3") or "").upper()
                name = ((c.get("name") or {}).get("common") or "").strip()
                if len(iso) == 3 and name:
                    names[iso] = COUNTRY_SHORT_OVERRIDES.get(iso, name)
        return names
    raise FetchError("REST Countries could not be fetched: " + " | ".join(errors))


# --------------------------------------------------------------------------
# Stage 1: light index (QID + sitelinks + label) — no dates, GROUP BY or UNION
# --------------------------------------------------------------------------
def index_query(spec: dict) -> str:
    classes = spec["classes"]
    if len(classes) == 1:
        cls_lines = f"?item wdt:P31 wd:{classes[0]} ."
    else:
        cls_lines = ("VALUES ?cls { " + " ".join(f"wd:{q}" for q in classes) + " }\n"
                     "  ?item wdt:P31 ?cls .")
    return f"""# group4a:{spec['marker']}-index
SELECT ?item ?sl ?label WHERE {{
  {cls_lines}
  ?item {SITELINKS_TOKEN} ?sl .
  FILTER(?sl >= {spec['minSitelinks']})
  ?item rdfs:label ?label .
  FILTER(LANG(?label) IN ("en", "mul"))
}}"""


def collect_index(rows: list[dict]) -> dict[str, dict]:
    """One record per QID (rows repeat per class and label language); en label beats mul."""
    items: dict[str, dict] = {}
    for row in rows:
        qid = qid_of(bval(row, "item"))
        sl = to_float(bval(row, "sl"))
        label = (bval(row, "label") or "").strip()
        if not qid or sl is None:
            continue
        rec = items.setdefault(qid, {"qid": qid, "sitelinks": int(sl), "label": ""})
        rec["sitelinks"] = max(rec["sitelinks"], int(sl))
        take_label(rec, label, bval_lang(row, "label"))
    return {q: r for q, r in items.items() if r["label"]}


def stage1_problem(cid: str, label: str) -> str | None:
    if not label.strip():
        return "No English label"
    if PAREN_RE.search(label):
        return "Name with parentheses"
    if YEAR_IN_NAME_RE.search(label):
        return "Name contains a four-digit year (would give the answer away)"
    hit = first_rule_match([label], NAME_RULES.get(cid, ()))
    return hit[0] if hit else None


# --------------------------------------------------------------------------
# Stage 2: one flat VALUES query per property (never UNION), <= 120 QIDs per batch
# --------------------------------------------------------------------------
def year_query(marker: str, prop: str, values: str) -> str:
    return f"""# group4a:{marker}-{prop.lower()}
SELECT ?item ?st ?t ?prec ?rank WHERE {{
  {values}
  ?item p:{prop} ?st .
  ?st wikibase:rank ?rank .
  ?st psv:{prop} ?tv .
  ?tv wikibase:timeValue ?t ;
      wikibase:timePrecision ?prec .
  FILTER(?prec >= {MIN_TIME_PRECISION} && ?rank != wikibase:DeprecatedRank)
}}"""


def exists_query(marker: str, prop: str, values: str) -> str:
    return f"""# group4a:{marker}-{prop.lower()}
SELECT ?item ?end WHERE {{
  {values}
  ?item wdt:{prop} ?end .
}}"""


def label_query(marker: str, prop: str, values: str) -> str:
    return f"""# group4a:{marker}-{prop.lower()}
SELECT ?item ?val ?valLabel WHERE {{
  {values}
  ?item wdt:{prop} ?val .
  ?val rdfs:label ?valLabel .
  FILTER(LANG(?valLabel) IN ("en", "mul"))
}}"""


def country_query(marker: str, tag: str, path: str, values: str) -> str:
    return f"""# group4a:{marker}-{tag}
SELECT ?item ?val ?valLabel ?iso WHERE {{
  {values}
  ?item {path} ?val .
  ?val rdfs:label ?valLabel .
  FILTER(LANG(?valLabel) IN ("en", "mul"))
  OPTIONAL {{ ?val wdt:P298 ?iso }}
}}"""


def statements_query(marker: str, values: str) -> str:
    return f"""# group4a:{marker}-statements
SELECT ?item ?stmts WHERE {{
  {values}
  ?item wikibase:statements ?stmts .
}}"""


def trace_query(marker: str, values: str) -> str:
    """Missing key items only (a handful of QIDs): label, sitelinks and P31 classes."""
    return f"""# group4a:{marker}-trace
SELECT ?item ?label ?sl ?cls ?clsLabel WHERE {{
  {values}
  ?item rdfs:label ?label .
  FILTER(LANG(?label) IN ("en", "mul"))
  OPTIONAL {{ ?item wikibase:sitelinks ?sl }}
  OPTIONAL {{ ?item wdt:P31 ?cls . ?cls rdfs:label ?clsLabel . FILTER(LANG(?clsLabel) = "en") }}
}}"""


class Stage2:
    """Runs flat single-property VALUES queries for one category, batch by batch."""

    def __init__(self, store: RawStore, marker: str, noun: str):
        self.store, self.marker, self.noun = store, marker, noun
        self.queries = 0
        self.asked: dict[str, int] = {}

    def run(self, tag: str, build, qids: list[str]) -> list[dict]:
        rows_all: list[dict] = []
        self.asked[tag] = len(qids)
        key = f"qlever-{self.marker}-{tag}"
        for n, start in enumerate(range(0, len(qids), VALUES_BATCH), 1):
            batch = qids[start:start + VALUES_BATCH]
            rows, _ = run_sparql(self.store, f"{key}:{n}", f"{key}-{n}.json",
                                 f"QLever Wikidata SPARQL: {self.noun} {tag.upper()} "
                                 f"(batch {n}, {len(batch)} items)",
                                 build(values_clause("item", batch)))
            self.queries += 1
            rows_all.extend(rows)
        return rows_all


def collect_years(rows: list[dict]) -> dict[str, dict[str, tuple[int, bool]]]:
    """qid -> {statement: (year, preferred)}; exact years only, deprecated rank skipped."""
    out: dict[str, dict[str, tuple[int, bool]]] = {}
    for row in rows:
        qid, st = qid_of(bval(row, "item")), bval(row, "st")
        if not qid or not st or bval(row, "rank") == RANK_DEPRECATED:
            continue
        if int(to_float(bval(row, "prec")) or 0) < MIN_TIME_PRECISION:
            continue
        year = parse_rdf_year(bval(row, "t"))
        if year is not None:
            out.setdefault(qid, {})[st] = (year, bval(row, "rank") == RANK_PREFERRED)
    return out


def choose_year(statements: dict[str, tuple[int, bool]], tolerance: int,
                prefer_rank: bool = False, refound_gap: int | None = None) -> tuple[int | None, str | None]:
    """Earliest exact year. With prefer_rank, preferred-rank years that agree within
    `tolerance` win and normal-rank re-founding years are ignored (Nintendo 1889) —
    unless the preferred year is more than `refound_gap` years after another exact
    year (Torino FC 1906 / 2005): then it is a conflict ("refounded ..."). Without
    preferred years every value must agree within `tolerance`."""
    if not statements:
        return None, "none"
    preferred = sorted({y for y, p in statements.values() if p})
    if prefer_rank and preferred and preferred[-1] - preferred[0] <= tolerance:
        earlier = sorted({y for y, p in statements.values() if not p and y < preferred[0] - (refound_gap or 0)})
        if refound_gap is not None and earlier:
            return None, "refounded " + " / ".join(str(y) for y in earlier + preferred)
        return preferred[0], None
    years = sorted({y for y, _ in statements.values()})
    if years[-1] - years[0] > tolerance:
        return None, " / ".join(str(y) for y in years)
    return min(preferred or years), None


def collect_labels(rows: list[dict]) -> dict[str, dict[str, dict]]:
    """qid -> {value IRI: {label (en > mul), iso}}."""
    out: dict[str, dict[str, dict]] = {}
    for row in rows:
        qid = qid_of(bval(row, "item"))
        label = (bval(row, "valLabel") or "").strip()
        if not qid or not label:
            continue
        rec = out.setdefault(qid, {}).setdefault(bval(row, "val") or label, {})
        take_label(rec, label, bval_lang(row, "valLabel"))
        if bval(row, "iso"):
            rec["iso"] = (bval(row, "iso") or "").strip().upper()
    return out


def label_list(found: dict[str, dict[str, dict]], qid: str) -> list[str]:
    return sorted({r["label"] for r in found.get(qid, {}).values()})


def country_names(found: dict[str, dict[str, dict]], qid: str,
                  iso_to_name: dict[str, str], counter: dict) -> list[tuple[str, str, bool]]:
    """[(short name, ISO or '', historical)]: REST Countries short name when the ISO code
    maps; historical states without a code (Kingdom of Prussia) map to today's country."""
    out = []
    for rec in found.get(qid, {}).values():
        iso, historical = rec.get("iso", ""), False
        if not iso_to_name.get(iso):
            key = re.sub(r"[‐-―−]", "-", rec["label"].casefold())
            iso, historical = HISTORICAL_COUNTRY_ISO.get(key, ""), True
        short = iso_to_name.get(iso)
        if not short:
            counter["unmapped"] = counter.get("unmapped", 0) + 1
        out.append((short or rec["label"], iso if short else "", historical and bool(short)))
    return sorted(set(out))


def place_of(countries: list[tuple]) -> str:
    """One country; two short ones at most ("USA / UK"). Present-day ISO countries first;
    a historical state counts only when no present-day country is given (Baku State
    University: Azerbaijan, not "Azerbaijan / Russia")."""
    if not countries:
        return ""
    modern = sorted({c[0] for c in countries if c[1] and not (len(c) > 2 and c[2])})
    historical = sorted({c[0] for c in countries if c[1] and len(c) > 2 and c[2]})
    names = modern or historical or sorted({c[0] for c in countries})
    if len(names) == 1:
        return names[0]
    ordered = [c for c in SHORT_COUNTRY_ORDER if c in names] + [n for n in names if n not in SHORT_COUNTRY_ORDER]
    return " / ".join(ordered[:2])


def person_place(citizenship: list[tuple], birth: list[tuple]) -> str:
    """Country of citizenship (P27, historical states mapped to today's country):
    one -> it; several -> the birth country (P19/P17) if among them, else the only
    present-day one; none -> the birth country."""
    cit = sorted({c[0] for c in citizenship if c[1]})
    modern = sorted({c[0] for c in citizenship if c[1] and not c[2]})
    born = sorted({c[0] for c in birth if c[1]})
    if len(cit) == 1:
        return cit[0]
    if len(cit) > 1:
        shared = [b for b in born if b in cit]
        if len(shared) == 1:
            return shared[0]
        if len(modern) == 1:
            return modern[0]
        return place_of([(c, "ISO", False) for c in (modern or cit)])
    return born[0] if len(born) == 1 else ""


def class_problem(labels: list[str], rules) -> tuple[str, str] | None:
    """First (reason, label) whose pattern matches a P31 label, unless the rule's
    exemption pattern matches any label of the item (a university that is also a
    research institute)."""
    for rule in rules:
        reason, pattern = rule[0], rule[1]
        exempt = rule[2] if len(rule) > 2 else None
        if exempt and any(re.search(exempt, t.casefold()) for t in labels):
            continue
        hit = next((t for t in labels if re.search(pattern, t.casefold())), None)
        if hit:
            return reason, hit
    return None


def sector_of(industries: list[str]) -> str:
    for pattern, short in SECTOR_RULES:
        if any(re.search(pattern, text.casefold()) for text in industries):
            return short
    return ""


def occupation_of(occupations: list[str], qid: str | None = None) -> str:
    texts = [o.casefold() for o in occupations]
    if qid in PHILOSOPHER_FIRST_QIDS and any(re.search(r"^(political |moral )?philosopher$", t) for t in texts):
        return "Philosopher"
    fields = {name for name, pattern in OCCUPATION_FIELDS if any(re.search(pattern, t) for t in texts)}
    if {"art", "engineering"} <= fields and len(fields) >= 3:
        return "Polymath"
    for pattern, short in OCCUPATION_RULES:
        if any(re.search(pattern, t) for t in texts):
            return short
    return ""


def position_denied(position: str, country_names: set[str]) -> bool:
    text = position.casefold().strip()
    if re.search(POSITION_DENY, text):
        return True
    m = re.match(r"^president of (the )?(.+)$", text)
    if not m:
        return False
    place = m.group(2).strip()
    return place in country_names or bool(re.search(PRESIDENT_STATE_RE, place))


def person_problem(occupations: list[str], positions: list[str],
                   country_names: set[str] = frozenset()) -> tuple[str, str] | None:
    hit = first_rule_match(occupations, OCCUPATION_STRONG_DENY)
    if hit:
        return hit
    pos = next((p for p in positions if position_denied(p, country_names)), None)
    if pos:
        return "Head of state or government (P39)", pos
    allowed = [o for o in occupations if any(re.search(p, o.casefold()) for p, _ in OCCUPATION_RULES)]
    if not allowed:
        return ("No occupation in science, arts, literature, music, philosophy, sport, exploration, "
                "film, business or history (P106)"), ", ".join(occupations[:3]) or "none"
    if any(re.search(r"astronaut|cosmonaut", o.casefold()) for o in occupations):
        return None                     # space travel is exploration: a military rank is not politics
    weak = [o for o in occupations if re.search(OCCUPATION_WEAK_DENY, o.casefold())]
    if len(weak) >= len(allowed):
        return "Mainly a political, military or religious figure (P106)", ", ".join(weak[:3])
    return None


# --------------------------------------------------------------------------
# One category: stage 1 index -> Python filters -> stage 2 flat VALUES -> checks
# --------------------------------------------------------------------------
def build_category(store: RawStore, cid: str, iso_to_name: dict[str, str]) -> dict:
    spec = CATEGORIES[cid]
    marker, noun, prop = spec["marker"], spec["noun"], spec["yearProp"]
    print(f"Fetching the {noun} index (QID, sitelinks, label) from QLever...", flush=True)
    rows = run_sparql_sitelinks(store, f"qlever-{marker}-index", f"qlever-{marker}-index.json",
                                f"QLever Wikidata SPARQL: {noun} index (QID, sitelinks, label)",
                                index_query(spec))
    items = collect_index(rows)
    rivals = rival_names(list(items.values()), spec["minSitelinks"], RIVAL_RATIO)
    ranked = sorted(items.values(), key=lambda x: (-x["sitelinks"], x["label"]))
    exclusions: dict[str, list[str]] = {}

    # Stage 1 decisions in Python (no query); stage 2 only for the top <= 200 left.
    candidates = []
    for it in ranked:
        problem = stage1_problem(cid, it["label"])
        documented = DOCUMENTED_EXCLUSIONS.get(cid, {}).get(it["qid"])
        if documented:
            add_exclusion(exclusions, f"Documented exception: {documented}", f"{it['label']} {it['qid']}")
            continue
        if problem:
            add_exclusion(exclusions, problem, it["label"])
            continue
        if it["qid"] in rivals:
            add_exclusion(exclusions, f"Same name as another {noun} with ≥ {RIVAL_RATIO:.0%} of its "
                          f"sitelinks (ambiguous; both excluded)", f"{it['label']} {it['qid']}")
            continue
        candidates.append(it)
        if len(candidates) == spec["detailLimit"]:
            break
    print(f"Fetching {prop} for the top {len(candidates)} {noun} candidates...", flush=True)
    stage2 = Stage2(store, marker, noun)
    years = collect_years(stage2.run(prop.lower(), lambda v: year_query(marker, prop, v),
                                     [c["qid"] for c in candidates]))
    lo, hi = spec["range"]
    dated = []
    for c in candidates:
        year, problem = choose_year(years.get(c["qid"], {}), spec["conflict"], spec["preferRank"],
                                    spec.get("refoundGap"))
        if problem == "none":
            add_exclusion(exclusions, f"No exact year ({prop}, time precision ≥ 9)", c["label"])
        elif problem.startswith("refounded ") if problem else False:
            add_exclusion(exclusions, f"Preferred {prop} more than {spec['refoundGap']} years after an earlier "
                          f"exact year (re-founded; conflict)", f"{c['label']} {problem[10:]}")
        elif problem:
            add_exclusion(exclusions, f"{prop} values differ by more than {spec['conflict']} "
                          f"year{'s' if spec['conflict'] > 1 else ''}", f"{c['label']} {problem}")
        elif not lo <= year <= hi:
            add_exclusion(exclusions, f"Year outside {lo}–{hi}", f"{c['label']} {year}")
        else:
            dated.append({**c, "value": year})

    # The other properties only for the dated candidates, again one flat query each.
    qids = [c["qid"] for c in dated]
    ended = set()
    if spec["dissolved"]:
        ended = {qid_of(bval(r, "item")) for r in stage2.run("p576", lambda v: exists_query(marker, "P576", v),
                                                              qids)}
    statements: dict[str, int] = {}
    statements_note = ""
    if spec["minStatements"]:
        for r in stage2.run("statements", lambda v: statements_query(marker, v), qids):
            n = to_float(bval(r, "stmts"))
            if qid_of(bval(r, "item")) and n is not None:
                statements[qid_of(bval(r, "item"))] = int(n)
        statements_note = (f"Statements filter (wikibase:statements ≥ {spec['minStatements']}): "
                           + (f"{len(statements)} of {len(qids)} counts received" if statements else
                              "no counts returned — filter skipped safely"))
    labels = {lp: collect_labels(stage2.run(lp.lower(), lambda v, lp=lp: label_query(marker, lp, v), qids))
              for lp in spec["labelProps"]}
    cp = spec["countryProp"]
    countries = collect_labels(stage2.run(cp.lower(), lambda v: country_query(marker, cp.lower(),
                                                                              f"wdt:{cp}", v), qids))
    births = {}
    if spec.get("birthCountry"):
        births = collect_labels(stage2.run("p19-p17", lambda v: country_query(marker, "p19-p17",
                                                                              "wdt:P19/wdt:P17", v), qids))
    counter: dict = {}
    chosen = []
    for c in dated:
        qid, label = c["qid"], c["label"]
        if qid in ended:
            add_exclusion(exclusions, "Dissolved or closed (P576)", label)
            continue
        if statements and qid in statements and statements[qid] < spec["minStatements"]:
            add_exclusion(exclusions, f"Few Wikidata statements (< {spec['minStatements']}): sitelinks "
                          f"inflated by bot-made articles", f"{label} {statements[qid]}")
            continue
        hit = class_problem(label_list(labels["P31"], qid), CLASS_DENY[cid])
        if hit:
            add_exclusion(exclusions, hit[0], f"{label}: {hit[1]}")
            continue
        place = place_of(country_names(countries, qid, iso_to_name, counter))
        if cid == "famous-people-born":
            occupations = label_list(labels["P106"], qid)
            problem = person_problem(occupations, label_list(labels["P39"], qid),
                                     {n.casefold() for n in iso_to_name.values()})
            if problem:
                add_exclusion(exclusions, problem[0], f"{label}: {problem[1]}")
                continue
            place = person_place(country_names(countries, qid, iso_to_name, counter),
                                 country_names(births, qid, iso_to_name, counter))
            sub = " · ".join(x for x in (occupation_of(occupations, qid), place) if x)
        elif cid == "companies-founded":
            sub = " · ".join(x for x in (sector_of(label_list(labels["P452"], qid)), place) if x)
            if not sub:
                add_exclusion(exclusions, "No sector (P452) or country (P17)", label)
                continue
        else:
            if not place:
                add_exclusion(exclusions, "No country (P17)", label)
                continue
            sub = place
        if re.search(r"\d", sub) or PAREN_RE.search(sub):
            add_exclusion(exclusions, "Sub text with digits or parentheses", f"{label}: {sub}")
            continue
        chosen.append({**c, "sub": sub})
        if len(chosen) == spec["target"]:
            break
    items_out = [{
        "id": c["qid"],
        "label": c["label"],
        "sub": c["sub"],
        "value": c["value"],
        "display": fmt_year(c["value"]),
        "sourceRef": f"Wikidata {c['qid']} {prop}",
    } for c in chosen]
    return {"items": items_out, "exclusions": exclusions, "statementsNote": statements_note,
            "trace": {"index": items, "rank": {it["qid"]: n for n, it in enumerate(ranked, 1)},
                      "candidates": {c["qid"] for c in candidates}, "dated": set(qids),
                      "p31": labels["P31"]},
            "stats": {"rows": len(rows), "titles": len(items), "detailed": len(candidates),
                      "dated": len(dated), "queries": stage2.queries, "asked": stage2.asked,
                      "unmapped": counter.get("unmapped", 0),
                      "minSitelinks": min((c["sitelinks"] for c in chosen), default=0)}}


# --------------------------------------------------------------------------
# Category files and validation
# --------------------------------------------------------------------------
def make_category(cid: str, source_note: str, sources: list[dict], items: list[dict],
                  generated_at: str) -> dict:
    spec = CATEGORIES[cid]
    ordered = sorted(items, key=lambda x: (x["value"], x["label"]))
    return {
        "id": cid,
        "group": GROUP,
        "title": spec["title"],
        "prompt": spec["prompt"],
        "unit": "year",
        "normalSort": "asc",
        "directions": dict(DIRECTIONS),
        "drawRules": dict(DRAW_RULES),
        "sourceNote": source_note,
        "sources": sources,
        "generatedAt": generated_at,
        "generator": GENERATOR,
        "itemCount": len(ordered),
        "items": ordered,
    }


def _walk_empty(value, path: str, errors: list[str]) -> None:
    if value is None:
        errors.append(f"{path}: null")
    elif isinstance(value, str):
        if not value.strip():
            errors.append(f"{path}: empty text")
    elif isinstance(value, float):
        if not math.isfinite(value):
            errors.append(f"{path}: not a finite number")
    elif isinstance(value, dict):
        if not value:
            errors.append(f"{path}: empty object")
        for k, v in value.items():
            _walk_empty(v, f"{path}.{k}", errors)
    elif isinstance(value, list):
        if not value:
            errors.append(f"{path}: empty list")
        for i, v in enumerate(value):
            _walk_empty(v, f"{path}[{i}]", errors)


def validate_category(cat: dict) -> list[str]:
    errors: list[str] = []
    cid = cat.get("id")
    _walk_empty(cat, cid or "category", errors)
    if cid not in CATEGORIES:
        return errors + [f"unknown category id: {cid}"]
    spec = CATEGORIES[cid]
    if cat.get("normalSort") != "asc":
        errors.append("normalSort must be 'asc'")
    if cat.get("drawRules") != DRAW_RULES:
        errors.append("drawRules do not match the category specification")
    if cat.get("directions") != DIRECTIONS:
        errors.append("directions do not match the category specification")
    items = cat.get("items") or []
    lo, hi = spec["count"]
    if not lo <= len(items) <= hi:
        errors.append(f"item count {len(items)} is outside {lo}-{hi}")
    if cat.get("itemCount") != len(items):
        errors.append("itemCount does not match items")
    ylo, yhi = spec["range"]
    ids, labels = set(), set()
    for i, item in enumerate(items):
        for key in ("id", "label", "sub", "display", "sourceRef"):
            if not isinstance(item.get(key), str) or not item[key].strip():
                errors.append(f"items[{i}].{key}: missing or not text")
        value = item.get("value")
        if isinstance(value, bool) or not isinstance(value, int):
            errors.append(f"items[{i}].value: must be a whole number")
            continue
        label, sub = str(item.get("label", "")), str(item.get("sub", ""))
        if item.get("display") != fmt_year(value):
            errors.append(f"items[{i}].display does not match the value")
        if not ylo <= value <= yhi:
            errors.append(f"items[{i}].value outside {ylo}..{yhi}: {value}")
        if PAREN_RE.search(label):
            errors.append(f"items[{i}].label contains parentheses: {label}")
        if YEAR_IN_NAME_RE.search(label):
            errors.append(f"items[{i}].label contains a year: {label}")
        if re.search(r"\d", sub) or PAREN_RE.search(sub):
            errors.append(f"items[{i}].sub contains digits or parentheses: {sub}")
        if item.get("sourceRef") != f"Wikidata {item.get('id')} {spec['yearProp']}":
            errors.append(f"items[{i}].sourceRef does not match the id and property")
        if item.get("id") in ids:
            errors.append(f"items[{i}].id duplicated: {item.get('id')}")
        ids.add(item.get("id"))
        if label.casefold() in labels:
            errors.append(f"items[{i}].label duplicated: {label}")
        labels.add(label.casefold())
    return errors


# --------------------------------------------------------------------------
# Report
# --------------------------------------------------------------------------
def md(text) -> str:
    return str(text).replace("|", "\\|").replace("\n", " ")


def item_table(items: list[dict], title: str) -> list[str]:
    lines = [f"**{title}**", "", "| label | sub | display | sourceRef |", "|---|---|---|---|"]
    for it in items:
        lines.append(f"| {md(it['label'])} | {md(it['sub'])} | {md(it['display'])} | {md(it['sourceRef'])} |")
    return lines + [""]


def check_key(name: str) -> str:
    """'Apple Inc.' -> 'apple', 'Club Atlético Boca Juniors' -> 'boca juniors' (report checks only)."""
    text = unicodedata.normalize("NFKD", name).encode("ascii", "ignore").decode().casefold()
    words = re.findall(r"[a-z0-9]+", text)
    return " ".join(w for w in words if w not in CHECK_STOPWORDS)


def find_label(items: list[dict], name: str, qid: str | None = None) -> dict | None:
    """By QID first (Real Madrid Club de Fútbol = Q8682), then by loosely matched name."""
    if qid:
        hit = next((it for it in items if it["id"] == qid), None)
        if hit:
            return hit
    key = check_key(name)
    return next((it for it in items if check_key(it["label"]) == key), None)


def exclusion_for_label(exclusions: dict, label: str) -> str | None:
    for reason, entries in sorted(exclusions.items()):
        for entry in entries:
            if entry == label or entry.startswith(label + " ") or entry.startswith(label + ":"):
                return f"{reason} — {entry}"
    return None


def trace_missing(store: RawStore, cid: str, result: dict,
                  missing: list[tuple[str, str | None]]) -> list[dict]:
    """QID, P31 and reason for key items that are not in the pool. Uses what the run
    already fetched; one small VALUES query only for configured QIDs that were not even
    in the stage-1 index. A failed trace query never fails the run."""
    spec, tr = CATEGORIES[cid], result["trace"]
    index, out, ask = tr["index"], [], []
    for name, qid in missing:
        rec = index.get(qid) if qid else None
        if rec is None:
            hits = [r for r in index.values() if check_key(r["label"]) == check_key(name)]
            rec = max(hits, key=lambda r: r["sitelinks"]) if hits else None
        if rec is None:
            entry = {"name": name, "qid": qid or "–", "label": "–", "p31": "–",
                     "reason": "not in the stage-1 index (no QID configured for a trace query)"}
            if qid:
                ask.append(qid)
            out.append(entry)
            continue
        q = rec["qid"]
        reason = exclusion_for_label(result["exclusions"], rec["label"])
        if not reason:
            if q not in tr["candidates"]:
                reason = (f"ranked #{tr['rank'].get(q, '?')} in the stage-1 index; stage 2 asks only "
                          f"the top {spec['detailLimit']} candidates")
            elif q in tr["dated"]:
                reason = f"passed every check, but the pool was already full ({spec['target']} items)"
            else:
                reason = "no reason recorded"
        out.append({"name": name, "qid": q, "label": rec["label"],
                    "p31": ", ".join(label_list(tr["p31"], q)) or "not asked (no exact year in range)",
                    "reason": reason})
    if not ask:
        return out
    marker = spec["marker"]
    try:
        rows, _ = run_sparql(store, f"qlever-{marker}-trace:1", f"qlever-{marker}-trace.json",
                             f"QLever Wikidata SPARQL: missing key {spec['noun']} trace ({len(ask)} QIDs)",
                             trace_query(marker, values_clause("item", ask)))
    except (FetchError, DataError) as exc:
        for entry in out:
            if entry["qid"] in ask:
                entry["reason"] = f"not in the stage-1 index; trace query failed: {str(exc)[:160]}"
        return out
    found: dict[str, dict] = {}
    for row in rows:
        q = qid_of(bval(row, "item"))
        if not q:
            continue
        rec = found.setdefault(q, {"label": "", "sl": None, "cls": set()})
        take_label(rec, (bval(row, "label") or "").strip(), bval_lang(row, "label"))
        if to_float(bval(row, "sl")) is not None:
            rec["sl"] = int(to_float(bval(row, "sl")))
        if bval(row, "clsLabel"):
            rec["cls"].add(bval(row, "clsLabel").strip())
    for entry in out:
        q = entry["qid"]
        if q not in ask:
            continue
        rec = found.get(q)
        if rec is None:
            entry["reason"] = "not in the stage-1 index; QID not found on QLever"
            continue
        entry["label"], entry["p31"] = rec["label"] or "–", ", ".join(sorted(rec["cls"])) or "none"
        if rec["sl"] is not None and rec["sl"] < spec["minSitelinks"]:
            entry["reason"] = (f"not in the stage-1 index: {rec['sl']} sitelinks, below the floor of "
                               f"{spec['minSitelinks']}")
        else:
            entry["reason"] = ("not in the stage-1 index: none of its P31 classes is in the class list "
                               + " / ".join(spec["classes"]))
    return out


def category_section(cat: dict, info: dict, rng: random.Random) -> list[str]:
    items = cat["items"]
    lo, hi = CATEGORIES[cat["id"]]["count"]
    lines = [f"### {cat['id']} — {cat['title']}", "",
             f"- Items: **{len(items)}** (allowed {lo}–{hi})",
             f"- sourceNote: {cat['sourceNote']}",
             f"- drawRules: `{json.dumps(cat['drawRules'])}`",
             f"- normalSort: `{cat['normalSort']}` (asc: {cat['directions']['asc']}; "
             f"desc: {cat['directions']['desc']})"]
    lines += [f"- {n}" for n in info.get("notes", [])] + [""]
    lines += ["**Key item check**", "", "| check | result | item |", "|---|---|---|"]
    for name, found, why, level in info["checks"]:
        if found:
            lines.append(f"| {md(name)} | PASS | {md(found['label'])} — {md(found['sub'])} — "
                         f"{md(found['display'])} |")
        else:
            lines.append(f"| {md(name)} | {'FAIL' if level == 'key' else 'INFO'} | not in pool"
                         + (f": {md(why)}" if why else " (not in the stage-1 index or below the cut)") + " |")
    if info.get("trace"):
        lines += ["", "**Missing key item trace**", "", "| check | QID | label | P31 | reason |",
                  "|---|---|---|---|---|"]
        for t in info["trace"]:
            lines.append(f"| {md(t['name'])} | {md(t['qid'])} | {md(t['label'])} | {md(t['p31'])} | "
                         f"{md(t['reason'])} |")
    lines += ["", "**Must-be-excluded check**", "", "| item | result |", "|---|---|"]
    for name, found in info["absent"]:
        lines.append(f"| {md(name)} | " + (f"FAIL — still in pool ({md(found['display'])})"
                                            if found else "PASS — not in pool") + " |")
    lines.append("")
    if items:
        by_value = sorted(items, key=lambda x: (x["value"], x["label"]))
        lines += item_table(by_value[:3], "Lowest 3")
        lines += item_table(list(reversed(by_value[-3:])), "Highest 3")
        lines += item_table(rng.sample(items, min(6, len(items))), "Random 6 samples")
    exclusions = info.get("exclusions") or {}
    if exclusions:
        lines += ["**Excluded during verification (not draw-rule related)**", ""]
        for reason, names in sorted(exclusions.items()):
            shown = ", ".join(names[:25]) + (f", … (+{len(names) - 25} more)" if len(names) > 25 else "")
            lines.append(f"- {md(reason)}: {len(names)} — {md(shown)}")
        lines.append("")
    errors = info.get("errors") or []
    if errors:
        lines.append(f"**Null/broken record test: FAIL ({len(errors)} problems)**")
        lines += [f"- {md(e)}" for e in errors[:30]]
    else:
        lines.append("**Null/broken record test: PASS — 0 null or broken records**")
    return lines + [""]


def write_report(path: Path, generated_at: str, store: RawStore, sections: list[tuple[dict, dict]],
                 status: str, warnings: list[str], failure: str | None) -> None:
    lines = ["# SixUp — Group 4A (World: Companies, Universities, Football Clubs, People) "
             "Verification Report", "",
             f"- Status: **{status}**", f"- Generated (UTC): {generated_at}",
             f"- Generator: {GENERATOR}",
             "- Pool rule: no item is removed for small gaps or equal values; "
             "the game engine applies `drawRules` when drawing cards.",
             "- Years: only Wikidata time precision ≥ 9 (exact year).",
             f"- QLever: light stage-1 index per category; stage 2 for the top ≤ {DETAIL_LIMIT} "
             f"candidates only (people: {CATEGORIES['famous-people-born']['detailLimit']}), one flat "
             f"VALUES query per property (≤ {VALUES_BATCH} QIDs, no UNION).",
             ""]
    if failure:
        lines += ["## Failure", "", "```", failure.strip()[-3000:], "```", ""]
    if warnings:
        lines += ["## Warnings", ""] + [f"- {md(w)}" for w in warnings] + [""]
    if sections:
        lines += ["## Summary", "", "| category | items | allowed | drawRules | null/broken |",
                  "|---|---|---|---|---|"]
        for cat, info in sections:
            lo, hi = CATEGORIES[cat["id"]]["count"]
            result = "0 (PASS)" if not info.get("errors") else f"{len(info['errors'])} (FAIL)"
            lines.append(f"| {cat['id']} | {len(cat['items'])} | {lo}–{hi} | "
                         f"`{json.dumps(cat['drawRules'])}` | {result} |")
        lines.append("")
    lines += ["## Raw source digests (data/raw/ is not committed)", "",
              "| source | retrieved (UTC) | bytes | SHA-256 |", "|---|---|---|---|"]
    for rec in store.records.values():
        lines.append(f"| {md(rec['name'])} | {rec['retrievedAt']} | {rec['bytes']:,} | `{rec['sha256']}` |")
    if not store.records:
        lines.append("| (no source was fetched) | – | – | – |")
    lines.append("")
    if store.sparql_log:
        lines += ["## SPARQL attempts (QLever)", ""] + [f"- {md(e)}" for e in store.sparql_log] + [""]
    if sections:
        lines += ["## Categories", ""]
        for cat, info in sections:
            lines += category_section(cat, info, random.Random(f"{generated_at[:10]}-{cat['id']}"))
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text("\n".join(lines).rstrip() + "\n", encoding="utf-8")


# --------------------------------------------------------------------------
# Main
# --------------------------------------------------------------------------
SOURCE_NOTES = {
    "companies-founded": (
        "Founding year — Wikidata P571 (inception, exact year; preferred-rank years first, else all "
        "values within 2 years) via QLever; sector P452 and country P17 (REST Countries short names). "
        "Businesses, companies, public companies, enterprises, multinationals, conglomerates and "
        "corporations (P31 Q4830453 / Q783794 / Q891723 / Q6881511 / Q161726 / Q778575 / Q167037) "
        "with ≥ {min} sitelinks, founded {lo}–{hi}; dissolved companies (P576), government bodies, "
        "universities, sports clubs, political parties, newspapers and other media outlets, websites "
        "and online databases, names with a year or parentheses and same-named rivals excluded. "
        "Retrieved {day}."),
    "universities-founded": (
        "Founding year — Wikidata P571 (inception, exact year; preferred-rank years first, else all "
        "values within 2 years) via QLever; country P17 (REST Countries short names). Universities "
        "(P31 Q3918 / Q875538 / Q902104 / Q15936437 / Q23002054 / Q62078547) with ≥ {min} sitelinks, "
        "founded {lo}–{hi}; closed universities (P576), faculties, departments, schools, pure "
        "research institutes and university systems, names with a year or parentheses and same-named "
        "rivals excluded. Retrieved {day}."),
    "football-clubs-founded": (
        "Founding year — Wikidata P571 (inception, exact year, all values within 2 years) via QLever; "
        "country P17 (REST Countries short names). Association football clubs and men's teams "
        "(P31 Q476028 / Q15944511 / Q103229495) with ≥ {min} sitelinks and ≥ 55 Wikidata statements "
        "(bot-inflated sitelinks), founded {lo}–{hi}; national teams, women's, youth and reserve "
        "teams, dissolved clubs (P576), names with a four-digit year or parentheses and same-named "
        "rivals excluded; a preferred founding year more than 20 years after an earlier one "
        "(re-founded club) counts as a conflict. Retrieved {day}."),
    "famous-people-born": (
        "Birth year — Wikidata P569 (date of birth, exact year, all values within 1 year) via QLever; "
        "occupation P106 and country of citizenship P27 (historical states mapped to today's "
        "country; else country of the place of birth P19/P17; REST Countries short names). Humans "
        "(P31 Q5) with ≥ {min} sitelinks and ≥ 75 Wikidata statements, born {lo}–{hi}, "
        "whose occupations are in science, arts, literature, music, philosophy, sport, exploration, "
        "film, business or history; heads of state or government (P39), monarchs, dictators, "
        "revolutionaries, religious figures, mainly political or military figures, fictional or "
        "legendary figures, same-named rivals and documented sitelink anomalies excluded. Retrieved {day}."),
}


def build_all(store: RawStore, generated_at: str, warnings: list[str]) -> list[tuple[dict, dict]]:
    day = generated_at[:10]
    iso_to_name = fetch_rest_countries(store)
    sections = []
    for cid in CATEGORY_IDS:
        spec = CATEGORIES[cid]
        result = build_category(store, cid, iso_to_name)
        lo, hi = spec["range"]
        note = SOURCE_NOTES[cid].format(min=spec["minSitelinks"], lo=lo, hi=hi, day=day)
        sources = [dict(rec) for key, rec in store.records.items()
                   if key.startswith(f"qlever-{spec['marker']}-")] + store.pick("rest")
        cat = make_category(cid, note, sources, result["items"], generated_at)
        found_by = {name: find_label(cat["items"], name, qid) for name, qid, _ in REPORT_CHECKS[cid]}
        trace = trace_missing(store, cid, result,
                              [(name, qid) for name, qid, _ in REPORT_CHECKS[cid] if not found_by[name]])
        reasons = {t["name"]: t["reason"] for t in trace}
        checks = []
        for name, _, level in REPORT_CHECKS[cid]:
            found, why = found_by[name], reasons.get(name)
            if not found and level == "key":
                warnings.append(f"{cid} check: '{name}' is not in the pool ({why})")
            checks.append((name, found, why, level))
        absent = []
        for name in REPORT_ABSENT_CHECKS[cid]:
            found = find_label(cat["items"], name)
            if found:
                warnings.append(f"{cid} check: '{name}' must not be in the pool")
            absent.append((name, found))
        st = result["stats"]
        asked = ", ".join(f"{k.upper()} {v}" for k, v in st["asked"].items())
        info = {"checks": checks, "absent": absent, "exclusions": result["exclusions"], "trace": trace,
                "notes": [f"Stage 1 index rows: {st['rows']}; distinct items: {st['titles']}; stage 2 "
                          f"asked for the top {st['detailed']} only (limit {spec['detailLimit']}); exact year in range: {st['dated']}; "
                          f"lowest kept sitelinks: {st['minSitelinks']}",
                          f"Stage 2: {st['queries']} flat VALUES query(ies), no UNION "
                          f"(QIDs asked per property: {asked}); {st['unmapped']} country entries "
                          f"without an ISO or historical-state match kept the Wikidata label"]
                + ([result["statementsNote"]] if result["statementsNote"] else [])}
        info["errors"] = validate_category(cat)
        sections.append((cat, info))
    return sections


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("--root", default=str(Path(__file__).resolve().parent.parent))
    args = parser.parse_args(argv)
    root = Path(args.root)
    generated_at = utc_now_iso()
    store = RawStore(root)
    warnings: list[str] = []
    report = root / "data" / "reports" / f"{GROUP}-report.md"
    sections: list[tuple[dict, dict]] = []
    try:
        sections = build_all(store, generated_at, warnings)
        failed = [cat["id"] for cat, info in sections if info["errors"]]
        if failed:
            raise DataError("Validation failed for: " + ", ".join(failed) + "; " + " | ".join(
                f"{cat['id']}: {e}" for cat, info in sections for e in info["errors"][:5]))
    except Exception:
        failure = traceback.format_exc()
        print(failure, file=sys.stderr, flush=True)
        write_report(report, generated_at, store, sections, "FAILED — no category file was written",
                     warnings, failure)
        return 1
    out_dir = root / "data" / "categories"
    out_dir.mkdir(parents=True, exist_ok=True)
    for cat, _ in sections:
        (out_dir / f"{cat['id']}.json").write_text(
            json.dumps(cat, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
        print(f"Wrote data/categories/{cat['id']}.json ({cat['itemCount']} items)", flush=True)
    status = "PASSED" if not warnings else "PASSED with warnings"
    write_report(report, generated_at, store, sections, status, warnings, None)
    print(f"Wrote data/reports/{GROUP}-report.md — {status}", flush=True)
    return 0


if __name__ == "__main__":
    sys.exit(main())
