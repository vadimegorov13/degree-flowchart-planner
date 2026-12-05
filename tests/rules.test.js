// Rules engine tests. Run from the repo root with: node --test
// No dependencies: loads src/app.js up to the page layout code, with a stub document, and calls compute().
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..');
const APP = fs.readFileSync(path.join(ROOT, 'src/app.js'), 'utf8');
const BSCE = JSON.parse(fs.readFileSync(path.join(ROOT, 'degrees/uaa-bsce/program.json'), 'utf8'));

// Everything before the Layout section is data, helpers and the rules engine; nothing there touches the page.
const ENGINE = APP.slice(APP.indexOf('\n') + 1, APP.indexOf('/* ---------- Layout ---------- */'));

function load(data) {
  const nodes = { 'dp-data': JSON.stringify(data), 'dp-mode': '{}', 'dp-css': '', 'dp-app': '' };
  const document = { getElementById: id => (id in nodes ? { textContent: nodes[id] } : null) };
  const localStorage = { getItem: () => null, setItem() {}, removeItem() {} };
  const fn = new Function('document', 'localStorage',
    ENGINE + '\nrebuildCanon();\nreturn { compute, emptyPlan, setPlan: p => { plan = p; }, DATA, courseTerms, parseTerms, termsText, get parsePrereqs() { return parsePrereqs; }, get suggest() { return suggest; }, get gersOf() { return gersOf; }, get setCourseGers() { return setCourseGers; }, get parseGerCodes() { return parseGerCodes; }, get parseDelimited() { return parseDelimited; }, get rowsFromText() { return rowsFromText; }, get readTable() { return readTable; }, get guessColumns() { return guessColumns; }, get planImport() { return planImport; }, get applyImport() { return applyImport; } };');
  return fn(document, localStorage);
}

// terms: [[yearIndex, 'fall' | 'spring' | 'summer', ['CE A432', ...]], ...]
function run(app, terms, catalog = '2627') {
  const p = app.emptyPlan(catalog);
  p.catalog = catalog;
  p.startYear = app.DATA.catalogs[catalog].startYear;
  for (const [yi, t, codes] of terms) {
    p.years[yi][t] = codes.map(code => ({ code, done: '' }));
    if (t === 'summer') p.years[yi].hasSummer = true;
  }
  app.setPlan(p);
  return app.compute();
}
const texts = (res, kind) => res.warnings.filter(w => !kind || w.kind === kind).map(w => w.text);
const problems = res => res.warnings.filter(w => w.kind !== 'info').map(w => w.text);
const counted = res => Object.fromEntries(Object.entries(res.counted).map(([k, v]) => [k, v.entry.code]));
const teCodes = res => res.teAssigned.map(p => p.entry.code);

const bsce = load(BSCE);

test('CE A432 + A433: one counts as Structural, the other as a technical elective', () => {
  const res = run(bsce, [[2, 'fall', ['CE A432']], [2, 'spring', ['CE A433']]]);
  assert.deepEqual(counted(res), { Structural: 'CE A432' });
  assert.deepEqual(teCodes(res), ['CE A433']);
  assert.match(res.teAssigned[0].why, /second Structural course/);
});

test('summer: only courses ticked for Summer are allowed there', () => {
  const res = run(bsce, [[1, 'summer', ['ES A331', 'ES A209', 'CE A403', 'HU1']]]);
  const wrong = res.entries.filter(e => e.wrong).map(e => e.code);
  assert.deepEqual(wrong, ['ES A331']);
  assert.ok(texts(res).some(t => /ES A331 is scheduled in R28, but it is offered Fall and Spring only/.test(t)), texts(res).join('\n'));
});

test('summer: CE A403 is Spring and Summer, so Fall is wrong', () => {
  const res = run(bsce, [[3, 'fall', ['CE A403']]]);
  assert.ok(texts(res).some(t => /CE A403 is scheduled in F29, but it is offered Spring and Summer only/.test(t)), texts(res).join('\n'));
});

test('Fall-only and Spring-only courses are still checked', () => {
  const res = run(bsce, [[0, 'fall', ['CE A206']]]);
  assert.ok(texts(res).some(t => /CE A206 is scheduled in F26, but it is offered Spring only/.test(t)), texts(res).join('\n'));
});

test('files before 7.2 (offered F / S / blank) convert to terms', () => {
  const old = JSON.parse(JSON.stringify(BSCE));
  old.courses = { 'CE A432': { name: 'Steel', credits: 3, offered: 'F' }, 'CE A433': { name: 'Concrete', credits: 3, offered: 'S' }, 'ES A331': { name: 'Mech', credits: 3, offered: '' } };
  const app = load(old);
  assert.deepEqual(app.DATA.courses['CE A432'].terms, ['F']);
  assert.deepEqual(app.DATA.courses['CE A433'].terms, ['S']);
  assert.deepEqual(app.DATA.courses['ES A331'].terms, ['F', 'S']);
  assert.equal('offered' in app.DATA.courses['ES A331'], false);
});

test('pasted terms column', () => {
  assert.deepEqual(bsce.parseTerms(''), ['F', 'S']);
  assert.deepEqual(bsce.parseTerms('F'), ['F']);
  assert.deepEqual(bsce.parseTerms('fsr'), ['F', 'S', 'R']);
  assert.deepEqual(bsce.parseTerms('Spring Summer'), ['S', 'R']);
  assert.deepEqual(bsce.parseTerms('Fall, Su'), ['F', 'R']);
  assert.equal(bsce.termsText(['F', 'S', 'R']), 'Fall, Spring and Summer');
});

