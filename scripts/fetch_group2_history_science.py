#!/usr/bin/env python3
"""SixUp - Phase 3, Group 2 (history, science and architecture): verified data pool builder.

Builds six category files in data/categories/ and one verification report in
data/reports/, using only the Python standard library.

Rules this script follows (docs/data-pipeline-standards.md):
  * No data is written from memory. Every value is fetched live at run time.
  * Allowed hosts: qlever.dev (Wikidata via QLever), pubchem.ncbi.nlm.nih.gov
    (official PubChem periodic table) and gitlab.com (REST Countries source
    file, for short country names). en.wikipedia.org, www.wikidata.org and
    query.wikidata.org are never contacted. (Wikidata IRIs such as
    http://www.wikidata.org/entity/ appear in SPARQL PREFIX lines only as RDF
    identifiers; they are not network addresses.)
  * Sitelinks: the direct predicate `?item wikibase:sitelinks ?n` is primary;
    `^schema:about/wikibase:sitelinks` is tried once only as a fallback.
  * Fail fast: every HTTP request has a 25 s limit and at most 2 short retries.
  * Pool vs. game engine: items are NOT removed because of small gaps or equal
    values. Gap/equality rules are written into each file as "drawRules".
  * No empty or null metadata. All texts are plain English.

Dates: Wikidata's RDF export (used by QLever) writes BCE years with
astronomical numbering (XSD 1.1): year 0000 is 1 BCE and -0043 is 44 BCE. This
script converts them to historical years, so 44 BCE is stored as -44.

Data-trap rules added in v1.1 (see data/reports/group2-report.md of 2026-12-15):
  * landmarks-height: heights are typed by their qualifiers (architectural /
    unqualified / tip / statue / pedestal). A qualifier without an English label
    is never read as "unqualified" any more (cause of the 453 m Empire State
    Building value). A main height above the stated antenna/tip height is a
    source conflict. Statues with several differing heights (statue vs.
    pedestal) are excluded. Generic or shared names (e.g. "Olympiastadion")
    are excluded.
  * landmarks: only real structures stay (P31 must name a building, tower,
    palace, temple, stadium, monument ...). Settlements, countries,
    micronations, airports and spaceports are always excluded.
  * landmarks-built: an official opening (P1619) more than 50 years after the
    inception (P571) is treated as a later reopening (Notre-Dame 2024), so P571
    is used; with several openings the earliest one is used.
  * historical-events: the start year (P580) is used for multi-year events
    that have both a start (P580) and an end (P582). Mythological events,
    years before 776 BCE or after 2020, genocides, massacres and
    assassination attempts, and names longer than 45 characters are excluded.
  * inventions: diseases, viruses, food, drink, clothing, places and policies
    are excluded; the query also covers dated subclasses of tool, machine and
    device.
  * Labels in these four categories start with a capital letter
    ("penicillin" -> "Penicillin"; "iPhone" and "eBay" are kept as they are).
  * Missing key items are traced live (classes, dates, exclusion reason) and
    the trace is written to the report.

QLever query budget (v1.2): qlever.dev allows 30 s of query time per 60 s.
  * No global rdfs:label search: shared names are found among rows already
    fetched, generic names by a local pattern.
  * Class (P31) lookups go only to the top candidates (solar: 150, one batch).
  * HTTP 429 asking for <= 35 s is waited out (N + 2 s, within the retry
    budget); a longer requested wait fails fast.

Usage:
  python scripts/fetch_group2_history_science.py [--root PATH]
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
import statistics
import sys
import time
import traceback
import urllib.error
import urllib.parse
import urllib.request
from pathlib import Path

SCRIPT_VERSION = "1.2.2"
GROUP = "group2"
GENERATOR = f"scripts/fetch_group2_history_science.py v{SCRIPT_VERSION}"

# --------------------------------------------------------------------------
# Network settings (fail-fast)
# --------------------------------------------------------------------------
HTTP_TIMEOUT_S = 25
HTTP_MAX_RETRIES = 2
RETRY_BACKOFF_S = (1.5, 3.0)
RETRYABLE_HTTP_CODES = {408, 425, 429, 500, 502, 503, 504}
# QLever allows 30 s of query time per 60 s window. A 429 that asks for a short wait
# ("Please retry in 15s" or Retry-After: 15) is honoured with N + 2 s; a longer wait
# (e.g. an hourly quota) fails fast. Waits still use the HTTP_MAX_RETRIES budget.
RATE_LIMIT_MAX_WAIT_S = 35
RATE_LIMIT_MARGIN_S = 2
RETRY_IN_RE = re.compile(r"retry in\s*(\d+(?:\.\d+)?)\s*s", re.IGNORECASE)
USER_AGENT = "SixUp-DataBuilder/1.0 (+https://github.com/nexxus61/sixup)"

ALLOWED_HOSTS = frozenset({"qlever.dev", "pubchem.ncbi.nlm.nih.gov", "gitlab.com"})
BLOCKED_HOSTS = frozenset({"en.wikipedia.org", "www.wikidata.org", "query.wikidata.org"})

QLEVER_URL = "https://qlever.dev/api/wikidata"
PUBCHEM_URL = "https://pubchem.ncbi.nlm.nih.gov/rest/pug/periodictable/JSON"
REST_COUNTRIES_URLS = (
    "https://gitlab.com/restcountries/restcountries/-/raw/master/"
    "src/main/resources/countriesV3.1.json",
    "https://gitlab.com/api/v4/projects/restcountries%2Frestcountries/repository/files/"
    "src%2Fmain%2Fresources%2FcountriesV3.1.json/raw?ref=master",
)

# --------------------------------------------------------------------------
# Selection settings
# --------------------------------------------------------------------------
ELEMENT_RANGE, ELEMENT_TARGET = (75, 85), 80
ELEMENT_MAX_ATOMIC_NUMBER = 103          # Z >= 104: superheavy synthetic elements (excluded)

SOLAR_RANGE, SOLAR_TARGET = (35, 50), 45
SOLAR_MIN_SITELINKS = 30
SOLAR_CONFLICT_PCT = 5.0                 # diameter sources conflict above this spread
SOLAR_TYPE_CANDIDATES = 150              # P31 asked only for the best-known bodies (one batch)

LANDMARK_HEIGHT_RANGE, LANDMARK_HEIGHT_TARGET = (100, 130), 120
LANDMARK_BUILT_RANGE, LANDMARK_BUILT_TARGET = (100, 130), 120
LANDMARK_MIN_SITELINKS = 35
LANDMARK_MIN_HEIGHT_M = 20
LANDMARK_CONFLICT_PCT = 1.0              # height sources conflict when the spread is
LANDMARK_CONFLICT_ABS_M = 2.0            # larger than max(1 % of height, 2 m)
LANDMARK_REOPEN_GAP_YEARS = 50           # P1619 this much later than P571 = later reopening
LANDMARK_NAME_SHARE_RATIO = 0.5          # same-named structure with >= 50 % of the sitelinks

EVENT_RANGE, EVENT_TARGET = (100, 130), 120
EVENT_MIN_SITELINKS = 40
EVENT_MIN_YEAR = -776                    # first Olympiad: earlier dates are legendary/unverifiable
EVENT_MAX_YEAR = 2020                    # newer events are too fresh for a casual global game
EVENT_MAX_LABEL_LEN = 45                 # longer names overflow small phone cards
VETTING_LOOKAHEAD = 20                   # extra candidates fetched per vetting batch

INVENTION_RANGE, INVENTION_TARGET = (80, 120), 120     # upper limit: Printing press fits
INVENTION_MIN_SITELINKS = 30
INVENTION_MIN_YEAR = 1400

MIN_TIME_PRECISION = 9                   # Wikidata precision 9 = year (8 = decade, 7 = century)
QID_BATCH = 150                          # QIDs per VALUES query (keeps GET URLs short)

DRAW_RULES = {
    "chemical-elements": {"allowEqual": False, "minGapAbs": 1},
    "solar-system-bodies": {"allowEqual": False, "minGapPct": 5},
    "landmarks-height": {"allowEqual": False, "minGapPct": 3},
    "landmarks-built": {"allowEqual": False, "minGapAbs": 1},
    "historical-events": {"allowEqual": False, "minGapAbs": 1},
    "inventions": {"allowEqual": False, "minGapAbs": 1},
}

# Wikidata vocabulary (identifiers only, not data values)
WD = "http://www.wikidata.org/entity/"
RANK_PREFERRED = "http://wikiba.se/ontology#PreferredRank"

SUN = "Q525"
PLANETS = {"Q308": "Mercury", "Q313": "Venus", "Q2": "Earth", "Q111": "Mars",
           "Q319": "Jupiter", "Q193": "Saturn", "Q324": "Uranus", "Q332": "Neptune"}
SOLAR_ANCHORS = (SUN, "Q405", "Q339") + tuple(PLANETS)        # + Moon, Pluto
ELEMENT_ANCHORS = (1, 2, 6, 7, 8, 26, 29, 47, 79, 80, 82, 92, 94)  # H He C N O Fe Cu Ag Au Hg Pb U Pu

LENGTH_UNITS_TO_M = {
    WD + "Q11573": 1.0,          # metre
    WD + "Q828224": 1000.0,      # kilometre
    WD + "Q174728": 0.01,        # centimetre
    WD + "Q3710": 0.3048,        # foot
    WD + "Q253276": 1609.344,    # mile
}

LANDMARK_ROOT_CLASSES = (
    "Q41176",    # building
    "Q811979",   # architectural structure
    "Q12518",    # tower
    "Q11303",    # skyscraper
    "Q179700",   # statue
    "Q860861",   # sculpture
    "Q4989906",  # monument
    "Q5003624",  # memorial
    "Q12516",    # pyramid
    "Q170980",   # obelisk
)
LANDMARK_EXCLUDED_CLASSES = (
    "Q12280",    # bridge (deck vs. tower height is ambiguous)
    "Q12323",    # dam
)

# Landmark class check on the item's own P31 classes (English labels).
# A class label counts as a "structure" when it names a kind of building or monument.
STRUCTURE_CLASS_RE = re.compile(
    r"\b(tower|skyscraper|high-rise|building|palace|castle|ch[aâ]teau|fortress|fort|"
    r"fortification|citadel|kremlin|temple|church|cathedral|basilica|chapel|mosque|minaret|"
    r"synagogue|monastery|abbey|priory|shrine|pagoda|stupa|gurdwara|mausoleum|tomb|pyramid|"
    r"obelisk|statue|sculpture|colossus|monument|memorial|arch|gate|wall|stadium|arena|"
    r"amphitheat\w*|theat(re|er)|opera house|concert hall|hall|lighthouse|campanile|column|"
    r"fountain|canal|tunnel|ferris wheel|observation wheel|dome|residence|house|manor|villa|"
    r"parliament|capitol|headquarters|hotel|station|observatory|megalith|henge|stone circle|"
    r"structure|mast|spire)s?\b")
# Always excluded, even when another P31 class is a structure (Sealand is also a sea fort).
# Only class labels that do not themselves name a structure are matched ("city gate" is fine).
LANDMARK_DENY_RULES = (
    ("Settlement, country or micronation (P31)",
     r"\b(city|town|village|hamlet|municipality|commune|settlement|metropolis|megacity|"
     r"urban area|capital|sovereign state|country|city-state|micronation|enclave|province|"
     r"region|district)\b"),
    ("Airport or spaceport (P31)",
     r"\b(airport|aerodrome|airfield|air base|heliport|spaceport|cosmodrome|launch site|"
     r"launch complex|space cent(er|re))\b"),
    ("Spacecraft (P31)", r"\b(space station|spacecraft|satellite|space probe|space telescope)\b"),
    ("Company, organisation or brand (P31)",
     r"\b(business|enterprise|company|public company|oil company|organi[sz]ation|corporation|"
     r"conglomerate|multinational|brand|franchise|chain)\b"),
)
STATUE_CLASS_RE = re.compile(r"\b(statue|sculpture|colossus)\b")
# A name without any place or proper noun ("Olympiastadion", "National Stadium",
# "City Hall", "Central Station", "Grand Mosque"): checked locally, no extra query.
GENERIC_LANDMARK_NAME_RE = re.compile(
    r"^(the\s+)?((olympic|national|central|grand|great|royal|old|new|main|city|state|"
    r"municipal|metropolitan|people's|sports|railway|train|bus)\s+)*(olympiastadion|"
    r"olympiastadium|olympic stadium|stadium|stadion|stade|stadio|estadio|arena|tower|"
    r"cathedral|mosque|church|palace|castle|museum|town hall|city hall|hall|theatre|theater|"
    r"opera house|concert hall|station|airport|park|square|fort|fortress|temple|monument|"
    r"memorial|bridge|gate|cemetery|market|library|university|parliament|parliament house|"
    r"national assembly|convention cent(er|re)|exhibition cent(er|re)|harbou?r|port|zoo|"
    r"observatory|lighthouse|hospital|mall)$",
    re.IGNORECASE)

# Height statement kinds, read from the P518 / P1013 qualifier labels (first match wins).
HEIGHT_KIND_RULES = (
    ("statue", r"without (the )?(pedestal|base|plinth)|excluding (the )?(pedestal|base|plinth)"),
    ("pedestal", r"pedestal|plinth|\bbase\b|foundation"),
    ("statue", r"\bstatue\b|\bfigure\b|\bsculpture\b"),
    ("tip", r"antenna|aerial|\btip\b|pinnacle|lightning|\bmast\b|highest point|total height|"
            r"overall height"),
    ("architectural", r"architectural|\broof\b|structural height|\bparapet\b"),
    ("floor", r"floor|observation|\bdeck\b|occupied"),
)
UNLABELLED_QUALIFIER_RE = re.compile(r"^q\d+$")

EVENT_ROOT_CLASSES = (
    "Q1656682",   # event (broad; non-historical kinds are removed by EVENT_DENY_RULES)
    "Q13418847",  # historical event
    "Q198",       # war
    "Q350604",    # armed conflict
    "Q178561",    # battle
    "Q188055",    # siege
    "Q645883",    # military operation
    "Q467011",    # invasion
    "Q10931",     # revolution
    "Q124734",    # rebellion
    "Q45382",     # coup d'etat
    "Q3882219",   # assassination
    "Q2223653",   # terrorist attack
    "Q131569",    # treaty
    "Q3839081",   # disaster
    "Q8065",      # natural disaster
    "Q7944",      # earthquake
    "Q12184",     # pandemic
    "Q5916",      # spaceflight
    "Q2133344",   # space mission
)
EVENT_EXCLUDED_CLASSES = (
    "Q13406554",  # sports competition
    "Q40231",     # election
)
# Historical periods, eras and centuries are NOT removed in SPARQL any more: World War II
# and the French Revolution are typed both as an event and as a period. An item is dropped
# only when its P31 classes are periods and none of them is an event kind (see vet_event).
PERIOD_CLASS_RE = re.compile(r"\b(historical period|period|era|age|century|centuries|decade|"
                             r"millennium|epoch|dynasty)\b")
# Sensitive events kept out for the tone of a casual global game (label and P31 classes).
SENSITIVE_EVENT_REASON = ("Sensitive event (genocide, massacre, assassination attempt, terrorist "
                          "attack or shooting)")
SENSITIVE_EVENT_PATTERN = (r"\bgenocide\b|\bmassacre\b|\bassassination attempt\b|"
                           r"\battempted assassination\b|\bterrorist attacks?\b|\bterrorism\b|"
                           r"\bmass shootings?\b|\bschool shootings?\b|\bshootings?\b|"
                           r"\bmass murders?\b")
# Checked on the item's P31 class labels, in order; the first match excludes the item.
EVENT_DENY_RULES = (
    ("Mythological or legendary event (P31)", r"\bmyth|\blegend|\bfiction|\bfolklore\b"),
    (SENSITIVE_EVENT_REASON, SENSITIVE_EVENT_PATTERN),
    ("Not a historical event (sport, festival, ceremony, media, election ...)",
     r"\bsport|\btournament\b|\bchampionship|\bolympi|\bgames\b|\bmatch\b|\bseason\b|"
     r"\bleague\b|\bfestival\b|\bconcert\b|\baward|\bceremony\b|\bcontest\b|\bcompetition\b|"
     r"\bpageant\b|\bexhibition\b|\bexpo\b|\bworld's fair\b|\bpremiere\b|\btelevision\b|"
     r"\bepisode\b|\bfilm\b|\belection\b|\breferendum\b|\brecurring\b|\bannual\b|\bholiday\b|"
     r"\bobservance\b|\bmusic\b|\bsong\b|\bparade\b|\bcarnival\b"),
)
# Checked on the event's own label (before any class lookup).
SENSITIVE_EVENT_NAME_RE = re.compile(SENSITIVE_EVENT_PATTERN, re.IGNORECASE)

# Short, plain-English `sub` labels. Matched (in order) against the item's
# English label and the labels of its classes; the result never contains a
# year or a century.
EVENT_TYPE_RULES = (
    (r"\btreat(y|ies)\b|\bpeace\b|\bagreement\b|\baccords?\b", "Treaty"),
    (r"\bspace|\bmoon landing\b|\bspacewalk\b", "Spaceflight"),
    (r"\brevolution", "Revolution"),
    (r"\bcivil war\b", "Civil War"),
    (r"\bworld war\b", "World War"),
    (r"\bsiege\b", "Siege"),
    (r"\bbattle\b", "Battle"),
    (r"\binvasion\b", "Invasion"),
    (r"\bwar\b", "War"),
    (r"\bcoup\b", "Coup"),
    (r"\bassassination\b", "Assassination"),
    (r"\bterror", "Terrorist Attack"),
    (r"\bbomb", "Bombing"),
    (r"\bnuclear (accident|disaster)\b", "Nuclear Accident"),
    (r"\bearthquake\b|\btsunami\b", "Earthquake"),
    (r"\beruption\b|\bvolcan", "Volcanic Eruption"),
    (r"\bpandemic\b|\bepidemic\b|\boutbreak\b", "Pandemic"),
    (r"\bshipwreck\b|\bsinking\b|\bmaritime disaster\b", "Shipwreck"),
    (r"\bfire\b", "Fire"),
    (r"\bdisaster\b|\baccident\b|\bcatastrophe\b", "Disaster"),
    (r"\brebellion\b|\buprising\b|\brevolt\b|\binsurrection\b", "Uprising"),
    (r"\bprotests?\b|\bdemonstration\b", "Protest"),
    (r"\bmilitary operation\b|\boffensive\b|\bcampaign\b", "Military Operation"),
    (r"\bconference\b|\bsummit\b|\bcongress\b", "Conference"),
    (r"\bdeclaration\b|\bindependence\b", "Declaration"),
    (r"\bexpedition\b|\bvoyage\b|\bexploration\b", "Expedition"),
    (r"\bcrisis\b", "Crisis"),
    (r"\bconflict\b", "Conflict"),
)
EVENT_TYPE_DEFAULT = "Historical Event"

# Matched first against the English label, then against the P31/P279 class labels
# (classify_item), so "electric guitar" is Music and "electric motor" is Electricity.
INVENTION_FIELD_RULES = (
    (r"\bmedic|\bdrug\b|\bvaccine|\bantibiotic|\bsurg|\bvitamin|\bhormone|\banesthe|"
     r"\banaesthe|\bantisept|\binsulin\b|\bstethoscope\b|\bpharma|\bhomeopath|\btherap|"
     r"\bx-ray|\bpasteuri", "Medicine"),
    (r"\bcomput|\bsoftware\b|\bprogramming\b|\binternet\b|\bweb\b|\balgorithm|"
     r"\boperating system\b|\bmicroprocessor|\btransistor|\bintegrated circuit|\bemail\b|"
     r"\bhtml\b|\bmarkup language|\bhypertext|\bprotocol\b|\bdata storage|\bhard disk|"
     r"\bflash drive|\busb\b|\bcompact disc|\bbrowser\b|\bdigital\b", "Computing"),
    (r"\btelephone|\btelegraph|\bradio\b|\btelevision\b|\btelecommunication|\bcommunication|"
     r"\bprinting\b|\bpostal\b|\bmobile phone\b|\bsmartphone|\bnewspaper|\bmorse code|"
     r"\balphabet|\bwriting system|\bemoji|\bsign language", "Communication"),
    (r"\bmusical instrument|\bpiano\b|\bguitar\b|\bsaxophone\b|\bviolin\b|\bsynthesi[sz]er",
     "Music"),
    (r"\bweapon|\bfirearm|\bgun\b|\brifle\b|\bpistol\b|\bcannon\b|\bexplosive|\bdynamite\b|"
     r"\bbomb\b|\btank\b|\bmilitary vehicle|\barmou?red\b|\bguillotine\b|\bexecution\b",
     "Weapons"),
    (r"\btelescope|\bastronom|\bplanet\b|\bgalax|\bpulsar|\bbig bang\b|\bcosmolog|"
     r"\bblack hole|\bquasar", "Astronomy"),
    (r"\bspaceflight|\bspacecraft|\bartificial satellite|\bsatellite\b|\bspace probe|"
     r"\bspace station", "Space"),
    (r"\bbarometer|\bthermometer|\bmeasur|\bweighing scale|\bscale\b|\bclock\b|\bwatch\b|"
     r"\bchronometer|\bruler\b|\bgauge\b|\bseismograph|\bcompass\b|\bmeter\b|\bunit of",
     "Measurement"),
    (r"\bmicroscope|\blens\b|\blenses\b|\boptic|\bglasses\b|\bspectacles\b|\bmirror\b|\blaser\b",
     "Optics"),
    (r"\bcamera\b|\bphotograph|\bfilm\b|\bcinema|\bphonograph|\bsound recording|\bgramophone",
     "Media"),
    (r"\brefrigerat|\bvacuum cleaner|\bsewing machine|\bmicrowave oven|\bwashing machine|"
     r"\bdishwasher|\bhome appliance|\bhousehold|\bkitchen", "Household"),
    (r"\bsteam engine|\binternal combustion|\bengine\b|\bturbine\b|\bgenerator\b|"
     r"\bpower station\b|\bnuclear reactor\b|\bsolar cell|\bfuel\b|\benergy\b", "Energy"),
    (r"\belectric|\bbattery\b|\blight bulb\b|\blamp\b|\bmotor\b|\binductor\b|\btransformer\b|"
     r"\bdiode\b|\bcapacitor\b|\bresistor\b|\belectronic", "Electricity"),
    (r"\bvehicle|\baircraft\b|\baeroplane\b|\bairplane\b|\bautomobile\b|\bcar\b|\blocomotive|"
     r"\bbicycle\b|\brocket\b|\btransport|\bsteamship\b|\bhelicopter\b|\btrain\b|\bairship\b|"
     r"\bship\b|\bboat\b|\btraffic\b", "Transport"),
    (r"\bgene\b|\bgenetic|\bdna\b|\bprotein\b|\bcell\b|\bbiolog|\bfossil|\borganism|"
     r"\bevolution\b|\bnatural selection\b|\bblood\b", "Biology"),
    (r"\bchemi|\bcompound\b|\bpolymer|\bplastic\b|\bmaterial\b|\balloy\b|\bsteel\b|\bmetal\b|"
     r"\belectrolysis|\bperiodic table", "Chemistry"),
    (r"\bphysic|\bparticle\b|\bradiation\b|\belectromagnet|\bquantum\b|\brelativity\b|"
     r"\bradioactiv|\belectron\b|\bneutron\b|\bproton\b|\bphoton\b|\bboson\b|\bhadron\b|"
     r"\bpositron\b|\bconstant\b|\bdoppler\b|\b\w+'s law\b|\blaw of\b", "Physics"),
    (r"\bmathemat|\btheorem\b|\bequation\b|\bcalculus\b|\blogarithm", "Mathematics"),
    (r"\bsport|\bgame\b|\btoy\b|\bpuzzle\b|\bball\b|\bmartial art", "Games and Sport"),
)
INVENTION_FIELD_DEFAULT = "Technology"

# Not inventions, technologies, tools or scientific discoveries. Checked on the label and
# the P31/P279 class labels, in order; the first match excludes the item.
INVENTION_DENY_RULES = (
    ("Disease, virus or pandemic",
     r"\bdisease\b|(?<!anti)virus\b|\bviral\b|\bpandemic\b|\bepidemic\b|\bsyndrome\b|"
     r"\binfection\b|\binfectious\b|\bdisorder\b|\bpathogen|\bfever\b|\bhiv\b|\baids\b"),
    ("Clothing or fashion",
     r"\bclothing\b|\bgarment\b|\bswimsuit\b|\bswimwear\b|\bapparel\b|\bcostume\b|\bdress\b|"
     r"\bunderwear\b|\bheadgear\b|\bfootwear\b|\bfashion\b"),
    ("Food or drink",
     r"\bfood\b(?! (preservation|processing|safety|science|technology))|\bdish\b|\bdrink\b|"
     r"\bbeverage\b|\bcuisine\b|\bsnack\b|\bdessert\b|\bconfectionery\b|\bsalad\b|"
     r"\bsandwich\b|\bsauce\b|\bcola\b"),
    ("Place, natural feature or geologic period",
     r"\bgeologic|\blandform\b|\batoll\b|\bisland\b|\breef\b"),
    ("Policy or ideology", r"\bideology\b|\bpolicy\b|\bpolitical\b|\bsegregation\b|\bregime\b"),
    ("Archaeological find", r"\barchaeological\b|\bartifact\b|\bartefact\b|\bstele\b|\binscription\b"),
    ("Company or organisation", r"\bcompany\b|\benterprise\b|\borgani[sz]ation\b|\bmarketplace\b"),
    ("Leak, scandal, journalism, dataset or archive",
     r"\bleaks?\b|\bdocument leak\b|\bdata leak\b|\bscandal\b|\binvestigative journalism\b|"
     r"\bjournalism\b|\bdata ?set\b|\barchives?\b|\bnews event\b"),
)
TECH_ROOT_CLASSES = (
    "Q39546",    # tool
    "Q11019",    # machine
    "Q1183543",  # device
)

PERIOD_NAME_RE = re.compile(r"\bcentury\b|\bcenturies\b|\bera\b|\bage of\b|\bperiod\b|\bdynasty\b",
                            re.IGNORECASE)
# A year (1000-2099, optionally a decade like "1960s") in a name gives the answer away;
# model numbers such as "Boeing 747" or "Apollo 11" are not years.
YEAR_IN_NAME_RE = re.compile(r"\b(1\d{3}|20\d{2})s?\b")
UNFINISHED_RE = re.compile(r"construction|planned|proposed|unbuilt|unfinished|cancel", re.IGNORECASE)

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


def http_get(url: str, *, accept: str = "application/json", label: str = "") -> bytes:
    """GET that returns only the response body (see http_fetch)."""
    return http_fetch(url, accept=accept, label=label)[1]


def rate_limit_wait_s(headers, body: str) -> float | None:
    """Seconds a 429 response asks us to wait (Retry-After header or 'retry in Ns'), if given."""
    value = None
    try:
        header = (headers.get("Retry-After") if headers is not None else None) or ""
        value = float(header.strip()) if header.strip() else None
    except (TypeError, ValueError, AttributeError):
        value = None                       # an HTTP-date Retry-After is not used
    match = RETRY_IN_RE.search(body or "")
    if match:
        value = max(value or 0.0, float(match.group(1)))
    return value


def http_fetch(url: str, *, accept: str = "application/json", label: str = "") -> tuple[int, bytes]:
    """GET with a 25 s limit per attempt and at most HTTP_MAX_RETRIES retries.

    HTTP 429 with a short requested wait (≤ RATE_LIMIT_MAX_WAIT_S) sleeps N + 2 s and
    retries; a 429 asking for a longer wait raises FetchError at once (fail-fast).
    Returns (HTTP status code, response body).
    """
    check_host(url)
    name = label or url
    last_error = "unknown error"
    for attempt in range(HTTP_MAX_RETRIES + 1):
        started = time.monotonic()
        try:
            request = urllib.request.Request(
                url,
                headers={
                    "User-Agent": USER_AGENT,
                    "Accept": accept,
                    "Accept-Encoding": "identity",
                },
            )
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
            if exc.code not in RETRYABLE_HTTP_CODES:
                raise FetchError(f"{name}: {last_error}") from exc
            if exc.code == 429:
                asked = rate_limit_wait_s(getattr(exc, "headers", None), body)
                if asked is not None and asked > RATE_LIMIT_MAX_WAIT_S:
                    raise FetchError(f"{name}: rate limited for {asked:g} s (> "
                                     f"{RATE_LIMIT_MAX_WAIT_S} s), not waiting; {last_error}") from exc
                if asked is not None and attempt < HTTP_MAX_RETRIES:
                    wait = asked + RATE_LIMIT_MARGIN_S
                    print(f"  [rate limit {attempt + 1}/{HTTP_MAX_RETRIES}] {name}: waiting "
                          f"{wait:g} s ({last_error})", flush=True)
                    time.sleep(wait)
                    continue
        except (urllib.error.URLError, TimeoutError, socket.timeout,
                ConnectionError, http.client.HTTPException) as exc:
            last_error = f"{type(exc).__name__}: {exc}"
        if attempt < HTTP_MAX_RETRIES:
            wait = RETRY_BACKOFF_S[min(attempt, len(RETRY_BACKOFF_S) - 1)]
            print(f"  [retry {attempt + 1}/{HTTP_MAX_RETRIES}] {name}: {last_error}", flush=True)
            time.sleep(wait)
    raise FetchError(f"{name}: failed after {HTTP_MAX_RETRIES + 1} attempts ({last_error})")


def utc_now_iso() -> str:
    return dt.datetime.now(dt.timezone.utc).replace(microsecond=0).isoformat().replace("+00:00", "Z")


def sha256_hex(data: bytes) -> str:
    return hashlib.sha256(data).hexdigest()


class RawStore:
    """Saves raw downloads to data/raw/ (git-ignored) and records proof of retrieval."""

    def __init__(self, raw_dir: Path):
        self.raw_dir = raw_dir
        self.records: dict[str, dict] = {}
        self.sparql_log: list[str] = []
        # Sitelinks path that last gave usable rows; reused by helper queries.
        self.sitelinks_path = "wikibase:sitelinks"

    def save(self, key: str, filename: str, url: str, data: bytes, description: str,
             query: str | None = None) -> dict:
        self.raw_dir.mkdir(parents=True, exist_ok=True)
        (self.raw_dir / filename).write_bytes(data)
        record = {
            "name": description,
            "url": url,
            "retrievedAt": utc_now_iso(),
            "bytes": len(data),
            "sha256": sha256_hex(data),
            "rawFile": f"data/raw/{filename}",
        }
        if query is not None:
            record["querySha256"] = sha256_hex(query.encode("utf-8"))
        self.records[key] = record
        return record

    def pick(self, *keys: str) -> list[dict]:
        out = []
        for key in keys:
            for k, rec in self.records.items():
                if k == key or k.startswith(key + ":"):
                    out.append(dict(rec))
        return out


def describe_response(status: int, data: bytes, parsed=None) -> str:
    """Short diagnostic text: HTTP status, top-level JSON keys, first 300 raw characters."""
    if isinstance(parsed, dict):
        keys = ", ".join(sorted(map(str, parsed.keys()))) or "(none)"
        results = parsed.get("results")
        if isinstance(results, dict):
            keys += f"; results keys: {', '.join(sorted(map(str, results.keys()))) or '(none)'}"
    elif isinstance(parsed, list):
        keys = f"(top level is a list of {len(parsed)})"
    else:
        keys = "(not JSON)"
    head = data[:300].decode("utf-8", "replace").replace("\n", " ")
    return f"HTTP {status}; top-level keys: {keys}; first 300 chars: {head!r}"


# --------------------------------------------------------------------------
# SPARQL on QLever
# --------------------------------------------------------------------------
def run_sparql(store: RawStore, key: str, filename: str, description: str,
               query: str) -> tuple[list[dict], str]:
    """Runs one SPARQL query on QLever. Returns (bindings, diagnostic text).

    GET with the standard `query` parameter and
    `Accept: application/sparql-results+json`.
    """
    full_query = SPARQL_PREFIXES + query
    url = QLEVER_URL + "?" + urllib.parse.urlencode({"query": full_query})
    status, data = http_fetch(url, accept="application/sparql-results+json", label=description)
    store.save(key, filename, QLEVER_URL, data, description, query=full_query)
    parsed = None
    try:
        parsed = json.loads(data.decode("utf-8"))
    except ValueError:
        pass
    diag = describe_response(status, data, parsed)
    bindings = None
    if isinstance(parsed, dict) and isinstance(parsed.get("results"), dict):
        bindings = parsed["results"].get("bindings")
    if not isinstance(bindings, list):
        store.sparql_log.append(f"{description}: no results.bindings — {diag}")
        raise FetchError(f"{description}: response has no results.bindings — {diag}")
    store.sparql_log.append(f"{description}: {len(bindings)} rows (HTTP {status})")
    if not bindings:
        print(f"  [warn] {description}: 0 rows — {diag}", flush=True)
    return bindings, diag


# Standard for all groups: direct `?item wikibase:sitelinks ?n` is primary (confirmed
# on qlever.dev, 2026-12-15); ^schema:about/wikibase:sitelinks is a one-time fallback.
SITELINK_PATHS = (
    ("direct wikibase:sitelinks", "wikibase:sitelinks"),
    ("schema:about fallback", "^schema:about/wikibase:sitelinks"),
)
SITELINKS_TOKEN = "%SITELINKS%"

SITELINKS_PROBE_QUERY = """# sitelinks-probe: which sitelinks path exists for Earth (Q2)?
SELECT ?path (COUNT(?n) AS ?count) WHERE {
  { ?doc schema:about wd:Q2 . ?doc wikibase:sitelinks ?n . BIND("schema:about" AS ?path) }
  UNION
  { wd:Q2 wikibase:sitelinks ?n . BIND("direct" AS ?path) }
}
GROUP BY ?path"""


def run_sparql_sitelinks(store: RawStore, key: str, filename: str, description: str,
                         template: str, usable=lambda rows: bool(rows)) -> list[dict]:
    """Runs a query with the primary sitelinks path, then (once) the fallback path."""
    if SITELINKS_TOKEN not in template:
        raise ValueError("query template has no sitelinks token")
    attempts = []
    for i, (path_name, path) in enumerate(SITELINK_PATHS):
        query = template.replace(SITELINKS_TOKEN, path)
        attempt_key = key if i == 0 else f"{key}:fallback"
        attempt_file = filename if i == 0 else filename.replace(".json", "-fallback.json")
        rows, diag = run_sparql(store, attempt_key, attempt_file,
                                f"{description} [{path_name}]", query)
        if usable(rows):
            store.sitelinks_path = path
            if i > 0:
                store.sparql_log.append(f"{description}: primary path gave no usable rows; "
                                        f"{path_name} used")
            return rows
        attempts.append(f"[{path_name}] {len(rows)} rows, {diag}")
    probe = ""
    try:
        probe_rows, probe_diag = run_sparql(store, f"{key}:probe", filename.replace(".json", "-probe.json"),
                                            f"{description} [sitelinks probe]", SITELINKS_PROBE_QUERY)
        found = {bval(r, "path"): bval(r, "count") for r in probe_rows}
        probe = f" | Probe on Q2: {found or 'no sitelinks triples found'} ({probe_diag})"
    except Exception as exc:  # the probe must never hide the real problem
        probe = f" | Probe failed: {exc}"
    raise DataError(f"{description}: no usable rows with either sitelinks path. "
                    + " || ".join(attempts) + probe)


def values_clause(var: str, qids: list[str]) -> str:
    return f"VALUES ?{var} {{ " + " ".join(f"wd:{q}" for q in qids) + " }"


def run_sparql_batched(store: RawStore, key: str, description: str, qids: list[str],
                       build_query) -> list[dict]:
    """Runs a VALUES query in batches of QID_BATCH items (no sitelinks involved)."""
    rows: list[dict] = []
    unique = list(dict.fromkeys(qids))
    for n, start in enumerate(range(0, len(unique), QID_BATCH), start=1):
        batch = unique[start:start + QID_BATCH]
        batch_rows, _ = run_sparql(store, f"{key}:{n}", f"{key}-{n}.json",
                                   f"{description} (batch {n}, {len(batch)} items)",
                                   build_query(batch))
        rows.extend(batch_rows)
    return rows


# --------------------------------------------------------------------------
# Helpers
# --------------------------------------------------------------------------
def bval(row: dict, key: str) -> str | None:
    cell = row.get(key)
    if isinstance(cell, dict):
        value = cell.get("value")
        if value is not None and str(value) != "":
            return str(value)
    return None


def qid_of(iri: str | None) -> str:
    return iri.rsplit("/", 1)[-1] if iri else ""


def to_float(value) -> float | None:
    try:
        result = float(value)
    except (TypeError, ValueError):
        return None
    return result if math.isfinite(result) else None


def to_int(value) -> int | None:
    number = to_float(value)
    if number is None or number != int(number):
        return None
    return int(number)


_RDF_DATE_RE = re.compile(r"^\s*([+-]?)(\d{1,12})(?:-(\d{1,2}))?(?:-(\d{1,2}))?")


def parse_rdf_date(text: str | None) -> tuple[int, int, int] | None:
    """(astronomical year, month, day) from an RDF time literal such as '-0437-01-01T00:00:00Z'."""
    match = _RDF_DATE_RE.match(text or "")
    if not match:
        return None
    sign, year, month, day = match.groups()
    y = int(year) * (-1 if sign == "-" else 1)
    return y, int(month or 1), int(day or 1)


def rdf_year_to_historical(astronomical_year: int) -> int:
    """XSD 1.1 / astronomical numbering -> historical year (no year 0).

    0 -> -1 (1 BCE), -43 -> -44 (44 BCE), 1889 -> 1889.
    """
    return astronomical_year if astronomical_year > 0 else astronomical_year - 1


def parse_rdf_year(text: str | None) -> int | None:
    parsed = parse_rdf_date(text)
    return rdf_year_to_historical(parsed[0]) if parsed else None


def fmt_year(year: int) -> str:
    return f"{-year} BCE" if year < 0 else str(year)


def fmt_km(value) -> str:
    if isinstance(value, float) and not value.is_integer():
        return f"{value:,.1f} km"
    return f"{int(value):,} km"


def has_parentheses(label: str) -> bool:
    return bool(re.search(r"[()]", label))


def select_with_anchors(ranked: list[dict], target: int, anchors: tuple,
                        key: str = "id") -> tuple[list[dict], list]:
    """Top `target` items by rank; anchors that are eligible are always kept."""
    chosen = list(ranked[:target])
    chosen_ids = {item[key] for item in chosen}
    forced = []
    for item in ranked[target:]:
        if item[key] in anchors and item[key] not in chosen_ids:
            forced.append(item[key])
            for i in range(len(chosen) - 1, -1, -1):
                if chosen[i][key] not in anchors:
                    chosen_ids.discard(chosen[i][key])
                    del chosen[i]
                    break
            chosen.append(item)
            chosen_ids.add(item[key])
    return chosen, forced


def add_exclusion(exclusions: dict, reason: str, label: str) -> None:
    exclusions.setdefault(reason, []).append(label)


def dedupe_by_label(ranked: list[dict], exclusions: dict) -> list[dict]:
    """Keeps the best-ranked item for each (case-insensitive) label."""
    out, seen = [], set()
    for item in ranked:
        key = item["label"].casefold()
        if key in seen:
            add_exclusion(exclusions, "Duplicate name (lower-ranked copy)", item["label"])
            continue
        seen.add(key)
        out.append(item)
    return out


def classify(text_parts: list[str], rules, default: str) -> str:
    text = " | ".join(t.casefold() for t in text_parts if t)
    for pattern, label in rules:
        if re.search(pattern, text):
            return label
    return default


def classify_item(label: str, type_labels: list[str], rules, default):
    """Classifies by the item's own name first, then by its class labels."""
    found = classify([label], rules, None)
    return found if found is not None else classify(type_labels, rules, default)


