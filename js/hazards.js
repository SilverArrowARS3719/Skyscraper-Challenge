// The 5 hazards, run in order. Each check looks at ONE connected structure and returns
// { fail: Set of cell keys, harm: {key: damage 0..1}, numbers, tip }.
// Sideways forces are checked along both x and z; the weaker direction is the one reported.
import { MATERIALS, CELL, weightKN } from './materials.js';

const G = 9.81;
const OTHER = { x: 'z', z: 'x' };
const cap = (c, prop, dmg) => MATERIALS[c.m][prop] * (1 - (dmg[c.k] || 0));
const n = (v) => Math.round(v).toLocaleString('en-US');
const floors = (cells) => {
  const out = [];
  for (const c of cells) (out[c.y] ||= []).push(c);
  return out;
};
const span = (row, d) => (Math.max(...row.map((c) => c[d])) - Math.min(...row.map((c) => c[d])) + 1) * CELL;
const lookup = (cells) => new Set(cells.map((c) => c.k));
const exposed = (c, has) => [[1, 0], [-1, 0], [0, 1], [0, -1]].some(([dx, dz]) => !has.has(`${c.x + dx},${c.y},${c.z + dz}`));

// The first block on each line across a floor, coming from the low side of `dir`.
function windward(row, dir) {
  const best = new Map();
  for (const c of row) {
    const b = best.get(c[OTHER[dir]]);
    if (!b || c[dir] < b[dir]) best.set(c[OTHER[dir]], c);
  }
  return [...best.values()];
}

// Unbroken straight lines of one material along x or z.
function runs(cells, material) {
  const out = [];
  for (const d of ['x', 'z']) {
    const lines = new Map();
    for (const c of cells) {
      if (c.m !== material) continue;
      const id = `${c.y},${c[OTHER[d]]}`;
      if (!lines.has(id)) lines.set(id, []);
      lines.get(id).push(c);
    }
    for (const line of lines.values()) {
      line.sort((a, b) => a[d] - b[d]);
      let run = [];
      for (const c of line) {
        if (run.length && c[d] !== run.at(-1)[d] + 1) { out.push(run); run = []; }
        run.push(c);
      }
      out.push(run);
    }
  }
  return out;
}

// Sideways load check shared by wind, quake and waves. forceOf(row, y, dir) gives kN on each floor.
// Looks for the lowest floor that shears through or about which the tower tips over.
function lateral(cells, dmg, forceOf, { anchor = 1500, tipShare = 1 } = {}) {
  const r = floors(cells);
  let worst = null;
  for (const dir of ['x', 'z']) {
    const forces = r.map((row, y) => (row ? forceOf(row, y, dir) : 0));
    const fail = new Set();
    let shear = { ratio: 0 }, tip = { ratio: 0 };
    for (let k = 0; k < r.length; k++) {
      if (!r[k]) continue;
      let V = 0, M = 0, W = 0;
      for (let y = k; y < r.length; y++) {
        if (!r[y]) continue;
        V += forces[y] || 0;
        M += (forces[y] || 0) * (y - k + 0.5) * CELL * tipShare;
        W += r[y].reduce((s, c) => s + weightKN(c.m), 0);
      }
      const capV = r[k].reduce((s, c) => s + cap(c, 'shear', dmg), 0);
      const piles = k === 0 ? r[0].filter((c) => c.m === 'pile').length : 0;
      const resist = (W + piles * anchor) * (span(r[k], dir) / 2);
      if (V / capV > shear.ratio) shear = { ratio: V / capV, k, V, capV };
      if (M / resist > tip.ratio) tip = { ratio: M / resist, k, M, resist };
      if (V > capV) r[k].filter((c) => c.m !== 'pile').forEach((c) => fail.add(c.k));
      if (M > resist) cells.filter((c) => c.y >= k).forEach((c) => fail.add(c.k));
      if (fail.size) break;
    }
    const res = { fail, shear, tip, dir, score: Math.max(shear.ratio, tip.ratio) };
    const better = !worst || (res.fail.size > 0) > (worst.fail.size > 0)
      || ((res.fail.size > 0) === (worst.fail.size > 0) && res.score > worst.score);
    if (better) worst = res;
  }
  return worst;
}

const lateralText = ({ shear, tip }) =>
  `Shear (floor ${(shear.k ?? 0) + 1}): ${n(shear.V || 0)} kN vs ${n(shear.capV || 0)} kN strength. ` +
  `Tipping (floor ${(tip.k ?? 0) + 1}): ${n(tip.M || 0)} kNm vs ${n(tip.resist || 0)} kNm holding.`;

const dampFactor = (cells, stats) => (cells.some((c) => c.m === 'damper' && c.y >= stats.rows * 0.8) ? 0.6 : 1);