test('example plans: clean ones have no warnings, Dana shows the edge cases, Fran uses footnote 3', () => {
  const results = {};
  for (const f of fs.readdirSync(path.join(ROOT, 'examples')).filter(f => f.endsWith('.json'))) {
    const obj = JSON.parse(fs.readFileSync(path.join(ROOT, 'examples', f), 'utf8'));
    const p = bsce.emptyPlan(obj.plan.catalog);
    Object.assign(p, obj.plan);
    bsce.setPlan(p);
    results[f.split('_')[0]] = bsce.compute();
  }
  for (const name of ['Ava', 'Ben', 'Chris', 'Eli']) assert.deepEqual(problems(results[name]), [], name);
  assert.ok(texts(results.Dana, 'error').some(t => /offered Fall and Spring only/.test(t)), 'Dana: summer warning');
  assert.ok(results.Fran.substitution, 'Fran: footnote 3');
});

test('footnote 3: Angie\'s example (432; 433, 454, 451 Structural electives; 442, 421)', () => {
  const res = run(bsce, [
    [2, 'fall', ['CE A432', 'CE A421']], [2, 'spring', ['CE A433', 'CE A442']], [3, 'fall', ['CE A454', 'CE A451']]]);
  assert.deepEqual(counted(res), { Structural: 'CE A432', Transportation: 'CE A421', Environmental: 'CE A442' });
  assert.ok(res.substitution, 'substitution applies');
  assert.equal(res.substitution.disc, 'Structural');
  assert.equal(res.substitution.entry.code, 'CE A451');
  assert.deepEqual(teCodes(res), ['CE A433', 'CE A454']);
  assert.equal(res.extra.length, 0);
  assert.ok(!texts(res).some(t => /More technical electives than TE boxes/.test(t)), texts(res).join('\n'));
  assert.ok(texts(res, 'info').some(t => /GPA of 3\.00/.test(t)), texts(res).join('\n'));
});

test('footnote 3: electives in different disciplines do not substitute', () => {
  const res = run(bsce, [
    [2, 'fall', ['CE A432', 'CE A421']], [2, 'spring', ['CE A433', 'CE A442']], [3, 'fall', ['CE A454', 'CE A414']]]);
  assert.equal(res.substitution, null);
  assert.equal(res.extra.length, 1);
  assert.ok(texts(res, 'info').some(t => /not all in one discipline/.test(t)), texts(res).join('\n'));
});

test('footnote 3: the usual 4 disciplines + 2 electives is unchanged', () => {
  const res = run(bsce, [
    [2, 'fall', ['CE A432', 'CE A421', 'CE A410']], [2, 'spring', ['CE A442', 'CE A454', 'CE A451']]]);
  assert.equal(Object.keys(res.counted).length, 4);
  assert.equal(res.substitution, null);
  assert.deepEqual(teCodes(res), ['CE A454', 'CE A451']);
  assert.ok(!texts(res).some(t => /Footnote 3/.test(t)));
});

test('footnote 3 only runs for degrees that switch it on', () => {
  const plain = JSON.parse(JSON.stringify(BSCE));
  delete plain.specialRules;
  const res = run(load(plain), [
    [2, 'fall', ['CE A432', 'CE A421']], [2, 'spring', ['CE A433', 'CE A442']], [3, 'fall', ['CE A454', 'CE A451']]]);
  assert.equal(res.substitution, null);
  assert.equal(res.extra.length, 1);
});

test('warnings carry a severity and the row they are about', () => {
  const res = run(bsce, [[0, 'fall', ['CE A206', 'XYZ A100']], [1, 'summer', ['ES A331']]]);
  const wrong = res.warnings.find(w => /CE A206 is scheduled/.test(w.text));
  assert.equal(wrong.kind, 'error');
  assert.deepEqual(wrong.at, { yi: 0, t: 'fall', ri: 0 });
  assert.equal(res.warnings.find(w => /XYZ A100/.test(w.text)).kind, 'error');
  assert.deepEqual(res.warnings.find(w => /ES A331/.test(w.text)).at, { yi: 1, t: 'summer', ri: 0 });
});

/* ---------- Prerequisites ---------- */
// A copy of the BSCE with prerequisites added, for example { 'ES A331': ['ES A209'] }.
function withPrereqs(map) {
  const data = JSON.parse(JSON.stringify(BSCE));
  for (const k in map) data.courses[k].prereqs = map[k];
  return load(data);
}
const entry = (res, code) => res.entries.find(e => e.code === code);

test('prerequisite: a course whose prerequisite is not in the plan is an error, shown in black', () => {
  const app = withPrereqs({ 'ES A331': ['ES A209'] });
  const res = run(app, [[1, 'spring', ['ES A331']]]);
  assert.deepEqual(texts(res, 'error'), ['ES A331 is scheduled in S28, but its prerequisite ES A209 is not in the plan.']);
  assert.deepEqual(res.warnings[0].at, { yi: 1, t: 'spring', ri: 0 });
  assert.equal(entry(res, 'ES A331').status, 'err');
  assert.equal(entry(res, 'ES A331').wrong, false, 'the term itself is fine');
});

