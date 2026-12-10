// v2.11: reading a CV or a LinkedIn profile from a file, in the browser, on this device only.
// Nothing is sent anywhere: the text goes into the prompt the person copies to their own AI.
// PDF through PDF.js (js/vendor/pdfjs, loaded only when a PDF is picked), Word (.docx) through the
// browser's own unzip, and plain text as it is.
import { docxXmlText, cleanDocText, DOC_MAX } from './rules.js';

export const DOC_ACCEPT = '.pdf,.docx,.txt,.md,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document,text/plain';

// One file out of a zip (a .docx is a zip), or null.
export async function unzipEntry(buffer, name) {
  const u8 = new Uint8Array(buffer);
  const dv = new DataView(u8.buffer, u8.byteOffset, u8.byteLength);
  let eocd = -1;
  for (let i = u8.length - 22; i >= Math.max(0, u8.length - 65557); i--) {
    if (dv.getUint32(i, true) === 0x06054b50) { eocd = i; break; }
  }
  if (eocd < 0) return null;
  const count = dv.getUint16(eocd + 10, true);
  let off = dv.getUint32(eocd + 16, true);
  const dec = new TextDecoder();
  for (let n = 0; n < count && off + 46 <= u8.length; n++) {
    if (dv.getUint32(off, true) !== 0x02014b50) return null;
    const method = dv.getUint16(off + 10, true);
    const size = dv.getUint32(off + 20, true);
    const nameLen = dv.getUint16(off + 28, true);
    const extraLen = dv.getUint16(off + 30, true);
    const noteLen = dv.getUint16(off + 32, true);
    const local = dv.getUint32(off + 42, true);
    if (dec.decode(u8.subarray(off + 46, off + 46 + nameLen)) === name) {
      const start = local + 30 + dv.getUint16(local + 26, true) + dv.getUint16(local + 28, true);
      const data = u8.subarray(start, start + size);
      if (method === 0) return dec.decode(data);
      if (method === 8) return new Response(new Blob([data]).stream().pipeThrough(new DecompressionStream('deflate-raw'))).text();
      return null;
    }
    off += 46 + nameLen + extraLen + noteLen;
  }
  return null;
}

const MAX_PAGES = 20;
const TEXT_EXT = ['txt', 'md', 'text', 'markdown'];

async function pdfText(file) {
  const pdfjs = await import('./vendor/pdfjs/pdf.min.mjs');
  pdfjs.GlobalWorkerOptions.workerSrc = new URL('./vendor/pdfjs/pdf.worker.min.mjs', import.meta.url).href;
  const doc = await pdfjs.getDocument({ data: new Uint8Array(await file.arrayBuffer()), isEvalSupported: false }).promise;
  const pages = [];
  try {
    for (let i = 1; i <= Math.min(doc.numPages, MAX_PAGES); i++) {
      const page = await doc.getPage(i);
      const content = await page.getTextContent();
      pages.push(content.items.map((it) => `${it.str || ''}${it.hasEOL ? '\n' : ' '}`).join(''));
    }
    return { text: pages.join('\n\n'), pages: Math.min(doc.numPages, MAX_PAGES), more: doc.numPages > MAX_PAGES };
  } finally {
    doc.destroy(); // its worker is not kept running
  }
}

// { ok, name, text, words, pages, cut } or { ok: false, message }. Messages are plain and kind.
// A text file is read as UTF-8; one saved as UTF-16 (it starts with a mark) or in the old Windows
// encoding (accents come out unreadable) is read again that way.
async function textOf(file) {
  const bytes = new Uint8Array(await file.arrayBuffer());
  if (bytes[0] === 0xFF && bytes[1] === 0xFE) return new TextDecoder('utf-16le').decode(bytes);
  if (bytes[0] === 0xFE && bytes[1] === 0xFF) return new TextDecoder('utf-16be').decode(bytes);
  const utf8 = new TextDecoder('utf-8').decode(bytes);
  if (!/\uFFFD/.test(utf8)) return utf8;
  try { return new TextDecoder('windows-1252').decode(bytes); } catch (e) { return utf8; }
}

export async function readDoc(file) {
  if (!file) return { ok: false, message: 'Pick a file first.' };
  const name = String(file.name || 'file');
  const ext = (name.match(/\.([a-z0-9]+)$/i) || [])[1]?.toLowerCase() || '';
  if (file.size > 15 * 1024 * 1024) return { ok: false, message: 'This file is very large. Save your CV as a smaller PDF, or attach it in your AI chat instead.' };
  let raw = '';
  let pages = null;
  let more = false;
  try {
    if (ext === 'pdf' || file.type === 'application/pdf') {
      ({ text: raw, pages, more } = await pdfText(file));
    } else if (ext === 'docx') {
      const xml = await unzipEntry(await file.arrayBuffer(), 'word/document.xml');
      if (!xml) return { ok: false, message: 'This Word file could not be opened. Save it as PDF and try again.' };
      raw = docxXmlText(xml);
    } else if (ext === 'doc' || ext === 'pages' || ext === 'odt') {
      return { ok: false, message: 'This kind of file cannot be read here. Save it as PDF or Word (.docx) first.' };
    } else if (/^(image|video|audio)\//.test(file.type || '') || ['jpg', 'jpeg', 'png', 'heic', 'heif', 'webp', 'gif'].includes(ext)) {
      return { ok: false, message: 'A photo of a CV cannot be read here. Attach it in your AI chat instead, or use a PDF or Word file.' };
    } else if (TEXT_EXT.includes(ext) || /^text\//.test(file.type || '')) {
      raw = await textOf(file);
    } else {
      return { ok: false, message: 'This kind of file cannot be read here. Use a PDF, Word (.docx) or text file.' };
    }
    // Text that is really a binary file (many unreadable characters) is not sent to anyone.
    const odd = (raw.match(/[\uFFFD\u0000-\u0008\u000E-\u001F\u0080-\u009F]/g) || []).length;
    if (odd > 20 && odd > raw.length / 50) return { ok: false, message: 'This file could not be read as text. Use a PDF, Word (.docx) or text file.' };
  } catch (e) {
    if (e && /password/i.test(String(e.name || e.message))) return { ok: false, message: 'This PDF has a password. Save a copy without it, or attach it in your AI chat.' };
    return { ok: false, message: 'This file could not be read. Try a PDF or Word file, or attach it in your AI chat.' };
  }
  const clean = cleanDocText(raw, DOC_MAX);
  const { text } = clean;
  const cut = clean.cut || more;
  const words = text ? text.split(/\s+/).filter(Boolean).length : 0;
  if (words < 30) return { ok: false, message: 'No text could be read from this file. It may be a scan or a picture. Attach it in your AI chat instead, or paste the text.' };
  return { ok: true, name, text, words, pages, cut };
}
