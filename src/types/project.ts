import type { DesignState, Finish } from './design';

export type Role = 'admin' | 'designer' | 'client';

export interface Profile {
  id: string;
  email: string;
  fullName: string;
  role: Role;
}

export type ProjectStatus = 'draft' | 'published' | 'revoked';

export interface ProjectSettings {
  /** room id -> display name override (admin-managed) */
  roomNames?: Record<string, string>;
  /** catalogue ids hidden for this project */
  hiddenCatalog?: string[];
}

export interface Project {
  id: string;
  name: string;
  clientId: string | null;
  clientEmail?: string | null;
  status: ProjectStatus;
  /** "public:/models/demo-apartment.glb", or "storage:<path in bucket>" */
  modelRef: string;
  settings: ProjectSettings;
  draft: DesignState | null;
  draftUpdatedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface DesignVersion {
  id: string;
  projectId: string;
  name: string;
  design: DesignState;
  createdBy: string;
  createdAt: string;
}

/** Plan metadata embedded in the GLB scene extras by tools/blender/build_apartment.py */
export interface PlanRoom {
  id: string;
  name: string;
  polygon: { outer: [number, number][]; holes: [number, number][][] };
  area_m2: number;
  centroid: [number, number];
  bounds_m: { min: [number, number]; max: [number, number] };
  confidence: string;
}

export interface PlanMeta {
  project: string;
  is_demo: boolean;
  source: Record<string, unknown>;
  heights_mm: Record<string, number>;
  heights_status: string;
  overall_mm: [number, number];
  rooms: PlanRoom[];
  openings: { id: string; type: string; width_mm: number; sill_mm: number; head_mm: number; between: string[];
    /** doors only, plan metres: the wall opening; for hinged doors also the hinge point and the open leaf as drawn */
    rect?: { outer: [number, number][] }; hinge?: [number, number]; leaf?: { outer: [number, number][] } }[];
  cad_furniture_layout: { item: string; block: string; rect: { min: [number, number]; max: [number, number] }; cad_rotation_deg: number;
    /** reviewed layouts: exact placement; front = side the item faces on the plan (north = up) */
    front?: 'n' | 's' | 'e' | 'w'; name?: string; height?: number; base?: number; slots?: Record<string, Finish> }[];
  /** raised when the drawing's furniture layout is revised, so open designs can be offered the update */
  layout_version?: number;
}