test('prerequisite: it has to be in an earlier term, not the same term or a later one', () => {
  const app = withPrereqs({ 'ES A331': ['ES A209'] });
  const same = run(app, [[1, 'spring', ['ES A209', 'ES A331']]]);
  assert.deepEqual(texts(same, 'error'), ['ES A331 is scheduled in S28, but its prerequisite ES A209 is in the same term.']);
  assert.equal(entry(same, 'ES A331').status, 'err');
  assert.equal(entry(same, 'ES A209').status, 'planned');

  const later = run(app, [[1, 'spring', ['ES A331']], [2, 'fall', ['ES A209']]]);
  assert.deepEqual(texts(later, 'error'), ['ES A331 is scheduled in S28, but its prerequisite ES A209 is scheduled later, in F28.']);

  const before = run(app, [[1, 'fall', ['ES A209']], [1, 'spring', ['ES A331']]]);
  assert.deepEqual(problems(before), []);
  assert.equal(entry(before, 'ES A331').status, 'planned');
});

test('prerequisite: a summer term comes after that year\'s Spring and before the next Fall', () => {
  const app = withPrereqs({ 'ES A331': ['ES A209'] });
  const tooLate = run(app, [[1, 'spring', ['ES A331']], [1, 'summer', ['ES A209']]]);
  assert.deepEqual(texts(tooLate, 'error'), ['ES A331 is scheduled in S28, but its prerequisite ES A209 is scheduled later, in R28.']);
  const inTime = run(app, [[1, 'summer', ['ES A209']], [2, 'fall', ['ES A331']]]);
  assert.deepEqual(problems(inTime), []);
});

test('prerequisite: an equivalent course number counts', () => {
  // CE A351 is the newer number for CE A431.
  const app = withPrereqs({ 'CE A433': ['CE A431'] });
  const missing = run(app, [[2, 'spring', ['CE A433']]]);
  assert.deepEqual(texts(missing, 'error'), ['CE A433 is scheduled in S29, but its prerequisite CE A431 is not in the plan.']);
  const renumbered = run(app, [[1, 'spring', ['CE A351']], [2, 'spring', ['CE A433']]]);
  assert.deepEqual(problems(renumbered), []);
});

test('prerequisite: several problems for one course are listed in one message', () => {
  const app = withPrereqs({ 'ES A331': ['ES A209', 'MATH A252', 'MATH A251'] });
  const res = run(app, [[0, 'fall', ['MATH A251']], [1, 'spring', ['ES A331', 'MATH A252']]]);
  assert.deepEqual(texts(res, 'error'),
    ['ES A331 is scheduled in S28, but these prerequisites are not scheduled before it: ES A209 (not in the plan), MATH A252 (same term).']);
  assert.deepEqual(entry(res, 'ES A331').prereq.map(p => p.code), ['ES A209', 'MATH A252']);
});

test('prerequisite: a completed course is checked like any other', () => {
  const app = withPrereqs({ 'ES A331': ['ES A209'] });
  const p = app.emptyPlan('2627');
  p.years[1].spring = [{ code: 'ES A331', done: 'X' }];
  app.setPlan(p);
  assert.equal(entry(app.compute(), 'ES A331').status, 'err');
});

test('prerequisites typed in the Courses tab: "CE123, CE545"', () => {
  assert.deepEqual(bsce.parsePrereqs('CE123, CE545'), ['CE A123', 'CE A545']);
  assert.deepEqual(bsce.parsePrereqs(' ce 431 ;  ES A331,, ce a431 '), ['CE A431', 'ES A331']);
  assert.deepEqual(bsce.parsePrereqs(''), []);
});

/* ---------- GER lists ---------- */
// A copy of the BSCE with classes put on its GER lists, for example { HU: ['PHIL A201'] }.
function withGers(lists) {
  const data = JSON.parse(JSON.stringify(BSCE));
  for (const code in lists) data.gers.find(g => g.code === code).courses = lists[code];
  return load(data);
}
// What each box of a GER list shows, in fill order: "PHIL A201 F26", or "open".
const gerBoxes = (res, code) => res.cat.boxes.map((b, bi) => ({ b, r: res.result[bi] })).filter(x => x.b.ger === code)
  .sort((a, b) => (a.b.slot || 1) - (b.b.slot || 1)).map(x => (x.r ? `${x.r.segs[0].entry.code} ${x.r.segs[0].entry.term}` : 'open'));
const codes = items => items.filter(i => i.code).map(i => i.code);

test('GER: the code on its own stands for a class that is not chosen yet', () => {
  const res = run(bsce, [[0, 'fall', ['SS']], [1, 'spring', ['ss', 'HU']]]);
  assert.deepEqual(problems(res), []);
  assert.deepEqual(gerBoxes(res, 'SS'), ['SS F26', 'SS S28']);
  assert.deepEqual(gerBoxes(res, 'HU'), ['HU S28']);
  assert.equal(res.entries[0].course.name, 'Social Sciences');
  assert.equal(res.credits, 9);
});

test('GER: a class on the list fills the box, in term order when the chart has two', () => {
  const app = withGers({ HU: ['PHIL A201', 'PHIL A101'], SS: ['PSY A111', 'BA A151'] });
  const res = run(app, [[0, 'fall', ['PHIL A201', 'BA A151']], [0, 'spring', ['PSY A111']]]);
  assert.deepEqual(problems(res), []);
  assert.deepEqual(gerBoxes(res, 'HU'), ['PHIL A201 F26']);
  assert.deepEqual(gerBoxes(res, 'SS'), ['BA A151 F26', 'PSY A111 S27']);
  assert.ok(!texts(res).some(t => /Not on this flow chart/.test(t)), texts(res).join('\n'));
});

