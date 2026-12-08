"""Detecta y lematiza adjetivos descriptivos del texto disponible."""

import gzip
import json
import re
import unicodedata
from functools import lru_cache
from pathlib import Path

from clasificar import ACTORS, normalize


TOKEN = re.compile(r"[^\W\d_]+|\d+(?:[.,]\d+)*|[^\w\s]", re.UNICODE)
BOUNDARY = re.compile(r"\n+|(?<=[.!?…])\s+")
RELATIONAL = set((
    "administrativo aéreo agrícola alimentario ambiental andino argentino arancelario bancario boliviano "
    "brasileño británico chileno chino ciudadano civil cochabambino colombiano comercial comunitario "
    "constitucional contractual cruceño cultural departamental deportivo diplomático distrital educativo electoral "
    "empresarial energético estatal estadounidense europeo financiero fiscal fronterizo gubernamental "
    "geopolítico hospitalario indígena industrial institucional interinstitucional internacional interamericano "
    "interdepartamental interprovincial "
    "judicial jurídico laboral legislativo logístico médico metropolitano militar ministerial monetario "
    "municipal nacional norteamericano notarial paceño parlamentario partidario penal petrolero policial político política "
    "potosino presidencial provincial regional sanitario sectorial sindical subnacional territorial tributario urbano "
    "universitario vehicular vecinal venezolano vial"
).split())
DETERMINERS = set((
    "algún alguno ambos cada cierto cuán cual cualquier cualquiera cuyo demasiado dicho diverso "
    "este ese aquel mismo mucho ninguno otro poco propio sendos suficiente tal tanto todo un uno vario"
).split())
REFERENTIAL = {"actual", "anterior", "citado", "llamado", "mencionado", "referido", "suscrito"}
POSSESSIVES = {"mi", "mío", "tu", "tuyo", "su", "suyo", "nuestro", "vuestro"}
ORDINALS = {"primero", "segundo", "tercero", "cuarto", "quinto", "sexto", "séptimo", "octavo", "noveno",
            "décimo", "undécimo", "duodécimo", "vigésimo", "trigésimo"}
SHORT_FORMS = {"gran": "grande", "buen": "bueno", "mal": "malo"}
FLEXIONS = (
    ("adas", "ado"), ("ados", "ado"), ("ada", "ado"), ("idas", "ido"), ("idos", "ido"), ("ida", "ido"),
    ("ivas", "ivo"), ("ivos", "ivo"), ("iva", "ivo"), ("osas", "oso"), ("osos", "oso"), ("osa", "oso"),
    ("ables", "able"), ("ibles", "ible"), ("antes", "ante"), ("entes", "ente"),
    ("ales", "al"), ("iles", "il"), ("áceas", "áceo"), ("ácea", "áceo"),
)
PARTICIPLE = re.compile(r"(?:[ai]d[oa]|puest[oa]|hech[oa]|dich[oa]|vist[oa]|resuelt[oa])s?$")


@lru_cache(maxsize=1)
def model():
    with gzip.open(Path(__file__).with_name("adjetivos-es.json.gz"), "rt", encoding="utf-8") as file:
        return json.load(file)


def token_key(token):
    return token.lower() if not token[0].isdigit() else "#"


def contextual_features(words, tags, index):
    word = words[index]
    before = words[index - 1] if index else "<"
    after = words[index + 1] if index + 1 < len(words) else ">"
    prev_tag, next_tag = tags.get(before, "?"), tags.get(after, "?")
    suffix = word[-2:]
    return (
        "bias", "w=" + word, "s2=" + suffix, "s3=" + word[-3:], "s4=" + word[-4:], "s5=" + word[-5:],
        "p=" + before, "n=" + after, "pt=" + prev_tag, "nt=" + next_tag,
        "pnt=" + prev_tag + "/" + next_tag, "pts=" + prev_tag + "/" + suffix,
        "nts=" + next_tag + "/" + suffix, "pws=" + before + "/" + suffix,
        "nws=" + after + "/" + suffix,
    )


