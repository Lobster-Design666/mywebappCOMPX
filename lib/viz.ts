/**
 * Chart palettes. The categorical set and the sequential ramp below were both
 * checked with the dataviz palette validator against the panel surface
 * (#0F1A15, dark mode) and pass every check at `pairs: all`:
 *
 *   categorical  lightness band · chroma floor · CVD separation (worst all-pairs
 *                deutan dE 14.5) · normal-vision floor (19.4) · contrast >= 3:1
 *   sequential   lightness monotone · adjacent dL >= 0.06 · light-end contrast
 *                >= 2:1 · single hue (spread <= 40deg)
 *
 * The neon brand colours (lime/mint/cyan/amber in globals.css) stay in use for
 * UI accents, single-series marks, and status bands -- none of which are
 * categorical encodings, so they are out of the validator's scope. They are NOT
 * used as a multi-series set: three neon greens fail CVD separation badly.
 */

export const SERIES = [
  { key: "overall", label: "Overall", color: "#00A890" },
  { key: "serve", label: "Serve accuracy", color: "#1E90FC" },
  { key: "footwork", label: "Footwork", color: "#FC4200" },
] as const;

export type SeriesKey = (typeof SERIES)[number]["key"];

/** Sequential ramp, low -> high. Index 0 is the "no activity" surface step. */
export const HEAT_RAMP = [
  "#16261D",
  "#2E5F3A",
  "#3F8544",
  "#5AAC3D",
  "#8BCC1F",
  "#C3FF00",
] as const;

export const BRAND = {
  lime: "#C3FF00",
  mint: "#00E575",
  cyan: "#00E5FF",
  amber: "#FF5E00",
} as const;

export function heatStep(count: number, max: number): string {
  if (count <= 0) return HEAT_RAMP[0];
  const steps = HEAT_RAMP.length - 1;
  const idx = Math.max(1, Math.min(steps, Math.ceil((count / Math.max(max, 1)) * steps)));
  return HEAT_RAMP[idx];
}
