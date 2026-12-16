/**
 * Furniture catalogue. Every item is an ORIGINAL parametric model built from simple primitives (no third-party
 * meshes), so it resizes cleanly and carries named material slots. Local frame: x = width, y = up, z = depth,
 * origin at the bottom centre, front facing +z.
 */
import type { Vec3 } from '../types/design';

export type Shape = 'box' | 'cyl' | 'sph';
export interface Part {
  slot: string;
  shape: Shape;
  /** centre */
  p: Vec3;
  /** box: [w, h, d]; cyl: [radiusTop, height, radiusBottom]; sph: [radius, 0, 0] */
  s: Vec3;
  /** optional rotation about y (radians) */
  ry?: number;
}

export type FurnitureCategory =
  | 'Sofas & seating'
  | 'Beds'
  | 'Storage'
  | 'Dining'
  | 'Tables'
  | 'TV & media'
  | 'Kitchen'
  | 'Washroom'
  | 'Soft furnishings'
  | 'Lamps'
  | 'Decor'
  | 'Study';

export interface CatalogItem {
  id: string;
  name: string;
  category: FurnitureCategory;
  dims: Vec3; // default [w, d, h]
  min: Vec3;
  max: Vec3;
  /** default material per slot */
  slots: Record<string, string>;
  slotLabels?: Record<string, string>;
  /** wall-mounted items sit at this height (bottom) by default */
  elevation?: number;
  /** items that can legitimately overlap others (rugs, curtains, wall art) */
  noCollide?: boolean;
  build: (w: number, d: number, h: number) => Part[];
}

const box = (slot: string, x: number, y: number, z: number, w: number, h: number, d: number, ry?: number): Part => ({ slot, shape: 'box', p: [x, y, z], s: [w, h, d], ry });
const cyl = (slot: string, x: number, y: number, z: number, r: number, h: number, r2 = r): Part => ({ slot, shape: 'cyl', p: [x, y, z], s: [r, h, r2] });
const sph = (slot: string, x: number, y: number, z: number, r: number): Part => ({ slot, shape: 'sph', p: [x, y, z], s: [r, 0, 0] });

function legs4(slot: string, w: number, d: number, h: number, t = 0.04, inset = 0.05): Part[] {
  const x = w / 2 - inset - t / 2;
  const z = d / 2 - inset - t / 2;
  return [box(slot, -x, h / 2, -z, t, h, t), box(slot, x, h / 2, -z, t, h, t), box(slot, -x, h / 2, z, t, h, t), box(slot, x, h / 2, z, t, h, t)];
}

function sofa(w: number, d: number, h: number, seats: number): Part[] {
  const legH = 0.1, baseH = 0.32, arm = 0.18, backD = 0.2;
  const parts: Part[] = [...legs4('legs', w, d, legH, 0.05, 0.06)];
  parts.push(box('fabric', 0, legH + baseH / 2, 0, w, baseH, d));
  parts.push(box('fabric', 0, legH + baseH + (h - legH - baseH) / 2, -d / 2 + backD / 2, w, h - legH - baseH, backD));
  const armH = 0.62 - legH - baseH;
  parts.push(box('fabric', -w / 2 + arm / 2, legH + baseH + armH / 2, 0, arm, armH, d));
  parts.push(box('fabric', w / 2 - arm / 2, legH + baseH + armH / 2, 0, arm, armH, d));
  const inner = w - 2 * arm;
  const cw = inner / seats;
  for (let i = 0; i < seats; i++) {
    const x = -inner / 2 + cw * (i + 0.5);
    parts.push(box('cushions', x, legH + baseH + 0.07, backD / 2, cw - 0.02, 0.14, d - backD - 0.02));
    parts.push(box('cushions', x, legH + baseH + 0.3, -d / 2 + backD + 0.08, cw - 0.04, 0.38, 0.14));
  }
  return parts;
}

function bed(w: number, d: number, h: number): Part[] {
  const baseH = 0.3, mat = 0.22, head = 0.08;
  return [
    box('frame', 0, baseH / 2, head / 2, w, baseH, d - head),
    box('bedding', 0, baseH + mat / 2, head / 2 + 0.02, w - 0.06, mat, d - head - 0.08),
    box('headboard', 0, h / 2, -d / 2 + head / 2, w, h, head),
    box('bedding', 0, baseH + mat + 0.03, d / 2 - 0.35, w - 0.04, 0.05, 0.75),
    box('pillows', -w / 4, baseH + mat + 0.07, -d / 2 + head + 0.28, w / 2 - 0.12, 0.14, 0.42),
    box('pillows', w / 4, baseH + mat + 0.07, -d / 2 + head + 0.28, w / 2 - 0.12, 0.14, 0.42),
  ];
}