def sentences(value):
    for segment in BOUNDARY.split(unicodedata.normalize("NFC", value)):
        tokens = []
        for token in TOKEN.findall(segment):
            if token.lower() in ("al", "del"):
                tokens.extend(("a" if token.lower() == "al" else "de", "el"))
            else:
                tokens.append(token)
        if tokens:
            yield tokens


def adjective_lemma(word, lemmas):
    if word in SHORT_FORMS:
        return SHORT_FORMS[word]
    if word in lemmas:
        return lemmas[word]
    # Prefer an attested inflection when the corpus lacks this exact surface form.
    options = []
    if word.endswith("as"):
        options.extend((word[:-1], word[:-2] + "o"))
    elif word.endswith("es"):
        options.extend((word[:-1], word[:-2], word[:-3] + "z" if word.endswith("ces") else word))
    elif word.endswith("os"):
        options.append(word[:-1])
    elif word.endswith("a"):
        options.append(word[:-1] + "o")
    for option in options:
        if option in lemmas:
            return lemmas[option]
    for ending, base in FLEXIONS:
        if word.endswith(ending) and len(word) > len(ending) + 1:
            return word[:-len(ending)] + base
    return word


def descriptive(lemma):
    return (lemma not in RELATIONAL and lemma not in DETERMINERS and lemma not in POSSESSIVES
            and lemma not in REFERENTIAL
            and lemma not in ORDINALS and not lemma.endswith(("ense", "ésimo")))


ACTOR_PATTERNS = {
    key: re.compile(r"\b(?:" + pattern + r")\b")
    for key, (_, _, pattern) in ACTORS.items()
}
# “Sindical” por sí solo modifica un sustantivo y no identifica a un sindicato.
ACTOR_PATTERNS["sindicatos"] = re.compile(r"\b(?:sindicatos?|central obrera boliviana)\b")
for key in ("diputados", "senadores"):
    ACTOR_PATTERNS[key] = re.compile(
        rf"\b(?:camara de {key}|{key} de la (?:alp|asamblea legislativa(?: plurinacional)?))\b"
    )
INSTITUTIONAL = {"ejecutivo", "legislativo", "electoral", "judicial", "diputados", "senadores"}
ARTICLE = r"(?:el|la|los|las|un|una|unos|unas)"
ROLE = r"(?:vicepresident[ea]|president[ea]|mandatari[oa]|senador(?:a|es|as)?|diputad[oa]s?|dirigente|opositor(?:a)?|lider|autoridad)"
CLAUSE_START = r"(?:^|(?:\bque|[,;:.«“\"]) +)"
SUBJECT = re.compile(CLAUSE_START + rf"(?:{ARTICLE} +)?(?:{ROLE} +)?$")
ATTACHED = re.compile(CLAUSE_START + rf"{ARTICLE} +(\w+) +(?:{ROLE} +)?$")
COPULA = re.compile(
    r"^(?P<verb>es|son|era|eran|fue|fueron|sera|seran|esta|estan|estaba|estaban|"
    r"sigue|siguen|parece|parecen|resulto|resultaron|se mostro|se mostraron|"
    r"se mantiene|se mantienen|permanece|permanecen|quedo|quedaron|se declaro|se declararon|se siente|se sienten) "
)
PASSIVE_JUDGMENT = re.compile(r"^(?:fue|fueron|es|son|ha sido|han sido) (?:calificad[oa]s?|tachad[oa]s?|tildad[oa]s?|descrit[oa]s?) (?:de|como) ")
JUDGMENT_VERB = r"(?:calific(?:a|an|o|aron)|tach(?:a|an|o|aron)|tild(?:a|an|o|aron)|describ(?:e|en|io|ieron)|acus(?:a|an|o|aron))"
JUDGMENT = re.compile(rf"\b{JUDGMENT_VERB} a (?:el )?$")
FRONTED_JUDGMENT = re.compile(rf"\b{JUDGMENT_VERB} (?:de|como) (\w+) a (?:el )?$")
NEGATED = re.compile(r"\b(?:no|nunca|jamas|tampoco)(?: \w+){0,2} $")
DEGREE = {"muy", "bastante", "sumamente", "extremadamente", "especialmente", "tan", "demasiado", "mas", "poco"}
QUOTES = {'"', "'", "«", "»", "“", "”", "‘", "’"}
SER = {"es", "son", "era", "eran", "fue", "fueron", "sera", "seran"}
PREDICATE_ROLE = re.compile(rf"^{ARTICLE} +{ROLE} +")


