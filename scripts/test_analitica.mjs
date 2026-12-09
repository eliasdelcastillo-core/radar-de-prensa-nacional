import assert from 'node:assert/strict';
import test from 'node:test';
import { compareTopics, coveragePeriods } from '../src/data/analysisPeriods.js';
import { defaultSelections, reportAdjectives } from '../src/data/analysisSelections.js';
import { filterActorSummary, getCorpusOverview } from '../src/data/corpusOverview.js';
import { coverageTrend, sentimentTrend } from '../src/data/trendData.js';

const articles = [
  { id: 1, title: 'Energía: obra en Cochabamba', source: 'Medio', topic: 'Economía', publishedAt: '2026-12-01',
    departmentMentions: { Cochabamba: ['title', 'text'] }, subtopics: ['Inversión', 'Energía'],
    actors: ['ejecutivo', 'ejecutivo', 'diputados'], adjectives: ['nuevo', 'grave', 'grave'] },
  { id: 2, title: 'Obrero inicia tareas', summary: 'Energía en Cochabamba', source: 'Energía', topic: 'Economía',
    publishedAt: '2026-12-03', departmentMentions: { Cochabamba: ['text'] },
    subtopics: ['Inversión'], adjectives: ['grave', 'nuevecito'] },
  { id: 3, title: 'Obra bloqueada por el paro', source: 'Medio', topic: 'Coyuntura', publishedAt: '2026-12-04',
    departmentMentions: { Oruro: ['subtitle'] }, subtopic: 'Movilizaciones',
    actors: ['ejecutivo'], adjectives: ['rápido', 'nuevecito'] },
];
const corpus = { articles, actors: { ejecutivo: { label: 'Ejecutivo' }, diputados: { label: 'Diputados' } } };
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
  assert.deepEqual(analytics.actors.adjectives, [
    { label: 'grave', count: 2 }, { label: 'nuevecito', count: 2 }, { label: 'nuevo', count: 1 }, { label: 'rápido', count: 1 },
  ]);
});

test('la búsqueda de adjetivos cruza actores y temas por publicación', () => {
  const { actors } = overview({}).analytics;
  assert.deepEqual(actors.mentions.map(({ id, count }) => [id, count]), [['ejecutivo', 2], ['diputados', 1]]);
  assert.deepEqual(filterActorSummary(actors, '', 'GrAvE').actors.map(({ id, count, topics }) => [id, count, topics]), [
    ['diputados', 1, [{ label: 'Economía', count: 1 }]], ['ejecutivo', 1, [{ label: 'Economía', count: 1 }]],
  ]);
  assert.deepEqual(filterActorSummary(actors, 'ejecutivo', 'NUE').actors.map(({ count }) => count), [2]);
  assert.deepEqual(filterActorSummary(actors, 'ejecutivo', ' RAPIDO ').adjectives, [{ label: 'rápido', count: 1 }]);
  assert.deepEqual(filterActorSummary(actors, 'diputados', 'rápido'), { actors: [], adjectives: [] });
  assert.deepEqual(filterActorSummary(overview({ department: 'Oruro' }).analytics.actors, '', 'grave').actors, []);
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

test('filtra y pagina Noticias por polaridad, tema y subtema sin alterar los agregados', () => {
  const classified = [
    { ...articles[0], sentiment: 'positive', subtopic: 'Gestión' },
    { ...articles[1], sentiment: 'negative', subtopic: 'Gestión' },
    { ...articles[2], sentiment: 'positive', subtopic: 'Gestión' },
    { ...articles[0], id: 4, sentiment: 'positive', subtopic: 'Gestión' },
    { ...articles[0], id: 5, sentiment: 'positive', subtopic: 'Transporte' },
  ];
  const selection = { ...defaults, polarity: 'positive', sentimentTopic: 'Economía', sentimentSubtopic: 'Gestión' };
  const getPage = filters => getCorpusOverview({ ...corpus, articles: classified }, { ...selection, ...filters }, 1);
  const first = getPage({});
  assert.equal(first.total, 5);
  assert.equal(first.newsTotal, 2);
  assert.deepEqual(first.articles.map(({ id }) => id), [1]);
  assert.deepEqual(getPage({ page: 2 }).articles.map(({ id }) => id), [4]);
  assert.equal(getPage({ polarity: 'negative' }).newsTotal, 1);
  assert.equal(getPage({ polarity: 'positive', sentimentTopic: '', sentimentSubtopic: '' }).newsTotal, 4);
  assert.equal(getPage({ polarity: '' }).newsTotal, 5);
  assert.equal(getPage({ department: 'Oruro' }).newsTotal, 0);
  assert.deepEqual(first.analytics.sentiment.counts, { positive: 4, negative: 1 });
});

test('la tabla y el gráfico respetan las series elegidas y comparten el denominador', () => {
  const { analytics } = overview({});
  const selection = { ...defaultSelections.agenda, grouping: 'day', selected: ['Coyuntura'] };
  const thematic = coverageTrend(analytics, selection, true);
  assert.deepEqual(thematic.columns, ['Período', 'Coyuntura']);
  assert.deepEqual(thematic.lines[0].values, [0, null, 0, 1]);
  assert.equal(thematic.rows.length, analytics.daily.length);
  assert.equal(thematic.rows[1][1], '—');
  assert.equal(coverageTrend(analytics, { ...defaultSelections.volumen, selected: [], showTotal: true }).lines[0].label, 'Total');
  const tone = sentimentTrend(analytics.daily, 'day');
  assert.equal(tone.countRows.length, thematic.rows.length);
  assert.deepEqual(tone.lines[0].values, [null, null, null, null]);
});

test('los adjetivos del PDF conservan el orden elegido y el conteo del actor activo', () => {
  const { actors } = overview({}).analytics;
  assert.deepEqual(reportAdjectives(actors, 'diputados', ['nuevo', 'rápido']), [
    { label: 'nuevo', count: 1 }, { label: 'rápido', count: 0 },
  ]);
  assert.deepEqual(reportAdjectives(actors, 'diputados', null), [{ label: 'grave', count: 1 }, { label: 'nuevo', count: 1 }]);
});
