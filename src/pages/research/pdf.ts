/**
 * Writes a PDF. Each page is a picture of the page as drawn by the browser, with the words laid
 * invisibly on top so that they can be searched and copied, and real links.
 */
export interface Word { text: string; x: number; y: number; h: number; /** Stretch in percent, so the hidden word is as wide as the drawn one. */ stretch: number }
export interface PdfPage { w: number; h: number; jpeg: Uint8Array; pxW: number; pxH: number; words: Word[]; links: { x: number; y: number; w: number; h: number; url: string }[] }

// Windows-1252, which the PDF's built-in font uses, differs from Unicode only here.
const EXTRA = new Map([...'€‚ƒ„…†‡ˆ‰Š‹ŒŽ‘’“”•–—˜™š›œžŸ'].map((c, i) => [c, [0x80, 0x82, 0x83, 0x84, 0x85, 0x86, 0x87, 0x88, 0x89, 0x8a, 0x8b, 0x8c, 0x8e, 0x91, 0x92, 0x93, 0x94, 0x95, 0x96, 0x97, 0x98, 0x99, 0x9a, 0x9b, 0x9c, 0x9e, 0x9f][i]]));
const hex = (bytes: number[]) => `<${bytes.map(b => b.toString(16).padStart(2, '0')).join('')}>`;
/** Letters the font does not have are left out of the hidden text. They still show on the page. */
export const ansi = (s: string) => [...s].flatMap(c => {
  const n = c.codePointAt(0)!;
  return EXTRA.has(c) ? [EXTRA.get(c)!] : (n >= 32 && n < 127) || (n >= 160 && n < 256) ? [n] : [];
});
const utf16 = (s: string) => hex([0xfe, 0xff, ...[...Array(s.length).keys()].flatMap(i => { const c = s.charCodeAt(i); return [c >> 8, c & 255]; })]);
const n = (x: number) => String(+x.toFixed(2));

/** Sizes come in CSS pixels, 96 to the inch. */
export const writePdf = (title: string, pages: PdfPage[]): Blob => {
  const K = 0.75;
  const enc = new TextEncoder();
  const parts: Uint8Array[] = [];
  const at: number[] = [];
  let pos = 0;
  const push = (d: string | Uint8Array) => { const b = typeof d === 'string' ? enc.encode(d) : d; parts.push(b); pos += b.length; };
  const obj = (id: number, head: string, data?: Uint8Array) => {
    at[id] = pos;
    push(`${id} 0 obj\n${head}\n`);
    if (data) { push('stream\n'); push(data); push('\nendstream\n'); }
    push('endobj\n');
  };
  push('%PDF-1.5\n');
  push(new Uint8Array([37, 200, 201, 202, 203, 10]));
  const id = (i: number) => 5 + i * 3;
  obj(1, '<< /Type /Catalog /Pages 2 0 R >>');
  obj(2, `<< /Type /Pages /Count ${pages.length} /Kids [${pages.map((_, i) => `${id(i)} 0 R`).join(' ')}] >>`);
  obj(3, '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>');
  obj(4, `<< /Title ${utf16(title)} /Producer (Life Dashboard) >>`);
  pages.forEach((p, i) => {
    // PDF readers stop at 14400 points a side, so a huge canvas is scaled down to fit.
    const k = Math.min(K, 14000 / p.w, 14000 / p.h);
    const w = p.w * k, h = p.h * k;
    const links = p.links.map(l => `<< /Type /Annot /Subtype /Link /Border [0 0 0] /Rect [${n(l.x * k)} ${n(h - (l.y + l.h) * k)} ${n((l.x + l.w) * k)} ${n(h - l.y * k)}] /A << /S /URI /URI ${hex([...enc.encode(l.url)])} >> >>`);
    obj(id(i), `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${n(w)} ${n(h)}] /Resources << /XObject << /P ${id(i) + 2} 0 R >> /Font << /F 3 0 R >> >> /Contents ${id(i) + 1} 0 R /Annots [${links.join(' ')}] >>`);
    const words = p.words.flatMap(t => {
      const bytes = ansi(t.text);
      return bytes.length ? [`/F ${n(t.h * k)} Tf ${n(t.stretch)} Tz 1 0 0 1 ${n(t.x * k)} ${n(h - (t.y + t.h * 0.8) * k)} Tm ${hex(bytes)} Tj`] : [];
    });
    const content = enc.encode(`q ${n(w)} 0 0 ${n(h)} 0 0 cm /P Do Q\nBT 3 Tr\n${words.join('\n')}\nET`);
    obj(id(i) + 1, `<< /Length ${content.length} >>`, content);
    obj(id(i) + 2, `<< /Type /XObject /Subtype /Image /Width ${p.pxW} /Height ${p.pxH} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${p.jpeg.length} >>`, p.jpeg);
  });
  const start = pos, count = 5 + pages.length * 3;
  push(`xref\n0 ${count}\n0000000000 65535 f \n${Array.from({ length: count - 1 }, (_, i) => `${String(at[i + 1]).padStart(10, '0')} 00000 n \n`).join('')}`);
  push(`trailer\n<< /Size ${count} /Root 1 0 R /Info 4 0 R >>\nstartxref\n${start}\n%%EOF\n`);
  return new Blob(parts as BlobPart[], { type: 'application/pdf' });
};
