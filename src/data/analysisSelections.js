import { POLARITY, POLARITY_LABELS, sumPolarity } from './analysisPeriods.js';
import { filterActorSummary } from './corpusOverview.js';

export const reportListLimit = 6;

export const defaultSelections = {
  volumen: { grouping: 'day', selected: null, showTotal: false },
  agenda: { grouping: 'comparison', selected: null, showTotal: false, subtopic: '' },
  actores: { actor: '', query: '', adjectives: null },
  sentimiento: { unit: 'week' },
};

export function agendaTopic(topics, selection) {
  return topics.find(({ label }) => label === selection) ?? topics[0];
}

export function actorView(summary, settings) {
  const actorId = (summary?.mentions ?? []).some(({ id }) => id === settings.actor) ? settings.actor : '';
  return { actorId, ...filterActorSummary(summary, actorId, settings.query) };
}

export function reportAdjectives(summary, actorId, selected) {
  const { adjectives } = filterActorSummary(summary, actorId, '');
  if (selected === null) return adjectives.slice(0, reportListLimit);
  const counts = new Map(adjectives.map(({ label, count }) => [label, count]));
  return selected.map(label => ({ label, count: counts.get(label) ?? 0 }));
}

export function sentimentViews(sentiment, { polarity: selectedPolarity, sentimentTopic, sentimentSubtopic }) {
  const { counts, emotions, breakdown = {} } = sentiment;
  const selection = sentimentSubtopic ? selectedPolarity + JSON.stringify([sentimentTopic, sentimentSubtopic]) : selectedPolarity;
  const views = [{ value: '', label: 'Todas las polaridades', emotions, count: sumPolarity(counts) }];
  for (const polarity of POLARITY) {
    const group = breakdown[polarity];
    if (!group) continue;
    const label = POLARITY_LABELS[polarity];
    views.push({ value: polarity, polarity, label: `${label} · Todos los subtemas`, emotions: group.emotions, count: counts[polarity] });
    for (const subtopic of group.subtopics) {
      views.push({ value: subtopic.id, polarity, topic: subtopic.topic, subtopic: subtopic.label,
        label: `${label} · ${subtopic.topic} · ${subtopic.label}`, emotions: subtopic.emotions, count: subtopic.count });
    }
  }
  if (selection && !views.some(({ value }) => value === selection)) {
    views.push({ value: selection, polarity: selectedPolarity, topic: sentimentTopic, subtopic: sentimentSubtopic,
      label: [POLARITY_LABELS[selectedPolarity], sentimentTopic, sentimentSubtopic].filter(Boolean).join(' · '),
      emotions: [], count: 0 });
  }
  return { views, current: views.find(({ value }) => value === selection) ?? views[0] };
}
