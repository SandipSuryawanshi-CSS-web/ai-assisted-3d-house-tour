import * as THREE from 'three';
import type { Finish } from '../types/design';
import { MATERIAL_BY_ID, textureUrls, type MaterialDef } from './library';

const loader = new THREE.TextureLoader();
const textureCache = new Map<string, THREE.Texture>();
const materialCache = new Map<string, THREE.MeshStandardMaterial>();

/** Global cutaway plane: keeps geometry below `constant` metres. Disabled by pushing it far up. */
export const cutawayPlane = new THREE.Plane(new THREE.Vector3(0, -1, 0), 1000);

/** Called whenever a texture finishes loading, so on-demand renderers can redraw. */
let onTextureLoaded: () => void = () => {};
export function setTextureLoadedCallback(cb: () => void) {
  onTextureLoaded = cb;
}

function texture(url: string, repeat: number, srgb: boolean): THREE.Texture {
  const key = `${url}|${repeat}`;
  let t = textureCache.get(key);
  if (!t) {
    t = loader.load(url, () => onTextureLoaded());
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.repeat.set(1 / repeat, 1 / repeat);
    t.anisotropy = 4;
    if (srgb) t.colorSpace = THREE.SRGBColorSpace;
    textureCache.set(key, t);
  }
  return t;
}

let gridImage: HTMLCanvasElement | null = null;
/** Original procedural tile: near-white body with faint mottling and a grout line, tinted by the material colour. One canvas = one tile. */
function gridTexture(tileSize: number): THREE.Texture {
  const key = `grid|${tileSize}`;
  let t = textureCache.get(key);
  if (t) return t;
  if (!gridImage) {
    const N = 256;
    const c = document.createElement('canvas');
    c.width = c.height = N;
    const g = c.getContext('2d')!;
    g.fillStyle = '#ffffff';
    g.fillRect(0, 0, N, N);
    let seed = 7;
    const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
    for (let i = 0; i < 900; i++) {
      g.fillStyle = `rgba(120,110,100,${0.012 + rnd() * 0.02})`;
      const r = 2 + rnd() * 9;
      g.beginPath();
      g.arc(rnd() * N, rnd() * N, r, 0, Math.PI * 2);
      g.fill();
    }
    const grout = Math.max(2, Math.round(N * 0.008));
    g.fillStyle = '#b9b2a8';
    g.fillRect(0, 0, N, grout);
    g.fillRect(0, 0, grout, N);
    gridImage = c;
  }
  t = new THREE.CanvasTexture(gridImage);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(1 / tileSize, 1 / tileSize);
  t.anisotropy = 4;
  t.colorSpace = THREE.SRGBColorSpace;
  textureCache.set(key, t);
  return t;
}

export function resolveDef(finish: Finish | undefined, fallbackId: string): MaterialDef {
  return MATERIAL_BY_ID[finish?.materialId ?? ''] ?? MATERIAL_BY_ID[fallbackId] ?? MATERIAL_BY_ID.paint_ivory;
}

/**
 * Shared, cached material for a finish. Never dispose the returned material yourself.
 * `clip` = participates in the wall cutaway.
 */
export function getMaterial(finish: Finish | undefined, fallbackId: string, clip = false): THREE.MeshStandardMaterial {
  const def = resolveDef(finish, fallbackId);
  const color = finish?.color ?? def.color;
  const key = `${def.id}|${color}|${clip ? 'c' : ''}`;
  let m = materialCache.get(key);
  if (m) return m;
  m = new THREE.MeshStandardMaterial({
    color: new THREE.Color(color),
    roughness: def.roughness,
    metalness: def.metalness ?? 0,
    transparent: (def.opacity ?? 1) < 1,
    opacity: def.opacity ?? 1,
    side: (def.opacity ?? 1) < 1 ? THREE.DoubleSide : THREE.FrontSide,
    depthWrite: (def.opacity ?? 1) >= 1,
  });
  if (def.texture === 'tile_grid') {
    m.map = gridTexture(def.repeat ?? 0.6);
  } else if (def.texture) {
    const urls = textureUrls(def.texture);
    const rep = def.repeat ?? 1;
    m.map = texture(urls.diff, rep, true);
    m.normalMap = texture(urls.nor, rep, false);
    m.normalScale = new THREE.Vector2(0.6, 0.6);
    m.roughnessMap = texture(urls.rough, rep, false);
  }
  if (clip) m.clippingPlanes = [cutawayPlane];
  m.name = def.id;
  materialCache.set(key, m);
  return m;
}

export function preloadTextures() {
  for (const t of ['wood_floor', 'marble_01', 'floor_tiles_06', 'fabric_087'] as const) {
    loader.load(textureUrls(t).preview);
  }
}
