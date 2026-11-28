/* Recall renderer: UI state, views, keyboard handling. */
(function () {
  'use strict';
  const C = window.RecallCore;
  const api = window.api;
  const esc = C.escapeHTML;
  const md = C.renderMarkdown;
  const MOD = api.platform === 'darwin' ? '⌘' : 'Ctrl+';

  const S = {
    lib: null,
    view: { type: 'empty' },
    studying: null, // deck id
    currentId: null,
    showAnswer: false,
    shownAt: 0,
    undo: [],
    browse: { search: '', deck: '', sort: 'created', dir: -1, selected: new Set(), anchor: null, rows: [] },
    statsDeck: '',
  };

  // ---------- Data helpers ----------

  const $ = (sel, el = document) => el.querySelector(sel);
  const deck = (id) => S.lib.decks.find((d) => d.id === id);
  const card = (id) => S.lib.cards.find((c) => c.id === id);
  const cardsIn = (id) => S.lib.cards.filter((c) => c.deckId === id);
  const deckName = (id) => (deck(id) ? deck(id).name : '—');
  const sortedDecks = () => [...S.lib.decks].sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }));
  const selectedDeckId = () => (S.view.type === 'deck' && deck(S.view.id) ? S.view.id : null);
  const plural = (n, w) => `${n} ${w}${n === 1 ? '' : 's'}`;

  let saveTimer = null;
  function persist() {
    clearTimeout(saveTimer);
    saveTimer = setTimeout(() => api.save(JSON.stringify(S.lib)), 400);
  }
  window.addEventListener('beforeunload', () => {
    clearTimeout(saveTimer);
    api.saveSync(JSON.stringify(S.lib));
  });

  function toast(msg) {
    const t = $('#toast');
    t.textContent = msg;
    t.classList.add('show');
    clearTimeout(toast.timer);
    toast.timer = setTimeout(() => t.classList.remove('show'), 1800);
  }

  function addDeck(name) {
    const d = { id: C.uuid(), name: name.trim(), created: Date.now(), newPerDay: 20, reviewsPerDay: 200 };
    S.lib.decks.push(d);
    persist();
    return d;
  }

  function deleteDeck(id) {
    S.lib.decks = S.lib.decks.filter((d) => d.id !== id);
    S.lib.cards = S.lib.cards.filter((c) => c.deckId !== id);
    S.lib.logs = S.lib.logs.filter((l) => l.deckId !== id);
    S.undo = [];
    if (S.studying === id) S.studying = null;
    persist();
    const first = sortedDecks()[0];
    nav(first ? { type: 'deck', id: first.id } : { type: 'empty' });
  }

  function updateCard(id, patch) {
    const i = S.lib.cards.findIndex((c) => c.id === id);
    if (i < 0) return;
    S.lib.cards[i] = { ...S.lib.cards[i], ...patch, modified: Date.now() };
    persist();
  }

  function deleteCards(ids) {
    S.lib.cards = S.lib.cards.filter((c) => !ids.has(c.id));
    S.undo = S.undo.filter((u) => !ids.has(u.card.id));
    persist();
  }

  function toggleSuspend(ids) {
    const sel = S.lib.cards.filter((c) => ids.has(c.id));
    const suspend = !sel.every((c) => c.suspended);
    sel.forEach((c) => { c.suspended = suspend; });
    persist();
  }

  function resetCards(ids) {
    const now = Date.now();
    S.lib.cards.forEach((c) => {
      if (ids.has(c.id)) Object.assign(c, { state: 'new', due: now, interval: 0, ease: 2.5, step: 0, reps: 0, lapses: 0 });
    });
    persist();
  }

  // ---------- Navigation & rendering ----------

  function nav(view) {
    S.view = view;
    if (S.studying && !(view.type === 'deck' && view.id === S.studying)) S.studying = null;
    render();
  }

  function render() {
    renderSidebar();
    renderMain();
  }

  function countsHTML(c) {
    const n = (v, cls) => `<span class="${v > 0 ? cls : 'zero'}">${v}</span>`;
    return `<span class="counts">${n(c.new, 'c-new')}${n(c.learning, 'c-learn')}${n(c.review, 'c-due')}</span>`;
  }

  function renderSidebar() {
    const now = Date.now();
    const v = S.view;
    const decks = sortedDecks()
      .map((d) => `
        <div class="nav-item ${v.type === 'deck' && v.id === d.id ? 'active' : ''}" data-nav="deck" data-id="${d.id}" title="${esc(d.name)}">
          <span class="ico">▤</span><span class="name">${esc(d.name)}</span>${countsHTML(C.counts(S.lib, d.id, now))}
        </div>`)
      .join('');
    $('#sidebar').innerHTML = `
      <div class="side-title">Decks <button data-act="new-deck" title="New deck (${MOD}Shift+N)">+</button></div>
      ${decks || '<div class="hint" style="padding:6px 8px">No decks yet</div>'}
      <div class="side-title">Tools</div>
      <div class="nav-item ${v.type === 'browse' ? 'active' : ''}" data-nav="browse"><span class="ico">☰</span><span class="name">Browse</span></div>
      <div class="nav-item ${v.type === 'stats' ? 'active' : ''}" data-nav="stats"><span class="ico">▥</span><span class="name">Statistics</span></div>`;
  }

  function renderMain() {
    const main = $('#main');
    const v = S.view;
    if (v.type === 'deck' && deck(v.id)) {
      main.innerHTML = S.studying === v.id ? studyHTML() : overviewHTML(v.id);
    } else if (v.type === 'browse') {
      main.innerHTML = browseShellHTML();
      renderBrowseTable();
      renderBrowseEditor();
    } else if (v.type === 'stats') {
      main.innerHTML = statsHTML();
    } else {
      main.innerHTML = `
        <div class="center">
          <div class="big-icon">🗂️</div>
          <h2>${S.lib.decks.length ? 'Select a deck' : 'Create a deck to get started'}</h2>
          ${S.lib.decks.length ? '' : '<button class="primary" data-act="new-deck">New Deck…</button>'}
        </div>`;
    }
  }

  // ---------- Deck overview ----------

  function overviewHTML(id) {
    const d = deck(id);
    const c = C.counts(S.lib, id);
    const all = cardsIn(id);
    const canStudy = !!C.nextCard(S.lib, id);
    let action;
    if (canStudy) {
      action = `<button class="primary big" data-act="study">Study Now</button>`;
    } else if (!all.length) {
      action = `<div><p class="hint">This deck is empty.</p><button class="primary" data-act="add-card">Add Cards…</button></div>`;
    } else {
      const next = C.nextLearningDue(S.lib, id);
      action = `<div><div class="congrats">✓ Congratulations! You have finished this deck for now.</div>
        ${next ? `<p class="hint">Next learning card in ${C.describeMs(Math.max(0, next - Date.now()))}.</p>` : ''}</div>`;
    }
    const block = (lbl, val, cls) =>
      `<div class="count-block"><div class="num ${val > 0 ? cls : 'zero'}">${val}</div><div class="lbl">${lbl}</div></div>`;
    return `
      <div class="toolbar">
        <h2></h2>
        <button data-act="add-card" title="${MOD}N">＋ Add Card</button>
        <button data-act="import" title="${MOD}Shift+I">Import</button>
        <button data-act="export" title="${MOD}Shift+E">Export</button>
        <button data-act="deck-options">Options</button>
      </div>
      <div class="center">
        <h1 class="deck-title">${esc(d.name)}</h1>
        <div class="count-blocks">${block('New', c.new, 'c-new')}${block('Learning', c.learning, 'c-learn')}${block('To Review', c.review, 'c-due')}</div>
        ${action}
      </div>
      <div class="foot">${plural(all.length, 'card')} · ${all.filter((x) => x.state === 'new').length} unseen · ${all.filter((x) => x.suspended).length} suspended</div>`;
  }

  // ---------- Study ----------

  function startStudy(id) {
    S.studying = id;
    S.view = { type: 'deck', id };
    loadNext();
    render();
  }

  function stopStudy() {
    S.studying = null;
    render();
  }

  function loadNext() {
    const c = C.nextCard(S.lib, S.studying);
    S.currentId = c ? c.id : null;
    S.showAnswer = false;
    S.shownAt = Date.now();
  }

  function studyHTML() {
    const c = C.counts(S.lib, S.studying);
    const cur = S.currentId && card(S.currentId);
    const st = cur ? cur.state : null;
    const header = `
      <div class="toolbar">
        <button data-act="stop-study" title="Esc">‹ Decks</button>
        <div class="spacer"></div>
        <div class="study-counts">
          <span class="c-new ${st === 'new' ? 'cur' : ''}">${c.new}</span>
          <span class="c-learn ${st === 'learning' || st === 'relearning' ? 'cur' : ''}">${c.learning}</span>
          <span class="c-due ${st === 'review' ? 'cur' : ''}">${c.review}</span>
        </div>
        <div class="spacer"></div>
        <button data-act="undo" ${S.undo.length ? '' : 'disabled'} title="${MOD}Z">↶ Undo</button>
        <button data-act="edit-current" ${cur ? '' : 'disabled'} title="E">✎ Edit</button>
      </div>`;
    if (!cur) {
      const next = C.nextLearningDue(S.lib, S.studying);
      return `${header}
        <div class="center">
          <div class="big-icon">🎉</div>
          <h1 class="deck-title">Congratulations!</h1>
          <p class="hint">You have finished this deck for now.${next ? ` The next learning card will be ready in ${C.describeMs(Math.max(0, next - Date.now()))}.` : ''}</p>
          <button data-act="stop-study">Back to Deck</button>
        </div>`;
    }
    const now = Date.now();
    const bar = S.showAnswer
      ? C.RATINGS.map((r) => `
          <button class="rate ${r.key}" data-act="rate" data-r="${r.value}" title="${r.title} (${r.value})">
            <small>${C.preview(cur, r.value, now)}</small><b>${r.title}</b>
          </button>`).join('')
      : `<button class="primary big" data-act="reveal" title="Space">Show Answer</button>`;
    return `${header}
      <div class="card-area">
        <div class="card-front">${md(cur.front)}</div>
        ${S.showAnswer ? `<hr><div class="card-back">${md(cur.back)}</div>` : ''}
      </div>
      <div class="answer-bar">${bar}</div>`;
  }

  function reveal() {
    if (!S.currentId) return;
    S.showAnswer = true;
    renderMain();
  }

  function answer(rating) {
    const i = S.lib.cards.findIndex((c) => c.id === S.currentId);
    if (i < 0 || !S.showAnswer) return;
    const before = S.lib.cards[i];
    const now = Date.now();
    const after = C.answer(before, rating, now);
    const log = {
      id: C.uuid(), cardId: before.id, deckId: before.deckId, date: now, rating,
      stateBefore: before.state, interval: after.interval, timeTaken: Math.min(60, (now - S.shownAt) / 1000),
    };
    S.lib.cards[i] = after;
    S.lib.logs.push(log);
    S.undo.push({ card: before, logId: log.id });
    if (S.undo.length > 100) S.undo.shift();
    persist();
    loadNext();
    render();
  }

  function undoAnswer() {
    const u = S.undo.pop();
    if (!u) return;
    const i = S.lib.cards.findIndex((c) => c.id === u.card.id);
    if (i >= 0) S.lib.cards[i] = u.card;
    S.lib.logs = S.lib.logs.filter((l) => l.id !== u.logId);
    persist();
    if (S.studying && u.card.deckId === S.studying) {
      S.currentId = u.card.id;
      S.showAnswer = false;
      S.shownAt = Date.now();
    }
    render();
    toast('Answer undone');
  }

  // ---------- Modals ----------

  function openModal(html, onMount) {
    closeModal();
    const bd = document.createElement('div');
    bd.className = 'modal-backdrop';
    bd.innerHTML = `<div class="modal">${html}</div>`;
    document.body.appendChild(bd);
    bd.addEventListener('mousedown', (e) => { if (e.target === bd) closeModal(); });
    const m = $('.modal', bd);
    m.querySelectorAll('[data-close]').forEach((b) => b.addEventListener('click', closeModal));
    if (onMount) onMount(m);
    const first = m.querySelector('[autofocus]');
    if (first) first.focus();
    return m;
  }

  function closeModal() {
    const bd = $('.modal-backdrop');
    if (bd) bd.remove();
  }

  function confirmModal(title, message, okLabel) {
    return new Promise((resolve) => {
      openModal(`
        <h2>${esc(title)}</h2><p>${esc(message)}</p>
        <div class="actions"><div class="spacer"></div>
          <button data-close>Cancel</button><button class="primary" data-primary autofocus>${esc(okLabel)}</button></div>`,
      (m) => {
        $('[data-primary]', m).addEventListener('click', () => { closeModal(); resolve(true); });
        m.querySelectorAll('[data-close]').forEach((b) => b.addEventListener('click', () => resolve(false)));
      });
    });
  }

  const deckOptions = (selected) =>
    sortedDecks().map((d) => `<option value="${d.id}" ${d.id === selected ? 'selected' : ''}>${esc(d.name)}</option>`).join('');

  function newDeckModal() {
    openModal(`
      <h2>New Deck</h2>
      <form>
        <label class="field"><span>Name</span><input name="name" autofocus required></label>
        <div class="actions"><div class="spacer"></div>
          <button type="button" data-close>Cancel</button><button class="primary" data-primary>Create</button></div>
      </form>`,
    (m) => {
      $('form', m).addEventListener('submit', (e) => {
        e.preventDefault();
        const name = e.target.name.value.trim();
        if (!name) return;
        const d = addDeck(name);
        closeModal();
        nav({ type: 'deck', id: d.id });
      });
    });
  }

  function addCardModal() {
    if (!S.lib.decks.length) { newDeckModal(); return; }
    const initial = selectedDeckId() || (S.browse.deck || sortedDecks()[0].id);
    let added = 0;
    openModal(`
      <h2>Add Card</h2>
      <label class="field"><span>Deck</span><select name="deck">${deckOptions(initial)}</select></label>
      <label class="field"><span>Front</span><textarea name="front" autofocus></textarea></label>
      <label class="field"><span>Back</span><textarea name="back"></textarea></label>
      <label class="check"><input type="checkbox" name="rev"> Also add reversed card (back → front)</label>
      <div class="hint">Markdown: **bold**, *italic*, \`code\`, [link](https://…)</div>
      <div class="actions"><span class="ok"></span><div class="spacer"></div>
        <button data-close>Close</button><button class="primary" data-primary title="${MOD}Enter">Add</button></div>`,
    (m) => {
      const f = $('[name=front]', m), b = $('[name=back]', m);
      $('[data-primary]', m).addEventListener('click', () => {
        const front = f.value.trim(), back = b.value.trim();
        if (!front) { f.focus(); return; }
        const deckId = $('[name=deck]', m).value;
        const now = Date.now();
        S.lib.cards.push(C.newCard(deckId, front, back, now));
        added++;
        if ($('[name=rev]', m).checked) { S.lib.cards.push(C.newCard(deckId, back, front, now + 1)); added++; }
        persist();
        f.value = ''; b.value = '';
        f.focus();
        $('.ok', m).textContent = `✓ Added ${added}`;
        render();
      });
    });
  }

  function editCardModal(id, onSave) {
    const c = card(id);
    if (!c) return;
    openModal(`
      <h2>Edit Card</h2>
      <label class="field"><span>Deck</span><select name="deck">${deckOptions(c.deckId)}</select></label>
      <label class="field"><span>Front</span><textarea name="front" autofocus>${esc(c.front)}</textarea></label>
      <label class="field"><span>Back</span><textarea name="back">${esc(c.back)}</textarea></label>
      <div class="actions"><div class="spacer"></div>
        <button data-close>Cancel</button><button class="primary" data-primary title="${MOD}Enter">Save</button></div>`,
    (m) => {
      $('[data-primary]', m).addEventListener('click', () => {
        updateCard(id, { deckId: $('[name=deck]', m).value, front: $('[name=front]', m).value, back: $('[name=back]', m).value });
        closeModal();
        if (onSave) onSave();
        render();
      });
    });
  }

  function deckOptionsModal(id) {
    const d = deck(id);
    if (!d) return;
    openModal(`
      <h2>Deck Options</h2>
      <form>
        <label class="field"><span>Name</span><input name="name" value="${esc(d.name)}" required autofocus></label>
        <label class="field"><span>New cards per day</span><input name="newPerDay" type="number" min="0" max="9999" value="${d.newPerDay}"></label>
        <label class="field"><span>Maximum reviews per day</span><input name="reviewsPerDay" type="number" min="0" max="99999" value="${d.reviewsPerDay}"></label>
        <div class="actions">
          <button type="button" class="danger" data-act-delete>Delete Deck…</button><div class="spacer"></div>
          <button type="button" data-close>Cancel</button><button class="primary" data-primary>Save</button></div>
      </form>`,
    (m) => {
      $('form', m).addEventListener('submit', (e) => {
        e.preventDefault();
        const fm = e.target;
        if (!fm.name.value.trim()) return;
        d.name = fm.name.value.trim();
        d.newPerDay = Math.max(0, parseInt(fm.newPerDay.value, 10) || 0);
        d.reviewsPerDay = Math.max(0, parseInt(fm.reviewsPerDay.value, 10) || 0);
        persist();
        closeModal();
        render();
      });
      $('[data-act-delete]', m).addEventListener('click', () => confirmDeleteDeck(id));
    });
  }

  async function confirmDeleteDeck(id) {
    const d = deck(id);
    if (!d) return;
    const ok = await confirmModal('Delete deck?', `“${d.name}” and its ${plural(cardsIn(id).length, 'card')} will be permanently deleted.`, 'Delete');
    if (ok) deleteDeck(id);
  }

  // ---------- Import / export / backup ----------

  async function importCards() {
    const file = await api.openTextFile('cards');
    if (!file) return;
    const rows = C.cardsFromText(file.text);
    if (!rows.length) { toast('No cards found in that file'); return; }
    const sel = selectedDeckId();
    const sample = rows.slice(0, 4).map(([f, b]) => `<tr><td>${esc(f)}</td><td>${esc(b)}</td></tr>`).join('');
    openModal(`
      <h2>Import ${plural(rows.length, 'card')}</h2>
      <p class="hint">From “${esc(file.name)}”</p>
      <label class="field"><span>Import into</span>
        <select name="target">
          <option value="__new" ${sel ? '' : 'selected'}>New deck: ${esc(file.name)}</option>
          ${deckOptions(sel)}
        </select></label>
      <table class="preview-table"><thead><tr><th>Front</th><th>Back</th></tr></thead><tbody>${sample}</tbody></table>
      ${rows.length > 4 ? `<p class="hint">…and ${rows.length - 4} more</p>` : ''}
      <div class="actions"><div class="spacer"></div>
        <button data-close>Cancel</button><button class="primary" data-primary autofocus>Import</button></div>`,
    (m) => {
      $('[data-primary]', m).addEventListener('click', () => {
        const t = $('[name=target]', m).value;
        const deckId = t === '__new' ? addDeck(file.name).id : t;
        const now = Date.now();
        rows.forEach(([f, b], i) => S.lib.cards.push(C.newCard(deckId, f, b, now + i)));
        persist();
        closeModal();
        nav({ type: 'deck', id: deckId });
        toast(`Imported ${plural(rows.length, 'card')} into “${deckName(deckId)}”`);
      });
    });
  }

  async function exportDeck(id) {
    id = id || selectedDeckId();
    if (!id) { toast('Select a deck to export'); return; }
    const ok = await api.saveTextFile(`${deckName(id)}.txt`, C.exportDeckText(S.lib, id), 'txt');
    if (ok) toast('Deck exported');
  }

  async function backup() {
    const date = new Date().toISOString().slice(0, 10);
    const ok = await api.saveTextFile(`Recall Backup ${date}.json`, JSON.stringify(S.lib), 'json');
    if (ok) toast('Backup saved');
  }

  async function restore() {
    const file = await api.openTextFile('json');
    if (!file) return;
    let lib;
    try {
      lib = JSON.parse(file.text);
      if (!Array.isArray(lib.decks) || !Array.isArray(lib.cards)) throw new Error('bad');
      lib.logs = Array.isArray(lib.logs) ? lib.logs : [];
    } catch {
      toast('That file is not a Recall backup');
      return;
    }
    const ok = await confirmModal('Replace collection?',
      `This replaces everything in Recall with ${plural(lib.decks.length, 'deck')} and ${plural(lib.cards.length, 'card')} from the backup.`, 'Replace');
    if (!ok) return;
    S.lib = lib;
    S.undo = [];
    S.studying = null;
    persist();
    const first = sortedDecks()[0];
    nav(first ? { type: 'deck', id: first.id } : { type: 'empty' });
    toast('Collection restored');
  }

  // ---------- Browse ----------

  const COLS = [
    { key: 'front', label: 'Front', val: (c) => c.front.toLowerCase() },
    { key: 'back', label: 'Back', val: (c) => c.back.toLowerCase() },
    { key: 'deck', label: 'Deck', val: (c) => deckName(c.deckId).toLowerCase() },
    { key: 'state', label: 'State', val: (c) => (c.suspended ? 'z' : c.state) },
    { key: 'due', label: 'Due', val: (c) => (c.state === 'new' ? Infinity : c.due) },
    { key: 'interval', label: 'Interval', val: (c) => c.interval },
    { key: 'ease', label: 'Ease', val: (c) => c.ease },
    { key: 'reps', label: 'Reviews', val: (c) => c.reps },
    { key: 'created', label: 'Added', val: (c) => c.created, hidden: true },
  ];

  function browseShellHTML() {
    const b = S.browse;
    return `
      <div class="toolbar">
        <input type="search" id="search" placeholder="Search cards" value="${esc(b.search)}">
        <select id="deck-filter"><option value="">All Decks</option>${deckOptions(b.deck)}</select>
        <span class="hint" id="row-count"></span>
        <div class="spacer"></div>
        <button data-act="add-card">＋ Add</button>
        <button data-act="b-suspend" data-needsel>Suspend</button>
        <button data-act="b-forget" data-needsel title="Reset to new">Forget</button>
        <button data-act="b-delete" data-needsel class="danger">Delete</button>
      </div>
      <div class="browse">
        <div class="table-wrap" id="table-wrap"></div>
        <div class="editor" id="editor"></div>
      </div>`;
  }

  function browseRows() {
    const b = S.browse;
    const q = b.search.trim().toLowerCase();
    const col = COLS.find((c) => c.key === b.sort) || COLS[COLS.length - 1];
    return S.lib.cards
      .filter((c) => (!b.deck || c.deckId === b.deck) && (!q || c.front.toLowerCase().includes(q) || c.back.toLowerCase().includes(q)))
      .sort((x, y) => {
        const a = col.val(x), z = col.val(y);
        return (a < z ? -1 : a > z ? 1 : 0) * b.dir;
      });
  }

  const oneLine = (s) => s.replace(/\s*\n\s*/g, ' ').replace(/\*\*|`/g, '');
  const LIMIT = 1500;

  function rowHTML(c) {
    const due = c.state === 'new' ? 'New' : new Date(c.due).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' });
    return `<tr data-id="${c.id}" class="${S.browse.selected.has(c.id) ? 'sel' : ''}">
      <td>${esc(oneLine(c.front))}</td><td>${esc(oneLine(c.back))}</td><td>${esc(deckName(c.deckId))}</td>
      <td class="${c.suspended ? 'susp' : ''}">${c.suspended ? 'Suspended' : c.state[0].toUpperCase() + c.state.slice(1)}</td>
      <td>${due}</td><td>${c.interval > 0 ? C.describeDays(c.interval) : '—'}</td>
      <td>${Math.round(c.ease * 100)}%</td><td>${c.reps}</td></tr>`;
  }

  function renderBrowseTable() {
    const wrap = $('#table-wrap');
    if (!wrap) return;
    const b = S.browse;
    const rows = browseRows();
    b.rows = rows.map((c) => c.id);
    const visible = new Set(b.rows);
    [...b.selected].forEach((id) => { if (!visible.has(id)) b.selected.delete(id); });
    const head = COLS.filter((c) => !c.hidden)
      .map((c) => `<th data-sort="${c.key}">${c.label} ${b.sort === c.key ? `<span class="arrow">${b.dir > 0 ? '▲' : '▼'}</span>` : ''}</th>`)
      .join('');
    const scroll = wrap.scrollTop;
    wrap.innerHTML = `<table><thead><tr>${head}</tr></thead><tbody>${rows.slice(0, LIMIT).map(rowHTML).join('')}</tbody></table>
      ${rows.length > LIMIT ? `<div class="more">Showing ${LIMIT} of ${rows.length} cards — refine your search to see more.</div>` : ''}
      ${rows.length ? '' : '<div class="more">No cards match.</div>'}`;
    wrap.scrollTop = scroll;
    $('#row-count').textContent = plural(rows.length, 'card');
    document.querySelectorAll('[data-needsel]').forEach((btn) => { btn.disabled = b.selected.size === 0; });
  }

  function refreshRow(id) {
    const tr = document.querySelector(`tr[data-id="${id}"]`);
    const c = card(id);
    if (tr && c) tr.outerHTML = rowHTML(c);
  }

  function renderBrowseEditor() {
    const ed = $('#editor');
    if (!ed) return;
    const sel = S.browse.selected;
    if (sel.size !== 1) {
      ed.innerHTML = `<div class="empty">${sel.size ? `${sel.size} cards selected` : 'No card selected'}</div>`;
      return;
    }
    const id = [...sel][0];
    const c = card(id);
    const fmt = (t) => new Date(t).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' });
    ed.innerHTML = `
      <label class="field"><span>Deck</span><select data-f="deckId">${deckOptions(c.deckId)}</select></label>
      <label class="field"><span>Front</span><textarea data-f="front">${esc(c.front)}</textarea></label>
      <label class="field"><span>Back</span><textarea data-f="back">${esc(c.back)}</textarea></label>
      <dl class="info">
        <dt>Added</dt><dd>${fmt(c.created)}</dd>
        <dt>State</dt><dd>${c.suspended ? 'Suspended · ' : ''}${c.state}</dd>
        ${c.state !== 'new' ? `<dt>Due</dt><dd>${fmt(c.due)}</dd><dt>Interval</dt><dd>${C.describeDays(c.interval)}</dd>` : ''}
        <dt>Ease</dt><dd>${Math.round(c.ease * 100)}%</dd>
        <dt>Reviews</dt><dd>${c.reps}</dd><dt>Lapses</dt><dd>${c.lapses}</dd>
      </dl>
      <div class="hint" style="margin-bottom:6px">Preview</div>
      <div class="preview"><div id="pv-front">${md(c.front)}</div><hr><div id="pv-back">${md(c.back)}</div></div>`;
    let t = null;
    ed.querySelectorAll('[data-f]').forEach((el) => {
      el.addEventListener('input', () => {
        updateCard(id, { [el.dataset.f]: el.value });
        const cc = card(id);
        $('#pv-front').innerHTML = md(cc.front);
        $('#pv-back').innerHTML = md(cc.back);
        clearTimeout(t);
        t = setTimeout(() => { refreshRow(id); renderSidebar(); }, 200);
      });
    });
  }

  function browseClick(e) {
    const th = e.target.closest('th[data-sort]');
    if (th) {
      const k = th.dataset.sort;
      if (S.browse.sort === k) S.browse.dir *= -1;
      else { S.browse.sort = k; S.browse.dir = 1; }
      renderBrowseTable();
      return true;
    }
    const tr = e.target.closest('tbody tr[data-id]');
    if (!tr) return false;
    const b = S.browse;
    const id = tr.dataset.id;
    if (e.shiftKey && b.anchor) {
      const a = b.rows.indexOf(b.anchor), z = b.rows.indexOf(id);
      if (a >= 0 && z >= 0) {
        if (!(e.metaKey || e.ctrlKey)) b.selected.clear();
        b.rows.slice(Math.min(a, z), Math.max(a, z) + 1).forEach((x) => b.selected.add(x));
      }
    } else if (e.metaKey || e.ctrlKey) {
      if (b.selected.has(id)) b.selected.delete(id); else b.selected.add(id);
      b.anchor = id;
    } else {
      b.selected = new Set([id]);
      b.anchor = id;
    }
    document.querySelectorAll('tbody tr').forEach((r) => r.classList.toggle('sel', b.selected.has(r.dataset.id)));
    document.querySelectorAll('[data-needsel]').forEach((btn) => { btn.disabled = b.selected.size === 0; });
    renderBrowseEditor();
    return true;
  }

  function moveSelection(delta) {
    const b = S.browse;
    if (!b.rows.length) return;
    const cur = b.anchor ? b.rows.indexOf(b.anchor) : -1;
    const next = Math.max(0, Math.min(Math.min(b.rows.length, LIMIT) - 1, cur + delta));
    b.anchor = b.rows[next];
    b.selected = new Set([b.anchor]);
    document.querySelectorAll('tbody tr').forEach((r) => r.classList.toggle('sel', b.selected.has(r.dataset.id)));
    const tr = document.querySelector(`tr[data-id="${b.anchor}"]`);
    if (tr) tr.scrollIntoView({ block: 'nearest' });
    document.querySelectorAll('[data-needsel]').forEach((btn) => { btn.disabled = false; });
    renderBrowseEditor();
  }

  async function browseDelete() {
    const sel = S.browse.selected;
    if (!sel.size) return;
    const ok = await confirmModal('Delete cards?', `${plural(sel.size, 'card')} will be permanently deleted.`, 'Delete');
    if (!ok) return;
    deleteCards(new Set(sel));
    sel.clear();
    render();
  }

  // ---------- Stats ----------

  function barChart(days, keys, colors) {
    const W = 720, H = 190, top = 14, bottom = 22, left = 30;
    const totals = days.map((d) => keys.reduce((a, k) => a + (d[k] || 0), 0));
    const max = Math.max(1, ...totals);
    const bw = (W - left) / days.length;
    const scale = (H - top - bottom) / max;
    let out = `<line class="grid" x1="${left}" x2="${W}" y1="${top}" y2="${top}"/><line class="grid" x1="${left}" x2="${W}" y1="${H - bottom}" y2="${H - bottom}"/>`;
    out += `<text x="${left - 6}" y="${top + 4}" text-anchor="end">${max}</text><text x="${left - 6}" y="${H - bottom + 4}" text-anchor="end">0</text>`;
    days.forEach((d, i) => {
      let y = H - bottom;
      const x = left + i * bw + bw * 0.15;
      const parts = keys.map((k) => `${k}: ${d[k] || 0}`).join(', ');
      keys.forEach((k, ki) => {
        const h = (d[k] || 0) * scale;
        if (h > 0) {
          y -= h;
          out += `<rect x="${x.toFixed(1)}" y="${y.toFixed(1)}" width="${(bw * 0.7).toFixed(1)}" height="${h.toFixed(1)}" rx="2" fill="${colors[ki]}"><title>${d.label} — ${parts}</title></rect>`;
        }
      });
      const last = i === days.length - 1;
      if (i % 5 === 0 || last) out += `<text x="${(last ? W : x + bw * 0.35).toFixed(1)}" y="${H - 6}" text-anchor="${last ? 'end' : 'middle'}">${d.label}</text>`;
    });
    return `<svg class="chart" viewBox="0 0 ${W} ${H}">${out}</svg>`;
  }

  function statsHTML() {
    const filt = S.statsDeck;
    const cards = S.lib.cards.filter((c) => !filt || c.deckId === filt);
    const logs = S.lib.logs.filter((l) => !filt || l.deckId === filt);
    const today = C.startOfDay(Date.now());
    const todayLogs = logs.filter((l) => l.date >= today);
    const minutes = todayLogs.reduce((a, l) => a + (l.timeTaken || 0), 0) / 60;
    const pct = (v) => (v === null ? '—' : `${Math.round(v * 100)}%`);
    const againToday = todayLogs.length ? todayLogs.filter((l) => l.rating === 1).length / todayLogs.length : null;
    const monthStart = C.addDays(today, -29);
    const reviewAnswers = logs.filter((l) => l.date >= monthStart && l.stateBefore === 'review');
    const retention = reviewAnswers.length ? reviewAnswers.filter((l) => l.rating !== 1).length / reviewAnswers.length : null;
    const seen = cards.filter((c) => c.state !== 'new');
    const avgEase = seen.length ? seen.reduce((a, c) => a + c.ease, 0) / seen.length : null;
    const label = (t) => new Date(t).toLocaleDateString(undefined, { day: 'numeric', month: 'short' });

    const hist = Array.from({ length: 30 }, (_, i) => ({ label: label(C.addDays(monthStart, i)), New: 0, Learning: 0, Review: 0 }));
    logs.forEach((l) => {
      if (l.date < monthStart) return;
      const idx = Math.round((C.startOfDay(l.date) - monthStart) / 86400000);
      if (idx < 0 || idx >= 30) return;
      const k = l.stateBefore === 'new' ? 'New' : l.stateBefore === 'review' ? 'Review' : 'Learning';
      hist[idx][k]++;
    });

    const fc = Array.from({ length: 30 }, (_, i) => ({ label: label(C.addDays(today, i)), Due: 0 }));
    cards.forEach((c) => {
      if (c.state !== 'review' || c.suspended) return;
      const idx = Math.max(0, Math.round((C.startOfDay(c.due) - today) / 86400000));
      if (idx < 30) fc[idx].Due++;
    });

    const active = cards.filter((c) => !c.suspended);
    const segs = [
      ['New', active.filter((c) => c.state === 'new').length, 'var(--new)'],
      ['Learning', active.filter((c) => c.state === 'learning' || c.state === 'relearning').length, 'var(--hard)'],
      ['Young', active.filter((c) => c.state === 'review' && c.interval < 21).length, '#5ac8b0'],
      ['Mature', active.filter((c) => c.state === 'review' && c.interval >= 21).length, 'var(--due)'],
      ['Suspended', cards.filter((c) => c.suspended).length, '#d4b106'],
    ];
    const total = Math.max(1, cards.length);
    const tile = (lbl, val) => `<div class="tile"><div class="lbl">${lbl}</div><div class="val">${val}</div></div>`;
    const css = getComputedStyle(document.documentElement);
    const col = (v) => css.getPropertyValue(v).trim();

    return `
      <div class="toolbar"><h2>Statistics</h2>
        <select id="stats-deck"><option value="">All Decks</option>${deckOptions(filt)}</select></div>
      <div class="stats">
        <div class="tiles">
          ${tile('Studied today', todayLogs.length)}${tile('Time today', `${minutes.toFixed(1)} min`)}
          ${tile('Again rate today', pct(againToday))}${tile('Retention (30 days)', pct(retention))}
          ${tile('Total cards', cards.length)}${tile('Average ease', pct(avgEase))}
        </div>
        <div class="panel"><h3>Reviews — last 30 days</h3>
          ${barChart(hist, ['New', 'Learning', 'Review'], [col('--new'), col('--hard'), col('--due')])}
          <div class="legend"><span><i style="background:var(--new)"></i>New</span><span><i style="background:var(--hard)"></i>Learning</span><span><i style="background:var(--due)"></i>Review</span></div>
        </div>
        <div class="panel"><h3>Forecast — next 30 days</h3>${barChart(fc, ['Due'], [col('--due')])}</div>
        <div class="panel"><h3>Card counts</h3>
          <div class="segbar">${segs.map(([n, v, c]) => (v ? `<div title="${n}: ${v}" style="width:${(v / total) * 100}%;background:${c}"></div>` : '')).join('')}</div>
          <div class="legend">${segs.map(([n, v, c]) => `<span><i style="background:${c}"></i>${n}: <b>${v}</b></span>`).join('')}</div>
        </div>
      </div>`;
  }

  // ---------- Events ----------

  const actions = {
    'new-deck': newDeckModal,
    'add-card': addCardModal,
    import: importCards,
    export: () => exportDeck(),
    backup,
    restore,
    'deck-options': () => deckOptionsModal(selectedDeckId()),
    study: () => startStudy(selectedDeckId()),
    'stop-study': stopStudy,
    reveal,
    rate: (el) => answer(+el.dataset.r),
    undo: undoAnswer,
    'edit-current': () => S.currentId && editCardModal(S.currentId),
    'b-suspend': () => { toggleSuspend(S.browse.selected); renderBrowseTable(); renderBrowseEditor(); renderSidebar(); },
    'b-forget': () => { resetCards(S.browse.selected); renderBrowseTable(); renderBrowseEditor(); renderSidebar(); },
    'b-delete': browseDelete,
  };

  document.addEventListener('click', (e) => {
    const navEl = e.target.closest('[data-nav]');
    if (navEl) {
      const t = navEl.dataset.nav;
      nav(t === 'deck' ? { type: 'deck', id: navEl.dataset.id } : { type: t });
      return;
    }
    const act = e.target.closest('[data-act]');
    if (act && !act.disabled && actions[act.dataset.act]) {
      if (act.tagName === 'BUTTON') act.blur(); // keep Space/Enter for study shortcuts
      actions[act.dataset.act](act);
      return;
    }
    if (S.view.type === 'browse') browseClick(e);
  });

  document.addEventListener('input', (e) => {
    if (e.target.id === 'search') { S.browse.search = e.target.value; renderBrowseTable(); renderBrowseEditor(); }
  });

  document.addEventListener('change', (e) => {
    if (e.target.id === 'deck-filter') { S.browse.deck = e.target.value; renderBrowseTable(); renderBrowseEditor(); }
    if (e.target.id === 'stats-deck') { S.statsDeck = e.target.value; renderMain(); }
  });

  document.addEventListener('keydown', (e) => {
    const modal = $('.modal-backdrop');
    if (modal) {
      if (e.key === 'Escape') { e.preventDefault(); closeModal(); }
      if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) {
        const p = $('[data-primary]', modal);
        if (p) { e.preventDefault(); p.click(); }
      }
      return;
    }
    const typing = e.target instanceof Element && e.target.matches('input, textarea, select');
    if (typing) {
      if (e.key === 'Escape') e.target.blur();
      return;
    }
    if (e.metaKey || e.ctrlKey || e.altKey) return;

    if (S.studying) {
      if (e.key === ' ' || e.key === 'Enter') {
        e.preventDefault();
        if (S.showAnswer) answer(3); else reveal();
      } else if (S.showAnswer && ['1', '2', '3', '4'].includes(e.key)) {
        answer(+e.key);
      } else if (e.key === 'e' || e.key === 'E') {
        if (S.currentId) editCardModal(S.currentId);
      } else if (e.key === 'Escape') {
        stopStudy();
      }
      return;
    }
    if (S.view.type === 'deck' && (e.key === 'Enter' || e.key === ' ') && C.nextCard(S.lib, S.view.id)) {
      e.preventDefault();
      startStudy(S.view.id);
    } else if (S.view.type === 'browse') {
      if (e.key === 'Delete' || e.key === 'Backspace') { e.preventDefault(); browseDelete(); }
      else if (e.key === 'ArrowDown') { e.preventDefault(); moveSelection(1); }
      else if (e.key === 'ArrowUp') { e.preventDefault(); moveSelection(-1); }
    }
  });

  api.onMenu((action) => {
    if (action === 'undo') {
      const el = document.activeElement;
      if (el && el.matches('input, textarea')) document.execCommand('undo');
      else if (!$('.modal-backdrop')) undoAnswer();
      return;
    }
    if (action === 'go-decks') {
      const id = selectedDeckId() || (sortedDecks()[0] && sortedDecks()[0].id);
      S.studying = null;
      nav(id ? { type: 'deck', id } : { type: 'empty' });
      return;
    }
    if (action === 'go-browse') return nav({ type: 'browse' });
    if (action === 'go-stats') return nav({ type: 'stats' });
    if (actions[action]) actions[action]();
  });

  // Refresh counts periodically (learning cards becoming due, day rollover).
  setInterval(() => {
    if ($('.modal-backdrop')) return;
    renderSidebar();
    if (S.view.type !== 'deck') return;
    if (S.studying) {
      if (!S.currentId) { loadNext(); renderMain(); }
    } else {
      renderMain();
    }
  }, 15000);

  // ---------- Boot ----------

  api.load().then((lib) => {
    S.lib = lib;
    const first = sortedDecks()[0];
    S.view = first ? { type: 'deck', id: first.id } : { type: 'empty' };
    render();
  });
})();
