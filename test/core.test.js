const test = require('node:test');
const assert = require('node:assert');
const C = require('../src/core.js');

const now = new Date(2026, 10, 28, 15, 0, 0).getTime();
const DAY = 86400000;

test('learning steps and previews', () => {
  const c = C.newCard('d', 'q', 'a', now);
  assert.equal(C.preview(c, 1, now), '1m');
  assert.equal(C.preview(c, 2, now), '6m');
  assert.equal(C.preview(c, 3, now), '10m');
  assert.equal(C.preview(c, 4, now), '4d');
});

test('graduation, intervals and lapses', () => {
  let c = C.newCard('d', 'q', 'a', now);
  c = C.answer(c, 3, now);
  assert.equal(c.state, 'learning');
  assert.equal(c.step, 1);
  c = C.answer(c, 3, now);
  assert.equal(c.state, 'review');
  assert.equal(c.interval, 1);
  assert.equal(c.due, C.addDays(C.startOfDay(now), 1));
  c = C.answer(c, 3, now);
  assert.equal(c.interval, 3);
  c = C.answer(c, 3, now);
  assert.equal(c.interval, 8);
  c = C.answer(c, 1, now);
  assert.equal(c.state, 'relearning');
  assert.equal(c.lapses, 1);
  assert.ok(Math.abs(c.ease - 2.3) < 1e-9);
  c = C.answer(c, 3, now);
  assert.equal(c.state, 'review');
  assert.equal(c.interval, 1);
});

test('queue order and daily limits', () => {
  const lib = { decks: [{ id: 'd', name: 'D', newPerDay: 2, reviewsPerDay: 1 }], cards: [], logs: [] };
  const n1 = C.newCard('d', 'n1', '', now - 3000);
  const n2 = C.newCard('d', 'n2', '', now - 2000);
  const n3 = C.newCard('d', 'n3', '', now - 1000);
  const r1 = { ...C.newCard('d', 'r1', '', now), state: 'review', interval: 3, due: now - DAY };
  const r2 = { ...C.newCard('d', 'r2', '', now), state: 'review', interval: 3, due: now - 2 * DAY };
  lib.cards.push(n1, n2, n3, r1, r2);
  assert.deepEqual(C.counts(lib, 'd', now), { new: 2, learning: 0, review: 1 });
  assert.equal(C.nextCard(lib, 'd', now).front, 'r2'); // most overdue review first
  lib.logs.push({ deckId: 'd', date: now, stateBefore: 'review', rating: 3 });
  assert.equal(C.nextCard(lib, 'd', now).front, 'n1'); // review limit reached → oldest new
  const learning = { ...n1, state: 'learning', due: now - 1 };
  lib.cards[0] = learning;
  assert.equal(C.nextCard(lib, 'd', now).id, learning.id); // due learning card first
});

test('parsing TSV/CSV and Anki HTML', () => {
  const rows = C.parseDelimited('#separator:tab\nfoo\tbar\n"a, b"\t"multi\nline"\n');
  assert.equal(rows.length, 2);
  assert.equal(rows[1][1], 'multi\nline');
  const csv = C.parseDelimited('hello,"wo""rld"\r\nx,y');
  assert.deepEqual(csv, [['hello', 'wo"rld'], ['x', 'y']]);
  assert.equal(C.cleanHTML('a<br>b &amp; <b>c</b>'), 'a\nb & **c**');
  assert.equal(C.cleanHTML('dose under 5 mg <span style="x">ok</span>'), 'dose under 5 mg ok');
});

test('markdown rendering is safe', () => {
  assert.equal(C.renderMarkdown('**b** *i* `c`'), '<strong>b</strong> <em>i</em> <code>c</code>');
  assert.equal(C.renderMarkdown('<img src=x onerror=alert(1)>'), '&lt;img src=x onerror=alert(1)&gt;');
  assert.equal(C.renderMarkdown('HLA-B\\*1502'), 'HLA-B*1502');
  assert.ok(C.renderMarkdown('[x](javascript:alert(1))').indexOf('<a') === -1);
  assert.equal(C.renderMarkdown('a\nb'), 'a<br>b');
});

test('export round-trips through import', () => {
  const lib = { decks: [{ id: 'd' }], cards: [C.newCard('d', 'Front **x**\nline 2', 'Back', now)], logs: [] };
  const rows = C.cardsFromText(C.exportDeckText(lib, 'd'));
  assert.deepEqual(rows, [['Front **x**\nline 2', 'Back']]);
});
