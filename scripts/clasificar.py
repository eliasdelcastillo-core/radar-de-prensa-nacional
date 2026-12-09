import json
import re
import unicodedata
from html import unescape
from pathlib import Path


def normalize(value):
    normalized = unicodedata.normalize("NFD", value.lower())
    return "".join(char for char in normalized if not unicodedata.combining(char))


DEPARTMENTS = json.loads(Path(__file__).with_name("departamentos.json").read_text(encoding="utf-8"))
DEPARTMENT_PATTERN = re.compile(
    r"\b(?:" + "|".join("(" + r"[^\S\r\n]+".join(re.escape(word).replace("í", "[ií]") for word in name.split()) + ")"
                         for name in DEPARTMENTS) + r")\b",
    re.IGNORECASE,
)
LA_PAZ_GEOGRAPHIC_PREFIX = re.compile(
    r"\b(?:departamento|ciudad|municipio|gobernaci[oó]n|alcald[ií]a)\s+de\s*$", re.IGNORECASE
)
EXCLUDED_DEPARTMENT_PREFIXES = {
    "La Paz": re.compile(
        r"\b(?:nobel de|d[ií]a internacional de|jurisdicci[oó]n especial para|investigaci[oó]n para)\s*$",
        re.IGNORECASE,
    ),
    "Pando": re.compile(r"\b(?:jos[eé]\s+manuel|amalia)\s*$", re.IGNORECASE),
    "Potosí": re.compile(r"\bsan\s+luis\s*$", re.IGNORECASE),
    "Santa Cruz": re.compile(r"\bandr[eé]s\s+de\s*$", re.IGNORECASE),
}
EXCLUDED_DEPARTMENT_SUFFIXES = {
    "Pando": re.compile(r"(?:\s*,\s*|\s+[oy]\s+)(?:montes|saavedra)\b", re.IGNORECASE),
    "Santa Cruz": re.compile(r"\s+de\s+(?:tenerife|la palma|gal[aá]pagos)\b", re.IGNORECASE),
}


def department_mentions(article):
    locations = {}
    for field in ("title", "subtitle", "text"):
        text = unicodedata.normalize("NFC", article.get(field) or "")
        found = set()
        for match in DEPARTMENT_PATTERN.finditer(text):
            label = DEPARTMENTS[match.lastindex - 1]
            if label in found:
                continue
            preceding = text[max(0, match.start() - 65):match.start()]
            prefix = EXCLUDED_DEPARTMENT_PREFIXES.get(label)
            suffix = EXCLUDED_DEPARTMENT_SUFFIXES.get(label)
            if (prefix and prefix.search(preceding)) or (suffix and suffix.match(text, match.end())):
                continue
            if label == "La Paz" and match.group().endswith("paz") and not LA_PAZ_GEOGRAPHIC_PREFIX.search(preceding):
                continue
            locations.setdefault(label, []).append(field)
            found.add(label)
    return locations


