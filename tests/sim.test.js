import { test } from 'node:test';
import assert from 'node:assert/strict';
import { startingStock } from '../js/materials.js';
import { HAZARDS } from '../js/hazards.js';
import * as sim from '../js/sim.js';

const H = Object.fromEntries(HAZARDS.map((h) => [h.id, h]));
const CODE = { C: 'concrete', S: 'steel', G: 'glass', T: 'timber', B: 'brace', P: 'pile', D: 'damper', R: 'rconcrete' };
// Floors listed bottom first. A floor is a string (one row along x at z=0) or an array of rows (z = 0, 1, ...).
const build = (...floors) => {
  const t = {};
  floors.forEach((f, y) => [].concat(f).forEach((r, z) => [...r].forEach((c, x) => c !== '.' && (t[sim.key(x, y, z)] = CODE[c]))));
  return t;
};
const deep = (row, depth = 4) => Array(depth).fill(row);
const run = (id, t) => sim.runHazard(H[id], t, {});

const GLASS = ['TTTT', 'TGGT', 'TGGT', 'TTTT'];
// A sensible 4 x 4 tower made only from the starting kit.
export const GOOD = build(
  deep('PPPP'), deep('CBSC'), deep('CBSC'), deep('CSBC'), deep('CSBC'), deep('CSSC'), deep('CSSC'), deep('CSSC'),
  deep('CCCC'), deep('CSSC'), GLASS, GLASS,
);

test('placing: ground, on top, sideways, diagonally and piles anywhere', () => {
  assert.equal(sim.canPlace({}, 0, 1, 0), false);
  assert.equal(sim.canPlace({}, 3, 0, 3), true);
  const t = build('C', 'C');
  assert.equal(sim.canPlace(t, 1, 1, 0), true, 'sideways');
  assert.equal(sim.canPlace(t, 1, 2, 0), true, 'diagonal');
  assert.equal(sim.canPlace(t, 0, 1, 1), true, 'sideways in z');
  assert.equal(sim.canPlace(t, 3, 3, 0), false, 'floating');
  assert.equal(sim.canPlace(t, -1, 0, 0), false, 'outside the site');
  assert.equal(sim.canPlace(t, 0, 2, 0, 'pile'), true, 'pile on top');
});

test('removing a block drops what only it was holding', () => {
  const t = build('C', 'C', 'CC');
  delete t['0,1,0'];
  assert.deepEqual(Object.keys(sim.connected(t)).sort(), ['0,0,0']);
});

test('weight flows down, including from overhangs', () => {
  const { load } = sim.loads(build('C', 'CC'));
  assert.ok(load.get('0,0,0') > load.get('0,1,0') && load.get('0,1,0') > load.get('1,1,0'));
});

test('a long glass overhang snaps, a short one holds', () => {
  assert.deepEqual(sim.overloaded(build('C', 'CG')), []);
  assert.ok(sim.overloaded(build('C', 'CGGG')).includes('1,1,0') && !sim.overloaded(build('C', 'CSSSS')).length);
});

test('glass crushes under concrete', () => {
  assert.deepEqual(sim.overloaded(build('G', 'C', 'C', 'C')), ['0,0,0']);
});

test('heat cracks a long glass line in x or z, not a short one', () => {
  assert.equal(run('heat', build('GGGG')).passed, false);
  assert.equal(run('heat', build(['G', 'G', 'G', 'G'])).passed, false);
  assert.equal(run('heat', build('GGG')).passed, true);
});

test('flood floats ground-floor timber', () => {
  assert.equal(run('flood', build('TT')).passed, false);
  assert.equal(run('flood', build('CC')).passed, true);
});

test('typhoon topples a needle, not a wide braced tower', () => {
  assert.equal(run('typhoon', build(...Array(20).fill(deep('CC', 2)))).passed, false);
  assert.equal(run('typhoon', build(deep('PPPP'), ...Array(9).fill(deep('CBSC')))).passed, true);
});

test('quake breaks a glass-floored tower', () => {
  assert.equal(run('quake', build(deep('CCCC'), deep('GTGT'), ...Array(8).fill(deep('CCCC')))).passed, false);
});

test('tsunami smashes a timber base', () => {
  assert.equal(run('tsunami', build(deep('TTTT'), deep('TTTT'))).passed, false);
});

test('a sensible starting-kit tower survives all five', () => {
  const used = {};
  for (const m of Object.values(GOOD)) used[m] = (used[m] || 0) + 1;
  for (const [m, count] of Object.entries(used)) assert.ok(count <= startingStock()[m], `${m} ${count}`);
  const r = sim.runTest(GOOD);
  const last = r.steps.at(-1);
  assert.ok(r.passedAll, `${last.hazard.id}: ${last.lost.length} lost. ${last.tip} ${last.numbers}`);
});

test('similarity ignores moving the tower and says how many changes are needed', () => {
  const t = build(...Array(5).fill('CCCC'));
  const history = [{ print: sim.fingerprint(t) }];
  const moved = build(...Array(5).fill([, , '..CCCC'].map((r) => r || '')));
  assert.equal(sim.closest(moved, history).score, 1);
  assert.equal(sim.closest(moved, history).changes, 2);
  const two = { ...t, '0,4,0': 'steel', '1,4,0': 'steel' };
  assert.ok(sim.closest(two, history).score < sim.SIMILAR);
});

test('reward', () => {
  assert.equal(sim.reward(2, false, 10, 0), 2);
  assert.equal(sim.reward(5, true, 10, 0), 45);
  assert.equal(sim.reward(5, true, 10, 12), 10);
});
