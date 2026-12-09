import { calendarDays, emptyPolarity, POLARITY } from './analysisPeriods.js';

const stopWords = new Set(
  words('ante así bajo cada como con contra cual cuando de del desde donde durante el ella ellos en entre era es esa ese esta estos fue ha hacia ' +
    'hasta hay la las le les lo los más mediante muy nos o otra otros para pero por qué que se según ser sin sobre son su sus tras un una unas unos ya'),
);
const headlineIndex = new WeakMap();

function words(value) {
  return value.toLocaleLowerCase('es').normalize('NFD')
    .replace(/n\u0303/g, 'ñ').replace(/\p{Diacritic}/gu, '').match(/[\p{L}\p{N}]+/gu) ?? [];
}

function headlineWords(article) {
  if (!headlineIndex.has(article)) headlineIndex.set(article, new Set(words(article.title)));
  return headlineIndex.get(article);
}

function topTerms(items) {
  const counts = new Map();
  for (const { title } of items) {
    const terms = new Map();
    for (const label of title.toLocaleLowerCase('es').match(/\p{L}{3,}/gu) ?? []) {
      const [key] = words(label);
      if (key && !stopWords.has(key)) terms.set(key, label);
    }
    for (const [key, label] of terms) {
      if (!counts.has(key)) counts.set(key, { label, count: 0 });
      counts.get(key).count++;
    }
  }
  return [...counts.values()].sort(byCount).slice(0, 6);
}

function sortedLabels(values) {
  return [...new Set(values.filter(Boolean))].sort((a, b) => a.localeCompare(b, 'es'));
}

function byCount(a, b) {
  return b.count - a.count || a.label.localeCompare(b.label, 'es');
}

function countGroups(groups) {
  return Object.entries(groups).map(([label, items]) => ({ label, count: items.length })).sort(byCount);
}

function countTopics(items) {
  return countGroups(Object.groupBy(items, article => article.topic));
}

function countLabels(items, getLabels) {
  const counts = new Map();
  for (const article of items) {
    for (const label of new Set(getLabels(article))) {
      counts.set(label, (counts.get(label) ?? 0) + 1);
    }
  }
  return [...counts].map(([label, count]) => ({ label, count })).sort(byCount);
}

function summarizeSubtopics(items) {
  const groups = Object.groupBy(items, ({ topic }) => topic);
  return Object.fromEntries(Object.entries(groups).map(([topic, notes]) => [
    topic, countLabels(notes, ({ subtopics, subtopic }) => subtopics?.length ? subtopics : [subtopic || 'Otros asuntos']),
  ]));
}

function countSentiment(items) {
  const counts = emptyPolarity();
  for (const { sentiment } of items) {
    if (Object.hasOwn(counts, sentiment)) counts[sentiment]++;
  }
  return counts;
}

function countEmotions(items) {
  return countGroups(Object.groupBy(items.flatMap(({ emotions }) => [...new Set(emotions ?? [])]), emotion => emotion));
}

function summarizeSentiment(items) {
  const classified = items.filter(({ sentiment }) => POLARITY.includes(sentiment));
  const byPolarity = Object.groupBy(classified, article => article.sentiment);
  const breakdown = Object.fromEntries(POLARITY.map(polarity => {
    const notes = byPolarity[polarity] ?? [];
    const groups = Object.groupBy(notes, ({ topic, subtopic }) => JSON.stringify([topic, subtopic ?? 'Otros asuntos']));
    const subtopics = Object.entries(groups).map(([key, matching]) => {
      const [topic, label] = JSON.parse(key);
      return {
        id: polarity + key, label, topic, count: matching.length, emotions: countEmotions(matching),
      };
    }).sort(byCount);
    return [polarity, { emotions: countEmotions(notes), subtopics }];
  }));

  return {
    counts: countSentiment(classified),
    emotions: countEmotions(classified),
    headlineOnly: items.filter(({ sentimentSource }) => sentimentSource === 'headline').length,
    breakdown,
  };
}

function summarizeActorMentions(items, actors) {
  const byActor = new Map();
  for (const article of items) {
    for (const actor of article.actors) {
      if (!byActor.has(actor)) byActor.set(actor, []);
      byActor.get(actor).push(article);
    }
  }
  return actors.map(({ id, label }) => {
    const notes = byActor.get(id) ?? [];
    return { id, label, count: notes.length, topics: countTopics(notes) };
  }).sort(byCount);
}

