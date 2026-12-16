import type { EnvironmentSettings, LightType, TimeOfDay } from '../types/design';

/** Visual presets only - these are artistic previews, NOT photometric / lux calculations. */
export const TIME_PRESETS: Record<TimeOfDay, { label: string; sky: string; ground: string; sun: string; sunElevation: number; background: string; envIntensity: number; env: Omit<EnvironmentSettings, 'timeOfDay'> }> = {
  daylight: { label: 'Daylight', sky: '#dfeaf5', ground: '#b9ad9c', sun: '#fff4e0', sunElevation: 55, background: '#dfe7ee', envIntensity: 0.6,
    env: { ambient: 45, daylight: 70, exposure: 1.0 } },
  evening: { label: 'Evening', sky: '#f2c79b', ground: '#5e4b3f', sun: '#ff9a52', sunElevation: 12, background: '#cfa58a', envIntensity: 0.25,
    env: { ambient: 25, daylight: 35, exposure: 1.05 } },
  night: { label: 'Night', sky: '#1d2740', ground: '#0d0f14', sun: '#9fb4ff', sunElevation: 35, background: '#121722', envIntensity: 0.05,
    env: { ambient: 8, daylight: 4, exposure: 1.15 } },
};

export const LIGHT_TYPES: { type: LightType; label: string; kelvin: number; brightness: number }[] = [
  { type: 'ceiling', label: 'Ceiling light', kelvin: 4000, brightness: 60 },
  { type: 'spot', label: 'Spot / downlight', kelvin: 3000, brightness: 55 },
  { type: 'pendant', label: 'Pendant', kelvin: 2700, brightness: 50 },
  { type: 'wall', label: 'Wall light', kelvin: 2700, brightness: 40 },
  { type: 'strip', label: 'LED strip', kelvin: 3000, brightness: 50 },
];

export const KELVIN_PRESETS = [
  { k: 2700, label: 'Warm white' },
  { k: 3000, label: 'Soft white' },
  { k: 4000, label: 'Neutral' },
  { k: 5000, label: 'Cool white' },
  { k: 6500, label: 'Daylight' },
];

/** Lighting "moods" applied to all artificial lights at once. */
export const LIGHT_MOODS = [
  { id: 'bright', label: 'Bright & neutral', kelvin: 4000, brightness: 80 },
  { id: 'relax', label: 'Warm & relaxed', kelvin: 2700, brightness: 45 },
  { id: 'focus', label: 'Cool task light', kelvin: 5000, brightness: 90 },
  { id: 'off', label: 'All off', kelvin: 3000, brightness: 0 },
];

/** preview intensity (candela-ish, physically-based three.js units) for brightness 100 */
export const MAX_INTENSITY: Record<LightType, number> = { ceiling: 9, spot: 18, pendant: 7, wall: 4, strip: 6 };