ACTOR_VERSION = 1
NON_NATIONAL_OFFICE = (
    r"de (?!bolivia\b)|del (?!estado\b)|a cargo de|nato|la camara|interino|electo|civico|ejecutivo|"
    r"estadounidense|norteamericano|espanol|brasileno|argentino|chileno|colombiano|"
    r"peruano|ecuatoriano|venezolano|paraguayo|uruguayo|mexicano|ruso|frances|chino|checo|"
    r"keniano|gambiano|nigeriano|irani|ucraniano|italiano|aleman|portugues|guatemalteco"
)
NATIONAL_OFFICE = r"(?:boliviano|de bolivia|del estado(?: plurinacional)?)"
BOLIVIAN_CONTEXT = re.compile(
    r"\b(?:bolivia|bolivian[oa]s?|la paz|santa cruz|cochabamba|beni|tarija|chuquisaca|potosi|oruro|pando|"
    r"el alto|sucre|estado plurinacional|asamblea legislativa plurinacional|palacio quemado|casa grande del pueblo)\b"
)
OFFICE_TITLES = {
    "rodrigo-paz": r"(?<!vice-)(?<!vice )(?<!vice\u2011)(?:presidente|mandatario)",
    "edman-lara": r"(?<!primer )(?<!segundo )vice[-\u2011 ]?presidente",
}
ACTORS = {
    "rodrigo-paz": ("Presidente / Rodrigo Paz / Mandatario", r"rodrigo paz"),
    "edman-lara": ("Vicepresidente / Edman Lara / Lara",
                   r"edmand? lara|(?<!estado )(?<!estado de )(?<!provincia de )(?<!municipio de )lara"),
    "senadores": ("Senadores / Senadoras / Senador / Senadora", r"senador(?:a|es|as)?"),
    "diputados": ("Diputados / Diputadas / Diputado / Diputada", r"diputad[oa]s?"),
    "ejecutivo": ("Ejecutivo / Órgano Ejecutivo",
                  r"(?:organo|poder) ejecutivo|(?<!secretario )(?<!secretaria )(?<!director )(?<!directora )"
                  r"(?<!dirigente )(?<!presidente )(?<!comite )(?<!consejo )(?<!plan )"
                  r"ejecutivo(?! (?:de |del (?!estado\b)))"),
    "legislativo": ("Legislativo / Órgano Legislativo",
                    r"(?:organo|poder) legislativo|(?<!proyecto )(?<!debate )(?<!proceso )(?<!organo )"
                    r"(?<!trabajo )(?<!retraso )(?<!receso )(?<!periodo )(?<!tramite )legislativo"),
    "sindicatos": ("Sindicato / Sindicatos / Federación / Federaciones / Asociación / Asociaciones / "
                   "Confederación / Confederaciones",
                   r"sindicatos?|(?:con)?federacion(?:es)?|asociacion(?:es)?(?! (?:entre|estadistica)\b)"),
    "organizaciones-sociales": ("Movimiento / Movimientos / Movimiento Social / Movimientos Sociales",
                                r"(?<!mucho )(?<!cada )(?<!sin )movimientos?(?! (?:de (?:precios|pasajeros|"
                                r"viajeros|mercancias|tropas|personas)|teluricos?|tacticos?|comerciales?|"
                                r"laterales?|bancarios?|migratorios?|distintos?)\b)"),
    "dirigentes": ("Dirigente / Dirigentes / Representante / Representantes", r"dirigentes?|representantes?"),
}
ACTOR_CATALOG = {actor_id: {"label": label} for actor_id, (label, _) in ACTORS.items()}
ACTOR_PATTERNS = {actor_id: re.compile(r"\b(?:" + pattern + r")\b") for actor_id, (_, pattern) in ACTORS.items()}
OFFICE_PREFIX = r"(?<!ex )(?<!ex-)\b"
OFFICE_LOCAL = {actor_id: re.compile(OFFICE_PREFIX + title + r" " + NATIONAL_OFFICE + r"\b")
                for actor_id, title in OFFICE_TITLES.items()}
OFFICE_UNQUALIFIED = {
    actor_id: re.compile(OFFICE_PREFIX + title + r"\b(?! (?:" + NON_NATIONAL_OFFICE + r")\b)")
    for actor_id, title in OFFICE_TITLES.items()
}
ACTOR_SPACES = re.compile(r"[^\S\r\n]+")


def assess_actors(article):
    title, subtitle, body = [ACTOR_SPACES.sub(" ", normalize(article.get(field) or ""))
                             for field in ("title", "subtitle", "text")]
    headline = title + "\n" + subtitle
    text = headline + "\n" + body
    office_context = text if BOLIVIAN_CONTEXT.search(text) else (
        headline if article.get("topic") != "Internacional" else ""
    )
    actors = []
    for actor_id, pattern in ACTOR_PATTERNS.items():
        if pattern.search(text):
            actors.append(actor_id)
        elif actor_id in OFFICE_TITLES and (
            OFFICE_LOCAL[actor_id].search(text) or
            OFFICE_UNQUALIFIED[actor_id].search(office_context)
        ):
            actors.append(actor_id)
    return {"actors": actors, "actorVersion": ACTOR_VERSION}