function cabinetDoors(w: number, d: number, h: number, doors: number, plinth = 0.08): Part[] {
  const parts: Part[] = [box('carcass', 0, plinth + (h - plinth) / 2, -0.01, w, h - plinth, d - 0.02), box('carcass', 0, plinth / 2, 0, w - 0.04, plinth, d - 0.06)];
  const dw = w / doors;
  for (let i = 0; i < doors; i++) {
    const x = -w / 2 + dw * (i + 0.5);
    parts.push(box('shutters', x, plinth + (h - plinth) / 2, d / 2 - 0.01, dw - 0.006, h - plinth - 0.006, 0.02));
    const hx = x + (i % 2 === 0 ? dw / 2 - 0.06 : -dw / 2 + 0.06);
    parts.push(box('handles', hx, plinth + Math.min(1.0, (h - plinth) / 2), d / 2 + 0.012, 0.015, Math.min(0.3, h * 0.25), 0.02));
  }
  return parts;
}

function chair(w: number, d: number, h: number): Part[] {
  const seatH = 0.45;
  return [
    ...legs4('frame', w, d, seatH - 0.03, 0.035, 0.03),
    box('seat', 0, seatH - 0.015, 0.01, w, 0.05, d - 0.02),
    box('frame', 0, seatH + (h - seatH) / 2, -d / 2 + 0.02, w - 0.02, h - seatH, 0.035),
  ];
}

function table(w: number, d: number, h: number, round = false): Part[] {
  const top = 0.035;
  if (round) return [cyl('top', 0, h - top / 2, 0, w / 2, top), cyl('legs', 0, (h - top) / 2, 0, 0.035, h - top), cyl('legs', 0, 0.015, 0, w / 4, 0.03)];
  return [box('top', 0, h - top / 2, 0, w, top, d), ...legs4('legs', w, d, h - top, 0.05, 0.06)];
}

function diningSet(w: number, d: number, h: number, seatsPerSide: number): Part[] {
  const tw = w - 0.2, td = Math.max(0.6, d - 1.0);
  const parts = table(tw, td, h).map((p) => ({ ...p }));
  const cw = 0.45, cd = 0.48;
  const chairAt = (x: number, z: number, ry: number) => chair(cw, cd, 0.9).map((p) => {
    const c = Math.cos(ry), s = Math.sin(ry);
    const [px, py, pz] = p.p;
    return { ...p, slot: p.slot === 'seat' ? 'chair_seat' : 'chair_frame', p: [x + px * c + pz * s, py, z - px * s + pz * c] as Vec3, ry: ry };
  });
  for (let i = 0; i < seatsPerSide; i++) {
    const x = -tw / 2 + (tw / seatsPerSide) * (i + 0.5);
    parts.push(...chairAt(x, td / 2 + 0.12, Math.PI), ...chairAt(x, -td / 2 - 0.12, 0));
  }
  return parts;
}

function curtain(w: number, d: number, h: number): Part[] {
  const parts: Part[] = [box('rod', 0, h - 0.03, 0, w + 0.12, 0.025, 0.025)];
  const pleats = Math.max(4, Math.round(w / 0.12));
  const pw = w / pleats;
  for (let i = 0; i < pleats; i++) {
    const x = -w / 2 + pw * (i + 0.5);
    parts.push(box('fabric', x, (h - 0.06) / 2, (i % 2 ? 1 : -1) * (d / 4), pw * 1.05, h - 0.06, 0.02));
  }
  return parts;
}

