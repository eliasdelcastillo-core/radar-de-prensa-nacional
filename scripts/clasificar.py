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

TONE_EXPRESSIONS = {
    "positive": {
        "Optimismo": r"es (?:una )?buena noticia|es alentador|motivo de optimismo|un paso en la direccion correcta",
        "Aprecio": r"merece reconocimiento|es loable|es encomiable|merece ser celebrado",
        "Esperanza": r"abre una oportunidad|da motivos para la esperanza",
    },
    "negative": {
        "Preocupación": r"es preocupante|resulta preocupante|siembra preocupacion|nos preocupa",
        "Indignación": r"resulta inaceptable|es inaceptable|es inadmisible|merece repudio",
        "Desaprobación": r"es lamentable|resulta lamentable|es un grave retroceso|es un fracaso|es un grave error|es vergonzoso",
    },
}

EXPLICIT_ATTRIBUTION = re.compile(
    r'\b(?:dijo|explico|afirmo|comento|segun|aseguro|sostuvo|manifesto|declaro|expreso|cito|senalo|anadio|agrego)\b'
)
QUOTED = re.compile(r'«[^»]*»|“[^”]*”|"[^"]*"|‘[^’]*’')

def matches(pattern, text):
    return re.search(r"\b(?:" + pattern + r")\b", text) is not None


def assess_tone(article):
    body = article.get("text") or ""
    own_voice = normalize(QUOTED.sub(" ", body))
    sentences = [line.strip() for line in re.split(r"[.!?;\n]+", own_voice)
                 if line.strip() and not EXPLICIT_ATTRIBUTION.search(line)]
    signals = {polarity: set() for polarity in TONE_EXPRESSIONS}
    for sentence in sentences:
        for polarity, emotions in TONE_EXPRESSIONS.items():
            for emotion, pattern in emotions.items():
                if re.search(r"\b(?<!no )(?:%s)\b" % pattern, sentence):
                    signals[polarity].add(emotion)
    tones = [polarity for polarity, labeled in signals.items() if labeled]
    tone = tones[0] if len(tones) == 1 else None

    return {
        "sentiment": tone,
        "emotions": sorted(signals[tone]) if tone else [],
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
        **assess_tone(article),
    }
