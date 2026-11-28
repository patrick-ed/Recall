/* Recall core: scheduler, queue logic, parsing and rendering helpers.
 * Shared by the renderer (window.RecallCore) and Node tests (module.exports). */
(function (root) {
  'use strict';

  const MIN = 60 * 1000;
  const LEARNING_STEPS = [1, 10]; // minutes
  const RELEARNING_STEPS = [10]; // minutes
  const GRADUATING_INTERVAL = 1; // days
  const EASY_INTERVAL = 4; // days
  const MIN_EASE = 1.3;
  const MAX_INTERVAL = 36500;
  const EASY_BONUS = 1.3;
  const HARD_FACTOR = 1.2;
  const LEARN_AHEAD = 20 * MIN;

  const RATINGS = [
    { value: 1, title: 'Again', key: 'again' },
    { value: 2, title: 'Hard', key: 'hard' },
    { value: 3, title: 'Good', key: 'good' },
    { value: 4, title: 'Easy', key: 'easy' },
  ];

  const uuid = () => crypto.randomUUID();

  function startOfDay(t) {
    const d = new Date(t);
    d.setHours(0, 0, 0, 0);
    return d.getTime();
  }

  function addDays(t, n) {
    const d = new Date(t);
    d.setDate(d.getDate() + n);
    return d.getTime();
  }

  const reviewDue = (days, now) => addDays(startOfDay(now), Math.round(days));
  const clampInterval = (d) => Math.min(MAX_INTERVAL, Math.max(1, Math.round(d)));

  function graduate(c, interval, now) {
    c.state = 'review';
    c.step = 0;
    c.interval = clampInterval(interval);
    c.due = reviewDue(c.interval, now);
  }

  function newCard(deckId, front, back, created = Date.now()) {
    return {
      id: uuid(), deckId, front, back, created, modified: created,
      state: 'new', due: created, interval: 0, ease: 2.5, step: 0,
      reps: 0, lapses: 0, suspended: false,
    };
  }

  /** Anki-style SM-2 with learning / relearning steps. Returns a new card object. */
  function answer(orig, rating, now = Date.now()) {
    const c = { ...orig };
    c.reps += 1;
    switch (orig.state) {
      case 'new':
      case 'learning': {
        if (orig.state === 'new') c.step = 0;
        c.state = 'learning';
        const s = LEARNING_STEPS;
        if (rating === 1) {
          c.step = 0;
          c.due = now + s[0] * MIN;
        } else if (rating === 2) {
          const mins = c.step === 0 && s.length > 1 ? (s[0] + s[1]) / 2 : s[Math.min(c.step, s.length - 1)];
          c.due = now + mins * MIN;
        } else if (rating === 3) {
          c.step += 1;
          if (c.step >= s.length) graduate(c, GRADUATING_INTERVAL, now);
          else c.due = now + s[c.step] * MIN;
        } else {
          graduate(c, EASY_INTERVAL, now);
        }
        break;
      }
      case 'review': {
        const ivl = Math.max(1, c.interval);
        if (rating === 1) {
          c.lapses += 1;
          c.ease = Math.max(MIN_EASE, c.ease - 0.2);
          c.interval = 1;
          c.state = 'relearning';
          c.step = 0;
          c.due = now + RELEARNING_STEPS[0] * MIN;
        } else if (rating === 2) {
          c.ease = Math.max(MIN_EASE, c.ease - 0.15);
          c.interval = clampInterval(Math.max(ivl + 1, ivl * HARD_FACTOR));
          c.due = reviewDue(c.interval, now);
        } else if (rating === 3) {
          c.interval = clampInterval(Math.max(ivl + 1, ivl * c.ease));
          c.due = reviewDue(c.interval, now);
        } else {
          c.interval = clampInterval(Math.max(ivl + 1, ivl * c.ease * EASY_BONUS));
          c.ease += 0.15;
          c.due = reviewDue(c.interval, now);
        }
        break;
      }
      case 'relearning': {
        const s = RELEARNING_STEPS;
        if (rating === 1) {
          c.step = 0;
          c.due = now + s[0] * MIN;
        } else if (rating === 2) {
          c.due = now + s[Math.min(c.step, s.length - 1)] * MIN;
        } else if (rating === 3) {
          c.step += 1;
          if (c.step >= s.length) graduate(c, c.interval, now);
          else c.due = now + s[c.step] * MIN;
        } else {
          graduate(c, c.interval + 1, now);
        }
        break;
      }
    }
    c.modified = now;
    return c;
  }

  function describeDays(d) {
    if (d < 1) return '<1d';
    if (d < 30) return `${Math.round(d)}d`;
    if (d < 365) return `${(d / 30).toFixed(1)}mo`;
    return `${(d / 365).toFixed(1)}y`;
  }

  function describeMs(ms) {
    const m = ms / MIN;
    if (m < 1) return '<1m';
    if (m < 60) return `${Math.round(m)}m`;
    const h = m / 60;
    if (h < 24) return `${Math.round(h)}h`;
    return describeDays(h / 24);
  }

  /** Label shown above an answer button, e.g. "10m", "4d". */
  function preview(card, rating, now = Date.now()) {
    const next = answer(card, rating, now);
    return next.state === 'review' ? describeDays(next.interval) : describeMs(next.due - now);
  }

  // ---------- Queues ----------

  function doneToday(lib, deckId, now) {
    const start = startOfDay(now);
    let n = 0, r = 0;
    for (let i = lib.logs.length - 1; i >= 0; i--) {
      const l = lib.logs[i];
      if (l.date < start) break;
      if (l.deckId !== deckId) continue;
      if (l.stateBefore === 'new') n++;
      else if (l.stateBefore === 'review') r++;
    }
    return { n, r };
  }

  function counts(lib, deckId, now = Date.now()) {
    const deck = lib.decks.find((d) => d.id === deckId);
    const out = { new: 0, learning: 0, review: 0 };
    if (!deck) return out;
    const done = doneToday(lib, deckId, now);
    const ahead = now + LEARN_AHEAD;
    let newAvail = 0, reviewDueCount = 0;
    for (const c of lib.cards) {
      if (c.deckId !== deckId || c.suspended) continue;
      if (c.state === 'new') newAvail++;
      else if (c.state === 'review') { if (c.due <= now) reviewDueCount++; }
      else if (c.due <= ahead) out.learning++;
    }
    out.new = Math.max(0, Math.min(newAvail, deck.newPerDay - done.n));
    out.review = Math.max(0, Math.min(reviewDueCount, deck.reviewsPerDay - done.r));
    return out;
  }

  const minBy = (arr, key) => arr.reduce((best, x) => (best === null || key(x) < key(best) ? x : best), null);

  /** Due learning cards, then reviews, then new cards, then learning cards within the learn-ahead window. */
  function nextCard(lib, deckId, now = Date.now()) {
    const deck = lib.decks.find((d) => d.id === deckId);
    if (!deck) return null;
    const done = doneToday(lib, deckId, now);
    const pool = lib.cards.filter((c) => c.deckId === deckId && !c.suspended);
    const learning = minBy(pool.filter((c) => c.state === 'learning' || c.state === 'relearning'), (c) => c.due);
    if (learning && learning.due <= now) return learning;
    if (done.r < deck.reviewsPerDay) {
      const r = minBy(pool.filter((c) => c.state === 'review' && c.due <= now), (c) => c.due);
      if (r) return r;
    }
    if (done.n < deck.newPerDay) {
      const n = minBy(pool.filter((c) => c.state === 'new'), (c) => c.created);
      if (n) return n;
    }
    if (learning && learning.due <= now + LEARN_AHEAD) return learning;
    return null;
  }

  function nextLearningDue(lib, deckId) {
    let best = null;
    for (const c of lib.cards) {
      if (c.deckId === deckId && !c.suspended && (c.state === 'learning' || c.state === 'relearning')) {
        if (best === null || c.due < best) best = c.due;
      }
    }
    return best;
  }

  // ---------- Import / export ----------

  /** Tab- or comma-separated text with RFC 4180 quoting. */
  function parseDelimited(text) {
    const delim = text.includes('\t') ? '\t' : ',';
    const rows = [];
    let row = [], field = '', inQuotes = false;
    for (let i = 0; i < text.length; i++) {
      const ch = text[i];
      if (inQuotes) {
        if (ch === '"') {
          if (text[i + 1] === '"') { field += '"'; i++; } else inQuotes = false;
        } else field += ch;
      } else if (ch === '"' && field === '') {
        inQuotes = true;
      } else if (ch === delim) {
        row.push(field); field = '';
      } else if (ch === '\n' || ch === '\r') {
        if (ch === '\r' && text[i + 1] === '\n') i++;
        row.push(field); rows.push(row); row = []; field = '';
      } else field += ch;
    }
    if (field !== '' || row.length) { row.push(field); rows.push(row); }
    // Drop Anki header lines such as "#separator:tab".
    return rows.filter((r) => !(r.length === 1 && r[0].startsWith('#')));
  }

  /** Converts light HTML (as in Anki exports) to Markdown-ish plain text. */
  function cleanHTML(s) {
    let t = s.replace(/<br\s*\/?>/gi, '\n').replace(/<\/div>\s*<div>/gi, '\n').replace(/<div>/gi, '\n');
    t = t.replace(/<\/?(b|strong)>/gi, '**').replace(/<\/?(i|em)>/gi, '*');
    t = t.replace(/<[a-z\/][^>]*>/gi, '');
    const ent = { '&nbsp;': ' ', '&lt;': '<', '&gt;': '>', '&quot;': '"', '&#39;': "'", '&amp;': '&' };
    t = t.replace(/&nbsp;|&lt;|&gt;|&quot;|&#39;|&amp;/g, (m) => ent[m]);
    return t.trim();
  }

  function cardsFromText(text) {
    return parseDelimited(text)
      .filter((r) => r.length >= 2)
      .map((r) => [cleanHTML(r[0]), cleanHTML(r[1])])
      .filter((r) => r[0] !== '');
  }

  function exportDeckText(lib, deckId) {
    const esc = (s) => s.replace(/\t/g, ' ').replace(/\n/g, '<br>');
    const lines = ['#separator:tab', '#html:true'];
    lib.cards
      .filter((c) => c.deckId === deckId)
      .sort((a, b) => a.created - b.created)
      .forEach((c) => lines.push(esc(c.front) + '\t' + esc(c.back)));
    return lines.join('\n') + '\n';
  }

  // ---------- Rendering ----------

  const HTML_ESC = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
  const escapeHTML = (s) => String(s).replace(/[&<>"']/g, (ch) => HTML_ESC[ch]);

  /** Safe inline Markdown: **bold**, *italic*, `code`, [text](https://link), line breaks. */
  function renderMarkdown(text) {
    let s = escapeHTML(text);
    const codes = [];
    s = s.replace(/`([^`\n]+)`/g, (_, c) => { codes.push(c); return `\u0000${codes.length - 1}\u0000`; });
    s = s.replace(/\\\*/g, '\u0001');
    s = s.replace(/\[([^\]\n]+)\]\((https?:\/\/[^)\s]+)\)/g, '<a href="$2" target="_blank" rel="noopener">$1</a>');
    s = s.replace(/\*\*([^*\n]+?)\*\*/g, '<strong>$1</strong>');
    s = s.replace(/\*([^*\n]+?)\*/g, '<em>$1</em>');
    s = s.replace(/\u0001/g, '*');
    s = s.replace(/\u0000(\d+)\u0000/g, (_, i) => `<code>${codes[+i]}</code>`);
    return s.replace(/\n/g, '<br>');
  }

  const api = {
    RATINGS, LEARN_AHEAD, uuid, startOfDay, addDays, newCard, answer, preview,
    describeDays, describeMs, counts, nextCard, nextLearningDue,
    parseDelimited, cleanHTML, cardsFromText, exportDeckText, escapeHTML, renderMarkdown,
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.RecallCore = api;
})(typeof window !== 'undefined' ? window : globalThis);
