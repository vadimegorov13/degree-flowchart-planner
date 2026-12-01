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
    ENGINE + '\nrebuildCanon();\nreturn { compute, emptyPlan, setPlan: p => { plan = p; }, DATA, courseTerms, parseTerms, termsText };');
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