def first_rule_match(texts: list[str], rules) -> tuple[str, str] | None:
    """(reason, matched text) for the first (reason, pattern) rule that matches any text."""
    for reason, pattern in rules:
        for text in texts:
            if text and re.search(pattern, text.casefold()):
                return reason, text
    return None


def capitalize_label(label: str) -> str:
    """Upper-cases the first letter of a lower-case label.

    'penicillin' -> 'Penicillin', 'atomic bombings of ...' -> 'Atomic bombings of ...'.
    Names whose first word already has an inner capital ('iPhone', 'eBay', 'pH') are kept.
    """
    if not label or not label[0].islower():
        return label
    first_word = label.split()[0]
    if any(ch.isupper() for ch in first_word[1:]):
        return label
    return label[0].upper() + label[1:]


def sparql_en_literal(text: str) -> str:
    return '"' + text.replace("\\", "\\\\").replace('"', '\\"').replace("\n", " ") + '"@en'


def select_vetted(ranked: list[dict], target: int, prepare, check) -> list[dict]:
    """Walks the ranked list in batches until `target` items pass `check`.

    prepare(batch) fetches whatever the checks need (classes, countries, names) for a
    batch; check(item) returns the (possibly updated) item or None when it records an
    exclusion. Items after the last one needed are neither chosen nor excluded.
    """
    chosen: list[dict] = []
    i = 0
    while len(chosen) < target and i < len(ranked):
        batch = ranked[i:i + (target - len(chosen)) + VETTING_LOOKAHEAD]
        i += len(batch)
        prepare(batch)
        for item in batch:
            out = check(item)
            if out is not None:
                chosen.append(out)
    return chosen[:target]