SECTIONS = {
    "Internacional": r"mundo|internacional(?:es)?|politica exterior|bbc",
    "Política": r"politica|elecciones",
    "Economía": r"economia|finanzas|negocios|ecoscom",
    "Salud": r"salud|bienestar",
    "Sociedad": r"sociedad|comunidad|local|regionales|cochabamba|la paz|santa cruz|derechos humanos|pueblos indigenas",
    "Coyuntura": r"coyuntura|pais|nacional|comunicados|opinion|columnistas|columnas|voces|editorial(?:es)?|reportajes|entrevistas",
}

TOPIC_WORDS = {
    "Política": r"gobierno|legislativ[oa]|ministro|president[ea]|senador|diputad[oa]|elecciones|decreto|asamblea|alcald[ei]",
    "Economía": r"economia|dolar|inflacion|combustible|diesel|presupuesto|exportaciones|inversion|salario|precio",
    "Salud": r"salud|hospital|pacientes|vacunas|epidemia|enfermedad|medicos",
    "Sociedad": r"educacion|escuelas|vecinos|acceso al agua|universidad|vivienda|derechos humanos",
    "Coyuntura": r"paro|protesta|bloqueos?|conflicto|movilizacion|dialogo|comunicado",
}

TOPIC_VERSION = 1
FOREIGN_NAMES = json.loads(Path(__file__).with_name("paises-extranjeros.json").read_text(encoding="utf-8"))
FOREIGN_NAMES += ["Arabia Saudita", "Cabo Verde", "Corea del Norte", "Corea del Sur", "Costa de Marfil",
                  "Escocia", "Estados Unidos", "Gales", "Holanda", "Inglaterra", "Irlanda del Norte", "Myanmar", "Nueva Zelandia", "Reino Unido",
                  "República Checa", "Rusia", "Suazilandia", "Siria", "Vaticano"]
COUNTRIES = "|".join(re.escape(name) for name in sorted({normalize(name) for name in FOREIGN_NAMES}
                     - {"mauricio"}, key=lambda name: (-len(name), name)))
