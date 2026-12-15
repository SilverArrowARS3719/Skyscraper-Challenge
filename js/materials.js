// Every block is a 4 m cube. Density is the average for a floor that is mostly air.
// comp/shear/impact are capacities in kN; wind is the face pressure limit in kPa.
export const CELL = 4;
export const PLOT = 12; // the building site is PLOT x PLOT blocks
export const MAX_H = 40;

export const MATERIALS = {
  concrete: { name: 'Concrete', color: '#a9abae', density: 500, comp: 5000, shear: 800, impact: 1600, wind: 20, price: 2, start: 80,
    info: 'Heavy. Strong when squashed, weak when pulled. Shrugs off heat and water.' },
  steel: { name: 'Steel beam', color: '#56789e', density: 350, comp: 9000, shear: 1500, impact: 1800, wind: 20, price: 3, start: 56,
    info: 'Strong all round, great for overhangs. Loses strength when hot.' },
  glass: { name: 'Glass curtain', color: '#9ad9f0', density: 120, comp: 500, shear: 150, impact: 100, wind: 5, price: 1, start: 48,
    info: 'Very light, so cheap height. Fragile.' },
  timber: { name: 'Timber (CLT)', color: '#c28a4c', density: 150, comp: 1500, shear: 600, impact: 500, wind: 12, price: 1, start: 40,
    info: 'Light and cheap. Chars in heat and floats in floods.' },
  brace: { name: 'Cross-brace', color: '#f2b632', density: 200, comp: 4000, shear: 4000, impact: 1800, wind: 20, price: 4, start: 16,
    info: 'Makes a floor much stiffer against sideways forces.' },
  pile: { name: 'Foundation pile', color: '#80705f', density: 900, comp: 12000, shear: 3000, impact: 4000, wind: 30, price: 3, start: 16,
    info: 'Very strong. On the ground row it anchors the tower against tipping and scour.' },
  damper: { name: 'Mass damper', color: '#d6457f', density: 1500, comp: 3000, shear: 500, impact: 500, wind: 20, price: 15, start: 0,
    info: 'Shop only. In the top 20% it cuts wind and quake sway by 40%.' },
  rconcrete: { name: 'Reinforced concrete', color: '#d3d7db', density: 550, comp: 10000, shear: 1800, impact: 3200, wind: 30, price: 5, start: 0,
    info: 'Shop only. Steel bars inside: the best all-rounder.' },
};

export const massKg = (m) => MATERIALS[m].density * CELL ** 3;
export const weightKN = (m) => (massKg(m) * 9.81) / 1000;
export const startingStock = () =>
  Object.fromEntries(Object.entries(MATERIALS).map(([id, m]) => [id, m.start]));
