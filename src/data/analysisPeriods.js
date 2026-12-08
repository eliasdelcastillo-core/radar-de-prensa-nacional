export const POLARITY_LABELS = { positive: 'Positiva', negative: 'Negativa' };
export const POLARITY = Object.keys(POLARITY_LABELS);

export function emptyPolarity() {
  return { positive: 0, negative: 0 };
}

export function sumPolarity(counts) {
  return counts.positive + counts.negative;
}

const dayInMs = 86_400_000;

function dateKey(timestamp) {
  return new Date(timestamp).toISOString().slice(0, 10);
}

export function calendarDays({ from, to }, lastDays) {
  const end = Date.parse(to);
  const start = lastDays
    ? Math.max(Date.parse(from), end - (lastDays - 1) * dayInMs)
    : Date.parse(from);
  const result = [];
  for (let date = start; date <= end; date += dayInMs) result.push(dateKey(date));
  return result;
}

function periodStart(date, unit) {
  if (unit === 'month') return date.slice(0, 7) + '-01';
  if (unit === 'week') {
    const time = Date.parse(date);
    const offset = (new Date(time).getUTCDay() + 6) % 7;
    return dateKey(time - offset * dayInMs);
  }
  return date;
}

export function groupPeriods(daily, unit, getValue) {
  const groups = unit === 'comparison'
    ? agendaWindows(daily).map(days => [days[0].date, days])
    : Object.entries(Object.groupBy(daily, day => periodStart(day.date, unit)));
  return groups
    .map(([key, days]) => ({
      key,
      from: days[0].date,
      to: days.at(-1).date,
      value: getValue(days),
    }));
}

export function topicCount(day, topic) {
  return day.topics && Object.hasOwn(day.topics, topic) ? day.topics[topic] : 0;
}

function agendaWindows(daily) {
  const length = Math.min(7, Math.floor(daily.length / 2));
  return length ? [daily.slice(-2 * length, -length), daily.slice(-length)] : [];
}

export function coveragePeriods(daily, topics, unit) {
  return groupPeriods(daily, unit, days => ({
    total: days.reduce((sum, day) => sum + day.count, 0),
    topics: Object.fromEntries(topics.map(({ label }) => [
      label, days.reduce((sum, day) => sum + topicCount(day, label), 0),
    ])),
  }));
}

export function compareTopics(daily, topics) {
  if (!daily.every(day => day.topics)) return null;
  const [previous, latest] = coveragePeriods(daily, topics, 'comparison');
  if (!previous?.value.total || !latest?.value.total) return null;

  const changes = topics.map(({ label }) => {
    const before = previous.value.topics[label];
    const now = latest.value.topics[label];
    const delta = (now / latest.value.total - before / previous.value.total) * 100;
    return { label, before, now, delta };
  });
  return {
    previous,
    latest,
    emerging: changes.filter(({ before, now }) => before === 0 && now > 0)
      .sort((a, b) => b.delta - a.delta),
    declining: changes.filter(({ delta }) => delta < -1e-9)
      .sort((a, b) => a.delta - b.delta),
  };
}