# --------------------------------------------------------------------------
# Shared: statements with a time value (precision and rank aware)
# --------------------------------------------------------------------------
def collect_time_statements(rows: list[dict]) -> dict[str, dict]:
    """Groups per-statement rows (?item ?label ?sitelinks ?prop ?st ?t ?prec ?rank)."""
    items: dict[str, dict] = {}
    for row in rows:
        qid = qid_of(bval(row, "item"))
        label = (bval(row, "label") or "").strip()
        links = to_float(bval(row, "sitelinks"))
        st = bval(row, "st")
        if not qid or not label or links is None or not st:
            continue
        item = items.setdefault(qid, {"qid": qid, "label": label, "sitelinks": int(links),
                                      "statements": {}, "uses": set()})
        use = bval(row, "useLabel")
        if use:
            item["uses"].add(use)
        item["statements"].setdefault(st, {
            "prop": bval(row, "prop") or "",
            "time": bval(row, "t"),
            "precision": to_int(bval(row, "prec")),
            "preferred": bval(row, "rank") == RANK_PREFERRED,
        })
    return items


def resolve_year(statements: list[dict], prop_order: tuple[str, ...]) -> tuple[int | None, str]:
    """Picks one exact year. Returns (year, property used) or (None, exclusion reason).

    Properties are tried in order. For a property, preferred-rank statements win
    over normal-rank ones; every remaining statement must have year precision or
    better (Wikidata precision >= 9) and all must give the same year.
    """
    problems = []
    for prop in prop_order:
        sts = [s for s in statements if s["prop"] == prop]
        if not sts:
            continue
        candidates = [s for s in sts if s["preferred"]] or sts
        if any(s["precision"] is None or s["precision"] < MIN_TIME_PRECISION for s in candidates):
            problems.append("coarse")
            continue
        years = {parse_rdf_year(s["time"]) for s in candidates}
        if None in years:
            problems.append("unreadable")
            continue
        if len(years) > 1:
            problems.append("conflict")
            continue
        return years.pop(), prop
    props = " / ".join(prop_order)
    if "conflict" in problems:
        return None, f"Conflicting years in {props} (no preferred value)"
    if "coarse" in problems:
        return None, "Date not exact to the year (decade/century estimate)"
    if "unreadable" in problems:
        return None, "Unreadable date value"
    return None, f"No date ({props})"


def check_year_item(item: dict, year: int, now_year: int, exclusions: dict,
                    min_year: int | None = None, max_year: int | None = None,
                    min_reason: str | None = None, max_reason: str | None = None) -> bool:
    label = item["label"]
    if year > now_year:
        add_exclusion(exclusions, "Date in the future", f"{label} ({year})")
        return False
    if min_year is not None and year < min_year:
        add_exclusion(exclusions, min_reason or f"Before {min_year} (ancient or undatable)",
                      f"{label} ({fmt_year(year)})")
        return False
    if max_year is not None and year > max_year:
        add_exclusion(exclusions, max_reason or f"After {max_year}", f"{label} ({fmt_year(year)})")
        return False
    return True


def check_name(label: str, exclusions: dict, *, year_category: bool) -> bool:
    if has_parentheses(label):
        add_exclusion(exclusions, "Ambiguous name with parentheses", label)
        return False
    if year_category and YEAR_IN_NAME_RE.search(label):
        add_exclusion(exclusions, "Name contains a year (would give the answer away)", label)
        return False
    return True


def fetch_type_labels(store: RawStore, key: str, description: str, qids: list[str],
                      include_subclass: bool = False) -> dict[str, list[str]]:
    """English labels of each item's classes (P31, optionally also P279)."""
    def build(batch: list[str]) -> str:
        link = ("{ ?item wdt:P31 ?type } UNION { ?item wdt:P279 ?type }"
                if include_subclass else "?item wdt:P31 ?type .")
        return f"""# group2:types:{key}
SELECT ?item (GROUP_CONCAT(DISTINCT ?typeLabel; SEPARATOR="|") AS ?types) WHERE {{
  {values_clause("item", batch)}
  {link}
  ?type rdfs:label ?typeLabel .
  FILTER(LANG(?typeLabel) = "en")
}}
GROUP BY ?item"""
    rows = run_sparql_batched(store, key, description, qids, build)
    out: dict[str, list[str]] = {}
    for row in rows:
        qid = qid_of(bval(row, "item"))
        types = [t.strip() for t in (bval(row, "types") or "").split("|") if t.strip()]
        if qid:
            out.setdefault(qid, []).extend(types)
    return out


