"""Detecta y lematiza adjetivos descriptivos del texto disponible."""

import gzip
import json
import re
import unicodedata
from functools import lru_cache
from pathlib import Path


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
AUX_HABER = {"he", "has", "ha", "hemos", "han", "había", "habían", "haya", "hayan", "habrá", "habrán", "habrían"}
FIXED_PREVIOUS = {"nuevo": {"de"}, "último": {"por"}, "solo": {"tan"}}
FIXED_NEXT = {"debido": {"a"}, "junto": {"a", "con"}, "solo": {"que"}}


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
            and lemma not in ORDINALS and not lemma.endswith(("ense", "ésimo")))


def article_adjectives(article):
    data = model()
    weights, tags, lemmas = data["weights"], data["tags"], data["lemmas"]
    adjectives = set()
    for field in ("title", "subtitle", "text"):
        for tokens in sentences(article.get(field) or ""):
            words = [token_key(token) for token in tokens]
            for index, (token, word) in enumerate(zip(tokens, words)):
                if len(word) < 3 or not word.isalpha():
                    continue
                if index and token[0].isupper() and not token.isupper():
                    continue
                lemma = adjective_lemma(word, lemmas)
                if not descriptive(lemma):
                    continue
                previous = words[index - 1] if index else ""
                following = words[index + 1] if index + 1 < len(words) else ""
                if previous in FIXED_PREVIOUS.get(lemma, ()) or following in FIXED_NEXT.get(lemma, ()):
                    continue
                participle = PARTICIPLE.search(word)
                if participle and previous in AUX_HABER:
                    continue
                if word not in lemmas and word in tags and not participle:
                    continue
                score = sum(weights.get(feature, 0) for feature in contextual_features(words, tags, index))
                threshold = 0 if word in lemmas else 1.2 if lemma in lemmas or participle else 2.2
                if score > threshold:
                    adjectives.add(lemma)
    return sorted(adjectives)
