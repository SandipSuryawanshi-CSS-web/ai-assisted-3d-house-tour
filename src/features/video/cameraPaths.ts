import * as THREE from 'three';
import type { WalkRoute, XZ } from './routePlanner';

/** Camera pose for one video frame. */
export interface Pose {
  position: THREE.Vector3;
  /** either a look-at target or yaw/pitch (radians, yaw 0 = looking toward -z) */
  target?: THREE.Vector3;
  yaw?: number;
  pitch?: number;
  fov: number;
  /** room the camera is in, for the caption */
  label?: string | null;
}

export interface CameraAnimator {
  duration: number;
  /** called once per frame, in order, with the frame time in seconds */
  pose: (t: number, dt: number) => Pose;
}

const smooth = (u: number) => (u <= 0 ? 0 : u >= 1 ? 1 : u * u * u * (u * (u * 6 - 15) + 10));
const yawOf = (dx: number, dz: number) => Math.atan2(-dx, -dz);
const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));

const EYE = 1.6;
const WALK_SPEED = 1.0; // m/s average

interface Seg { type: 'dwell'; dur: number; at: number; sweep: number; roomId: string | null }
interface Move { type: 'move'; dur: number; from: number; to: number }

/** Eye-height walk along the planned route, stopping in each room to turn a full 360 degrees. */
export function walkAnimator(route: WalkRoute, roomArea: (id: string) => number, roomLabel: (x: number, z: number) => string | null): CameraAnimator {
  const pts = route.points;
  const cum = [0];
  for (let i = 1; i < pts.length; i++) cum.push(cum[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]));
  const at = (s: number): XZ => {
    if (s <= 0) return pts[0];
    if (s >= cum[cum.length - 1]) return pts[pts.length - 1];
    let lo = 0, hi = cum.length - 1;
    while (hi - lo > 1) { const m = (lo + hi) >> 1; if (cum[m] <= s) lo = m; else hi = m; }
    const u = (s - cum[lo]) / Math.max(1e-6, cum[hi] - cum[lo]);
    return [pts[lo][0] + (pts[hi][0] - pts[lo][0]) * u, pts[lo][1] + (pts[hi][1] - pts[lo][1]) * u];
  };

  const plan: (Seg | Move)[] = [];
  route.stops.forEach((s, k) => {
    if (s.kind === 'start') plan.push({ type: 'dwell', dur: 2.5, at: s.i, sweep: 0, roomId: null });
    else if (s.kind === 'room') {
      const area = s.roomId ? roomArea(s.roomId) : 10;
      // a full, slow 360 degree turn in every room (bigger rooms turn more slowly)
      plan.push({ type: 'dwell', dur: area > 20 ? 11 : area > 8 ? 9.5 : 8, at: s.i, sweep: Math.PI * 2, roomId: s.roomId });
    } else plan.push({ type: 'dwell', dur: 2, at: s.i, sweep: 0, roomId: s.roomId });
    const next = route.stops[k + 1];
    if (next) {
      const len = cum[next.i] - cum[s.i];
      if (len > 0.05) plan.push({ type: 'move', dur: Math.max(1.6, len / WALK_SPEED + 0.9), from: s.i, to: next.i });
    }
  });
  const duration = plan.reduce((t, p) => t + p.dur, 0);

  // initial heading: toward the second point (the door from outside)
  let yaw = pts.length > 1 ? yawOf(pts[1][0] - pts[0][0], pts[1][1] - pts[0][1]) : 0;
  let dwellBase: number | null = null;
  let lastSeg = -1;

  return {
    duration,
    pose: (t, dt) => {
      let k = 0, t0 = 0;
      while (k < plan.length - 1 && t >= t0 + plan[k].dur) { t0 += plan[k].dur; k++; }
      const seg = plan[k];
      const u = Math.min(1, (t - t0) / seg.dur);
      let pos: XZ, desired: number;
      if (seg.type === 'dwell') {
        if (lastSeg !== k) dwellBase = yaw;
        pos = pts[seg.at];
        // turn once all the way round, easing in and out, ending facing the way we came in
        desired = (dwellBase ?? yaw) + seg.sweep * smooth(u);
      } else {
        dwellBase = null;
        const s = cum[seg.from] + (cum[seg.to] - cum[seg.from]) * smooth(u);
        pos = at(s);
        const ahead = at(Math.min(s + 1.4, cum[seg.to] + 0.6));
        const dx = ahead[0] - pos[0], dz = ahead[1] - pos[1];
        desired = Math.hypot(dx, dz) > 0.05 ? yawOf(dx, dz) : yaw;
      }
      lastSeg = k;
      const rate = seg.type === 'dwell' ? 6 : 3.2;
      yaw = wrap(yaw + wrap(desired - yaw) * (1 - Math.exp(-dt * rate)));
      return { position: new THREE.Vector3(pos[0], EYE, pos[1]), yaw, pitch: -0.06, fov: 72, label: roomLabel(pos[0], pos[1]) };
    },
  };
}

