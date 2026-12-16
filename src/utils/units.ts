import { create } from 'zustand';

export const UNITS = {
  mm: { scale: 1000, digits: 0 },
  cm: { scale: 100, digits: 1 },
  inch: { scale: 39.37007874, digits: 1 },
  feet: { scale: 3.280839895, digits: 2 },
} as const;
export type Unit = keyof typeof UNITS;

const KEY = 'apt.sizeUnit';
const saved = (): Unit => {
  const u = localStorage.getItem(KEY);
  return u && u in UNITS ? (u as Unit) : 'mm';
};

/** The unit chosen for sizes and gaps (remembered in this browser). */
export const useUnit = create<{ unit: Unit; setUnit: (u: Unit) => void }>((set) => ({
  unit: saved(),
  setUnit: (unit) => {
    localStorage.setItem(KEY, unit);
    set({ unit });
  },
}));

/** What gaps are measured to: the walls only (looking past furniture), or whatever is nearest. */
export type GapTarget = 'walls' | 'nearest';
export const useGapTarget = create<{ target: GapTarget; setTarget: (t: GapTarget) => void }>((set) => ({
  target: localStorage.getItem('apt.gapTarget') === 'nearest' ? 'nearest' : 'walls',
  setTarget: (target) => {
    localStorage.setItem('apt.gapTarget', target);
    set({ target });
  },
}));

export const inUnit = (metres: number, unit: Unit) => `${+(metres * UNITS[unit].scale).toFixed(UNITS[unit].digits)}`;
