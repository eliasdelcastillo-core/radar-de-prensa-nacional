import { useRef, useState } from 'react';
import { BarChart3, ChartNoAxesCombined, Compass, MessageCircle, Network } from 'lucide-react';
import { compareTopics, POLARITY, POLARITY_LABELS, sumPolarity } from '../data/analysisPeriods.js';
import { filterActorSummary } from '../data/corpusOverview.js';
import { formatNumber, formatPointChange, formatWindow } from '../format.js';
import { CoverageTrend, MeasureSelect, PolarityChart, RankedList, SentimentTrend } from './AnalyticsCharts.jsx';

function AgendaChanges({ daily, topics }) {
  const changes = compareTopics(daily, topics);
  if (!changes) {
    return (
      <section className="analysis-card">
        <h4>Cambios en la agenda</h4>
        <p className="no-measure">Se necesitan publicaciones en dos períodos consecutivos comparables.</p>
      </section>
    );
  }

  const groups = [
    { title: 'Temas emergentes', items: changes.emerging, empty: 'Ningún tema nuevo en el período reciente.' },
    { title: 'Temas que pierden relevancia', items: changes.declining, empty: 'Ningún tema perdió participación.' },
  ];
  return (
    <section className="analysis-card">
      <h4>Cambios en la agenda</h4>
      <p className="chart-note">
        {formatWindow(changes.previous)} frente a {formatWindow(changes.latest)}.
        {' '}El cambio mide la participación en la cobertura en puntos porcentuales (pp).
      </p>
      <div className="analysis-grid agenda-changes">
        {groups.map(({ title, items, empty }, index) => (
          <div key={title}>
            <h5>{title}</h5>
            {items.length > 0 ? (
              <ul className="change-list">
                {items.map(({ label, before, now, delta }) => (
                  <li key={label}>
                    <span>{label}<small>{formatNumber(before)} → {formatNumber(now)} publicaciones</small></span>
                    <strong data-direction={index === 0 ? 'up' : 'down'}>{formatPointChange(delta)}</strong>
                  </li>
                ))}
              </ul>
            ) : <p className="no-measure">{empty}</p>}
          </div>
        ))}
      </div>
    </section>
  );
}

function Volume({ analytics }) {
  return <CoverageTrend daily={analytics.daily} topics={analytics.topics} />;
}

function AgendaSubtopics({ topics, subtopics }) {
  const [selection, setSelection] = useState('');
  const current = topics.find(({ label }) => label === selection) ?? topics[0];
  return (
    <RankedList title="Subtemas por tema" items={subtopics?.[current?.label] ?? []} accent>
      {current && <MeasureSelect label="Tema principal" value={current.label} onChange={setSelection}
        options={topics.map(({ label }) => ({ value: label, label }))} />}
      <p className="chart-note">Publicaciones por subtema. Una noticia puede abordar varios subtemas.</p>
    </RankedList>
  );
}

function Agenda({ analytics, onTopic, onTerm }) {
  return (
    <>
      <div className="analysis-grid">
        <RankedList title="Temas más cubiertos" items={analytics.topics} onSelect={onTopic} />
        <RankedList title="Términos más frecuentes" items={analytics.terms} onSelect={onTerm} accent />
      </div>
      <AgendaSubtopics topics={analytics.topics} subtopics={analytics.subtopics} />
      <AgendaChanges daily={analytics.daily} topics={analytics.topics} />
      <CoverageTrend daily={analytics.daily} topics={analytics.topics} thematic />
    </>
  );
}