FOREIGN_PLACES = (
    r"ee\.?\s*uu\.?|eua|washington|pentagono|casa blanca|kremlin|nueva york|buenos aires|brasilia|sao paulo|"
    r"rio de janeiro|quito|bogota|caracas|santiago de chile|asuncion|montevideo|ciudad de mexico|"
    r"(?:isla|republica) de mauricio|(?:en|desde|hacia) lima|"
    r"la habana|madrid|barcelona|paris|londres|berlin|roma|moscu|kiev|kyiv|pekin|beijing|"
    r"tokio|seul|tel aviv|jerusalen|gaza|cisjordania|teheran|bruselas|estraburgo|europa|medio oriente"
)
FOREIGN_PEOPLE = (
    r"donald trump|trump|vladimir putin|putin|zelensk(?:i|y|yy)|netanyahu|eisenkot|"
    r"lula(?: da silva)?|nicolas maduro|maduro|delcy rodriguez|javier milei|milei|"
    r"nayib bukele|bukele|daniel noboa|gustavo petro|pedro sanchez|claudia sheinbaum|jose antonio kast|kast|"
    r"emmanuel macron|macron|xi jinping|kim jong un|keir starmer|giorgia meloni"
)
FOREIGN_DEMONYMS = (
    r"(?:estadounidense|canadiense|costarricense|nicaraguense|israeli|pakistani|irani|iraqui|marroqui|"
    r"frances|portugues|ingles|aleman|croata|belga|belice[nñ]o)s?|"
    r"(?:argentin|brasilen|mexican|chilen|peruan|paraguay|uruguay|"
    r"ecuatorian|colombian|venezolan|panamen|cub[ae]n|dominican|haitian|guatemaltec|honduren|salvadoren|"
    r"che[cq]|norueg|danes|suiz|austriac|italian|grieg|rus|ucranian|espanol|britanic|suec|polac|"
    r"kenian|nigerian|gambian|sudafrican|egipci|turc|lituan|palestin|sir[iy]|yemeni|libanes|japones|"
    r"chin|norcorean|surcorean|corean|indonesi|indostan|tailandes|filipin|australian|neozelandes)[oa]s?|"
    r"(?:espanol|aleman|frances|portugues|japones|danes|libanes|tailandes)(?:a|es|as)|"
    r"israelies|iranies|iraquies|yemenies|saudies?"
)
FOREIGN_GEOGRAPHY = rf"(?:{COUNTRIES}|{FOREIGN_PLACES})"
FOREIGN_TOPIC = re.compile(rf"\b(?:{FOREIGN_GEOGRAPHY}|{FOREIGN_PEOPLE}|{FOREIGN_DEMONYMS})\b")
EXTERNAL_EVENTS = re.compile(
    rf"\b(?:gobierno|president[ea]|mandatari[oa]|congreso|parlamento|senado|primer ministro|canciller|embajada|"
    rf"elecciones|comicios|intervencion|guerra|operacion|ataques?|conflicto|crisis|acuerdo|sanciones|protestas) "
    rf"(?:de(?:l| la| los| las)?|en|contra|con) (?:{FOREIGN_GEOGRAPHY}|{FOREIGN_PEOPLE})\b"
)
WORLD_AFFAIRS = re.compile(
    r"\b(?:otan|mercosur|politica exterior|union europea|foro economico mundial|"
    r"relaciones (?:internacionales|diplomaticas)|acuerdo bilateral|gabinete binacional|cumbre (?:mundial|regional)|"
    r"consejo de seguridad de la onu|organizacion de estados americanos)\b"
)
CROSS_BORDER = re.compile(
    r"\b(?:extradit\w*|extradicion|repatri\w*|bilateral(?:es)?|binacional(?:es)?|visita de estado|"
    r"cumbre|asilo|refugio|frontera|diplomaci\w*|diplomatic[oa]s?|embajad\w*|cooperacion)\b"
)
LOCAL_TOPIC = re.compile(
    r"\b(?:bolivia|bolivian[oa]s?|cochabamba|santa cruz|tarija|el alto|chuquisaca|beni|potosi|oruro|pando|"
    r"sucre|ciudad de la paz|rodrigo paz|edmand? lara|medinaceli|achacollo|roger mariaca|"
    r"ypfb|comibol|felcn|aben|cainco|palmasola|gobierno boliviano|tribunal supremo electoral|directiva del senado)\b"
)
LOCAL_PLACES = re.compile(r"\ben (?:bolivia|cochabamba|santa cruz|tarija|el alto|chuquisaca|beni|potosi|oruro|"
                          r"pando|sucre|ciudad de la paz|palmasola)\b")
INCIDENTAL_REFERENCE = re.compile(
    r"\b(?:segun|en comparacion con|a diferencia de|al igual que|por ejemplo|similar a|por encima de|por debajo de|"
    r"formad[oa]s? en el extranjero|estudiaron en)\b"
)
COUNTRY_IN_NAME = re.compile(rf"\b(?:calle|avenida|plaza|unidad educativa|barrio) {FOREIGN_GEOGRAPHY}\b")
LOCATION_NAME_CASE = re.compile(r"\b(?:La Paz|LA PAZ)\b")
IRAN_AS_VERB = re.compile(r"\birán\b|\bIrán a (?:los?|las?|un[ao]?)\b")
FOREIGN_MENTION_PREFIX = re.compile(r"\b(?:a|al|en|de|del|desde|hacia|para) $")


def topic_text(text):
    text = LOCATION_NAME_CASE.sub("ciudad de La Paz", unescape(text or ""))
    return " ".join(normalize(IRAN_AS_VERB.sub("", text)).split())