class TypeResolver:
    """Cached, batched English labels of each item's classes (P31, optionally P279)."""

    def __init__(self, store: RawStore, key: str, description: str, include_subclass: bool = False):
        self.store, self.key, self.description = store, key, description
        self.include_subclass = include_subclass
        self.cache: dict[str, list[str]] = {}
        self.batches = 0

    def lookup(self, qids: list[str]) -> None:
        todo = [q for q in dict.fromkeys(qids) if q and q not in self.cache]
        link = ("{ ?item wdt:P31 ?type } UNION { ?item wdt:P279 ?type }"
                if self.include_subclass else "?item wdt:P31 ?type .")
        for start in range(0, len(todo), QID_BATCH):
            batch = todo[start:start + QID_BATCH]
            self.batches += 1
            n = self.batches
            query = f"""# group2:types:{self.key}
SELECT ?item (GROUP_CONCAT(DISTINCT ?typeLabel; SEPARATOR="|") AS ?types) WHERE {{
  {values_clause("item", batch)}
  {link}
  ?type rdfs:label ?typeLabel .
  FILTER(LANG(?typeLabel) = "en")
}}
GROUP BY ?item"""
            rows, _ = run_sparql(self.store, f"{self.key}:{n}", f"{self.key}-{n}.json",
                                 f"{self.description} (batch {n}, {len(batch)} items)", query)
            for row in rows:
                qid = qid_of(bval(row, "item"))
                types = [t.strip() for t in (bval(row, "types") or "").split("|") if t.strip()]
                if qid in batch:
                    self.cache.setdefault(qid, []).extend(types)
        for qid in todo:
            self.cache.setdefault(qid, [])

    def get(self, qid: str) -> list[str]:
        return self.cache.get(qid, [])


# --------------------------------------------------------------------------
# 1) Chemical elements: PubChem periodic table + QLever sitelinks (P1086)
# --------------------------------------------------------------------------
def parse_pubchem(data: bytes) -> list[dict]:
    try:
        parsed = json.loads(data.decode("utf-8"))
        table = parsed["Table"]
        columns = table["Columns"]["Column"]
        rows = table["Row"]
    except (ValueError, KeyError, TypeError) as exc:
        raise FetchError(f"PubChem periodic table: unexpected structure ({exc})") from exc
    index = {name: i for i, name in enumerate(columns)}
    needed = ("AtomicNumber", "Symbol", "Name", "GroupBlock")
    missing = [n for n in needed if n not in index]
    if missing:
        raise FetchError(f"PubChem periodic table: missing columns {missing}")
    elements = []
    for row in rows:
        cells = row.get("Cell") if isinstance(row, dict) else None
        if not isinstance(cells, list) or len(cells) < len(columns):
            continue
        z = to_int(cells[index["AtomicNumber"]])
        symbol = str(cells[index["Symbol"]]).strip()
        name = str(cells[index["Name"]]).strip()
        group = " ".join(str(cells[index["GroupBlock"]]).split())
        if z is None or not symbol or not name:
            continue
        elements.append({"z": z, "symbol": symbol, "name": name,
                         "group": (group[:1].upper() + group[1:].lower()) if group else ""})
    if len(elements) < 100:
        raise FetchError(f"PubChem periodic table: only {len(elements)} usable elements")
    return elements


def fetch_pubchem(store: RawStore) -> list[dict]:
    print("Fetching PubChem periodic table...", flush=True)
    data = http_get(PUBCHEM_URL, label="PubChem periodic table (PUG REST)")
    elements = parse_pubchem(data)
    store.save("pubchem", "pubchem-periodictable.json", PUBCHEM_URL, data,
               "PubChem PUG REST periodic table (official NCBI API)")
    return elements


ELEMENTS_QUERY = """# group2:elements
SELECT ?el ?z ?sitelinks (GROUP_CONCAT(DISTINCT ?symbol; SEPARATOR="|") AS ?symbols) WHERE {
  ?el wdt:P1086 ?z .
  FILTER(?z >= 1 && ?z <= 118)
  ?el %SITELINKS% ?sitelinks .
  OPTIONAL { ?el wdt:P246 ?symbol }
}
GROUP BY ?el ?z ?sitelinks"""


def build_elements(store: RawStore, pubchem: list[dict]) -> tuple[list[dict], dict, list, dict]:
    print("Fetching element recognition (sitelinks via P1086) from QLever...", flush=True)
    rows = run_sparql_sitelinks(store, "qlever-elements", "qlever-elements.json",
                                "QLever Wikidata SPARQL: chemical elements (P1086)", ELEMENTS_QUERY)
    best: dict[int, dict] = {}
    for row in rows:
        z = to_int(bval(row, "z"))
        qid = qid_of(bval(row, "el"))
        links = to_float(bval(row, "sitelinks"))
        if z is None or not qid or links is None:
            continue
        # Isotopes share the atomic number; the element itself has by far the most sitelinks.
        if z not in best or links > best[z]["sitelinks"]:
            symbols = {s.strip() for s in (bval(row, "symbols") or "").split("|") if s.strip()}
            best[z] = {"qid": qid, "sitelinks": int(links), "symbols": symbols}

    exclusions: dict[str, list[str]] = {}
    eligible = []
    no_symbol = 0
    for e in sorted(pubchem, key=lambda x: x["z"]):
        tag = f"{e['name']} ({e['symbol']})"
        if e["z"] > ELEMENT_MAX_ATOMIC_NUMBER:
            add_exclusion(exclusions, f"Superheavy synthetic element (Z > {ELEMENT_MAX_ATOMIC_NUMBER})", tag)
            continue
        if not e["group"]:
            add_exclusion(exclusions, "No chemical group in PubChem", tag)
            continue
        wd = best.get(e["z"])
        if not wd:
            add_exclusion(exclusions, "No Wikidata match for recognition rank (P1086)", tag)
            continue
        if not wd["symbols"]:
            no_symbol += 1
        elif e["symbol"] not in wd["symbols"]:
            add_exclusion(exclusions, "Symbol mismatch (PubChem vs Wikidata P246)",
                          f"{tag} — Wikidata: {', '.join(sorted(wd['symbols']))}")
            continue
        eligible.append({**e, "id": wd["qid"], "sitelinks": wd["sitelinks"], "label": e["name"]})

    eligible.sort(key=lambda x: (-x["sitelinks"], x["z"]))
    eligible = dedupe_by_label(eligible, exclusions)
    chosen, forced = select_with_anchors(eligible, ELEMENT_TARGET, ELEMENT_ANCHORS, key="z")
    items = [{
        "id": e["id"],
        "label": e["name"],
        "sub": f"{e['symbol']} · {e['group']}",
        "value": e["z"],
        "display": f"Atomic #{e['z']}",
        "sourceRef": f"PubChem periodic table Z={e['z']}; Wikidata {e['id']}",
    } for e in chosen]
    stats = {"rows": len(rows), "eligible": len(eligible), "noSymbol": no_symbol,
             "minSitelinks": min((e["sitelinks"] for e in chosen), default=0)}
    return items, exclusions, forced, stats


# --------------------------------------------------------------------------
# 2) Solar system bodies: mean diameter (P2386, or 2 x P2120)
# --------------------------------------------------------------------------
SOLAR_QUERY = f"""# group2:solar
SELECT ?body ?label ?sitelinks ?parent ?parentLabel ?kind ?st ?amount ?unit ?rank ?part ?partLabel WHERE {{
  {{
    {{ ?body wdt:P397 wd:{SUN} . BIND(wd:{SUN} AS ?parent) }}
    UNION
    {{ ?body wdt:P397 ?parent . ?parent wdt:P397 wd:{SUN} . }}
    UNION
    {{ VALUES (?body ?parent) {{ (wd:{SUN} wd:{SUN}) }} }}
  }}
  ?body %SITELINKS% ?sitelinks .
  FILTER(?sitelinks >= {SOLAR_MIN_SITELINKS})
  ?body rdfs:label ?label .
  FILTER(LANG(?label) = "en")
  ?parent rdfs:label ?parentLabel .
  FILTER(LANG(?parentLabel) = "en")
  {{
    {{ ?body p:P2386 ?st . ?st psv:P2386 ?v . BIND("diameter" AS ?kind) }}
    UNION
    {{ ?body p:P2120 ?st . ?st psv:P2120 ?v . BIND("radius" AS ?kind) }}
  }}
  ?st wikibase:rank ?rank .
  FILTER(?rank != wikibase:DeprecatedRank)
  ?v wikibase:quantityAmount ?amount ;
     wikibase:quantityUnit ?unit .
  OPTIONAL {{
    ?st pq:P518 ?part .
    OPTIONAL {{ ?part rdfs:label ?partLabel . FILTER(LANG(?partLabel) = "en") }}
  }}
}}"""


def solar_body_type(qid: str, parent: str, parent_label: str, type_labels: list[str]) -> str | None:
    text = " | ".join(t.casefold() for t in type_labels)
    if qid == SUN:
        return "Star"
    if qid in PLANETS:
        return "Planet"
    if parent == SUN:
        if re.search(r"dwarf planet|plutoid", text):
            return "Dwarf Planet"
        if re.search(r"\bcomet\b", text):
            return "Comet"
        if re.search(r"asteroid|minor planet", text):
            return "Asteroid"
        if re.search(r"trans-neptunian|kuiper|scattered disc|sednoid|detached object", text):
            return "Trans-Neptunian Object"
        if re.search(r"\bcentaur\b", text):
            return "Centaur"
        return None
    if re.search(r"artificial|spacecraft|space station|space probe", text):
        return None
    if re.search(r"\bmoon\b|natural satellite|\bsatellite\b", text):
        return f"Moon of {parent_label}"
    return None


def mean_diameter_km(statements: list[dict]) -> tuple[float | None, str]:
    """Returns (mean diameter in km, method) or (None, exclusion reason)."""
    if not statements:
        return None, "No diameter or radius in a length unit"
    whole = [s for s in statements if not s["parts"]]
    if whole:
        spread_set = [s["km"] for s in whole]
        hi, lo = max(spread_set), min(spread_set)
        if hi <= 0:
            return None, "Diameter not positive"
        if (hi - lo) / hi * 100.0 > SOLAR_CONFLICT_PCT:
            return None, f"Diameter source conflict > {SOLAR_CONFLICT_PCT:g}%"
        use = [s["km"] for s in whole if s["preferred"]] or spread_set
        return statistics.median(use), "mean"
    equatorial = [s["km"] for s in statements if any("equat" in p for p in s["parts"])]
    polar = [s["km"] for s in statements if any("pol" in p for p in s["parts"])]
    if equatorial and polar:
        for values in (equatorial, polar):
            if (max(values) - min(values)) / max(values) * 100.0 > SOLAR_CONFLICT_PCT:
                return None, f"Diameter source conflict > {SOLAR_CONFLICT_PCT:g}%"
        a, c = statistics.median(equatorial), statistics.median(polar)
        return (2 * a + c) / 3.0, "derived"   # mean of an oblate spheroid's axes
    return None, "No mean diameter (only partial measurements)"


def build_solar(store: RawStore) -> tuple[list[dict], dict, list, dict]:
    print("Fetching solar system bodies (P2386 / P2120) from QLever...", flush=True)
    rows = run_sparql_sitelinks(store, "qlever-solar", "qlever-solar-bodies.json",
                                "QLever Wikidata SPARQL: solar system bodies (P2386, P2120)",
                                SOLAR_QUERY)
    bodies: dict[str, dict] = {}
    for row in rows:
        qid = qid_of(bval(row, "body"))
        label = (bval(row, "label") or "").strip()
        links = to_float(bval(row, "sitelinks"))
        parent = qid_of(bval(row, "parent"))
        st = bval(row, "st")
        if not qid or not label or links is None or not parent or not st:
            continue
        body = bodies.setdefault(qid, {"qid": qid, "label": label, "sitelinks": int(links),
                                       "parents": {}, "statements": {}})
        body["parents"][parent] = (bval(row, "parentLabel") or "").strip()
        rec = body["statements"].setdefault(st, {
            "kind": bval(row, "kind") or "",
            "amount": to_float(bval(row, "amount")),
            "unit": bval(row, "unit") or "",
            "preferred": bval(row, "rank") == RANK_PREFERRED,
            "parts": set(),
        })
        if bval(row, "part"):
            rec["parts"].add((bval(row, "partLabel") or "part").casefold())

    exclusions: dict[str, list[str]] = {}
    measured = []
    derived = []
    for body in bodies.values():
        tag = body["label"]
        if not check_name(tag, exclusions, year_category=False):
            continue
        if len(body["parents"]) != 1:
            add_exclusion(exclusions, "Several parent bodies (P397)", tag)
            continue
        stmts = []
        for s in body["statements"].values():
            factor = LENGTH_UNITS_TO_M.get(s["unit"])
            if s["amount"] is None or factor is None:
                continue
            km = s["amount"] * factor / 1000.0 * (2.0 if s["kind"] == "radius" else 1.0)
            stmts.append({**s, "km": km})
        diameter, how = mean_diameter_km(stmts)
        if diameter is None:
            add_exclusion(exclusions, how, tag)
            continue
        if how == "derived":
            derived.append(tag)
        parent, parent_label = next(iter(body["parents"].items()))
        measured.append({**body, "id": body["qid"], "diameter": diameter,
                         "parent": parent, "parentLabel": parent_label})

    # P31 is asked only for the best-known candidates (one batch, ≤ QID_BATCH): the pool keeps
    # 45 bodies, so classifying all ~1,400 bodies cost 10 queries of QLever's time budget.
    measured.sort(key=lambda x: (-x["sitelinks"], x["label"]))
    late_anchors = [b for b in measured[SOLAR_TYPE_CANDIDATES:] if b["qid"] in SOLAR_ANCHORS]
    candidates = measured[:SOLAR_TYPE_CANDIDATES - len(late_anchors)] + late_anchors
    types = fetch_type_labels(store, "qlever-solar-types",
                              "QLever Wikidata SPARQL: solar body classes (P31)",
                              [b["qid"] for b in candidates]) if candidates else {}
    eligible = []
    for b in candidates:
        kind = solar_body_type(b["qid"], b["parent"], b["parentLabel"], types.get(b["qid"], []))
        if not kind or not b["parentLabel"]:
            add_exclusion(exclusions, "No clear body type (not a star, planet, dwarf planet, "
                                      "moon, asteroid or comet)", b["label"])
            continue
        value = int(round(b["diameter"])) if b["diameter"] >= 10 else round(b["diameter"], 1)
        if not value:
            add_exclusion(exclusions, "Diameter rounds to zero", b["label"])
            continue
        eligible.append({**b, "sub": kind, "value": value})

    eligible.sort(key=lambda x: (-x["sitelinks"], x["label"]))
    eligible = dedupe_by_label(eligible, exclusions)
    chosen, forced = select_with_anchors(eligible, SOLAR_TARGET, SOLAR_ANCHORS)
    items = [{
        "id": b["qid"],
        "label": b["label"],
        "sub": b["sub"],
        "value": b["value"],
        "display": fmt_km(b["value"]),
        "sourceRef": f"Wikidata {b['qid']} P2386/P2120",
    } for b in chosen]
    stats = {"rows": len(rows), "eligible": len(eligible), "measured": len(measured),
             "classified": len(candidates),
             "derived": [b["label"] for b in chosen if b["label"] in derived],
             "minSitelinks": min((b["sitelinks"] for b in chosen), default=0)}
    return items, exclusions, forced, stats


