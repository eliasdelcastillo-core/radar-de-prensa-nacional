import { compareTopics, emptyPolarity, POLARITY, POLARITY_LABELS, sumPolarity } from '../data/analysisPeriods.js';
import { actorView, agendaTopic, reportAdjectives, reportListLimit, sentimentViews } from '../data/analysisSelections.js';
import { coverageTrend, polarityColors, sentimentTrend } from '../data/trendData.js';
import { formatNumber, formatPercent, formatPointChange, formatWindow } from '../format.js';
import { createReportLayout } from './reportLayout.js';
import { loadReportFonts } from './pdfDocument.js';

const timeZone = 'America/La_Paz';
const timestamp = new Intl.DateTimeFormat('es-BO', { timeZone, dateStyle: 'long', timeStyle: 'short', hourCycle: 'h23' });
const fileDate = new Intl.DateTimeFormat('sv-SE', {
  timeZone, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
});

function coverageFilters(filters, daily) {
  const { q, from, to, days, source, topic, department } = filters;
  const first = daily[0]?.date;
  const last = daily.at(-1)?.date;
  const range = from && to ? { from, to } : first ? { from: first, to: last } : null;
  const period = from && to ? 'Personalizado' : days === '1' ? 'Último día' : days ? `Últimos ${days} días` : 'Todo el período';
  return [
    ['Palabras clave', q?.trim() || 'Sin palabras clave'],
    ['Período', range ? `${period} · ${formatWindow(range)}` : period],
    ['Medio', source || 'Todos los medios'],
    ['Tema', topic || 'Todos los temas'],
    ['Departamento', department || 'Toda Bolivia'],
  ];
}

function ranking(report, title, items, label = 'Nombre') {
  report.table(title, [label, 'Publicaciones'], items.map(({ label, count }) => [label, formatNumber(count)]),
    { widths: [0.83, 0.17], numeric: [1] });
}

function chartWidths(labels, first) {
  const weights = labels.map(label => 9 + label.length);
  const total = weights.reduce((sum, weight) => sum + weight, 0);
  return [labels.length ? first : 1, ...weights.map(weight => (1 - first) * weight / total)];
}

function chart(report, data) {
  report.chart(data);
  report.table(`Datos del gráfico · ${data.title}`, data.columns, data.lines.length ? data.rows : [],
    { widths: chartWidths(data.columns.slice(1), 0.21), numeric: data.columns.slice(1).map((_, index) => index + 1),
      empty: 'Sin datos del gráfico para esta selección.' });
}

function agendaChanges(report, { daily, topics }) {
  report.heading('Cambios en la agenda');
  const changes = compareTopics(daily, topics);
  if (!changes) {
    report.paragraph('Se necesitan publicaciones en dos períodos consecutivos comparables.');
    return;
  }
  report.paragraph(`${formatWindow(changes.previous)} frente a ${formatWindow(changes.latest)}. Diferencia de participación en puntos porcentuales (pp).`);
  for (const [title, items] of [
    ['Temas emergentes', changes.emerging],
    ['Temas que pierden relevancia', changes.declining],
  ]) {
    report.table(title, ['Tema', 'Publicaciones antes', 'Publicaciones ahora', 'Cambio'],
      items.map(({ label, before, now, delta }) => [label, formatNumber(before), formatNumber(now), formatPointChange(delta)]),
      { widths: [0.41, 0.21, 0.21, 0.17], numeric: [1, 2, 3] });
  }
}

function actorPanels(report, analytics, settings) {
  const { actorId, actors } = actorView(analytics.actors, settings);
  const selectedActor = analytics.actors?.mentions.find(({ id }) => id === actorId)?.label ?? 'Todos los actores';
  report.paragraph(`Actor seleccionado · ${selectedActor}`);
  if (settings.query.trim()) report.paragraph(`Búsqueda en Adjetivos calificativos · ${settings.query.trim()}`);
  ranking(report, 'Publicaciones que mencionan al actor', actors, 'Actor');
  ranking(report, 'Adjetivos calificativos', reportAdjectives(analytics.actors, actorId, settings.adjectives), 'Adjetivo');

  const topics = analytics.topics.map(({ label }) => label);
  report.table('Matriz de actores y temas', ['Actor', ...topics], actors.map(actor => {
    const counts = new Map(actor.topics.map(({ label, count }) => [label, count]));
    return [actor.label, ...topics.map(topic => formatNumber(counts.get(topic) ?? 0))];
  }), { widths: chartWidths(topics, 0.33),
    numeric: topics.map((_, index) => index + 1) });
}

