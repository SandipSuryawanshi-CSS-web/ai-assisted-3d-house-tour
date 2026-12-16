/**
 * Material library. Textured entries use CC0 maps from Poly Haven / ambientCG (see docs/ASSET_LICENSES.md);
 * tinted variants reuse those maps with a colour multiplier, which is noted in the description.
 * `repeat` is the real-world size of one texture tile in metres (UVs in the GLB are 1 unit = 1 m).
 */
export type MaterialCategory =
  | 'paint'
  | 'flooring'
  | 'tile'
  | 'marble'
  | 'granite'
  | 'wood'
  | 'countertop'
  | 'cabinet'
  | 'fabric'
  | 'curtain'
  | 'metal'
  | 'glass';

export interface MaterialDef {
  id: string;
  name: string;
  category: MaterialCategory;
  color: string;
  roughness: number;
  metalness?: number;
  /** image maps (CC0), or 'tile_grid' = procedural tile with grout lines generated in code */
  texture?: 'wood_floor' | 'marble_01' | 'floor_tiles_06' | 'fabric_087' | 'tile_grid';
  /** metres per texture tile */
  repeat?: number;
  opacity?: number;
  note?: string;
}

const tex = (t: Exclude<NonNullable<MaterialDef['texture']>, 'tile_grid'>) => ({
  diff: `/textures/${t}_diff.jpg`,
  nor: `/textures/${t}_nor.jpg`,
  rough: `/textures/${t}_rough.jpg`,
  preview: `/previews/${t}.jpg`,
});
export const textureUrls = tex;

const paint = (id: string, name: string, color: string): MaterialDef => ({ id: `paint_${id}`, name, category: 'paint', color, roughness: 0.92 });

