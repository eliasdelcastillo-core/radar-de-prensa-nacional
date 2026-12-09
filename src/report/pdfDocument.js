// El formato oficio usado en Bolivia mide 216 × 330 mm.
export const oficio = { width: 216 * 72 / 25.4, height: 330 * 72 / 25.4 };

const windows1252 = '€\0‚ƒ„…†‡ˆ‰Š‹Œ\0Ž\0\0‘’“”•–—˜™š›œ\0žŸ';
const number = value => Number(value.toFixed(3));
const hexByte = value => value.toString(16).padStart(2, '0');
const family = 'Radar Times New Roman';
let fontLoad;

export function loadReportFonts() {
  fontLoad ??= Promise.all([
    new FontFace(family, 'local("Times New Roman"), local("TimesNewRomanPSMT")', { weight: '400' }),
    new FontFace(family, 'local("Times New Roman Bold"), local("TimesNewRomanPS-BoldMT")', { weight: '700' }),
  ].map(face => face.load())).then(faces => {
    for (const face of faces) document.fonts.add(face);
  }).catch(() => {
    fontLoad = undefined;
    const error = new Error('Para descargar el PDF, Times New Roman debe estar disponible en este dispositivo.');
    error.name = 'ReportFontError';
    throw error;
  });
  return fontLoad;
}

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
  return `${bold ? 'bold ' : ''}${size}px "${family}"`;
}

function encodeMask(pixels, width, height) {
  const stride = Math.ceil(width / 8);
  const packed = new Uint8Array(stride * height);
  for (let row = 0; row < height; row++) {
    for (let col = 0; col < width; col++) {
      if (pixels[(row * width + col) * 4 + 3] >= 128) packed[row * stride + (col >> 3)] |= 128 >> (col % 8);
    }
  }
  function run(start) {
    let end = start + 1;
    while (end < packed.length && end - start < 128 && packed[end] === packed[start]) end++;
    return end - start;
  }
  let hex = '';
  for (let start = 0; start < packed.length;) {
    const count = run(start);
    if (count >= 3) {
      hex += hexByte(257 - count) + hexByte(packed[start]);
      start += count;
    } else {
      let end = start + 1;
      while (end < packed.length && end - start < 128 && run(end) < 3) end++;
      hex += hexByte(end - start - 1);
      for (; start < end; start++) hex += hexByte(packed[start]);
    }
  }
  return hex + '80>';
}

export function createPdf() {
  const { width, height } = oficio;
  const pages = [];
  const masks = new Map();
  const measuring = document.createElement('canvas').getContext('2d');
  const prepared = value => String(value).normalize('NFC').replace(/[‐‑‒–—−]/g, '-').replace(/\s/g, ' ');
  const vertical = top => number(height - top);
  let page;

  function measure(value, size, bold = false) {
    measuring.font = font(size, bold);
    return measuring.measureText(prepared(value)).width;
  }

  function newPage() {
    page = { commands: [], images: new Set() };
    pages.push(page);
  }

  function drawText(value, x, baseline, { size = 10, bold = false, ink = '#18283e', align = 'left' } = {}) {
    const text = prepared(value);
    if (!text.trim()) return;
    const textWidth = measure(text, size, bold);
    const left = number(x - (align === 'right' ? textWidth : align === 'center' ? textWidth / 2 : 0));
    const key = JSON.stringify([text, size, bold]);
    const zoom = 6;
    const inset = 2;
    const maskBaseline = size + inset;
    let mask = masks.get(key);
    if (!mask) {
      // La máscara conserva la apariencia de la fuente local al abrir el PDF en otro equipo.
      const canvas = document.createElement('canvas');
      canvas.width = Math.ceil((textWidth + 2 * inset) * zoom);
      canvas.height = Math.ceil((size * 1.45 + inset) * zoom);
      const ctx = canvas.getContext('2d', { willReadFrequently: true });
      ctx.scale(zoom, zoom);
      ctx.font = font(size, bold);
      ctx.fillText(text, inset, maskBaseline);
      const { width, height } = canvas;
      mask = { name: 'Image' + (masks.size + 1), hex: encodeMask(ctx.getImageData(0, 0, width, height).data, width, height), width, height };
      masks.set(key, mask);
    }
    page.images.add(mask);
    const targetHeight = mask.height / zoom;
    page.commands.push(`q ${color(ink)} rg ${number(mask.width / zoom)} 0 0 ${number(targetHeight)} ${number(left - inset)} ${vertical(baseline - maskBaseline + targetHeight)} cm /${mask.name} Do Q`);

    const encoded = pdfText(text);
    if (encoded === null) {
      let actualText = 'feff';
      for (let index = 0; index < text.length; index++) actualText += text.charCodeAt(index).toString(16).padStart(4, '0');
      page.commands.push(`/Span << /ActualText <${actualText}> >> BDC`);
    }
    page.commands.push(`BT /${bold ? 'B' : 'R'} ${size} Tf 3 Tr 1 0 0 1 ${left} ${vertical(baseline)} Tm <${encoded ?? '20'}> Tj ET`);
    if (encoded === null) page.commands.push('EMC');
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
    add('<< /Type /Font /Subtype /Type1 /BaseFont /TimesNewRomanPSMT /Encoding /WinAnsiEncoding >>');
    add('<< /Type /Font /Subtype /Type1 /BaseFont /TimesNewRomanPS-BoldMT /Encoding /WinAnsiEncoding >>');
    const info = add('<< /Title (Reporte - Radar de Prensa Nacional) /Creator (Radar de Prensa Nacional) >>');
    const imageObjects = new Map();
    const children = pages.map((current, index) => {
      page = current;
      footer(index + 1, pages.length);
      const images = [...current.images].map(({ name, hex, width, height }) => {
        if (!imageObjects.has(name)) {
          imageObjects.set(name, add(stream(hex, `/Type /XObject /Subtype /Image /ImageMask true /Decode [1 0] /Filter [/ASCIIHexDecode /RunLengthDecode] /Width ${width} /Height ${height} /BitsPerComponent 1`)));
        }
        return `/${name} ${imageObjects.get(name)} 0 R`;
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