def foreign_focus(text):
    text = INCIDENTAL_REFERENCE.split(text, maxsplit=1)[0]
    text = COUNTRY_IN_NAME.sub("", text)
    if WORLD_AFFAIRS.search(text) or EXTERNAL_EVENTS.search(text):
        return True
    foreign = FOREIGN_TOPIC.search(text)
    if not foreign:
        return False
    local = LOCAL_TOPIC.search(text)
    return not local or CROSS_BORDER.search(text) is not None or (
        foreign.start() < local.start() and not LOCAL_PLACES.search(text)
        and not FOREIGN_MENTION_PREFIX.search(text[:foreign.start()])
    )


def assess_topic(article, base_topic):
    topic = base_topic
    if base_topic != "Internacional":
        title = topic_text(article.get("title"))
        subtitle = opening_sentences(article.get("subtitle"))
        lead = opening_sentences(article.get("text"))
        local_subtitle = any(LOCAL_TOPIC.search(line) for line in subtitle)
        if foreign_focus(title) or (
            not LOCAL_TOPIC.search(title) and (
                any(foreign_focus(line) for line in subtitle) or (not local_subtitle and any(foreign_focus(line) for line in lead))
            )
        ):
            topic = "Internacional"
    return {"topic": topic, "baseTopic": base_topic, "topicVersion": TOPIC_VERSION}


def opening_sentences(text):
    return [topic_text(line) for line in SENTENCE_END.split((text or "")[:1200].strip(), maxsplit=2)[:2]]

SENTIMENT_RULES = json.loads(Path(__file__).with_name("sentimiento.json").read_text(encoding="utf-8"))
SENTIMENT_VERSION = 3
OPPOSITE_POLARITY = {"positive": "negative", "negative": "positive"}
TONE_RULES = [
    (polarity, emotion, strength, pattern)
    for polarity in OPPOSITE_POLARITY
    for emotion, strength, pattern in SENTIMENT_RULES[polarity]
]
TONE_PATTERN = re.compile(r"\b(?:" + "|".join(f"({pattern})" for _, _, _, pattern in TONE_RULES) + r")\b")
SENTENCE_END = re.compile(r"\n+|(?<=[.!?;…])\s+")
CONTRAST = re.compile(r"\b(?:pero|sin embargo|no obstante|aun asi|en cambio|a costa de)\b")
CONCESSION = re.compile(r"\b(?:aunque|pese a que|a pesar de que|pese a|a pesar de)\b")
LOCAL_SCOPE = re.compile(r"[,;:]|\b(?:y|e|mientras que)\b")
NAME_BEFORE_EMOTION = re.compile(
    r"\b(?:peregrinacion|marcha|fundacion|programa|proyecto|campana|barrio|hospital|colegio)"
    r"(?:\s+(?:de|por))?\s+(?:la\s+)?[\"“«]?\s*$"
)
NEGATION = re.compile(
    r"\b(?:no(?!\s+(?:solo|obstante)\b)|sin(?!\s+(?:embargo|duda)\b)|nunca|jamas|tampoco|ningun[oa]?)"
    r"(?:\s+[\w-]+){0,4}\s*$"
)
POSSIBILITY = re.compile(
    r"\b(?:podrian?|pudieran?|habrian?|serian?|posibles?|presuntamente|supuestamente|se preven?|se esperan?|se estiman?"
    r"|es probable que|de concretarse|de confirmarse|no se descarta|no descarta[n]?|en caso de"
    r"|no se sabe si|se investiga si|temen? que|tal vez|quizas?|para evitar|para prevenir|para reducir|para frenar"
    r"|buscan?|pretenden?|proyectan?|intentan?)"
    r"(?:\s+[\w-]+){0,5}\s*$"
)
SUBTOPIC_RULES = {
    topic: [(label, re.compile(r"\b(?:" + pattern + r")\b")) for label, pattern in subtopics.items()]
    for topic, subtopics in SENTIMENT_RULES["subtopics"].items()
}