test('GER: plans made before the lists (HU1, SS1, SS2, FA, AKNS) still fill their boxes', () => {
  const res = run(bsce, [[0, 'fall', ['SS2', 'HU1', 'FA']], [0, 'spring', ['SS1', 'AKNS']]]);
  assert.deepEqual(problems(res), []);
  assert.deepEqual(gerBoxes(res, 'SS'), ['SS2 F26', 'SS1 S27']);
  assert.deepEqual(gerBoxes(res, 'HU'), ['HU1 F26']);
  assert.deepEqual([gerBoxes(res, 'FA'), gerBoxes(res, 'AKNS')], [['FA F26'], ['AKNS S27']]);
  assert.equal(res.credits, 15);
});

test('GER: a class on two lists fills a box of each, and its credits count once', () => {
  const app = withGers({ HU: ['PHIL A201'], AKNS: ['PHIL A201'] });
  const res = run(app, [[0, 'fall', ['PHIL A201']]]);
  assert.deepEqual(gerBoxes(res, 'HU'), ['PHIL A201 F26']);
  assert.deepEqual(gerBoxes(res, 'AKNS'), ['PHIL A201 F26']);
  assert.equal(res.credits, 3);
});

test('GER: a class with its own box on the chart does not fill a GER box as well', () => {
  const app = withGers({ HU: ['PHIL A305', 'PHIL A201'] });
  const res = run(app, [[1, 'fall', ['PHIL A305']]]);
  assert.deepEqual(gerBoxes(res, 'HU'), ['open']);
  assert.deepEqual(problems(res), []);
});

test('GER: more classes than boxes is a note, not a problem', () => {
  const app = withGers({ HU: ['PHIL A201', 'PHIL A101'] });
  const res = run(app, [[0, 'fall', ['PHIL A201']], [0, 'spring', ['PHIL A101']]]);
  assert.deepEqual(problems(res), []);
  assert.deepEqual(gerBoxes(res, 'HU'), ['PHIL A201 F26']);
  assert.ok(texts(res, 'info').some(t => /Not on this flow chart: PHIL A101 \(S27\)/.test(t)), texts(res).join('\n'));
});

test('GER: the summary knows how many boxes each list has and what fills them', () => {
  const app = withGers({ HU: ['PHIL A201'] });
  const res = run(app, [[0, 'fall', ['PHIL A201', 'SS']]]);
  const rows = Object.fromEntries(res.gers.map(r => [r.ger.code, [r.slots, r.filled.map(e => e.code)]]));
  assert.deepEqual(rows, { COMM: [1, []], WRTG: [1, []], SS: [2, ['SS']], HU: [1, ['PHIL A201']], AKNS: [1, []], FA: [1, []] });
});

test('suggestions: typing a GER code lists its classes, with the code itself first', () => {
  const app = withGers({ HU: ['PHIL A201', 'PHIL A101'] });
  const items = app.suggest('hu');
  assert.match(items[0].head, /Humanities/);
  assert.deepEqual(codes(items), ['HU', 'PHIL A101', 'PHIL A201']);
  assert.equal(items.find(i => i.code === 'PHIL A201').name, 'Introduction to Philosophy');
  assert.deepEqual(codes(app.suggest('HU1')), ['HU', 'PHIL A101', 'PHIL A201'], 'the older HU1 works the same');
  // Inside a list, a class is tagged only with the other lists it counts for.
  const both = withGers({ HU: ['PHIL A201', 'PHIL A101'], AKNS: ['PHIL A201'] }).suggest('HU');
  assert.deepEqual(both.filter(i => i.code).map(i => i.tags), [[], [], ['AKNS']]);
});

test('suggestions: part of a code or name offers the list and the matching courses', () => {
  const app = withGers({ HU: ['PHIL A201'] });
  assert.deepEqual(app.suggest('h').filter(i => i.more).map(i => i.code), ['HU'], 'H offers the Humanities list');
  assert.deepEqual(app.suggest('human').filter(i => i.more).map(i => i.code), ['HU'], 'so does the start of its name');
  assert.deepEqual(codes(app.suggest('phil 2')), ['PHIL A201']);
  assert.deepEqual(app.suggest('PHIL').find(i => i.code === 'PHIL A201').tags, ['HU']);
  assert.ok(codes(app.suggest('steel')).includes('CE A432'), 'course names match too');
  assert.deepEqual(app.suggest('  '), []);
});

/* ---------- GER = the purple boxes of the chart ---------- */
// The GER boxes of a chart on an empty plan: [codes of the list boxes, numbers of the GER course boxes].
const purple = (app, catalog) => {
  const res = run(app, [], catalog);
  return [res.gers.flatMap(r => Array(r.slots).fill(r.ger.code)), res.gerCourses.map(c => c.code)];
};

test('GER: the purple boxes of each chart are its GER boxes, lists and named courses alike', () => {
  assert.deepEqual(purple(bsce, '2627'), [['COMM', 'WRTG', 'SS', 'SS', 'HU', 'AKNS', 'FA'], ['WRTG A111', 'CHEM A105', 'MATH A251', 'PHYS A211', 'PHIL A305']]);
  for (const k of ['2122', '2223', '2324', '2425', '2526']) {
    const [lists, named] = purple(bsce, k);
    assert.deepEqual([lists.slice().sort(), named.slice().sort()], [['AKNS', 'COMM', 'FA', 'HU', 'SS', 'SS', 'WRTG'], ['CHEM A105', 'MATH A251', 'PHIL A305', 'PHYS A211', 'WRTG A111']], k);
  }
  // 2020-21 names WRTG A212 in its own purple box and has no Alaska Native Studies box.
  const [lists, named] = purple(bsce, '2021');
  assert.deepEqual([lists.slice().sort(), named.slice().sort()], [['COMM', 'FA', 'HU', 'SS', 'SS'], ['CHEM A105', 'MATH A251', 'PHIL A305', 'WRTG A111', 'WRTG A212']]);
});

