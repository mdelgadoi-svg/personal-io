// v2.11: reading a CV from a file (js/docs.js), on the device only. A made-up CV in tests/fixtures/docs.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { unzipEntry, readDoc } from '../js/docs.js';
import { docxXmlText, cleanDocText, DOC_MAX } from '../js/rules.js';

const fixture = (f) => readFileSync(new URL(`fixtures/docs/${f}`, import.meta.url));
const asFile = (buf, name, type = '') => ({
  name, type, size: buf.length,
  arrayBuffer: async () => buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength),
  text: async () => buf.toString('utf8'),
});

test('a .docx is unzipped and read as plain text, in order, with no em dash', async () => {
  const xml = await unzipEntry(fixture('cv.docx'), 'word/document.xml');
  assert.ok(xml && xml.includes('<w:body>'));
  assert.equal(await unzipEntry(fixture('cv.docx'), 'word/missing.xml'), null);
  const text = docxXmlText(xml);
  assert.match(text, /Rosa Example\nOperations lead at Northwind Foods & Co\t2021 to now\n/);
  assert.match(text, /Trained 12 new drivers/);
  const clean = cleanDocText(text, DOC_MAX);
  assert.equal(clean.cut, false);
  assert.ok(!/[—―]/.test(clean.text), 'no em dash');
});

test('cleanDocText keeps the start of a long CV and says it was cut', () => {
  const long = Array.from({ length: 4000 }, (_, i) => `word${i}`).join(' ');
  const { text, cut } = cleanDocText(long, 1000);
  assert.equal(cut, true);
  assert.ok(text.length <= 1000);
  assert.ok(text.startsWith('word0 word1'));
  assert.deepEqual(cleanDocText('', 1000), { text: '', cut: false });
});

test('readDoc: Word and text are read; old formats, scans and huge files get a kind message', async () => {
  const docx = await readDoc(asFile(Buffer.concat([fixture('cv.docx')]), 'cv.docx'));
  assert.equal(docx.ok, false, 'the made-up CV is too short to count as a CV');
  assert.match(docx.message, /scan|picture/);
  const words = Array.from({ length: 60 }, (_, i) => `skill${i}`).join(' ');
  const txt = await readDoc(asFile(Buffer.from(`Rosa Example\n${words}`), 'cv.txt', 'text/plain'));
  assert.equal(txt.ok, true);
  assert.equal(txt.words, 62);
  assert.equal(txt.pages, null);
  const doc = await readDoc(asFile(Buffer.from('x'), 'cv.doc'));
  assert.match(doc.message, /PDF or Word \(\.docx\)/);
  const big = await readDoc({ ...asFile(Buffer.from('x'), 'cv.pdf'), size: 20 * 1024 * 1024 });
  assert.match(big.message, /very large/);
  const broken = await readDoc(asFile(Buffer.from('not a zip at all'), 'cv.docx'));
  assert.equal(broken.ok, false);
  assert.ok(!/[—―]/.test(broken.message + doc.message + big.message));
});

test('readDoc: a photo or a file that is not text is never read as a CV', async () => {
  const photo = await readDoc(asFile(Buffer.from([0xff, 0xd8, 0xff, 0xe0]), 'cv.jpg', 'image/jpeg'));
  assert.equal(photo.ok, false);
  assert.match(photo.message, /photo/i);
  const binary = Buffer.concat([Buffer.from('Rosa '), Buffer.alloc(400, 0), Buffer.from(' Example')]);
  const bin = await readDoc(asFile(binary, 'cv.txt', 'text/plain'));
  assert.equal(bin.ok, false);
  const other = await readDoc(asFile(Buffer.from('x'), 'cv.xlsx', 'application/vnd.ms-excel'));
  assert.equal(other.ok, false);
  assert.ok(!/[—―]/.test(photo.message + bin.message + other.message));
});

test('docxXmlText: a text box is read once, and a carriage return is a new line', () => {
  const xml = '<w:body><w:p><w:r><w:t>Lead</w:t><w:cr/><w:t>Second line</w:t></w:r></w:p>'
    + '<mc:AlternateContent><mc:Choice><w:p><w:r><w:t>In a box</w:t></w:r></w:p></mc:Choice>'
    + '<mc:Fallback><w:p><w:r><w:t>In a box</w:t></w:r></w:p></mc:Fallback></mc:AlternateContent></w:body>';
  const text = docxXmlText(xml);
  assert.equal(text.match(/In a box/g).length, 1);
  assert.match(text, /Lead\nSecond line/);
});

test('readDoc: a Spanish text CV in the old Windows encoding or in UTF-16 is read with its accents', async () => {
  const body = `Rosa Ejemplo, jefa de operaciones en Lima. ${Array.from({ length: 40 }, () => 'Gestión logística, años de práctica, diseño').join('. ')}.`;
  const latin = Buffer.from(body, 'latin1');
  const a = await readDoc(asFile(latin, 'cv.txt', 'text/plain'));
  assert.equal(a.ok, true, a.message);
  assert.match(a.text, /Gestión logística, años/);
  const utf16 = Buffer.concat([Buffer.from([0xff, 0xfe]), Buffer.from(body, 'utf16le')]);
  const b = await readDoc(asFile(utf16, 'cv.txt', 'text/plain'));
  assert.equal(b.ok, true, b.message);
  assert.match(b.text, /diseño/);
});