# --------------------------------------------------------------------------
# 3) + 4) World landmarks: height (P2048) and year completed (P1619 / P571)
# --------------------------------------------------------------------------
def landmark_subquery(min_sitelinks: int) -> str:
    roots = " ".join(f"wd:{q}" for q in LANDMARK_ROOT_CLASSES)
    bad = " ".join(f"wd:{q}" for q in LANDMARK_EXCLUDED_CLASSES)
    return f"""  {{
    SELECT DISTINCT ?item ?sitelinks WHERE {{
      VALUES ?root {{ {roots} }}
      ?item wdt:P31/wdt:P279* ?root .
      ?item {SITELINKS_TOKEN} ?sitelinks .
      FILTER(?sitelinks >= {min_sitelinks})
    }}
  }}
  MINUS {{ VALUES ?bad {{ {bad} }} ?item wdt:P31/wdt:P279* ?bad . }}
  MINUS {{ ?item wdt:P576 ?demolished }}
  ?item rdfs:label ?label .
  FILTER(LANG(?label) = "en")
  OPTIONAL {{ ?item wdt:P5817 ?use . ?use rdfs:label ?useLabel . FILTER(LANG(?useLabel) = "en") }}"""


# ?qual is selected as well as its label: a qualifier without an English label must never
# make a statement look unqualified (that is how a stray 453 m value won for one building).
LANDMARK_HEIGHT_QUERY = f"""# group2:landmarks-height
SELECT ?item ?label ?sitelinks ?useLabel ?st ?amount ?unit ?rank ?qual ?qualLabel ?pit WHERE {{
{landmark_subquery(LANDMARK_MIN_SITELINKS)}
  ?item p:P2048 ?st .
  ?st wikibase:rank ?rank .
  FILTER(?rank != wikibase:DeprecatedRank)
  MINUS {{ ?st pq:P582 ?ended }}
  ?st psv:P2048 ?v .
  ?v wikibase:quantityAmount ?amount ;
     wikibase:quantityUnit ?unit .
  OPTIONAL {{
    {{ ?st pq:P518 ?qual }} UNION {{ ?st pq:P1013 ?qual }}
    OPTIONAL {{ ?qual rdfs:label ?qualLabel . FILTER(LANG(?qualLabel) = "en") }}
  }}
  OPTIONAL {{ ?st pq:P585 ?pit }}
}}"""

LANDMARK_BUILT_QUERY = f"""# group2:landmarks-built
SELECT ?item ?label ?sitelinks ?useLabel ?prop ?st ?t ?prec ?rank WHERE {{
{landmark_subquery(LANDMARK_MIN_SITELINKS)}
  {{
    {{ ?item p:P1619 ?st . ?st psv:P1619 ?tv . BIND("P1619" AS ?prop) }}
    UNION
    {{ ?item p:P571 ?st . ?st psv:P571 ?tv . BIND("P571" AS ?prop) }}
  }}
  ?st wikibase:rank ?rank .
  FILTER(?rank != wikibase:DeprecatedRank)
  ?tv wikibase:timeValue ?t ;
      wikibase:timePrecision ?prec .
}}"""


def height_kind(quals: set[str]) -> str:
    """Kind of a height statement from its qualifier labels.

    unqualified / architectural / tip / statue / pedestal / floor / other (a labelled
    qualifier of unknown meaning) / unlabelled (only a qualifier QID, no English label).
    """
    if not quals:
        return "unqualified"
    labelled = sorted(q for q in quals if not UNLABELLED_QUALIFIER_RE.match(q))
    if not labelled:
        return "unlabelled"
    text = " | ".join(labelled)
    for kind, pattern in HEIGHT_KIND_RULES:
        if re.search(pattern, text):
            return kind
    return "other"


def height_limit(value: float) -> float:
    return max(value * LANDMARK_CONFLICT_PCT / 100.0, LANDMARK_CONFLICT_ABS_M)


def resolve_height_m(statements: list[dict]) -> tuple[float | None, str]:
    """Main height of a structure. Returns (metres, basis) or (None, exclusion reason).

    1. Main set, by qualifier kind: architectural height (the CTBUH standard) first,
       else unqualified values, else other labelled qualifiers, else tip/antenna heights.
       Statue, pedestal, floor and unlabelled-qualifier values are never the main height.
    2. If statements carry a P585 point in time, only the latest ones are kept
       (heights that changed over time are history, not conflicts).
    3. Preferred rank wins over normal rank (Wikidata's own choice).
    4. The remaining values must agree within max(1 %, 2 m).
    5. The main height may not be above a stated tip/antenna height (inconsistent sources).
    """
    if not statements:
        return None, "No height in a length unit"
    for s in statements:
        s.setdefault("kind", height_kind(s["quals"]))
    by_kind: dict[str, list[dict]] = {}
    for s in statements:
        by_kind.setdefault(s["kind"], []).append(s)
    for kind in ("architectural", "unqualified", "other", "tip"):
        if by_kind.get(kind):
            main, basis = by_kind[kind], kind
            break
    else:
        return None, "No main height (only statue, pedestal, floor or unlabelled values)"
    dated = [s for s in main if s["pit"]]
    if dated:
        latest = max(s["pit"] for s in dated)
        main = [s for s in dated if s["pit"] == latest]
        basis += ", latest point in time"
    candidates = [s for s in main if s["preferred"]] or main
    values = [s["m"] for s in candidates]
    hi, lo = max(values), min(values)
    if hi - lo > height_limit(hi):
        return None, (f"Height source conflict > max({LANDMARK_CONFLICT_PCT:g}%, "
                      f"{LANDMARK_CONFLICT_ABS_M:g} m)")
    value = statistics.median(values)
    tips = [s["m"] for s in by_kind.get("tip", [])]
    if not basis.startswith("tip") and tips and value > max(tips) + height_limit(max(tips)):
        return None, "Height above the stated tip/antenna height (inconsistent sources)"
    return value, basis


def height_trace(statements: list[dict], result: str) -> str:
    """One line listing every height statement and the choice made (for the report)."""
    parts = []
    for s in sorted(statements, key=lambda x: x["m"]):
        quals = ", ".join(sorted(s["quals"])) or "no qualifier"
        extra = " preferred" if s["preferred"] else ""
        if s["pit"]:
            extra += f" @{s['pit'][0]}"
        parts.append(f"{s['m']:,.1f} m [{s.get('kind', height_kind(s['quals']))}: {quals}]{extra}")
    return "; ".join(parts) + f" → {result}"


LANDMARK_COUNTRY_QUERY = """# group2:landmark-countries
SELECT ?item ?c ?cLabel ?iso WHERE {{
  {values}
  ?item wdt:P17 ?c .
  MINUS {{ ?c wdt:P576 ?dissolved }}
  ?c rdfs:label ?cLabel .
  FILTER(LANG(?cLabel) = "en")
  OPTIONAL {{ ?c wdt:P298 ?iso }}
}}"""


def fetch_rest_countries(store: RawStore) -> dict[str, str]:
    """Returns {ISO alpha-3: REST Countries short common name}."""
    print("Fetching REST Countries v3.1 source file (GitLab)...", flush=True)
    errors = []
    for url in REST_COUNTRIES_URLS:
        try:
            data = http_get(url, label="REST Countries countriesV3.1.json")
        except FetchError as exc:
            errors.append(str(exc))
            continue
        try:
            parsed = json.loads(data.decode("utf-8"))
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
            if not isinstance(c, dict):
                continue
            iso = str(c.get("cca3") or "").upper()
            name = ((c.get("name") or {}).get("common") or "").strip()
            if len(iso) == 3 and name:
                names[iso] = name
        return names
    raise FetchError("REST Countries could not be fetched: " + " | ".join(errors))


class CountryResolver:
    """Looks up P17 countries for landmark QIDs (batched, cached) and maps them to short names."""

    def __init__(self, store: RawStore, iso_to_name: dict[str, str]):
        self.store = store
        self.iso_to_name = iso_to_name
        self.cache: dict[str, list[str]] = {}
        self.unmapped = 0
        self.batches = 0

    def lookup(self, qids: list[str]) -> None:
        todo = [q for q in dict.fromkeys(qids) if q not in self.cache]
        if not todo:
            return
        found: dict[str, set[str]] = {q: set() for q in todo}
        for start in range(0, len(todo), QID_BATCH):
            batch = todo[start:start + QID_BATCH]
            self.batches += 1
            n = self.batches
            rows, _ = run_sparql(self.store, f"qlever-landmark-countries:{n}",
                                 f"qlever-landmark-countries-{n}.json",
                                 f"QLever Wikidata SPARQL: landmark countries P17 (batch {n}, "
                                 f"{len(batch)} items)",
                                 LANDMARK_COUNTRY_QUERY.format(values=values_clause("item", batch)))
            for row in rows:
                qid = qid_of(bval(row, "item"))
                label = (bval(row, "cLabel") or "").strip()
                iso = (bval(row, "iso") or "").upper()
                if qid not in found or not label:
                    continue
                short = self.iso_to_name.get(iso)
                if short:
                    found[qid].add(short)
                else:
                    found[qid].add(label)
                    self.unmapped += 1
        for qid, names in found.items():
            self.cache[qid] = sorted(names)


class NameIndex:
    """Same-named structures among the rows a category query already returned.

    No extra SPARQL: a global rdfs:label search over all of Wikidata cost ~25 s of
    QLever's 30 s-per-60 s budget and caused HTTP 429. Lower-ranked copies are still
    removed by dedupe_by_label; this index excludes a name when another copy is about
    as well known (>= LANDMARK_NAME_SHARE_RATIO of the sitelinks), so neither is "the" one.
    """

    def __init__(self):
        self.by_label: dict[str, dict[str, int]] = {}

    def add(self, items) -> None:
        for it in items:
            entry = self.by_label.setdefault(it["label"].strip().casefold(), {})
            entry[it["qid"]] = max(entry.get(it["qid"], 0), int(it["sitelinks"]))

    def rivals(self, item: dict) -> list[tuple[str, int]]:
        floor = max(LANDMARK_MIN_SITELINKS, item["sitelinks"] * LANDMARK_NAME_SHARE_RATIO)
        others = self.by_label.get(item["label"].strip().casefold(), {})
        return sorted((q, n) for q, n in others.items() if q != item["qid"] and n >= floor)


def landmark_class_problem(types: list[str]) -> str | None:
    """Exclusion reason when the P31 classes do not describe a real structure."""
    if not types:
        return "No class (P31) found"
    folded = [t.casefold() for t in types]
    non_structure = [t for t in folded if not STRUCTURE_CLASS_RE.search(t)]
    hit = first_rule_match(non_structure, LANDMARK_DENY_RULES)
    if hit:
        return f"{hit[0]}"
    if len(non_structure) == len(folded):
        return "Not a building or monument (P31 names no structure)"
    return None


class LandmarkVetter:
    """Class, name, statue and country checks for the best-ranked landmark candidates."""

    def __init__(self, store: RawStore, countries: CountryResolver):
        self.countries = countries
        self.types = TypeResolver(store, "qlever-landmark-types",
                                  "QLever Wikidata SPARQL: landmark classes (P31)")
        self.names = NameIndex()

    def prepare(self, batch: list[dict]) -> None:
        qids = [c["qid"] for c in batch]
        self.types.lookup(qids)
        self.countries.lookup(qids)

    def check(self, c: dict, exclusions: dict, *, heights: bool = False) -> dict | None:
        label = c["label"]
        types = self.types.get(c["qid"])
        problem = landmark_class_problem(types)
        if problem:
            add_exclusion(exclusions, problem, f"{label} ({', '.join(types) or 'none'})")
            return None
        if GENERIC_LANDMARK_NAME_RE.match(label.strip()):
            add_exclusion(exclusions, "Generic name without a place (ambiguous)", label)
            return None
        rivals = self.names.rivals(c)
        if rivals:
            add_exclusion(exclusions, "Ambiguous name (another well-known structure in the results "
                                      "has the same name)",
                          f"{label} (also {', '.join(q for q, _ in rivals[:3])})")
            return None
        if heights:
            is_statue = c.get("statueSignal") or any(STATUE_CLASS_RE.search(t.casefold()) for t in types)
            values = c.get("allHeights") or []
            if is_statue and values and max(values) - min(values) > height_limit(max(values)):
                add_exclusion(exclusions, "Statue height ambiguous (statue vs. pedestal)",
                              f"{label} ({', '.join(f'{v:g} m' for v in sorted(set(values)))})")
                return None
        names = self.countries.cache.get(c["qid"]) or []
        if not names:
            add_exclusion(exclusions, "No current country (P17)", label)
            return None
        return {**c, "label": capitalize_label(label), "sub": " / ".join(names)}


HEIGHT_TRACE_NAMES = ("Empire State Building", "Statue of Liberty", "Eiffel Tower")

# Reasoned exclusions (like Group 1): the live data is wrong upstream, and no value is
# ever typed in by hand, so the item is left out with the reason shown in the report.
LANDMARK_HEIGHT_EXCLUDED_QIDS = {
    "Q9188": "Upstream Wikidata height data is factually incorrect (lists 453 m)",  # Empire State Building
}


def build_landmark_heights(store: RawStore, vetter: LandmarkVetter) -> tuple[list[dict], dict, dict]:
    print("Fetching landmark heights (P2048) from QLever...", flush=True)
    rows = run_sparql_sitelinks(store, "qlever-landmarks-height", "qlever-landmarks-height.json",
                                "QLever Wikidata SPARQL: landmark heights (P2048)", LANDMARK_HEIGHT_QUERY)
    items: dict[str, dict] = {}
    for row in rows:
        qid = qid_of(bval(row, "item"))
        label = (bval(row, "label") or "").strip()
        links = to_float(bval(row, "sitelinks"))
        st = bval(row, "st")
        if not qid or not label or links is None or not st:
            continue
        item = items.setdefault(qid, {"qid": qid, "label": label, "sitelinks": int(links),
                                      "statements": {}, "uses": set()})
        if bval(row, "useLabel"):
            item["uses"].add(bval(row, "useLabel"))
        rec = item["statements"].setdefault(st, {
            "amount": to_float(bval(row, "amount")),
            "unit": bval(row, "unit") or "",
            "preferred": bval(row, "rank") == RANK_PREFERRED,
            "quals": set(),
            "pit": None,
        })
        qual_text = bval(row, "qualLabel") or (qid_of(bval(row, "qual")) if bval(row, "qual") else None)
        if qual_text:
            rec["quals"].add(qual_text.casefold())
        pit = parse_rdf_date(bval(row, "pit"))
        if pit and (rec["pit"] is None or pit > rec["pit"]):
            rec["pit"] = pit

    exclusions: dict[str, list[str]] = {}
    notes: dict[str, int] = {}
    traces: dict[str, str] = {}
    eligible = []
    for item in items.values():
        tag = item["label"]
        if not check_name(tag, exclusions, year_category=False):
            continue
        if any(UNFINISHED_RE.search(u) for u in item["uses"]):
            add_exclusion(exclusions, "Not completed (state of use P5817)", tag)
            continue
        stmts = []
        for s in item["statements"].values():
            factor = LENGTH_UNITS_TO_M.get(s["unit"])
            if s["amount"] is None or factor is None:
                continue
            stmts.append({**s, "m": s["amount"] * factor, "kind": height_kind(s["quals"])})
        height, note = resolve_height_m(stmts)
        upstream = LANDMARK_HEIGHT_EXCLUDED_QIDS.get(item["qid"])
        if tag in HEIGHT_TRACE_NAMES:
            traces[tag] = height_trace(stmts, f"excluded: {upstream}" if upstream else
                                       f"{height:,.1f} m ({note})" if height is not None
                                       else f"excluded: {note}")
        if upstream:
            add_exclusion(exclusions, upstream, f"{tag} ({item['qid']})")
            continue
        if height is None:
            add_exclusion(exclusions, note, tag)
            continue
        metres = int(round(height))
        if metres < LANDMARK_MIN_HEIGHT_M:
            add_exclusion(exclusions, f"Lower than {LANDMARK_MIN_HEIGHT_M} m", f"{tag} ({metres} m)")
            continue
        notes[note] = notes.get(note, 0) + 1
        eligible.append({**item, "value": metres, "allHeights": [s["m"] for s in stmts],
                         "statueSignal": any(s["kind"] in ("statue", "pedestal") for s in stmts)})

    eligible.sort(key=lambda x: (-x["sitelinks"], x["label"]))
    eligible = dedupe_by_label(eligible, exclusions)
    vetter.names.add(items.values())
    chosen = select_vetted(eligible, LANDMARK_HEIGHT_TARGET, vetter.prepare,
                           lambda c: vetter.check(c, exclusions, heights=True))
    out = [{
        "id": c["qid"],
        "label": c["label"],
        "sub": c["sub"],
        "value": c["value"],
        "display": f"{c['value']:,} m",
        "sourceRef": f"Wikidata {c['qid']} P2048",
    } for c in chosen]
    stats = {"rows": len(rows), "eligible": len(eligible), "notes": notes, "traces": traces,
             "rowQids": set(items),
             "minSitelinks": min((c["sitelinks"] for c in chosen), default=0)}
    return out, exclusions, stats