export const MATERIALS: MaterialDef[] = [
  // wall paints (matt emulsion look)
  paint('ivory', 'Ivory White', '#F2EDE3'),
  paint('linen', 'Linen', '#E9E0D0'),
  paint('warm_grey', 'Warm Grey', '#CFC8BE'),
  paint('greige', 'Greige', '#BDB3A3'),
  paint('sage', 'Sage Green', '#B7C2A8'),
  paint('olive', 'Olive', '#8C8B66'),
  paint('powder_blue', 'Powder Blue', '#BFD0DC'),
  paint('teal', 'Deep Teal', '#3E6B6B'),
  paint('terracotta', 'Terracotta', '#C7775A'),
  paint('blush', 'Blush Pink', '#E6C3B9'),
  paint('mustard', 'Mustard', '#D3A64B'),
  paint('charcoal', 'Charcoal', '#4A4A4A'),
  // floors
  { id: 'floor_vitrified_cream', name: 'Vitrified Tile - Cream', category: 'tile', color: '#EAE1D2', roughness: 0.3, texture: 'tile_grid', repeat: 0.8, note: '800 mm tiles' },
  { id: 'floor_vitrified_grey', name: 'Vitrified Tile - Grey', category: 'tile', color: '#BDBAB5', roughness: 0.3, texture: 'tile_grid', repeat: 0.8, note: '800 mm tiles' },
  { id: 'floor_vitrified_large', name: 'Vitrified Slab - Ivory 1200', category: 'tile', color: '#F1EBE0', roughness: 0.22, texture: 'tile_grid', repeat: 1.2, note: '1200 mm slabs' },
  { id: 'floor_ceramic_white', name: 'Ceramic Tile - White', category: 'tile', color: '#F4F4F2', roughness: 0.3, texture: 'tile_grid', repeat: 0.3, note: '300 mm tiles' },
  { id: 'floor_anti_skid', name: 'Anti-skid Tile - Slate', category: 'tile', color: '#9A9B97', roughness: 0.85, texture: 'tile_grid', repeat: 0.3, note: '300 mm, for wet areas' },
  { id: 'floor_checker_stone', name: 'Checkered Stone Tile', category: 'tile', color: '#FFFFFF', roughness: 0.5, texture: 'floor_tiles_06', repeat: 1.2, note: 'CC0 scan' },
  { id: 'marble_white', name: 'Italian Marble - White', category: 'marble', color: '#FFFFFF', roughness: 0.15, texture: 'marble_01', repeat: 1.6 },
  { id: 'marble_beige', name: 'Marble - Beige', category: 'marble', color: '#E8D6BC', roughness: 0.18, texture: 'marble_01', repeat: 1.6, note: 'tinted' },
  { id: 'marble_grey', name: 'Marble - Grey', category: 'marble', color: '#A9A9AE', roughness: 0.18, texture: 'marble_01', repeat: 1.6, note: 'tinted' },
  { id: 'wood_floor_natural', name: 'Wood Flooring - Natural Oak', category: 'flooring', color: '#FFFFFF', roughness: 0.55, texture: 'wood_floor', repeat: 2.0 },
  { id: 'wood_floor_walnut', name: 'Wood Flooring - Walnut', category: 'flooring', color: '#8A6448', roughness: 0.5, texture: 'wood_floor', repeat: 2.0, note: 'tinted' },
  { id: 'wood_floor_ash', name: 'Wood Flooring - Ash', category: 'flooring', color: '#E8E1D6', roughness: 0.55, texture: 'wood_floor', repeat: 2.0, note: 'tinted' },
  // stone / countertops
  { id: 'granite_black', name: 'Granite - Absolute Black', category: 'granite', color: '#2A2A2C', roughness: 0.2, texture: 'marble_01', repeat: 0.8, note: 'marble map tinted dark (approximation)' },
  { id: 'granite_tan', name: 'Granite - Tan Brown', category: 'granite', color: '#6E5444', roughness: 0.22, texture: 'marble_01', repeat: 0.8, note: 'marble map tinted (approximation)' },
  { id: 'counter_quartz_white', name: 'Quartz - Snow White', category: 'countertop', color: '#F3F2EE', roughness: 0.2 },
  { id: 'counter_quartz_grey', name: 'Quartz - Concrete Grey', category: 'countertop', color: '#9C9A96', roughness: 0.3 },
  // wood & cabinets
  { id: 'wood_oak', name: 'Oak Veneer', category: 'wood', color: '#D8B98F', roughness: 0.55, texture: 'wood_floor', repeat: 1.2, note: 'tinted' },
  { id: 'wood_teak', name: 'Teak', category: 'wood', color: '#A0703F', roughness: 0.5, texture: 'wood_floor', repeat: 1.2, note: 'tinted' },
  { id: 'wood_walnut', name: 'Walnut', category: 'wood', color: '#6A4A35', roughness: 0.5, texture: 'wood_floor', repeat: 1.2, note: 'tinted' },
  { id: 'cab_white_gloss', name: 'Laminate - White Gloss', category: 'cabinet', color: '#F5F5F3', roughness: 0.15 },
  { id: 'cab_white_matt', name: 'Laminate - White Matt', category: 'cabinet', color: '#EDEBE6', roughness: 0.7 },
  { id: 'cab_sage', name: 'Laminate - Sage', category: 'cabinet', color: '#9DAA92', roughness: 0.6 },
  { id: 'cab_navy', name: 'Laminate - Navy', category: 'cabinet', color: '#2F3E55', roughness: 0.55 },
  { id: 'cab_graphite', name: 'Laminate - Graphite', category: 'cabinet', color: '#3B3C3E', roughness: 0.5 },
  { id: 'cab_beige', name: 'Laminate - Beige', category: 'cabinet', color: '#D6C7AE', roughness: 0.6 },
  // fabrics
  { id: 'fabric_linen', name: 'Linen Weave', category: 'fabric', color: '#D9D0C1', roughness: 0.95, texture: 'fabric_087', repeat: 0.35 },
  { id: 'fabric_charcoal', name: 'Charcoal Weave', category: 'fabric', color: '#55575B', roughness: 0.95, texture: 'fabric_087', repeat: 0.35, note: 'tinted' },
  { id: 'fabric_navy', name: 'Navy Weave', category: 'fabric', color: '#34466B', roughness: 0.95, texture: 'fabric_087', repeat: 0.35, note: 'tinted' },
  { id: 'fabric_emerald', name: 'Emerald Velvet', category: 'fabric', color: '#2F6B55', roughness: 0.7, texture: 'fabric_087', repeat: 0.35, note: 'tinted' },
  { id: 'fabric_mustard', name: 'Mustard Velvet', category: 'fabric', color: '#C9973A', roughness: 0.7, texture: 'fabric_087', repeat: 0.35, note: 'tinted' },
  { id: 'fabric_rust', name: 'Rust Weave', category: 'fabric', color: '#A65A3A', roughness: 0.95, texture: 'fabric_087', repeat: 0.35, note: 'tinted' },
  { id: 'leather_tan', name: 'Leather - Tan', category: 'fabric', color: '#9A6236', roughness: 0.45 },
  { id: 'curtain_sheer', name: 'Sheer - White', category: 'curtain', color: '#FAFAF7', roughness: 0.9, opacity: 0.55 },
  { id: 'curtain_linen', name: 'Linen Drape', category: 'curtain', color: '#E4DACA', roughness: 0.95, texture: 'fabric_087', repeat: 0.5 },
  { id: 'curtain_blackout_grey', name: 'Blackout - Grey', category: 'curtain', color: '#6D6E70', roughness: 0.95, texture: 'fabric_087', repeat: 0.5, note: 'tinted' },
  { id: 'curtain_blackout_blue', name: 'Blackout - Indigo', category: 'curtain', color: '#3C4A6E', roughness: 0.95, texture: 'fabric_087', repeat: 0.5, note: 'tinted' },
  // misc
  { id: 'metal_black', name: 'Powder-coated Black', category: 'metal', color: '#202022', roughness: 0.4, metalness: 0.6 },
  { id: 'metal_brass', name: 'Brushed Brass', category: 'metal', color: '#B8964F', roughness: 0.35, metalness: 1 },
  { id: 'metal_steel', name: 'Brushed Steel', category: 'metal', color: '#B4B6B8', roughness: 0.35, metalness: 1 },
  { id: 'ceramic_white', name: 'Ceramic - White', category: 'tile', color: '#F7F7F5', roughness: 0.2 },
  { id: 'glass_clear', name: 'Clear Glass', category: 'glass', color: '#DDEBF0', roughness: 0.05, opacity: 0.25 },
  { id: 'plant_green', name: 'Foliage', category: 'fabric', color: '#4E7A3C', roughness: 0.8 },
];

