import json
import re
import unicodedata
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


ACTORS = {
    "rodrigo-paz": ("Rodrigo Paz", "Autoridad", r"rodrigo paz(?: pereira)?"),
    "edman-lara": ("Edman Lara", "Autoridad", r"edman lara(?: monta[nñ]o)?"),
    "ejecutivo": ("Órgano Ejecutivo", "Institución", r"(?:organo|poder) ejecutivo|gobierno nacional|gobierno de (?:rodrigo )?paz"),
    "legislativo": ("Órgano Legislativo", "Institución", r"(?:organo|poder) legislativo|asamblea legislativa(?: plurinacional)?"),
    "electoral": ("Órgano Electoral", "Institución", r"organo electoral(?: plurinacional)?|tribunal supremo electoral|tse"),
    "judicial": ("Órgano Judicial", "Institución", r"(?:organo|poder) judicial|tribunal supremo de justicia|tsj"),
    "diputados": ("Diputados de la ALP", "Autoridad", r"diputad[oa]s?|camara de diputados"),
    "senadores": ("Senadores de la ALP", "Autoridad", r"senador(?:a|es|as)?|camara de senadores"),
    "sindicatos": ("Sindicatos", "Organización", r"sindicat(?:o|os|al|ales)|central obrera boliviana"),
    "organizaciones-sociales": ("Organizaciones y movimientos sociales", "Organización", r"(?:organizaciones|movimientos|sectores) sociales"),
    "dirigentes": ("Dirigentes y representantes sociales", "Actor social", r"dirigentes? (?:social(?:es)?|sindical(?:es)?|vecinal(?:es)?)|representantes? (?:de organizaciones|de sectores)"),
}

SECTIONS = {
    "Política": r"politica|elecciones",
    "Economía": r"economia|finanzas|negocios|ecoscom",
    "Salud": r"salud|bienestar",
    "Internacional": r"mundo|internacional|bbc",
    "Sociedad": r"sociedad|comunidad|local|regionales|cochabamba|la paz|santa cruz|derechos humanos|pueblos indigenas",
    "Coyuntura": r"coyuntura|pais|nacional|comunicados|opinion|columnistas|columnas|voces|editorial(?:es)?|reportajes|entrevistas",
}

TOPIC_WORDS = {
    "Política": r"gobierno|legislativ[oa]|ministro|president[ea]|senador|diputad[oa]|elecciones|decreto|asamblea|alcald[ei]",
    "Economía": r"economia|dolar|inflacion|combustible|diesel|presupuesto|exportaciones|inversion|salario|precio",
    "Salud": r"salud|hospital|pacientes|vacunas|epidemia|enfermedad|medicos",
    "Internacional": r"onu|mercosur|gobierno de (?:espana|chile|argentina|peru)|elecciones (?:de|en) (?:espana|chile|argentina|peru)",
    "Sociedad": r"educacion|escuelas|vecinos|acceso al agua|universidad|vivienda|derechos humanos",
    "Coyuntura": r"paro|protesta|bloqueos?|conflicto|movilizacion|dialogo|comunicado",
}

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
    if topic is None:
        return None

    text = normalize(" ".join((short, article["text"] or "")))
    actors = [key for key, (_, _, pattern) in ACTORS.items() if matches(pattern, text)]
    return {
        "topic": topic, "actors": actors,
        **assess_tone({**article, "topic": topic}),
    }