function ActorMatrix({ actors, topics }) {
  const maximum = actors.reduce((max, actor) => actor.topics.reduce((highest, { count }) =>
    Math.max(highest, count), max), 1);
  return (
    <section className="analysis-card">
      <h4>Matriz de actores y temas</h4>
      <p className="chart-note">Cada celda cuenta las publicaciones de un tema en las que se menciona al actor.</p>
      <div className="table-scroll matrix-scroll" tabIndex={0} role="region" aria-label="Matriz de actores y temas">
        <table className="analysis-table actor-matrix">
          <thead>
            <tr><th scope="col">Actor</th>{topics.map(({ label }) => <th scope="col" key={label}>{label}</th>)}</tr>
          </thead>
          <tbody>
            {actors.map(actor => {
              const counts = new Map(actor.topics.map(({ label, count }) => [label, count]));
              return (
                <tr key={actor.id}>
                  <th scope="row">{actor.label}</th>
                  {topics.map(({ label }) => {
                    const count = counts.get(label) ?? 0;
                    return <td key={label} style={{ '--heat': count ? (15 + 55 * count / maximum) + '%' : '0%' }}>{formatNumber(count)}</td>;
                  })}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </section>
  );
}

function NoData() {
  return <p className="analysis-card no-data">No hay datos de esta dimensión para los filtros seleccionados.</p>;
}

function Actors({ analytics }) {
  const [selection, setSelection] = useState('');
  const [query, setQuery] = useState('');
  const { mentions = [] } = analytics.actors ?? {};
  const actorId = mentions.some(({ id }) => id === selection) ? selection : '';
  const { actors, adjectives } = filterActorSummary(analytics.actors, actorId, query);
  const options = [{ value: '', label: 'Todos los actores' }, ...mentions.map(({ id, label }) => ({ value: id, label }))];

  return (
    <>
      {mentions.length > 0 && <div className="actor-select">
        <MeasureSelect label="Actor" value={actorId} onChange={setSelection} options={options} />
      </div>}
      <div className="analysis-grid">
        <RankedList title="Publicaciones que mencionan al actor" items={actors} scrollLabel="Actores y publicaciones">
          {query.trim() && <p className="chart-note">Publicaciones donde coinciden el actor y el adjetivo buscado.</p>}
        </RankedList>
        <RankedList title="Adjetivos calificativos" items={adjectives} accent scrollLabel="Adjetivos y publicaciones">
          <p className="chart-note">Busca un adjetivo para ver en qué publicaciones aparece junto con los actores.</p>
          <label className="field measure-select">
            <span>Buscar adjetivo</span>
            <input type="search" value={query} onChange={event => setQuery(event.target.value)} />
          </label>
          <p className="chart-note" role="status">{formatNumber(adjectives.length)} {adjectives.length === 1 ? 'adjetivo' : 'adjetivos'}.</p>
        </RankedList>
      </div>
      {actors.length > 0 && <ActorMatrix actors={actors} topics={analytics.topics} />}
    </>
  );
}

function Sentiment({ analytics, total, sentimentFilter, onSentiment }) {
  if (!analytics.sentiment) return <NoData />;
  const { counts, emotions, breakdown = {}, headlineOnly = 0 } = analytics.sentiment;
  const classified = sumPolarity(counts);
  const { polarity: selectedPolarity, sentimentTopic, sentimentSubtopic } = sentimentFilter;
  const selection = sentimentSubtopic ? selectedPolarity + JSON.stringify([sentimentTopic, sentimentSubtopic]) : selectedPolarity;
  const views = [{ value: '', label: 'Todas las polaridades', emotions, count: classified }];
  for (const polarity of POLARITY) {
    const group = breakdown[polarity];
    if (!group) continue;
    const label = POLARITY_LABELS[polarity];
    views.push({ value: polarity, polarity, label: `${label} · Todos los subtemas`, emotions: group.emotions, count: counts[polarity] });
    for (const subtopic of group.subtopics) {
      views.push({ value: subtopic.id, polarity, topic: subtopic.topic, subtopic: subtopic.label,
        label: `${label} · ${subtopic.topic} · ${subtopic.label}`,
        emotions: subtopic.emotions, count: subtopic.count });
    }
  }
  if (selection && !views.some(({ value }) => value === selection)) {
    views.push({ value: selection, polarity: selectedPolarity, topic: sentimentTopic, subtopic: sentimentSubtopic,
      label: [POLARITY_LABELS[selectedPolarity], sentimentTopic, sentimentSubtopic].filter(Boolean).join(' · '),
      emotions: [], count: 0 });
  }
  const current = views.find(({ value }) => value === selection);

  function selectSentiment(value) {
    const { polarity, topic, subtopic } = views.find(view => view.value === value);
    onSentiment(polarity, topic, subtopic);
  }
  return (
    <>
      <section className="analysis-card">
        <h4>Polaridad del texto</h4>
        <p className="chart-note">{formatNumber(classified)} de {formatNumber(total)} publicaciones entran en el porcentaje.</p>
        <p className="chart-note"><strong>{formatNumber(total - classified)}</strong> con evidencia insuficiente, fuera del porcentaje.</p>
        {headlineOnly > 0 && <p className="chart-note">
          {formatNumber(headlineOnly)} publicaciones se evaluaron con el título y el subtítulo disponible.
        </p>}
        <PolarityChart counts={counts} />
      </section>
      <div className="analysis-grid sentiment-subtopics">
        {POLARITY.map(polarity => (
          <div key={polarity} className={`subtopics-${polarity}`}>
            <RankedList title={`Subtemas de polaridad ${POLARITY_LABELS[polarity].toLowerCase()}`}
              items={(breakdown[polarity]?.subtopics ?? []).map(subtopic => ({
                ...subtopic, type: analytics.topicCount > 1 ? subtopic.topic : undefined,
              }))} selectedId={current.value} onSelect={selectSentiment} />
          </div>
        ))}
      </div>
      <RankedList title="Emociones predominantes" items={current.emotions} accent>
        <MeasureSelect label="Consultar emociones y noticias por polaridad o subtema" value={current.value} options={views} onChange={selectSentiment} />
        <p className="chart-note" role="status">{formatNumber(current.count)} {current.count === 1 ? 'publicación' : 'publicaciones'} en esta selección.</p>
      </RankedList>
      <SentimentTrend daily={analytics.daily} />
    </>
  );
}

const dimensions = [
  { id: 'volumen', tab: 'Volumen', title: 'Volumen de cobertura', icon: BarChart3, View: Volume,
    description: 'Mide cuántas publicaciones recibe cada tema y cuándo se concentra su cobertura.' },
  { id: 'agenda', tab: 'Agenda', title: 'Agenda mediática', icon: ChartNoAxesCombined, View: Agenda,
    description: 'Identifica los temas dominantes y los cambios en su participación en la cobertura.' },
  { id: 'actores', tab: 'Actores', title: 'Análisis de actores', icon: Network, View: Actors,
    description: 'Consulta quiénes aparecen en las noticias, en qué temas y qué adjetivos aparecen en la cobertura.' },
  { id: 'sentimiento', tab: 'Sentimiento', title: 'Análisis de sentimiento', icon: MessageCircle, View: Sentiment,
    description: 'Consulta la polaridad del texto y selecciona un subtema para ver sus emociones predominantes.' },
];

export function Analytics({ analytics, total, onTopic, onTerm, sentimentFilter, onSentiment }) {
  const [active, setActive] = useState(0);
  const [visited, setVisited] = useState([0]);
  const [resets, setResets] = useState({});
  const tabs = useRef(null);
  const metrics = [
    { label: 'Publicaciones', value: total },
    { label: 'Medios', value: analytics.sourceCount },
    { label: 'Temas', value: analytics.topicCount },
  ];

  function selectTab(index) {
    setActive(index);
    setVisited(previous => previous.includes(index) ? previous : [...previous, index]);
  }

  function resetModule(id) {
    setResets(previous => ({ ...previous, [id]: (previous[id] ?? 0) + 1 }));
    if (id === 'sentimiento') onSentiment();
  }

  function moveTab(event) {
    const last = dimensions.length - 1;
    let next;
    switch (event.key) {
      case 'ArrowRight': next = (active + 1) % dimensions.length; break;
      case 'ArrowLeft': next = (active + last) % dimensions.length; break;
      case 'Home': next = 0; break;
      case 'End': next = last; break;
      default: return;
    }
    event.preventDefault();
    selectTab(next);
    tabs.current.children[next].focus();
  }

  return (
    <section className="analytics-module" id="analitica" aria-labelledby="analytics-heading">
      <div className="module-header">
        <h2 id="analytics-heading">Analítica</h2>
        <span className="module-meta"><Compass size={15} aria-hidden="true" /> Minería de texto</span>
      </div>
      <div className="module-divider" />
      <dl className="metrics">
        {metrics.map(({ label, value }) => (
          <div key={label}>
            <dt>{label}</dt>
            <dd>{formatNumber(value)}</dd>
          </div>
        ))}
      </dl>
      <div className="analysis-tabs" role="tablist" aria-label="Dimensiones analíticas" ref={tabs} onKeyDown={moveTab}>
        {dimensions.map(({ id, tab, icon: Icon }, index) => (
          <button type="button" role="tab" key={id} id={'tab-' + id} aria-controls={'panel-' + id}
            aria-selected={active === index} tabIndex={active === index ? 0 : -1} onClick={() => selectTab(index)}>
            <Icon size={16} aria-hidden="true" />{tab}
          </button>
        ))}
      </div>
      {dimensions.map(({ id, title, description, View }, index) => (
        <section className="analysis-panel" role="tabpanel" key={id} id={'panel-' + id}
          aria-labelledby={'tab-' + id} tabIndex={0} hidden={active !== index}>
          {visited.includes(index) && (
            <>
              <header className="analysis-heading">
                <div>
                  <h3>{title}</h3>
                  <p>{description}</p>
                </div>
                <button type="button" className="reset" onClick={() => resetModule(id)}>Reiniciar módulo</button>
              </header>
              <View key={resets[id] ?? 0} analytics={analytics} total={total} onTopic={onTopic} onTerm={onTerm}
                sentimentFilter={sentimentFilter} onSentiment={onSentiment} />
            </>
          )}
        </section>
      ))}
    </section>
  );
}