def resolve_built_year(statements: list[dict]) -> tuple[int | None, str, str]:
    """Year completed. Returns (year, property, note) or (None, exclusion reason, "").

    * Several exact official openings (P1619): the earliest one (first opening).
    * One exact P1619 more than 50 years after the inception (P571): the opening is a
      later reopening (Notre-Dame de Paris 2024 after the 2019 fire), so P571 is used.
    * Otherwise P1619, else P571 (preferred rank, exact year and agreement as usual).
    """
    openings = sorted({y for s in statements if s["prop"] == "P1619"
                       and s["precision"] is not None and s["precision"] >= MIN_TIME_PRECISION
                       and (y := parse_rdf_year(s["time"])) is not None})
    inception_years = [y for s in statements if s["prop"] == "P571"
                       and (y := parse_rdf_year(s["time"])) is not None]
    if len(openings) > 1:
        return openings[0], "P1619", "earliest of several openings"
    if openings:
        first = openings[0]
        if inception_years and first - min(inception_years) > LANDMARK_REOPEN_GAP_YEARS:
            year, how = resolve_year(statements, ("P571",))
            if year is None:
                return None, ("Opening date is a later reopening and the inception (P571) "
                              "has no usable exact year"), ""
            return year, "P571", f"P1619 is > {LANDMARK_REOPEN_GAP_YEARS} years later (reopening)"
        return first, "P1619", ""
    year, how = resolve_year(statements, ("P1619", "P571"))
    return (year, how, "") if year is not None else (None, how, "")


def build_year_items(rows: list[dict], now_year: int, exclusions: dict, *,
                     prop_order: tuple[str, ...] = (), resolver=None,
                     min_year: int | None = None, max_year: int | None = None,
                     min_reason: str | None = None, max_reason: str | None = None,
                     max_label_len: int | None = None, sensitive_names: bool = False,
                     check_unfinished: bool = False, check_period: bool = False
                     ) -> tuple[list[dict], dict[str, int]]:
    """Shared filtering for the year categories (landmarks-built, events, inventions).

    `resolver(statements)` returns (year, property, note) or (None, reason, "");
    by default the properties in `prop_order` are tried in order.
    """
    if resolver is None:
        def resolver(statements):
            year, how = resolve_year(statements, prop_order)
            return year, how, ""
    items = collect_time_statements(rows)
    eligible = []
    used_props: dict[str, int] = {}
    for item in items.values():
        tag = item["label"]
        if not check_name(tag, exclusions, year_category=True):
            continue
        if max_label_len is not None and len(tag) > max_label_len:
            add_exclusion(exclusions, f"Name longer than {max_label_len} characters", tag)
            continue
        if check_period and PERIOD_NAME_RE.search(tag):
            add_exclusion(exclusions, "Long period or era (not a single event)", tag)
            continue
        if sensitive_names and SENSITIVE_EVENT_NAME_RE.search(tag):
            add_exclusion(exclusions, SENSITIVE_EVENT_REASON, tag)
            continue
        if check_unfinished and any(UNFINISHED_RE.search(u) for u in item["uses"]):
            add_exclusion(exclusions, "Not completed (state of use P5817)", tag)
            continue
        year, how, note = resolver(list(item["statements"].values()))
        if year is None:
            add_exclusion(exclusions, how, tag)
            continue
        if not check_year_item(item, year, now_year, exclusions, min_year, max_year,
                               min_reason, max_reason):
            continue
        key = f"{how} ({note})" if note else how
        used_props[key] = used_props.get(key, 0) + 1
        eligible.append({**item, "value": year, "prop": how})
    eligible.sort(key=lambda x: (-x["sitelinks"], x["label"]))
    return dedupe_by_label(eligible, exclusions), used_props


def build_landmark_built(store: RawStore, vetter: LandmarkVetter, now_year: int
                         ) -> tuple[list[dict], dict, dict]:
    print("Fetching landmark completion years (P1619 / P571) from QLever...", flush=True)
    rows = run_sparql_sitelinks(store, "qlever-landmarks-built", "qlever-landmarks-built.json",
                                "QLever Wikidata SPARQL: landmark opening / inception dates (P1619, P571)",
                                LANDMARK_BUILT_QUERY)
    exclusions: dict[str, list[str]] = {}
    eligible, used = build_year_items(rows, now_year, exclusions, resolver=resolve_built_year,
                                      check_unfinished=True)
    vetter.names.add({"qid": qid_of(bval(r, "item")), "label": bval(r, "label") or "",
                      "sitelinks": to_float(bval(r, "sitelinks")) or 0}
                     for r in rows if qid_of(bval(r, "item")) and bval(r, "label"))
    chosen = select_vetted(eligible, LANDMARK_BUILT_TARGET, vetter.prepare,
                           lambda c: vetter.check(c, exclusions))
    out = [{
        "id": c["qid"],
        "label": c["label"],
        "sub": c["sub"],
        "value": c["value"],
        "display": fmt_year(c["value"]),
        "sourceRef": f"Wikidata {c['qid']} {c['prop']}",
    } for c in chosen]
    stats = {"rows": len(rows), "eligible": len(eligible), "props": used,
             "rowQids": {qid_of(bval(r, "item")) for r in rows},
             "minSitelinks": min((c["sitelinks"] for c in chosen), default=0)}
    return out, exclusions, stats


# --------------------------------------------------------------------------
# 5) Historical events (P580 for multi-year events, else P585 / P580, P619 for spaceflights)
# --------------------------------------------------------------------------
def events_query() -> str:
    roots = " ".join(f"wd:{q}" for q in EVENT_ROOT_CLASSES)
    excluded = " ".join(f"wd:{q}" for q in EVENT_EXCLUDED_CLASSES)
    return f"""# group2:events
SELECT ?item ?label ?sitelinks ?prop ?st ?t ?prec ?rank WHERE {{
  {{
    SELECT DISTINCT ?item ?sitelinks WHERE {{
      VALUES ?root {{ {roots} }}
      ?item wdt:P31/wdt:P279* ?root .
      ?item {SITELINKS_TOKEN} ?sitelinks .
      FILTER(?sitelinks >= {EVENT_MIN_SITELINKS})
    }}
  }}
  MINUS {{ VALUES ?bad {{ {excluded} }} ?item wdt:P31/wdt:P279* ?bad . }}
  ?item rdfs:label ?label .
  FILTER(LANG(?label) = "en")
  {{
    {{ ?item p:P585 ?st . ?st psv:P585 ?tv . BIND("P585" AS ?prop) }}
    UNION
    {{ ?item p:P580 ?st . ?st psv:P580 ?tv . BIND("P580" AS ?prop) }}
    UNION
    {{ ?item p:P582 ?st . ?st psv:P582 ?tv . BIND("P582" AS ?prop) }}
    UNION
    {{ ?item p:P619 ?st . ?st psv:P619 ?tv . BIND("P619" AS ?prop) }}
  }}
  ?st wikibase:rank ?rank .
  FILTER(?rank != wikibase:DeprecatedRank)
  ?tv wikibase:timeValue ?t ;
      wikibase:timePrecision ?prec .
}}"""


def resolve_event_year(statements: list[dict]) -> tuple[int | None, str, str]:
    """Event year. A multi-year event (start P580 and end P582) uses its START year, even
    when it also has a point in time (Vietnam War: 1955, not 1975). Other events use
    P585, then P580, then P619 (launch date of spaceflights)."""
    props = {s["prop"] for s in statements}
    multi_year = "P580" in props and "P582" in props
    order = ("P580", "P585", "P619") if multi_year else ("P585", "P580", "P619")
    year, how = resolve_year(statements, order)
    if year is None:
        return None, how, ""
    return year, how, "start of multi-year event" if multi_year and how == "P580" else ""


def event_class_problem(types: list[str]) -> str | None:
    folded = [t.casefold() for t in types]
    hit = first_rule_match(folded, EVENT_DENY_RULES)
    if hit:
        return hit[0]
    periods = [t for t in folded if PERIOD_CLASS_RE.search(t)]
    if periods and all(classify([t], EVENT_TYPE_RULES, None) is None for t in folded):
        return "Historical period, not a single event (P31)"
    return None


def build_events(store: RawStore, now_year: int) -> tuple[list[dict], dict, dict]:
    print("Fetching historical events (P580 / P582 / P585 / P619) from QLever...", flush=True)
    rows = run_sparql_sitelinks(store, "qlever-events", "qlever-events.json",
                                "QLever Wikidata SPARQL: historical events (P585, P580, P582, P619)",
                                events_query())
    exclusions: dict[str, list[str]] = {}
    eligible, used = build_year_items(
        rows, now_year, exclusions, resolver=resolve_event_year, check_period=True,
        min_year=EVENT_MIN_YEAR, max_year=EVENT_MAX_YEAR,
        min_reason=f"Before {fmt_year(EVENT_MIN_YEAR)} (legendary or unverifiable date)",
        max_reason=f"After {EVENT_MAX_YEAR} (too recent for the pool)",
        max_label_len=EVENT_MAX_LABEL_LEN, sensitive_names=True)
    types = TypeResolver(store, "qlever-event-types", "QLever Wikidata SPARQL: event classes (P31)")
    defaulted = 0

    def check(c: dict) -> dict | None:
        nonlocal defaulted
        classes = types.get(c["qid"])
        problem = event_class_problem(classes)
        if problem:
            add_exclusion(exclusions, problem, f"{c['label']} ({', '.join(classes) or 'none'})")
            return None
        sub = classify_item(c["label"], classes, EVENT_TYPE_RULES, EVENT_TYPE_DEFAULT)
        defaulted += sub == EVENT_TYPE_DEFAULT
        return {**c, "label": capitalize_label(c["label"]), "sub": sub}

    chosen = select_vetted(eligible, EVENT_TARGET,
                           lambda batch: types.lookup([c["qid"] for c in batch]), check)
    out = [{
        "id": c["qid"],
        "label": c["label"],
        "sub": c["sub"],
        "value": c["value"],
        "display": fmt_year(c["value"]),
        "sourceRef": f"Wikidata {c['qid']} {c['prop']}",
    } for c in chosen]
    stats = {"rows": len(rows), "eligible": len(eligible), "props": used, "defaulted": defaulted,
             "rowQids": {qid_of(bval(r, "item")) for r in rows},
             "multiYear": sum(1 for c in chosen if c["prop"] == "P580"
                              and any(s["prop"] == "P582" for s in c["statements"].values())),
             "minSitelinks": min((c["sitelinks"] for c in chosen), default=0)}
    return out, exclusions, stats


# --------------------------------------------------------------------------
# 6) Inventions and discoveries (P575, or P571)
# --------------------------------------------------------------------------
def inventions_query() -> str:
    tech = " ".join(f"wd:{q}" for q in TECH_ROOT_CLASSES)
    return f"""# group2:inventions
SELECT ?item ?label ?sitelinks ?prop ?st ?t ?prec ?rank WHERE {{
  {{
    SELECT DISTINCT ?item ?sitelinks WHERE {{
      {{ ?item wdt:P575 ?discovered }}
      UNION
      {{ ?item wdt:P61 ?inventor }}
      UNION
      {{ VALUES ?tech {{ {tech} }} ?item wdt:P279+ ?tech . ?item wdt:P571 ?inception }}
      ?item {SITELINKS_TOKEN} ?sitelinks .
      FILTER(?sitelinks >= {INVENTION_MIN_SITELINKS})
    }}
  }}
  MINUS {{ ?item wdt:P1086 ?atomicNumber }}
  MINUS {{ ?item wdt:P397 ?parentBody }}
  MINUS {{ ?item wdt:P6257 ?rightAscension }}
  MINUS {{ ?item wdt:P31/wdt:P279* wd:Q6999 }}
  MINUS {{ ?item wdt:P171 ?parentTaxon }}
  MINUS {{ ?item wdt:P625 ?coordinates }}
  MINUS {{ ?item wdt:P31 wd:Q5 }}
  ?item rdfs:label ?label .
  FILTER(LANG(?label) = "en")
  {{
    {{ ?item p:P575 ?st . ?st psv:P575 ?tv . BIND("P575" AS ?prop) }}
    UNION
    {{ ?item p:P571 ?st . ?st psv:P571 ?tv . BIND("P571" AS ?prop) }}
  }}
  ?st wikibase:rank ?rank .
  FILTER(?rank != wikibase:DeprecatedRank)
  ?tv wikibase:timeValue ?t ;
      wikibase:timePrecision ?prec .
}}"""


INVENTIONS_QUERY = inventions_query()


def invention_rank_key(item: dict) -> tuple:
    return (-item["sitelinks"], 0 if item["prop"] == "P575" else 1, item["value"], item["label"])


