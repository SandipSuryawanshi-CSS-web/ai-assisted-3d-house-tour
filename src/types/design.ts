/** A finish applied to a surface or a furniture material slot. */
export interface Finish {
  materialId: string;
  /** Optional colour override (hex). Applied as a tint for textured materials. */
  color?: string;
}

export type Vec3 = [number, number, number];

export interface FurnitureInstance {
  id: string;
  catalogId: string;
  name: string;
  /** three.js world coordinates in metres (y up). y is the bottom of the item. */
  position: Vec3;
  /** rotation about the vertical axis, radians */
  rotationY: number;
  /** width (x), depth (z), height (y) in metres */
  dims: Vec3;
  slots: Record<string, Finish>;
}

export type LightType = 'ceiling' | 'spot' | 'pendant' | 'wall' | 'strip';

export interface LightInstance {
  id: string;
  type: LightType;
  name: string;
  roomId?: string;
  position: Vec3;
  rotationY: number;
  /** preview brightness, 0..100 (not a photometric value) */
  brightness: number;
  kelvin: number;
  /** when set, overrides the Kelvin colour */
  color?: string;
  visible: boolean;
  /** strip lights only: length in metres */
  length?: number;
}

export type TimeOfDay = 'daylight' | 'evening' | 'night';

export interface EnvironmentSettings {
  timeOfDay: TimeOfDay;
  /** 0..100 */
  ambient: number;
  /** 0..100, sun/sky through windows */
  daylight: number;
  exposure: number;
}

export interface DesignState {
  schema: 1;
  /** keyed by surface object name in the GLB, e.g. "Kitchen_Wall", "Master_Bedroom_Floor" */
  surfaces: Record<string, Finish>;
  furniture: FurnitureInstance[];
  lights: LightInstance[];
  environment: EnvironmentSettings;
  /** true once the default (CAD-proposed) furniture and room lights were seeded */
  seeded?: boolean;
  /** which revision of the drawing's furniture layout this design uses (or chose to ignore) */
  layoutVersion?: number;
  /** built-in units from the drawing that were removed, by unit name (see fixtureUnit) */
  removedFixtures?: string[];
  /** built-in units with a changed size, by unit name: [x, z, height] in metres (see viewer/fixtureSize) */
  fixtureSizes?: Record<string, Vec3>;
  /** how far each door is open, by opening id. Hinged: 0 closed .. 1 open as drawn (the default).
   *  Sliding: 0 closed (the default) .. 1 with panel B slid open, or .. -1 with panel A slid open. */
  doors?: Record<string, number>;
}

/** A built-in unit's name: kitchen counters are split into _Cabinet and _Top meshes that belong together. */
export const fixtureUnit = (meshName: string) => meshName.replace(/_(Cabinet|Top)$/, '');

export const emptyDesign = (): DesignState => ({
  schema: 1,
  surfaces: {},
  furniture: [],
  lights: [],
  environment: { timeOfDay: 'daylight', ambient: 45, daylight: 70, exposure: 1 },
});

export type Selection =
  | { kind: 'furniture'; id: string }
  | { kind: 'light'; id: string }
  | { kind: 'surface'; name: string }
  | { kind: 'door'; id: string }
  | null;