function summarizeActors(items, actorCatalog) {
  const actors = Object.entries(actorCatalog).map(([id, { label }]) => ({ id, label }));
  const articleMentions = items.flatMap(({ actors = [], topic, adjectives }) => {
    const knownActors = [...new Set(actors)].filter(id => Object.hasOwn(actorCatalog, id));
    return knownActors.length ? [{ topic, actors: knownActors, adjectives: adjectives ?? [] }] : [];
  });
  return {
    mentions: summarizeActorMentions(articleMentions, actors),
    adjectives: countLabels(items, ({ adjectives }) => adjectives ?? []),
    articleMentions,
  };
}

export function filterActorSummary({ mentions = [], adjectives = [], articleMentions = [] } = {}, actorId, query) {
  const actors = actorId ? mentions.filter(({ id }) => id === actorId) : mentions;
  const articles = actorId ? articleMentions.filter(article => article.actors.includes(actorId)) : articleMentions;
  const candidates = actorId ? countLabels(articles, article => article.adjectives) : adjectives;
  const normalize = value => value.toLocaleLowerCase('es').normalize('NFD').replace(/\p{Diacritic}/gu, '');
  const term = normalize(query.trim());
  if (!term) return { actors, adjectives: candidates };

  const exact = candidates.filter(({ label }) => normalize(label) === term);
  const matched = exact.length ? exact : candidates.filter(({ label }) => normalize(label).includes(term));
  const labels = new Set(matched.map(({ label }) => label));
  const matchingArticles = articles.filter(article => article.adjectives.some(label => labels.has(label)));
  return {
    actors: summarizeActorMentions(matchingArticles, actors).filter(({ count }) => count > 0),
    adjectives: matched,
  };
}

function summarize(items, days, actorCatalog) {
  const byDay = Object.groupBy(items, article => article.publishedAt.slice(0, 10));
  const topics = countTopics(items);
  return {
    sourceCount: new Set(items.map(article => article.source)).size,
    topicCount: topics.length,
    daily: days.map(date => {
      const notes = byDay[date] ?? [];
      return {
        date,
        count: notes.length,
        topics: Object.fromEntries(countTopics(notes).map(({ label, count }) => [label, count])),
        sentiment: countSentiment(notes),
      };
    }),
    topics,
    terms: topTerms(items),
    subtopics: summarizeSubtopics(items),
    actors: summarizeActors(items, actorCatalog),
    sentiment: summarizeSentiment(items),
  };
}

export function getCorpusOverview({ articles, sources = [], actors = {} }, filters, limit) {
  const facets = {
    sources: sortedLabels([...sources.map(source => source.name), ...articles.map(article => article.source)]),
    topics: sortedLabels(articles.map(article => article.topic)),
  };
  const dates = articles.map(article => article.publishedAt.slice(0, 10)).sort();
  const availableWindow = dates.length ? { from: dates[0], to: dates.at(-1) } : null;
  const customPeriod = filters.from && filters.to;
  const window = customPeriod && availableWindow ? {
    from: filters.from > availableWindow.from ? filters.from : availableWindow.from,
    to: filters.to < availableWindow.to ? filters.to : availableWindow.to,
  } : availableWindow;
  const days = window ? calendarDays(window, customPeriod ? undefined : Number(filters.days)) : [];
  const selectedDays = new Set(days);
  const keywords = words(filters.q);
  const matches = articles.filter(article => {
    return selectedDays.has(article.publishedAt.slice(0, 10)) &&
      (!filters.source || article.source === filters.source) &&
      (!filters.topic || article.topic === filters.topic) &&
      (!filters.department || Object.hasOwn(article.departmentMentions ?? {}, filters.department)) &&
      (!keywords.length || keywords.every(word => headlineWords(article).has(word)));
  });

  const newsMatches = filters.polarity ? matches.filter(article =>
    article.sentiment === filters.polarity &&
    (!filters.sentimentTopic || article.topic === filters.sentimentTopic) &&
    (!filters.sentimentSubtopic || (article.subtopic ?? 'Otros asuntos') === filters.sentimentSubtopic)
  ) : matches;
  const start = (filters.page - 1) * limit;

  return {
    window: availableWindow,
    facets,
    total: matches.length,
    newsTotal: newsMatches.length,
    articles: newsMatches.slice(start, start + limit),
    analytics: summarize(matches, days, actors),
  };
}
