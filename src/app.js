(function () {
'use strict';

/* ---------- Embedded content ---------- */
const DATA = JSON.parse(document.getElementById('dp-data').textContent);
const MODE = JSON.parse(document.getElementById('dp-mode').textContent || '{}');
const CSS_TEXT = document.getElementById('dp-css').textContent;
const APP_TEXT = document.getElementById('dp-app').textContent;
const EDITOR = !!MODE.editor;
// Program tab build: adds the Program tab and the course import / remove-all tools for adapting the tool to another program.
const PROGRAM_TAB = EDITOR && !!MODE.programTab;
// A saved plan file is a copy of the tool with the plan inside it; a template has none.
const EMBED = (() => { const n = document.getElementById('dp-plan'); if (!n) return null; try { return JSON.parse(n.textContent); } catch (e) { return null; } })();
const SC = '<' + '/script>', ST = '<' + '/style>';
const TERMS = ['fall', 'spring', 'summer'];
const TERM_NAME = { fall: 'Fall', spring: 'Spring', summer: 'Summer' };
const TERM_LETTER = { fall: 'F', spring: 'S', summer: 'R' };
const TERM_WORD = { F: 'Fall', S: 'Spring', R: 'Summer' };
const ROWS = 6, YEARS = 6;
// Program names and rule settings come from the degree folder's program.json; these generic defaults fill any gaps.
DATA.program = Object.assign({ university: 'University', college: 'College', formTitle: 'Degree Plan Form', degree: 'Degree', short: 'Degree' }, DATA.program || {});
DATA.rules = Object.assign({ groupLabel: 'Groups', groupItem: 'group', groupPick: 0, electiveLabel: 'Electives', electiveShort: 'EL',
  electiveDepts: [], electiveMinLevel: 3, gerLabel: 'GER' }, DATA.rules || {});
DATA.courses = DATA.courses || {};
DATA.catalogs = DATA.catalogs || {};
// Rules that only some degrees use, switched on in program.json (for example teSubstitution for UAA BSCE's footnote 3).
DATA.specialRules = DATA.specialRules || {};
// GER lists: for each GER (Humanities, Social Sciences ...) the classes that fill its boxes on the chart.
// One set of lists for every catalog year. A list is { code: 'HU', name: 'Humanities', credits: 3, courses: [...] }.
DATA.gers = Array.isArray(DATA.gers) ? DATA.gers : [];
const GERS = () => DATA.gers.filter(g => g && g.code);
const PG = () => DATA.program, RU = () => DATA.rules, SR = () => DATA.specialRules;
// Groups (UAA BSCE: disciplines) for the "one course in N of these" rule, one list for every catalog year. A group is
// { name: 'Structural', codes: [...], electives: [...] }: its main courses count for it, and its electives are the
// ones the substitution rule (footnote 3) counts as in it. A course is in a group by its number on the group, so
// a group's new name needs no other change.
// Files before 7.3 had the groups in each catalog year, and an elective's group on the course (disc). Every year had
// the same groups, so they become the one list. If the years differ, the newest year's groups are kept and
// GROUP_NOTE says so; the editor shows it when it opens.
let GROUP_NOTE = '';
(function oneGroupList() {
  const years = Object.keys(DATA.catalogs).sort(), notes = [];
  const old = years.map(k => DATA.catalogs[k].disciplines).filter(Array.isArray);
  if (!Array.isArray(DATA.disciplines)) {
    if (new Set(old.map(l => JSON.stringify(l))).size > 1)
      notes.push(`The catalog years had different ${String(RU().groupLabel).toLowerCase()}. There is one list for every year now, made from the newest year's: check it on the Courses tab, step B.`);
    DATA.disciplines = (old.length ? old[old.length - 1] : []).map(d => ({ name: d.name || '', codes: d.codes || [] }));
  }
  for (const k of years) delete DATA.catalogs[k].disciplines;
  DATA.disciplines = DATA.disciplines.filter(Boolean).map(d => Object.assign(d, { name: d.name || '',
    codes: [...new Set((d.codes || []).map(normCode).filter(Boolean))], electives: [...new Set((d.electives || []).map(normCode).filter(Boolean))] }));
  const lost = [];
  for (const k of Object.keys(DATA.courses).sort()) {
    const c = DATA.courses[k];
    if (!c.disc) continue;
    const d = DATA.disciplines.find(x => x.name === c.disc);
    if (d) { if (!d.electives.includes(k)) d.electives.push(k); } else lost.push(`${k} (${c.disc})`);
    delete c.disc;
  }
  if (lost.length) notes.push(`These electives were in a ${RU().groupItem} that is not on the list, so they are in none now: ${lost.join(', ')}.`);
  GROUP_NOTE = notes.join(' ');
})();
const GROUPS = () => DATA.disciplines;
const pickN = () => Math.max(0, Number(RU().groupPick) || 0);
const electiveOne = () => String(RU().electiveLabel || 'elective').replace(/s$/i, '').toLowerCase();
const cap = t => String(t).charAt(0).toUpperCase() + String(t).slice(1);
const shortName = () => String(PG().short || 'Degree').replace(/[^A-Za-z0-9_-]+/g, '') || 'Degree';
// One autosave slot per degree. Files before 7.2 used a single BSCE key, still read as a fallback.
const STORE_KEY = shortName().toLowerCase() + '-degree-plan-autosave-v1';
const OLD_STORE_KEY = 'bsce-degree-plan-autosave-v1';
const PLAN_KIND = 'degree-plan', OLD_PLAN_KIND = 'bsce-degree-plan';
const ORD = ['first', 'second', 'third', 'fourth', 'fifth', 'sixth', 'seventh', 'eighth', 'ninth', 'tenth'];

let editorDirty = false;

/* ---------- Small helpers ---------- */
const $ = (sel, root) => (root || document).querySelector(sel);
const el = (tag, attrs, ...kids) => {
  const n = document.createElement(tag);
  if (attrs) for (const k in attrs) {
    const v = attrs[k];
    if (v == null || v === false) continue;
    if (k === 'class') n.className = v;
    else if (k === 'text') n.textContent = v;
    else if (k === 'html') n.innerHTML = v;
    else if (k.startsWith('on')) n.addEventListener(k.slice(2), v);
    else if (k === 'style' && typeof v === 'object') Object.assign(n.style, v);
    else n.setAttribute(k, v === true ? '' : v);
  }
  for (const kid of kids.flat()) if (kid != null && kid !== false) n.append(kid.nodeType ? kid : document.createTextNode(String(kid)));
  return n;
};
const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
// Small inline icons (24x24 paths), so toolbars can be icon buttons without loading anything.
const ICONS = {
  bold: 'M15.6 10.79c.97-.67 1.65-1.77 1.65-2.79 0-2.26-1.75-4-4-4H7v14h7.04c2.09 0 3.71-1.7 3.71-3.79 0-1.52-.86-2.82-2.15-3.42zM10 6.5h3c.83 0 1.5.67 1.5 1.5s-.67 1.5-1.5 1.5h-3v-3zm3.5 9H10v-3h3.5c.83 0 1.5.67 1.5 1.5s-.67 1.5-1.5 1.5z',
  italic: 'M10 4v3h2.21l-3.42 8H6v3h8v-3h-2.21l3.42-8H18V4z',
  bullets: 'M4 10.5c-.83 0-1.5.67-1.5 1.5s.67 1.5 1.5 1.5 1.5-.67 1.5-1.5-.67-1.5-1.5-1.5zm0-6c-.83 0-1.5.67-1.5 1.5S3.17 7.5 4 7.5 5.5 6.83 5.5 6 4.83 4.5 4 4.5zm0 12c-.83 0-1.5.68-1.5 1.5s.68 1.5 1.5 1.5 1.5-.68 1.5-1.5-.67-1.5-1.5-1.5zM7 19h14v-2H7v2zm0-6h14v-2H7v2zm0-8v2h14V5H7z',
  numbers: 'M2 17h2v.5H3v1h1v.5H2v1h3v-4H2v1zm1-9h1V4H2v1h1v3zm-1 3h1.8L2 13.1v.9h3v-1H3.2L5 10.9V10H2v1zm5-6v2h14V5H7zm0 14h14v-2H7v2zm0-6h14v-2H7v2z',
  link: 'M3.9 12c0-1.71 1.39-3.1 3.1-3.1h4V7H7c-2.76 0-5 2.24-5 5s2.24 5 5 5h4v-1.9H7c-1.71 0-3.1-1.39-3.1-3.1zM8 13h8v-2H8v2zm9-6h-4v1.9h4c1.71 0 3.1 1.39 3.1 3.1s-1.39 3.1-3.1 3.1h-4V17h4c2.76 0 5-2.24 5-5s-2.24-5-5-5z',
  clear: 'M3.27 5L2 6.27l6.97 6.97L6.5 19h3l1.57-3.66L16.73 21 18 19.73 3.55 5.27 3.27 5zM6 5v.18L8.82 8h2.4l-.72 1.68 2.1 2.1L14.21 8H20V5H6z',
  undo: 'M12.5 8c-2.65 0-5.05.99-6.9 2.6L2 7v9h9l-3.62-3.62c1.39-1.16 3.16-1.88 5.12-1.88 3.54 0 6.55 2.31 7.6 5.5l2.37-.78C21.08 11.03 17.15 8 12.5 8z',
  redo: 'M18.4 10.6C16.55 8.99 14.15 8 11.5 8c-4.65 0-8.58 3.03-9.96 7.22L3.9 16c1.05-3.19 4.05-5.5 7.6-5.5 1.95 0 3.73.72 5.12 1.88L13 16h9V7l-3.6 3.6z',
  eye: 'M12 4.5C7 4.5 2.73 7.61 1 12c1.73 4.39 6 7.5 11 7.5s9.27-3.11 11-7.5c-1.73-4.39-6-7.5-11-7.5zM12 17c-2.76 0-5-2.24-5-5s2.24-5 5-5 5 2.24 5 5-2.24 5-5 5zm0-8c-1.66 0-3 1.34-3 3s1.34 3 3 3 3-1.34 3-3-1.34-3-3-3z',
  restore: 'M13 3a9 9 0 0 0-9 9H1l3.89 3.89.07.14L9 12H6c0-3.87 3.13-7 7-7s7 3.13 7 7-3.13 7-7 7c-1.93 0-3.68-.79-4.94-2.06l-1.42 1.42A8.954 8.954 0 0 0 13 21a9 9 0 0 0 0-18z',
  trash: 'M6 19c0 1.1.9 2 2 2h8c1.1 0 2-.9 2-2V7H6v12zM19 4h-3.5l-1-1h-5l-1 1H5v2h14V4z',
  upload: 'M9 16h6v-6h4l-7-7-7 7h4v6zm-4 2h14v2H5v-2z',
  download: 'M19 9h-4V3H9v6H5l7 7 7-7zM5 18v2h14v-2H5z',
  plus: 'M19 13h-6v6h-2v-6H5v-2h6V5h2v6h6v2z',
  zoomIn: 'M15.5 14h-.79l-.28-.27A6.471 6.471 0 0 0 16 9.5 6.5 6.5 0 1 0 9.5 16c1.61 0 3.09-.59 4.23-1.57l.27.28v.79l5 4.99L20.49 19l-4.99-5zm-6 0C7.01 14 5 11.99 5 9.5S7.01 5 9.5 5 14 7.01 14 9.5 11.99 14 9.5 14zm.5-7H9v2H7v1h2v2h1v-2h2V9h-2z',
  zoomOut: 'M15.5 14h-.79l-.28-.27A6.471 6.471 0 0 0 16 9.5 6.5 6.5 0 1 0 9.5 16c1.61 0 3.09-.59 4.23-1.57l.27.28v.79l5 4.99L20.49 19l-4.99-5zm-6 0C7.01 14 5 11.99 5 9.5S7.01 5 9.5 5 14 7.01 14 9.5 11.99 14 9.5 14zM7 9h5v1H7z',
  fitHeight: 'M13 6.99h3L12 3 8 6.99h3v10.02H8L12 21l4-3.99h-3z',
  fitWidth: 'M17 13v3l4-4-4-4v3H7V8l-4 4 4 4v-3z',
  fullscreen: 'M7 14H5v5h5v-2H7v-3zm-2-4h2V7h3V5H5v5zm12 7h-3v2h5v-5h-2v3zM14 5v2h3v3h2V5h-5z',
  layers: 'M11.99 18.54l-7.37-5.73L3 14.07l9 7 9-7-1.63-1.27-7.38 5.74zM12 16l7.36-5.73L21 9l-9-7-9 7 1.63 1.27L12 16z',
  info: 'M11 7h2v2h-2zm0 4h2v6h-2zm1-9C6.48 2 2 6.48 2 12s4.48 10 10 10 10-4.48 10-10S17.52 2 12 2zm0 18c-4.41 0-8-3.59-8-8s3.59-8 8-8 8 3.59 8 8-3.59 8-8 8z',
};
function icon(name) {
  const NS = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(NS, 'svg'), path = document.createElementNS(NS, 'path');
  svg.setAttribute('viewBox', '0 0 24 24'); svg.setAttribute('aria-hidden', 'true'); svg.setAttribute('class', 'ic');
  path.setAttribute('d', ICONS[name]); svg.append(path);
  return svg;
}
function store(get, val) {
  try {
    if (get) return localStorage.getItem(STORE_KEY) || (shortName() === 'BSCE' ? localStorage.getItem(OLD_STORE_KEY) : null);
    if (val === null) { localStorage.removeItem(STORE_KEY); if (shortName() === 'BSCE') localStorage.removeItem(OLD_STORE_KEY); }
    else localStorage.setItem(STORE_KEY, val);
  } catch (e) { return null; }
}
function today() { const d = new Date(); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); }
function banner(msg, isError) {
  const b = $('#banner'); if (!b) return;
  b.textContent = msg; b.className = 'banner show' + (isError ? ' error' : '');
  clearTimeout(banner.t); banner.t = setTimeout(() => { b.className = 'banner'; }, 7000);
}
function download(name, text, type) {
  const blob = new Blob([text], { type: type || 'application/octet-stream' });
  const a = el('a', { href: URL.createObjectURL(blob), download: name });
  document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 4000);
}

/* ---------- Course codes ---------- */
// "ce454", "CE 454", "CE A454", "CE A454" -> "CE A454". Codes like SS1, TE2, FA stay as typed (upper case).
function normCode(s) {
  if (!s) return '';
  let t = String(s).replace(/[ \s]+/g, ' ').trim().toUpperCase();
  const m = t.match(/^([A-Z]{2,4})\s*A?\s*(\d{3}[A-Z]?|\dXX)$/);
  if (m) t = m[1] + ' A' + m[2];
  return t;
}
let CANON = {};
function rebuildCanon() {
  CANON = {};
  for (const g of DATA.equivalents || []) {
    const list = g.map(normCode).filter(Boolean);
    for (const c of list) CANON[c] = list[0];
  }
}
const canon = c => CANON[c] || c;
// A GER code typed on its own (HU) stands for "a class from that list, not chosen yet".
// Plans made before the lists used numbered codes (HU1, SS2); they mean the same.
function gerPlaceholder(code) {
  if (!code) return null;
  const lists = GERS();
  return lists.find(g => g.code === code) || lists.find(g => code.startsWith(g.code) && /^\d+$/.test(code.slice(g.code.length))) || null;
}
const gerCredits = g => (g.credits == null || g.credits === '' ? 3 : Number(g.credits) || 0);
function course(code) {
  const c = DATA.courses[code] || DATA.courses[canon(code)];
  if (c) return c;
  const g = gerPlaceholder(code);
  return g ? { name: g.name || g.code, credits: gerCredits(g), terms: [] } : null;
}
// Terms a course runs in, as letters: F (Fall), S (Spring), R (Summer). An empty list means not set, so it is never flagged.
// Files before 7.2 had offered: 'F' (Fall only), 'S' (Spring only) or '' (Fall & Spring); they convert here.
function courseTerms(c) {
  if (!c) return [];
  if (Array.isArray(c.terms)) return c.terms;
  return c.offered === 'F' ? ['F'] : c.offered === 'S' ? ['S'] : ['F', 'S'];
}
function setCourseTerms(c, terms) {
  c.terms = ['F', 'S', 'R'].filter(t => terms.includes(t));
  delete c.offered;
}
for (const k in DATA.courses) setCourseTerms(DATA.courses[k], courseTerms(DATA.courses[k]));
// ['S', 'R'] -> "Spring and Summer"; ['F', 'S', 'R'] -> "Fall, Spring and Summer".
function termsText(terms) {
  const w = terms.map(t => TERM_WORD[t]);
  return w.length < 2 ? w.join('') : w.slice(0, -1).join(', ') + ' and ' + w[w.length - 1];
}
// "F", "fs", "S R", "Fall, Summer", "Su" -> ['F', 'R'] etc. Blank -> Fall and Spring.
function parseTerms(text) {
  const t = String(text || '').toUpperCase();
  if (!t.trim()) return ['F', 'S'];
  const out = new Set();
  for (const w of t.split(/[^A-Z]+/).filter(Boolean)) {
    if (/^(FALL|FA)$/.test(w)) out.add('F');
    else if (/^(SPRING|SP)$/.test(w)) out.add('S');
    else if (/^(SUMMER|SU|SUM)$/.test(w)) out.add('R');
    else for (const ch of w) if (ch === 'F' || ch === 'S' || ch === 'R') out.add(ch);
  }
  return ['F', 'S', 'R'].filter(x => out.has(x));
}
// Prerequisites: the courses that have to be scheduled in an earlier term. "CE123, ce 545" -> ['CE A123', 'CE A545'].
function parsePrereqs(text) {
  return [...new Set(String(text || '').split(/[,;]/).map(normCode).filter(Boolean))];
}
const coursePrereqs = c => (c && Array.isArray(c.prereqs) ? c.prereqs.map(normCode).filter(Boolean) : []);
const anyPrereqs = () => Object.values(DATA.courses).some(c => coursePrereqs(c).length > 0);
function setCoursePrereqs(c, list) {
  if (list.length) c.prereqs = list; else delete c.prereqs;
}
/* ---------- GER lists a course is on ---------- */
// The codes of the lists a course is on, in the order of the lists. An old or new number of the course counts.
const onList = (g, code) => (g.courses || []).some(k => canon(normCode(k)) === canon(code));
const gersOf = code => GERS().filter(g => onList(g, code)).map(g => g.code);
// Puts a course on exactly these lists.
function setCourseGers(code, codes) {
  for (const g of GERS()) {
    if (codes.includes(g.code)) { if (!onList(g, code)) (g.courses = g.courses || []).push(code); }
    else if (onList(g, code)) g.courses = g.courses.filter(k => canon(normCode(k)) !== canon(code));
  }
}
/* ---------- Groups a course is in ---------- */
const inGroup = (list, code) => (list || []).some(k => canon(normCode(k)) === canon(code));
// The group a course is an elective of, or null. An old or new number of the course counts.
const electiveGroup = code => GROUPS().find(d => inGroup(d.electives, code)) || null;
// Makes a course an elective of this group only (null: of none).
function setElectiveGroup(code, d) {
  for (const x of GROUPS()) if (x !== d && inGroup(x.electives, code)) x.electives = x.electives.filter(k => canon(normCode(k)) !== canon(code));
  if (d && !inGroup(d.electives, code)) d.electives.push(code);
}
// What is wrong with the course numbers in a group's codes (main courses) or electives, one sentence each, for the
// red borders on the Courses tab: a number that is not in the course list; one that is in another group, or in
// this group's other field (a course counts for one group only); and a main course with no box on a year's chart,
// since a group's course counts by covering its box.
function groupProblems(d, field) {
  const out = [], item = RU().groupItem;
  for (const code of d[field] || []) {
    if (!DATA.courses[code] && !DATA.courses[canon(code)]) out.push(`${code} is not in the course list.`);
    for (const x of GROUPS()) for (const f of ['codes', 'electives']) {
      if ((x === d && f === field) || !inGroup(x[f], code)) continue;
      const what = f === 'codes' ? 'a main course' : 'an elective';
      out.push(x === d ? `${code} is also ${what} of this ${item}.` : `${code} is also ${what} of ${x.name || 'another ' + item}.`);
    }
    if (field !== 'codes') continue;
    const none = Object.keys(DATA.catalogs).sort().filter(k => !DATA.catalogs[k].boxes.some(b => !b.te && b.ger == null && (b.req || []).some(alt => alt.some(c => canon(normCode(c)) === canon(code)))));
    const years = Object.keys(DATA.catalogs).length;
    if (none.length) out.push(none.length === years && years > 1 ? `${code} has no box on any chart, so it can't count.`
      : `${code} has no box on the ${none.map(k => DATA.catalogs[k].label).join(', ')} chart${none.length > 1 ? 's' : ''}, so it can't count there.`);
  }
  return out;
}
// A group needs a name of its own: the summary and the rules tell groups apart by name.
function groupNameProblem(d) {
  const n = String(d.name || '').trim().toLowerCase();
  if (!n) return `A ${RU().groupItem} needs a name.`;
  return GROUPS().some(x => x !== d && String(x.name || '').trim().toLowerCase() === n) ? `Another ${RU().groupItem} has this name.` : '';
}
// "hu, akns" or "Humanities; Social Sciences" -> the codes of those lists, and what matched no list.
function parseGerCodes(text) {
  const lists = GERS(), codes = [], unknown = [];
  const put = g => { if (!codes.includes(g.code)) codes.push(g.code); };
  for (const part of String(text || '').split(/[,;/|\n]+/).map(x => x.trim()).filter(Boolean)) {
    const named = lists.find(g => (g.name || '').toUpperCase() === part.toUpperCase());
    if (named) { put(named); continue; }
    const words = part.toUpperCase().split(/\s+/);
    if (!words.some(w => lists.some(g => g.code === w))) { unknown.push(part); continue; }
    for (const w of words) { const g = lists.find(x => x.code === w); if (g) put(g); else unknown.push(w); }
  }
  return { codes, unknown };
}

/* ---------- Importing courses from a file ---------- */
// A course number anywhere in a piece of text: "PHIL A201", "phil 201", "ENGL121".
const CODE_RE = /\b([A-Za-z]{2,4})[ \t]*[Aa]?[ \t]*(\d{3}[A-Za-z]?)\b/g;
const CODE_ONE = new RegExp(CODE_RE.source);
const tidyCell = t => String(t == null ? '' : t).replace(/ /g, ' ').trim();
// Text from a .csv file, or copied from a spreadsheet: rows of cells. The cells are separated by tabs, commas or
// semicolons, whichever the text uses most; a cell in double quotes can hold the separator or a line break.
// An empty line stays as an empty row, so a row's place in the list is its line in the file.
function parseDelimited(text) {
  text = String(text || '').replace(/^﻿/, '').replace(/\r\n?/g, '\n');
  const count = d => { let n = 0, q = false; for (const ch of text.slice(0, 20000)) { if (ch === '"') q = !q; else if (ch === d && !q) n++; } return n; };
  const best = ['\t', ',', ';'].map(d => [d, count(d)]).sort((a, b) => b[1] - a[1])[0];
  const sep = best[1] ? best[0] : '\t';
  const rows = [];
  let row = [], cell = '', q = false;
  const endCell = () => { row.push(tidyCell(cell)); cell = ''; };
  const endRow = () => { endCell(); while (row.length && !row[row.length - 1]) row.pop(); rows.push(row); row = []; };
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (q) { if (ch !== '"') cell += ch; else if (text[i + 1] === '"') { cell += '"'; i++; } else q = false; }
    else if (ch === '"' && !cell.trim()) { q = true; cell = ''; }
    else if (ch === sep) endCell();
    else if (ch === '\n') endRow();
    else cell += ch;
  }
  if (cell || row.length) endRow();
  while (rows.length && !rows[rows.length - 1].length) rows.pop();
  return rows;
}
// Pasted or typed text. Course numbers and nothing else, in any arrangement ("PHIL A201, PHIL A211; ENGL A121"),
// make one row each; anything else is read as a table.
function rowsFromText(text) {
  text = String(text || '');
  const found = [...text.matchAll(CODE_RE)];
  if (found.length && !text.replace(CODE_RE, '').replace(/[\s,;|/&+]+/g, '')) return found.map(m => [m[0]]);
  return parseDelimited(text);
}
// A text file as Excel saves it: UTF-8, "Unicode text" (UTF-16) or, from older versions, Windows-1252.
function decodeText(bytes) {
  if (bytes[0] === 0xFF && bytes[1] === 0xFE) return new TextDecoder('utf-16le').decode(bytes);
  if (bytes[0] === 0xFE && bytes[1] === 0xFF) return new TextDecoder('utf-16be').decode(bytes);
  try { return new TextDecoder('utf-8', { fatal: true }).decode(bytes); }
  catch (e) { return new TextDecoder('windows-1252').decode(bytes); }
}