test('GER: Oral Communication is a list, filled by COMM A111 or by COMM for a class not chosen yet', () => {
  const taken = run(bsce, [[0, 'fall', ['COMM A111']]]);
  assert.deepEqual(gerBoxes(taken, 'COMM'), ['COMM A111 F26']);
  assert.deepEqual(problems(taken), []);
  const open = run(bsce, [[0, 'fall', ['comm']]]);
  assert.deepEqual(gerBoxes(open, 'COMM'), ['COMM F26']);
  assert.equal(open.entries[0].course.name, 'Oral Communication');
  assert.deepEqual(codes(bsce.suggest('COMM')).slice(0, 2), ['COMM', 'COMM A111']);
});

test('GER: Written Communication uses the chart\'s code, WRTG', () => {
  const res = run(bsce, [[0, 'fall', ['WRTG A111']], [0, 'spring', ['WRTG']]]);
  assert.deepEqual(gerBoxes(res, 'WRTG'), ['WRTG S27']);
  assert.deepEqual(problems(res), []);
  // Typing WRTG shows the list first, then the other WRTG courses.
  const items = bsce.suggest('wrtg');
  assert.deepEqual(codes(items), ['WRTG', 'ENGL A211', 'ENGL A212', 'WRTG A212', 'WRTG A111']);
});

test('GER: a named GER course is filled once every part of its box is scheduled', () => {
  const named = res => Object.fromEntries(res.gerCourses.map(c => [c.code, c.entry ? `${c.entry.term}${c.missing.length ? ', missing ' + c.missing.join(' ') : ''}` : 'open']));
  const res = run(bsce, [[0, 'fall', ['WRTG A111', 'CHEM A105', 'MATH A251F']], [0, 'spring', ['PHYS A211', 'PHYS A211L']]]);
  assert.deepEqual(named(res), { 'WRTG A111': 'F26', 'CHEM A105': 'F26, missing CHEM A105L', 'MATH A251F': 'F26', 'PHYS A211': 'S27', 'PHIL A305': 'open' });
  assert.deepEqual(res.gerCourses.find(c => c.code === 'PHIL A305').missing, ['PHIL A305']);
});

test('GER: a course box that is not marked is not a GER course', () => {
  const res = run(bsce, [[0, 'fall', ['ES A209', 'CHEM A106', 'CHEM A106L']]]);
  assert.ok(!res.gerCourses.some(c => /ES A209|CHEM A106/.test(c.code)));
});

test('Basic Science Elective is not a GER: BS or one of its courses covers its own box', () => {
  assert.ok(!bsce.DATA.gers.some(g => g.code === 'BS'));
  const box = res => res.cat.boxes.map((b, bi) => ({ b, r: res.result[bi] })).find(x => (x.b.req || []).some(a => a[0] === 'BS'));
  const placeholder = box(run(bsce, [[1, 'fall', ['BS']]]));
  assert.equal(placeholder.r.segs[0].entry.code, 'BS');
  assert.ok(!placeholder.b.gerCourse);
  assert.equal(box(run(bsce, [[1, 'fall', ['GEOL A111']]])).r.segs[0].entry.code, 'GEOL A111');
  assert.deepEqual(problems(run(bsce, [[1, 'fall', ['BS']]])), []);
});

/* ---------- GER lists as a column of the course list ---------- */
test('course list: the GER column reads and sets the lists a course is on', () => {
  const app = withGers({ HU: ['PHIL A201'], AKNS: ['PHIL A201'], SS: ['PSY A111'] });
  assert.deepEqual(app.gersOf('PHIL A201'), ['HU', 'AKNS'], 'in the order of the lists');
  assert.deepEqual(app.gersOf('CE A432'), []);
  app.setCourseGers('PHIL A201', ['SS']);
  assert.deepEqual(app.gersOf('PHIL A201'), ['SS']);
  assert.deepEqual(app.DATA.gers.find(g => g.code === 'HU').courses, []);
  assert.deepEqual(app.DATA.gers.find(g => g.code === 'SS').courses, ['PSY A111', 'PHIL A201']);
  app.setCourseGers('PHIL A201', []);
  assert.deepEqual(app.gersOf('PHIL A201'), []);
});

test('course list: GER codes typed in a cell, by code or by name', () => {
  const app = withGers({});
  assert.deepEqual(app.parseGerCodes('hu, akns'), { codes: ['HU', 'AKNS'], unknown: [] });
  assert.deepEqual(app.parseGerCodes('Humanities; social sciences / HU'), { codes: ['HU', 'SS'], unknown: [] });
  assert.deepEqual(app.parseGerCodes('HU XX'), { codes: ['HU'], unknown: ['XX'] });
  assert.deepEqual(app.parseGerCodes('  '), { codes: [], unknown: [] });
});

/* ---------- Importing courses from a file ---------- */
const FIX = name => new Uint8Array(fs.readFileSync(path.join(__dirname, 'fixtures', name)));
const bytes = (...parts) => new Uint8Array(Buffer.concat(parts.map(x => (typeof x === 'string' ? Buffer.from(x, 'utf8') : Buffer.from(x)))));
// What a plan says about each row: "PHIL A201 new", "row 4 skip".
const rowsOf = p => p.rows.map(r => `${r.code || 'row ' + r.n} ${r.status}`);
const row = (p, code) => p.rows.find(r => r.code === code && r.status !== 'dup');