export const HAZARDS = [
  {
    id: 'heat',
    name: 'Heatwave 48 °C',
    colour: '#ff8a3d',
    check(cells) {
      const fail = new Set(), harm = {};
      const has = lookup(cells);
      for (const run of runs(cells, 'glass')) if (run.length >= 4) run.forEach((c) => fail.add(c.k));
      for (const run of runs(cells, 'steel')) if (run.length >= 5) run.forEach((c) => (harm[c.k] = 0.35));
      for (const c of cells) {
        if (c.m === 'steel') harm[c.k] = Math.max(harm[c.k] || 0, 0.05);
        if (c.m === 'timber' && exposed(c, has)) harm[c.k] = 0.2;
      }
      return {
        fail, harm,
        numbers: 'σ = E·α·ΔT. Glass: 70,000 MPa × 9×10⁻⁶ × 40 K = 25 MPa when fully restrained (limit 18 MPa). A straight run of 4 or more glass blocks reaches 19 MPa.',
        tip: fail.size
          ? 'Glass expands and has nowhere to go. Break long glass lines (3 at most) with another material, like a movement joint.'
          : 'Expansion stayed within limits. Exposed timber and hot steel lost a little strength.',
      };
    },
  },
  {
    id: 'flood',
    name: 'Monsoon flash flood (3 m)',
    colour: '#3da9fc',
    check(cells) {
      const fail = new Set(), harm = {};
      const has = lookup(cells);
      const ground = cells.filter((c) => c.y === 0);
      const piles = ground.some((c) => c.m === 'pile');
      for (const c of ground) {
        if (c.m === 'timber') fail.add(c.k);
        if (c.m === 'glass' && exposed(c, has)) fail.add(c.k);
        if (!piles && c.m !== 'glass' && exposed(c, has)) harm[c.k] = 0.25;
      }
      return {
        fail, harm,
        numbers: `Water pressure p = ρ·g·h = 1000 × 9.81 × 3 = 29.4 kPa. A flooded timber block is pushed up with ${n((1000 * G * CELL ** 3) / 1000)} kN but weighs only ${n(weightKN('timber'))} kN.`,
        tip: fail.size
          ? 'At ground level timber floats and outside glass bursts. Use concrete, steel or piles down there.'
          : piles ? 'Piles stopped the water scouring the soil from under you.' : 'No piles: the water scoured your foundation edges and weakened them.',
      };
    },
  },
  {
    id: 'typhoon',
    name: 'Typhoon Cat 4 (230 km/h)',
    colour: '#b794f6',
    check(cells, dmg, stats) {
      const gust = 2 * dampFactor(cells, stats);
      const face = (y) => {
        const v = (230 / 3.6) * (Math.max((y + 0.5) * CELL, 10) / 10) ** 0.14;
        return ((0.5 * 1.2 * v * v) / 1000) * 1.3;
      };
      const res = lateral(cells, dmg, (row, y, dir) => face(y) * CELL * CELL * gust * windward(row, dir).length);
      const fail = new Set(res.fail);
      floors(cells).forEach((row, y) => row && windward(row, res.dir).forEach((c) => face(y) > cap(c, 'wind', dmg) && fail.add(c.k)));
      return {
        fail, harm: {},
        numbers: `q = ½·ρ·v² with v(z) = v₁₀·(z/10)^0.14. Face pressure at the top: ${face(stats.rows - 1).toFixed(1)} kPa (glass limit 5). Gust factor ${gust.toFixed(1)}. ${lateralText(res)}`,
        tip: res.tip.ratio > 1 ? 'The wind tipped it over. Make the base wider, add piles, or go less tall and thin.'
          : res.shear.ratio > 1 ? 'A floor sheared sideways. Put cross-braces in the lower floors.'
          : fail.size ? 'Glass high up on the outside blew in. Wind gets faster with height.'
          : 'Weight and width held against the wind.',
      };
    },
  },
  {
    id: 'quake',
    name: 'Earthquake M7.2',
    colour: '#f56565',
    check(cells, dmg, stats) {
      const T = stats.period;
      const resonance = Math.abs(T - 1) < 0.25;
      const amp = (resonance ? 2.2 : 1.4) * dampFactor(cells, stats);
      const r = floors(cells);
      const W = cells.reduce((s, c) => s + weightKN(c.m), 0);
      const V = W * 0.2 * amp;
      const moments = r.map((row, y) => (row ? row.reduce((s, c) => s + weightKN(c.m), 0) * (y + 0.5) : 0));
      const total = moments.reduce((a, b) => a + b, 0);
      // Shaking reverses too fast to apply its full tipping force.
      const res = lateral(cells, dmg, (row, y) => (V * moments[y]) / total, { anchor: 2500, tipShare: 0.5 });
      return {
        fail: res.fail, harm: {},
        numbers: `Base shear V = weight × 0.2g × amplification = ${n(W)} × 0.2 × ${amp.toFixed(2)} = ${n(V)} kN. Sway period T = ${T.toFixed(2)} s, ground shakes at about 1.0 s${resonance ? ' (RESONANCE!)' : ''}. ${lateralText(res)}`,
        tip: !res.fail.size ? 'The frame rode out the shaking.'
          : resonance ? 'Your sway period matched the ground. Change the height, brace more floors, or add a damper.'
          : res.shear.ratio > 1 ? 'A weak floor gave way. Brace low floors and keep heavy blocks low.'
          : 'Too much weight up high for that base. Widen it and put piles underneath.',
      };
    },
  },
  {
    id: 'tsunami',
    name: 'Tsunami (14 m)',
    colour: '#38b2ac',
    check(cells, dmg) {
      const F = (0.5 * 1025 * 2 * CELL * CELL * 8 * 8) / 1000;
      const debris = 500;
      const hit = (y) => (y < 4 ? (y === 3 ? F / 2 : F) + (y === 0 ? debris : 0) : 0);
      const res = lateral(cells, dmg, (row, y, dir) => (y < 4 ? windward(row, dir).length * (y === 3 ? F / 2 : F) + (y === 0 ? debris : 0) : 0));
      const fail = new Set(res.fail);
      floors(cells).forEach((row, y) => row && y < 4 && windward(row, res.dir).forEach((c) => hit(y) > cap(c, 'impact', dmg) && fail.add(c.k)));
      return {
        fail, harm: {},
        numbers: `F = ½·ρ·Cd·A·u² = ½ × 1025 × 2 × 16 × 8² ≈ ${n(F)} kN on each block facing the wave, plus ${debris} kN of floating debris at ground level. ${lateralText(res)}`,
        tip: fail.size
          ? 'The wave hits your weakest side. Face it with piles at ground level and concrete or steel up to 14 m, and keep them undamaged.'
          : 'A strong, anchored base let the wave pass.',
      };
    },
  },
];