export const MATERIAL_BY_ID: Record<string, MaterialDef> = Object.fromEntries(MATERIALS.map((m) => [m.id, m]));

export const CATEGORY_LABEL: Record<MaterialCategory, string> = {
  paint: 'Wall paint',
  flooring: 'Wood flooring',
  tile: 'Tiles',
  marble: 'Marble',
  granite: 'Granite',
  wood: 'Wood',
  countertop: 'Countertops',
  cabinet: 'Cabinet finishes',
  fabric: 'Fabrics',
  curtain: 'Curtains',
  metal: 'Metal',
  glass: 'Glass',
};

/** Which categories make sense for a given surface kind. */
export const SURFACE_CATEGORIES: Record<string, MaterialCategory[]> = {
  wall: ['paint', 'tile', 'marble', 'wood'],
  floor: ['tile', 'marble', 'flooring', 'granite'],
  ceiling: ['paint', 'wood'],
  fixture: ['cabinet', 'wood', 'paint'],
  countertop: ['granite', 'countertop', 'marble'],
};

/** Default finishes of the bare model, by GLB material slot name (used by "reset"). */
export const MODEL_DEFAULTS: Record<string, string> = {
  Wall_Paint: 'paint_ivory',
  Floor_Tile: 'floor_vitrified_cream',
  Washroom_Floor: 'floor_anti_skid',
  Balcony_Floor: 'floor_vitrified_grey',
  Ceiling_Paint: 'paint_ivory',
  Cabinet_Laminate: 'cab_white_matt',
  Wardrobe_Laminate: 'wood_oak',
  Countertop_Granite: 'granite_black',
};

export function materialPreview(m: MaterialDef): { backgroundColor: string; backgroundImage?: string; backgroundBlendMode?: string; backgroundSize?: string } {
  if (m.texture === 'tile_grid') {
    return { backgroundColor: m.color, backgroundImage: 'linear-gradient(#0003 1px, transparent 1px), linear-gradient(90deg, #0003 1px, transparent 1px)', backgroundBlendMode: 'multiply', backgroundSize: '50% 50%' };
  }
  if (m.texture) {
    return { backgroundColor: m.color, backgroundImage: `url(${textureUrls(m.texture).preview})`, backgroundBlendMode: 'multiply' };
  }
  return { backgroundColor: m.color };
}
