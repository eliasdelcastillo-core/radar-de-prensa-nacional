import { useState } from 'react';
import { ChevronDown } from 'lucide-react';
import { formatNumber, formatPercent, formatWindow } from '../format.js';
import { POLARITY, POLARITY_LABELS, sumPolarity } from '../data/analysisPeriods.js';
import { reportListLimit } from '../data/analysisSelections.js';
import { comparisonUnit, coverageTrend, formatTrendDate, sentimentTrend, units } from '../data/trendData.js';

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

export function RankedList({ title, items, onSelect, accent = false, selectedId, scrollLabel, toggle, children }) {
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
                {toggle ? (
                  <label className="ranked-label ranked-option">
                    <input type="checkbox" checked={toggle.selected.includes(label)}
                      disabled={toggle.selected.length >= reportListLimit && !toggle.selected.includes(label)}
                      onChange={() => toggle.onChange(label)} />
                    {row}
                  </label>
                ) : onSelect ? (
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
  const options = comparison ? [...units, comparisonUnit] : units;
  return (
    <div className="period-switch" role="group" aria-label="Agrupar por">
      {options.map(({ value, label }) => (
        <button type="button" key={value} aria-pressed={unit === value} onClick={() => onChange(value)}>{label}</button>
      ))}
    </div>
  );
}

function TopicSelection({ topics, selected, onChange, total, onTotalChange }) {
  const count = topics.filter(({ label }) => selected === null || selected.includes(label)).length;
  const selection = count === topics.length ? 'Todos los temas' : `${count} de ${topics.length} temas`;
  return (
    <details className="topic-selection">
      <summary>Seleccionar temas <span>{total && !count ? 'Solo total' : selection}</span><ChevronDown size={15} aria-hidden="true" /></summary>
      <div className="topic-options" role="group" aria-label="Temas del gráfico">
        <div className="topic-actions">
          <button type="button" onClick={() => onChange(null)}>Seleccionar todos</button>
          <button type="button" onClick={() => { onChange([]); onTotalChange?.(false); }}>Limpiar selección</button>
        </div>
        {topics.map(({ label }) => (
          <label key={label}>
            <input type="checkbox" checked={selected === null || selected.includes(label)} onChange={event => {
              const current = selected ?? topics.map(topic => topic.label);
              onChange(event.target.checked ? [...current, label] : current.filter(topic => topic !== label));
            }} />
            {label}
          </label>
        ))}
        {onTotalChange && <label className="topic-total">
          <input type="checkbox" checked={total} onChange={event => onTotalChange(event.target.checked)} />
          Total de publicaciones
        </label>}
      </div>
    </details>
  );
}

function ChartTable({ rows, columns }) {
  return (
    <details className="chart-data">
      <summary>Ver datos del gráfico</summary>
      <div className="table-scroll" tabIndex={0} role="region" aria-label="Datos del gráfico">
        <table className="analysis-table">
          <thead>
            <tr>{columns.map(label => <th scope="col" key={label}>{label}</th>)}</tr>
          </thead>
          <tbody>
            {rows.map(([period, ...values]) => (
              <tr key={period}>
                <th scope="row">{period}</th>
                {values.map((value, index) => <td key={columns[index + 1]}>{value}</td>)}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </details>
  );
}

const plotHeight = 180;

function TrendLines({ series, lines, unit, tick, formatValue, title }) {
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
        <div className="chart-scroll" tabIndex={0} role="region" aria-label={title}>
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
                  {formatTrendDate(period, unit)}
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

export function CoverageTrend({ analytics, settings, onSettings, thematic = false }) {
  const chart = coverageTrend(analytics, settings, thematic);
  const { topics, comparison, unit, series, lines, title, note, rows, columns } = chart;
  const { selected, showTotal } = settings;
  return (
    <figure className="analysis-card trend-card">
      <figcaption className="chart-heading">
        <h4>{title}</h4>
        <Units unit={unit} onChange={grouping => onSettings({ grouping })} comparison={comparison} />
      </figcaption>
      {topics.length > 0 && <TopicSelection topics={topics} selected={selected} onChange={selected => onSettings({ selected })}
        total={showTotal} onTotalChange={thematic ? undefined : showTotal => onSettings({ showTotal })} />}
      <p className="chart-note">
        {note}
        {unit === 'comparison' && ' · Mismas fechas que en Cambios en la agenda'}
      </p>
      {series.length > 0 && lines.length > 0 ? (
        <>
          <TrendLines {...chart} />
          {!series.some(({ value }) => value.total) && <p className="no-measure">Sin publicaciones en el período seleccionado.</p>}
          <ChartTable rows={rows} columns={columns} />
        </>
      ) : <p className="no-measure">{topics.length ? 'Selecciona al menos una serie para graficar.' : 'Sin publicaciones en la selección.'}</p>}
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

export function SentimentTrend({ daily, unit, onUnit }) {
  const chart = sentimentTrend(daily, unit);
  const { series, title, note, countRows, countColumns } = chart;
  if (!series.some(period => sumPolarity(period.value))) return null;

  return (
    <figure className="analysis-card trend-card">
      <figcaption className="chart-heading">
        <h4>{title}</h4>
        <Units unit={unit} onChange={onUnit} />
      </figcaption>
      <p className="chart-note">{note}</p>
      <TrendLines {...chart} />
      <ChartTable rows={countRows} columns={countColumns} />
    </figure>
  );
}