/**
 * Overall video: start at the main entrance, rise up and back, circle the whole flat once,
 * then finish in top view.
 */
export function overviewAnimator(bounds: THREE.Box3, entrance: { gap: XZ; outside: XZ } | null): CameraAnimator {
  const c = bounds.getCenter(new THREE.Vector3());
  c.y = 0;
  const size = bounds.getSize(new THREE.Vector3());
  const span = Math.max(size.x, size.z);
  const D = span * 1.05;
  const EL = 0.62; // ~35 degrees
  const az0 = entrance ? Math.atan2(entrance.outside[0] - c.x, entrance.outside[1] - c.z) : -0.6;
  const orbitPos = (az: number, el: number, d: number) => new THREE.Vector3(c.x + d * Math.cos(el) * Math.sin(az), d * Math.sin(el), c.z + d * Math.cos(el) * Math.cos(az));

  const T_DOOR = entrance ? 3.5 : 0;
  const T_RISE = entrance ? 6 : 0;
  const T_ORBIT = 22;
  const T_TOP = 5;
  const T_HOLD = 2.5;
  const duration = T_DOOR + T_RISE + T_ORBIT + T_TOP + T_HOLD;

  const doorPos = entrance ? new THREE.Vector3(entrance.outside[0], 1.7, entrance.outside[1]) : null;
  const doorTarget = entrance ? new THREE.Vector3(entrance.gap[0], 1.25, entrance.gap[1]) : null;
  const towards = entrance && doorPos && doorTarget ? doorTarget.clone().sub(doorPos).setY(0).normalize() : null;

  return {
    duration,
    pose: (t) => {
      if (entrance && doorPos && doorTarget && towards && t < T_DOOR) {
        // slow approach toward the main door
        const u = smooth(t / T_DOOR);
        return { position: doorPos.clone().addScaledVector(towards, 0.8 * u), target: doorTarget, fov: 50, label: 'Main entrance' };
      }
      if (entrance && doorPos && doorTarget && towards && t < T_DOOR + T_RISE) {
        // rise and pull back along a curve that stays outside the flat
        const u = smooth((t - T_DOOR) / T_RISE);
        const p0 = doorPos.clone().addScaledVector(towards, 0.8);
        const p1 = p0.clone().addScaledVector(towards, -4).setY(span * 0.45);
        const p2 = orbitPos(az0, EL, D);
        const a = p0.clone().lerp(p1, u), b = p1.clone().lerp(p2, u);
        return { position: a.lerp(b, u), target: doorTarget.clone().lerp(c, u), fov: 50 + (45 - 50) * u, label: null };
      }
      const t2 = t - T_DOOR - T_RISE;
      if (t2 < T_ORBIT) {
        const az = az0 + Math.PI * 2 * smooth(t2 / T_ORBIT);
        return { position: orbitPos(az, EL, D), target: c, fov: 45, label: null };
      }
      const u = smooth((t2 - T_ORBIT) / T_TOP);
      const el = EL + (1.53 - EL) * u;
      const az = az0 + Math.PI * 2 + 0.35 * u;
      return { position: orbitPos(az, el, D + span * 0.2 * u), target: c, fov: 45, label: null };
    },
  };
}
