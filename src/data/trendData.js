import { formatDate, formatMonth, formatNumber, formatPercent, formatWindow } from '../format.js';
import { coveragePeriods, emptyPolarity, groupPeriods, POLARITY, POLARITY_LABELS, sumPolarity } from './analysisPeriods.js';

export const units = [
  { value: 'day', label: 'Día' },
  { value: 'week', label: 'Semana' },
  { value: 'month', label: 'Mes' },
];
export const comparisonUnit = { value: 'comparison', label: 'Cambios en la agenda' };
export const polarityColors = { positive: '#28705d', negative: '#9a413b' };

const topicColors = {
  Política: '#254d83', Economía: '#aa4820', Coyuntura: '#764e9e',
  Sociedad: '#18745e', Salud: '#a73963', Internacional: '#746419',
};
const totalColor = '#173150';

function trend({ series, lines, unit, tick, title, note, formatValue }) {
  return {
    series, lines, unit, tick, title, note, formatValue,
    columns: ['Período', ...lines.map(({ label }) => label)],
    rows: series.map((period, index) => [formatWindow(period),
      ...lines.map(({ values }) => values[index] === null ? '—' : formatValue(values[index])),
    ]),
  };
}

export function coverageTrend({ daily, topics: availableTopics }, { grouping, selected, showTotal }, thematic = false) {
  const hasTopicCounts = daily.length > 0 && daily.every(day => day.topics);
  const topics = hasTopicCounts ? availableTopics : [];
  const comparison = thematic && hasTopicCounts && daily.length >= 2;
  const unit = grouping === 'comparison' && !comparison ? 'day' : grouping;
  const visibleTopics = topics.filter(({ label }) => selected === null || selected.includes(label));
  const formatValue = thematic ? formatPercent : formatNumber;
  const series = coveragePeriods(daily, visibleTopics, unit);
  const lines = visibleTopics.map(({ label }) => ({
    label, color: topicColors[label] ?? totalColor,
    values: series.map(({ value }) => thematic
      ? (value.total ? value.topics[label] / value.total : null)
      : value.topics[label]),
  }));
  if (!thematic && (showTotal || !topics.length)) {
    lines.push({ label: 'Total', color: totalColor, values: series.map(({ value }) => value.total) });
  }
  const peak = Math.max(0, ...lines.map(({ values }) => values.reduce((highest, value) => Math.max(highest, value ?? 0), 0)));
  const tick = thematic
    ? [0.01, 0.025, 0.05, 0.1, 0.15, 0.2, 0.25].find(step => 4 * step >= peak) ?? 0.25
    : Math.max(1, Math.ceil(peak / 4));
  const title = thematic ? 'Evolución temática' : 'Evolución de la cobertura informativa';
  const note = thematic ? 'Participación de cada tema sobre el total de publicaciones del período' : 'Publicaciones por período';
  return { ...trend({ series, lines, unit, tick, title, note, formatValue }), topics, comparison };
}

export function sentimentTrend(daily, unit) {
  const series = daily.every(day => day.sentiment) ? groupPeriods(daily, unit, days => {
    const counts = emptyPolarity();
    for (const day of days) {
      for (const polarity of POLARITY) counts[polarity] += day.sentiment[polarity];
    }
    return counts;
  }) : [];
  const lines = POLARITY.map(polarity => ({
    label: POLARITY_LABELS[polarity],
    color: polarityColors[polarity],
    values: series.map(({ value }) => {
      const total = sumPolarity(value);
      return total ? value[polarity] / total : null;
    }),
  }));
  const title = 'Evolución del tono informativo';
  const note = 'Proporción entre las publicaciones con tono clasificado en cada período.';
  return {
    ...trend({ series, lines, unit, tick: 0.25, title, note, formatValue: formatPercent }),
    countColumns: ['Período', ...POLARITY.map(polarity => POLARITY_LABELS[polarity])],
    countRows: series.map(({ value, from, to }) => [formatWindow({ from, to }),
      ...POLARITY.map(polarity => formatNumber(value[polarity]))]),
  };
}

export function formatTrendDate(period, unit) {
  return unit === 'month' ? formatMonth(period.key) : formatDate(period.from);
}