def build_inventions(store: RawStore, now_year: int) -> tuple[list[dict], dict, dict]:
    print("Fetching inventions and discoveries (P575 / P571) from QLever...", flush=True)
    rows = run_sparql_sitelinks(store, "qlever-inventions", "qlever-inventions.json",
                                "QLever Wikidata SPARQL: inventions and discoveries (P575, P571)",
                                INVENTIONS_QUERY)
    exclusions: dict[str, list[str]] = {}
    eligible, used = build_year_items(rows, now_year, exclusions, prop_order=("P575", "P571"),
                                      min_year=INVENTION_MIN_YEAR)
    # Deterministic tie-break at equal sitelinks: a direct invention/discovery date (P575)
    # first, then the older year, then the name (Printing press, 80 sitelinks, 1439 P575).
    eligible.sort(key=invention_rank_key)
    types = TypeResolver(store, "qlever-invention-types",
                         "QLever Wikidata SPARQL: invention classes (P31, P279)", include_subclass=True)
    defaulted = 0

    def check(c: dict) -> dict | None:
        nonlocal defaulted
        classes = types.get(c["qid"])
        hit = first_rule_match([c["label"]] + classes, INVENTION_DENY_RULES)
        if hit:
            add_exclusion(exclusions, f"Not an invention or discovery: {hit[0].lower()}",
                          f"{c['label']} ({hit[1]})")
            return None
        sub = classify_item(c["label"], classes, INVENTION_FIELD_RULES, INVENTION_FIELD_DEFAULT)
        defaulted += sub == INVENTION_FIELD_DEFAULT
        return {**c, "label": capitalize_label(c["label"]), "sub": sub}

    chosen = select_vetted(eligible, INVENTION_TARGET,
                           lambda batch: types.lookup([c["qid"] for c in batch]), check)
    out = [{
        "id": c["qid"],
        "label": c["label"],
        "sub": c["sub"],
        "value": c["value"],
        "display": fmt_year(c["value"]),
        "sourceRef": f"Wikidata {c['qid']} {c['prop']}",
    } for c in chosen]
    stats = {"rows": len(rows), "eligible": len(eligible), "props": used, "defaulted": defaulted,
             "rowQids": {qid_of(bval(r, "item")) for r in rows},
             "minSitelinks": min((c["sitelinks"] for c in chosen), default=0)}
    return out, exclusions, stats


# --------------------------------------------------------------------------
# Missing key items: live trace (diagnostic only, never fatal)
# --------------------------------------------------------------------------
TRACE_QUERY = """# group2:trace
SELECT ?name ?item ?sitelinks ?prop ?t ?prec ?rank WHERE {{
  VALUES ?name {{ {names} }}
  ?item rdfs:label ?name .
  ?item {sitelinks} ?sitelinks .
  FILTER(?sitelinks >= 20)
  OPTIONAL {{
    {{
      {{ ?item p:P585 ?st . ?st psv:P585 ?tv . BIND("P585" AS ?prop) }}
      UNION {{ ?item p:P580 ?st . ?st psv:P580 ?tv . BIND("P580" AS ?prop) }}
      UNION {{ ?item p:P582 ?st . ?st psv:P582 ?tv . BIND("P582" AS ?prop) }}
      UNION {{ ?item p:P619 ?st . ?st psv:P619 ?tv . BIND("P619" AS ?prop) }}
      UNION {{ ?item p:P575 ?st . ?st psv:P575 ?tv . BIND("P575" AS ?prop) }}
      UNION {{ ?item p:P571 ?st . ?st psv:P571 ?tv . BIND("P571" AS ?prop) }}
      UNION {{ ?item p:P1619 ?st . ?st psv:P1619 ?tv . BIND("P1619" AS ?prop) }}
    }}
    ?st wikibase:rank ?rank .
    ?tv wikibase:timeValue ?t ;
        wikibase:timePrecision ?prec .
  }}
}}"""


def name_variants(names: tuple[str, ...]) -> list[str]:
    out = []
    for name in names:
        for variant in (name, name[:1].lower() + name[1:], name[:1].upper() + name[1:]):
            if variant not in out:
                out.append(variant)
    return out


def exclusion_reason_for(label: str, exclusions: dict) -> str | None:
    for reason, entries in exclusions.items():
        for entry in entries:
            if entry == label or entry.startswith(label + " ("):
                return reason
    return None


def trace_missing(store: RawStore, cid: str, missing: list[tuple[str, tuple[str, ...]]],
                  exclusions: dict, row_qids: set[str]) -> list[str]:
    """Explains, from live data, why key items are not in the pool."""
    if not missing:
        return []
    names = []
    for _, variants in missing:
        names.extend(v for v in name_variants(variants) if v not in names)
    try:
        rows, _ = run_sparql(store, f"qlever-trace-{cid}", f"qlever-trace-{cid}.json",
                             f"QLever Wikidata SPARQL: missing key item trace ({cid})",
                             TRACE_QUERY.format(names=" ".join(sparql_en_literal(n) for n in names),
                                                sitelinks=store.sitelinks_path))
        found: dict[str, dict] = {}
        for row in rows:
            qid = qid_of(bval(row, "item"))
            if not qid:
                continue
            rec = found.setdefault(qid, {"name": bval(row, "name") or "", "dates": set(),
                                         "sitelinks": int(to_float(bval(row, "sitelinks")) or 0)})
            prop, year = bval(row, "prop"), parse_rdf_year(bval(row, "t"))
            if prop and year is not None:
                rec["dates"].add((prop, year, to_int(bval(row, "prec")) or 0))
        types = TypeResolver(store, f"qlever-trace-types-{cid}",
                             f"QLever Wikidata SPARQL: missing key item classes ({cid})")
        types.lookup(list(found))
    except Exception as exc:  # diagnostics must never break the build
        return [f"Trace failed: {exc}"]

    lines = []
    for display, variants in missing:
        wanted = {v.casefold() for v in name_variants(variants)}
        hits = sorted(((q, r) for q, r in found.items() if r["name"].casefold() in wanted),
                      key=lambda x: -x[1]["sitelinks"])
        if not hits:
            lines.append(f"{display}: no Wikidata item with this English label and ≥ 20 sitelinks")
            continue
        for qid, rec in hits[:2]:
            dates = ", ".join(f"{p} {fmt_year(y)} (precision {pr})"
                              for p, y, pr in sorted(rec["dates"])) or "no date statements"
            classes = ", ".join(types.get(qid)) or "none"
            reason = exclusion_reason_for(rec["name"], exclusions)
            if reason:
                verdict = f"excluded — {reason}"
            elif qid in row_qids:
                verdict = "returned by the category query but not selected (ranked below the target)"
            else:
                verdict = ("not returned by the category query (its classes or date properties "
                           "are outside the query)")
            lines.append(f"{display}: {rec['name']} ({qid}, {rec['sitelinks']} sitelinks) — "
                         f"P31: {classes} — dates: {dates} — {verdict}")
    return lines


