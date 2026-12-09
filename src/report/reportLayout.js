import { formatTrendDate, units, comparisonUnit } from '../data/trendData.js';
import { createPdf, oficio } from './pdfDocument.js';

const ink = '#18283e';
const muted = '#4f6173';
const rule = '#d4dde5';
const tint = '#edf3fa';
const accent = '#244f7c';
const margin = 36;
const right = oficio.width - margin;
const bodyWidth = right - margin;
const pageBottom = oficio.height - 50;
const rowFont = 9.5;
const headerFont = 8.8;
const rowLine = 12;

export function createReportLayout() {
  const pdf = createPdf();
  let y = 38;
  let module = '';
  pdf.newPage();

  function wrap(value, width, size, bold = false) {
    const words = String(value).trim().split(/\s+/);
    const lines = [];
    let line = '';
    for (const word of words) {
      const candidate = line ? line + ' ' + word : word;
      if (pdf.measure(candidate, size, bold) <= width) {
        line = candidate;
        continue;
      }
      if (line) lines.push(line);
      line = '';
      for (const char of word) {
        if (line && pdf.measure(line + char, size, bold) > width) {
          lines.push(line);
          line = '';
        }
        line += char;
      }
    }
    return [...lines, line];
  }

  function newPage() {
    pdf.newPage();
    pdf.text('Reporte - Radar de Prensa Nacional', margin, 36, { size: 9, bold: true, ink: accent });
    if (module) pdf.text(module, right, 36, { size: 9, ink: muted, align: 'right' });
    pdf.line(margin, 46, right, 46, rule);
    y = 60;
  }

  function ensure(height) {
    if (y + height > pageBottom) newPage();
  }

  function paragraph(text, { size = 10, bold = false, color = muted, gap = 4 } = {}) {
    for (const line of wrap(text, bodyWidth - 3, size, bold)) {
      ensure(size + 4);
      pdf.text(line, margin, y + size, { size, bold, ink: color });
      y += size + 4;
    }
    y += gap;
  }

  function heading(text, { size = 13, color = ink, keep = 30 } = {}) {
    const lines = wrap(text, bodyWidth - 3, size, true);
    ensure(lines.length * (size + 4) + keep);
    paragraph(text, { size, bold: true, color, gap: 5 });
  }

  function section(text, keep = 89) {
    module = text;
    ensure(keep);
    pdf.line(margin, y + 1, right, y + 1, accent, 1.1);
    y += 8;
    heading(text, { size: 16, color: accent });
  }

  function analytics(total) {
    ensure(45);
    pdf.rect(margin, y, bodyWidth, 29, tint);
    pdf.text('Analítica', margin + 9, y + 19, { size: 15, bold: true });
    pdf.text(total, right - 9, y + 19, { size: 11, bold: true, ink: accent, align: 'right' });
    y += 43;
  }

  function bars(items) {
    ensure(items.length * 26);
    for (const { label, value, share, color } of items) {
      pdf.text(label, margin, y + 10, { size: 10, bold: true });
      pdf.text(value, right, y + 10, { size: 10, align: 'right' });
      pdf.rect(margin, y + 14, bodyWidth, 4, tint);
      if (share) pdf.rect(margin, y + 14, bodyWidth * share, 4, color);
      y += 26;
    }
    y += 6;
  }

  function table(title, columns, rows, { widths, numeric = [], empty = 'Sin registros en esta selección.' } = {}) {
    if (!rows.length) {
      heading(title);
      paragraph(empty);
      return;
    }
    const fractions = widths ?? columns.map((_, index) => index ? 0.76 / (columns.length - 1) : 0.24);
    const sizes = fractions.map(fraction => bodyWidth * fraction);
    const positions = sizes.reduce((positions, size) => [...positions, positions.at(-1) + size], [margin]);
    const linesFor = (values, bold) => values.map((value, index) =>
      wrap(value, sizes[index] - 15, bold ? headerFont : rowFont, bold));
    const header = linesFor(columns, true);
    const headerHeight = Math.max(...header.map(lines => lines.length)) * rowLine + 5;
    const body = rows.map(row => linesFor(row, false));
    const heightOf = cells => Math.max(...cells.map(lines => lines.length)) * rowLine + 5;
    const bodyHeight = body.reduce((height, cells) => height + heightOf(cells), 0);
    if (bodyHeight <= 120) ensure(25 + headerHeight + bodyHeight);

    function drawRow(cells, height, offset, bold, fill) {
      if (fill) pdf.rect(margin, y, bodyWidth, height, tint);
      for (const [index, lines] of cells.entries()) {
        const align = numeric.includes(index) ? 'right' : 'left';
        const x = align === 'right' ? positions[index + 1] - 7 : positions[index] + 7;
        for (const [lineIndex, line] of lines.slice(offset, offset + Math.floor((height - 5) / rowLine)).entries()) {
          pdf.text(line, x, y + 11 + lineIndex * rowLine, { size: bold ? headerFont : rowFont, bold, align });
        }
      }
      y += height;
      pdf.line(margin, y, right, y, rule, 0.45);
    }

    function tableHeader(continued) {
      heading(continued ? title + ' (continúa)' : title, { keep: headerHeight + rowLine + 5 });
      drawRow(header, headerHeight, 0, true, true);
    }

    tableHeader(false);
    for (const cells of body) {
      const rowLines = Math.max(...cells.map(lines => lines.length));
      if (rowLines * rowLine + 5 > pageBottom - y && y > 200) {
        newPage();
        tableHeader(true);
      }
      for (let offset = 0; offset < rowLines;) {
        const available = Math.floor((pageBottom - y - 5) / rowLine);
        if (available <= 0) {
          newPage();
          tableHeader(true);
          continue;
        }
        const count = Math.min(available, rowLines - offset);
        drawRow(cells, count * rowLine + 5, offset);
        offset += count;
      }
    }
    y += 13;
  }

  function chart(chart) {
    const { title, unit, series, lines, tick, formatValue, note } = chart;
    if (lines.length && series.length) ensure(249);
    heading(title);
    const unitLabel = [...units, comparisonUnit].find(item => item.value === unit)?.label;
    paragraph(`${unitLabel} · ${note}`, { size: 9 });
    if (!lines.length || !series.length) {
      paragraph(series.length ? 'Sin series seleccionadas.' : 'Sin períodos disponibles.');
      return;
    }
    const plotLeft = margin + 57;
    const plotRight = right - 19;
    const top = y + 7;
    const height = 116;
    const last = series.length - 1;
    const x = index => last ? plotLeft + (plotRight - plotLeft) * index / last : (plotRight + plotLeft) / 2;
    const vertical = value => top + height * (1 - value / (tick * 4));

    for (let index = 0; index <= 4; index++) {
      const value = index * tick;
      const baseline = vertical(value);
      pdf.line(plotLeft, baseline, plotRight, baseline, rule, 0.55);
      pdf.text(formatValue(value), plotLeft - 6, baseline + 3, { size: 8, ink: muted, align: 'right' });
    }
    const labelIndices = new Set(Array.from({ length: 6 }, (_, index) => Math.round(index * last / 5)));
    for (const index of labelIndices) {
      const align = last ? index === 0 ? 'left' : index === last ? 'right' : 'center' : 'center';
      pdf.text(formatTrendDate(series[index], unit), x(index), top + height + 13, { size: 8.5, ink: muted, align });
    }
    for (const { color, values } of lines) {
      const points = values.map((value, index) => value === null ? null : [x(index), vertical(value)]);
      pdf.series(points, color);
      for (const [index, point] of points.entries()) {
        if (point && (points.length <= 40 || !points[index - 1] && !points[index + 1])) {
          pdf.rect(point[0] - 1.1, point[1] - 1.1, 2.2, 2.2, color);
        }
      }
    }
    y = top + height + 27;
    let legendX = margin;
    for (const { label, color } of lines) {
      const width = pdf.measure(label, 9, true) + 30;
      if (legendX + width > right) {
        legendX = margin;
        y += 15;
      }
      pdf.line(legendX, y - 2.5, legendX + 11, y - 2.5, color, 1.7);
      pdf.text(label, legendX + 15, y, { size: 9, bold: true });
      legendX += width;
    }
    y += 14;
  }

  function toBlob() {
    return pdf.toBlob((page, total) => {
      pdf.line(margin, oficio.height - 34, right, oficio.height - 34, rule, 0.7);
      pdf.text('Radar de Prensa Nacional', margin, oficio.height - 21, { size: 8, ink: muted });
      pdf.text(`Página ${page} de ${total}`, right, oficio.height - 21, { size: 8, ink: muted, align: 'right' });
    });
  }

  return { paragraph, heading, section, analytics, bars, table, chart, toBlob, keep: ensure };
}