test('import: reads comma, tab and semicolon separated text, with quoted cells', () => {
  const p = bsce.parseDelimited;
  assert.deepEqual(p('Course,Title,Credits\r\nPHIL A201,"Ethics, Law and ""Society""",3\r\n\r\nENGL A121,"Two\nlines",3,,\r\n'),
    [['Course', 'Title', 'Credits'], ['PHIL A201', 'Ethics, Law and "Society"', '3'], [], ['ENGL A121', 'Two\nlines', '3']]);
  assert.deepEqual(p('PHIL A201\tIntroduction to Philosophy, Part 1\t3\nHIST A101\t\t3'),
    [['PHIL A201', 'Introduction to Philosophy, Part 1', '3'], ['HIST A101', '', '3']]);
  assert.deepEqual(p('PHIL A201;Philosophie;3,5'), [['PHIL A201', 'Philosophie', '3,5']]);
  assert.deepEqual(p(' PHIL A201 \n'), [['PHIL A201']]);
  assert.deepEqual(p(''), []);
});

test('import: pasted course numbers and nothing else make one row each', () => {
  assert.deepEqual(bsce.rowsFromText('PHIL A201, phil 211; ENGL121\nHIST A101'), [['PHIL A201'], ['phil 211'], ['ENGL121'], ['HIST A101']]);
  assert.deepEqual(bsce.rowsFromText('PHIL A201, Introduction to Philosophy, 3'), [['PHIL A201', 'Introduction to Philosophy', '3']]);
});

test('import: an Excel workbook is read sheet by sheet', async () => {
  const t = await bsce.readTable(FIX('humanities.xlsx'));
  assert.deepEqual(t.sheets.map(s => s.name), ['Humanities', 'Notes']);
  assert.deepEqual(t.sheets[0].rows, [
    ['Course', 'Title', 'Credits', 'Offered'],
    ['PHIL A201', 'Introduction to Philosophy', '3', 'Fall, Spring'],
    ['ENGL A121', 'Introduction to Literature', '3', 'Fall, Spring, Summer'],
    ['HIST A101', 'Western Civilization I & II', '3'],
    [],
    ['MUS A121', 'Music Appreciation', '3', 'Spring']]);
  assert.deepEqual(t.sheets[1].rows, [['Updated for 2026']]);
});

test('import: Excel text in every form it is stored in', async () => {
  // Shared text, text in runs, text kept in the cell, a formula result, a number, a yes/no cell, cells without
  // a position, a skipped row, tags with a prefix, and a file stored without compression.
  const t = await bsce.readTable(FIX('handmade.xlsx'));
  assert.deepEqual(t.sheets.map(s => s.name), ['List & more']);
  assert.deepEqual(t.sheets[0].rows, [
    ['Subject', 'Number', 'Title', '', 'Elective'],
    [],
    ['PHIL', '101', 'Intro to Logic', '', 'TRUE'],
    ['BIOL', '102', "Tom & Jerry's Biology\nLab"]]);
});

test('import: text files in the encodings Excel saves', async () => {
  const rows = async b => (await bsce.readTable(b)).sheets[0].rows;
  assert.deepEqual(await rows(bytes([0xEF, 0xBB, 0xBF], 'PHIL A201,Café')), [['PHIL A201', 'Café']], 'UTF-8 with a byte order mark');
  assert.deepEqual(await rows(bytes('PHIL A201,Caf', [0xE9])), [['PHIL A201', 'Café']], 'Windows-1252, as older Excel saves CSV');
  assert.deepEqual(await rows(new Uint8Array(Buffer.from('﻿PHIL A201\tCafé', 'utf16le'))), [['PHIL A201', 'Café']], '"Unicode text" from Excel');
});

test('import: an old .xls workbook is refused with what to do instead', async () => {
  await assert.rejects(bsce.readTable(bytes([0xD0, 0xCF, 0x11, 0xE0, 0xA1, 0xB1, 0x1A, 0xE1, 0, 0])), /\.xlsx|CSV/);
});

test('import: finds the header row and what each column holds', () => {
  assert.deepEqual(bsce.guessColumns([['Course', 'Title', 'Credits', 'Offered', 'Notes'], ['PHIL A201', 'Introduction to Philosophy', '3', 'Fall', '']]),
    { header: true, cols: { code: 0, name: 1, credits: 2, terms: 3 } });
  // No header: by what the cells look like.
  assert.deepEqual(bsce.guessColumns([['3', 'PHIL A201', 'Introduction to Philosophy'], ['4', 'BIOL A102', 'Introductory Biology']]),
    { header: false, cols: { code: 1, name: 2, credits: 0 } });
  // Subject and number in their own columns, as a registrar's export has them.
  assert.deepEqual(bsce.guessColumns([['Subject', 'Course Number', 'Course Title', 'Credit Hours', 'Attribute', 'Prerequisites'], ['PHIL', 'A201', 'Introduction to Philosophy', '3', 'HU', '']]),
    { header: true, cols: { dept: 0, code: 1, name: 2, credits: 3, gers: 4, prereqs: 5 } });
  assert.deepEqual(bsce.guessColumns([['PHIL A201'], ['ENGL A121']]), { header: false, cols: { code: 0 } });
  assert.deepEqual(bsce.guessColumns([]), { header: false, cols: {} });
});