function sentimentPanels(report, analytics, total, filters, settings) {
  const sentiment = analytics.sentiment ?? { counts: emptyPolarity(), emotions: [] };
  const { counts, breakdown = {}, headlineOnly = 0 } = sentiment;
  const classified = sumPolarity(counts);
  report.keep(123);
  report.heading('Polaridad del texto');
  report.paragraph(`${formatNumber(classified)} de ${formatNumber(total)} publicaciones entran en el porcentaje. ${formatNumber(total - classified)} tienen evidencia insuficiente.`);
  if (headlineOnly > 0) {
    report.paragraph(`${formatNumber(headlineOnly)} publicaciones se evaluaron con el título y el subtítulo disponible.`);
  }
  report.bars(POLARITY.map(polarity => {
    const share = classified ? counts[polarity] / classified : 0;
    const value = formatNumber(counts[polarity]) + (classified ? ' · ' + formatPercent(share) : '');
    return { label: POLARITY_LABELS[polarity], value, share, color: polarityColors[polarity] };
  }));
  for (const polarity of POLARITY) {
    const title = `Subtemas de polaridad ${POLARITY_LABELS[polarity].toLowerCase()}`;
    report.table(title, ['Tema', 'Subtema', 'Publicaciones'],
      (breakdown[polarity]?.subtopics ?? []).map(({ topic, label, count }) => [topic, label, formatNumber(count)]),
      { widths: [0.21, 0.62, 0.17], numeric: [2] });
  }
  const { current } = sentimentViews(sentiment, filters);
  report.keep(96 + current.emotions.slice(0, reportListLimit).length * 17);
  report.heading('Emociones predominantes');
  report.paragraph(`${current.label} · ${formatNumber(current.count)} publicaciones`);
  report.table('Frecuencia de emociones', ['Emoción', 'Publicaciones'],
    current.emotions.slice(0, reportListLimit).map(({ label, count }) => [label, formatNumber(count)]),
    { widths: [0.83, 0.17], numeric: [1] });

  const trend = sentimentTrend(analytics.daily, settings.unit);
  report.chart(trend);
  report.table(`Datos del gráfico · ${trend.title}`,
    ['Período', 'Positiva (%)', 'Negativa (%)', 'Positivas (n)', 'Negativas (n)'],
    trend.rows.map((row, index) => [...row, ...trend.countRows[index].slice(1)]),
    { numeric: [1, 2, 3, 4], empty: 'Sin datos del gráfico para esta selección.' });
}

export function createRadarReport({ analytics, total, filters, selections, createdAt }) {
  const report = createReportLayout();
  const title = 'Reporte - Radar de Prensa Nacional';
  report.heading(title, { size: 25 });
  report.paragraph(`Generado el ${timestamp.format(createdAt)} · Hora de Bolivia`, { gap: 14 });
  report.table('Filtros de cobertura', ['Filtro', 'Selección'], coverageFilters(filters, analytics.daily), { widths: [0.26, 0.74] });
  report.analytics(`${formatNumber(total)} ${total === 1 ? 'publicación' : 'publicaciones'}`);

  report.section('Volumen');
  chart(report, coverageTrend(analytics, selections.volumen));

  report.section('Agenda');
  ranking(report, 'Temas más cubiertos', analytics.topics, 'Tema');
  ranking(report, 'Términos más frecuentes', analytics.terms, 'Término');
  const selectedTopic = agendaTopic(analytics.topics, selections.agenda.subtopic)?.label;
  ranking(report, selectedTopic ? `Subtemas por tema · ${selectedTopic}` : 'Subtemas por tema',
    analytics.subtopics?.[selectedTopic] ?? [], 'Subtema');
  agendaChanges(report, analytics);
  chart(report, coverageTrend(analytics, selections.agenda, true));

  report.section('Actores');
  actorPanels(report, analytics, selections.actores);

  report.section('Sentimiento', 156);
  sentimentPanels(report, analytics, total, filters, selections.sentimiento);
  return report.toBlob();
}

export async function downloadRadarReport(input) {
  await loadReportFonts();
  const href = URL.createObjectURL(createRadarReport(input));
  const anchor = document.createElement('a');
  anchor.href = href;
  anchor.download = 'Reporte-Radar-' + fileDate.format(input.createdAt).replace(/[^\d-]+/g, '-') + '.pdf';
  document.body.append(anchor);
  anchor.click();
  anchor.remove();
  window.setTimeout(() => URL.revokeObjectURL(href), 30_000);
}