# --------------------------------------------------------------------------
# Category files and validation
# --------------------------------------------------------------------------
def make_category(cid: str, title: str, prompt: str, unit: str, normal_sort: str,
                  asc_label: str, desc_label: str, source_note: str, sources: list[dict],
                  items: list[dict], generated_at: str) -> dict:
    ordered = sorted(items, key=lambda x: (x["value"], x["label"]),
                     reverse=(normal_sort == "desc"))
    return {
        "id": cid,
        "group": GROUP,
        "title": title,
        "prompt": prompt,
        "unit": unit,
        "normalSort": normal_sort,
        "directions": {"asc": asc_label, "desc": desc_label},
        "drawRules": dict(DRAW_RULES[cid]),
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


YEAR_CATEGORIES = ("landmarks-built", "historical-events", "inventions")
INTEGER_CATEGORIES = YEAR_CATEGORIES + ("chemical-elements", "landmarks-height")
CAPITALIZED_CATEGORIES = ("landmarks-height", "landmarks-built", "historical-events", "inventions")


def validate_category(cat: dict, count_range: tuple[int, int]) -> list[str]:
    errors: list[str] = []
    _walk_empty(cat, cat.get("id", "category"), errors)
    if cat.get("normalSort") not in ("asc", "desc"):
        errors.append("normalSort must be 'asc' or 'desc'")
    if cat.get("drawRules") != DRAW_RULES.get(cat.get("id")):
        errors.append("drawRules do not match the category specification")
    items = cat.get("items") or []
    lo, hi = count_range
    if not lo <= len(items) <= hi:
        errors.append(f"item count {len(items)} is outside {lo}-{hi}")
    if cat.get("itemCount") != len(items):
        errors.append("itemCount does not match items")
    ids, labels = set(), set()
    for i, item in enumerate(items):
        for key in ("id", "label", "sub", "display", "sourceRef"):
            if not isinstance(item.get(key), str) or not item[key].strip():
                errors.append(f"items[{i}].{key}: missing or not text")
        value = item.get("value")
        if isinstance(value, bool) or not isinstance(value, (int, float)) or not math.isfinite(value):
            errors.append(f"items[{i}].value: not a finite number")
            continue
        if cat.get("id") in INTEGER_CATEGORIES and not isinstance(value, int):
            errors.append(f"items[{i}].value: must be a whole number")
        if cat.get("id") in YEAR_CATEGORIES:
            if value == 0:
                errors.append(f"items[{i}].value: year 0 does not exist")
            elif item.get("display") != fmt_year(int(value)):
                errors.append(f"items[{i}].display does not match the year")
        if re.search(r"\d", str(item.get("sub", ""))):
            errors.append(f"items[{i}].sub contains digits (could give the value away): {item.get('sub')}")
        if has_parentheses(str(item.get("label", ""))):
            errors.append(f"items[{i}].label contains parentheses: {item.get('label')}")
        label = str(item.get("label", ""))
        if cat.get("id") in CAPITALIZED_CATEGORIES and label != capitalize_label(label):
            errors.append(f"items[{i}].label does not start with a capital letter: {label}")
        if cat.get("id") == "historical-events":
            if len(label) > EVENT_MAX_LABEL_LEN:
                errors.append(f"items[{i}].label longer than {EVENT_MAX_LABEL_LEN} characters: {label}")
            if not EVENT_MIN_YEAR <= value <= EVENT_MAX_YEAR:
                errors.append(f"items[{i}].value outside {EVENT_MIN_YEAR}..{EVENT_MAX_YEAR}: {value}")
        if item.get("id") in ids:
            errors.append(f"items[{i}].id duplicated: {item.get('id')}")
        ids.add(item.get("id"))
        label_key = str(item.get("label", "")).casefold()
        if label_key in labels:
            errors.append(f"items[{i}].label duplicated: {item.get('label')}")
        labels.add(label_key)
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
    lines.append("")
    return lines


def category_section(cat: dict, info: dict, rng: random.Random) -> list[str]:
    items = cat["items"]
    by_value = sorted(items, key=lambda x: (x["value"], x["label"]))
    lo, hi = info["range"]
    lines = [f"### {cat['id']} — {cat['title']}", ""]
    lines.append(f"- Items: **{len(items)}** (allowed {lo}–{hi})")
    lines.append(f"- sourceNote: {cat['sourceNote']}")
    lines.append(f"- drawRules: `{json.dumps(cat['drawRules'])}`")
    lines.append(f"- normalSort: `{cat['normalSort']}` "
                 f"(asc: {cat['directions']['asc']}; desc: {cat['directions']['desc']})")
    for note in info.get("notes", []):
        lines.append(f"- {note}")
    lines.append("")

    checks = info.get("checks") or []
    if checks:
        lines += ["**Key item check**", "", "| check | result | item |", "|---|---|---|"]
        for name, found in checks:
            if found:
                lines.append(f"| {md(name)} | PASS | {md(found['label'])} — {md(found['sub'])} — "
                             f"{md(found['display'])} |")
            elif (cat["id"], name) in REPORT_INFO_CHECKS:
                lines.append(f"| {md(name)} | INFO | not in pool (below the cut-off; no warning) |")
            else:
                lines.append(f"| {md(name)} | FAIL | not in pool |")
        lines.append("")

    absent = info.get("absentChecks") or []
    if absent:
        lines += ["**Must-be-excluded check**", "", "| item | result |", "|---|---|"]
        for name, found in absent:
            lines.append(f"| {md(name)} | " + (f"FAIL — still in pool ({md(found['display'])})"
                                                if found else "PASS — not in pool") + " |")
        lines.append("")

    traces = info.get("traces") or []
    if traces:
        lines += ["**Height statements of key landmarks** (height choice; class, name and statue "
                  "checks come after it)", ""] + [f"- {md(t)}" for t in traces] + [""]

    missing = info.get("missingTrace") or []
    if missing:
        lines += ["**Missing key item trace (live Wikidata via QLever)**", ""]
        lines += [f"- {md(t)}" for t in missing] + [""]

    if items:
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
    lines.append("")
    return lines


def write_report(path: Path, generated_at: str, store: RawStore, sections: list[tuple[dict, dict]],
                 status: str, warnings: list[str], failure: str | None) -> None:
    lines = ["# SixUp — Group 2 (History, Science and Architecture) Verification Report", ""]
    lines.append(f"- Status: **{status}**")
    lines.append(f"- Generated (UTC): {generated_at}")
    lines.append(f"- Generator: {GENERATOR}")
    lines.append("- Pool rule: no item is removed for small gaps or equal values; "
                 "the game engine applies `drawRules` when drawing cards.")
    lines.append("- Dates: only Wikidata time precision ≥ 9 (exact year); BCE years are negative "
                 "(e.g. -438 = 438 BCE).")
    lines.append("")
    if failure:
        lines += ["## Failure", "", "```", failure.strip()[-3000:], "```", ""]
    if warnings:
        lines += ["## Warnings", ""] + [f"- {md(w)}" for w in warnings] + [""]

    if sections:
        lines += ["## Summary", "", "| category | items | allowed | drawRules | null/broken |",
                  "|---|---|---|---|---|"]
        for cat, info in sections:
            lo, hi = info["range"]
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
            rng = random.Random(f"{generated_at[:10]}-{cat['id']}")
            lines += category_section(cat, info, rng)

    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text("\n".join(lines).rstrip() + "\n", encoding="utf-8")


# --------------------------------------------------------------------------
# Main
# --------------------------------------------------------------------------
REPORT_CHECKS = {
    "chemical-elements": (("Gold", ("Gold",)), ("Iron", ("Iron",)), ("Hydrogen", ("Hydrogen",)),
                          ("Oxygen", ("Oxygen",)), ("Uranium", ("Uranium",)),
                          ("Plutonium", ("Plutonium",))),
    "solar-system-bodies": (("Sun", ("Sun",)), ("Earth", ("Earth",)), ("Jupiter", ("Jupiter",)),
                            ("Moon", ("Moon",)), ("Titan", ("Titan",)), ("Pluto", ("Pluto",))),
    "landmarks-height": (("Eiffel Tower", ("Eiffel Tower",)), ("Burj Khalifa", ("Burj Khalifa",)),
                         ("Big Ben", ("Big Ben", "Elizabeth Tower")),
                         ("Leaning Tower of Pisa", ("Leaning Tower of Pisa", "Tower of Pisa"))),
    "landmarks-built": (("Eiffel Tower", ("Eiffel Tower",)), ("Burj Khalifa", ("Burj Khalifa",)),
                        ("Statue of Liberty", ("Statue of Liberty",)),
                        ("Empire State Building", ("Empire State Building",)),
                        ("Sydney Opera House", ("Sydney Opera House",)),
                        ("Notre-Dame de Paris", ("Notre-Dame de Paris",))),
    "historical-events": (("Moon Landing", ("Apollo 11", "Moon landing")),
                          ("World War I", ("World War I",)),
                          ("French Revolution", ("French Revolution",)),
                          ("World War II", ("World War II",)),
                          ("Vietnam War", ("Vietnam War",)),
                          ("Treaty of Versailles", ("Treaty of Versailles",))),
    "inventions": (("Penicillin", ("Penicillin",)), ("Telephone", ("Telephone",)),
                   ("Telescope", ("Telescope",)), ("World Wide Web", ("World Wide Web",)),
                   ("Printing press", ("Printing press",)),
                   ("Light bulb", ("Incandescent light bulb",))),
}
# Shown in the report but never a warning when missing (natural cut-off, not a defect).
# Fall of the Berlin Wall has only 39 sitelinks (event threshold 40), so it is not checked.
REPORT_INFO_CHECKS = {("inventions", "Light bulb")}

# Known data traps of the 2026-12-15 run: these must NOT be in the pool (exact name match).
REPORT_ABSENT_CHECKS = {
    "landmarks-height": ("Statue of Liberty", "Olympiastadion", "Empire State Building", "ExxonMobil"),
    "landmarks-built": ("Homs", "Principality of Sealand", "Dong Hoi Airport", "ExxonMobil"),
    "historical-events": ("Trojan War", "Gaza genocide",
                          "Attempted assassination of Donald Trump in Pennsylvania",
                          "Twelve-Day War", "Christchurch mosque shootings"),
    "inventions": ("COVID-19", "Bikini", "Panama Papers"),
}


def find_item(items: list[dict], names: tuple[str, ...]) -> dict | None:
    for name in names:
        exact = next((it for it in items if it["label"].casefold() == name.casefold()), None)
        if exact:
            return exact
    for name in names:
        part = next((it for it in items if name.casefold() in it["label"].casefold()), None)
        if part:
            return part
    return None


def key_checks(cat: dict, warnings: list[str]) -> list[tuple[str, dict | None]]:
    out = []
    for display, names in REPORT_CHECKS.get(cat["id"], ()):
        found = find_item(cat["items"], names)
        if not found and (cat["id"], display) not in REPORT_INFO_CHECKS:
            warnings.append(f"{cat['id']} check: '{display}' is not in the pool (see exclusions)")
        out.append((display, found))
    return out


def absent_checks(cat: dict, warnings: list[str]) -> list[tuple[str, dict | None]]:
    out = []
    for name in REPORT_ABSENT_CHECKS.get(cat["id"], ()):
        found = next((it for it in cat["items"] if it["label"].casefold() == name.casefold()), None)
        if found:
            warnings.append(f"{cat['id']} check: '{name}' must not be in the pool")
        out.append((name, found))
    return out


def missing_key_trace(store: RawStore, cat: dict, checks: list[tuple[str, dict | None]],
                      exclusions: dict, row_qids: set[str]) -> list[str]:
    names = dict(REPORT_CHECKS.get(cat["id"], ()))
    missing = [(display, names[display]) for display, found in checks if not found]
    return trace_missing(store, cat["id"], missing, exclusions, row_qids)


def props_text(props: dict[str, int]) -> str:
    return ", ".join(f"{k}: {v}" for k, v in sorted(props.items())) or "none"


def build_all(root: Path, store: RawStore, generated_at: str, warnings: list[str]
              ) -> list[tuple[dict, dict]]:
    day = generated_at[:10]
    now_year = int(generated_at[:4])
    sections: list[tuple[dict, dict]] = []

    # 1) chemical-elements
    pubchem = fetch_pubchem(store)
    el_items, el_excl, el_forced, el_stats = build_elements(store, pubchem)
    elements = make_category(
        "chemical-elements", "Chemical Elements (Atomic Number)",
        "Sort these chemical elements by atomic number.", "atomic number", "asc",
        "Lowest atomic number → Highest", "Highest atomic number → Lowest",
        f"Atomic number, symbol and chemical group — PubChem periodic table (NCBI PUG REST); "
        f"best-known elements ranked by Wikidata sitelinks via QLever (matched on P1086, "
        f"symbol cross-checked with P246). Retrieved {day}.",
        store.pick("pubchem", "qlever-elements"), el_items, generated_at)
    sections.append((elements, {
        "range": ELEMENT_RANGE, "exclusions": el_excl, "checks": key_checks(elements, warnings),
        "notes": [f"Wikidata rows: {el_stats['rows']}; eligible elements: {el_stats['eligible']}; "
                  f"top {len(el_items)} by sitelinks kept (lowest kept sitelinks: "
                  f"{el_stats['minSitelinks']})",
                  f"Elements without a Wikidata symbol (kept, PubChem symbol used): {el_stats['noSymbol']}"]
                 + ([f"Anchor elements added (atomic numbers): {', '.join(map(str, el_forced))}"]
                    if el_forced else []),
    }))

    # 2) solar-system-bodies
    so_items, so_excl, so_forced, so_stats = build_solar(store)
    solar = make_category(
        "solar-system-bodies", "Solar System Bodies (Mean Diameter)",
        "Sort these solar system bodies by mean diameter.", "km", "asc",
        "Smallest → Largest", "Largest → Smallest",
        f"Mean diameter in km — Wikidata P2386 (diameter) or 2 × P2120 (radius) via QLever; "
        f"bodies whose sources disagree by more than {SOLAR_CONFLICT_PCT:g}% are excluded. "
        f"Retrieved {day}.",
        store.pick("qlever-solar", "qlever-solar-types"), so_items, generated_at)
    sections.append((solar, {
        "range": SOLAR_RANGE, "exclusions": so_excl, "checks": key_checks(solar, warnings),
        "notes": [f"Rules: the Sun, bodies orbiting the Sun and their moons (P397); sitelinks ≥ "
                  f"{SOLAR_MIN_SITELINKS}; unqualified values give the mean; if only equatorial and "
                  f"polar values exist, mean = (2 × equatorial + polar) / 3",
                  f"Query rows: {so_stats['rows']}; bodies with a usable diameter: "
                  f"{so_stats['measured']}; classified (P31, top by sitelinks): "
                  f"{so_stats['classified']}; eligible: {so_stats['eligible']}; lowest kept "
                  f"sitelinks: {so_stats['minSitelinks']}",
                  "Mean derived from equatorial/polar values: "
                  + (", ".join(so_stats["derived"]) or "none")]
                 + ([f"Anchor bodies added: {', '.join(so_forced)}"] if so_forced else []),
    }))

    # 3) + 4) landmarks
    countries = CountryResolver(store, fetch_rest_countries(store))
    vetter = LandmarkVetter(store, countries)
    landmark_rules = (f"Rules: real structures only — P31 must name a building, tower, palace, "
                      f"temple, church, stadium, statue, monument or similar; settlements, countries, "
                      f"micronations, airports and spaceports always excluded; bridges and dams, "
                      f"demolished or unfinished structures excluded; generic or shared names "
                      f"excluded; sitelinks ≥ {LANDMARK_MIN_SITELINKS}; no parentheses")
    lh_items, lh_excl, lh_stats = build_landmark_heights(store, vetter)
    heights = make_category(
        "landmarks-height", "World Landmarks: Height", "Sort these landmarks by height.", "m", "asc",
        "Shortest → Tallest", "Tallest → Shortest",
        f"Height in metres — Wikidata P2048 via QLever (unit-converted): architectural height "
        f"first, else the unqualified value; antenna/tip only when nothing else exists; sources "
        f"must agree within max({LANDMARK_CONFLICT_PCT:g}%, {LANDMARK_CONFLICT_ABS_M:g} m); statues "
        f"with unclear statue/pedestal heights excluded; country names from REST Countries. "
        f"Retrieved {day}.",
        store.pick("qlever-landmarks-height", "rest", "qlever-landmark-countries",
                   "qlever-landmark-types"), lh_items, generated_at)
    lh_checks = key_checks(heights, warnings)
    sections.append((heights, {
        "range": LANDMARK_HEIGHT_RANGE, "exclusions": lh_excl, "checks": lh_checks,
        "absentChecks": absent_checks(heights, warnings),
        "traces": [f"{name}: {line}" for name, line in sorted(lh_stats["traces"].items())],
        "missingTrace": missing_key_trace(store, heights, lh_checks, lh_excl, lh_stats["rowQids"]),
        "notes": [landmark_rules + f"; height ≥ {LANDMARK_MIN_HEIGHT_M} m",
                  "Height choice: architectural (CTBUH) → unqualified → other labelled qualifier → "
                  "antenna/tip; statue, pedestal, floor and unlabelled-qualifier values are never the "
                  "main height; latest P585 point in time; preferred rank over normal rank; a main "
                  "height above the stated tip height is a conflict",
                  f"Query rows: {lh_stats['rows']}; eligible: {lh_stats['eligible']}; lowest kept "
                  f"sitelinks: {lh_stats['minSitelinks']}; height basis: "
                  + props_text(lh_stats["notes"])],
    }))

    lb_items, lb_excl, lb_stats = build_landmark_built(store, vetter, now_year)
    built = make_category(
        "landmarks-built", "World Landmarks: Year Built",
        "Sort these landmarks by the year they were built.", "year", "asc",
        "Oldest → Newest", "Newest → Oldest",
        f"Year built — Wikidata P1619 (official opening) or P571 (inception) via QLever; with "
        f"several openings the first one is used, and an opening more than "
        f"{LANDMARK_REOPEN_GAP_YEARS} years after the inception counts as a later reopening (P571 "
        f"used); only exact years (time precision ≥ 9), no decade or century estimates. "
        f"Retrieved {day}.",
        store.pick("qlever-landmarks-built", "rest", "qlever-landmark-countries",
                   "qlever-landmark-types"), lb_items, generated_at)
    lb_checks = key_checks(built, warnings)
    sections.append((built, {
        "range": LANDMARK_BUILT_RANGE, "exclusions": lb_excl, "checks": lb_checks,
        "absentChecks": absent_checks(built, warnings),
        "missingTrace": missing_key_trace(store, built, lb_checks, lb_excl, lb_stats["rowQids"]),
        "notes": [landmark_rules + "; exact year only; name must not contain a year",
                  f"Query rows: {lb_stats['rows']}; eligible: {lb_stats['eligible']}; lowest kept "
                  f"sitelinks: {lb_stats['minSitelinks']}; property used: {props_text(lb_stats['props'])}",
                  f"Country names: REST Countries short names via ISO code; {countries.unmapped} "
                  f"country entries had no ISO match and kept the Wikidata label"],
    }))

    # 5) historical-events
    ev_items, ev_excl, ev_stats = build_events(store, now_year)
    events = make_category(
        "historical-events", "Historical Events", "Sort these events by the year they happened.",
        "year", "asc", "Earliest → Most recent", "Most recent → Earliest",
        f"Year — Wikidata via QLever. Start year used for multi-year events (P580 when both a "
        f"start P580 and an end P582 exist); otherwise P585 (point in time), else P580, else P619 "
        f"(launch date for spaceflights). Only exact years (time precision ≥ 9) from "
        f"{fmt_year(EVENT_MIN_YEAR)} to {EVENT_MAX_YEAR}. Retrieved {day}.",
        store.pick("qlever-events", "qlever-event-types"), ev_items, generated_at)
    ev_checks = key_checks(events, warnings)
    sections.append((events, {
        "range": EVENT_RANGE, "exclusions": ev_excl, "checks": ev_checks,
        "absentChecks": absent_checks(events, warnings),
        "missingTrace": missing_key_trace(store, events, ev_checks, ev_excl, ev_stats["rowQids"]),
        "notes": [f"Rules: wars, battles, revolutions, treaties, disasters, spaceflights and other "
                  f"historical events; items that are only periods, eras or centuries excluded "
                  f"(an event that is also typed as a period stays); sports, festivals, ceremonies "
                  f"and elections excluded; mythological or legendary events and years before "
                  f"{fmt_year(EVENT_MIN_YEAR)} excluded; events after {EVENT_MAX_YEAR}, genocides, "
                  f"massacres, assassination attempts, terrorist attacks and shootings excluded; names longer than "
                  f"{EVENT_MAX_LABEL_LEN} characters excluded; sitelinks ≥ {EVENT_MIN_SITELINKS}",
                  f"Query rows: {ev_stats['rows']}; eligible: {ev_stats['eligible']}; lowest kept "
                  f"sitelinks: {ev_stats['minSitelinks']}; property used: {props_text(ev_stats['props'])}",
                  f"Multi-year events in the pool shown with their start year: {ev_stats['multiYear']}",
                  f"`sub` falls back to '{EVENT_TYPE_DEFAULT}' for {ev_stats['defaulted']} items"],
    }))

    # 6) inventions
    in_items, in_excl, in_stats = build_inventions(store, now_year)
    inventions = make_category(
        "inventions", "Famous Inventions & Discoveries",
        "Sort these inventions and discoveries by year.", "year", "asc",
        "Earliest → Most recent", "Most recent → Earliest",
        f"Year — Wikidata P575 (time of discovery or invention), else P571 (inception) via QLever; "
        f"only exact years (time precision ≥ 9) from {INVENTION_MIN_YEAR} on. Retrieved {day}.",
        store.pick("qlever-inventions", "qlever-invention-types"), in_items, generated_at)
    in_checks = key_checks(inventions, warnings)
    sections.append((inventions, {
        "range": INVENTION_RANGE, "exclusions": in_excl, "checks": in_checks,
        "absentChecks": absent_checks(inventions, warnings),
        "missingTrace": missing_key_trace(store, inventions, in_checks, in_excl, in_stats["rowQids"]),
        "notes": [f"Rules: items with P575, a discoverer/inventor (P61), or a dated (P571) subclass "
                  f"of tool, machine or device; chemical elements, astronomical objects, taxa, "
                  f"places and people excluded; diseases, viruses, food, drink, clothing, natural "
                  f"features, policies, archaeological finds, companies, leaks, scandals, journalism, "
                  f"datasets and archives excluded; equal sitelinks: P575 first, then older year; "
                  f"sitelinks ≥ "
                  f"{INVENTION_MIN_SITELINKS}; year ≥ {INVENTION_MIN_YEAR}",
                  f"Query rows: {in_stats['rows']}; eligible: {in_stats['eligible']}; lowest kept "
                  f"sitelinks: {in_stats['minSitelinks']}; property used: {props_text(in_stats['props'])}",
                  f"`sub` falls back to '{INVENTION_FIELD_DEFAULT}' for {in_stats['defaulted']} items"],
    }))

    for cat, info in sections:
        info["errors"] = validate_category(cat, info["range"])
    return sections


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description="Build SixUp Group 2 (history, science, "
                                                 "architecture) data pool.")
    parser.add_argument("--root", type=Path, default=Path(__file__).resolve().parent.parent,
                        help="Repository root (default: parent of the scripts folder)")
    args = parser.parse_args(argv)

    root: Path = args.root.resolve()
    categories_dir = root / "data" / "categories"
    report_path = root / "data" / "reports" / f"{GROUP}-report.md"
    store = RawStore(root / "data" / "raw")
    generated_at = utc_now_iso()
    warnings: list[str] = []
    sections: list[tuple[dict, dict]] = []
    failure: str | None = None

    try:
        sections = build_all(root, store, generated_at, warnings)
    except Exception:  # report every failure, then exit non-zero
        failure = traceback.format_exc()
        print(failure, file=sys.stderr, flush=True)

    all_valid = failure is None and sections and all(not info["errors"] for _, info in sections)
    if all_valid:
        categories_dir.mkdir(parents=True, exist_ok=True)
        for cat, _ in sections:
            out = categories_dir / f"{cat['id']}.json"
            out.write_text(json.dumps(cat, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
            print(f"Wrote {out.relative_to(root)} ({len(cat['items'])} items)", flush=True)
        status = "PASSED" + (" with warnings" if warnings else "")
    else:
        status = "FAILED — no category file was written"
        for cat, info in sections:
            for err in info.get("errors") or []:
                print(f"[{cat['id']}] {err}", file=sys.stderr, flush=True)

    write_report(report_path, generated_at, store, sections, status, warnings, failure)
    print(f"Wrote {report_path.relative_to(root)} — {status}", flush=True)
    return 0 if all_valid else 1


if __name__ == "__main__":
    sys.exit(main())
