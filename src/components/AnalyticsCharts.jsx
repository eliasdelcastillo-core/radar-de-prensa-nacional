import { useState } from 'react';
import { ChevronDown } from 'lucide-react';
import { formatDate, formatMonth, formatNumber, formatPercent, formatWindow } from '../format.js';
import { coveragePeriods, emptyPolarity, groupPeriods, POLARITY, POLARITY_LABELS, sumPolarity } from '../data/analysisPeriods.js';

const units = [
  { value: 'day', label: 'Día' },
  { value: 'week', label: 'Semana' },
  { value: 'month', label: 'Mes' },
];

export function MeasureSelect({ label, value, options, onChange }) {
  return (
    <label className="field measure-select">
      <span>{label}</span>
      <span className="select-control">
        <select value={value} onChange={event => onChange(event.target.value)}>
          {options.map(option => <option key={option.value} value={option.value}>{option.label}</option>)}
        </select>
        <ChevronDown size={15} aria-hidden="true" />
      </span>
    </label>
  );
}

export function RankedList({ title, items, onSelect, accent = false, selectedId, scrollLabel, children }) {
  const max = items[0]?.count || 1;
  return (
    <section className={accent ? 'analysis-card ranked-card ranked-accent' : 'analysis-card ranked-card'}>
      <h4>{title}</h4>
      {children}
      {items.length ? (
        <ul tabIndex={scrollLabel ? 0 : undefined} aria-label={scrollLabel}>
          {items.map(({ id, label, type, count }) => {
            const row = (
              <>
                <span>{label}{type && <small className="ranked-type">{type}</small>}</span>
                <span className="ranked-value">{formatNumber(count)}</span>
              </>
            );
            return (
              <li key={id ?? label}>
                {onSelect ? (
                  <button type="button" className="ranked-label" aria-pressed={selectedId === undefined ? undefined : selectedId === id}
                    onClick={() => onSelect(id ?? label)}>{row}</button>
                ) : <div className="ranked-label">{row}</div>}
                <div className="ranked-track" aria-hidden="true">
                  <span style={{ width: (count / max) * 100 + '%' }} />
                </div>
              </li>
            );
          })}
        </ul>
      ) : <p className="no-measure">Sin registros en esta selección.</p>}
    </section>
  );
}

function Units({ unit, onChange, comparison = false }) {
  const options = comparison ? [...units, { value: 'comparison', label: 'Cambios en la agenda' }] : units;
  return (
    <div className="period-switch" role="group" aria-label="Agrupar por">
      {options.map(({ value, label }) => (
        <button type="button" key={value} aria-pressed={unit === value} onClick={() => onChange(value)}>{label}</button>
      ))}
    </div>
  );
}

