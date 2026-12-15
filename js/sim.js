// Pure game logic. No DOM. A tower is a plain object: { "x,y,z": materialId }.
import { MATERIALS, CELL, PLOT, MAX_H, massKg, weightKN } from './materials.js';
import { HAZARDS } from './hazards.js';

export const key = (x, y, z) => `${x},${y},${z}`;
export const parse = (k) => k.split(',').map(Number);
export const cellsOf = (tower) =>
  Object.entries(tower).map(([k, m]) => {
    const [x, y, z] = parse(k);
    return { k, x, y, z, m };
  });

// All 26 touching positions: faces, edges and corners.
const OFFSETS = [];
for (const a of [-1, 0, 1]) for (const b of [-1, 0, 1]) for (const c of [-1, 0, 1]) if (a || b || c) OFFSETS.push([a, b, c]);
const around = (x, y, z) => OFFSETS.map(([a, b, c]) => key(x + a, y + b, z + c));
export const inPlot = (x, y, z) => x >= 0 && x < PLOT && z >= 0 && z < PLOT && y >= 0 && y < MAX_H;

// Load path: each block hands its weight to a touching block that is closer to the ground,
// preferring the block straight below. Touching only at an edge or corner counts as a longer,
// weaker path, so weight goes through shared faces when it can.
// Blocks with no path to the ground are not in `dist`.
const steps = (k) => {
  const [x, y, z] = parse(k);
  return OFFSETS.map(([a, b, c]) => [key(x + a, y + b, z + c), Math.abs(a) + Math.abs(b) + Math.abs(c) === 1 ? 1 : 3]);
};
export function supportTree(tower) {
  const dist = new Map();
  const buckets = [Object.keys(tower).filter((k) => parse(k)[1] === 0)];
  for (let d = 0; d < buckets.length; d++)
    for (const k of buckets[d] || []) {
      if (dist.has(k)) continue;
      dist.set(k, d);
      for (const [nk, w] of steps(k)) if (tower[nk] && !dist.has(nk)) (buckets[d + w] ||= []).push(nk);
    }
  const parent = new Map();
  for (const [k, d] of dist) {
    const [x, y, z] = parse(k);
    const below = key(x, y - 1, z);
    if (d === 0) parent.set(k, null);
    else if (dist.has(below) && dist.get(below) <= d) parent.set(k, below);
    else parent.set(k, steps(k).filter(([nk, w]) => dist.get(nk) === d - w).sort((a, b) => a[1] - b[1] || parse(a[0])[1] - parse(b[0])[1])[0][0]);
  }
  return { dist, parent };
}

export const connected = (tower) => {
  const { dist } = supportTree(tower);
  return Object.fromEntries(Object.entries(tower).filter(([k]) => dist.has(k)));
};

export const canPlace = (tower, x, y, z) =>
  inPlot(x, y, z) && !tower[key(x, y, z)] && (y === 0 || around(x, y, z).some((k) => tower[k]));

// Weight (kN) each block carries, including itself, and who carries it.
export function loads(tower) {
  const { dist, parent } = supportTree(tower);
  const load = new Map([...dist.keys()].map((k) => [k, weightKN(tower[k])]));
  // A carrier is always nearer the ground, or lower in the same column, so pass weight down in that order.
  const order = [...dist.keys()].sort((a, b) => dist.get(b) - dist.get(a) || parse(b)[1] - parse(a)[1]);
  for (const k of order) if (parent.get(k)) load.set(parent.get(k), load.get(parent.get(k)) + load.get(k));
  return { load, parent };
}

// Blocks resting on the block below are crushed past their compressive strength.
// Blocks hanging off the side snap past their shear strength.
export function overloaded(tower, dmg = {}) {
  const { load, parent } = loads(tower);
  return [...load].filter(([k, l]) => {
    const p = parent.get(k);
    const [x, y, z] = parse(k);
    const resting = p === null || p === key(x, y - 1, z);
    return l > MATERIALS[tower[k]][resting ? 'comp' : 'shear'] * (1 - (dmg[k] || 0));
  }).map(([k]) => k);
}

export function stats(tower) {
  const cells = cellsOf(tower);
  const rows = cells.length ? Math.max(...cells.map((c) => c.y)) + 1 : 0;
  const ground = cells.filter((c) => c.y === 0);
  const ext = (d) => (ground.length ? (Math.max(...ground.map((c) => c[d])) - Math.min(...ground.map((c) => c[d])) + 1) * CELL : 0);
  const baseWidth = Math.min(ext('x'), ext('z'));
  const mass = cells.reduce((s, c) => s + massKg(c.m), 0);
  const com = mass ? cells.reduce((s, c) => s + massKg(c.m) * (c.y + 0.5) * CELL, 0) / mass : 0;
  const bracedRows = new Set(cells.filter((c) => c.m === 'brace').map((c) => c.y)).size;
  return {
    rows, height: rows * CELL, mass, com, baseWidth,
    slenderness: baseWidth ? (rows * CELL) / baseWidth : 0,
    bracedRows,
    period: rows ? 0.1 * rows * (1 - (0.4 * bracedRows) / rows) : 0,
  };
}

