import { ArrowUpRight, ChevronLeft, ChevronRight, Newspaper } from 'lucide-react';
import { formatDate, formatNumber } from '../format.js';
import { POLARITY_LABELS } from '../data/analysisPeriods.js';

const mentionLabels = { title: 'el título', subtitle: 'el subtítulo', text: 'el cuerpo' };
const mentionList = new Intl.ListFormat('es');

function originalStoryUrl(value) {
  if (!value || typeof value !== 'string') return null;
  try {
    const url = new URL(value);
    return url.protocol === 'https:' || url.protocol === 'http:' ? url.href : null;
  } catch {
    return null;
  }
}

function NewsRow({ story, department }) {
  const url = originalStoryUrl(story.url);
  const mentions = story.departmentMentions?.[department]?.map(field => mentionLabels[field]).filter(Boolean) ?? [];
  return (
    <li className="news-row">
      <h3>
        {url ? (
          <a className="news-link" href={url}>
            {story.title}<ArrowUpRight size={15} aria-hidden="true" />
          </a>
        ) : story.title}
      </h3>
      <div className="news-meta">
        <span>{story.source}</span>
        <time dateTime={story.publishedAt}>{formatDate(story.publishedAt)}</time>
      </div>
      {mentions.length > 0 && <p className="news-mention">Mención en {mentionList.format(mentions)}</p>}
    </li>
  );
}

export function News({ articles, total, page, pageSize, department, sentimentFilter, onClearSentiment, onPage }) {
  const pageCount = Math.ceil(total / pageSize);
  const countLabel = formatNumber(total) + (total === 1 ? ' publicación' : ' publicaciones');
  const { polarity, sentimentTopic, sentimentSubtopic } = sentimentFilter;
  const sentimentLabel = [POLARITY_LABELS[polarity], sentimentTopic, sentimentSubtopic].filter(Boolean).join(' · ');

  return (
    <section className="news-module" id="noticias" aria-labelledby="news-heading">
      <div className="module-header">
        <h2 id="news-heading">Noticias</h2>
        <span className="module-meta" aria-live="polite">{countLabel}</span>
      </div>
      <div className="module-divider" />
      {polarity && <div className="news-sentiment">
        <span>{sentimentLabel}</span>
        <button type="button" className="reset" onClick={onClearSentiment}>Quitar filtro de sentimiento</button>
      </div>}
      {total > 0 ? (
        <>
          <ul className="news-list">
            {articles.map(story => <NewsRow key={story.id} story={story} department={department} />)}
          </ul>
          {pageCount > 1 && (
            <nav className="pagination" aria-label="Páginas de noticias">
              <button type="button" className="icon-button" aria-label="Página anterior" disabled={page <= 1}
                onClick={() => onPage(page - 1)}><ChevronLeft size={19} aria-hidden="true" /></button>
              <span>Página {page} de {pageCount}</span>
              <button type="button" className="icon-button" aria-label="Página siguiente" disabled={page >= pageCount}
                onClick={() => onPage(page + 1)}><ChevronRight size={19} aria-hidden="true" /></button>
            </nav>
          )}
        </>
      ) : (
        <div className="empty">
          <Newspaper size={28} strokeWidth={1.4} aria-hidden="true" />
          <h3>Sin noticias para estos filtros</h3>
          <p>Prueba otra búsqueda o amplía la selección.</p>
        </div>
      )}
    </section>
  );
}
