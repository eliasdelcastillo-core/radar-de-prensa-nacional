"""Genera adjetivos-es.json.gz desde el conjunto de entrenamiento UD Spanish-AnCora."""

import argparse
import gzip
import json
import random
from collections import Counter, defaultdict
from pathlib import Path

from adjetivos import contextual_features, token_key


def treebank(path):
    sentence = []
    with path.open(encoding="utf-8") as file:
        for line in file:
            if not line.strip():
                if sentence:
                    yield sentence
                    sentence = []
                continue
            if line.startswith("#"):
                continue
            position, word, lemma, tag, *_ = line.rstrip("\n").split("\t")
            if position.isdecimal():
                sentence.append((token_key(word), lemma.lower(), tag))
    if sentence:
        yield sentence


def vocabulary(sentences):
    word_tags = defaultdict(Counter)
    adjective_lemmas = defaultdict(Counter)
    for sentence in sentences:
        for word, lemma, tag in sentence:
            word_tags[word][tag] += 1
            if tag == "ADJ" and lemma.isalpha():
                adjective_lemmas[word][lemma] += 1
    most_common = {word: counts.most_common(1)[0][0] for word, counts in word_tags.items()}
    lemmas = {word: counts.most_common(1)[0][0] for word, counts in adjective_lemmas.items()}
    return most_common, lemmas


def train(sentences, tags):
    weights, totals, last_update = defaultdict(int), defaultdict(int), defaultdict(int)
    randomizer = random.Random(712)
    step = 0
    for _ in range(5):
        randomizer.shuffle(sentences)
        for sentence in sentences:
            words = [word for word, _, _ in sentence]
            for index, (word, _, tag) in enumerate(sentence):
                if len(word) < 3 or not word.isalpha():
                    continue
                features = contextual_features(words, tags, index)
                target = int(tag == "ADJ")
                predicted = int(sum(weights.get(key, 0) for key in features) > 0)
                step += 1
                if target == predicted:
                    continue
                for key in features:
                    totals[key] += (step - last_update[key]) * weights[key]
                    last_update[key] = step
                    weights[key] += target - predicted
    averaged = {key: round((totals[key] + (step - last_update[key]) * value) / step, 3)
                for key, value in weights.items()}
    return {key: value for key, value in averaged.items() if value}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("training", type=Path)
    args = parser.parse_args()
    sentences = list(treebank(args.training))
    tags, lemmas = vocabulary(sentences)
    weights = train(sentences, tags)
    model = json.dumps({"weights": weights, "tags": tags, "lemmas": lemmas},
                       ensure_ascii=False, separators=(",", ":"), sort_keys=True)
    Path(__file__).with_name("adjetivos-es.json.gz").write_bytes(gzip.compress(model.encode(), mtime=0))


if __name__ == "__main__":
    main()