// Separate structures are tested separately, so two far-apart poles don't count as one wide base.
export function groups(tower) {
  const left = new Set(Object.keys(tower));
  const out = [];
  for (const start of left) {
    const group = {};
    const queue = [start];
    left.delete(start);
    while (queue.length) {
      const k = queue.pop();
      group[k] = tower[k];
      for (const next of around(...parse(k))) if (left.delete(next)) queue.push(next);
    }
    out.push(group);
  }
  return out;
}

export function runHazard(hazard, tower, damage) {
  const fail = new Set();
  const dmg = { ...damage };
  let numbers = '', tip = '', biggest = -1;
  for (const group of groups(tower)) {
    const cells = cellsOf(group);
    const res = hazard.check(cells, dmg, stats(group));
    res.fail.forEach((k) => fail.add(k));
    for (const [k, h] of Object.entries(res.harm)) dmg[k] = Math.min(0.9, (dmg[k] || 0) + h);
    // Report the maths for the biggest structure, but always report one that failed.
    const rank = cells.length + (res.fail.size ? 1e6 : 0);
    if (rank > biggest) ({ numbers, tip } = res), (biggest = rank);
  }
  const crushed = overloaded(tower, dmg).filter((k) => !fail.has(k));
  if (crushed.length) {
    crushed.forEach((k) => fail.add(k));
    const why = `${crushed.length} block(s) were crushed or snapped off by the weight they carry. Put stronger materials lower down and keep overhangs short.`;
    const only = fail.size === crushed.length;
    tip = only ? why : `${why} ${tip}`;
    if (only) {
      const { load } = loads(tower);
      const k = crushed.sort((a, b) => load.get(b) - load.get(a))[0];
      numbers = `Stress check: the worst block (${MATERIALS[tower[k]].name}) carries ${Math.round(load.get(k)).toLocaleString('en-US')} kN, but can hold only ${MATERIALS[tower[k]].comp.toLocaleString('en-US')} kN squashed or ${MATERIALS[tower[k]].shear.toLocaleString('en-US')} kN hanging sideways.`;
    }
  }
  const after = connected(Object.fromEntries(Object.entries(tower).filter(([k]) => !fail.has(k))));
  const lost = Object.keys(tower).filter((k) => !after[k]);
  return { hazard, before: tower, after, lost, damage: dmg, numbers, tip, passed: lost.length === 0 };
}

// Runs hazards in order and stops at the first one that brings anything down.
export function runTest(tower) {
  const steps = [];
  let damage = {};
  for (const hazard of HAZARDS) {
    const step = runHazard(hazard, tower, damage);
    steps.push(step);
    if (!step.passed) break;
    damage = step.damage;
  }
  const survived = steps.filter((s) => s.passed).length;
  return { steps, survived, passedAll: survived === HAZARDS.length, after: steps.at(-1).after };
}

// Position-independent design signature, so sliding the tower around the site doesn't count as new.
export function fingerprint(tower) {
  const cells = cellsOf(tower);
  const minX = Math.min(...cells.map((c) => c.x));
  const minZ = Math.min(...cells.map((c) => c.z));
  return cells.map((c) => `${c.x - minX},${c.y},${c.z - minZ},${c.m}`);
}

export const SIMILAR = 0.9;
export function closest(tower, history) {
  const a = fingerprint(tower);
  let best = { score: 0, index: -1, changes: 0 };
  history.forEach((h, index) => {
    const b = new Set(h.print);
    const shared = a.filter((c) => b.has(c)).length;
    const union = a.length + b.size - shared;
    const score = union ? shared / union : 0;
    if (score > best.score) {
      // Swapping one block's material removes 1 shared cell and adds 1 to the union.
      const changes = score >= SIMILAR ? Math.floor((shared - SIMILAR * union) / (1 + SIMILAR) + 1e-9) + 1 : 0;
      best = { score, index, changes };
    }
  });
  return best;
}

export function reward(survived, passedAll, rows, recordRows) {
  if (!passedAll) return survived;
  const gained = Math.max(0, rows - recordRows);
  return 10 + 3 * gained + (gained ? 5 : 0);
}