AGENDA_EXTRA = {
    "Coyuntura": {
        "Justicia, corrupción y seguridad": r"corrupcion|detencion preventiva|extradicion|fiscalia|allanamientos?|detenid[oa]s?",
        "Economía y costo de vida": r"dolarizacion|inflacion|costo de vida|tasas? de interes|sostenibilidad fiscal|tipo de cambio",
        "Emergencias y contingencias": r"senamhi|nevadas?|granizadas?|desbordes?|alerta meteorologica",
    },
    "Economía": {
        "Banca y crédito": r"entidades financieras|tasas? de interes|prestamos?|microcreditos?|creditos?|asfi|sistema bancario",
        "Minería y recursos naturales": r"mineri[ao]s?|cooperativas mineras|oro ilegal|comibol|recursos naturales|litio",
    },
    "Internacional": {
        "Economía global": r"desempleo|mercosur|crisis bancaria|petroleo|commodities|fondos de inversion",
        "Conflictos armados y seguridad": r"arsenal nuclear|material nuclear|submarino nuclear|armas nucleares|narcotrafico",
        "Desastres y clima": r"terremotos?|sismos?|tormentas?|huracanes?|inundaciones?|incendios forestales|fenomeno de el nino",
    },
    "Salud": {
        "Atención y servicios sanitarios": r"hospital\w*|pacientes?|cardiolog\w+|marcapasos|consultorios?|enfermer[oa]s?",
        "Enfermedades y vigilancia sanitaria": r"diabetes|cancer|cancerigen[oa]s?|vih|infecciones de transmision sexual|infecciones sexuales",
        "Vacunación y prevención": r"prevenir|chequeos? medicos?|pruebas rapidas|deteccion temprana",
        "Salud mental": r"salud mental|apoyo psicologico|depresion|ansiedad|atencion psicologica",
    },
    "Sociedad": {
        "Medio ambiente y emergencias": r"senamhi|falta de lluvias|desbordes?|lagunas? secas?|emisiones de metano|plantas? solares?",
        "Derechos e inclusión": r"matrimonios? infantiles?|estado de excepcion|comites? civicos?|libertad de prensa",
        "Transporte y movilidad": r"terminal(?:es)? de buses|transporte (?:publico|interprovincial|interdepartamental)|tarifas? de transporte|pasajes?|choferes?",
        "Salud y bienestar": r"salud mental|eutanasia|atencion medica|centros? de salud|alimentacion saludable",
        "Gestión local y participación ciudadana": r"gobernaciones?|alcald(?:ia|ias|e|es)|concejos? municipales|derechos reales|control social",
    },
}
AGENDA_RULES = {
    topic: [(label, re.compile(r"\b(?:" + "|".join(
        pattern for pattern in (subtopics.get(label), AGENDA_EXTRA.get(topic, {}).get(label)) if pattern
    ) + r")\b")) for label in dict.fromkeys((*subtopics, *AGENDA_EXTRA.get(topic, {})))]
    for topic, subtopics in SENTIMENT_RULES["subtopics"].items()
}

def matches(pattern, text):
    return re.search(r"\b(?:" + pattern + r")\b", text) is not None


def tone_clauses(text):
    for index, sentence in enumerate(SENTENCE_END.split(text)):
        opening = index < 2
        sentence = sentence.strip()
        if sentence.rstrip("\"'»”’)] ").endswith("?"):
            sentence, opening_question, _ = sentence.partition("¿")
            if not opening_question:
                continue
        if not sentence:
            continue
        contrast = CONTRAST.search(sentence)
        if contrast:
            yield sentence[:contrast.start()], True, opening
            yield sentence[contrast.end():], False, opening
            continue
        concession = CONCESSION.search(sentence)
        if not concession:
            yield sentence, False, opening
            continue
        main = sentence[:concession.start()]
        subordinate = sentence[concession.end():]
        if not main.strip(" ,\"“«("):
            subordinate, _, main = subordinate.partition(",")
        yield main, False, opening
        yield subordinate, True, opening