const SHEET = [
  ['Course', 'Title', 'Credits', 'Offered'],
  ['HIST A101', 'Western Civilization I', '3', 'Fall, Spring, Summer'],
  ['engl 121', 'Introduction to Literature', '4', ''],
  [],
  ['PHIL A201', 'Intro to Philosophy', '3', 'Fall'],
  ['see your advisor', '', '', ''],
  ['HIST A101', 'Western Civilization I', '3', '']];
const COLS = { code: 0, name: 1, credits: 2, terms: 3 };

test('import: new courses, courses already in the list, repeats and rows without a course', () => {
  const app = withGers({});
  const p = app.planImport(SHEET, { header: true, cols: COLS });
  assert.deepEqual(rowsOf(p), ['HIST A101 new', 'ENGL A121 new', 'PHIL A201 same', 'row 6 skip', 'HIST A101 dup']);
  assert.deepEqual(p.rows.map(r => r.n), [2, 3, 5, 6, 7], 'row numbers are the ones in the file; the empty row is passed over');
  assert.deepEqual(p.counts, { new: 2, update: 0, same: 1, dup: 1, skip: 1, omit: 0 });
  assert.deepEqual(row(p, 'HIST A101').set, { name: 'Western Civilization I', credits: 3, terms: ['F', 'S', 'R'] });
  assert.deepEqual(row(p, 'ENGL A121').set, { name: 'Introduction to Literature', credits: 4, terms: ['F', 'S'] }, 'no terms given: Fall and Spring');
  assert.match(p.rows[3].notes.join(' '), /No course number/);
  assert.match(p.rows[4].notes.join(' '), /Same course as row 2/);
});

test('import: a course already in the list keeps its values unless told to replace them', () => {
  const app = withGers({});
  const keep = row(app.planImport(SHEET, { header: true, cols: COLS }), 'PHIL A201');
  assert.equal(keep.status, 'same');
  assert.deepEqual(keep.set, {});
  assert.match(keep.notes.join(' '), /name.*Intro to Philosophy/i, 'the difference is pointed out');
  assert.match(keep.notes.join(' '), /terms/i);
  const rep = row(app.planImport(SHEET, { header: true, cols: COLS, replace: true }), 'PHIL A201');
  assert.equal(rep.status, 'update');
  assert.deepEqual(rep.set, { name: 'Intro to Philosophy', terms: ['F'] }, 'only what differs; credits are the same');
});

test('import: an empty name in the course list is filled in either way', () => {
  const app = withGers({});
  app.DATA.courses['PHIL A201'].name = '';
  const r = row(app.planImport(SHEET, { header: true, cols: COLS }), 'PHIL A201');
  assert.equal(r.status, 'update');
  assert.deepEqual(r.set, { name: 'Intro to Philosophy' });
});

test('import: onto a GER list', () => {
  const app = withGers({ HU: ['PHIL A201', 'PHIL A101'] });
  const p = app.planImport(SHEET, { header: true, cols: COLS, list: 'HU' });
  assert.deepEqual(rowsOf(p), ['HIST A101 new', 'ENGL A121 new', 'PHIL A201 same', 'row 6 skip', 'HIST A101 dup']);
  assert.deepEqual(row(p, 'HIST A101').add, ['HU']);
  assert.deepEqual(row(p, 'PHIL A201').add, [], 'already on the list');
  assert.deepEqual(p.off, [], 'classes that are not in the file stay unless asked');
  // A course that is in the course list but not on this list yet is a change.
  const q = app.planImport([['PSY A111']], { cols: { code: 0 }, list: 'HU' });
  assert.deepEqual(rowsOf(q), ['PSY A111 update']);
  assert.deepEqual(q.rows[0].add, ['HU']);
  // Bringing a list up to date: what is not in the file comes off.
  assert.deepEqual(app.planImport(SHEET, { header: true, cols: COLS, list: 'HU', prune: true }).off, ['PHIL A101']);
});

test('import: a GER column, with the same course on several rows', () => {
  const app = withGers({});
  const p = app.planImport([['PHIL A201', 'HU'], ['PHIL A201', 'Alaska Native Studies'], ['PSY A111', 'SS, XX'], ['PHIL A201', 'HU']], { cols: { code: 0, gers: 1 } });
  assert.deepEqual(rowsOf(p), ['PHIL A201 update', 'PHIL A201 dup', 'PSY A111 update', 'PHIL A201 dup']);
  assert.deepEqual(row(p, 'PHIL A201').add, ['HU', 'AKNS'], 'the lists of every row of the course');
  assert.match(row(p, 'PSY A111').notes.join(' '), /XX/);
  assert.deepEqual(row(p, 'PSY A111').add, ['SS']);
});

test('import: subject and number in separate columns, and a number with the title after it', () => {
  const app = withGers({});
  const p = app.planImport([['PHIL', 'A201'], ['hist', '101'], ['', '']], { cols: { dept: 0, code: 1 } });
  assert.deepEqual(rowsOf(p), ['PHIL A201 same', 'HIST A101 new']);
  const q = app.planImport([['MUS A121 - Music Appreciation'], ['ENGL A121 Introduction to Literature (3)']], { cols: { code: 0 } });
  assert.deepEqual(q.rows.map(r => [r.code, r.set.name]), [['MUS A121', 'Music Appreciation'], ['ENGL A121', 'Introduction to Literature (3)']]);
});

