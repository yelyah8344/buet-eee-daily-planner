// Section updates: the student joins their section with a join code from the CR, and
// the planner shows the CR's posts (extra classes, CTs, assignments, cancellations).
// Rust (`section_fetch`) does the network call; posts are cached in bsd_section_v1 so
// they still show offline. The feed never changes the student's own events: "Add to
// my assessments" copies a post, and "Hide" only hides it here.
(() => {
  'use strict';
  const KEY = 'bsd_section_v1';
  const REFRESH_MS = 30 * 60 * 1000;
  const TYPE_LABEL = {
    'extra-class': 'Extra class', ct: 'Class test', assignment: 'Assignment',
    cancellation: 'Class cancelled', notice: 'Notice',
  };
  // Feed type -> the planner's assessment type (index.html assessment form).
  const EVENT_TYPE = { ct: 'ct', assignment: 'assignment', 'extra-class': 'other', notice: 'other', cancellation: 'other' };

  const blank = () => ({ joinCode: '', subgroup: '', section: '', posts: [], hidden: [], fetchedAt: 0, error: '', routineApplied: null });

  // Lab subgroups are written C2-24 (C2 of the 24 batch); plain C2 still works.
  // A tag may name several groups ("C1/C2"). A batch only has to match when both sides give one.
  function normalizeGroup(raw) {
    const m = String(raw || '').toUpperCase().replace(/\s+/g, '').match(/^([A-Z]\d?)(?:-?(\d{2}))?$/);
    return m ? m[1] + (m[2] ? '-' + m[2] : '') : String(raw || '').trim().toUpperCase();
  }
  function groupMatches(tag, mine) {
    if (!tag || !mine) return true;
    const [base, batch] = normalizeGroup(mine).split('-');
    return String(tag).toUpperCase().split('/').some(part => {
      const [b, n] = normalizeGroup(part).split('-');
      return b === base && (!n || !batch || n === batch);
    });
  }

  // The section routine for this student: whole-section classes plus their own lab subgroup.
  function routineFor(routine, subgroup) {
    if (!routine || !Array.isArray(routine.entries)) return [];
    return routine.entries
      .filter(e => e && groupMatches(e.subgroup, subgroup))
      .map(e => ({ course: e.course, day: e.day, start: e.start, end: e.end, place: e.place || '' }));
  }

  function load() {
    try {
      const s = JSON.parse(BSDStore.getItem(KEY));
      if (s && typeof s === 'object') return { ...blank(), ...s, posts: Array.isArray(s.posts) ? s.posts : [], hidden: Array.isArray(s.hidden) ? s.hidden : [] };
    } catch {}
    return blank();
  }
  const save = s => BSDStore.setItem(KEY, JSON.stringify(s));

  const dhakaToday = (now = Date.now()) => new Date(now + 6 * 3600000).toISOString().slice(0, 10);

  // Posts this student should see: their subgroup (or whole section), not hidden, not past.
  function visible(state, today = dhakaToday()) {
    const group = String(state.subgroup || '').toUpperCase();
    return state.posts
      .filter(p => p && p.date >= today && !state.hidden.includes(p.id))
      .filter(p => groupMatches(p.subgroup, group))
      .sort((a, b) => (a.date + (a.time || '')).localeCompare(b.date + (b.time || '')));
  }

  // Keep the newest copy; mark posts the CR changed since the student last saw them.
  function merge(old, fresh) {
    const before = new Map(old.map(p => [p.id, p]));
    return fresh.map(p => {
      const prev = before.get(p.id);
      return { ...p, changed: !!prev && prev.updatedAt !== p.updatedAt ? true : !!(prev && prev.changed) };
    });
  }

  function describe(p) {
    const head = (p.cancelled ? 'Cancelled: ' : '') + (TYPE_LABEL[p.type] || 'Update');
    const what = [p.course, p.title].filter(Boolean).join(' ');
    const when = [p.date, p.time].filter(Boolean).join(' ');
    return { head, what, when, where: p.room || '', note: p.note || '', group: p.subgroup ? 'Subgroup ' + p.subgroup : '' };
  }

  window.SECTION_FEED = { visible, merge, describe, dhakaToday, normalizeGroup, groupMatches, routineFor, KEY };

  const invoke = window.__TAURI__?.core?.invoke;
  if (typeof document === 'undefined' || !document.getElementById) return;

  let state = load();
  let busy = false;
  const $ = id => document.getElementById(id);

  function el(tag, cls, text) {
    const n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text) n.textContent = text;
    return n;
  }

  function renderSettings() {
    const joined = !!state.joinCode;
    $('section-join-form').hidden = joined;
    $('section-joined').hidden = !joined;
    if (joined) {
      $('section-joined-name').textContent = (state.section || 'Your section') + (state.subgroup ? ', subgroup ' + state.subgroup : '');
    }
    const status = $('section-status');
    if (state.error) status.textContent = state.error;
    else if (state.fetchedAt) status.textContent = 'Last updated ' + new Date(state.fetchedAt).toLocaleString();
    else status.textContent = '';
    const r = state.routineApplied;
    const note = $('section-routine-note');
    if (note) {
      note.hidden = !joined || !r;
      if (r) note.textContent = 'Class routine from ' + (r.by || 'your CR') + ': ' + r.count + ' class' + (r.count === 1 ? '' : 'es') + ' in ' + (window.BUET_CATALOG?.SEMESTERS?.[r.term]?.label || r.term) + '.';
    }
    const share = $('scan-share-btn');
    if (share) share.hidden = !joined;
  }

  // Put the section routine into the student's planner. Classes they added themselves stay;
  // classes from an older section routine are replaced.
  function applyRoutine(routine) {
    if (!routine || !window.BSD_ROUTINE) return;
    const prev = state.routineApplied;
    if (prev && prev.updatedAt === routine.updatedAt && prev.subgroup === state.subgroup) return;
    const entries = routineFor(routine, state.subgroup);
    const count = window.BSD_ROUTINE.applySection(routine.term, entries);
    state.routineApplied = { updatedAt: routine.updatedAt, term: routine.term, subgroup: state.subgroup, by: routine.by || '', count };
  }

  // CR: share a routine (from the routine scan) with the whole section. The CR code is used once, never saved.
  async function shareRoutine(term, entries) {
    if (!invoke) throw new Error('Sharing needs the planner app or website.');
    if (!state.joinCode) throw new Error('Join your section in Settings first.');
    const crCode = prompt('Your CR code (it is used once and not saved):');
    if (!crCode || !crCode.trim()) return null;
    const res = await invoke('section_share_routine', { crCode: crCode.trim(), term, entries });
    await refresh();
    return res;
  }
  window.SECTION_FEED.shareRoutine = shareRoutine;
  window.SECTION_FEED.isJoined = () => !!state.joinCode;

  function renderOverview() {
    const card = $('ov-section-card');
    const list = $('ov-section');
    if (!card || !list) return;
    card.hidden = !state.joinCode;
    list.replaceChildren();
    const posts = visible(state);
    if (!posts.length) {
      list.append(el('li', 'empty', state.fetchedAt ? 'No updates from your CR.' : 'Waiting for the first update.'));
      return;
    }
    for (const p of posts) {
      const d = describe(p);
      const li = el('li', 'section-post' + (p.cancelled ? ' is-cancelled' : ''));
      const top = el('div', 'section-post-head');
      top.append(el('strong', '', d.head));
      if (p.changed) top.append(el('span', 'section-badge', 'Changed'));
      li.append(top);
      li.append(el('div', '', [d.what, d.when, d.where, d.group].filter(Boolean).join(' · ')));
      if (d.note) li.append(el('div', 'section-note', d.note));
      if (p.by) li.append(el('div', 'section-by', 'From ' + p.by));
      const actions = el('div', 'planner-actions');
      if (!p.cancelled && window.BSD_EVENTS && p.type !== 'cancellation') {
        const add = el('button', 'planner-button', 'Add to my assessments');
        add.type = 'button';
        add.addEventListener('click', () => {
          const title = p.title || TYPE_LABEL[p.type] || 'CR update';
          if (window.BSD_EVENTS.add(p.course || '', EVENT_TYPE[p.type] || 'other', title, p.date, p.time, p.room)) add.disabled = true;
        });
        actions.append(add);
      }
      const hide = el('button', 'planner-button', 'Hide');
      hide.type = 'button';
      hide.addEventListener('click', () => {
        state.hidden.push(p.id);
        save(state);
        renderOverview();
      });
      actions.append(hide);
      li.append(actions);
      list.append(li);
    }
  }

  function render() { renderSettings(); renderOverview(); }

  async function refresh() {
    if (!invoke || !state.joinCode || busy) return;
    busy = true;
    $('section-status').textContent = 'Checking for updates…';
    try {
      const feed = await invoke('section_fetch', { joinCode: state.joinCode });
      const ids = new Set((feed.posts || []).map(p => p.id));
      state = {
        ...state,
        section: feed.section || state.section,
        posts: merge(state.posts, Array.isArray(feed.posts) ? feed.posts : []),
        hidden: state.hidden.filter(id => ids.has(id)),
        fetchedAt: Date.now(),
        error: '',
      };
      if (feed.routine) applyRoutine(feed.routine);
    } catch (err) {
      // Keep the cached posts; just say why this check failed.
      state.error = String(err) + (state.fetchedAt ? ' Showing the last saved updates.' : '');
    } finally {
      busy = false;
      save(state);
      render();
    }
  }

  function init() {
    if (!$('section-card')) return;
    $('section-join-form').addEventListener('submit', e => {
      e.preventDefault();
      const code = $('section-code').value.trim();
      if (!code) return;
      state = { ...blank(), joinCode: code, subgroup: normalizeGroup($('section-subgroup').value) };
      save(state);
      render();
      refresh();
    });
    $('section-refresh').addEventListener('click', refresh);
    $('section-leave').addEventListener('click', () => {
      state = blank();
      save(state);
      $('section-code').value = '';
      render();
    });
    $('ov-section-seen')?.addEventListener('click', () => {
      state.posts = state.posts.map(p => ({ ...p, changed: false }));
      save(state);
      renderOverview();
    });
    if (!invoke) $('section-status').textContent = 'Section updates work in the installed app.';
    render();
    refresh();
    setInterval(refresh, REFRESH_MS);
    window.addEventListener('online', refresh);
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