// An .xlsx workbook is a zip of XML files. This reads the cells as text, with the browser's own unzipping, so the
// tool still needs nothing but this one file.
const BAD_XLSX = 'This file could not be read as an Excel workbook. Save it again as Excel Workbook (.xlsx) or CSV and import that file.';
function zipIndex(bytes) {
  const v = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let e = bytes.length - 22;
  while (e >= 0 && v.getUint32(e, true) !== 0x06054b50) e--;
  if (e < 0) throw new Error(BAD_XLSX);
  const files = {};
  let p = v.getUint32(e + 16, true);
  for (let i = v.getUint16(e + 10, true); i > 0; i--) {
    if (p + 46 > bytes.length || v.getUint32(p, true) !== 0x02014b50) throw new Error(BAD_XLSX);
    const nameLen = v.getUint16(p + 28, true);
    const name = new TextDecoder().decode(bytes.subarray(p + 46, p + 46 + nameLen)).replace(/\\/g, '/').toLowerCase();
    files[name] = { method: v.getUint16(p + 10, true), size: v.getUint32(p + 20, true), at: v.getUint32(p + 42, true) };
    p += 46 + nameLen + v.getUint16(p + 30, true) + v.getUint16(p + 32, true);
  }
  return { v, files };
}
async function zipText(bytes, zip, name) {
  const f = zip.files[name.toLowerCase()];
  if (!f) return null;
  const start = f.at + 30 + zip.v.getUint16(f.at + 26, true) + zip.v.getUint16(f.at + 28, true);
  const raw = bytes.subarray(start, start + f.size);
  if (f.method === 0) return new TextDecoder().decode(raw);
  if (f.method !== 8) throw new Error(BAD_XLSX);
  const out = await new Response(new Blob([raw]).stream().pipeThrough(new DecompressionStream('deflate-raw'))).arrayBuffer();
  return new TextDecoder().decode(out);
}
const xmlText = s => String(s)
  .replace(/&(#[xX][0-9a-fA-F]+|#\d+|lt|gt|amp|quot|apos);/g, (m, e) => (e[0] !== '#' ? { lt: '<', gt: '>', amp: '&', quot: '"', apos: "'" }[e]
    : String.fromCodePoint(/^#x/i.test(e) ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10))))
  .replace(/_x([0-9A-Fa-f]{4})_/g, (m, h) => String.fromCharCode(parseInt(h, 16)));
const xmlAttr = (attrs, name) => { const m = String(attrs).match(new RegExp('(?:^|\\s)' + name + '="([^"]*)"')); return m ? xmlText(m[1]) : null; };
// The text of a cell or shared string: one <t>, or several in runs. Phonetic guides (rPh) are not part of it.
const xmlRuns = s => [...String(s).replace(/<rPh\b[\s\S]*?<\/rPh>/g, '').matchAll(/<t\b[^>]*?(?:\/>|>([\s\S]*?)<\/t>)/g)].map(m => xmlText(m[1] || '')).join('');
function xlsxRows(xml, shared) {
  const rows = [];
  let next = 0;
  for (const rm of xml.matchAll(/<row\b([^>]*?)(?:\/>|>([\s\S]*?)<\/row>)/g)) {
    const ri = Number(xmlAttr(rm[1], 'r')) - 1;
    const at = ri >= 0 ? ri : next;
    next = at + 1;
    const cells = [];
    let ci = 0;
    for (const cm of (rm[2] || '').matchAll(/<c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g)) {
      const ref = (xmlAttr(cm[1], 'r') || '').match(/^[A-Za-z]+/);
      if (ref) ci = [...ref[0].toUpperCase()].reduce((n, ch) => n * 26 + ch.charCodeAt(0) - 64, 0) - 1;
      const t = xmlAttr(cm[1], 't'), body = cm[2] || '';
      const vm = body.match(/<v\b[^>]*?(?:\/>|>([\s\S]*?)<\/v>)/), v = vm && vm[1] != null ? xmlText(vm[1]) : '';
      let text;
      if (t === 'inlineStr' || (!vm && body.includes('<is'))) text = xmlRuns(body);
      else if (t === 's') text = shared[Number(v)] || '';
      else if (t === 'b') text = v === '1' ? 'TRUE' : 'FALSE';
      else if (t === 'e') text = '';
      else if (t === 'str' || v === '' || isNaN(Number(v))) text = v;
      else text = String(Number(v));   // a number: 3, not 3.0
      cells[ci++] = tidyCell(text);
    }
    for (let i = 0; i < cells.length; i++) if (cells[i] == null) cells[i] = '';
    while (cells.length && !cells[cells.length - 1]) cells.pop();
    rows[at] = cells;
  }
  for (let i = 0; i < rows.length; i++) if (!rows[i]) rows[i] = [];
  while (rows.length && !rows[rows.length - 1].length) rows.pop();
  return rows;
}
async function readXlsx(bytes) {
  const zip = zipIndex(bytes);
  // Some programs write every tag with a prefix (<x:row>); the reading below goes by the plain names.
  const read = async name => { const t = await zipText(bytes, zip, name); return t == null ? null : t.replace(/<(\/?)[A-Za-z][\w.-]*:/g, '<$1'); };
  const wb = await read('xl/workbook.xml');
  if (wb == null) throw new Error(BAD_XLSX);
  const rels = {};
  for (const m of ((await read('xl/_rels/workbook.xml.rels')) || '').matchAll(/<Relationship\b([^>]*?)\/?>/g)) rels[xmlAttr(m[1], 'Id')] = xmlAttr(m[1], 'Target');
  const shared = [...((await read('xl/sharedStrings.xml')) || '').matchAll(/<si\b[^>]*?(?:\/>|>([\s\S]*?)<\/si>)/g)].map(m => xmlRuns(m[1] || ''));
  const sheets = [];
  let i = 0;
  for (const m of wb.matchAll(/<sheet\b([^>]*?)\/?>/g)) {
    i++;
    const target = rels[xmlAttr(m[1], 'r:id')] || `worksheets/sheet${i}.xml`;
    const xml = await read(target.startsWith('/') ? target.slice(1) : 'xl/' + target);
    if (xml != null) sheets.push({ name: xmlAttr(m[1], 'name') || `Sheet ${i}`, rows: xlsxRows(xml, shared) });
  }
  if (!sheets.length) throw new Error(BAD_XLSX);
  return sheets;
}
// The bytes of a chosen file -> its sheets, each a list of rows of text cells. A text file has one sheet.
async function readTable(bytes) {
  bytes = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  if (bytes[0] === 0x50 && bytes[1] === 0x4B) return { kind: 'excel', sheets: await readXlsx(bytes) };
  if (bytes[0] === 0xD0 && bytes[1] === 0xCF && bytes[2] === 0x11 && bytes[3] === 0xE0)
    throw new Error('This is an older Excel file (.xls), or one protected with a password. Open it in Excel, choose Save As, pick Excel Workbook (.xlsx) or CSV, and import that file.');
  return { kind: 'text', sheets: [{ name: '', rows: rowsFromText(decodeText(bytes)) }] };
}

// What a column can hold. "dept" is for files that keep the subject (PHIL) and the number (A201) apart.
const IMPORT_FIELDS = ['code', 'dept', 'name', 'credits', 'terms', 'prereqs', 'gers', 'te'];
// Column names, checked in this order: "Course Title" is a name and "Credit Hours" are credits, not a course number.
// The first pattern a column name matches says what the column holds. "elective" comes before "list", so a column
// named "On elective list" is the elective list, not a GER list. The program's own names for its GER lists and its
// electives (the column names of the Courses tab, and of an exported file) are read as those columns too.
const IMPORT_HEADS = [
  ['prereqs', /pre-?req|requisite/], ['te', /elective/], ['gers', /\bger\b|gen(eral)?\.? ?ed|attribute|\blists?\b/],
  ['terms', /term|semester|offered|offering/], ['credits', /credit|^cr\.?$|^hrs?\.?$|hours|units/],
  ['dept', /^(subject|subj\.?|dept\.?|department|prefix)( code)?$/], ['name', /title|name|description/],
  ['code', /course|class|number|^no\.?$|^num\.?$|^#$|code|catalog/]];
// "Fall, Spring", "F/S", "FSR", "Summer only" -> ['F', 'S'] etc.; null when it is something else ("As demand warrants").
function readTerms(text) {
  const words = String(text || '').toUpperCase().split(/[^A-Z]+/).filter(w => w && !/^(AND|OR|ONLY|SEMESTERS?|TERMS?)$/.test(w));
  if (!words.length || !words.every(w => /^(FALL|FA|SPRING|SP|SUMMER|SUM|SU|[FSR]+)$/.test(w))) return null;
  return parseTerms(words.join(' '));
}
// Looks at a sheet and says whether its first row holds column names, and which column holds what:
// { header, cols: { code: 0, name: 1, ... } }. Column names decide where there are any; otherwise the cells do.
function guessColumns(rows) {
  const first = rows.findIndex(r => r.some(Boolean)), cols = {};
  if (first < 0) return { header: false, cols };
  const head = rows[first].map(c => String(c || '').toLowerCase().replace(/\s+/g, ' ').trim());
  const field = h => { const f = IMPORT_HEADS.find(([, re]) => re.test(h)); return h === RU().gerLabel.toLowerCase() ? 'gers' : h === electiveOne() ? 'te' : f ? f[0] : ''; };
  const header = !rows[first].some(c => CODE_ONE.test(c)) && head.some(h => h && field(h));
  if (header) head.forEach((h, i) => { const f = h && field(h); if (f && !(f in cols)) cols[f] = i; });
  const data = rows.slice(header ? first + 1 : first).filter(r => r.some(Boolean)).slice(0, 40);
  const width = Math.max(0, ...data.map(r => r.length));
  const cells = i => data.map(r => r[i] || '').filter(Boolean);
  const share = (i, ok) => { const c = cells(i); return c.length ? c.filter(ok).length / c.length : 0; };
  // The leftmost unused column where most cells pass the test.
  const pick = (f, ok) => {
    if (f in cols) return;
    let at = -1, top = 0.6;
    for (let i = 0; i < width; i++) if (!Object.values(cols).includes(i)) { const s = share(i, ok); if (s > top || (s === top && at < 0)) { at = i; top = s; } }
    if (at >= 0) cols[f] = at;
  };
  pick('code', c => new RegExp('^' + CODE_RE.source).test(c));
  if (!('code' in cols)) {
    for (let i = 0; i + 1 < width; i++) {
      if (share(i, c => /^[A-Za-z]{2,4}$/.test(c)) >= 0.6 && share(i + 1, c => /^[Aa]?\d{3}[A-Za-z]?$/.test(c)) >= 0.6) { cols.dept = i; cols.code = i + 1; break; }
    }
  }
  if (!header) {
    pick('credits', c => /^\d{1,2}(\.\d+)?$/.test(c) && Number(c) <= 12);
    pick('terms', c => !!readTerms(c));
    // The name is the wordiest column that is left.
    let at = -1, top = 6;
    for (let i = 0; i < width; i++) {
      if (Object.values(cols).includes(i) || share(i, c => /[A-Za-z]{3}/.test(c)) < 0.6) continue;
      const len = cells(i).reduce((n, c) => n + c.length, 0) / cells(i).length;
      if (len > top) { at = i; top = len; }
    }
    if (at >= 0) cols.name = at;
  }
  return { header, cols };
}

// Checks the rows of a file against the course list and says what importing them would do, without doing it.
//   opts.header   the first row holds column names
//   opts.cols     which column holds what: { code: 0, name: 1, credits: 2, terms: 3, prereqs: 4, gers: 5, te: 6, dept: 7 }
//   opts.list     code of a GER list to put every course on
//   opts.prune    with list: classes on the list that are not in the file come off it
//   opts.replace  a course already in the course list takes the file's values (otherwise it keeps its own)
//   opts.terms    the terms a new course gets when the file has none for it
//   opts.omit     the rows (by their number in the file) to leave out, though they would add or change a course
// Returns { rows, counts, off, list }. A row is { n (its row in the file), code, status, set, add, notes, omit }:
//   status  new | update (in the course list, and something changes) | same | dup (repeats an earlier row) | skip
//   set     the values that will be written; add: the GER lists the course goes on; notes: what to look at
//   omit    true for a row that is left out. It keeps its status, and counts as "omit" in counts.
function planImport(rows, opts) {
  const o = Object.assign({ header: false, cols: {}, list: '', prune: false, replace: false, terms: ['F', 'S'], omit: [] }, opts);
  const L = RU().gerLabel, list = GERS().find(g => g.code === o.list) || null;
  const at = (r, f) => (o.cols[f] == null || o.cols[f] === '' ? '' : String(r[o.cols[f]] == null ? '' : r[o.cols[f]]).replace(/\s+/g, ' ').trim());
  const has = f => o.cols[f] != null && o.cols[f] !== '';
  const filled = r => r.some(c => String(c == null ? '' : c).trim());
  const first = rows.findIndex(filled);
  const out = [], seen = {};
  rows.forEach((r, i) => {
    if (!filled(r) || (o.header && i === first)) return;
    const res = { n: i + 1, code: '', status: 'skip', set: {}, add: [], notes: [] };
    out.push(res);
    const cell = at(r, 'code'), where = at(r, 'dept') ? `${at(r, 'dept')} ${cell}` : cell;
    // A number that is in the course list as it stands is that course, a placeholder such as TE1 included.
    const own = DATA.courses[normCode(where)] ? normCode(where) : '';
    const m = own ? null : where.match(CODE_ONE);
    if (!own && !m) { res.notes.push(where ? `No course number in "${where.slice(0, 40)}".` : 'No course number.'); return; }
    const typed = own || normCode(m[0]);
    res.code = DATA.courses[typed] ? typed : DATA.courses[canon(typed)] ? canon(typed) : typed;
    if (res.code !== typed) res.notes.push(`${typed} is an older number of ${res.code}.`);
    const f = res.file = { name: '', credits: null, terms: null, prereqs: [], gers: [], te: false };
    // A cell with the number and the title together: "MUS A121 - Music Appreciation".
    f.name = has('name') ? at(r, 'name') : has('dept') || own ? '' : cell.slice(m.index + m[0].length).replace(/^[\s,;:.–—-]+|[\s,;:]+$/g, '');
    const cr = at(r, 'credits');
    if (cr) { const n = cr.match(/\d+(\.\d+)?/); if (n) f.credits = Number(n[0]); else res.notes.push(`Credits "${cr}" is not a number.`); }
    const tm = at(r, 'terms');
    if (tm) { f.terms = readTerms(tm); if (!f.terms) res.notes.push(`Terms "${tm}" not understood.`); }
    const pre = at(r, 'prereqs');
    if (pre) {
      f.prereqs = [...new Set([...pre.matchAll(CODE_RE)].map(x => normCode(x[0])))].filter(x => canon(x) !== canon(res.code));
      if (!f.prereqs.length) res.notes.push(`No course numbers in the prerequisites "${pre.slice(0, 40)}".`);
      else if (/\bor\b|concurrent|co-?req/i.test(pre)) res.notes.push('The prerequisites say "or" or "concurrent". Every course listed has to be in an earlier term, so check them.');
    }
    const gr = parseGerCodes(at(r, 'gers'));
    f.gers = gr.codes;
    if (gr.unknown.length) res.notes.push(`No ${L} list is called ${gr.unknown.join(', ')}.`);
    f.te = /^(y|yes|x|true|1)$/i.test(at(r, 'te'));
    // The same course on an earlier row: that row is the one used. Its lists, and anything it lacks, are taken from this one.
    // A repeat is a row for the same course of the list. An old number that is in the list as a course of its own
    // (older charts use it) is not a repeat of its new number.
    const was = seen[res.code];
    if (was) {
      res.status = 'dup';
      const w = was.file, diff = [];
      if (f.name && w.name && f.name !== w.name) diff.push('name');
      if (f.credits != null && w.credits != null && f.credits !== w.credits) diff.push('credits');
      res.notes.push(diff.length ? `Same course as row ${was.n}, with a different ${diff.join(' and ')}. Row ${was.n} is used.` : `Same course as row ${was.n}.`);
      was.notes.push(diff.length ? `Row ${res.n} repeats this course with a different ${diff.join(' and ')}. This row is used.` : `Row ${res.n} repeats this course.`);
      w.name = w.name || f.name; if (w.credits == null) w.credits = f.credits; w.terms = w.terms || f.terms;
      if (!w.prereqs.length) w.prereqs = f.prereqs;
      w.te = w.te || f.te; w.gers = [...new Set([...w.gers, ...f.gers])];
      return;
    }
    seen[res.code] = res;
  });
  for (const res of Object.values(seen)) {
    const f = res.file, cur = DATA.courses[res.code], on = gersOf(res.code);
    res.add = [...new Set([...(list ? [list.code] : []), ...f.gers])].filter(c => !on.includes(c));
    if (!cur) {
      res.status = 'new';
      res.set = { name: f.name, credits: f.credits == null ? 3 : f.credits, terms: f.terms || o.terms.slice() };
      if (f.prereqs.length) res.set.prereqs = f.prereqs;
      if (f.te) res.set.te = true;
      if (!f.name) res.notes.push('No name.');
      continue;
    }
    // Already in the course list. A value the list lacks is filled in; one that differs is kept or replaced, as asked.
    const differs = (key, here, there, lacks, value) => {
      if (lacks || o.replace) res.set[key] = value;
      else res.notes.push(`${here}; the file has ${there}.`);
    };
    const words = t => (t.length ? termsText(t) : 'not set');
    if (f.name && f.name !== (cur.name || '')) differs('name', `Name here is "${cur.name}"`, `"${f.name}"`, !cur.name, f.name);
    if (f.credits != null && f.credits !== Number(cur.credits)) differs('credits', `Credits here are ${cur.credits}`, f.credits, cur.credits == null || cur.credits === '', f.credits);
    if (f.terms && f.terms.join() !== courseTerms(cur).join()) differs('terms', `Terms here are ${words(courseTerms(cur))}`, words(f.terms), false, f.terms);
    if (f.prereqs.length && f.prereqs.join() !== coursePrereqs(cur).join())
      differs('prereqs', `Prerequisites here are ${coursePrereqs(cur).join(', ')}`, f.prereqs.join(', '), !coursePrereqs(cur).length, f.prereqs);
    if (f.te && !cur.te) differs('te', 'Not on the elective list here', 'it on the list', false, true);
    res.status = Object.keys(res.set).length || res.add.length ? 'update' : 'same';
  }
  const counts = { new: 0, update: 0, same: 0, dup: 0, skip: 0, omit: 0 }, omit = new Set(o.omit.map(Number));
  for (const r of out) {
    if (omit.has(r.n) && (r.status === 'new' || r.status === 'update')) r.omit = true;
    counts[r.omit ? 'omit' : r.status]++;
  }
  const inFile = new Set(Object.keys(seen).map(canon));
  const off = list && o.prune ? (list.courses || []).filter(k => !inFile.has(canon(normCode(k)))) : [];
  return { rows: out, counts, off, list: list ? list.code : '' };
}
// Carries out what planImport() described.
function applyImport(p) {
  for (const r of p.rows) {
    if (r.omit || (r.status !== 'new' && r.status !== 'update')) continue;
    const c = DATA.courses[r.code] || (DATA.courses[r.code] = { name: '', terms: [], credits: 3 });
    if ('name' in r.set) c.name = r.set.name;
    if ('terms' in r.set) setCourseTerms(c, r.set.terms);
    if ('credits' in r.set) c.credits = r.set.credits;
    if ('prereqs' in r.set) setCoursePrereqs(c, r.set.prereqs);
    if (r.set.te) c.te = true;
    if (r.add.length) setCourseGers(r.code, [...gersOf(r.code), ...r.add]);
  }
  const list = GERS().find(g => g.code === p.list);
  if (list && p.off.length) list.courses = list.courses.filter(k => !p.off.includes(k));
}

/* ---------- Exporting the course list ---------- */
// The whole course list as a CSV file, one row per course in course-number order, whatever the filters show.
// The columns are the ones on the Courses tab, with the terms in one cell ("Fall, Spring"), so Import from a file
// reads the file back. It starts with a byte order mark: without one, Excel reads UTF-8 as Windows-1252.
const csvCell = v => { const t = String(v == null ? '' : v); return /[",\r\n]|^\s|\s$/.test(t) ? '"' + t.replace(/"/g, '""') + '"' : t; };
function coursesCsv() {
  const lists = GERS(), withDisc = !!SR().teSubstitution, onLists = {};
  for (const g of lists) for (const k of g.courses || []) { const key = canon(normCode(k)); (onLists[key] = onLists[key] || []).push(g.code); }
  const head = ['Course', 'Name', 'Prerequisites', 'Terms', 'Credits', ...(lists.length ? [RU().gerLabel] : []), cap(electiveOne()),
    ...(withDisc ? [cap(RU().groupItem || 'group')] : [])];
  const rows = Object.keys(DATA.courses).sort().map(k => {
    const c = DATA.courses[k];
    return [k, c.name || '', coursePrereqs(c).join(', '), courseTerms(c).map(t => TERM_WORD[t]).join(', '), c.credits == null ? '' : c.credits,
      ...(lists.length ? [(onLists[canon(k)] || []).join(', ')] : []), c.te ? 'Yes' : '', ...(withDisc ? [(electiveGroup(k) || {}).name || ''] : [])];
  });
  return '\uFEFF' + [head, ...rows].map(r => r.map(csvCell).join(',')).join('\r\n') + '\r\n';
}

// What to offer under a Class cell for the text typed so far. An item is { head } (a caption) or
// { code, name, tags } (a choice; tags are the GER lists the class is on). Typing a GER code (HU) lists that
// GER's classes, with the code itself first for "not chosen yet". Part of a code or name offers the GER as one
// line (more: true; choosing it opens the list), then the courses that match by number or by a word of the name.
const squash = t => String(t).toUpperCase().replace(/\s+/g, '');
const SUGGEST_MAX = 40;
function suggest(text) {
  const q = String(text || '').trim().toUpperCase().replace(/\s+/g, ' '), qc = squash(q);
  if (!qc) return [];
  const tags = {};
  for (const g of GERS()) for (const c of g.courses || []) { const k = normCode(c); (tags[k] = tags[k] || []).push(g.code); }
  const opt = k => ({ code: k, name: (course(k) || {}).name || '', tags: tags[k] || [] });
  const out = [], open = gerPlaceholder(qc);
  for (const g of GERS()) {
    const name = g.name || g.code, list = [...new Set((g.courses || []).map(normCode).filter(Boolean))].sort();
    if (g === open) {
      out.push({ head: `${name}: choose a class, or leave ${g.code} if you haven't picked one yet` },
        { code: g.code, name: `${name}, not chosen yet`, tags: [] },
        ...list.map(opt).map(o => Object.assign(o, { tags: o.tags.filter(t => t !== g.code) })));   // only the other lists it counts for
    } else if (!open && (g.code.startsWith(qc) || (q.length > 2 && name.toUpperCase().startsWith(q)))) {
      out.push({ code: g.code, name: `${name}: ${list.length} ${list.length === 1 ? 'class' : 'classes'}`, tags: [], more: true });
    }
  }
  const shown = new Set(out.map(i => i.code));
  const keys = Object.keys(DATA.courses).sort().filter(k => !shown.has(k));
  // "ce 43" and "ce a43" both find CE A432.
  const byCode = keys.filter(k => squash(k).startsWith(qc) || squash(k).replace(/^([A-Z]+)A(?=\d)/, '$1').startsWith(qc));
  const words = k => ' ' + String(DATA.courses[k].name || '').toUpperCase().replace(/[^A-Z0-9]+/g, ' ');
  const byName = q.length > 2 ? keys.filter(k => !byCode.includes(k) && words(k).includes(' ' + q)) : [];
  const rest = [...byCode, ...byName].slice(0, SUGGEST_MAX);
  if (rest.length && out.length) out.push({ head: 'Courses' });
  return out.concat(rest.map(opt));
}
function isTEApproved(code) {
  if (code === 'TE1' || code === 'TE2' || code === 'TE') return true;
  const c = DATA.courses[code] || DATA.courses[canon(code)];
  if (c && c.te) return true;
  for (const k in DATA.courses) if (DATA.courses[k].te && canon(k) === canon(code)) return true;
  return false;
}
function looksLikeTE(code) {
  const m = code.match(/^([A-Z]{2,4}) A(\d)(\d\d)/);
  return !!(m && (RU().electiveDepts || []).includes(m[1]) && Number(m[2]) >= (Number(RU().electiveMinLevel) || 3));
}
function reqText(req) { return req.map(a => a.join(' + ')).join(' | '); }
function parseReq(text) {
  return String(text || '').split('|').map(a => a.split('+').map(normCode).filter(Boolean)).filter(a => a.length);
}

/* ---------- Plan state ---------- */
function emptyPlan(catalogKey) {
  const key = catalogKey || DATA.defaultCatalog;
  const cat = DATA.catalogs[key] || Object.values(DATA.catalogs)[0];
  const years = [];
  for (let i = 0; i < YEARS; i++) {
    const y = {};
    for (const t of TERMS) y[t] = Array.from({ length: ROWS }, () => ({ code: '', done: '' }));
    years.push(y);
  }
  return { name: '', id: '', advisor: '', date: today(), catalog: key, startYear: cat ? cat.startYear : new Date().getFullYear(), years, showCovers: true };
}
let plan = emptyPlan();

function termCode(yi, t) {
  const y = Number(plan.startYear) + yi + (t === 'fall' ? 0 : 1);
  return TERM_LETTER[t] + String(y % 100).padStart(2, '0');
}
function statusOf(done) {
  const d = String(done || '').trim().toUpperCase();
  return d === 'X' ? 'done' : d === 'IP' ? 'ip' : 'planned';
}

/* ---------- Boxes that fill in order ---------- */
// An elective box and a GER box do not name a course. The boxes of one kind on a chart (its elective boxes, or the
// boxes of one GER list) take the student's classes in term order: the box with the lowest fill order gets the
// earliest class. Boxes with the same number go from the top of the chart down, then left to right.
// The number is kept in te for an elective box and in slot for a GER box (none means 1).
const fillOrder = b => Math.max(1, Math.round(Number(b.te ? b.te : b.slot)) || 1);
const setFillOrder = (b, n) => { n = Math.max(1, Math.round(Number(n)) || 1); if (b.te) b.te = n; else if (n > 1) b.slot = n; else delete b.slot; };
const byFillOrder = (a, b) => fillOrder(a) - fillOrder(b) || a.y - b.y || a.x - b.x;
// The other boxes of b's kind on the chart.
const fillKin = (cat, b) => cat.boxes.filter(x => x !== b && (b.te ? !!x.te : !x.te && x.ger != null && x.ger === b.ger));
// The number for a box that joins them: one more than the highest.
const nextFillOrder = (cat, b) => Math.max(0, ...fillKin(cat, b).map(fillOrder)) + 1;


/* ---------- Rules engine ---------- */
function compute() {
  const cat = DATA.catalogs[plan.catalog];
  const warnings = [];
  const entries = [];
  plan.years.forEach((y, yi) => TERMS.forEach((t, ti) => y[t].forEach((r, ri) => {
    const code = normCode(r.code);
    if (!code) return;
    const c = course(code);
    const tc = termCode(yi, t);
    const terms = courseTerms(c);
    const wrong = terms.length > 0 && !terms.includes(TERM_LETTER[t]);
    // seq numbers the terms in time order: Fall, Spring, Summer of year 1, then Fall of year 2, and so on.
    entries.push({ code, canon: canon(code), course: c, status: wrong ? 'err' : statusOf(r.done), wrong, prereq: [], ger: gerPlaceholder(code),
      term: tc, seq: yi * 3 + ti, order: (yi * 3 + ti) * 100 + ri, yi, t, ri, credits: c ? Number(c.credits) || 0 : 0 });
  })));
  entries.sort((a, b) => a.order - b.order);

  // Prerequisites: each one has to be in an earlier term than the course (an old or new number of it counts).
  // A course with one that is missing, in the same term or later is shown in black, like a wrong term.
  const firstOf = {};
  for (const e of entries) if (!firstOf[e.canon]) firstOf[e.canon] = e;
  for (const e of entries) {
    for (const p of coursePrereqs(e.course)) {
      const first = firstOf[canon(p)];
      if (!first || first.seq >= e.seq) e.prereq.push({ code: p, term: first ? first.term : '', same: !!first && first.seq === e.seq });
    }
    if (e.prereq.length) e.status = 'err';
    // Warnings: error = must fix, warn = check with an advisor, info = a note. at = the plan row to jump to.
    const at = { yi: e.yi, t: e.t, ri: e.ri };
    if (!e.course) warnings.push({ kind: 'error', at, text: `${e.code} (${e.term}) is not in the course list, so it has no name or credits.` });
    if (e.wrong) warnings.push({ kind: 'error', at, text: `${e.code} is scheduled in ${e.term}, but it is offered ${termsText(courseTerms(e.course))} only.` });
    if (e.prereq.length === 1) {
      const p = e.prereq[0];
      warnings.push({ kind: 'error', at, text: `${e.code} is scheduled in ${e.term}, but its prerequisite ${p.code} is ${!p.term ? 'not in the plan' : p.same ? 'in the same term' : 'scheduled later, in ' + p.term}.` });
    } else if (e.prereq.length) {
      warnings.push({ kind: 'error', at, text: `${e.code} is scheduled in ${e.term}, but these prerequisites are not scheduled before it: ${e.prereq.map(p => `${p.code} (${!p.term ? 'not in the plan' : p.same ? 'same term' : p.term})`).join(', ')}.` });
    }
  }

  // Duplicates: the latest occurrence counts (a retake), others are flagged.
  const byCanon = {};
  for (const e of entries) (byCanon[e.canon] = byCanon[e.canon] || []).push(e);
  const dupSkip = new Set();
  for (const k in byCanon) {
    const list = byCanon[k];
    if (list.length > 1 && !/^TE\d?$/.test(k) && !list[0].ger) {
      list.slice(0, -1).forEach(e => dupSkip.add(e));
      warnings.push({ kind: 'warn', at: list[0], text: `${list[0].code} is entered ${list.length} times (${list.map(e => e.term).join(', ')}). Only the latest one, ${list[list.length - 1].term}, counts.` });
    }
  }
  const used = new Set();
  const boxes = cat ? cat.boxes : [];
  const result = boxes.map(() => null);

  // 1. Course boxes: pick the alternative with the most matched courses.
  boxes.forEach((b, bi) => {
    if (b.te || !b.req) return;
    let best = null;
    for (const alt of b.req) {
      const segs = alt.map(code => {
        const want = canon(normCode(code));
        const hits = entries.filter(e => e.canon === want && !used.has(e) && !dupSkip.has(e));
        return { code, entry: hits.length ? hits[hits.length - 1] : null };
      });
      const n = segs.filter(s => s.entry).length;
      if (n && (!best || n > best.n)) best = { n, segs };
    }
    if (best) {
      best.segs.forEach(s => s.entry && used.add(s.entry));
      result[bi] = { segs: best.segs };
    }
  });

  // 2. Disciplines (4 of 5), with overflow to the technical elective pool.
  const groups = cat ? GROUPS().filter(d => d.name.trim()) : [];
  const discOf = {};
  for (const d of groups) for (const c of d.codes) discOf[canon(normCode(c))] = d.name;
  const discHits = [];
  result.forEach((r, bi) => r && r.segs.forEach(s => {
    if (s.entry && discOf[s.entry.canon]) discHits.push({ disc: discOf[s.entry.canon], entry: s.entry, bi });
  }));
  discHits.sort((a, b) => a.entry.order - b.entry.order);
  const counted = {}, pool = [];
  for (const h of discHits) {
    if (!counted[h.disc]) counted[h.disc] = h;
    else { pool.push({ entry: h.entry, why: `second ${h.disc} course`, disc: h.disc }); result[h.bi].asTE = true; }
  }
  let countedList = Object.values(counted).sort((a, b) => a.entry.order - b.entry.order);
  while (countedList.length > pickN()) {
    const last = countedList.pop();
    delete counted[last.disc];
    pool.push({ entry: last.entry, why: `${ORD[pickN()] || (pickN() + 1) + 'th'} ${RU().groupItem || 'group'} (${last.disc})`, disc: last.disc });
    result[last.bi].asTE = true;
  }

  // 2b. GER boxes. Each GER fills its own boxes in term order, with the classes on its list or with its code
  // typed as a placeholder (HU = not chosen yet). A class that covers a course box stays there, and a class on
  // two lists fills a box of each. Classes beyond the boxes are left for the steps below.
  const gerOf = {};
  for (const g of GERS()) for (const c of g.courses || []) { const k = canon(normCode(c)); (gerOf[k] = gerOf[k] || []).push(g); }
  const free = entries.filter(e => !used.has(e) && !dupSkip.has(e));
  const gers = [];
  for (const g of GERS()) {
    const slots = boxes.map((b, bi) => ({ b, bi })).filter(x => x.b.ger === g.code)
      .sort((a, b) => byFillOrder(a.b, b.b));
    if (!slots.length) continue;
    const filled = free.filter(e => e.ger === g || (gerOf[e.canon] || []).includes(g)).slice(0, slots.length);
    filled.forEach((e, i) => { result[slots[i].bi] = { segs: [{ code: g.code, entry: e }], ger: g }; used.add(e); });
    gers.push({ ger: g, slots: slots.length, filled });
  }
  // 2c. GER courses: course boxes the chart marks as GER (purple on the UAA charts), such as WRTG A111. They are
  // reported with the GER boxes, in chart order. One counts once every part of its box (lecture and lab, say) is
  // scheduled: missing lists the parts that are not.
  const gerCourses = boxes.map((b, bi) => ({ b, bi })).filter(x => x.b.gerCourse && !x.b.te && x.b.ger == null && (x.b.req || []).length)
    .sort((p, q) => (Math.abs(p.b.y - q.b.y) > Math.min(p.b.h, q.b.h) / 2 ? p.b.y - q.b.y : p.b.x - q.b.x))
    .map(({ b, bi }) => {
      const segs = result[bi] ? result[bi].segs : b.req[0].map(code => ({ code, entry: null }));
      const first = segs.find(s => s.entry);
      return { box: b, code: first ? first.entry.code : segs[0].code, entry: first ? first.entry : null, missing: segs.filter(s => !s.entry).map(s => s.code) };
    });

  // 3. Technical electives: approved courses, TE1/TE2 codes, and overflow, in term order.
  const notOnChart = [];
  for (const e of entries) {
    if (used.has(e) || dupSkip.has(e)) continue;
    if (isTEApproved(e.code) || isTEApproved(e.canon)) pool.push({ entry: e, why: '' });
    else if (looksLikeTE(e.code)) {
      pool.push({ entry: e, why: '', unapproved: true });
      warnings.push({ kind: 'warn', at: e, text: `${e.code} (${e.term}) is not on the approved ${electiveOne()} list. Check with your advisor.` });
    } else notOnChart.push(e);
  }
  pool.sort((a, b) => a.entry.order - b.entry.order);
  const teBoxes = boxes.map((b, bi) => ({ b, bi })).filter(x => x.b.te).sort((a, b) => byFillOrder(a.b, b.b));

  // 3b. Elective substitution (special rule, e.g. UAA BSCE footnote 3): one group short, but N electives
  // (with enough credits) all in one group stand in for the missing group course.
  const discNames = groups.map(d => d.name);
  const need = Math.min(pickN(), discNames.length);
  const sub = SR().teSubstitution;
  let substitution = null, fill = pool;
  if (sub && need > 0 && Object.keys(counted).length === need - 1) {
    const n = Number(sub.electives) || 3, minCredits = Number(sub.credits) || 0;
    const electiveOf = {};
    for (const d of groups) for (const c of d.electives) electiveOf[canon(normCode(c))] = d.name;
    const discOfPick = p => p.disc || electiveOf[p.entry.canon] || '';
    const byDisc = {};
    for (const p of pool) { const d = discOfPick(p); if (d) (byDisc[d] = byDisc[d] || []).push(p); }
    let best = null;
    for (const d in byDisc) {
      const list = byDisc[d].slice(0, n);
      if (list.length < n || list.reduce((sum, p) => sum + p.entry.credits, 0) < minCredits) continue;
      const done = list[n - 1].entry.order;
      if (!best || done < best.done) best = { d, list, done };
    }
    if (best) {
      // Those electives fill the elective boxes first; the last one replaces the missing group course.
      const sp = best.list[n - 1];
      substitution = { disc: best.d, entry: sp.entry, label: sub.label || 'Substitution', electives: best.list.map(p => p.entry) };
      fill = [...best.list.slice(0, n - 1), ...pool.filter(p => !best.list.includes(p))];
      warnings.push({ kind: 'info', text: `${substitution.label}: ${best.list.map(p => p.entry.code).join(', ')} are all ${best.d} ${String(RU().electiveLabel).toLowerCase()}, so ${sp.entry.code} (${sp.entry.term}) replaces the missing ${RU().groupItem} course. ${sub.note || ''}`.trim() });
    } else if (pool.length >= n) {
      warnings.push({ kind: 'info', text: `${sub.label || 'Substitution'}: ${n} ${String(RU().electiveLabel).toLowerCase()} all in the same ${RU().groupItem} can replace the missing ${RU().groupItem} course. These are not all in one ${RU().groupItem}: ${pool.map(p => `${p.entry.code} (${discOfPick(p) || 'no ' + RU().groupItem + ' set'})`).join(', ')}.` });
    }
  }

  const assigned = [];
  fill.forEach((p, i) => {
    if (i < teBoxes.length) {
      result[teBoxes[i].bi] = { segs: [{ code: p.entry.code, entry: p.entry }], te: true, why: p.why };
      assigned.push(p);
    }
  });
  const extra = fill.slice(teBoxes.length);
  if (extra.length) warnings.push({ kind: 'warn', at: extra[0].entry, text: `More ${String(RU().electiveLabel).toLowerCase()} than ${RU().electiveShort} boxes. ${extra.map(p => `${p.entry.code} (${p.entry.term})`).join(', ')} ${extra.length > 1 ? 'do' : 'does'} not cover a box.` });
  if (notOnChart.length) warnings.push({ kind: 'info', text: `Not on this flow chart: ${notOnChart.map(e => `${e.code} (${e.term})`).join(', ')}.` });

  return { cat, entries, result, counted, discNames, need, substitution, gers, gerCourses, teAssigned: assigned, teSlots: teBoxes.length, extra, warnings,
    credits: entries.filter(e => !dupSkip.has(e)).reduce((s, e) => s + e.credits, 0) };
}

/* ---------- Layout ---------- */
const topbar = el('header', { class: 'topbar' });
const app = el('div', { class: 'app' });
const printView = el('div', { id: 'print-view', 'aria-hidden': 'true' });
document.body.append(topbar, app, printView);
const bannerEl = el('div', { id: 'banner', class: 'banner', role: 'status' });
document.body.append(bannerEl);

const sheets = {};
const tabsBar = el('nav', { class: 'tabs', 'aria-label': 'Sheets' });
function addSheet(key, label) {
  const s = el('section', { class: 'sheet', id: 'sheet-' + key });
  sheets[key] = s; app.append(s);
  tabsBar.append(el('button', { 'data-sheet': key, onclick: () => showSheet(key) }, label));
  return s;
}
function showSheet(key) {
  closeSuggest();
  for (const k in sheets) sheets[k].classList.toggle('active', k === key);
  tabsBar.querySelectorAll('button[data-sheet]').forEach(b => b.classList.toggle('active', b.dataset.sheet === key));
  topbar.classList.toggle('ed-mode', EDITOR && key !== 'plan');
  document.body.classList.toggle('plan-active', key === 'plan');
  if (key === 'plan') requestAnimationFrame(() => fitHeight());
  window.scrollTo(0, 0);
  if (key === 'flowcharts') renderEditorStage();
}

/* ---------- Dialogs (in-page, no browser pop-ups) ---------- */
// While a dialog is open, the page behind it does not scroll: a wheel or a key that reaches the end of the dialog
// would otherwise move the page. The page's scrollbar goes away with the scrolling; where it took up room
// (Windows), --page-bar keeps that room empty, so nothing on the page shifts.
function lockPage(on) {
  const root = document.documentElement;
  if (on && !root.classList.contains('modal-open')) root.style.setProperty('--page-bar', (window.innerWidth - root.clientWidth) + 'px');
  root.classList.toggle('modal-open', on);
  if (!on) root.style.removeProperty('--page-bar');
}
function dialog(opts) {
  return new Promise(resolve => {
    const prev = document.activeElement;
    const back = el('div', { class: 'modal-back' });
    const box = el('div', { class: 'modal' + (opts.wide ? ' wide' : '') + (opts.cls ? ' ' + opts.cls : ''), role: 'dialog', 'aria-modal': 'true', 'aria-labelledby': 'dlg-title' });
    const close = v => { back.remove(); lockPage(!!document.querySelector('.modal-back')); document.removeEventListener('keydown', onKey, true); if (prev && prev.focus) prev.focus({ preventScroll: true }); resolve(v); };
    const onKey = e => { if (e.key === 'Escape') { e.preventDefault(); close(null); } };
    if (opts.icon) box.append(el('div', { class: 'modal-icon ' + opts.icon }, opts.icon === 'warn' ? '!' : 'i'));
    box.append(el('h2', { id: 'dlg-title' }, opts.title));
    if (opts.body) box.append(typeof opts.body === 'string' ? el('div', { class: 'modal-body', html: opts.body }) : el('div', { class: 'modal-body' }, opts.body));
    const actions = el('div', { class: 'actions' });
    let focusBtn = null;
    for (const b of opts.buttons || [{ label: 'OK', value: true, primary: true }]) {
      // A button closes the dialog with its value, unless it has an action of its own (Back and Next in a dialog with steps).
      const btn = el('button', { class: [b.primary ? 'primary' : '', b.danger ? 'danger' : '', b.cls || ''].filter(Boolean).join(' '), onclick: () => (b.action ? b.action() : close(b.value)) }, b.label);
      if (b.primary || b.focus) focusBtn = focusBtn || btn;
      if (b.ref) b.ref(btn);
      actions.append(btn);
    }
    box.append(actions);
    back.append(box);
    if (!opts.keep) back.addEventListener('mousedown', e => { if (e.target === back) close(null); });
    document.addEventListener('keydown', onKey, true);
    document.body.append(back);
    lockPage(true);
    (opts.focus || focusBtn || actions.lastChild).focus();
  });
}

// Generic help text. A degree folder can ship its own (directions.html), which the build embeds as DATA.directionsDefault.
const DIRECTIONS = `
<p>Fill in the light grey boxes. Everything else updates on its own.</p>
<ol>
<li><b>Name, ID, Advisor, Date.</b> These print on your plan and are saved in your plan file only.</li>
<li><b>Catalog Year</b>, the year you entered the program. The matching flow chart appears on the left.</li>
<li><b>First Fall year</b>, in the top Fall Semester heading. It fills in from the catalog year; change it if you started a different year. The other years follow.</li>
<li><b>Class:</b> type the course number for each term. Spaces and the campus letter are optional, so <code>ABC 101</code> and <code>abc101</code> also work. The name and credits fill in. As you type, a list shows the courses that match by number or name; click one, or use the arrow keys and Enter.</li>
<li><b>Classes chosen from a list</b> (general education, for example): type the code of the requirement to see the classes that count for it, then choose one. If you haven't decided yet, leave the code itself in your plan and replace it later.</li>
<li><b>Completed:</b> <b>X</b> = completed (green on the chart), <b>IP</b> = in progress (yellow), blank = planned (red).</li>
</ol>
<h3>On the flow chart</h3>
<ul>
<li>Each course you schedule covers its box and shows the term, for example <b>F24</b> (Fall), <b>S25</b> (Spring) or <b>R25</b> (Summer).</li>
<li><b>Black</b> means the course is in a term it isn't offered, such as a Spring-only class in the Fall, or a class that doesn't run in the summer.</li>
<li><b>Black</b> can also mean a prerequisite isn't scheduled in an earlier term than the course. The list of problems above the requirement summary says which one; click it to jump to the course. Point at a course name in your plan to see its prerequisites. Not every prerequisite is checked, so still confirm them with your advisor.</li>
<li>The <b>layers</b> button at the top left of the chart turns the colored boxes off, so you can read the course numbers while you fill in. Turn them back on to check that every box is covered. The <b>ⓘ</b> button next to it shows the color key.</li>
<li><b>Zoom the chart:</b> hold Ctrl (⌘ on a Mac) and scroll over it, or use the zoom buttons above it. Drag to move around. The arrow buttons fit the chart to the pane's height or width, and the last button opens it full screen.</li>
<li>The chart and your plan scroll separately. Drag the handle between them to make the chart wider.</li>
</ul>
<h3>Rows, years and summer</h3>
<ul>
<li>Under each year: <b>+ row</b> and <b>− row</b> add or remove a row, and <b>Remove year</b> deletes that year. <b>+ year</b> at the bottom adds one.</li>
<li>Need a summer term? Click <b>+ Summer</b> under that year. <b>− Summer</b> removes it again (you're asked first if it has courses).</li>
</ul>
<h3>Saving and printing</h3>
<ul>
<li><b>Save plan</b> (or <b>Ctrl+S</b>, <b>⌘S</b> on a Mac) saves a copy of this file with your plan inside, named like <code>Smith_2425_DegreePlan_2026-11-04_1430.html</code>. Double-click it to open your plan again.</li>
<li>Every save makes a new file, so your earlier versions are kept. Email the newest one to your advisor.</li>
<li><b>Open plan</b> loads a plan from another saved file into this one, for example an older plan into a newer version of the tool.</li>
<li>While you work in the blank template, this browser keeps a backup of your plan, on this computer only.</li>
<li><b>Print</b> gives two pages: the flow chart on one page, then your semester plan and requirement summary.</li>
<li>Nothing is sent over the internet.</li>
</ul>`;
const defaultDirections = () => DATA.directionsDefault || DIRECTIONS;
function showDirections() {
  return dialog({ title: 'Directions', wide: true, body: DATA.directions || defaultDirections(), buttons: [{ label: 'Close', value: true, primary: true }] });
}

/* ---------- Unsaved changes ---------- */
let planDirty = false;
function setPlanDirty(v) {
  planDirty = !!v;
  const n = $('#save-state');
  if (n) {
    n.textContent = planDirty && hasData() ? 'Unsaved changes' : (hasData() ? 'Saved' : '');
    n.className = 'save-state' + (planDirty && hasData() ? ' unsaved' : '');
  }
}
function changed() { setPlanDirty(true); update(); }
function hasData() {
  if ((plan.name || '').trim() || (plan.id || '').trim() || (plan.advisor || '').trim()) return true;
  return plan.years.some(y => TERMS.some(t => y[t].some(r => (r.code || '').trim() || (r.done || '').trim())));
}
async function guardUnsaved(action) {
  if (!planDirty || !hasData()) return true;
  const v = await dialog({ icon: 'warn', title: 'You have unsaved changes',
    body: `Save your plan to a file before you ${action}? If you don't, the changes will be lost.`,
    buttons: [{ label: 'Cancel', value: null }, { label: "Don't save", value: 'discard', danger: true }, { label: 'Save plan', value: 'save', primary: true }] });
  if (v === 'save') return await savePlanFile();
  return v === 'discard';
}
window.addEventListener('beforeunload', e => {
  if (!EDITOR && planDirty && hasData()) { e.preventDefault(); e.returnValue = ''; }
});

/* ---------- Top bar ---------- */
const fileInput = el('input', { type: 'file', accept: '.html,.htm,.json,text/html,application/json', style: { display: 'none' }, onchange: openPlanFile });
const chkCovers = el('input', { type: 'checkbox', checked: true, onchange: () => { plan.showCovers = chkCovers.checked; applyToggles(); saveAuto(); } });
const studentBar = el('div', { class: 'bar student-bar' });
const edBar = el('div', { class: 'bar ed-bar' });
topbar.append(studentBar, edBar);
studentBar.append(
  el('div', { class: 'brand' }, el('b', { id: 'brand-name' }, `${PG().short} Degree Plan`), el('span', { id: 'file-kind' }, 'v' + DATA.toolVersion + (EMBED ? ' · saved plan' : EDITOR ? '' : ' · template'))),
  el('button', { onclick: showDirections }, 'Directions'),
  el('span', { class: 'sep' }),
  el('div', { class: 'plan-actions' },
    el('button', { onclick: newPlan }, 'New plan'),
    el('button', { onclick: async () => { if (await guardUnsaved('open another plan')) fileInput.click(); } }, 'Open plan'), fileInput,
    el('button', { class: 'primary', onclick: savePlanFile }, 'Save plan'),
    el('button', { onclick: printPlan }, 'Print'),
    el('span', { class: 'sep' }),
    el('span', { id: 'save-state', class: 'save-state' }, ''))
);

/* ---------- Plan sheet ---------- */
const planSheet = addSheet('plan', 'Plan');
const planPage = el('div', { class: 'plan-page' });
const formHead = el('div', { class: 'form-head' });
// Split view: the chart pane on the left and the plan pane on the right each scroll on their own.
const layout = el('div', { class: 'plan-split' });
const chartWrap = el('section', { class: 'chart-pane', 'aria-label': 'Flow chart' });
const gridWrap = el('div', { class: 'plan-grid' });
const rightCol = el('div', { class: 'plan-right' });
const divider = el('div', { class: 'divider', role: 'separator', 'aria-orientation': 'vertical', 'aria-label': 'Resize the chart pane', tabindex: '0', title: 'Drag to resize. Double-click to reset.' });
const rightPane = el('div', { class: 'grid-pane' }, rightCol);
// The form header and summary fit the visible pane (only the semester tables are wider), and stay pinned at
// the left while the tables scroll sideways. --pane-w is the pane's visible content width.
function sizePane() {
  const cs = getComputedStyle(rightPane);
  const w = rightPane.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight);
  rightPane.style.setProperty('--pane-w', w + 'px');
  // A Fall + Spring year fills the pane, but is never narrower than yearMin(2); a summer year is 1.5 times that.
  rightPane.style.setProperty('--year-w', Math.max(w, yearMin(2)) + 'px');
}
if (window.ResizeObserver) new ResizeObserver(sizePane).observe(rightPane);
layout.append(chartWrap, divider, rightPane);
planPage.append(layout);
planSheet.append(planPage);

const CHART_W = 640;
const PLAN_ROOM = 770;
// The chart pane never gets narrower than its header row needs, so the header stays on one line.
const CHART_MIN = 330;
// Column widths in px; the name column (null) takes whatever is left, so the grid fills the pane without scrolling sideways.
const COLS = [['c-code', 114], ['c-name', null], ['c-cr', 58], ['c-done', 80], ['c-yr', 48]];
const GAP_W = 10, END_W = 18;
// Each term is at least this wide (the name column gets about 220 px); a narrower pane scrolls sideways.
const TERM_MIN = 520;
const yearMin = n => n * TERM_MIN + (n - 1) * GAP_W;
function termsOf(y) { return y.hasSummer ? TERMS : ['fall', 'spring']; }

function hfield(label, key, opts) {
  let input;
  if (opts && opts.select) {
    input = el('select', { onchange: () => onHeader(key, input.value) });
    for (const [v, t] of opts.select) input.append(el('option', { value: v }, t));
    input.value = plan[key];
  } else input = el('input', { type: 'text', value: plan[key] == null ? '' : plan[key], oninput: () => onHeader(key, input.value), autocomplete: 'off' });
  input.id = 'f-' + key;
  return [el('label', { for: 'f-' + key, class: 'hl' }, label), input];
}
function catalogOptions() {
  return Object.keys(DATA.catalogs).sort().map(k => [k, DATA.catalogs[k].label]);
}
function renderHeader() {
  formHead.innerHTML = '';
  const [nl, ni] = hfield('Name:', 'name'), [al, ai] = hfield('Advisor:', 'advisor'), [il, ii] = hfield('ID:', 'id');
  const [cl, ci] = hfield('Catalog Year:', 'catalog', { select: catalogOptions() }), [dl, di] = hfield('Date:', 'date');
  formHead.append(
    el('div', { class: 'form-title' },
      el('div', { class: 'uaa' }, PG().university),
      el('div', { class: 'coe' }, PG().college),
      el('div', null, PG().formTitle),
      el('div', { class: 'ver' }, 'Version ' + DATA.toolVersion)),
    el('div', { class: 'hdr-grid' },
      nl, ni, el('span'), al, ai,
      il, ii, el('span'), cl, ci),
    el('div', { class: 'hdr-date' }, dl, di));
}
function onHeader(key, val) {
  plan[key] = key === 'startYear' ? (Number(val) || plan.startYear) : val;
  if (key === 'catalog') {
    const cat = DATA.catalogs[val];
    if (cat) { plan.startYear = cat.startYear; const sy = $('#f-startYear'); if (sy) sy.value = plan.startYear; }
    renderChart();
  }
  if (key === 'catalog' || key === 'startYear') refreshTermCodes();
  changed();
}

const dlDone = el('datalist', { id: 'dl-done' }, el('option', { value: 'X' }, 'Completed'), el('option', { value: 'IP' }, 'In progress'));
document.body.append(dlDone);

/* The list under a Class cell while typing. It is our own instead of the browser's built-in list, so that typing
   a GER code can show that GER's classes, and so it works the same in every browser. suggest() decides what is in it. */
const sugBox = el('div', { class: 'suggest', role: 'listbox', id: 'sug-list', 'aria-label': 'Matching courses', hidden: true });
document.body.append(sugBox);
let sug = null;   // { inp, items, at } while the list is open; at = the highlighted item, -1 for none
function closeSuggest() {
  if (!sug) return;
  sug.inp.setAttribute('aria-expanded', 'false'); sug.inp.removeAttribute('aria-activedescendant');
  sug = null; sugBox.hidden = true;
}
// Under the cell, or above it when there is little room below. Follows the cell when the plan scrolls or shifts.
function placeSuggest() {
  if (!sug) return;
  const r = sug.inp.getBoundingClientRect(), pane = rightPane.getBoundingClientRect();
  if (!r.width || r.bottom < pane.top || r.top > pane.bottom) { closeSuggest(); return; }
  const below = window.innerHeight - r.bottom - 8, above = r.top - 8, up = below < 200 && above > below;
  Object.assign(sugBox.style, { left: Math.max(8, Math.min(r.left, window.innerWidth - sugBox.offsetWidth - 8)) + 'px',
    top: up ? 'auto' : r.bottom + 'px', bottom: up ? (window.innerHeight - r.top) + 'px' : 'auto', maxHeight: Math.max(120, Math.min(340, up ? above : below)) + 'px' });
}
function openSuggest(inp) {
  const items = suggest(inp.value), opts = items.filter(i => i.code);
  // Nothing to offer, or only the course that is already typed in full.
  if (!opts.length || (opts.length === 1 && !opts[0].more && opts[0].code === normCode(inp.value))) { closeSuggest(); return; }
  sug = { inp, items, at: -1 };
  sugBox.innerHTML = '';
  items.forEach((it, i) => sugBox.append(it.head ? el('div', { class: 'sug-head' }, it.head)
    : el('div', { class: 'sug-opt' + (it.more ? ' more' : ''), role: 'option', id: 'sug-' + i, 'data-i': i },
      el('b', null, it.code), el('span', null, it.name), it.tags.map(t => el('i', { title: 'Counts for ' + t }, t)))));
  sugBox.hidden = false; sugBox.scrollTop = 0;
  inp.setAttribute('aria-expanded', 'true');
  placeSuggest();
}
function moveSuggest(d) {
  const idx = sug.items.map((it, i) => (it.code ? i : -1)).filter(i => i >= 0);
  let pos = idx.indexOf(sug.at) + d;
  if (pos < 0) pos = idx.length - 1; else if (pos >= idx.length) pos = 0;
  sug.at = idx[pos];
  sugBox.querySelectorAll('.sug-opt').forEach(n => n.classList.toggle('on', Number(n.dataset.i) === sug.at));
  const on = document.getElementById('sug-' + sug.at);
  if (on) on.scrollIntoView({ block: 'nearest' });
  sug.inp.setAttribute('aria-activedescendant', 'sug-' + sug.at);
}
// Choosing puts the course number in the cell the same way typing does. A GER offered as one line opens its classes instead of closing.
function pickSuggest(i) {
  const it = sug && sug.items[i]; if (!it || !it.code) return;
  const inp = sug.inp;
  inp.value = it.code;
  inp.dispatchEvent(new Event('input', { bubbles: true }));
  if (!it.more) closeSuggest();
}
function suggestKey(e, inp) {
  if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { if (!sug) openSuggest(inp); if (sug) { moveSuggest(e.key === 'ArrowDown' ? 1 : -1); e.preventDefault(); } }
  else if (e.key === 'Enter' && sug && sug.at >= 0) { pickSuggest(sug.at); e.preventDefault(); }
  else if (e.key === 'Escape' && sug) { closeSuggest(); e.preventDefault(); e.stopPropagation(); }
}
// mousedown, not click, and without taking the focus away from the cell.
sugBox.addEventListener('mousedown', e => { e.preventDefault(); const o = e.target.closest('.sug-opt'); if (o) pickSuggest(Number(o.dataset.i)); });
rightPane.addEventListener('scroll', placeSuggest);
window.addEventListener('resize', placeSuggest);
const blankRow = () => ({ code: '', done: '' });
function yearHasData(y) { return TERMS.some(t => y[t].some(r => (r.code || '').trim() || (r.done || '').trim())); }
async function removeRow(y, yi) {
  const n = Math.max(...TERMS.map(t => y[t].length));
  if (n <= 1) return;
  const last = TERMS.map(t => y[t][n - 1]).filter(Boolean);
  if (last.some(r => (r.code || '').trim())) {
    const ok = await dialog({ icon: 'warn', title: 'Remove this row?', body: `The last row of year ${yi + 1} has courses in it: ${last.filter(r => r.code).map(r => esc(normCode(r.code))).join(', ')}.`,
      buttons: [{ label: 'Cancel', value: false }, { label: 'Remove row', value: true, danger: true, focus: true }] });
    if (!ok) return;
  }
  TERMS.forEach(t => { if (y[t].length >= n) y[t].length = n - 1; });
  renderGrid(); changed();
}
async function removeYear(yi) {
  if (plan.years.length <= 1) return;
  const y = plan.years[yi];
  if (yearHasData(y)) {
    const ok = await dialog({ icon: 'warn', title: `Remove year ${yi + 1}?`,
      body: `Fall ${Number(plan.startYear) + yi} through Summer ${Number(plan.startYear) + yi + 1} will be deleted, and the later years move up one year.`,
      buttons: [{ label: 'Cancel', value: false }, { label: 'Remove year', value: true, danger: true, focus: true }] });
    if (!ok) return;
  }
  plan.years.splice(yi, 1); renderGrid(); changed();
}
async function removeSummer(y, yi) {
  const used = y.summer.filter(r => (r.code || '').trim());
  if (used.length) {
    const ok = await dialog({ icon: 'warn', title: `Remove Summer ${Number(plan.startYear) + yi + 1}?`,
      body: `These courses in the summer term will be removed too: <b>${used.map(r => esc(normCode(r.code))).join(', ')}</b>.`,
      buttons: [{ label: 'Cancel', value: false }, { label: 'Remove summer', value: true, danger: true, focus: true }] });
    if (!ok) return;
  }
  y.summer = y.summer.map(blankRow);
  y.hasSummer = false; renderGrid(); changed();
}

function renderGrid() {
  closeSuggest();
  gridWrap.innerHTML = '';
  // Fall + Spring fill the pane. A year with a summer term is 1.5 times as wide, so its summer columns extend past the edge.
  plan.years.forEach((y, yi) => {
    const terms = termsOf(y);
    // A summer year is wider than the pane; an empty end column leaves room so its last column isn't under the scrollbar.
    const summer = terms.length === 3, end = tag => summer ? el(tag, { class: 'gap end' }) : null;
    const tbl = el('table', { class: 'year' + (summer ? ' with-summer' : ''), style: { width: summer ? `calc(var(--year-w, ${yearMin(2)}px) * 1.5 + ${GAP_W / 2 + END_W}px)` : `var(--year-w, ${yearMin(2)}px)` } });
    const cg = el('colgroup');
    terms.forEach((t, ti) => { if (ti) cg.append(el('col', { style: { width: GAP_W + 'px' } })); COLS.forEach(([, w]) => cg.append(el('col', w ? { style: { width: w + 'px' } } : null))); });
    if (summer) cg.append(el('col', { style: { width: END_W + 'px' } }));
    tbl.append(cg);
    const hr = el('tr', { class: 'term-h' }), ch = el('tr', { class: 'col-h' });
    terms.forEach((t, ti) => {
      if (ti) { hr.append(el('th', { class: 'gap' })); ch.append(el('th', { class: 'gap' })); }
      const th = el('th', { colspan: 5 }, el('span', null, `${TERM_NAME[t]} Semester:`));
      if (yi === 0 && t === 'fall') th.append(el('input', { id: 'f-startYear', class: 'yr-in', type: 'number', value: plan.startYear, 'aria-label': 'First Fall year', title: 'First Fall year: the other years follow', oninput: e => onHeader('startYear', e.target.value) }));
      else th.append(el('span', { class: 'yr-lbl', id: `th-${yi}-${t}` }, ''));
      hr.append(th);
      ch.append(el('th', null, 'Class'), el('th', null, 'Name'), el('th', { class: 'num' }, 'Credits'), el('th', null, 'Completed'), el('th', null, 'Year'));
    });
    if (summer) { hr.append(end('th')); ch.append(end('th')); }
    tbl.append(hr, ch);
    const nRows = Math.max(1, ...TERMS.map(t => y[t].length));
    TERMS.forEach(t => { while (y[t].length < nRows) y[t].push(blankRow()); });
    for (let ri = 0; ri < nRows; ri++) {
      const tr = el('tr');
      terms.forEach((t, ti) => {
        if (ti) tr.append(el('td', { class: 'gap' }));
        const r = y[t][ri];
        const code = el('input', { id: `cd-${yi}-${t}-${ri}`, value: r.code, role: 'combobox', 'aria-autocomplete': 'list', 'aria-controls': 'sug-list', 'aria-expanded': 'false',
          'aria-label': `${TERM_NAME[t]} year ${yi + 1} row ${ri + 1} course`, spellcheck: 'false', autocomplete: 'off',
          oninput: () => { const y = code.getBoundingClientRect().top; r.code = code.value; changed(); rightPane.scrollTop += code.getBoundingClientRect().top - y; openSuggest(code); },
          onkeydown: e => suggestKey(e, code),
          onblur: () => { closeSuggest(); const n = normCode(code.value); if (n && n !== code.value) { code.value = n; r.code = n; update(); } } });
        const done = el('input', { value: r.done, list: 'dl-done', maxlength: 2, autocomplete: 'off', 'aria-label': `${TERM_NAME[t]} year ${yi + 1} row ${ri + 1} completed`,
          oninput: () => { r.done = done.value.toUpperCase(); changed(); } });
        code.dataset.ord = yi * 100000 + ti * 1000 + ri * 2;
        done.dataset.ord = yi * 100000 + ti * 1000 + ri * 2 + 1;
        tr.append(el('td', { class: 'c-code' }, code), el('td', { class: 'c-name', id: `nm-${yi}-${t}-${ri}` }),
          el('td', { class: 'c-cr', id: `cr-${yi}-${t}-${ri}` }), el('td', { class: 'c-done', id: `dn-${yi}-${t}-${ri}` }, done),
          el('td', { class: 'c-yr', id: `yr-${yi}-${t}-${ri}` }));
      });
      if (summer) tr.append(end('td'));
      tbl.append(tr);
    }
    const tot = el('tr', { class: 'tot' });
    terms.forEach((t, ti) => {
      if (ti) tot.append(el('td', { class: 'gap' }));
      tot.append(el('td', { class: 'lbl', colspan: 2 }, 'Total credits'), el('td', { class: 'c-cr', id: `tot-${yi}-${t}` }), el('td', { colspan: 2 }));
    });
    if (summer) tot.append(end('td'));
    tbl.append(tot);
    gridWrap.append(tbl);
    gridWrap.append(el('div', { class: 'year-tools' },
      el('button', { onclick: () => { TERMS.forEach(t => y[t].push(blankRow())); renderGrid(); changed(); } }, '+ row'),
      el('button', { onclick: () => removeRow(y, yi), disabled: nRows <= 1 }, '− row'),
      y.hasSummer ? el('button', { onclick: () => removeSummer(y, yi) }, '− Summer')
        : el('button', { onclick: () => { y.hasSummer = true; renderGrid(); changed(); } }, '+ Summer'),
      el('button', { class: 'quiet', onclick: () => removeYear(yi), disabled: plan.years.length <= 1 }, 'Remove year')));
  });
  gridWrap.append(el('div', { class: 'year-tools' }, el('button', { onclick: () => {
    const ny = {}; TERMS.forEach(t => ny[t] = Array.from({ length: ROWS }, blankRow)); plan.years.push(ny); renderGrid(); changed();
  } }, '+ year')));
  refreshTermCodes();
}
// Tab moves down a term's rows (course, then Completed), then to the next term, then the next year.
gridWrap.addEventListener('keydown', e => {
  if (e.key !== 'Tab' || e.altKey || e.ctrlKey || e.metaKey || !e.target.dataset || e.target.dataset.ord == null) return;
  const list = [...gridWrap.querySelectorAll('input[data-ord]')].sort((a, b) => a.dataset.ord - b.dataset.ord);
  const i = list.indexOf(e.target) + (e.shiftKey ? -1 : 1);
  if (i < 0 || i >= list.length) return;
  e.preventDefault();
  list[i].focus(); list[i].select();
});
function refreshTermCodes() {
  plan.years.forEach((y, yi) => TERMS.forEach(t => {
    const th = document.getElementById(`th-${yi}-${t}`);
    if (th) th.textContent = Number(plan.startYear) + yi + (t === 'fall' ? 0 : 1);
  }));
}

/* ---------- Chart ---------- */
const stage = el('div', { class: 'chart-stage chart-canvas' });
const chartImg = el('img', { alt: 'Flow chart for the selected catalog year', draggable: 'false' });
const coverLayer = el('div');
stage.append(chartImg, coverLayer);
const viewport = el('div', { class: 'viewport', tabindex: '0', 'aria-label': 'Flow chart. Ctrl or Command plus scroll to zoom, drag to move.' }, stage);
const legendHTML = () => el('div', { class: 'legend' },
  el('span', null, el('i', { class: 'lg planned' }, 'F22'), 'Scheduled'),
  el('span', null, el('i', { class: 'lg ip' }, 'S23'), 'In progress (IP)'),
  el('span', null, el('i', { class: 'lg done' }, 'F22'), 'Completed (X)'),
  el('span', null, el('i', { class: 'lg err' }, 'S23'), anyPrereqs() ? 'Wrong semester, or a prerequisite is not scheduled first' : 'Wrong semester'),
  el('span', null, el('i', { class: 'lg te' }, RU().electiveShort), 'Counts as ' + electiveOne()));
const summary = el('div', { class: 'summary' });
const zoomPct = el('span', { class: 'zoom-pct' }, '100%');
// The color key and the zoom tips live behind an info button, so the chart gets the space.
const infoPop = el('div', { class: 'info-pop', role: 'dialog', 'aria-label': 'Color key and tips', hidden: true },
  el('h4', null, 'Color key'), legendHTML(),
  el('h4', null, 'Moving around'),
  el('ul', null,
    el('li', null, 'Hold ', el('b', null, 'Ctrl'), ' (', el('b', null, '⌘'), ' on a Mac) and scroll over the chart to zoom.'),
    el('li', null, 'Drag to move around; double-click to zoom in.'),
    el('li', null, 'Drag the handle on the right edge to make the chart wider.')));
const infoBtn = el('button', { class: 'icon-btn info-btn', title: 'Color key and tips', 'aria-label': 'Color key and tips', 'aria-expanded': 'false',
  onclick: e => { e.stopPropagation(); setInfo(infoPop.hidden); } }, icon('info'));
const chartBtn = (ic, title, fn) => el('button', { class: 'icon-btn', title, 'aria-label': title, onclick: fn }, icon(ic));
function setInfo(open) { if (open) infoPop.querySelector('.legend').replaceWith(legendHTML()); infoPop.hidden = !open; infoBtn.setAttribute('aria-expanded', String(open)); infoBtn.classList.toggle('on', open); }
document.addEventListener('click', e => { if (!infoPop.hidden && !infoPop.contains(e.target)) setInfo(false); });
document.addEventListener('keydown', e => { if (e.key === 'Escape' && !infoPop.hidden) setInfo(false); });
chartWrap.append(
  // One compact row of icon buttons: colored boxes on/off and the key, then zoom, then fit and full screen.
  el('div', { class: 'pane-head' },
    el('label', { class: 'icon-toggle', title: 'Colored boxes: turn off to read the course numbers under them' }, chkCovers, icon('layers')),
    infoBtn,
    el('span', { class: 'sep' }),
    chartBtn('zoomOut', 'Zoom out', () => setZoom(zoom / 1.2)), zoomPct, chartBtn('zoomIn', 'Zoom in', () => setZoom(zoom * 1.2)),
    el('span', { class: 'sep' }),
    chartBtn('fitHeight', 'Fit height: show the whole chart', () => fitHeight()),
    chartBtn('fitWidth', 'Fit width', () => fitWidth()),
    chartBtn('fullscreen', 'Full screen', () => showFullChart(plan.catalog, false))),
  infoPop, viewport);
rightCol.append(formHead, summary, gridWrap);

/* Chart zoom and pan, inside its own pane. zoom = screen pixels per chart pixel. */
let zoom = 1, paneResized = false;
const PAD = 12;
function setZoom(z, ax, ay) {
  const cat = DATA.catalogs[plan.catalog]; if (!cat) return;
  z = Math.min(3, Math.max(0.2, z));
  ax = ax == null ? viewport.clientWidth / 2 : ax; ay = ay == null ? viewport.clientHeight / 2 : ay;
  const cx = (viewport.scrollLeft + ax - PAD) / zoom, cy = (viewport.scrollTop + ay - PAD) / zoom;
  zoom = z;
  stage.style.width = Math.floor(cat.width * z) + 'px';
  stage.style.setProperty('--u', z + 'px');
  zoomPct.textContent = Math.round(z * 100) + '%';
  viewport.scrollLeft = cx * z + PAD - ax;
  viewport.scrollTop = cy * z + PAD - ay;
}
// Fit height. Unless the person has dragged the divider, the pane is sized to the chart, so there is no sideways scrolling.
function fitHeight() {
  const cat = DATA.catalogs[plan.catalog]; if (!cat || !viewport.clientHeight) return;
  for (let i = 0; i < 3; i++) {
    const z = (viewport.clientHeight - 2 * PAD - 1) / cat.height;
    if (!paneResized) {
      const want = Math.ceil(cat.width * z) + 2 * PAD + (chartWrap.offsetWidth - viewport.clientWidth);
      // Leave the plan pane enough room for its minimum width (.plan-right min-width + padding, divider and layout padding).
      chartWrap.style.width = Math.max(CHART_MIN, Math.min(want, layout.clientWidth - PLAN_ROOM)) + 'px';
    }
    setZoom(z, 0, 0);
  }
  viewport.scrollLeft = 0; viewport.scrollTop = 0;
}
function fitWidth() {
  const cat = DATA.catalogs[plan.catalog]; if (!cat) return;
  setZoom((viewport.clientWidth - 2 * PAD - 1) / cat.width, 0, 0);
  viewport.scrollLeft = 0; viewport.scrollTop = 0;
}
viewport.addEventListener('wheel', e => {
  if (!(e.ctrlKey || e.metaKey)) return;
  e.preventDefault();
  const r = viewport.getBoundingClientRect();
  setZoom(zoom * Math.exp(-e.deltaY * 0.0025), e.clientX - r.left, e.clientY - r.top);
}, { passive: false });
viewport.addEventListener('dblclick', e => { const r = viewport.getBoundingClientRect(); setZoom(zoom * 1.5, e.clientX - r.left, e.clientY - r.top); });
viewport.addEventListener('keydown', e => {
  if (e.key === '+' || e.key === '=') { setZoom(zoom * 1.2); e.preventDefault(); }
  else if (e.key === '-') { setZoom(zoom / 1.2); e.preventDefault(); }
  else if (e.key === '0') { fitHeight(); e.preventDefault(); }
});
let panDrag = null;
viewport.addEventListener('pointerdown', e => {
  if (e.button !== 0) return;
  panDrag = { x: e.clientX, y: e.clientY, l: viewport.scrollLeft, t: viewport.scrollTop };
  viewport.setPointerCapture(e.pointerId); viewport.classList.add('dragging');
});
viewport.addEventListener('pointermove', e => { if (!panDrag) return; viewport.scrollLeft = panDrag.l - (e.clientX - panDrag.x); viewport.scrollTop = panDrag.t - (e.clientY - panDrag.y); });
const endPan = () => { panDrag = null; viewport.classList.remove('dragging'); };
viewport.addEventListener('pointerup', endPan); viewport.addEventListener('pointercancel', endPan);

let splitDrag = null;
divider.addEventListener('pointerdown', e => { splitDrag = { x: e.clientX, w: chartWrap.offsetWidth }; divider.setPointerCapture(e.pointerId); divider.classList.add('dragging'); });
divider.addEventListener('pointermove', e => {
  if (!splitDrag) return;
  paneResized = true;
  chartWrap.style.width = Math.max(CHART_MIN, Math.min(layout.clientWidth - 360, splitDrag.w + e.clientX - splitDrag.x)) + 'px';
});
const endSplit = () => { if (splitDrag) { splitDrag = null; divider.classList.remove('dragging'); } };
divider.addEventListener('pointerup', endSplit); divider.addEventListener('pointercancel', endSplit);
divider.addEventListener('dblclick', () => { paneResized = false; fitHeight(); });
divider.addEventListener('keydown', e => {
  const d = e.key === 'ArrowLeft' ? -40 : e.key === 'ArrowRight' ? 40 : 0; if (!d) return;
  e.preventDefault(); paneResized = true;
  chartWrap.style.width = Math.max(CHART_MIN, Math.min(layout.clientWidth - 360, chartWrap.offsetWidth + d)) + 'px';
});

function renderChart() {
  const cat = DATA.catalogs[plan.catalog];
  if (!cat) { chartImg.removeAttribute('src'); return; }
  if (chartImg.getAttribute('src') !== cat.image) { chartImg.src = cat.image; }
  requestAnimationFrame(fitHeight);
}
function sizeChart() { fitHeight(); }
let resizeT;
window.addEventListener('resize', () => { clearTimeout(resizeT); resizeT = setTimeout(() => { if (sheets.plan.classList.contains('active')) fitHeight(); }, 120); });

function shortLabel(code, segCount) {
  if (segCount < 2) return code;
  return /L$/.test(code) ? 'Lab' : code.replace(/^[A-Z]+ A/, '');
}
function coversFor(res, layer) {
  layer.innerHTML = '';
  const cat = res.cat; if (!cat) return;
  cat.boxes.forEach((b, bi) => {
    const r = res.result[bi];
    if (!r) return;
    const cv = el('div', { class: 'cover', style: { left: (b.x / cat.width * 100) + '%', top: (b.y / cat.height * 100) + '%', width: (b.w / cat.width * 100) + '%', height: (b.h / cat.height * 100) + '%' } });
    const tips = [];
    for (const s of r.segs) {
      if (!s.entry) { cv.append(el('div', { class: 'seg empty' })); tips.push(`${s.code}: not scheduled`); continue; }
      const e = s.entry;
      const seg = el('div', { class: 'seg ' + e.status }, el('span', { class: 't' }, e.term));
      if (r.te || r.segs.length > 1 || e.code !== normCode(s.code)) seg.append(el('span', { class: 'c' }, r.te ? e.code : shortLabel(e.code, r.segs.length)));
      cv.append(seg);
      const bad = [e.wrong ? 'wrong semester' : '', e.prereq.length ? `needs ${e.prereq.map(p => p.code).join(', ')} first` : ''].filter(Boolean).join(', ');
      tips.push(`${e.code}${e.course ? ' ' + e.course.name : ''}: ${e.term}, ${bad || (e.status === 'done' ? 'completed' : e.status === 'ip' ? 'in progress' : 'planned')}`);
    }
    if (r.asTE) { cv.append(el('span', { class: 'tag' }, RU().electiveShort)); tips.push('Counts as ' + electiveOne()); }
    if (r.te && r.why) tips.push(RU().electiveLabel + ': ' + r.why);
    if (r.ger) tips.push(`${RU().gerLabel}: ${r.ger.name || r.ger.code}`);
    if (b.gerCourse && !r.ger) tips.push(`${RU().gerLabel} course`);
    cv.title = tips.join('\n');
    layer.append(cv);
  });
}
function renderSummary(res, target) {
  target.innerHTML = '';
  const nDisc = Object.keys(res.counted).length;
  const discChips = res.discNames.map(n => el('span', { class: 'chip' + (res.counted[n] ? ' on' : '') }, n + (res.counted[n] ? ` · ${res.counted[n].entry.code.replace(/ A(\d)/, ' $1')}` : '')));
  const teChips = [];
  for (let i = 0; i < res.teSlots; i++) {
    const p = res.teAssigned[i];
    teChips.push(el('span', { class: 'chip' + (p ? ' te' : '') }, `${RU().electiveShort}${i + 1}: ` + (p ? `${p.entry.code} (${p.entry.term})${p.why ? ', ' + p.why : ''}` : 'open')));
  }
  // One chip per GER box: the class that fills it, "not chosen yet" for the code typed on its own, or open.
  const gerChips = [];
  let gerFilled = 0, gerSlots = 0;
  for (const r of res.gers) {
    gerFilled += r.filled.length; gerSlots += r.slots;
    for (let i = 0; i < r.slots; i++) {
      const e = r.filled[i];
      gerChips.push(el('span', { class: 'chip' + (e ? (e.ger ? ' todo' : ' on') : ''), title: r.ger.name || r.ger.code },
        `${r.ger.code}: ` + (e ? `${e.ger ? 'not chosen yet' : e.code} (${e.term})` : 'open')));
    }
  }
  // ...and one per GER course box (WRTG A111), on once every part of the box is scheduled.
  for (const c of res.gerCourses) {
    gerSlots++; if (!c.missing.length) gerFilled++;
    gerChips.push(el('span', { class: 'chip' + (c.missing.length ? '' : ' on'), title: `${(course(c.code) || {}).name || c.code}, a ${RU().gerLabel} course` },
      c.entry ? `${c.code} (${c.entry.term})` + (c.missing.length ? `, ${c.missing.join(', ')} open` : '') : `${c.code}: open`));
  }
  const need = res.need;
  // A substitution (footnote 3) fills the one missing group with an elective.
  const sub = res.substitution, nMet = nDisc + (sub ? 1 : 0);
  if (sub) discChips.push(el('span', { class: 'chip sub' }, `${sub.label}: ${sub.entry.code} (${sub.disc}) replaces a ${RU().groupItem} course`));
  // Problems (errors and warnings) go in a callout above the summary; notes stay below it.
  const problems = res.warnings.filter(w => w.kind !== 'info').sort((a, b) => (a.kind === 'error' ? 0 : 1) - (b.kind === 'error' ? 0 : 1));
  const notes = res.warnings.filter(w => w.kind === 'info');
  if (problems.length) {
    const nErr = problems.filter(w => w.kind === 'error').length;
    target.append(el('div', { class: 'alerts' + (nErr ? ' has-error' : ''), role: 'alert' },
      el('div', { class: 'alerts-head' }, el('span', { class: 'alerts-icon', 'aria-hidden': 'true' }, '!'),
        `${problems.length} ${problems.length === 1 ? 'problem' : 'problems'} to check`),
      el('ul', null, problems.map(w => el('li', { class: w.kind + (w.at ? ' jump' : ''), title: w.at ? 'Click to show this course in the plan' : null,
        onclick: w.at ? () => jumpToRow(w.at) : null }, w.text)))));
  }
  // el() skips null children; native append() would print them as "null".
  target.append(el('div', null, el('h3', null, 'Requirement summary'),
    res.discNames.length ? el('div', { class: 'sum-row' }, el('b', null, `${RU().groupLabel} (${need} of ${res.discNames.length})`), el('span', { class: 'cnt ' + (nMet >= need ? 'ok' : 'bad') }, `${nMet} of ${need}`), el('span', null, discChips)) : null,
    res.teSlots ? el('div', { class: 'sum-row' }, el('b', null, RU().electiveLabel), el('span', { class: 'cnt ' + (res.teAssigned.length >= res.teSlots ? 'ok' : 'bad') }, `${res.teAssigned.length} of ${res.teSlots}`), el('span', null, teChips)) : null,
    gerSlots ? el('div', { class: 'sum-row' }, el('b', null, RU().gerLabel), el('span', { class: 'cnt ' + (gerFilled >= gerSlots ? 'ok' : 'bad') }, `${gerFilled} of ${gerSlots}`), el('span', null, gerChips)) : null,
    el('div', { class: 'sum-row' }, el('b', null, 'Total credits planned'), el('span', { class: 'cnt' }, String(res.credits)))));
  if (notes.length) target.append(el('ul', { class: 'warnings' }, notes.map(w => el('li', { class: w.kind }, w.text))));
}
// Scroll the plan to a row and flash its course box.
function jumpToRow(at) {
  const inp = document.getElementById(`cd-${at.yi}-${at.t}-${at.ri}`); if (!inp) return;
  // Scroll only up/down in the plan's scroll area, so the grid doesn't shift sideways.
  let sc = inp.parentElement;
  while (sc && !(sc.scrollHeight > sc.clientHeight && /auto|scroll/.test(getComputedStyle(sc).overflowY))) sc = sc.parentElement;
  if (sc) { const top = inp.getBoundingClientRect().top - sc.getBoundingClientRect().top + sc.scrollTop - sc.clientHeight / 2; sc.scrollTo({ top: Math.max(0, top), behavior: 'smooth' }); }
  else inp.scrollIntoView({ behavior: 'smooth', block: 'center', inline: 'nearest' });
  const td = inp.closest('td'); td.classList.remove('flash'); void td.offsetWidth; td.classList.add('flash');
  setTimeout(() => inp.focus({ preventScroll: true }), 300);
}

/* ---------- Update cycle ---------- */
let lastRes = null;
function update() {
  const res = compute();
  lastRes = res;
  const byPos = {};
  for (const e of res.entries) byPos[`${e.yi}-${e.t}-${e.ri}`] = e;
  plan.years.forEach((y, yi) => TERMS.forEach(t => {
    let sum = 0;
    y[t].forEach((r, ri) => {
      const code = normCode(r.code);
      const c = code ? course(code) : null;
      if (c) sum += Number(c.credits) || 0;
      const k = `${yi}-${t}-${ri}`, e = byPos[k];
      const nm = document.getElementById('nm-' + k);
      if (!nm) return;
      const cr = document.getElementById('cr-' + k), yr = document.getElementById('yr-' + k), dn = document.getElementById('dn-' + k);
      nm.textContent = code ? (c ? c.name : 'Not in course list') : '';
      nm.classList.toggle('unknown', !!code && !c);
      // Point at a course name to see its prerequisites.
      const pre = coursePrereqs(c);
      nm.title = nm.textContent + (pre.length ? '\nPrerequisites: ' + pre.join(', ') : '');
      cr.textContent = c ? c.credits : '';
      yr.textContent = termCode(yi, t);
      yr.className = 'c-yr' + (e ? ' ' + e.status : '');
      yr.title = e ? [e.wrong ? 'Not offered this semester' : '', e.prereq.length ? 'Prerequisite not scheduled first: ' + e.prereq.map(p => p.code).join(', ') : ''].filter(Boolean).join('\n') : '';
      dn.classList.toggle('x', statusOf(r.done) === 'done' && !!code);
    });
    const tot = document.getElementById(`tot-${yi}-${t}`);
    if (tot) tot.textContent = sum;
  }));
  coversFor(res, coverLayer);
  renderSummary(res, summary);
  saveAuto();
  setPlanDirty(planDirty);
  return res;
}
function applyToggles() {
  chkCovers.checked = plan.showCovers !== false;
  stage.classList.toggle('covers-off', plan.showCovers === false);
}

/* ---------- Full-size chart viewer ---------- */
function showFullChart(catKey, outlines) {
  const cat = DATA.catalogs[catKey]; if (!cat) return;
  const prev = document.activeElement;
  const back = el('div', { class: 'viewer', role: 'dialog', 'aria-modal': 'true', 'aria-label': 'Full flow chart' });
  const vstage = el('div', { class: 'chart-stage viewer-stage' + (!outlines && plan.showCovers === false ? ' covers-off' : '') });
  const layer = el('div');
  vstage.append(el('img', { src: cat.image, alt: 'Flow chart ' + cat.label }), layer);
  if (outlines) cat.boxes.forEach(b => layer.append(el('div', { class: 'ebox static' + (b.te ? ' te' : b.ger != null || b.gerCourse ? ' ger' : ''), style: { left: (b.x / cat.width * 100) + '%', top: (b.y / cat.height * 100) + '%', width: (b.w / cat.width * 100) + '%', height: (b.h / cat.height * 100) + '%' } })));
  else if (catKey === plan.catalog) coversFor(lastRes || compute(), layer);
  const scroller = el('div', { class: 'viewer-body' }, vstage);
  let mode = 'fit', zoom = 1;
  const pctLbl = el('span', { class: 'viewer-zoom' });
  function layout() {
    const availW = scroller.clientWidth - 32, availH = scroller.clientHeight - 32;
    const w = mode === 'fit' ? Math.min(availW, availH * cat.width / cat.height) : cat.width * zoom;
    vstage.style.width = Math.round(w) + 'px';
    vstage.style.setProperty('--u', (w / cat.width) + 'px');
    pctLbl.textContent = Math.round(w / cat.width * 100) + '%';
  }
  const setZoom = z => { mode = 'zoom'; zoom = Math.min(4, Math.max(0.4, z)); layout(); };
  const cur = () => vstage.clientWidth / cat.width;
  const close = () => { back.remove(); document.removeEventListener('keydown', onKey, true); window.removeEventListener('resize', layout); if (prev && prev.focus) prev.focus(); };
  const onKey = e => { if (e.key === 'Escape') { e.preventDefault(); close(); } else if (e.key === '+' || e.key === '=') setZoom(cur() * 1.25); else if (e.key === '-') setZoom(cur() / 1.25); };
  const covChk = el('input', { type: 'checkbox', checked: !vstage.classList.contains('covers-off'), onchange: () => vstage.classList.toggle('covers-off', !covChk.checked) });
  const closeBtn = el('button', { class: 'primary', onclick: close }, 'Close');
  back.append(el('div', { class: 'viewer-bar' },
    el('b', null, `Flow chart · ${cat.label}`),
    el('span', { class: 'spacer' }),
    outlines ? null : el('label', null, covChk, 'Colored boxes'),
    el('button', { onclick: () => setZoom(cur() / 1.25), 'aria-label': 'Zoom out' }, '−'), pctLbl,
    el('button', { onclick: () => setZoom(cur() * 1.25), 'aria-label': 'Zoom in' }, '+'),
    el('button', { onclick: () => { mode = 'fit'; layout(); } }, 'Fit to screen'),
    el('button', { onclick: () => setZoom(1) }, 'Actual size'),
    closeBtn), scroller);
  document.body.append(back);
  document.addEventListener('keydown', onKey, true);
  window.addEventListener('resize', layout);
  layout(); closeBtn.focus();
}

/* ---------- Print ---------- */
function buildPrintView() {
  const res = lastRes || compute();
  const cat = res.cat;
  printView.innerHTML = '';
  const info = el('div', { class: 'pv-info' },
    el('span', null, el('b', null, 'Name: '), plan.name || ''), el('span', null, el('b', null, 'ID: '), plan.id || ''),
    el('span', null, el('b', null, 'Advisor: '), plan.advisor || ''), el('span', null, el('b', null, 'Catalog: '), cat ? cat.label : plan.catalog),
    el('span', null, el('b', null, 'Date: '), plan.date || ''));
  // Page 1: the whole flow chart.
  if (cat) {
    const st = el('div', { class: 'pv-stage' + (plan.showCovers === false ? ' covers-off' : '') });
    st.style.setProperty('--u', (7.1 * 96 / cat.width) + 'px');
    const layer = el('div');
    st.append(el('img', { src: cat.image, alt: '' }), layer);
    coversFor(res, layer);
    printView.append(el('section', { class: 'pv-chart' }, info.cloneNode(true), st, legendHTML()));
  }
  // Page 2: the semester plan, only the rows and years in use.
  const summerHas = y => y.summer.some(r => (r.code || '').trim());
  const usedSummer = plan.years.some(summerHas);
  let lastYear = -1;
  plan.years.forEach((y, yi) => { if (yearHasData(y)) lastYear = yi; });
  const grid = el('section', { class: 'pv-grid' + (usedSummer ? ' land' : '') });
  grid.append(el('div', { class: 'pv-title' }, el('b', null, `${PG().university} · ${PG().college}`), el('div', null, PG().formTitle)), info);
  const byPos = {};
  for (const e of res.entries) byPos[`${e.yi}-${e.t}-${e.ri}`] = e;
  for (let yi = 0; yi <= Math.max(lastYear, 0); yi++) {
    const y = plan.years[yi];
    const terms = summerHas(y) ? TERMS : ['fall', 'spring'];
    let rows = 0;
    terms.forEach(t => y[t].forEach((r, ri) => { if ((r.code || '').trim()) rows = Math.max(rows, ri + 1); }));
    rows = Math.max(rows, 1);
    const tbl = el('table', { class: 'pv-year' });
    const pcg = el('colgroup');
    const nmW = usedSummer ? 1.2 : 1.65;
    terms.forEach((t, ti) => { if (ti) pcg.append(el('col', { style: { width: '.12in' } })); [.8, nmW, .35, .45, .45].forEach(w => pcg.append(el('col', { style: { width: w + 'in' } }))); });
    tbl.append(pcg);
    const termIn = .8 + nmW + .35 + .45 + .45;
    tbl.style.width = (terms.length * termIn + (terms.length - 1) * .12).toFixed(2) + 'in';
    const hr = el('tr'), ch = el('tr', { class: 'pv-ch' });
    terms.forEach((t, ti) => {
      if (ti) { hr.append(el('th', { class: 'gap' })); ch.append(el('th', { class: 'gap' })); }
      hr.append(el('th', { colspan: 5, class: 'pv-term' }, `${TERM_NAME[t]} Semester: ${Number(plan.startYear) + yi + (t === 'fall' ? 0 : 1)}`));
      ch.append(el('th', null, 'Class'), el('th', null, 'Course'), el('th', { class: 'cr' }, 'Cr'), el('th', null, 'Done'), el('th', null, 'Term'));
    });
    tbl.append(hr, ch);
    for (let ri = 0; ri < rows; ri++) {
      const tr = el('tr');
      terms.forEach((t, ti) => {
        if (ti) tr.append(el('td', { class: 'gap' }));
        const r = y[t][ri] || blankRow(), code = normCode(r.code), c = code ? course(code) : null, e = byPos[`${yi}-${t}-${ri}`];
        tr.append(el('td', null, code), el('td', { class: 'nm' }, code ? (c ? c.name : 'Not in course list') : ''), el('td', { class: 'cr' }, c ? c.credits : ''),
          el('td', { class: 'n' }, code ? String(r.done || '').toUpperCase() : ''), el('td', { class: 'n ' + (e ? e.status : '') }, code ? termCode(yi, t) : ''));
      });
      tbl.append(tr);
    }
    const tot = el('tr', { class: 'pv-tot' });
    terms.forEach((t, ti) => {
      if (ti) tot.append(el('td', { class: 'gap' }));
      const s = y[t].reduce((a, r) => { const c = normCode(r.code) && course(normCode(r.code)); return a + (c ? Number(c.credits) || 0 : 0); }, 0);
      tot.append(el('td', { colspan: 2, class: 'r' }, 'Total credits'), el('td', { class: 'cr' }, s), el('td', { colspan: 2 }));
    });
    tbl.append(tot);
    grid.append(tbl);
  }
  const sum = el('div', { class: 'summary pv-summary' });
  renderSummary(res, sum);
  grid.append(sum);
  printView.append(grid);
}
function printPlan() { buildPrintView(); window.print(); }
window.addEventListener('beforeprint', buildPrintView);

/* ---------- Saving ---------- */
// Saving makes a new copy of this tool with the plan built in. Each save is a new file, so earlier versions are kept.
function planPayload() {
  return { kind: PLAN_KIND, program: PG().short, schema: 1, savedWith: DATA.toolVersion, savedAt: new Date().toISOString(), plan };
}
function saveAuto() {
  if (EDITOR || EMBED) return;
  store(false, JSON.stringify({ kind: PLAN_KIND, program: PG().short, schema: 1, plan, dirty: planDirty }));
}
function defaultFileName() {
  const who = (plan.name || 'Student').trim().split(/\s+/).pop().replace(/[^A-Za-z0-9_-]/g, '') || 'Student';
  const d = new Date(), hm = String(d.getHours()).padStart(2, '0') + String(d.getMinutes()).padStart(2, '0');
  return `${who}_${plan.catalog}_DegreePlan_${today()}_${hm}`;
}
async function savePlanFile() {
  const nameIn = el('input', { type: 'text', value: defaultFileName(), class: 'dlg-input', 'aria-label': 'File name' });
  const v = await dialog({ icon: 'warn', title: 'Save plan', focus: nameIn,
    body: [el('p', null, 'This saves a copy of the degree plan with your plan inside. Double-click the file to open it again. Each save makes a new file, so earlier versions are kept.'),
      el('p', { class: 'note-warn' }, 'The file includes your name and student ID. Only share it with your advisor.'),
      el('label', { class: 'dlg-label' }, 'File name'), el('div', { class: 'dlg-file' }, nameIn, el('span', null, '.html'))],
    buttons: [{ label: 'Cancel', value: false }, { label: 'Save', value: true, primary: true }] });
  if (!v) return false;
  const fname = (nameIn.value.trim() || defaultFileName()).replace(/[\\/:*?"<>|]+/g, '-').replace(/\.html?$/i, '') + '.html';
  download(fname, buildFile(false, planPayload()), 'text/html');
  setPlanDirty(false);
  if (!EDITOR && !EMBED) store(false, null); // the plan now lives in its own file; the blank template stays blank
  banner('Saved ' + fname + ' to your Downloads folder.');
  return true;
}
// Read a plan from a saved plan file (.html) or an older plan file (.json).
function readPlanText(text) {
  const t = text.trim();
  if (t.startsWith('{')) return JSON.parse(t);
  const doc = new DOMParser().parseFromString(text, 'text/html');
  const n = doc.getElementById('dp-plan');
  if (n) return JSON.parse(n.textContent);
  if (doc.getElementById('dp-data')) throw new Error('That file is a blank template, not a saved plan.');
  throw new Error('This is not a degree plan file.');
}
function loadPlanObject(obj, quiet, dirty) {
  const p = obj && obj.plan;
  if (!p || (obj.kind !== PLAN_KIND && obj.kind !== OLD_PLAN_KIND) || !Array.isArray(p.years)) throw new Error('This is not a degree plan file.');
  const base = emptyPlan(p.catalog);
  plan = Object.assign(base, p);
  plan.years = p.years.map(y => { const o = {}; TERMS.forEach(t => { o[t] = (y[t] || []).map(r => ({ code: r.code || '', done: r.done || '' })); }); const n = Math.max(1, ...TERMS.map(t => o[t].length)); TERMS.forEach(t => { while (o[t].length < n) o[t].push(blankRow()); }); return o; });
  if (!plan.years.length) plan.years = emptyPlan().years;
  // Summer is per year: on when the year says so, or when it already has summer courses (older plan files).
  plan.years.forEach((y, i) => { const src = p.years[i] || {}; y.hasSummer = !!src.hasSummer || y.summer.some(r => (r.code || '').trim()); });
  delete plan.showSummer;
  if (!DATA.catalogs[plan.catalog] && !quiet) banner(`This plan uses catalog ${plan.catalog}, which this file doesn't include. Showing it without a flow chart.`, true);
  planDirty = !!dirty;
  renderAll();
}
function openPlanFile() {
  const f = fileInput.files[0]; if (!f) return;
  const rd = new FileReader();
  rd.onload = () => {
    try {
      const obj = readPlanText(rd.result);
      loadPlanObject(obj); setPlanDirty(true);
      // Plans from before 7.2 have no program field; they were all BSCE.
      const from = obj.program || (obj.kind === OLD_PLAN_KIND ? 'BSCE' : '');
      if (from && from !== PG().short) banner(`Opened ${f.name}, a ${from} plan, in this ${PG().short} file. Courses that aren't in this degree's list show as "Not in course list".`, true);
      else banner(`Opened ${f.name}` + (obj.savedWith && obj.savedWith !== DATA.toolVersion ? ` (saved with version ${obj.savedWith}; it now uses version ${DATA.toolVersion}).` : '.') + ' Save to keep it in this version.');
    }
    catch (e) { dialog({ icon: 'warn', title: "Couldn't open that file", body: esc(e.message), buttons: [{ label: 'OK', value: true, primary: true }] }); }
    fileInput.value = '';
  };
  rd.readAsText(f);
}
async function newPlan() {
  if (hasData()) {
    if (planDirty) { if (!await guardUnsaved('start a new plan')) return; }
    else {
      const ok = await dialog({ icon: 'warn', title: 'Start a new plan?', body: 'This clears every course and the name, ID and advisor fields. Your saved plan file is not affected.',
        buttons: [{ label: 'Cancel', value: false }, { label: 'Start new plan', value: true, danger: true, focus: true }] });
      if (!ok) return;
    }
  }
  plan = emptyPlan(plan.catalog); planDirty = false; renderAll(); banner('Started a new plan.');
}
function renderAll() {
  renderHeader(); renderGrid(); renderChart(); applyToggles(); update();
}

/* ---------- Editor (only in the editor file) ---------- */
let edCat = null, edSel = -1, edAdding = false;
const edStage = el('div', { class: 'ed-stage' });
const edImg = el('img', { alt: 'Flow chart being edited' });
const edLayer = el('div');
edStage.append(edImg, edLayer);
const boxPanel = el('div', { class: 'panel ed-boxpanel' });
const yearCard = el('div', { class: 'step-body' });
// Box search: highlights matching boxes; clicking any box or the chart clears it.
const boxSearchCount = el('span', { class: 'note box-search-count' });
const boxSearch = el('input', { type: 'search', class: 'box-search', placeholder: 'Find a box, e.g. CE 461, CHEM, SS, TE', 'aria-label': 'Find a box on the chart', autocomplete: 'off',
  oninput: () => applyBoxSearch(true), onkeydown: e => { if (e.key === 'Escape') { clearBoxSearch(); e.preventDefault(); } } });
function applyBoxSearch(scroll) {
  const q = boxSearch.value.trim().toUpperCase();
  const boxes = [...edLayer.querySelectorAll('.ebox')];
  boxes.forEach(n => n.classList.remove('hit'));
  edStage.classList.toggle('searching', !!q);
  if (!q) { boxSearchCount.textContent = ''; return; }
  const tries = [...new Set([q, normCode(q)])].map(t => t.replace(/\s+/g, ''));
  const hits = boxes.filter(n => { const lab = (n.title || '').toUpperCase().replace(/\s+/g, ''); return tries.some(t => lab.includes(t)); });
  hits.forEach(n => n.classList.add('hit'));
  boxSearchCount.textContent = hits.length ? `${hits.length} ${hits.length === 1 ? 'match' : 'matches'}` : 'No matching boxes';
  if (scroll && hits[0]) hits[0].scrollIntoView({ block: 'center', inline: 'nearest', behavior: 'smooth' });
}
function clearBoxSearch() { if (boxSearch.value) { boxSearch.value = ''; applyBoxSearch(false); } }

function markDirty() {
  editorDirty = true;
  document.querySelectorAll('.dirty-note').forEach(d => { d.textContent = 'Unsaved changes'; d.classList.add('unsaved'); });
}
// editor = the editor copy; planObj = a student's plan to build in (a saved plan file). Neither = the blank template.
function buildFile(editor, planObj) {
  const data = planObj ? DATA : Object.assign({}, DATA, { updated: today() });
  const json = JSON.stringify(data).replace(/<\//g, '<\\/');
  const sn = String(PG().short).replace(/[<>&]/g, '');
  const title = editor ? `${sn} Degree Plan Editor` : planObj ? `${String(planObj.plan.name || 'Student').replace(/[<>&]/g, '')} · ${sn} Degree Plan` : `${sn} Degree Plan Template`;
  return '<!doctype html>\n<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">' +
    `<title>${title}</title><style id="dp-css">${CSS_TEXT}${ST}</head><body>` +
    `<script type="application/json" id="dp-mode">${JSON.stringify(editor && PROGRAM_TAB ? { editor: true, programTab: true } : { editor: !!editor })}${SC}` +
    `<script type="application/json" id="dp-data">${json}${SC}` +
    (planObj ? `<script type="application/json" id="dp-plan">${JSON.stringify(planObj).replace(/<\//g, '<\\/')}${SC}` : '') +
    `<script id="dp-app">${APP_TEXT}${SC}</body></html>`;
}
function exportFiles(which) {
  const stamp = today().replace(/-/g, '.');
  if (which !== 'editor') download(`${shortName()}_DegreePlan_TEMPLATE_v${DATA.toolVersion}_${stamp}.html`, buildFile(false), 'text/html');
  if (which !== 'advisor') download(`${shortName()}_DegreePlan_EDITOR_v${DATA.toolVersion}_${stamp}.html`, buildFile(true), 'text/html');
  if (which === 'advisor') { banner('Template downloaded. Also download the editor file so your changes are there next time.'); return; }
  editorDirty = false;
  document.querySelectorAll('.dirty-note').forEach(d => { d.textContent = 'All changes downloaded'; d.classList.remove('unsaved'); });
}
function step(n, title, sub) {
  return el('div', { class: 'step-head' }, el('span', { class: 'step-n' }, String(n)), el('div', null, el('h2', null, title), sub ? el('p', null, sub) : null));
}

/* Rich-text editing for the student Directions */
function sanitizeHTML(html) {
  const t = document.createElement('template');
  t.innerHTML = html;
  t.content.querySelectorAll('script,style,iframe,object,embed,link,meta,form,input,button').forEach(n => n.remove());
  t.content.querySelectorAll('*').forEach(n => {
    [...n.attributes].forEach(a => {
      const v = a.value.trim().toLowerCase();
      if (/^on/i.test(a.name) || a.name === 'style' || a.name === 'class' || a.name === 'id' || ((a.name === 'href' || a.name === 'src') && v.startsWith('javascript:'))) n.removeAttribute(a.name);
    });
    if (n.tagName === 'A') { n.setAttribute('target', '_blank'); n.setAttribute('rel', 'noopener'); }
  });
  return t.innerHTML;
}

// The editor manual. Rule wording comes from the degree's settings, so it reads right for any program.
const manualHTML = () => {
const ru = RU(), sn = esc(shortName()), te = esc(ru.electiveShort), teOne = esc(electiveOne()), grp = esc(ru.groupItem), grps = esc(ru.groupLabel);
const sub = SR().teSubstitution, gl = esc(ru.gerLabel);
return `
<h1>Editor manual</h1>
<p class="lead">This editor keeps the degree plan tool up to date: catalog years, flow chart boxes, the course list, the elective rules, and the Directions students see. Nothing is uploaded anywhere. Your changes are saved by downloading new files.</p>
<nav class="toc"><b>Contents</b>
<a href="#m-files">1. The files</a><a href="#m-tabs">2. The editor tabs</a><a href="#m-year">3. Add a new catalog year</a>
<a href="#m-boxes">4. Place and edit boxes</a><a href="#m-rules">5. What a box accepts</a><a href="#m-disc">6. ${grps} and ${esc(ru.electiveLabel.toLowerCase())}</a>
<a href="#m-ger">7. ${gl} lists</a><a href="#m-courses">8. Courses, offerings and old numbers</a><a href="#m-dirs">9. Edit the Directions</a>
<a href="#m-publish">10. Save and send out</a><a href="#m-logic">11. How the colors are decided</a><a href="#m-trouble">12. Troubleshooting</a></nav>

<h2 id="m-files">1. The files</h2>
<table class="mt"><tr><th>File</th><th>Who uses it</th><th>What it has</th></tr>
<tr><td><b>${sn}_DegreePlan_EDITOR_v…html</b> (editor)</td><td>You</td><td>The plan, plus the Flowcharts, Courses, Directions and Manual tabs.</td></tr>
<tr><td><b>${sn}_DegreePlan_TEMPLATE_v…html</b> (template)</td><td>Students and advisors</td><td>A blank plan. No editing tabs, so nobody can change the course data by accident.</td></tr>
<tr><td><b>Smith_2425_DegreePlan_…html</b> (saved plan)</td><td>A student and their advisor</td><td>A copy of the template with one student's plan inside. Double-click to open it.</td></tr></table>
<p>The flow: you download the <b>template</b> from the editor and send it out. A student fills it in and clicks <b>Save plan</b>, which makes their own plan file. They email that to their advisor, who opens it, makes changes, and saves again. Every save is a new file with the date and time in its name, so earlier versions are kept.</p>
<p>A web page can't save over itself, so your edits live in the open browser tab until you download them. After an editing session, download <b>both</b> the editor file (to keep) and the template (to send out). The top bar shows <b>Unsaved changes</b> until you download the editor file, and the browser warns you if you try to close the tab before that.</p>

<h2 id="m-tabs">2. The editor tabs</h2>
<ul>
<li><b>Flowcharts</b>: catalog years and the colored boxes for each chart. Work top to bottom.</li>
<li><b>Courses</b>: the course list (names, credits, prerequisites, the terms each runs in), the ${grps.toLowerCase()}, the ${teOne} list, the ${gl} lists, old/new course numbers, and importing and exporting courses as CSV or Excel files.</li>
<li><b>Directions</b>: the help text students see when they click Directions.</li>
<li><b>Manual</b>: this page.</li>
<li><b>Plan (student view)</b>: exactly what students see. Use it to test your changes with a sample plan before you send the file out.</li>
</ul>

<h2 id="m-year">3. Add a new catalog year</h2>
<ol>
<li>Export the new flow chart as a PNG or JPG. A larger image (1600 px wide or more) prints more sharply.</li>
<li>On <b>Flowcharts</b>, step 1, click <b>Add catalog year</b>.</li>
<li>Enter the 4-digit catalog code (for example <code>2728</code> for 2027–28), a label, and choose the image.</li>
<li>Choose <b>Copy boxes from</b> the most similar earlier year. The boxes are scaled to the new image, so most will already be close.</li>
<li>Check the <b>First Fall year</b>. It is the year students start in when they pick this catalog; they can still change it on their plan.</li>
<li>In step 2, move any boxes that shifted, add boxes for new courses, and delete boxes for courses that were removed (see section 4).</li>
<li>Test it on the <b>Plan (student view)</b> tab, then download both files (section 10).</li>
</ol>
<p>To fix a chart image without redoing the boxes, use <b>Replace image</b> in step 1. Boxes are scaled to the new image size; check they still line up.</p>

<h2 id="m-boxes">4. Place and edit boxes</h2>
<ul>
<li><b>Find</b> a box by typing in the search field above the chart (for example <code>CE 461</code>, <code>CHEM</code> or <code>TE</code>). Matching boxes are highlighted; clicking any box clears the search.</li>
<li><b>Select</b> a box by clicking it. Its settings appear in the panel to the right of the chart.</li>
<li><b>Move</b>: drag the box. <b>Resize</b>: drag the orange square at its bottom-right corner.</li>
<li><b>Nudge</b>: arrow keys move the selected box 1 pixel; hold Shift for 10.</li>
<li><b>Add</b>: click <b>Draw new box</b>, then drag a rectangle on the chart. Fill in what the box accepts.</li>
<li><b>Duplicate</b> makes a copy next to the selected box. Handy for a row of similar boxes.</li>
<li><b>Delete box</b>, or press Delete, removes it.</li>
<li>Click <b>View full chart</b> to check the result at a large size.</li>
</ul>
<p>Make each box cover the course box on the chart, including its border. Blue outlines are course boxes, purple ones are elective boxes, and teal ones are ${gl} boxes and ${gl} courses.</p>

<h2 id="m-rules">5. What a box accepts</h2>
<p>Each course box has a line of course numbers that cover it. Two symbols control it:</p>
<table class="mt"><tr><th>You type</th><th>Meaning</th><th>On the chart</th></tr>
<tr><td><code>ES A331</code></td><td>One course</td><td>Whole box colors when it is scheduled</td></tr>
<tr><td><code>CHEM A105 + CHEM A105L</code></td><td><b>+</b> = both belong in this box</td><td>The box splits into two strips, one per course</td></tr>
<tr><td><code>MATH A251 | MATH A251F</code></td><td><b>|</b> = any one of these</td><td>Colors with whichever one is scheduled</td></tr>
<tr><td><code>PHYS A212 + PHYS A212L | PHYS A214 + PHYS A214L</code></td><td>Either pair</td><td>Two strips for whichever pair matches best</td></tr>
</table>
<p>Placeholder codes such as <b>${te}1</b> and <b>${te}2</b> work too. Course numbers are written like <code>CE A432</code>; the tool also accepts <code>CE 432</code>.</p>
<p>An <b>Elective box</b> doesn't name a course: set the box's <b>Type</b> to Elective box, and the student's technical electives fill the elective boxes in the order they are scheduled.</p>
<p>A <b>${gl} box</b> doesn't name a course either. Set the box's <b>Type</b> to ${gl} box and choose a list: any class on that list fills the box (section 7).</p>
<p><b>Fill order</b> works the same way for both. It appears once a chart has more than one box of a kind: two elective boxes, or two boxes for the same ${gl} list. Box 1 gets the student's earliest class, box 2 the next. A box you add or duplicate gets the next number. Boxes with the same number fill from the top of the chart down.</p>
<p>A <b>${gl} course</b> is a box that names its course but is marked as ${gl} on the chart, like <code>WRTG A111</code>. Leave it a course box and tick <b>This course is a ${gl} course</b>. The student's ${gl} summary then counts it next to the ${gl} boxes, once every course in the box is scheduled.</p>

<h2 id="m-disc">6. ${grps} and ${esc(ru.electiveLabel.toLowerCase())}</h2>
<p>The ${grps.toLowerCase()} are step B on the <b>Courses</b> tab, one list for every catalog year. Each ${grp} has a name and its <b>main courses</b>, the course numbers that count for it (a ${grp} can have more than one). A main course counts by covering its box on the chart. A field gets a red border when a course number in it isn't in the course list, is in two ${grps.toLowerCase()}, or has no box on a year's chart; point at the field to see which. The rules students see:</p>
<ul>
<li>One course in each of <b>${pickN()}</b> ${grps.toLowerCase()}.</li>
<li>If a student covers more ${grps.toLowerCase()} than that, the <b>latest-scheduled</b> one counts as ${teOne} instead.</li>
<li>If a student takes two courses in one ${grp}, the <b>later</b> one counts as ${teOne}.</li>
<li>Boxes that count as ${teOne} get a small <b>${te}</b> tag.</li>
</ul>
<p>The ${teOne} boxes are then filled, in term order, from: courses ticked <b>${te}</b> on the Courses tab, the ${te}1/${te}2 codes, and the overflow above. A ${esc(ru.electiveMinLevel)}00-level or higher course from ${esc((ru.electiveDepts || []).join(', ') || 'the listed departments')} that isn't on the list still fills a box, with a "check with your advisor" warning. More electives than boxes are listed as extra in the summary.</p>
${sub ? `<h3>${esc(sub.label || 'Elective substitution')}</h3>
<p>This degree lets <b>${esc(sub.electives || 3)}</b> ${esc(ru.electiveLabel.toLowerCase())} (${esc(sub.credits || 9)} credits or more), all in the same ${grp}, replace one ${grp} course. A student who has one ${grp} short of ${pickN()} and three electives in one ${grp} sees the requirement as met, with this note: <i>${esc(sub.note || '')}</i></p>
<p>For this to work, each elective has to be in its ${grp}: list it under <b>Electives</b> in step B of the Courses tab, or choose the ${grp} in the <b>Elective ${grp}</b> column of the course list. Both show the same thing. A second course in a ${grp} (one that overflows into the electives) belongs to that ${grp} automatically.</p>` : ''}

<h2 id="m-ger">7. ${gl} lists</h2>
<p>Some boxes on a flow chart are filled by a class the student picks from a list, such as Humanities or Social Sciences. The lists are on the <b>Courses</b> tab. There is one set for every catalog year, so a change applies to all the charts.</p>
<ul>
<li><b>The lists themselves</b> are in step C, under the course list (<b>${gl} lists</b> at the top of the tab jumps there). A list is one row: a short <b>code</b> (<code>HU</code>), a <b>name</b> (Humanities), its <b>credits</b>, which a student's plan counts while it holds only the code, and its <b>classes</b>: course numbers separated by commas. A class that is not in the course list gets a red border.</li>
<li><b>The classes of a list</b> are ordinary rows of the course list, and its <b>${gl}</b> column shows the list each one is on. They have a name, credits, terms and prerequisites like every other course, and are edited in the same place.</li>
<li><b>To put a course on a list</b>, choose the list in its ${gl} cell, or add its number to the list's classes in step C. A class can be on two lists (put it in both lists' classes); it then fills a box of each, and its ${gl} cell shows both.</li>
<li><b>To see one list's classes</b>, choose the list in the filter under the <b>${gl}</b> column; <b>Clear</b> shows every course again. <b>Add course</b> while the filter is on puts the new course on that list.</li>
<li><b>To add many classes at once</b>, click <b>Import from a file</b> and choose the list under <b>Options</b> (section 8).</li>
</ul>
<p>What students do: they type the code, <code>HU</code>, in a Class cell and the list of Humanities classes appears. Choosing one puts its course number in the plan and colors the box. A student who hasn't decided leaves <code>HU</code> in the plan; the box is still colored, and the summary shows it as not chosen yet. Plans made before the lists used codes such as <code>HU1</code> or <code>SS2</code>; they keep working.</p>
<p>Make a list only for a box the student fills with a class of their choice. A ${gl} box that names its course needs no list; mark it as a ${gl} course instead (section 5).</p>
<p>A class that has its own box on the chart fills that box, not a ${gl} box, even if it is on a list.</p>

<h2 id="m-courses">8. Courses, offerings and old numbers</h2>
<ul>
<li><b>Add course</b>: type the number and click Add course, then fill in the name and credits.</li>
<li><b>Fall, Spring, Summer</b>: tick every term the course runs in. If a student schedules it in a term that isn't ticked, its box turns <b>black</b> and they see a warning. Summer is off unless you tick it, so tick Summer for each course that runs in the summer. A course with no terms ticked is never flagged.</li>
<li><b>Prerequisites</b>: the numbers of the courses a student needs first, separated by commas, like <code>CE 431, ES 331</code>. All of them have to be in an earlier term of the student's plan. If one is missing, in the same term or later, the course's box turns <b>black</b> and the student sees an error that names it. Leave the cell empty for no check, and leave out a course that may be taken in the same term. A number shown in red is not in the course list. To see every course that needs a given course, type its number in the filter under <b>Prerequisites</b>.</li>
<li><b>${gl}</b>: the ${gl} list the course is on; choose it from the list (section 7).</li>
<li><b>${te}</b>: tick to put a course on the ${teOne} list.</li>
<li><b>Equivalent course numbers</b>: one group per line, like <code>CE A410 = CE A422</code>. The first number is the one used on the chart; the others count for the same box. Use this when a course is renumbered.</li>
<li>The course list is shared by every catalog year.</li>
<li>The tab has four parts: the course list, the ${grps.toLowerCase()}, the ${gl} lists and the equivalent course numbers. The links at the top of the tab jump to each one.</li>
</ul>
<h3>Import from a file</h3>
<p><b>Import from a file</b> adds many courses at once. It reads a <b>CSV</b> file or an <b>Excel workbook</b> (.xlsx), or rows you paste in. It has two steps, and nothing changes until you click the Import button at the end.</p>
<p><b>Step 1, File and columns</b></p>
<ul>
<li><b>File</b>: choose the file, or drop it on the window. For a workbook with several sheets, pick the sheet. An older .xls file has to be saved as .xlsx or CSV first. <b>Or paste the rows</b> takes rows copied from a spreadsheet or a web page; course numbers alone work too (<code>HIST A101, HIST A102</code>).</li>
<li><b>Columns</b>: above each column, choose what it holds. The tool makes a first guess from the column names. Only the course number is needed. The rest can be the name, credits, terms (<code>Fall, Spring</code> or <code>FS</code>), prerequisites, ${gl} lists (codes or names) and whether the course is on the elective list (<code>yes</code>). If the file keeps the subject and the number apart (<code>PHIL</code> and <code>201</code>), choose <b>Subject, if separate</b> for the first.</li>
</ul>
<p>Click <b>Next</b>. <b>Back</b> returns here without losing anything.</p>
<p><b>Step 2, Options and check</b></p>
<ul>
<li><b>Options</b>: put every course on one ${gl} list; choose whether a course that is already in the course list keeps its name, credits and terms or takes the file's; and tick the terms a new course runs in when the file has none for it. When a list is chosen, you can also take off it the classes that are not in the file, which is how to bring a list up to date each year.</li>
<li><b>Check</b>: every course in the file is listed with what will happen to it. <b>New</b> courses are added. A course that is <b>already there</b> is not added twice; where its name, credits or terms differ from the file, the row says so. A course that is in the file twice is listed once, with a note of the row that repeats it. A row without a course number is not imported; a line under the list names it.</li>
<li>The counts above the list are buttons. Click <b>new</b>, <b>changed</b>, <b>already there</b> or <b>with notes</b> to see only those courses, and <b>All</b> to see every course again.</li>
<li><b>Untick</b> a course to leave it out of the import; the checkbox in the heading ticks or unticks all the courses shown. The Import button says how many courses it will bring in.</li>
</ul>

<h3>Export to a file</h3>
<p><b>Export to a file</b> saves every course in the list as a CSV file, which Excel and other spreadsheets open. The filters do not apply: the file always has the whole list. It has the columns of the course list, with the terms in one column (<code>Fall, Spring</code>), so <b>Import from a file</b> reads it back. Importing it again adds courses and changes names, credits, terms and prerequisites, but it never removes anything: a course, a prerequisite, a ${gl} list or an elective tick that you delete in the file stays in the course list.</p>

<h2 id="m-dirs">9. Edit the Directions</h2>
<p>The <b>Directions</b> tab is a small word processor. Use the buttons for headings, bold, lists and links. <b>Preview</b> shows the pop-up exactly as students see it. <b>Reset to default</b> brings back the original text.</p>

<h2 id="m-publish">10. Save and send out</h2>
<ol>
<li>Set the <b>Tool version</b> in the top bar (for example 7.1). It appears on the plan and in the file names.</li>
<li>Click <b>Download editor file</b> (or press <b>Ctrl+S</b> / <b>⌘S</b> on any editor tab) and keep it. This is your copy for next time.</li>
<li>Click <b>Download template</b>. Send it to students and advisors, or replace the copy on the department drive or website.</li>
<li>Delete or archive older versions so nobody uses an outdated chart.</li>
</ol>
<p>A saved plan file keeps the course data and charts of the template it was made from. To move an older plan onto a newer version, open the new template, click <b>Open plan</b>, pick the old plan file (.html, or an older .json), and save. A plan for a catalog year the newer template doesn't include opens without a chart.</p>
<p>The files, including each saved plan, are about 2–3 MB because the chart images are inside them. If an email system blocks .html attachments, zip the file or share it from a drive.</p>

<h2 id="m-logic">11. How the colors are decided</h2>
<ol>
<li>Each course a student enters gets a term code (F24, S25, R25 for summer) from the First Fall year.</li>
<li>Each box takes the matching courses. If the same course is entered twice, only the latest one counts, and the student sees a warning.</li>
<li>Color: <b>green</b> X (completed), <b>yellow</b> IP (in progress), <b>red</b> planned, <b>black</b> scheduled in a term it isn't offered, or without one of its prerequisites in an earlier term.</li>
<li>Then the ${grp} and ${teOne} rules from section 6 run, and each ${gl} box takes a class from its list (section 7).</li>
<li>Courses that don't belong to any box are listed under the requirement summary as "Not on this flow chart".</li>
</ol>

<h2 id="m-trouble">12. Troubleshooting</h2>
<table class="mt"><tr><th>Problem</th><th>Fix</th></tr>
<tr><td>A course doesn't color its box</td><td>Check the box accepts that exact number (section 5), or add the old number as an equivalent (section 8).</td></tr>
<tr><td>A ${gl} class doesn't color its box</td><td>Check the class has the list's code in its ${gl} cell on the Courses tab, and that the box's Type is ${gl} box with that list chosen (section 7).</td></tr>
<tr><td>"Not in course list"</td><td>Add the course on the Courses tab.</td></tr>
<tr><td>A box is black for no reason</td><td>Check which terms are ticked for that course on the Courses tab. A course in a summer term needs Summer ticked. Also check its Prerequisites: each one has to be in an earlier term of the plan.</td></tr>
<tr><td>The colored cover is offset</td><td>Select the box in step 2 and drag or nudge it.</td></tr>
<tr><td>My changes are gone</td><td>They were not downloaded. Always download the editor file before closing.</td></tr>
<tr><td>Students can't open the file from email</td><td>Zip it, or share it from a drive or website.</td></tr></table>`;
};

// The group rule's names and number (Program tab) show in the groups' step on the Courses tab.
function refreshGroups() { const f = sheets.courses && sheets.courses._renderGroups; if (f) f(); }
function setupEditor() {
  window.addEventListener('beforeunload', e => { if (editorDirty) { e.preventDefault(); e.returnValue = ''; } });

  /* Editor top bar (shown on every tab except the student Plan view) */
  edBar.append(
    el('div', { class: 'brand' }, el('b', null, `${PG().short} Degree Plan`), el('span', null, 'Editor')),
    el('span', { class: 'sep' }),
    el('button', { class: 'primary', onclick: () => exportFiles('advisor'), title: 'The blank template you send to students and advisors' }, 'Download template'),
    el('button', { onclick: () => exportFiles('editor'), title: 'Your copy of the editor, with these changes, for next time' }, 'Download editor file'),
    el('span', { class: 'sep' }),
    el('label', null, 'Tool version', el('input', { type: 'text', value: DATA.toolVersion, size: 5, class: 'ver-input', oninput: e => { DATA.toolVersion = e.target.value; markDirty(); } })),
    el('span', { class: 'save-state dirty-note' }, 'No changes yet'),
    el('span', { class: 'spacer' }),
    el('button', { onclick: () => showSheet('manual') }, 'Manual'));

  /* Flowcharts sheet: 1 catalog year, 2 boxes. The groups (disciplines) are on the Courses tab, the same for every year. */
  const fs = addSheet('flowcharts', 'Flowcharts');
  const addBtn = el('button', { class: 'draw-btn', onclick: () => { edAdding = !edAdding; addBtn.classList.toggle('primary', edAdding); edStage.classList.toggle('adding', edAdding); } }, 'Draw new box');
  fs._addBtn = addBtn;
  fs.append(el('div', { class: 'ed-page' },
    el('section', { class: 'step' }, step(1, 'Catalog year', `Pick the year to work on, or add a new one. Everything below applies to this year. The ${String(RU().groupLabel).toLowerCase()} are on the Courses tab, the same for every year.`), yearCard),
    el('section', { class: 'step' }, step(2, 'Boxes on the flow chart', 'Each box is where a colored cover appears. Click a box to edit it; drag to move; drag the orange corner to resize; arrow keys nudge (Shift = 10 px).'),
      el('div', { class: 'toolbar' }, boxSearch, boxSearchCount, el('span', { class: 'sep' }), addBtn, el('button', { onclick: () => showFullChart(edCat, true) }, 'View full chart'),
        el('span', { class: 'note' }, el('i', { class: 'key-swatch blue' }), 'course box', el('i', { class: 'key-swatch purple' }), electiveOne() + ' box', el('i', { class: 'key-swatch teal' }), RU().gerLabel + ' box or course')),
      el('div', { class: 'ed-layout' }, el('div', { class: 'ed-stage-wrap' }, edStage), boxPanel))));


  /* Program sheet: names shown on the form, and the rule settings (Program tab builds only) */
  if (PROGRAM_TAB) {
  const ps = addSheet('program', 'Program');
  const pf = (label, get, set, hint, type) => {
    const inp = el('input', { type: type || 'text', value: get(), oninput: e => { set(e.target.value); markDirty(); renderHeader(); refreshGroups(); update(); } });
    return el('label', { class: 'pf' }, el('span', null, label), inp, hint ? el('small', null, hint) : null);
  };
  ps.append(el('div', { class: 'ed-page' },
    el('section', { class: 'step' }, step('P', 'Program names', 'Shown at the top of every plan, on printouts, in the top bar and in file names.'),
      el('div', { class: 'pf-grid' },
        pf('University', () => PG().university, v => PG().university = v, 'First line of the form header'),
        pf('College', () => PG().college, v => PG().college = v, 'Second line'),
        pf('Form title', () => PG().formTitle, v => PG().formTitle = v, 'Third line, e.g. Civil Engineering - Degree Plan Form'),
        pf('Degree', () => PG().degree, v => PG().degree = v, 'Full degree name'),
        pf('Short name', () => PG().short, v => PG().short = v, 'Used in the top bar and file names, e.g. BSCE'))),
    el('section', { class: 'step' }, step('R', 'Requirement rules', 'Names and numbers for the two built-in rules. Leave the groups empty (Courses tab, step B) or add no elective boxes if your program doesn\'t use one.'),
      el('div', { class: 'pf-grid' },
        pf('Group rule name', () => RU().groupLabel, v => RU().groupLabel = v, 'e.g. Disciplines, Tracks, Concentrations'),
        pf('One group is called a', () => RU().groupItem, v => RU().groupItem = v, 'e.g. discipline, track'),
        pf('Students must pick', () => RU().groupPick, v => RU().groupPick = Number(v) || 0, 'How many groups count; extras become electives', 'number'),
        pf('Elective pool name', () => RU().electiveLabel, v => RU().electiveLabel = v, 'e.g. Technical electives, Free electives'),
        pf('Elective code', () => RU().electiveShort, v => RU().electiveShort = v, 'Short label on the elective boxes, e.g. TE'),
        pf('Departments for unlisted electives', () => (RU().electiveDepts || []).join(', '), v => RU().electiveDepts = v.split(',').map(x => x.trim().toUpperCase()).filter(Boolean), 'Upper-level courses from these departments still fill an elective box, with a warning'),
        pf('Lowest level for unlisted electives', () => RU().electiveMinLevel, v => RU().electiveMinLevel = Number(v) || 3, '3 = 300-level and up', 'number'),
        pf('General education name', () => RU().gerLabel, v => { RU().gerLabel = v.trim() || 'GER'; renderGers(); },
          'Names the lists of classes that fill general education boxes, e.g. GER, Gen ed, Core')))));
  }

  /* Courses sheet */
  const cs = addSheet('courses', 'Courses');
  const tbody = el('tbody');
  // Equivalent course numbers (step D): one line per group. The box is as tall as its lines, and grows as you type.
  const eqArea = el('textarea', { class: 'eq-area', rows: 1, spellcheck: 'false', placeholder: 'CE A410 = CE A422', 'aria-label': 'Equivalent course numbers',
    oninput: () => { fitEq(); DATA.equivalents = eqArea.value.split('\n').map(l => l.split('=').map(normCode).filter(Boolean)).filter(g => g.length > 1); rebuildCanon(); markDirty(); update(); } });
  const fitEq = () => { eqArea.rows = Math.max(1, eqArea.value.split('\n').length); };
  const hasDisc = !!SR().teSubstitution;
  const groupNames = () => [...new Set(GROUPS().map(d => d.name.trim()).filter(Boolean))];

  // Column filters. Every filter that is set must match (any combination). Text filters match anywhere in the value.
  const F = { code: '', name: '', prereqs: '', F: '', S: '', R: '', credits: '', ger: '', te: '', disc: '' };
  let gerMap = {};   // course -> the codes of the GER lists it is on; rebuilt with the table
  const fText = (key, ph) => { const i = el('input', { type: 'search', class: 'col-filter', placeholder: ph, 'aria-label': 'Filter ' + ph, oninput: () => { F[key] = i.value; renderCourses(); } }); i.dataset.f = key; return i; };
  const fSel = (key, opts, label) => { const sl = el('select', { class: 'col-filter', 'aria-label': 'Filter ' + label, onchange: () => { F[key] = sl.value; renderCourses(); } }, opts.map(([v, t]) => el('option', { value: v }, t))); sl.dataset.f = key; return sl; };
  const yesNo = label => [['', 'Any'], ['y', 'Yes'], ['n', 'No']];
  const filterRow = el('tr', { class: 'filters' },
    el('th', null, fText('code', 'Course')), el('th', null, fText('name', 'Name')), el('th', null, fText('prereqs', 'Prerequisite')),
    el('th', null, fSel('F', yesNo('Fall'), 'Fall')), el('th', null, fSel('S', yesNo('Spring'), 'Spring')), el('th', null, fSel('R', yesNo('Summer'), 'Summer')),
    el('th', { class: 'num' }, Object.assign(fText('credits', 'Credits'), { placeholder: 'Any' })), el('th', { class: 'col-ger' }, fSel('ger', [['', 'Any']], RU().gerLabel + ' list')), el('th', null, fSel('te', [['', 'Any'], ['y', 'Yes'], ['n', 'No']], 'elective list')),
    hasDisc ? el('th', null, el('select', { class: 'col-filter disc-filter', 'aria-label': 'Filter elective ' + RU().groupItem, onchange: e => { F.disc = e.target.value; renderCourses(); } })) : null,
    el('th', { class: 'row-act' }, el('button', { class: 'link', title: 'Show every course', onclick: () => clearFilters() }, 'Clear')));
  function fillDiscFilter() {
    const sl = filterRow.querySelector('.disc-filter'); if (!sl) return;
    sl.innerHTML = '';
    if (F.disc && F.disc !== '-' && !groupNames().includes(F.disc)) F.disc = '';
    sl.append(el('option', { value: '' }, 'Any'), ...groupNames().map(n => el('option', { value: n }, n)), el('option', { value: '-' }, 'None'));
    sl.value = F.disc;
  }
  // The GER column is there once the program has a list. Its filter offers each list, and "none".
  function syncGerColumn() {
    courseTable.classList.toggle('no-ger', !GERS().length);
    const sl = filterRow.querySelector('[data-f="ger"]');
    sl.replaceChildren(el('option', { value: '' }, 'Any'), ...GERS().map(g => el('option', { value: g.code, title: g.name || '' }, g.code)), el('option', { value: '-' }, 'None'));
    if (F.ger && F.ger !== '-' && !GERS().some(g => g.code === F.ger)) F.ger = '';
    sl.value = F.ger;
  }
  function clearFilters(keep) {
    for (const k in F) F[k] = '';
    Object.assign(F, keep || {});
    filterRow.querySelectorAll('[data-f], .disc-filter').forEach(i => { i.value = F[i.dataset.f || 'disc'] || ''; });
    renderCourses();
  }
  function matches(k, c) {
    const has = (q, v) => !q.trim() || String(v || '').toUpperCase().includes(q.trim().toUpperCase());
    // Course numbers also match the way students type them: "ce 432" finds CE A432.
    const codeOk = has(F.code, k) || (!!normCode(F.code) && k.includes(normCode(F.code)));
    if (!codeOk || !has(F.name, c.name)) return false;
    // "ce 431" finds every course that needs CE A431.
    const pre = coursePrereqs(c);
    if (F.prereqs.trim() && !has(F.prereqs, pre.join(', ')) && !(normCode(F.prereqs) && pre.some(x => x.includes(normCode(F.prereqs))))) return false;
    for (const t of ['F', 'S', 'R']) if (F[t] && (F[t] === 'y') !== courseTerms(c).includes(t)) return false;
    if (F.credits.trim() && String(c.credits) !== F.credits.trim()) return false;
    const on = gerMap[canon(k)] || [];
    if (F.ger && (F.ger === '-' ? on.length > 0 : !on.includes(F.ger))) return false;
    if (F.te && (F.te === 'y') !== !!c.te) return false;
    if (F.disc) { const g = electiveGroup(k); if (F.disc === '-' ? !!g : !g || g.name.trim() !== F.disc) return false; }
    return true;
  }

  // "+ Add course" puts an empty row at the top. Typing the course number (Enter or leaving the box) creates the course
  // and filters the list down to it, so it is easy to fill in the rest.
  let adding = false;
  // Every course, whatever the filters show: a filter left on would otherwise leave courses out of the file.
  function exportCourses() {
    const n = Object.keys(DATA.courses).length;
    if (!n) { banner('The course list is empty, so there is nothing to export.', true); return; }
    const name = `${shortName()}_Courses_${today().replace(/-/g, '.')}.csv`;
    download(name, coursesCsv(), 'text/csv;charset=utf-8');
    banner(`Saved ${n} course${n === 1 ? '' : 's'} to ${name}.`);
  }
  function addCourseRow() {
    if (adding) { const i = tbody.querySelector('tr.new-row input'); if (i) i.focus(); return; }
    adding = true; renderCourses();
  }
  function newRow() {
    const inp = el('input', { type: 'text', class: 'new-code', placeholder: 'Course number, e.g. CE A455', 'aria-label': 'New course number' });
    let done = false;
    const commit = () => {
      if (done) return; done = true;
      const code = normCode(inp.value);
      adding = false;
      if (!code) { renderCourses(); return; }
      // While one GER list is showing, a course added here goes on that list.
      const list = GERS().find(g => g.code === F.ger), isNew = !DATA.courses[code], joins = !!list && !gersOf(code).includes(list.code);
      if (isNew) DATA.courses[code] = { name: '', terms: ['F', 'S'], credits: 3 };
      else if (joins) banner(`${code} was already a course. It is on the ${list.name || list.code} list now.`);
      else banner(code + ' is already in the list.', true);
      if (joins) setCourseGers(code, [...gersOf(code), list.code]);
      if (isNew || joins) { markDirty(); renderGers(); update(); }
      clearFilters(list ? { code, ger: list.code } : { code });
      const nm = tbody.querySelector('tr:not(.new-row) input[type=text]'); if (nm) nm.focus();
    };
    inp.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); commit(); } else if (e.key === 'Escape') { done = true; adding = false; renderCourses(); } });
    inp.addEventListener('blur', commit);
    // Focus the new row and bring it into view below the sticky header, even when the list was scrolled down.
    setTimeout(() => { inp.focus({ preventScroll: true }); inp.scrollIntoView({ block: 'center' }); }, 0);
    const cols = 10 + (hasDisc ? 1 : 0), list = GERS().find(g => g.code === F.ger);
    return el('tr', { class: 'new-row' }, el('td', null, inp), el('td', { colspan: cols - 1, class: 'hint' }, 'Type the course number and press Enter. Esc cancels.' + (list ? ` The course goes on the ${list.name || list.code} list.` : '')));
  }

  // The course list is long, so the sections below it are one click away from anywhere on the tab.
  const groupSection = el('section', { class: 'step', id: 'step-groups' });   // filled by renderGroups()
  const gerSection = el('section', { class: 'step', id: 'step-ger' });   // filled by renderGers()
  const jump = id => el('button', { class: 'link', onclick: () => document.getElementById(id).scrollIntoView({ block: 'start', behavior: 'smooth' }) });
  const gerJump = jump('step-ger'), groupJump = jump('step-groups');
  cs.append(el('div', { class: 'ed-page' },
    el('nav', { class: 'page-nav', 'aria-label': 'Sections of the Courses tab' }, el('span', null, 'On this tab'),
      Object.assign(jump('step-courses'), { textContent: 'Course list' }), groupJump, gerJump, Object.assign(jump('step-equiv'), { textContent: 'Equivalent course numbers' })),
    el('section', { class: 'step', id: 'step-courses' }, step('A', 'Course list', `Shared by every catalog year. Tick the terms each course runs in: a student who schedules it in another term (summer included) sees it in black with a warning. Prerequisites are course numbers separated by commas, such as CE 431, ES 331: a student who doesn't have them in an earlier term sees the course in black too. ${RU().gerLabel} is the ${RU().gerLabel} list a course is on (the lists are in step C). Tick ${RU().electiveShort || cap(electiveOne())} to put a course on the ${electiveOne()} list. Use the boxes under the column names to filter by any combination. Import from a file adds many courses at once from a CSV file or an Excel workbook. Export to a file saves the whole list as a CSV file.`),
      el('div', { class: 'toolbar' }, el('button', { class: 'primary', onclick: addCourseRow }, icon('plus'), 'Add course'),
        el('button', { onclick: () => openImport(F.ger && F.ger !== '-' ? F.ger : '') }, icon('upload'), 'Import from a file'),
        el('button', { title: 'Save every course in the list as a CSV file, which Excel opens. The filters do not apply.', onclick: exportCourses }, icon('download'), 'Export to a file'),
        el('span', { class: 'note course-count' }), ...(PROGRAM_TAB ? [el('span', { class: 'sep' }),
      el('button', { class: 'quiet', onclick: async () => {
        const ok = await dialog({ icon: 'warn', title: 'Remove every course?', body: `All ${Object.keys(DATA.courses).length} courses will be removed, and the ${RU().gerLabel} lists and the ${String(RU().groupLabel).toLowerCase()} are emptied. Use this when starting a different program, then import your own list.`, buttons: [{ label: 'Cancel', value: false }, { label: 'Remove all', value: true, danger: true, focus: true }] });
        if (ok) { DATA.courses = {}; DATA.gers.forEach(g => { g.courses = []; }); GROUPS().forEach(d => { d.codes = []; d.electives = []; }); markDirty(); renderGers(); renderGroups(); renderCourses(); update(); }
      } }, 'Remove all')] : [])),
      el('table', { class: 'courses' }, el('thead', null, el('tr', null, el('th', { class: 'w-code' }, 'Course'), el('th', null, 'Name'),
        el('th', { class: 'w-pre', title: 'Course numbers separated by commas. Each one has to be scheduled in an earlier term.' }, 'Prerequisites'), el('th', { class: 'terms-h' }, 'Fall'), el('th', { class: 'terms-h' }, 'Spring'), el('th', { class: 'terms-h' }, 'Summer'), el('th', { class: 'w-cr num' }, 'Credits'),
        el('th', { class: 'w-ger col-ger', title: 'The list this course is on. The lists are in step C.' }, RU().gerLabel), el('th', { class: 'w-te', title: `On the ${electiveOne()} list` }, RU().electiveShort || cap(electiveOne())),
        hasDisc ? el('th', { class: 'w-disc', title: `For ${SR().teSubstitution.label || 'the substitution rule'}: the ${RU().groupItem} this elective is in. The same as the Electives of the ${String(RU().groupLabel).toLowerCase()} in step B.` }, `Elective ${RU().groupItem}`) : null,
        // Also in the sticky header, so a course can be added without scrolling back to the top.
        el('th', { class: 'row-act' }, el('button', { class: 'icon-btn add-btn', title: 'Add course', 'aria-label': 'Add course', onclick: addCourseRow }, icon('plus')))), filterRow), tbody)),
    groupSection,
    gerSection,
    el('section', { class: 'step', id: 'step-equiv' }, step('D', 'Equivalent course numbers', 'One group per line, separated by "=". The first number is the one the flow chart uses; older numbers count for the same box. Example: CE A410 = CE A422'), eqArea)));
  const courseTable = cs.querySelector('#step-courses table.courses'), gerTh = courseTable.querySelector('th.w-ger');
  eqArea.value = (DATA.equivalents || []).map(g => g.join(' = ')).join('\n');
  fitEq();
  // The Elective group column: the group whose electives (step B) this course is in. Choosing one puts it there.
  function discSelect(k) {
    const own = electiveGroup(k);
    const sel = el('select', { 'aria-label': `Elective ${RU().groupItem} of ${k}`, onchange: () => {
      setElectiveGroup(k, sel.value === '' ? null : GROUPS()[Number(sel.value)]); markDirty(); renderGroups(); update(); } },
      el('option', { value: '', 'aria-label': 'None' }, ''), GROUPS().map((d, i) => el('option', { value: String(i) }, d.name.trim() || `(${RU().groupItem} with no name)`)));
    sel.value = own ? String(GROUPS().indexOf(own)) : '';
    return sel;
  }
  // Prerequisites: course numbers separated by commas, tidied up (ce431 -> CE A431) when you leave the cell.
  // A number that isn't in the course list, or the course itself, is marked: a student could never satisfy it.
  function prereqInput(k, c) {
    const inp = el('input', { type: 'text', value: coursePrereqs(c).join(', '), 'aria-label': `Prerequisites of ${k}`, spellcheck: 'false', autocomplete: 'off',
      oninput: () => { setCoursePrereqs(c, parsePrereqs(inp.value)); check(); markDirty(); update(); },
      onchange: () => { inp.value = coursePrereqs(c).join(', '); } });
    const check = () => {
      const bad = coursePrereqs(c).filter(x => !course(x) || canon(x) === canon(k));
      inp.classList.toggle('pre-bad', bad.length > 0);
      inp.title = bad.map(x => canon(x) === canon(k) ? `${x} is this course itself.` : `${x} is not in the course list.`).join(' ');
    };
    check();
    return inp;
  }
  // The GER column: the list a course is on, chosen like the Elective discipline. A class on two lists (it fills a box
  // of each) shows both as one choice, which stays until another is chosen; a class goes on a second list in step C.
  function gerSelect(k) {
    const on = gerMap[canon(k)] || [];
    const sel = el('select', { 'aria-label': `${RU().gerLabel} list of ${k}`, onchange: () => {
        if (sel.value === '*') return;
        setCourseGers(k, sel.value ? [sel.value] : []); markDirty(); renderGers(); update();
      } },
      el('option', { value: '', 'aria-label': 'None' }, ''), on.length > 1 ? el('option', { value: '*' }, on.join(', ')) : null,
      GERS().map(g => el('option', { value: g.code, title: g.name || '' }, g.code)));
    sel.value = on.length > 1 ? '*' : on[0] || '';
    return sel;
  }
  function renderCourses() {
    tbody.innerHTML = '';
    fillDiscFilter();
    syncGerColumn();
    gerMap = {};
    for (const g of GERS()) for (const c of g.courses || []) { const key = canon(normCode(c)); (gerMap[key] = gerMap[key] || []).push(g.code); }
    if (adding) tbody.append(newRow());
    const keys = Object.keys(DATA.courses).sort();
    let shown = 0;
    for (const k of keys) {
      const c = DATA.courses[k];
      if (!matches(k, c)) continue;
      shown++;
      const termBox = t => el('td', { class: 'chk' }, el('input', { type: 'checkbox', title: `${k} runs in ${TERM_WORD[t]}`, checked: courseTerms(c).includes(t),
        onchange: e => { const now = courseTerms(c).filter(x => x !== t); if (e.target.checked) now.push(t); setCourseTerms(c, now); markDirty(); update(); } }));
      tbody.append(el('tr', null,
        el('td', null, k),
        el('td', { class: 'cell-in' }, el('input', { type: 'text', value: c.name || '', oninput: e => { c.name = e.target.value; markDirty(); update(); } })),
        el('td', { class: 'cell-in' }, prereqInput(k, c)),
        termBox('F'), termBox('S'), termBox('R'),
        el('td', { class: 'cell-in num' }, el('input', { type: 'number', value: c.credits, min: 0, step: 1, oninput: e => { c.credits = Number(e.target.value) || 0; markDirty(); update(); } })),
        el('td', { class: 'cell-in col-ger' }, gerSelect(k)),
        el('td', { class: 'chk' }, el('input', { type: 'checkbox', checked: !!c.te, onchange: e => { if (e.target.checked) c.te = true; else delete c.te; markDirty(); update(); } })),
        hasDisc ? el('td', { class: 'cell-in' }, discSelect(k)) : null,
        el('td', { class: 'row-act' }, el('button', { class: 'icon-btn del', title: `Delete ${k}`, 'aria-label': `Delete ${k}`, onclick: async () => {
          const on = DATA.gers.filter(g => (g.courses || []).includes(k)).map(g => g.name || g.code);
          const inGroups = GROUPS().filter(d => d.codes.includes(k) || d.electives.includes(k)).map(d => d.name || 'a ' + RU().groupItem);
          const ok = await dialog({ icon: 'warn', title: `Delete ${k}?`, body: 'Students who enter this course will see "Not in course list".' + (on.length ? ` It also comes off the ${esc(on.join(', '))} list.` : '')
              + (inGroups.length ? ` It is no longer in ${esc(inGroups.join(', '))}.` : ''),
            buttons: [{ label: 'Cancel', value: false }, { label: 'Delete', value: true, danger: true, focus: true }] });
          if (ok) {
            delete DATA.courses[k];
            DATA.gers.forEach(g => { if (g.courses) g.courses = g.courses.filter(x => x !== k); });
            GROUPS().forEach(d => { d.codes = d.codes.filter(x => x !== k); d.electives = d.electives.filter(x => x !== k); });
            markDirty(); renderGers(); renderGroups(); renderCourses(); update();
          }
        } }, icon('trash')))));
    }
    const filtered = Object.values(F).some(v => String(v).trim());
    cs.querySelector('.course-count').textContent = filtered ? `Showing ${shown} of ${keys.length} courses` : `${keys.length} courses`;
    if (!shown && !adding) tbody.append(el('tr', null, el('td', { colspan: 11, class: 'hint' }, 'No courses match these filters.')));
  }
  renderCourses();

  /* Groups (step B of the Courses tab): the "one course in N of these" rule, UAA BSCE's disciplines. A group's main
     courses count for it; with a substitution rule, its electives are the ones that count as in it. A field with a
     course number that can't work has a red border, and says why when you point at it (groupProblems). */
  function checkGroups() { groupSection.querySelectorAll('input').forEach(i => i._check && i._check()); }
  function groupCodesInput(d, field) {
    const inp = el('input', { type: 'text', value: d[field].join(', '), spellcheck: 'false', autocomplete: 'off',
      placeholder: field === 'codes' ? 'Course numbers, such as CE A432, CE A433' : 'Course numbers, such as CE A451, CE A454',
      'aria-label': `${field === 'codes' ? 'Main courses' : 'Electives'} of ${d.name || 'this ' + RU().groupItem}`,
      oninput: () => { d[field] = parsePrereqs(inp.value); markDirty(); checkGroups(); update(); },
      // Leaving the field tidies the numbers (ce432 -> CE A432); the Elective column of the course list follows.
      onchange: () => { inp.value = d[field].join(', '); if (field === 'electives') renderCourses(); } });
    inp._check = () => { const p = groupProblems(d, field); inp.classList.toggle('pre-bad', p.length > 0); inp.title = p.join(' '); };
    return inp;
  }
  async function deleteGroup(d) {
    const item = RU().groupItem;
    if (d.codes.length || d.electives.length) {
      const ok = await dialog({ icon: 'warn', title: `Delete ${d.name.trim() || 'this ' + item}?`, body: `Its courses stay in the course list, but they no longer count for a ${esc(item)}.`,
        buttons: [{ label: 'Cancel', value: false }, { label: `Delete ${esc(item)}`, value: true, danger: true, focus: true }] });
      if (!ok) return;
    }
    if (F.disc && F.disc === d.name.trim()) F.disc = '';
    GROUPS().splice(GROUPS().indexOf(d), 1);
    markDirty(); renderGroups(); renderCourses(); update();
  }
  function groupRow(d) {
    const item = RU().groupItem;
    const nameIn = el('input', { type: 'text', value: d.name, placeholder: 'Name', 'aria-label': `Name of the ${item}`, autocomplete: 'off',
      oninput: () => {
        const was = d.name.trim();
        d.name = nameIn.value;
        if (F.disc && F.disc === was) F.disc = d.name.trim();   // a filter on the old name follows the new one
        markDirty(); checkGroups(); update();
      },
      onchange: () => { d.name = nameIn.value.trim(); nameIn.value = d.name; renderCourses(); } });
    nameIn._check = () => { const p = groupNameProblem(d); nameIn.classList.toggle('pre-bad', !!p); nameIn.title = p; };
    return el('tr', null, el('td', null, nameIn), el('td', null, groupCodesInput(d, 'codes')), hasDisc ? el('td', null, groupCodesInput(d, 'electives')) : null,
      el('td', { class: 'ger-act' }, el('button', { class: 'icon-btn del', title: `Delete this ${item}`, 'aria-label': `Delete ${d.name.trim() || 'this ' + item}`, onclick: () => deleteGroup(d) }, icon('trash'))));
  }
  function renderGroups() {
    const item = RU().groupItem, label = String(RU().groupLabel), sub = SR().teSubstitution;
    groupJump.textContent = label;
    groupSection.replaceChildren(
      step('B', label, `Students take one course in ${pickN() || 'N'} of these ${label.toLowerCase()}, the same for every catalog year.${pickN() ? '' : ' (N is "Students must pick" on the Program tab.)'} Main courses count for their ${item}; an extra ${item}, or a second course in one, counts as ${electiveOne()}.`
        + (hasDisc ? ` Electives are the ${electiveOne()}s in each ${item}, for ${sub.label || 'the substitution rule'} (the course list's Elective ${item} column sets them too).` : '')
        + ` A red border marks a course number that can't count: point at it to see why.` + (PROGRAM_TAB ? ` Delete every ${item} if your program has no such rule.` : '')),
      GROUPS().length ? el('table', { class: 'disc-table group-table' + (hasDisc ? ' with-electives' : '') }, el('thead', null, el('tr', null, el('th', null, cap(item)), el('th', null, 'Main courses'),
          hasDisc ? el('th', null, `Electives (${sub.label || 'substitution'})`) : null, el('th'))),
          el('tbody', null, GROUPS().map(groupRow)))
        : el('p', { class: 'note' }, `No ${label.toLowerCase()}. Add them if your program has a "one course in ${pickN() || 'N'} of these" rule.`),
      el('div', { class: 'row' }, el('button', { onclick: () => {
        GROUPS().push({ name: '', codes: [], electives: [] }); markDirty(); renderGroups();
        const first = groupSection.querySelector('tbody tr:last-child input'); if (first) first.focus();
      } }, icon('plus'), `Add a ${item}`)));
    checkGroups();
  }
  cs._renderGroups = () => { renderGroups(); renderCourses(); };
  renderGroups();

  /* GER lists (step C of the Courses tab). A list is a code, a name, credits and its classes: course numbers separated
     by commas, each one a row of the course list above, where the GER column shows the same. A number that is not in
     the course list gets a red border, as in the groups' step. */
  const classes = n => `${n} ${n === 1 ? 'class' : 'classes'}`;
  // The course list narrowed to one GER list.
  function showList(code) {
    clearFilters({ ger: code });
    document.getElementById('step-courses').scrollIntoView({ block: 'start' });
  }
  async function deleteGer(g) {
    const boxes = g.code ? Object.values(DATA.catalogs).flatMap(cat => cat.boxes.filter(b => b.ger === g.code)) : [];
    if (g.code || g.courses.length) {
      const ok = await dialog({ icon: 'warn', title: `Delete the ${g.name || g.code} list?`,
        body: `Its ${classes(g.courses.length)} ${g.courses.length === 1 ? 'stays' : 'stay'} in the course list.` + (boxes.length ? ` ${boxes.length} ${boxes.length === 1 ? 'box on the flow charts uses' : 'boxes on the flow charts use'} this list; ${boxes.length === 1 ? 'it becomes an empty course box' : 'they become empty course boxes'}.` : ''),
        buttons: [{ label: 'Cancel', value: false }, { label: 'Delete list', value: true, danger: true, focus: true }] });
      if (!ok) return;
    }
    DATA.gers.splice(DATA.gers.indexOf(g), 1);
    for (const b of boxes) { delete b.ger; delete b.slot; b.req = []; }
    if (F.ger === g.code) clearFilters(); else renderCourses();
    markDirty(); renderGers(); update();
  }
  function gerRow(g) {
    g.courses = g.courses || [];
    const classesIn = el('input', { type: 'text', value: g.courses.join(', '), spellcheck: 'false', autocomplete: 'off',
      placeholder: 'Course numbers, such as PHIL A201, ENGL A121', 'aria-label': `Classes of the ${g.name || g.code || 'new'} list`,
      oninput: () => { g.courses = parsePrereqs(classesIn.value); check(); markDirty(); update(); },
      // Leaving the field tidies the numbers (phil201 -> PHIL A201); the GER column of the course list follows.
      onchange: () => { classesIn.value = g.courses.join(', '); renderCourses(); } });
    const check = () => {
      const bad = g.courses.filter(x => !DATA.courses[x] && !DATA.courses[canon(x)]);
      classesIn.classList.toggle('pre-bad', bad.length > 0); classesIn.title = bad.map(x => `${x} is not in the course list.`).join(' ');
    };
    check();
    const codeIn = el('input', { type: 'text', class: 'ger-code', value: g.code || '', maxlength: 6, placeholder: 'HU', 'aria-label': 'Code', spellcheck: 'false', autocomplete: 'off', onchange: () => {
      // Letters only: a number after the code is how older plans wrote it (HU1), and still means this list.
      const v = codeIn.value.toUpperCase().replace(/[^A-Z]/g, ''), old = g.code || '';
      if (!v || DATA.gers.some(x => x !== g && x.code === v)) {
        banner(v ? `${v} is already the code of another list.` : 'A list needs a code made of letters, such as HU.', true);
        codeIn.value = old; return;
      }
      codeIn.value = v;
      if (v === old) return;
      g.code = v;
      // Boxes on the charts point at a list by its code, so they follow the new one.
      if (old) for (const cat of Object.values(DATA.catalogs)) for (const b of cat.boxes) if (b.ger === old) b.ger = v;
      if (F.ger === old && old) F.ger = v;
      markDirty(); renderCourses(); update();
    } });
    const nameIn = el('input', { type: 'text', value: g.name || '', placeholder: 'Humanities', 'aria-label': 'Name', autocomplete: 'off', oninput: () => { g.name = nameIn.value; markDirty(); update(); } });
    const crIn = el('input', { type: 'number', class: 'ger-cr', min: 0, step: 1, value: gerCredits(g), 'aria-label': 'Credits', oninput: () => { g.credits = Number(crIn.value) || 0; markDirty(); update(); } });
    return el('tr', null, el('td', null, codeIn), el('td', null, nameIn), el('td', null, crIn), el('td', null, classesIn),
      el('td', { class: 'ger-act' }, el('button', { class: 'icon-btn del', title: 'Delete this list', 'aria-label': `Delete the ${g.name || g.code || 'new'} list`, onclick: () => deleteGer(g) }, icon('trash'))));
  }
  function renderGers() {
    const L = RU().gerLabel;
    gerJump.textContent = `${L} lists`; gerTh.textContent = L;
    gerSection.replaceChildren(
      step('C', `${L} lists`, `One row for each kind of ${L} box on the flow chart: the code students type (HU), a name, the credits a plan counts while it holds only the code, and its classes, separated by commas. The ${L} column of the course list shows the same, and a class can be on more than one list. A red border marks a class that is not in the course list. To bring in many classes, use Import from a file and choose the list under Options. To put a list on a chart, select a box on the Flowcharts tab and set its Type to ${L} box. A ${L} box that names one course, such as WRTG A111, needs no list: tick "This course is a ${L} course" in its box settings.`),
      DATA.gers.length ? el('table', { class: 'disc-table ger-table' }, el('thead', null, el('tr', null, el('th', null, 'Code'), el('th', null, 'Name'),
          el('th', { class: 'num', title: 'Credits counted while a student has only the code in their plan, before choosing a class' }, 'Credits'), el('th', null, 'Classes'), el('th'))),
          el('tbody', null, DATA.gers.map(gerRow)))
        : el('p', { class: 'note' }, `No lists yet. Add one for each kind of ${L} box on your flow chart.`),
      el('div', { class: 'row' }, el('button', { onclick: () => {
        DATA.gers.push({ code: '', name: '', credits: 3, courses: [] }); markDirty(); renderGers();
        const first = gerSection.querySelector('tbody tr:last-child input'); if (first) first.focus();
      } }, icon('plus'), `Add a ${L} list`)));
    syncGerColumn();
  }
  renderGers();

  /* Import: courses from a CSV file, an Excel workbook or pasted rows, in two steps. Step 1 is the file and what
     each of its columns holds. Step 2 is the options and the check, where every course is listed with what will
     happen to it before anything changes. preset: a GER list to put the courses on. */
  async function openImport(preset) {
    const L = RU().gerLabel;
    const FIELD = { code: 'Course number', dept: 'Subject, if separate', name: 'Name', credits: 'Credits', terms: 'Terms', prereqs: 'Prerequisites', gers: `${L} lists`, te: cap(electiveOne()) };
    const st = { step: 1, name: '', sheets: [], sheet: 0, rows: [], header: false, cols: {}, list: GERS().some(g => g.code === preset) ? preset : '', prune: false, replace: false, terms: ['F', 'S'], show: 'all', omit: new Set(), plan: null };
    const btn = {};   // the dialog's buttons: back, next, go
    const fill = (node, ...kids) => node.replaceChildren(...kids.flat().filter(k => k != null && k !== false));
    // Step 2 opens once there are rows and it is known which column holds the course number.
    const ready = () => st.rows.length > 0 && st.cols.code != null;
    const titleOf = () => { const g = GERS().find(x => x.code === st.list); return g ? `Import classes into ${g.name || g.code}` : 'Import courses'; };

    /* Step 1: the file */
    const fileIn = el('input', { type: 'file', accept: '.csv,.tsv,.txt,.xlsx', hidden: true, onchange: () => { if (fileIn.files[0]) load(fileIn.files[0]); fileIn.value = ''; } });
    const choose = el('button', { class: 'primary', onclick: () => fileIn.click() }, icon('upload'), 'Choose a file');
    const fileNote = el('span', { class: 'note' });
    const sheetSel = el('select', { 'aria-label': 'Sheet', hidden: true, onchange: () => pickSheet(Number(sheetSel.value)) });
    const errBox = el('p', { class: 'imp-error', role: 'alert', hidden: true });
    const paste = el('textarea', { class: 'dlg-input imp-paste', rows: 6, hidden: true, spellcheck: 'false', 'aria-label': 'Pasted rows',
      placeholder: 'PHIL A201\tIntroduction to Philosophy\t3\nENGL A121\tIntroduction to Literature\t3\n\nor only the course numbers: HIST A101, HIST A102, HIST A131',
      oninput: () => { st.name = ''; st.sheets = [{ name: '', rows: rowsFromText(paste.value) }]; errBox.hidden = true; pickSheet(0); } });
    const pasteBtn = el('button', { class: 'link', onclick: () => { paste.hidden = !paste.hidden; if (!paste.hidden) paste.focus(); } }, 'or paste the rows');
    async function load(file) {
      errBox.hidden = true; st.step = 1;   // a file dropped during step 2 starts again at its columns
      try {
        const t = await readTable(new Uint8Array(await file.arrayBuffer()));
        st.name = file.name; st.sheets = t.sheets; paste.hidden = true; paste.value = '';
        // The first sheet with a course number in it; a workbook often starts with a cover or notes sheet.
        const hit = t.sheets.findIndex(s => s.rows.some(r => r.some(c => CODE_ONE.test(c)))), any = t.sheets.findIndex(s => s.rows.length);
        pickSheet(hit >= 0 ? hit : Math.max(any, 0));
      } catch (e) {
        st.name = ''; st.sheets = []; st.rows = [];
        errBox.textContent = `${file.name}: ${e.message || 'this file could not be read.'}`; errBox.hidden = false;
        render();
      }
    }
    // Whether the first row holds column names is worked out from the file, along with a first guess at the columns.
    function pickSheet(i) {
      st.sheet = i; st.rows = (st.sheets[i] || { rows: [] }).rows; st.omit.clear(); st.show = 'all';
      const g = guessColumns(st.rows);
      st.header = g.header; st.cols = g.cols;
      render();
    }
    const dataRows = () => { const first = st.rows.findIndex(r => r.some(Boolean)); return st.rows.filter((r, i) => r.some(Boolean) && !(st.header && i === first)); };
    function renderFile() {
      const n = dataRows().length;
      fileNote.textContent = !st.rows.length ? (st.name ? `${st.name} has no rows.` : 'A CSV file or an Excel workbook (.xlsx). You can also drop the file here.')
        : `${st.name || 'Pasted rows'}: ${n} ${n === 1 ? 'row' : 'rows'}` + (st.sheets.length > 1 ? ' in the sheet' : '');
      sheetSel.hidden = st.sheets.length < 2;
      sheetSel.replaceChildren(...st.sheets.map((s, i) => el('option', { value: i }, s.name)));
      sheetSel.value = st.sheet;
    }

    /* Step 1: the columns */
    const colsBox = el('div');
    function renderCols(focusCol) {
      const width = Math.min(Math.max(0, ...st.rows.map(r => r.length)), 30);
      const first = st.rows.findIndex(r => r.some(Boolean)), idx = [...Array(width).keys()];
      const pick = i => {
        const sel = el('select', { 'aria-label': `What column ${i + 1} holds`, onchange: () => {
          // One column for each kind of value: choosing it here takes it away from the column that had it.
          for (const f in st.cols) if (st.cols[f] === i || f === sel.value) delete st.cols[f];
          if (sel.value) st.cols[sel.value] = i;
          render(i);
        } }, el('option', { value: '' }, 'Not used'), IMPORT_FIELDS.map(f => el('option', { value: f }, FIELD[f])));
        sel.value = IMPORT_FIELDS.find(f => st.cols[f] === i) || '';
        sel.classList.toggle('used', !!sel.value);
        return sel;
      };
      fill(colsBox,
        el('p', { class: 'imp-hint' }, 'Above each column, choose what it holds. Only the course number is needed.'),
        el('div', { class: 'imp-scroll' }, el('table', { class: 'imp-table imp-cols' },
          el('thead', null, el('tr', null, idx.map(i => el('th', null, pick(i)))),
            st.header ? el('tr', { class: 'imp-names' }, idx.map(i => el('th', null, st.rows[first][i] || ''))) : null),
          el('tbody', null, dataRows().slice(0, 8).map(r => el('tr', null, idx.map(i => el('td', { title: r[i] || '' }, r[i] || ''))))))),
        st.cols.code == null ? el('p', { class: 'imp-error' }, 'Choose the column that holds the course number.') : null);
      if (focusCol != null) colsBox.querySelectorAll('thead select')[focusCol].focus();
    }

    /* Step 2: the options, each a labelled field */
    const listSel = el('select', { id: 'imp-list', onchange: () => { st.list = listSel.value; if (!st.list) { st.prune = false; pruneIn.checked = false; } renderOpts(); renderCheck(); } },
      el('option', { value: '' }, 'No list'), GERS().map(g => el('option', { value: g.code }, `${g.code}: ${g.name || ''}`)));
    listSel.value = st.list;
    const pruneIn = el('input', { type: 'checkbox', onchange: () => { st.prune = pruneIn.checked; renderCheck(); } });
    const pruneText = el('span');
    const pruneRow = el('label', { class: 'imp-check imp-wide' }, pruneIn, pruneText);
    const replSel = el('select', { id: 'imp-keep', onchange: () => { st.replace = replSel.value === 'file'; renderCheck(); } },
      el('option', { value: 'keep' }, 'Keep the name, credits and terms they have'), el('option', { value: 'file' }, 'Take the name, credits and terms from the file'));
    const termIn = ['F', 'S', 'R'].map(t => el('label', { class: 'imp-check' }, el('input', { type: 'checkbox', checked: st.terms.includes(t),
      onchange: e => { st.terms = ['F', 'S', 'R'].filter(x => (x === t ? e.target.checked : st.terms.includes(x))); renderCheck(); } }), TERM_WORD[t]));
    const field = (label, forId, ...kids) => el('div', { class: 'imp-field' }, el(forId ? 'label' : 'span', { class: 'imp-label', for: forId }, label), kids);
    const listField = field(`Put every course on the ${L} list`, 'imp-list', listSel);
    const termsLabel = 'New courses with no terms in the file run in';
    const optBox = el('div', { class: 'imp-opts' }, listField,
      field('Courses already in the course list', 'imp-keep', replSel),
      field(termsLabel, null, el('div', { class: 'imp-terms', role: 'group', 'aria-label': termsLabel }, termIn)),
      pruneRow);
    function renderOpts() {
      const g = GERS().find(x => x.code === st.list);
      listField.hidden = !GERS().length; optBox.classList.toggle('two', !GERS().length);
      pruneRow.hidden = !g;
      pruneText.textContent = g ? `Take the classes that are not in this file off the ${g.name || g.code} list` : '';
      title.textContent = titleOf();
    }

    /* Step 2: the check. One line for each course in the file, with a checkbox to leave it out. The counts above the
       list are buttons: each one shows only its courses, and All shows every course again. A row that repeats a
       course is a note on the row that is used, and rows without a course number are named under the list. */
    const checkBox = el('div', { class: 'imp-fill' });
    const WHAT = { name: 'name', credits: 'credits', terms: 'terms', prereqs: 'prerequisites', te: 'place on the elective list' };
    const and = a => (a.length < 2 ? a.join('') : a.slice(0, -1).join(', ') + ' and ' + a[a.length - 1]);
    const result = r => {
      if (r.status === 'new') return 'New course' + (r.add.length ? `, on ${and(r.add)}` : '');
      if (r.status === 'update') return [Object.keys(r.set).length ? `Changes its ${and(Object.keys(r.set).map(k => WHAT[k]))}` : '', r.add.length ? `Goes on ${and(r.add)}` : ''].filter(Boolean).join('. ');
      return 'Already in the course list, nothing to change';
    };
    const SHOW = [['all', 'All', 'Show every course'], ['new', 'new', 'Show only the new courses'], ['update', 'changed', 'Show only the courses that change'],
      ['same', 'already there', 'Show only the courses that are already in the course list'], ['omit', 'left out', 'Show only the courses you left out'],
      ['notes', 'with notes', 'Show only the courses with a note to look at']];
    // A course that is left out keeps its place under "new" or "changed", so unticking it does not take it out of view.
    const shows = (r, f) => f === 'all' || (f === 'omit' ? !!r.omit : f === 'notes' ? r.notes.length > 0 : r.status === f);
    // after: once the list is drawn again, { focus: a selector for the control that was used, keep: leave the list where it was scrolled to }.
    function renderCheck(after) {
      if (!ready()) { st.plan = null; fill(checkBox); return; }
      const p = st.plan = planImport(st.rows, { header: st.header, cols: st.cols, list: st.list, prune: st.prune, replace: st.replace, terms: st.terms, omit: [...st.omit] });
      const c = p.counts, lines = p.rows.filter(r => r.status === 'new' || r.status === 'update' || r.status === 'same');
      const blank = p.rows.filter(r => r.status === 'skip').map(r => r.n);
      const count = f => lines.filter(r => shows(r, f)).length;
      // The last course of a kind is gone from it (ticked again, say): back to all of them.
      if (!count(st.show)) { st.show = 'all'; after = { focus: '.imp-chip[data-show="all"]' }; }
      const MAX = 300, all = lines.filter(r => shows(r, st.show)), shown = all.slice(0, MAX);
      // A course that is already there with nothing to change has no checkbox: there is nothing to leave out.
      const boxed = shown.filter(r => r.status !== 'same');
      const pick = (r, on) => { if (on) st.omit.delete(r.n); else st.omit.add(r.n); };
      const every = el('input', { type: 'checkbox', 'data-n': 'all', checked: boxed.length > 0 && boxed.every(r => !r.omit), disabled: !boxed.length,
        title: 'Tick or untick every course shown', 'aria-label': 'Import every course shown', onchange: () => { for (const r of boxed) pick(r, every.checked); renderCheck({ focus: 'input[data-n="all"]', keep: true }); } });
      every.indeterminate = boxed.some(r => r.omit) && boxed.some(r => !r.omit);
      const g = GERS().find(x => x.code === p.list);
      const one = blank.length === 1, nums = blank.length > 8 ? [...blank.slice(0, 8), `${blank.length - 8} more`] : blank;
      const was = checkBox.querySelector('.imp-scroll'), top = after && after.keep && was ? was.scrollTop : 0;
      fill(checkBox,
        el('div', { class: 'imp-sum', role: 'group', 'aria-label': 'Courses to show' }, SHOW.map(([f, text, tip]) => {
          const n = count(f);
          return n || f === 'all' ? el('button', { class: 'imp-chip st-' + f, 'data-show': f, 'aria-pressed': String(st.show === f), title: tip,
            onclick: () => { st.show = f; renderCheck({ focus: `.imp-chip[data-show="${f}"]` }); } }, f === 'all' ? ['All ', el('b', null, n)] : [el('b', null, n), ' ' + text]) : null;
        })),
        p.off.length ? el('p', { class: 'imp-hint' }, `Come off the ${g ? g.name || g.code : ''} list: ${p.off.slice(0, 15).join(', ')}${p.off.length > 15 ? ` and ${p.off.length - 15} more` : ''}. They stay in the course list.`) : null,
        lines.length ? el('div', { class: 'imp-scroll tall' }, el('table', { class: 'imp-table imp-rows' },
          el('thead', null, el('tr', null, el('th', { class: 'pick' }, every), el('th', { class: 'n' }, 'Row'), el('th', null, 'Course'), el('th', null, 'Name'), el('th', { class: 'n' }, 'Credits'), el('th', null, 'Terms'), el('th', null, L), el('th', null, 'What happens'))),
          el('tbody', null, shown.map(r => {
            const cur = DATA.courses[r.code] || {}, terms = 'terms' in r.set ? r.set.terms : courseTerms(cur);
            return el('tr', { class: 'st-' + r.status + (r.omit ? ' off' : '') },
              el('td', { class: 'pick' }, r.status === 'same' ? null : el('input', { type: 'checkbox', 'data-n': r.n, checked: !r.omit, 'aria-label': `Import ${r.code}`,
                onchange: e => { pick(r, e.target.checked); renderCheck({ focus: `input[data-n="${r.n}"]`, keep: true }); } })),
              el('td', { class: 'n' }, r.n), el('td', { class: 'code' }, r.code),
              el('td', null, 'name' in r.set ? r.set.name : cur.name || ''),
              el('td', { class: 'n' }, 'credits' in r.set ? r.set.credits : cur.credits),
              el('td', null, terms.length ? terms.map(t => TERM_WORD[t]).join(', ') : 'Not set'),
              el('td', null, [...gersOf(r.code), ...r.add].join(', ')),
              el('td', { class: 'what' }, el('span', { class: 'imp-st' }, r.omit ? 'Left out' : result(r)), r.notes.map(n => el('span', { class: 'imp-note' }, n))));
          }))))
          : el('p', { class: 'note' }, 'No course numbers were found in the column chosen for them. Go back and choose another column.'),
        all.length > MAX ? el('p', { class: 'note imp-foot' }, `The first ${MAX} of ${all.length} courses are shown. The rest are imported too.`) : null,
        blank.length ? el('p', { class: 'note imp-foot' }, `${one ? 'Row' : 'Rows'} ${and(nums)} ${one ? 'has' : 'have'} no course number, so ${one ? 'it is' : 'they are'} not imported.`) : null);
      const list = checkBox.querySelector('.imp-scroll');
      if (list && top) list.scrollTop = top;
      const again = after && after.focus && checkBox.querySelector(after.focus);
      if (again) again.focus({ preventScroll: true });
      const n = c.new + c.update;
      btn.go.disabled = !n && !p.off.length;
      btn.go.textContent = n ? `Import ${n} ${n === 1 ? 'course' : 'courses'}` : p.off.length ? 'Update the list' : 'Nothing to import';
    }

    /* The two steps */
    const tab = (n, text) => el('button', { class: 'imp-tab', onclick: () => go(n) }, el('b', null, n), text);
    const tabs = [tab(1, 'File and columns'), tab(2, 'Options and check')];
    const colsStep = el('section', { class: 'imp-step' }, el('h3', null, 'Columns'), colsBox);
    const page1 = el('div', { class: 'imp-page' },
      el('section', { class: 'imp-step' }, el('h3', null, 'File'), el('div', { class: 'imp-file' }, choose, fileIn, fileNote, sheetSel, pasteBtn), paste, errBox), colsStep);
    const page2 = el('div', { class: 'imp-page' },
      el('section', { class: 'imp-step' }, el('h3', null, 'Options'), optBox),
      el('section', { class: 'imp-step grow' }, el('h3', null, 'Check'), checkBox));
    const steps = el('div', { class: 'imp-steps' }, tabs[0], el('i'), tabs[1]);
    const wrap = el('div', { class: 'imp' }, page1, page2);
    // focusCol: the column whose choice was just changed, which keeps the focus.
    function render(focusCol) {
      const ok = ready(), two = st.step === 2 && ok;
      st.step = two ? 2 : 1;
      page1.hidden = two; page2.hidden = !two;
      tabs.forEach((t, i) => { if (st.step === i + 1) t.setAttribute('aria-current', 'step'); else t.removeAttribute('aria-current'); });
      tabs[1].disabled = !ok;
      btn.back.hidden = !two; btn.next.hidden = two; btn.go.hidden = !two; btn.next.disabled = !ok;
      if (two) { renderOpts(); renderCheck(); }
      else { renderFile(); colsStep.hidden = !st.rows.length; renderCols(focusCol); }
    }
    // The focus goes to the step's name, not to Import: a second press of Enter must not import unseen.
    function go(n) { st.step = n; render(); tabs[st.step - 1].focus(); }

    const done = dialog({ title: titleOf(), cls: 'import', keep: true, focus: choose, body: [wrap],
      buttons: [{ label: 'Back', cls: 'left', action: () => go(1), ref: b => { btn.back = b; } }, { label: 'Cancel', value: false },
        { label: 'Next', primary: true, action: () => go(2), ref: b => { btn.next = b; } }, { label: 'Import', primary: true, value: true, ref: b => { btn.go = b; } }] });
    // The file can be dropped anywhere on the dialog.
    const box = wrap.closest('.modal'), title = box.querySelector('h2');
    // The two steps sit on the title's line, so they take no room of their own above the step.
    const head = el('div', { class: 'imp-head' });
    title.before(head); head.append(title, steps);
    box.addEventListener('dragover', e => { e.preventDefault(); box.classList.add('drop'); });
    box.addEventListener('dragleave', () => box.classList.remove('drop'));
    box.addEventListener('drop', e => { e.preventDefault(); box.classList.remove('drop'); if (e.dataTransfer.files[0]) load(e.dataTransfer.files[0]); });
    render();
    if (!(await done) || !st.plan) return;
    const p = st.plan, c = p.counts;
    applyImport(p);
    markDirty(); renderGers();
    if (p.list) showList(p.list); else { renderCourses(); document.getElementById('step-courses').scrollIntoView({ block: 'start' }); }
    update();
    const g = GERS().find(x => x.code === p.list);
    banner([c.new ? `${c.new} new ${c.new === 1 ? 'course' : 'courses'}` : '', c.update ? `${c.update} changed` : '', p.off.length ? `${p.off.length} off the list` : ''].filter(Boolean).join(', ')
      + (g ? `. Showing the ${g.name || g.code} list.` : ' imported.'));
  }

  /* Directions sheet */
  const ds = addSheet('directions', 'Directions');
  const ed = el('div', { class: 'rte', contenteditable: 'true', spellcheck: 'true', 'aria-label': 'Directions text' });
  ed.innerHTML = DATA.directions || defaultDirections();
  const saveDirs = () => { DATA.directions = sanitizeHTML(ed.innerHTML); markDirty(); };
  ed.addEventListener('input', saveDirs);
  ed.addEventListener('paste', e => { e.preventDefault(); const txt = (e.clipboardData || window.clipboardData).getData('text/plain'); document.execCommand('insertText', false, txt); });
  const cmd = (c, v) => () => { ed.focus(); document.execCommand(c, false, v || null); saveDirs(); };
  // An email-style toolbar: a text style menu and borderless icon buttons; Preview and Reset sit on the right.
  const tb = (ic, title, fn) => el('button', { class: 'icon-btn', title, 'aria-label': title, onmousedown: e => e.preventDefault(), onclick: fn }, icon(ic));
  const fmt = el('select', { class: 'rte-format', title: 'Text style', 'aria-label': 'Text style', onchange: () => cmd('formatBlock', fmt.value)() },
    el('option', { value: 'p' }, 'Normal text'), el('option', { value: 'h3' }, 'Heading'));
  document.addEventListener('selectionchange', () => {
    const n = (document.getSelection() || {}).anchorNode;
    if (!n || !ed.contains(n)) return;
    const elNode = n.nodeType === 1 ? n : n.parentElement;
    fmt.value = elNode && elNode.closest('h1,h2,h3,h4') ? 'h3' : 'p';
  });
  ds.append(el('div', { class: 'ed-page' }, el('section', { class: 'step' },
    step('D', 'Student directions', 'This is the pop-up students see when they click Directions. Edit it like a document; changes go into the next advisor file you download.'),
    el('div', { class: 'rte-wrap' },
      el('div', { class: 'rte-bar', role: 'toolbar', 'aria-label': 'Formatting' },
        fmt, el('span', { class: 'sep' }),
        tb('bold', 'Bold (Ctrl+B)', cmd('bold')), tb('italic', 'Italic (Ctrl+I)', cmd('italic')),
        el('span', { class: 'sep' }),
        tb('bullets', 'Bulleted list', cmd('insertUnorderedList')), tb('numbers', 'Numbered list', cmd('insertOrderedList')),
        tb('link', 'Insert link', async () => {
          const sel = window.getSelection(); const range = sel.rangeCount ? sel.getRangeAt(0).cloneRange() : null;
          const inp = el('input', { type: 'text', class: 'dlg-input', placeholder: 'https://' });
          const ok = await dialog({ title: 'Add a link', body: [el('p', null, 'Select some text first, then paste the web address.'), inp], focus: inp, buttons: [{ label: 'Cancel', value: false }, { label: 'Add link', value: true, primary: true }] });
          if (ok && range && /^https?:\/\//i.test(inp.value.trim())) { ed.focus(); sel.removeAllRanges(); sel.addRange(range); document.execCommand('createLink', false, inp.value.trim()); saveDirs(); }
        }),
        tb('clear', 'Clear formatting', cmd('removeFormat')),
        el('span', { class: 'sep' }),
        tb('undo', 'Undo (Ctrl+Z)', cmd('undo')), tb('redo', 'Redo (Ctrl+Shift+Z)', cmd('redo')),
        el('span', { class: 'spacer' }),
        el('button', { class: 'ghost', onclick: showDirections }, icon('eye'), 'Preview'),
        el('button', { class: 'ghost danger-text', onclick: async () => {
          const ok = await dialog({ icon: 'warn', title: 'Reset the directions?', body: 'This replaces your edited text with the original directions.', buttons: [{ label: 'Cancel', value: false }, { label: 'Reset', value: true, danger: true, focus: true }] });
          if (ok) { ed.innerHTML = defaultDirections(); delete DATA.directions; markDirty(); }
        } }, icon('restore'), 'Reset to default')),
      ed))));

  /* Manual sheet */
  const ms = addSheet('manual', 'Manual');
  const man = el('article', { class: 'manual', html: manualHTML() });
  man.addEventListener('click', e => { const a = e.target.closest('a[href^="#"]'); if (a) { e.preventDefault(); const t = man.querySelector(a.getAttribute('href')); if (t) window.scrollTo({ top: t.getBoundingClientRect().top + window.scrollY - 64, behavior: 'smooth' }); } });
  ms.append(el('div', { class: 'ed-page' }, man));

  // Tab order: editing tabs first, the student view last.
  if (PROGRAM_TAB) tabsBar.prepend(tabsBar.querySelector('button[data-sheet="program"]'));
  const planTab = tabsBar.querySelector('button[data-sheet="plan"]');
  planTab.textContent = 'Plan (student view)';
  tabsBar.append(planTab);

  edStage.addEventListener('pointerdown', onStageDown);
  document.addEventListener('keydown', onEdKey);
  if (window.ResizeObserver) new ResizeObserver(sizeEd).observe(edStage);
}
// "TE box 2", "GER SS box 2": a box that fills in order, with its number when the chart has more than one of its kind.
function fillBoxLabel(cat, b) {
  if (!b.te && !b.ger) return `${RU().gerLabel} box (no list chosen)`;
  return (b.te ? `${RU().electiveShort} box` : `${RU().gerLabel} ${b.ger} box`) + (fillKin(cat, b).length ? ` ${fillOrder(b)}` : '');
}
function sizeEd() {
  const cat = DATA.catalogs[edCat];
  if (cat && edStage.clientWidth) edStage.style.setProperty('--u', (edStage.clientWidth / cat.width) + 'px');
}
function renderEditorStage() {
  if (!EDITOR) return;
  const keys = Object.keys(DATA.catalogs).sort();
  if (!edCat || !DATA.catalogs[edCat]) edCat = DATA.catalogs[plan.catalog] ? plan.catalog : keys[keys.length - 1];
  const cat = DATA.catalogs[edCat];
  edLayer.innerHTML = '';
  if (!cat) {
    // No catalog years yet (the blank base editor): only the Add catalog year button is useful.
    edImg.removeAttribute('src');
    renderBoxPanel(); renderYearPanel();
    return;
  }
  if (edImg.getAttribute('src') !== cat.image) edImg.src = cat.image;
  cat.boxes.forEach((b, i) => {
    const lab = b.te || b.ger != null ? fillBoxLabel(cat, b) : (reqText(b.req || []) || '(empty)') + (b.gerCourse ? ` (${RU().gerLabel} course)` : '');
    const d = el('div', { class: 'ebox' + (b.te ? ' te' : b.ger != null || b.gerCourse ? ' ger' : '') + (i === edSel ? ' sel' : ''), 'data-i': i, title: lab,
      style: { left: (b.x / cat.width * 100) + '%', top: (b.y / cat.height * 100) + '%', width: (b.w / cat.width * 100) + '%', height: (b.h / cat.height * 100) + '%' } },
      el('span', { class: 'lbl' }, lab), el('span', { class: 'h', 'data-h': '1' }));
    edLayer.append(d);
  });
  sizeEd();
  applyBoxSearch(false);
  renderBoxPanel(); renderYearPanel();
}
function stagePoint(ev) {
  const cat = DATA.catalogs[edCat], r = edStage.getBoundingClientRect();
  return { x: (ev.clientX - r.left) / r.width * cat.width, y: (ev.clientY - r.top) / r.height * cat.height };
}
function onStageDown(ev) {
  const cat = DATA.catalogs[edCat]; if (!cat) return;
  const p0 = stagePoint(ev);
  const boxEl = ev.target.closest('.ebox');
  clearBoxSearch();
  if (edAdding) {
    const rect = el('div', { class: 'draw-rect' }); edStage.append(rect);
    const move = e => { const p = stagePoint(e); const x = Math.min(p.x, p0.x), y = Math.min(p.y, p0.y), w = Math.abs(p.x - p0.x), h = Math.abs(p.y - p0.y);
      Object.assign(rect.style, { left: x / cat.width * 100 + '%', top: y / cat.height * 100 + '%', width: w / cat.width * 100 + '%', height: h / cat.height * 100 + '%' }); };
    const up = e => { window.removeEventListener('pointermove', move); window.removeEventListener('pointerup', up); rect.remove();
      const p = stagePoint(e); const w = Math.abs(p.x - p0.x), h = Math.abs(p.y - p0.y);
      if (w > 8 && h > 8) { cat.boxes.push({ x: Math.round(Math.min(p.x, p0.x)), y: Math.round(Math.min(p.y, p0.y)), w: Math.round(w), h: Math.round(h), req: [] }); edSel = cat.boxes.length - 1; markDirty(); }
      edAdding = false; edStage.classList.remove('adding'); sheets.flowcharts._addBtn.classList.remove('primary');
      renderEditorStage(); };
    window.addEventListener('pointermove', move); window.addEventListener('pointerup', up);
    ev.preventDefault(); return;
  }
  if (!boxEl) { edSel = -1; renderEditorStage(); return; }
  const i = Number(boxEl.dataset.i), b = cat.boxes[i], resize = !!ev.target.dataset.h;
  edSel = i;
  const start = { x: b.x, y: b.y, w: b.w, h: b.h };
  let moved = false;
  edLayer.querySelectorAll('.ebox').forEach(n => n.classList.toggle('sel', Number(n.dataset.i) === i));
  const move = e => {
    const p = stagePoint(e), dx = p.x - p0.x, dy = p.y - p0.y;
    if (Math.abs(dx) + Math.abs(dy) > 1) moved = true;
    if (resize) { b.w = Math.max(10, Math.round(start.w + dx)); b.h = Math.max(10, Math.round(start.h + dy)); }
    else { b.x = Math.round(start.x + dx); b.y = Math.round(start.y + dy); }
    Object.assign(boxEl.style, { left: b.x / cat.width * 100 + '%', top: b.y / cat.height * 100 + '%', width: b.w / cat.width * 100 + '%', height: b.h / cat.height * 100 + '%' });
  };
  const up = () => { window.removeEventListener('pointermove', move); window.removeEventListener('pointerup', up); if (moved) { markDirty(); if (edCat === plan.catalog) update(); } renderEditorStage(); };
  window.addEventListener('pointermove', move); window.addEventListener('pointerup', up);
  ev.preventDefault();
}
function onEdKey(e) {
  if (!sheets.flowcharts || !sheets.flowcharts.classList.contains('active') || edSel < 0) return;
  if (/INPUT|TEXTAREA|SELECT/.test(document.activeElement.tagName) || document.activeElement.isContentEditable) return;
  const b = DATA.catalogs[edCat].boxes[edSel]; if (!b) return;
  const s = e.shiftKey ? 10 : 1, k = e.key;
  if (k === 'ArrowLeft') b.x -= s; else if (k === 'ArrowRight') b.x += s; else if (k === 'ArrowUp') b.y -= s; else if (k === 'ArrowDown') b.y += s;
  else if (k === 'Delete' || k === 'Backspace') { DATA.catalogs[edCat].boxes.splice(edSel, 1); edSel = -1; }
  else return;
  e.preventDefault(); markDirty(); renderEditorStage(); if (edCat === plan.catalog) update();
}
function renderBoxPanel() {
  boxPanel.innerHTML = '';
  const cat = DATA.catalogs[edCat], b = cat && cat.boxes[edSel];
  if (!b) {
    boxPanel.append(el('h3', null, 'Box settings'), el('p', { class: 'hint' }, 'Click a box on the chart to edit it, or click "Draw new box" and drag a rectangle.'),
      el('p', { class: 'hint' }, `${cat ? cat.boxes.length : 0} boxes on the ${cat ? cat.label : ''} chart.`));
    return;
  }
  const L = RU().gerLabel;
  // An elective box and a GER box work the same way: a box that joins others of its kind gets the next fill order.
  const kind = el('select', { onchange: () => {
    delete b.te; delete b.ger; delete b.slot;
    if (kind.value === 'course') b.req = b.req || [];
    else { delete b.gerCourse; delete b.req; }
    if (kind.value === 'te') b.te = 1;
    if (kind.value === 'ger') b.ger = (GERS()[0] || {}).code || '';
    if (kind.value !== 'course') setFillOrder(b, nextFillOrder(cat, b));
    markDirty(); renderEditorStage(); update(); } },
    el('option', { value: 'course' }, 'Course box'), el('option', { value: 'ger' }, `${L} box (any class on a ${L} list)`), el('option', { value: 'te' }, `Elective box (any ${electiveOne()})`));
  kind.value = b.te ? 'te' : b.ger != null ? 'ger' : 'course';
  const req = el('input', { type: 'text', value: reqText(b.req || []), oninput: () => { b.req = parseReq(req.value); markDirty(); update(); }, onchange: () => renderEditorStage() });
  const names = (b.req || []).flat().map(c => { const k = course(normCode(c)); return `${c}${k ? ': ' + k.name : ' (not in course list)'}`; });
  // Fill order, in the same words for both kinds. It is there once the chart has more than one box of the kind.
  const fillField = (boxes, one) => {
    const kin = fillKin(cat, b);
    if (!kin.length) return [];
    const order = el('input', { type: 'number', min: 1, max: 99, value: fillOrder(b), oninput: () => { setFillOrder(b, order.value); markDirty(); update(); }, onchange: () => renderEditorStage() });
    return [el('label', null, 'Fill order'), order, el('p', { class: 'hint' }, `This chart has ${kin.length + 1} ${boxes}. Box 1 gets the student's earliest ${one}, box 2 the next.`
      + (kin.some(x => fillOrder(x) === fillOrder(b)) ? ' Another box has the same number: the one higher on the chart fills first.' : ''))];
  };
  boxPanel.append(el('h3', null, 'Box settings'), el('label', null, 'Type'), kind);
  if (b.te) boxPanel.append(...fillField('elective boxes', electiveOne()));
  else if (b.ger != null) {
    const g = GERS().find(x => x.code === b.ger);
    const pick = el('select', { onchange: () => { b.ger = pick.value; delete b.slot; setFillOrder(b, nextFillOrder(cat, b)); markDirty(); renderEditorStage(); update(); } },
      el('option', { value: '' }, 'Choose a list'), GERS().map(x => el('option', { value: x.code }, `${x.code}: ${x.name || ''}`)));
    pick.value = g ? g.code : '';
    boxPanel.append(el('label', null, `${L} list`), pick,
      el('p', { class: 'hint' }, g ? `${(g.courses || []).length > 1 ? `Any of the ${g.courses.length} classes on the ${g.name || g.code} list fills this box.` : (g.courses || []).length ? `The class on the ${g.name || g.code} list fills this box.` : `The ${g.name || g.code} list has no classes yet.`} ${g.code} typed on its own fills it too, for a class that is not chosen yet.`
        : GERS().length ? 'Choose the list this box takes its classes from.' : `There are no lists yet. Make one on the Courses tab first.`),
      el('button', { class: 'link', onclick: () => { showSheet('courses'); document.getElementById('step-ger').scrollIntoView({ block: 'start' }); } }, `Edit the ${L} lists on the Courses tab`));
    if (g) boxPanel.append(...fillField(`${g.code} boxes`, `${g.code} class`));
  }
  else {
    const isGer = el('input', { type: 'checkbox', checked: !!b.gerCourse, onchange: () => { if (isGer.checked) b.gerCourse = true; else delete b.gerCourse; markDirty(); renderEditorStage(); update(); } });
    boxPanel.append(el('label', null, 'Courses that cover this box'), req,
      el('p', { class: 'hint' }, '+ = all of these (one strip each), | = any one. Example: CHEM A105 + CHEM A105L, or MATH A251 | MATH A251F.'),
      names.length ? el('ul', { class: 'box-names' }, names.map(n => el('li', null, n))) : null,
      el('label', { class: 'box-check' }, isGer, `This course is a ${L} course`),
      el('p', { class: 'hint' }, `Tick it when the chart marks the course as ${L}, like WRTG A111. It is counted in the student's ${L} summary, next to the ${L} boxes.`));
  }
  boxPanel.append(el('p', { class: 'hint' }, `Position x ${b.x}, y ${b.y} · size ${b.w} × ${b.h} px`),
    el('div', { class: 'row' },
      el('button', { onclick: () => {
        const copy = Object.assign(JSON.parse(JSON.stringify(b)), { x: b.x + 12, y: b.y + 12 });
        cat.boxes.push(copy);
        if (copy.te || copy.ger != null) setFillOrder(copy, nextFillOrder(cat, copy));
        edSel = cat.boxes.length - 1; markDirty(); renderEditorStage(); update(); } }, 'Duplicate'),
      el('button', { class: 'quiet', onclick: () => { cat.boxes.splice(edSel, 1); edSel = -1; markDirty(); renderEditorStage(); update(); } }, 'Delete box')));
}
function readImage(file, cb) {
  const rd = new FileReader();
  rd.onload = () => { const im = new Image(); im.onload = () => cb(rd.result, im.naturalWidth, im.naturalHeight); im.src = rd.result; };
  rd.readAsDataURL(file);
}
async function addYearDialog() {
  const key = el('input', { type: 'text', class: 'dlg-input', placeholder: 'e.g. 2728', maxlength: 4 });
  const label = el('input', { type: 'text', class: 'dlg-input', placeholder: 'e.g. 2027–2028' });
  const from = el('select', { class: 'dlg-input' }, el('option', { value: '' }, "Don't copy (start with no boxes)"));
  Object.keys(DATA.catalogs).sort().forEach(k => from.append(el('option', { value: k }, DATA.catalogs[k].label)));
  from.value = Object.keys(DATA.catalogs).sort().pop();
  const img = el('input', { type: 'file', accept: 'image/*' });
  const ok = await dialog({ title: 'Add a catalog year', focus: key, body: [
    el('label', { class: 'dlg-label' }, 'Catalog code (4 digits)'), key,
    el('label', { class: 'dlg-label' }, 'Label shown to students'), label,
    el('label', { class: 'dlg-label' }, 'Flow chart image (PNG or JPG)'), img,
    el('label', { class: 'dlg-label' }, 'Copy boxes from'), from,
    el('p', { class: 'hint' }, 'Copied boxes are scaled to the new image. Move any that shifted in step 2.')],
    buttons: [{ label: 'Cancel', value: false }, { label: 'Add year', value: true, primary: true }] });
  if (!ok) return;
  const k = key.value.trim();
  if (!/^\d{4}$/.test(k)) { banner('Use a 4-digit catalog code like 2728.', true); return; }
  if (DATA.catalogs[k]) { banner('That catalog year already exists.', true); return; }
  if (!img.files[0]) { banner('Choose the flow chart image.', true); return; }
  readImage(img.files[0], (src, w, h) => {
    const src0 = DATA.catalogs[from.value];
    const boxes = src0 ? JSON.parse(JSON.stringify(src0.boxes)).map(b => { const sx = w / src0.width, sy = h / src0.height; return Object.assign(b, { x: Math.round(b.x * sx), y: Math.round(b.y * sy), w: Math.round(b.w * sx), h: Math.round(b.h * sy) }); }) : [];
    DATA.catalogs[k] = { label: label.value.trim() || k, startYear: 2000 + Number(k.slice(0, 2)), image: src, width: w, height: h, boxes };
    // The first catalog year in a new degree becomes the default, and the open plan uses it.
    if (!DATA.catalogs[DATA.defaultCatalog]) DATA.defaultCatalog = k;
    if (!DATA.catalogs[plan.catalog]) { plan.catalog = k; plan.startYear = DATA.catalogs[k].startYear; }
    edCat = k; edSel = -1; markDirty(); renderHeader(); renderEditorStage(); renderChart(); update();
    banner(`Added catalog year ${DATA.catalogs[k].label}. Move the boxes to match the new chart.`);
  });
}
function renderYearPanel() {
  yearCard.innerHTML = '';
  const cat = DATA.catalogs[edCat];
  if (!cat) {
    yearCard.append(el('div', { class: 'year-row' }, el('p', { class: 'note' }, 'No catalog years yet. Add one with its flow chart image to start placing boxes.'),
      el('div', { class: 'year-actions' }, el('button', { class: 'primary', onclick: addYearDialog }, '+ Add catalog year'))));
    return;
  }
  const keys = Object.keys(DATA.catalogs).sort();
  const sel = el('select', { class: 'year-select', onchange: () => { edCat = sel.value; edSel = -1; renderEditorStage(); } });
  keys.forEach(k => sel.append(el('option', { value: k }, DATA.catalogs[k].label)));
  sel.value = edCat;
  const replace = el('input', { type: 'file', accept: 'image/*', style: { display: 'none' }, onchange: () => {
    const f = replace.files[0]; if (!f) return;
    readImage(f, (src, w, h) => {
      const sx = w / cat.width, sy = h / cat.height;
      cat.boxes.forEach(b => { b.x = Math.round(b.x * sx); b.y = Math.round(b.y * sy); b.w = Math.round(b.w * sx); b.h = Math.round(b.h * sy); });
      Object.assign(cat, { image: src, width: w, height: h }); markDirty(); renderEditorStage(); renderChart(); update();
      banner('Image replaced. Boxes were scaled to the new size; check that they still line up.');
    });
  } });
  yearCard.append(el('div', { class: 'year-row' },
    el('label', null, el('span', null, 'Catalog year'), sel),
    el('label', null, el('span', null, 'Label shown to students'), el('input', { type: 'text', value: cat.label, oninput: e => { cat.label = e.target.value; markDirty(); renderHeader(); } })),
    el('label', null, el('span', null, 'First Fall year'), el('input', { type: 'number', value: cat.startYear, style: { width: '90px' }, oninput: e => { cat.startYear = Number(e.target.value) || cat.startYear; markDirty(); } })),
    el('div', { class: 'year-actions' },
      el('button', { onclick: () => replace.click() }, 'Replace image'), replace,
      el('button', { class: 'quiet', onclick: async () => {
        if (keys.length < 2) { banner('Keep at least one catalog year.', true); return; }
        const ok = await dialog({ icon: 'warn', title: `Delete catalog year ${esc(cat.label)}?`, body: `The ${esc(cat.label)} chart and its ${cat.boxes.length} boxes will be removed from the next files you download.`, buttons: [{ label: 'Cancel', value: false }, { label: 'Delete year', value: true, danger: true, focus: true }] });
        if (ok) { delete DATA.catalogs[edCat]; edCat = null; markDirty(); renderHeader(); renderEditorStage(); }
      } }, 'Delete year'),
      el('button', { class: 'primary', onclick: addYearDialog }, '+ Add catalog year'))),
    el('p', { class: 'note' }, `${keys.length} catalog years in this file. Image ${cat.width} × ${cat.height} px, ${cat.boxes.length} boxes.`));
}

/* ---------- Ctrl+S / Cmd+S ---------- */
// Instead of the browser saving the raw web page: save the plan, or (on the editor tabs) download new versions.
async function editorSavePrompt() {
  const v = await dialog({ title: 'Save your changes', icon: 'info',
    body: editorDirty ? 'Download a new version of the editor with your changes. Also download the template if you are ready to send this version out.'
      : 'There are no unsaved changes, but you can still download fresh copies.',
    buttons: [{ label: 'Cancel', value: null }, { label: 'Editor + template', value: 'both' }, { label: 'Download editor file', value: 'editor', primary: true }] });
  if (v) exportFiles(v === 'both' ? 'both' : 'editor');
}
document.addEventListener('keydown', e => {
  if (!(e.ctrlKey || e.metaKey) || e.altKey || e.key.toLowerCase() !== 's') return;
  e.preventDefault();
  if (document.querySelector('.modal-back')) return;
  if (EDITOR && !sheets.plan.classList.contains('active')) editorSavePrompt();
  else savePlanFile();
}, true);

/* ---------- Start ---------- */
rebuildCanon();
if (EDITOR) {
  setupEditor();
  // An older file whose catalog years had different groups, or electives in a group that is gone: say what was done.
  if (GROUP_NOTE) { markDirty(); dialog({ icon: 'info', title: `${RU().groupLabel}: one list for every catalog year`, body: esc(GROUP_NOTE) }); }
  document.body.append(tabsBar);
  document.body.classList.add('has-tabs');
  tabsBar.append(el('span', { class: 'spacer' }), el('span', { class: 'mode' }, 'Editor copy · not for students'));
}
let restored = false;
if (EMBED) {
  try { loadPlanObject(EMBED, false, false); restored = true; document.title = `${plan.name || 'Student'} · ${PG().short} Degree Plan`; } catch (e) { banner('This plan file is damaged: ' + e.message, true); }
} else if (!EDITOR) {
  const saved = store(true);
  if (saved) { try { const s = JSON.parse(saved); loadPlanObject(s, true, s.dirty); restored = true; } catch (e) { /* ignore a bad autosave */ } }
}
if (!restored) renderAll();
showSheet(EDITOR ? 'flowcharts' : 'plan');
if (restored && !EMBED && hasData()) banner('Restored your unsaved plan from this browser.');

// Hooks for automated checks.
window.__degreePlan = { readPlanText, planPayload, compute, get plan() { return plan; }, loadPlanObject, normCode, buildFile, DATA, hasData, get dirty() { return planDirty; } };
})();