export const CATALOG: CatalogItem[] = [
  { id: 'sofa_3', name: '3-seater sofa', category: 'Sofas & seating', dims: [2.1, 0.9, 0.82], min: [1.6, 0.8, 0.7], max: [2.6, 1.1, 0.95],
    slots: { fabric: 'fabric_linen', cushions: 'fabric_linen', legs: 'wood_walnut' }, build: (w, d, h) => sofa(w, d, h, 3) },
  { id: 'sofa_2', name: '2-seater sofa', category: 'Sofas & seating', dims: [1.6, 0.88, 0.82], min: [1.3, 0.8, 0.7], max: [1.9, 1.1, 0.95],
    slots: { fabric: 'fabric_charcoal', cushions: 'fabric_charcoal', legs: 'wood_walnut' }, build: (w, d, h) => sofa(w, d, h, 2) },
  { id: 'sofa_l', name: 'L-shaped sectional', category: 'Sofas & seating', dims: [2.7, 1.65, 0.82], min: [2.2, 1.4, 0.7], max: [3.4, 2.2, 0.95],
    slots: { fabric: 'fabric_linen', cushions: 'fabric_linen', legs: 'wood_walnut' },
    build: (w, d, h) => [...sofa(w, 0.92, h, 3).map((p) => ({ ...p, p: [p.p[0], p.p[1], p.p[2] - d / 2 + 0.46] as Vec3 })),
      box('fabric', w / 2 - 0.45, 0.1 + 0.16, 0.46, 0.9, 0.32, d - 0.92), box('cushions', w / 2 - 0.45, 0.49, 0.46, 0.86, 0.14, d - 0.94),
      ...legs4('legs', 0.9, d - 0.92, 0.1, 0.05, 0.06).map((p) => ({ ...p, p: [p.p[0] + w / 2 - 0.45, p.p[1], p.p[2] + 0.46] as Vec3 }))] },
  { id: 'armchair', name: 'Armchair', category: 'Sofas & seating', dims: [0.85, 0.85, 0.8], min: [0.7, 0.7, 0.7], max: [1.0, 1.0, 0.95],
    slots: { fabric: 'fabric_mustard', cushions: 'fabric_mustard', legs: 'wood_walnut' }, build: (w, d, h) => sofa(w, d, h, 1) },
  { id: 'bed_king', name: 'King bed (1.8 m)', category: 'Beds', dims: [1.95, 2.15, 1.1], min: [1.85, 2.05, 0.8], max: [2.2, 2.3, 1.4],
    slots: { frame: 'wood_walnut', headboard: 'fabric_charcoal', bedding: 'fabric_linen', pillows: 'curtain_sheer' }, build: bed },
  { id: 'bed_queen', name: 'Queen bed (1.5 m)', category: 'Beds', dims: [1.65, 2.1, 1.05], min: [1.55, 2.0, 0.8], max: [1.8, 2.25, 1.4],
    slots: { frame: 'wood_oak', headboard: 'fabric_navy', bedding: 'fabric_linen', pillows: 'curtain_sheer' }, build: bed },
  { id: 'bed_single', name: 'Single bed', category: 'Beds', dims: [1.0, 2.05, 0.95], min: [0.9, 1.9, 0.7], max: [1.2, 2.2, 1.2],
    slots: { frame: 'wood_oak', headboard: 'fabric_emerald', bedding: 'fabric_linen', pillows: 'curtain_sheer' }, build: bed },
  { id: 'sofa_bed', name: 'Sofa-cum-bed', category: 'Beds', dims: [1.9, 0.9, 0.8], min: [1.6, 0.8, 0.7], max: [2.1, 1.0, 0.9],
    slots: { fabric: 'fabric_rust', cushions: 'fabric_rust', legs: 'metal_black' }, build: (w, d, h) => sofa(w, d, h, 2) },
  { id: 'wardrobe_2', name: 'Wardrobe - 2 door', category: 'Storage', dims: [1.2, 0.6, 2.1], min: [0.9, 0.5, 1.8], max: [1.5, 0.65, 2.7],
    slots: { carcass: 'cab_white_matt', shutters: 'wood_oak', handles: 'metal_black' }, build: (w, d, h) => cabinetDoors(w, d, h, 2) },
  { id: 'wardrobe_3', name: 'Wardrobe - 3 door', category: 'Storage', dims: [1.8, 0.6, 2.1], min: [1.35, 0.5, 1.8], max: [2.4, 0.65, 2.7],
    slots: { carcass: 'cab_white_matt', shutters: 'cab_beige', handles: 'metal_brass' }, build: (w, d, h) => cabinetDoors(w, d, h, 3) },
  { id: 'chest_drawers', name: 'Chest of drawers', category: 'Storage', dims: [0.9, 0.45, 0.85], min: [0.4, 0.35, 0.45], max: [1.4, 0.55, 1.2],
    slots: { carcass: 'wood_teak', shutters: 'wood_teak', handles: 'metal_brass' },
    build: (w, d, h) => [box('carcass', 0, h / 2, 0, w, h, d - 0.02), ...[0, 1, 2].flatMap((i) => [
      box('shutters', 0, 0.06 + ((h - 0.08) / 3) * (i + 0.5), d / 2 - 0.01, w - 0.02, (h - 0.08) / 3 - 0.01, 0.02),
      box('handles', 0, 0.06 + ((h - 0.08) / 3) * (i + 0.5), d / 2 + 0.01, 0.16, 0.015, 0.02)])] },
  { id: 'bookshelf', name: 'Bookshelf', category: 'Storage', dims: [0.9, 0.35, 1.8], min: [0.6, 0.25, 1.0], max: [1.8, 0.45, 2.4],
    slots: { carcass: 'wood_oak' },
    build: (w, d, h) => [box('carcass', -w / 2 + 0.01, h / 2, 0, 0.02, h, d), box('carcass', w / 2 - 0.01, h / 2, 0, 0.02, h, d),
      box('carcass', 0, h / 2, -d / 2 + 0.005, w, h, 0.01), ...[0, 1, 2, 3, 4].map((i) => box('carcass', 0, 0.01 + i * ((h - 0.02) / 4), 0, w - 0.02, 0.02, d))] },
  { id: 'wall_shelf', name: 'Floating wall shelf', category: 'Storage', dims: [1.0, 0.25, 0.04], min: [0.4, 0.15, 0.025], max: [2.4, 0.35, 0.06],
    slots: { carcass: 'wood_walnut' }, elevation: 1.4, build: (w, d, h) => [box('carcass', 0, h / 2, 0, w, h, d)] },
  { id: 'dining_set_6', name: 'Dining set - 6 seater', category: 'Dining', dims: [2.0, 1.9, 0.75], min: [1.7, 1.6, 0.72], max: [2.6, 2.2, 0.78],
    slots: { top: 'wood_teak', legs: 'wood_teak', chair_frame: 'wood_teak', chair_seat: 'fabric_linen' }, build: (w, d, h) => diningSet(w, d, h, 3) },
  { id: 'dining_set_4', name: 'Dining set - 4 seater', category: 'Dining', dims: [1.4, 1.8, 0.75], min: [1.2, 1.6, 0.72], max: [1.6, 2.0, 0.78],
    slots: { top: 'wood_oak', legs: 'wood_oak', chair_frame: 'wood_oak', chair_seat: 'fabric_charcoal' }, build: (w, d, h) => diningSet(w, d, h, 2) },
  { id: 'dining_table', name: 'Dining table', category: 'Dining', dims: [1.8, 0.9, 0.75], min: [1.0, 0.75, 0.72], max: [2.6, 1.1, 0.78],
    slots: { top: 'marble_white', legs: 'metal_black' }, build: (w, d, h) => table(w, d, h) },
  { id: 'dining_chair', name: 'Dining chair', category: 'Dining', dims: [0.45, 0.5, 0.9], min: [0.4, 0.45, 0.8], max: [0.55, 0.6, 1.0],
    slots: { frame: 'wood_teak', seat: 'fabric_linen' }, build: chair },
  { id: 'coffee_table', name: 'Coffee table', category: 'Tables', dims: [1.1, 0.6, 0.42], min: [0.6, 0.45, 0.3], max: [1.5, 1.0, 0.5],
    slots: { top: 'wood_walnut', legs: 'metal_black' }, build: (w, d, h) => table(w, d, h) },
  { id: 'coffee_round', name: 'Round coffee table', category: 'Tables', dims: [0.8, 0.8, 0.4], min: [0.5, 0.5, 0.3], max: [1.2, 1.2, 0.5],
    slots: { top: 'marble_white', legs: 'metal_brass' }, build: (w, _d, h) => table(w, w, h, true) },
  { id: 'side_table', name: 'Side table', category: 'Tables', dims: [0.45, 0.45, 0.55], min: [0.35, 0.35, 0.45], max: [0.6, 0.6, 0.7],
    slots: { top: 'wood_oak', legs: 'metal_black' }, build: (w, _d, h) => table(w, w, h, true) },
  { id: 'tv_unit', name: 'TV unit', category: 'TV & media', dims: [1.8, 0.4, 0.45], min: [1.2, 0.3, 0.3], max: [2.7, 0.5, 0.6],
    slots: { carcass: 'cab_graphite', shutters: 'wood_walnut', handles: 'metal_black' }, build: (w, d, h) => cabinetDoors(w, d, h, 3, 0.05) },
  { id: 'tv_55', name: 'TV 55" (wall-mounted)', category: 'TV & media', dims: [1.23, 0.05, 0.71], min: [0.9, 0.04, 0.5], max: [1.65, 0.06, 0.95],
    slots: { body: 'metal_black' }, elevation: 0.9, noCollide: true,
    build: (w, d, h) => [box('body', 0, h / 2, 0, w, h, d), box('screen', 0, h / 2, d / 2 + 0.001, w - 0.02, h - 0.02, 0.002)] },
  { id: 'kitchen_base', name: 'Kitchen base cabinet', category: 'Kitchen', dims: [0.6, 0.6, 0.85], min: [0.3, 0.55, 0.8], max: [1.2, 0.75, 0.9],
    slots: { carcass: 'cab_white_matt', shutters: 'cab_sage', handles: 'metal_steel', counter: 'granite_black' },
    build: (w, d, h) => [...cabinetDoors(w, d - 0.02, h - 0.04, w > 0.7 ? 2 : 1, 0.1), box('counter', 0, h - 0.02, 0.01, w, 0.04, d)] },
  { id: 'kitchen_wall', name: 'Kitchen wall cabinet', category: 'Kitchen', dims: [0.6, 0.35, 0.7], min: [0.3, 0.3, 0.5], max: [1.2, 0.4, 0.9],
    slots: { carcass: 'cab_white_matt', shutters: 'cab_sage', handles: 'metal_steel' }, elevation: 1.45, build: (w, d, h) => cabinetDoors(w, d, h, w > 0.7 ? 2 : 1, 0) },
  { id: 'kitchen_tall', name: 'Kitchen tall unit', category: 'Kitchen', dims: [0.6, 0.6, 2.1], min: [0.45, 0.55, 1.8], max: [0.9, 0.65, 2.4],
    slots: { carcass: 'cab_white_matt', shutters: 'cab_sage', handles: 'metal_steel' }, build: (w, d, h) => cabinetDoors(w, d, h, 1, 0.1) },
  { id: 'fridge', name: 'Refrigerator', category: 'Kitchen', dims: [0.7, 0.7, 1.8], min: [0.55, 0.6, 1.4], max: [0.95, 0.8, 1.9],
    slots: { body: 'metal_steel', handles: 'metal_black' },
    build: (w, d, h) => [box('body', 0, h / 2, 0, w, h, d), box('handles', w / 2 - 0.08, h * 0.62, d / 2 + 0.02, 0.02, 0.4, 0.03), box('handles', w / 2 - 0.08, h * 0.25, d / 2 + 0.02, 0.02, 0.3, 0.03)] },
  { id: 'curtain', name: 'Curtain (pair)', category: 'Soft furnishings', dims: [1.8, 0.12, 2.6], min: [0.6, 0.08, 1.2], max: [4.5, 0.2, 2.8],
    slots: { fabric: 'curtain_linen', rod: 'metal_black' }, noCollide: true, build: curtain },
  { id: 'rug_rect', name: 'Rug - rectangular', category: 'Soft furnishings', dims: [2.0, 1.4, 0.012], min: [0.8, 0.6, 0.008], max: [4.0, 3.0, 0.02],
    slots: { fabric: 'fabric_rust' }, noCollide: true, build: (w, d, h) => [box('fabric', 0, h / 2, 0, w, h, d)] },
  { id: 'rug_round', name: 'Rug - round', category: 'Soft furnishings', dims: [1.6, 1.6, 0.012], min: [0.8, 0.8, 0.008], max: [3.0, 3.0, 0.02],
    slots: { fabric: 'fabric_linen' }, noCollide: true, build: (w, _d, h) => [cyl('fabric', 0, h / 2, 0, w / 2, h)] },
  { id: 'floor_lamp', name: 'Floor lamp', category: 'Lamps', dims: [0.4, 0.4, 1.6], min: [0.3, 0.3, 1.2], max: [0.55, 0.55, 1.9],
    slots: { metal: 'metal_brass', shade: 'curtain_linen' },
    build: (w, _d, h) => [cyl('metal', 0, 0.015, 0, w * 0.6 / 2, 0.03), cyl('metal', 0, h / 2, 0, 0.012, h - 0.25), cyl('shade', 0, h - 0.15, 0, w * 0.35, 0.3, w / 2)] },
  { id: 'table_lamp', name: 'Table lamp', category: 'Lamps', dims: [0.3, 0.3, 0.55], min: [0.2, 0.2, 0.35], max: [0.45, 0.45, 0.75],
    slots: { metal: 'ceramic_white', shade: 'curtain_linen' }, elevation: 0,
    build: (w, _d, h) => [sph('metal', 0, h * 0.28, 0, w * 0.32), cyl('shade', 0, h - 0.11, 0, w * 0.32, 0.22, w / 2)] },
  { id: 'plant', name: 'Indoor plant', category: 'Decor', dims: [0.5, 0.5, 1.2], min: [0.3, 0.3, 0.4], max: [0.9, 0.9, 2.0],
    slots: { pot: 'ceramic_white', leaves: 'plant_green' },
    build: (w, _d, h) => [cyl('pot', 0, 0.17, 0, w * 0.32, 0.34, w * 0.25), sph('leaves', 0, h * 0.62, 0, w * 0.5), sph('leaves', w * 0.15, h * 0.82, 0.05, w * 0.35), sph('leaves', -w * 0.12, h * 0.45, -0.05, w * 0.32)] },
  { id: 'vase', name: 'Vase', category: 'Decor', dims: [0.2, 0.2, 0.4], min: [0.1, 0.1, 0.2], max: [0.4, 0.4, 0.8],
    slots: { body: 'ceramic_white' }, build: (w, _d, h) => [cyl('body', 0, h / 2, 0, w * 0.3, h, w / 2)] },
  { id: 'wall_art', name: 'Framed wall art', category: 'Decor', dims: [0.9, 0.04, 0.6], min: [0.3, 0.02, 0.3], max: [2.0, 0.06, 1.5],
    slots: { frame: 'wood_walnut', art: 'fabric_emerald' }, elevation: 1.3, noCollide: true,
    build: (w, d, h) => [box('frame', 0, h / 2, 0, w, h, d), box('art', 0, h / 2, d / 2 + 0.001, w - 0.08, h - 0.08, 0.002)] },
  { id: 'mirror', name: 'Wall mirror', category: 'Decor', dims: [0.6, 0.03, 1.2], min: [0.3, 0.02, 0.4], max: [1.2, 0.05, 2.0],
    slots: { frame: 'metal_brass', glass: 'metal_steel' }, elevation: 0.6, noCollide: true,
    build: (w, d, h) => [box('frame', 0, h / 2, 0, w, h, d), box('glass', 0, h / 2, d / 2 + 0.001, w - 0.05, h - 0.05, 0.002)] },
  { id: 'study_desk', name: 'Study desk', category: 'Study', dims: [1.2, 0.6, 0.75], min: [0.8, 0.45, 0.7], max: [1.8, 0.75, 0.78],
    slots: { top: 'wood_oak', legs: 'metal_black' }, build: (w, d, h) => table(w, d, h) },
  { id: 'office_chair', name: 'Study chair', category: 'Study', dims: [0.6, 0.6, 0.95], min: [0.5, 0.5, 0.85], max: [0.7, 0.7, 1.15],
    slots: { frame: 'metal_black', seat: 'fabric_charcoal' },
    build: (w, d, h) => [cyl('frame', 0, 0.03, 0, w / 2, 0.04), cyl('frame', 0, 0.25, 0, 0.025, 0.4), box('seat', 0, 0.48, 0, w * 0.8, 0.07, d * 0.8),
      box('seat', 0, 0.5 + (h - 0.5) / 2, -d * 0.36, w * 0.75, h - 0.52, 0.06)] },
  { id: 'balcony_set', name: 'Balcony lounge set', category: 'Sofas & seating', dims: [1.45, 1.15, 0.8], min: [1.2, 0.9, 0.7], max: [1.9, 1.5, 0.9],
    slots: { frame: 'metal_black', seat: 'fabric_emerald', top: 'wood_teak', legs: 'metal_black' },
    build: (w, d) => [...chair(0.55, 0.55, 0.8).map((p) => ({ ...p, p: [p.p[0] - w / 2 + 0.28, p.p[1], p.p[2] - d / 2 + 0.3] as Vec3 })),
      ...chair(0.55, 0.55, 0.8).map((p) => ({ ...p, p: [p.p[0] + w / 2 - 0.28, p.p[1], p.p[2] - d / 2 + 0.3] as Vec3 })),
      ...table(0.5, 0.5, 0.45, true).map((p) => ({ ...p, p: [p.p[0], p.p[1], p.p[2] + d / 2 - 0.3] as Vec3 }))] },
  { id: 'dressing_unit', name: 'Dressing unit with mirror', category: 'Storage', dims: [0.9, 0.45, 1.8], min: [0.6, 0.35, 1.5], max: [1.4, 0.55, 2.1],
    slots: { carcass: 'wood_teak', shutters: 'wood_teak', handles: 'metal_brass', glass: 'metal_steel' },
    build: (w, d, h) => [...cabinetDoors(w, d, 0.75, 2), box('carcass', 0, (h + 0.75) / 2, -d / 2 + 0.015, w, h - 0.75, 0.03),
      box('glass', 0, (h + 0.75) / 2, -d / 2 + 0.032, w - 0.08, h - 0.83, 0.004)] },
  { id: 'appliance', name: 'Dishwasher / washing machine', category: 'Kitchen', dims: [0.6, 0.6, 0.85], min: [0.45, 0.5, 0.8], max: [0.8, 0.75, 1.0],
    slots: { body: 'metal_steel', panel: 'metal_black', handles: 'metal_black' },
    build: (w, d, h) => [box('body', 0, h / 2, -0.01, w, h, d - 0.02), box('panel', 0, h - 0.07, d / 2 - 0.01, w - 0.02, 0.1, 0.02),
      box('body', 0, (h - 0.14) / 2 + 0.02, d / 2 - 0.01, w - 0.02, h - 0.2, 0.02), box('handles', 0, h - 0.17, d / 2 + 0.015, w * 0.6, 0.02, 0.02)] },
  { id: 'hob', name: 'Cooking hob (on counter)', category: 'Kitchen', dims: [0.6, 0.55, 0.06], min: [0.5, 0.4, 0.04], max: [0.9, 0.6, 0.1],
    slots: { body: 'metal_black', burners: 'metal_steel' }, elevation: 0.85,
    build: (w, d, h) => [box('body', 0, h * 0.3, 0, w, h * 0.6, d), ...[-1, 1].flatMap((x) => [-1, 1].map((z) => cyl('burners', x * w * 0.24, h * 0.8, z * d * 0.2 - 0.04, 0.07, h * 0.4))),
      ...[-1.5, -0.5, 0.5, 1.5].map((k) => cyl('burners', k * 0.08, h * 0.75, d / 2 - 0.05, 0.015, h * 0.3))] },
  { id: 'sink', name: 'Kitchen sink (on counter)', category: 'Kitchen', dims: [0.6, 0.45, 0.28], min: [0.45, 0.35, 0.2], max: [0.9, 0.55, 0.4],
    slots: { body: 'metal_steel', bowl: 'cab_graphite' }, elevation: 0.85,
    build: (w, d, h) => [box('body', 0, 0.006, 0, w, 0.012, d), box('bowl', 0, 0.0135, 0.03, w - 0.12, 0.003, d - 0.14),
      cyl('body', 0, h / 2, -d / 2 + 0.04, 0.012, h), box('body', 0, h - 0.01, -d / 2 + 0.12, 0.02, 0.02, 0.18)] },
  { id: 'wc', name: 'WC (wall-hung)', category: 'Washroom', dims: [0.4, 0.6, 0.42], min: [0.35, 0.48, 0.38], max: [0.55, 0.82, 0.5],
    slots: { body: 'ceramic_white', plate: 'metal_steel' },
    build: (w, d, h) => { const r = Math.min(w, d) * 0.42; return [
      box('body', 0, h * 0.62, -d / 2 + (d - r) / 2, r * 1.9, h * 0.6, d - r), cyl('body', 0, h * 0.62, d / 2 - r, r * 0.95, h * 0.6, r * 0.7),
      box('body', 0, h * 0.95, -d / 2 + (d - r) / 2, r * 2, h * 0.08, d - r), cyl('body', 0, h * 0.95, d / 2 - r, r, h * 0.08),
      box('plate', 0, 1.0, -d / 2 + 0.01, 0.22, 0.15, 0.015)]; } },
  { id: 'squat_pan', name: 'Squat toilet', category: 'Washroom', dims: [0.44, 0.63, 0.03], min: [0.4, 0.5, 0.02], max: [0.55, 0.75, 0.2],
    slots: { body: 'ceramic_white', bowl: 'cab_graphite' },
    build: (w, d, h) => [box('body', 0, h / 2, 0, w, h, d), box('bowl', 0, h + 0.001, 0, w * 0.35, 0.002, d * 0.6), cyl('bowl', 0, h + 0.001, -d * 0.28, w * 0.2, 0.002)] },
  { id: 'wash_basin', name: 'Washbasin with cabinet', category: 'Washroom', dims: [0.55, 0.48, 0.85], min: [0.4, 0.35, 0.78], max: [0.9, 0.6, 0.95],
    slots: { carcass: 'cab_white_matt', shutters: 'wood_oak', handles: 'metal_steel', body: 'ceramic_white', bowl: 'counter_quartz_grey' },
    build: (w, d, h) => [...cabinetDoors(w, d - 0.02, h - 0.12, 2, 0.1), box('body', 0, h - 0.06, 0, w, 0.12, d), cyl('bowl', 0, h + 0.001, 0.02, Math.min(w, d) * 0.36, 0.002),
      cyl('handles', 0, h + 0.07, -d / 2 + 0.05, 0.013, 0.14), box('handles', 0, h + 0.14, -d / 2 + 0.1, 0.02, 0.018, 0.12)] },
  { id: 'wash_basin_top', name: 'Countertop washbasin', category: 'Washroom', dims: [0.5, 0.42, 0.14], min: [0.35, 0.3, 0.1], max: [0.65, 0.55, 0.2],
    slots: { body: 'ceramic_white', bowl: 'counter_quartz_grey', handles: 'metal_steel' }, elevation: 0.82,
    build: (w, d, h) => { const r = Math.min(w, d) * 0.44; return [cyl('body', 0, h / 2, 0.03, r, h, r * 0.75), cyl('bowl', 0, h + 0.001, 0.03, r * 0.86, 0.002),
      cyl('handles', 0, h * 0.9, -d / 2 + 0.03, 0.012, h * 1.8), box('handles', 0, h * 1.8, -d / 2 + 0.08, 0.02, 0.018, 0.12)]; } },
  { id: 'shower', name: 'Shower set (wall)', category: 'Washroom', dims: [0.3, 0.4, 2.1], min: [0.2, 0.25, 1.9], max: [0.45, 0.5, 2.3],
    slots: { metal: 'metal_steel' }, noCollide: true,
    build: (w, d, h) => [cyl('metal', 0, (h + 1) / 2, -d / 2 + 0.03, 0.012, h - 1), box('metal', 0, h - 0.01, -0.02, 0.02, 0.02, d - 0.08),
      cyl('metal', 0, h - 0.03, d / 2 - 0.1, w * 0.35, 0.02), box('metal', 0, 1.0, -d / 2 + 0.03, 0.2, 0.05, 0.05)] },
  { id: 'tulsi', name: 'Tulsi vrindavan (platform and planter)', category: 'Decor', dims: [2.0, 1.15, 1.2], min: [0.6, 0.5, 0.8], max: [2.6, 1.4, 1.5],
    slots: { platform: 'marble_grey', planter: 'marble_white', leaves: 'plant_green' },
    build: (w, d, h) => { const z = d / 2 - 0.23; return [box('platform', 0, 0.075, -0.125, w, 0.15, d - 0.25), box('planter', 0, 0.33, z, 0.4, 0.66, 0.4),
      box('planter', 0, 0.03, z, 0.46, 0.06, 0.46), box('planter', 0, 0.69, z, 0.46, 0.06, 0.46), sph('leaves', 0, h - 0.24, z, 0.2), sph('leaves', 0.07, h - 0.12, z + 0.03, 0.12)]; } },
];

export const CATALOG_BY_ID: Record<string, CatalogItem> = Object.fromEntries(CATALOG.map((c) => [c.id, c]));
export const CATEGORIES = [...new Set(CATALOG.map((c) => c.category))];

/** Map CAD furniture-layout items (from plan extras) to catalogue items. */
export const CAD_ITEM_MAP: Record<string, string> = {
  bed_king: 'bed_king',
  bed_queen: 'bed_queen',
  sofa_bed: 'sofa_bed',
  sofa_set_l: 'sofa_l',
  dining_set_6: 'dining_set_6',
  study_desk: 'office_chair',
  lounge_set: 'balcony_set',
};
