// El formato oficio usado en Bolivia mide 216 × 330 mm.
export const oficio = { width: 216 * 72 / 25.4, height: 330 * 72 / 25.4 };

const windows1252 = '€\0‚ƒ„…†‡ˆ‰Š‹Œ\0Ž\0\0‘’“”•–—˜™š›œ\0žŸ';
const number = value => Number(value.toFixed(3));
const hexByte = value => value.toString(16).padStart(2, '0');

function pdfText(value) {
  let hex = '';
  for (const char of value) {
    const code = char.codePointAt(0);
    const extended = windows1252.indexOf(char);
    if (code >= 32 && code <= 126 || code >= 160 && code <= 255) hex += hexByte(code);
    else if (extended >= 0) hex += hexByte(128 + extended);
    else return null;
  }
  return hex;
}

function color(hex) {
  return [1, 3, 5].map(offset => number(parseInt(hex.slice(offset, offset + 2), 16) / 255)).join(' ');
}

function font(size, bold) {
  return `${bold ? 'bold ' : ''}${size}px Arial, sans-serif`;
}

export function createPdf() {
  const { width, height } = oficio;
  const pages = [];
  const measuring = document.createElement('canvas').getContext('2d');
  const prepared = value => String(value).normalize('NFC').replace(/[‐‑‒–—−]/g, '-').replace(/\s/g, ' ');
  const vertical = top => number(height - top);
  let page;

  function measure(value, size, bold = false) {
    measuring.font = font(size, bold);
    return measuring.measureText(prepared(value)).width;
  }

  function newPage() {
    page = { commands: [], images: [] };
    pages.push(page);
  }

  function drawText(value, x, baseline, { size = 10, bold = false, ink = '#18283e', align = 'left' } = {}) {
    const text = prepared(value);
    const textWidth = measure(text, size, bold);
    const left = number(x - (align === 'right' ? textWidth : align === 'center' ? textWidth / 2 : 0));
    const encoded = pdfText(text);
    if (encoded !== null) {
      page.commands.push(`BT /${bold ? 'B' : 'R'} ${size} Tf ${color(ink)} rg 1 0 0 1 ${left} ${vertical(baseline)} Tm <${encoded}> Tj ET`);
      return;
    }

    // Conserva los caracteres fuera de WinAnsi en los filtros y los términos del corpus.
    const canvas = document.createElement('canvas');
    const zoom = 4;
    canvas.width = Math.ceil((textWidth + 2) * zoom);
    canvas.height = Math.ceil(size * 1.5 * zoom);
    const ctx = canvas.getContext('2d', { alpha: false });
    ctx.scale(zoom, zoom);
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, canvas.width / zoom, canvas.height / zoom);
    ctx.font = font(size, bold);
    ctx.fillStyle = ink;
    ctx.fillText(text, 0, size);
    const jpeg = atob(canvas.toDataURL('image/jpeg', 0.97).split(',')[1]);
    let hex = '';
    for (const byte of jpeg) hex += hexByte(byte.charCodeAt(0));
    let actualText = 'feff';
    for (let index = 0; index < text.length; index++) actualText += text.charCodeAt(index).toString(16).padStart(4, '0');
    const name = 'Image' + (page.images.length + 1);
    page.images.push({ name, hex: hex + '>', width: canvas.width, height: canvas.height });
    const targetHeight = canvas.height / zoom;
    page.commands.push(`/Span << /ActualText <${actualText}> >> BDC q ${number(canvas.width / zoom)} 0 0 ${number(targetHeight)} ${left} ${vertical(baseline - size + targetHeight)} cm /${name} Do Q EMC`);
  }

  function line(x1, y1, x2, y2, ink, thickness = 1) {
    page.commands.push(`${color(ink)} RG ${thickness} w ${number(x1)} ${vertical(y1)} m ${number(x2)} ${vertical(y2)} l S`);
  }

  function rect(x, y, w, h, fill) {
    page.commands.push(`${color(fill)} rg ${number(x)} ${vertical(y + h)} ${number(w)} ${number(h)} re f`);
  }

  function series(points, ink) {
    const path = [];
    let previous = false;
    for (const point of points) {
      if (!point) {
        previous = false;
        continue;
      }
      const [x, y] = point;
      path.push(`${number(x)} ${vertical(y)} ${previous ? 'l' : 'm'}`);
      previous = true;
    }
    if (path.length) page.commands.push(`q ${color(ink)} RG 1.4 w 1 J 1 j ${path.join(' ')} S Q`);
  }

  function toBlob(footer) {
    const objects = [];
    const add = value => objects.push(value);
    const stream = (body, settings = '') => `<< /Length ${body.length} ${settings} >>\nstream\n${body}\nendstream`;
    add('<< /Type /Catalog /Pages 2 0 R /Lang (es-BO) >>');
    add('');
    add('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>');
    add('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>');
    const info = add('<< /Title (Reporte - Radar de Prensa Nacional) /Creator (Radar de Prensa Nacional) >>');
    const children = pages.map((current, index) => {
      page = current;
      footer(index + 1, pages.length);
      const images = current.images.map(({ name, hex, width, height }) => {
        const image = add(stream(hex, `/Type /XObject /Subtype /Image /Filter [/ASCIIHexDecode /DCTDecode] /Width ${width} /Height ${height} /ColorSpace /DeviceRGB /BitsPerComponent 8`));
        return `/${name} ${image} 0 R`;
      });
      const content = add(stream(current.commands.join('\n')));
      const resources = `/Font << /R 3 0 R /B 4 0 R >> /XObject << ${images.join(' ')} >>`;
      return add(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${number(width)} ${number(height)}] /Resources << ${resources} >> /Contents ${content} 0 R >>`);
    });
    objects[1] = `<< /Type /Pages /Count ${children.length} /Kids [${children.map(child => child + ' 0 R').join(' ')}] >>`;
    const chunks = ['%PDF-1.4\n'];
    const offsets = [];
    let offset = chunks[0].length;
    for (const [index, object] of objects.entries()) {
      const chunk = `${index + 1} 0 obj\n${object}\nendobj\n`;
      offsets.push(offset);
      chunks.push(chunk);
      offset += chunk.length;
    }
    const entries = offsets.map(value => String(value).padStart(10, '0') + ' 00000 n \n').join('');
    chunks.push(`xref\n0 ${objects.length + 1}\n0000000000 65535 f \n${entries}trailer\n<< /Size ${objects.length + 1} /Root 1 0 R /Info ${info} 0 R >>\nstartxref\n${offset}\n%%EOF\n`);
    return new Blob(chunks, { type: 'application/pdf' });
  }

  return { newPage, measure, text: drawText, line, rect, series, toBlob };
}