function ChartColumns({ series, unit, label, children }) {
  const step = Math.ceil((series.length - 1) / 5);
  return (
    <div className="chart-scroll" tabIndex={0} role="region" aria-label={label}>
      <div className="trend-columns" style={{ '--bucket-count': series.length }} aria-hidden="true">
        {series.map((period, index) => {
          const lastIndex = series.length - 1;
          const showLabel = index === 0 || index === lastIndex || (index % step === 0 && index + step <= lastIndex);
          return (
            <div className="trend-column" key={period.key}>
              {children(period)}
              {showLabel && (
                <span className="trend-date">
                  {unit === 'month' ? formatMonth(period.key) : formatDate(period.from)}
                </span>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}

function ChartTable({ series, columns }) {
  return (
    <details className="chart-data">
      <summary>Ver datos del gráfico</summary>
      <div className="table-scroll" tabIndex={0} role="region" aria-label="Datos del gráfico">
        <table className="analysis-table">
          <thead>
            <tr><th scope="col">Período</th>{columns.map(({ label }) => <th scope="col" key={label}>{label}</th>)}</tr>
          </thead>
          <tbody>
            {series.map(period => (
              <tr key={period.key}>
                <th scope="row">{formatWindow(period)}</th>
                {columns.map(({ label, getValue }) => <td key={label}>{getValue(period)}</td>)}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </details>
  );
}

const topicColors = {
  Política: '#254d83', Economía: '#aa4820', Coyuntura: '#764e9e',
  Sociedad: '#18745e', Salud: '#a73963', Internacional: '#746419',
};
const totalColor = '#173150';
const plotHeight = 180;

function CoverageLines({ series, lines, unit, tick, formatValue }) {
  const [activePeriod, setActivePeriod] = useState('');
  const active = series.findIndex(({ key }) => key === activePeriod);
  const selected = active >= 0 ? active : series.length - 1;
  const last = series.length - 1;
  const labelStep = Math.max(1, Math.ceil(last / 5));
  const x = index => last ? 3 + 594 * index / last : 300;
  const y = value => plotHeight * (1 - value / (4 * tick));
  const ticks = [4, 3, 2, 1, 0].map(step => step * tick);

  function inspect(event) {
    const { left, width } = event.currentTarget.getBoundingClientRect();
    const offset = (event.clientX - left) / width;
    const index = Math.max(0, Math.min(last, Math.round(offset * last)));
    setActivePeriod(series[index].key);
  }

  return (
    <>
      <div className="trend-plot line-plot">
        <div className="trend-axis" aria-hidden="true">
          {ticks.map(value => <span key={value}>{formatValue(value)}</span>)}
        </div>
        <div className="chart-scroll" tabIndex={0} role="region" aria-label="Gráfico de líneas">
          <div className="line-canvas" style={{ '--line-width': Math.max(275, series.length * 8) + 'px' }}>
            <svg viewBox={`0 0 600 ${plotHeight}`} preserveAspectRatio="none" aria-hidden="true"
              onPointerMove={inspect} onClick={inspect}>
              {ticks.map(value => <line key={value} x1={0} x2={600} y1={y(value)} y2={y(value)} className="line-grid" />)}
              <line x1={x(selected)} x2={x(selected)} y1={0} y2={plotHeight} className="line-guide" />
              {lines.map(({ label, color, values }) => (
                <g key={label} style={{ color }}>
                  <path className="coverage-line" d={values.map((value, index) => value === null ? '' :
                    (index === 0 || values[index - 1] === null ? 'M' : 'L') + x(index) + ' ' + y(value)).join(' ')} />
                  {values.map((value, index) => {
                    if (value === null || (index !== selected && series.length > 32 &&
                        ![values[index - 1], values[index + 1]].includes(null))) return null;
                    return <line key={series[index].key} className="coverage-point" x1={x(index)} x2={x(index)}
                      y1={y(value)} y2={y(value)} strokeWidth={index === selected ? 7 : 4} />;
                  })}
                </g>
              ))}
            </svg>
            <div className="line-dates" aria-hidden="true">
              {series.map((period, index) => {
                if (index !== 0 && index !== last && (index % labelStep || index + labelStep > last)) return null;
                const anchor = !last ? 'center' : index === 0 ? 'start' : index === last ? 'end' : 'center';
                return <span key={period.key} data-anchor={anchor} style={{ left: x(index) / 6 + '%' }}>
                  {unit === 'month' ? formatMonth(period.key) : formatDate(period.from)}
                </span>;
              })}
            </div>
          </div>
        </div>
      </div>
      <div className="line-readout">
        <MeasureSelect label="Consultar período" value={series[selected].key} onChange={setActivePeriod}
          options={series.map(period => ({ value: period.key, label: formatWindow(period) }))} />
        <ul className="chart-legend">
          {lines.map(({ label, color, values }) => <li key={label}>
            <i className="line-key" style={{ backgroundColor: color }} aria-hidden="true" />
            {label} <strong>{values[selected] === null ? '—' : formatValue(values[selected])}</strong>
          </li>)}
        </ul>
      </div>
    </>
  );
}

export function CoverageTrend({ daily, topics: availableTopics, thematic = false }) {
  const [grouping, setGrouping] = useState(thematic ? 'comparison' : 'day');
  const [selection, setSelection] = useState('all');
  const [measure, setMeasure] = useState('count');
  const hasTopicCounts = daily.length > 0 && daily.every(day => day.topics);
  const topics = hasTopicCounts ? availableTopics : [];
  const comparison = thematic && hasTopicCounts && daily.length >= 2;
  const unit = grouping === 'comparison' && !comparison ? 'day' : grouping;
  const topicOptions = [
    { value: 'all', label: 'Comparar todos los temas' },
    { value: 'total', label: 'Total de publicaciones' },
    ...topics.map(({ label }) => ({ value: label, label })),
  ];
  const view = topicOptions.some(({ value }) => value === selection) ? selection : 'all';
  const total = view === 'total' || !topics.length;
  const percentage = thematic && measure === 'share' && !total;
  const formatValue = percentage ? formatPercent : formatNumber;
  const series = coveragePeriods(daily, topics, unit);
  const lines = (total ? [{ label: 'Total', color: totalColor }] : topics
    .filter(({ label }) => view === 'all' || view === label)
    .map(({ label }) => ({ label, color: topicColors[label] ?? totalColor })))
    .map(line => {
      function getValue({ value }) {
        const count = total ? value.total : value.topics[line.label];
        if (!percentage) return count;
        return value.total ? count / value.total : null;
      }
      return { ...line, values: series.map(getValue), getValue };
    });
  const peak = Math.max(0, ...lines.map(({ values }) => values.reduce((highest, value) => Math.max(highest, value ?? 0), 0)));
  const tick = percentage
    ? [0.01, 0.025, 0.05, 0.1, 0.15, 0.2, 0.25].find(step => 4 * step >= peak)
    : Math.max(1, Math.ceil(peak / 4));
  const title = thematic ? 'Evolución temática' : 'Evolución de la cobertura informativa';
  return (
    <figure className="analysis-card trend-card">
      <figcaption className="chart-heading">
        <h4>{title}</h4>
        <Units unit={unit} onChange={setGrouping} comparison={comparison} />
      </figcaption>
      <div className="chart-controls">
        {topics.length > 0 && <MeasureSelect label="Tema del gráfico" options={topicOptions} value={view} onChange={setSelection} />}
        {thematic && !total && <MeasureSelect label="Medida" value={measure} onChange={setMeasure} options={[
          { value: 'count', label: 'Publicaciones' }, { value: 'share', label: 'Participación (%)' },
        ]} />}
      </div>
      <p className="chart-note">
        {percentage ? 'Porcentaje de publicaciones del período' : 'Publicaciones por período'}
        {unit === 'comparison' && ' · Mismas fechas que en Cambios en la agenda'}
      </p>
      {series.length > 0 ? (
        <>
          <CoverageLines series={series} lines={lines} unit={unit} tick={tick} formatValue={formatValue} />
          {!peak && <p className="no-measure">Sin publicaciones en el período seleccionado.</p>}
          <ChartTable series={series} columns={lines.map(({ label, getValue }) => ({
            label, getValue: period => getValue(period) === null ? '—' : formatValue(getValue(period)),
          }))} />
        </>
      ) : <p className="no-measure">No hay fechas para graficar.</p>}
    </figure>
  );
}

export function PolarityChart({ counts }) {
  const total = sumPolarity(counts);
  return (
    <ul className="polarity-list">
      {POLARITY.map(polarity => {
        const count = counts[polarity];
        const share = total ? count / total : 0;
        return (
          <li key={polarity}>
            <div className="polarity-label">
              <span><i className="polarity-dot" data-polarity={polarity} aria-hidden="true" />{POLARITY_LABELS[polarity]}</span>
              <span>{formatNumber(count)}{total > 0 && <small>{formatPercent(share)}</small>}</span>
            </div>
            <div className="polarity-track" aria-hidden="true">
              <span data-polarity={polarity} style={{ width: share * 100 + '%' }} />
            </div>
          </li>
        );
      })}
    </ul>
  );
}

export function SentimentTrend({ daily }) {
  const [unit, setUnit] = useState('week');
  if (!daily.length || !daily.every(day => day.sentiment)) return null;
  const series = groupPeriods(daily, unit, days => {
    const counts = emptyPolarity();
    for (const day of days) {
      for (const polarity of POLARITY) counts[polarity] += day.sentiment[polarity];
    }
    return counts;
  });
  if (!series.some(period => sumPolarity(period.value))) return null;

  return (
    <figure className="analysis-card trend-card">
      <figcaption className="chart-heading">
        <h4>Evolución del tono informativo</h4>
        <Units unit={unit} onChange={setUnit} />
      </figcaption>
      <ul className="chart-legend">
        {POLARITY.map(polarity => (
          <li key={polarity}><i className="polarity-dot" data-polarity={polarity} aria-hidden="true" />{POLARITY_LABELS[polarity]}</li>
        ))}
      </ul>
      <div className="trend-plot">
        <div className="trend-axis" aria-hidden="true">
          {[1, 0.75, 0.5, 0.25, 0].map(value => <span key={value}>{formatPercent(value)}</span>)}
        </div>
        <ChartColumns series={series} unit={unit} label="Evolución del tono informativo">
          {period => {
            const total = sumPolarity(period.value);
            return (
              <div className="stacked-bar"
                title={formatWindow(period) + ' · ' + POLARITY.map(polarity => POLARITY_LABELS[polarity] + ' ' + period.value[polarity]).join(' · ')}>
                {total > 0 && POLARITY.map(polarity => (
                  <span key={polarity} data-polarity={polarity} style={{ height: (period.value[polarity] / total) * 100 + '%' }} />
                ))}
              </div>
            );
          }}
        </ChartColumns>
      </div>
      <p className="chart-note">Proporción entre las publicaciones con tono clasificado en cada período.</p>
      <ChartTable series={series} columns={POLARITY.map(polarity => ({
        label: POLARITY_LABELS[polarity],
        getValue: period => formatNumber(period.value[polarity]),
      }))} />
    </figure>
  );
}
