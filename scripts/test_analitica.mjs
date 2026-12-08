import assert from 'node:assert/strict';
import test from 'node:test';
import { compareTopics, coveragePeriods } from '../src/data/analysisPeriods.js';
import { getCorpusOverview } from '../src/data/corpusOverview.js';

const articles = [
  { id: 1, title: 'Energía: obra en Cochabamba', source: 'Medio', topic: 'Economía', publishedAt: '2026-12-01',
    departmentMentions: { Cochabamba: ['title', 'text'] }, subtopics: ['Inversión', 'Energía'],
    url: 'https://example.test/1', actors: ['ejecutivo', 'electoral'],
    actorAdjectives: { ejecutivo: ['firme', 'firme'], electoral: ['prudente'] } },
  { id: 2, title: 'Obrero inicia tareas', summary: 'Energía en Cochabamba', source: 'Energía', topic: 'Economía',
    publishedAt: '2026-12-03', departmentMentions: { Cochabamba: ['text'] },
    subtopics: ['Inversión'], actors: ['ejecutivo'], adjectives: ['grave'] },
  { id: 3, title: 'Obra bloqueada por el paro', source: 'Medio', topic: 'Coyuntura', publishedAt: '2026-12-04',
    departmentMentions: { Oruro: ['subtitle'] }, subtopic: 'Movilizaciones' },
];
const corpus = { articles, actors: {
  ejecutivo: { label: 'Ejecutivo', type: 'Institución' },
  electoral: { label: 'Electoral', type: 'Institución' },
  judicial: { label: 'Judicial', type: 'Institución' },
} };
const defaults = { q: '', page: 1 };
const overview = filters => getCorpusOverview(corpus, { ...defaults, ...filters }, 5);

test('busca palabras completas en titulares y combina el filtro territorial', () => {
  assert.deepEqual(overview({ q: 'ENERGIA obra' }).articles.map(({ id }) => id), [1]);
  assert.deepEqual(overview({ q: 'obra' }).articles.map(({ id }) => id), [1, 3]);
  const filtered = overview({ department: 'Cochabamba' });
  assert.deepEqual(filtered.articles.map(({ id }) => id), [1, 2]);
  assert.equal(filtered.total, filtered.analytics.daily.reduce((sum, day) => sum + day.count, 0));
  assert.equal(overview({ q: 'obra', department: 'Cochabamba' }).total, 1);
  assert.equal(overview({ q: 'Economía' }).total, 0);
});

test('agrega subtemas y adjetivos por publicación sin duplicados', () => {
  const { analytics } = overview({});
  assert.deepEqual(analytics.subtopics.Economía, [{ label: 'Inversión', count: 2 }, { label: 'Energía', count: 1 }]);
  assert.deepEqual(analytics.subtopics.Coyuntura, [{ label: 'Movilizaciones', count: 1 }]);
  const { id, title, source, url } = articles[0];
  const evidence = [{ id, title, source, url }];
  const actors = Object.fromEntries(analytics.actors.mentions.map(actor => [actor.id, actor.adjectives]));
  assert.deepEqual(actors.ejecutivo, [{ label: 'firme', count: 1, articles: evidence }]);
  assert.deepEqual(actors.electoral, [{ label: 'prudente', count: 1, articles: evidence }]);
  assert.deepEqual(actors.judicial, []);
  assert.ok(overview({ q: 'obrero' }).analytics.actors.mentions.every(actor => actor.adjectives.length === 0));
});

test('evolución temática y cambios de agenda usan los mismos conteos y ventanas', () => {
  const { daily, topics } = overview({}).analytics;
  const periods = coveragePeriods(daily, topics, 'comparison');
  const changes = compareTopics(daily, topics);
  assert.equal(periods[0].from, changes.previous.from);
  assert.equal(periods[1].to, changes.latest.to);
  assert.equal(changes.declining[0].before, periods[0].value.topics.Economía);
  assert.equal(changes.declining[0].now, periods[1].value.topics.Economía);
  assert.equal(changes.declining[0].delta, -50);
  assert.equal(periods[0].value.total, 1);
  assert.equal(periods[1].value.total, 2);
  assert.deepEqual(coveragePeriods(daily, topics, 'day').map(period => period.value.total), [1, 0, 1, 1]);
});