def adjective_at(tokens, words, index):
    if index >= len(words):
        return None
    word = words[index]
    if len(word) < 3 or not word.isalpha() or (tokens[index][0].isupper() and not tokens[index].isupper()):
        return None
    data = model()
    tags, lemmas = data["tags"], data["lemmas"]
    lemma = adjective_lemma(word, lemmas)
    if not descriptive(lemma) or (word not in lemmas and word in tags and not PARTICIPLE.search(word)):
        return None
    score = sum(data["weights"].get(feature, 0) for feature in contextual_features(words, tags, index))
    threshold = -0.75 if word in lemmas else 2.2
    return lemma if score > threshold else None


def predicate_adjectives(tokens, words, normal, start, *, passive=False, parenthetic=False):
    result = []
    while start < len(words):
        while start < len(words) and (normal[start] in DEGREE or words[start] in QUOTES):
            start += 1
        label = adjective_at(tokens, words, start)
        if not label or (passive and PARTICIPLE.search(words[start])):
            break
        end = start + 1
        while end < len(words) and words[end] in QUOTES:
            end += 1
        following = words[end] if end < len(words) else ""
        if following in {"que", "si"} or model()["tags"].get(following) in {"NOUN", "PROPN", "NUM"}:
            break
        result.append(label)
        if following not in {"y", "e"}:
            return result if not parenthetic or following == "," else []
        start = end + 1
    return result if not parenthetic else []


def actor_adjectives(article):
    keys = set(article.get("actors") or ()) & ACTOR_PATTERNS.keys()
    result = {}
    if not keys:
        return result
    for field in ("title", "subtitle", "text"):
        for tokens in sentences(article.get(field) or ""):
            if "¿" in tokens or "?" in tokens:
                continue
            words = [token_key(token) for token in tokens]
            normal = [normalize(word) for word in words]
            sentence = " ".join(normal)
            for key in keys:
                for mention in ACTOR_PATTERNS[key].finditer(sentence):
                    prefix = sentence[:mention.start()]
                    tail = sentence[mention.end():].lstrip()
                    if key in INSTITUTIONAL and tail.startswith(("de ", "en ")) and not JUDGMENT.search(prefix):
                        continue
                    end = prefix.count(" ") + mention.group().count(" ") + 1
                    attached = ATTACHED.search(prefix)
                    labels = set()
                    if attached:
                        modifier = sentence[:attached.start(1)].count(" ")
                        label = adjective_at(tokens, words, modifier)
                        if label:
                            labels.add(label)
                    if SUBJECT.search(prefix):
                        judgment = PASSIVE_JUDGMENT.match(tail)
                        copula = COPULA.match(tail)
                        if judgment:
                            labels.update(predicate_adjectives(tokens, words, normal, end + judgment.group().count(" ")))
                        elif copula:
                            offset = copula.group().count(" ")
                            role = PREDICATE_ROLE.match(tail[copula.end():])
                            if role:
                                offset += role.group().count(" ")
                            labels.update(predicate_adjectives(tokens, words, normal, end + offset,
                                                               passive=copula["verb"] in SER))
                        elif tail.startswith(", "):
                            labels.update(predicate_adjectives(tokens, words, normal, end + 1, parenthetic=True))
                    else:
                        judgment = JUDGMENT.search(prefix)
                        fronted = FRONTED_JUDGMENT.search(prefix)
                        if judgment and not NEGATED.search(prefix[:judgment.start()]) and tail.startswith(("de ", "como ")):
                            offset = 2 if tail.startswith(("de ser ", "como ser ")) else 1
                            labels.update(predicate_adjectives(tokens, words, normal, end + offset))
                        if fronted and not NEGATED.search(prefix[:fronted.start()]):
                            index = prefix[:fronted.start(1)].count(" ")
                            label = adjective_at(tokens, words, index)
                            if label:
                                labels.add(label)
                    if labels:
                        result.setdefault(key, set()).update(labels)
    return {key: sorted(result[key]) for key in sorted(result)}