def score_tone(fields):
    evidence = {polarity: {} for polarity in OPPOSITE_POLARITY}
    emotions = {polarity: set() for polarity in OPPOSITE_POLARITY}
    for text, weight in fields:
        for clause, secondary, opening in tone_clauses(text):
            for match in TONE_PATTERN.finditer(clause):
                rule = match.lastindex - 1
                polarity, emotion, strength, _ = TONE_RULES[rule]
                preceding = clause[max(match.start() - 100, 0):match.start()]
                local = LOCAL_SCOPE.split(preceding)[-1]
                if local.lstrip().startswith("si ") or POSSIBILITY.search(local):
                    continue
                if match.group() in {"esperanza", "alegria", "optimismo"} and NAME_BEFORE_EMOTION.search(local):
                    continue
                if NEGATION.search(local):
                    if polarity == "negative":
                        continue
                    polarity = "negative"
                    strength -= 1
                    emotion = None
                if secondary:
                    strength //= 2
                if strength:
                    # Only strong, direct cues in the body lead get the same weight as the subtitle.
                    cue_weight = 2 if weight == 1 and opening and strength >= 3 else weight
                    evidence[polarity][rule] = max(evidence[polarity].get(rule, 0), cue_weight * strength)
                    if emotion:
                        emotions[polarity].add(emotion)
    return {polarity: sum(cues.values()) for polarity, cues in evidence.items()}, emotions


def subtopic_evidence(patterns, fields):
    evidence = {}
    for label, pattern in patterns:
        clues = {}
        for text, weight in fields:
            for match in pattern.finditer(text):
                clue = match.group()
                clues[clue] = max(clues.get(clue, 0), weight)
        if clues:
            evidence[label] = clues
    return evidence


def analysis_fields(article):
    return [(normalize((article.get(field) or "").strip()), weight)
            for field, weight in (("title", 3), ("subtitle", 2), ("text", 1))]


def agenda_subtopics(article):
    evidence = subtopic_evidence(AGENDA_RULES.get(article.get("topic"), ()), analysis_fields(article))
    identified = [label for label, clues in evidence.items() if sum(clues.values()) >= 2]
    return identified or ["Otros asuntos"]


def assess_tone(article):
    fields = analysis_fields(article)
    scores, emotions = score_tone(fields)
    favorite = max(scores, key=scores.get)
    margin = scores[favorite] - scores[OPPOSITE_POLARITY[favorite]]
    tone = favorite if margin >= max(2, sum(scores.values()) * 0.2) else None

    subtopic_scores = {label: sum(clues.values())
                       for label, clues in subtopic_evidence(SUBTOPIC_RULES.get(article.get("topic"), ()), fields).items()}
    return {
        "sentiment": tone,
        "emotions": sorted(emotions[tone]) if tone else [],
        "subtopic": max(subtopic_scores, key=subtopic_scores.get, default="Otros asuntos"),
        "sentimentSource": "body" if fields[2][0] else "headline",
        "sentimentVersion": SENTIMENT_VERSION,
    }


def annotate(article, section_hint):
    short = normalize(" ".join((article["title"], article["subtitle"] or "")))
    section = normalize(article["section"] or section_hint).replace("-", " ")
    if matches(r"deportes|farandula|branded content|publicidad|espacio empresarial", section):
        return None
    topic = next((name for name, pattern in SECTIONS.items() if matches(pattern, section)), None)
    if topic in (None, "Coyuntura"):
        topic = next((name for name, pattern in TOPIC_WORDS.items() if matches(pattern, short)), topic)
    assignment = assess_topic(article, topic)
    if assignment["topic"] is None:
        return None

    fields = {**article, **assignment}
    return {
        **assignment,
        **assess_actors(fields),
        **assess_tone(fields),
    }