test('import: an old course number is the course it became', () => {
  const app = withGers({});
  delete app.DATA.courses['MATH A251F'];
  const p = app.planImport([['MATH A251F']], { cols: { code: 0 }, list: 'HU' });
  assert.equal(p.rows[0].code, 'MATH A251');
  assert.equal(p.rows[0].status, 'update');
  assert.match(p.rows[0].notes.join(' '), /MATH A251F/);
});

test('import: values that cannot be read are pointed out, and the usual ones are used', () => {
  const app = withGers({});
  const p = app.planImport([['HIST A101', 'TBD', 'As demand warrants', 'MATH A251 or MATH A155', 'yes'], ['HIST A102', '1-3', 'F/S', 'hist 101', '']],
    { cols: { code: 0, credits: 1, terms: 2, prereqs: 3, te: 4 } });
  const a = row(p, 'HIST A101'), b = row(p, 'HIST A102');
  assert.deepEqual(a.set, { name: '', credits: 3, terms: ['F', 'S'], prereqs: ['MATH A251', 'MATH A155'], te: true });
  assert.match(a.notes.join(' | '), /Credits "TBD"/);
  assert.match(a.notes.join(' | '), /Terms "As demand warrants"/);
  assert.match(a.notes.join(' | '), /"or"/, 'every prerequisite listed is required, so an "or" needs a look');
  assert.match(a.notes.join(' | '), /No name/);
  assert.deepEqual(b.set, { name: '', credits: 1, terms: ['F', 'S'], prereqs: ['HIST A101'] });
});

test('import: terms for new courses when the file has none', () => {
  const app = withGers({});
  assert.deepEqual(app.planImport([['HIST A101']], { cols: { code: 0 }, terms: ['F', 'S', 'R'] }).rows[0].set.terms, ['F', 'S', 'R']);
  assert.deepEqual(app.planImport([['HIST A101']], { cols: { code: 0 }, terms: [] }).rows[0].set.terms, []);
});

test('import: applying the plan changes the course list and the GER lists', () => {
  const app = withGers({ HU: ['PHIL A201', 'PHIL A101'] });
  app.applyImport(app.planImport(SHEET, { header: true, cols: COLS, list: 'HU', prune: true, replace: true }));
  assert.deepEqual(app.DATA.courses['HIST A101'], { name: 'Western Civilization I', terms: ['F', 'S', 'R'], credits: 3 });
  assert.deepEqual(app.DATA.courses['ENGL A121'], { name: 'Introduction to Literature', terms: ['F', 'S'], credits: 4 });
  assert.equal(app.DATA.courses['PHIL A201'].name, 'Intro to Philosophy');
  assert.deepEqual(app.DATA.courses['PHIL A201'].terms, ['F']);
  assert.deepEqual(app.DATA.gers.find(g => g.code === 'HU').courses, ['PHIL A201', 'HIST A101', 'ENGL A121']);
  // The imported class now fills the Humanities box.
  assert.deepEqual(gerBoxes(run(app, [[1, 'fall', ['HIST A101']]]), 'HU'), ['HIST A101 F27']);
});

test('import: a row that is unticked is left out: not counted, not applied, and its class stays on a pruned list', () => {
  const app = withGers({ HU: ['PHIL A201', 'PHIL A101'] });
  const p = app.planImport(SHEET, { header: true, cols: COLS, list: 'HU', prune: true, replace: true, omit: [3, 5] });
  assert.equal(row(p, 'ENGL A121').omit, true);
  assert.equal(row(p, 'ENGL A121').status, 'new', 'the row still says what importing it would do');
  assert.equal(row(p, 'PHIL A201').status, 'update');
  assert.equal(row(p, 'HIST A101').omit, undefined);
  assert.deepEqual(p.counts, { new: 1, update: 0, same: 0, dup: 1, skip: 1, omit: 2 });
  assert.deepEqual(p.off, ['PHIL A101'], 'PHIL A201 is in the file, so it stays on the list');
  app.applyImport(p);
  assert.ok(app.DATA.courses['HIST A101'], 'the ticked row is imported');
  assert.equal(app.DATA.courses['ENGL A121'], undefined, 'the unticked new course is not added');
  assert.equal(app.DATA.courses['PHIL A201'].name, 'Introduction to Philosophy', 'the unticked change is not made');
  assert.deepEqual(app.DATA.gers.find(g => g.code === 'HU').courses, ['PHIL A201', 'HIST A101']);
});

test('import: only a row that would change something can be left out', () => {
  const app = withGers({});
  const p = app.planImport(SHEET, { header: true, cols: COLS });
  assert.equal(p.counts.omit, 0);
  assert.ok(p.rows.every(r => !r.omit), 'nothing is left out unless asked');
  const q = app.planImport(SHEET, { header: true, cols: COLS, omit: [5, 6, 7] });
  assert.deepEqual(q.counts, { new: 2, update: 0, same: 1, dup: 1, skip: 1, omit: 0 }, 'a course that is already there, a repeat and a row without a course stay what they are');
});

test('import: the row that is used says which rows repeat it', () => {
  const app = withGers({});
  const p = app.planImport(SHEET, { header: true, cols: COLS });
  assert.match(row(p, 'HIST A101').notes.join(' '), /Row 7 repeats this course\./);
  const q = app.planImport([['HIST A101', 'Western Civilization I'], ['HIST A101', 'World History'], ['HIST A101', '']], { cols: { code: 0, name: 1 } });
  assert.deepEqual(row(q, 'HIST A101').notes, ['Row 2 repeats this course with a different name. This row is used.', 'Row 3 repeats this course.']);
});
