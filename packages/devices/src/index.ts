import type { DevicePreset, Devices } from '@tapframe/schema';
import data from '../devices.json';

/** Device presets from devices.json (validated against the schema in tests). */
export const devices = data as Devices;

export const DEFAULT_DEVICE = 'pixel-8';

/** Values of the player's `color` attribute. */
export const FRAME_COLORS = {
  black: '#1f1f1f',
  silver: '#c8cbd0',
  blue: '#3b5b86',
} as const;
export type FrameColor = keyof typeof FRAME_COLORS;

/**
 * Generic phone frame drawn from a preset's geometry: body, screen, and for presets with a
 * tall top/bottom bezel, a speaker slot and a round button. No logos or brand artwork.
 * The body colour can be overridden with the --tapframe-frame-color custom property.
 */
export function renderFrameSvg(preset: DevicePreset, color: FrameColor = 'black'): string {
  const { frameWidth: w, frameHeight: h, screenOffset: o, width: sw, height: sh } = preset;
  const radius = preset.cornerRadius > 0 ? preset.cornerRadius + o.x : Math.round(w * 0.14);
  const parts = [
    `<rect x="0.5" y="0.5" width="${w - 1}" height="${h - 1}" rx="${radius}" fill="var(--tapframe-frame-color, ${FRAME_COLORS[color]})" stroke="rgba(0,0,0,0.35)"/>`,
    `<rect x="${o.x}" y="${o.y}" width="${sw}" height="${sh}" rx="${preset.cornerRadius}" fill="#000"/>`,
  ];
  if (o.y >= 60) {
    const bottomBezel = h - o.y - sh;
    const button = Math.round(Math.min(bottomBezel * 0.3, 28));
    parts.push(
      `<rect x="${w / 2 - 30}" y="${o.y / 2 - 3}" width="60" height="6" rx="3" fill="rgba(0,0,0,0.45)"/>`,
      `<circle cx="${w / 2}" cy="${o.y + sh + bottomBezel / 2}" r="${button}" fill="none" stroke="rgba(0,0,0,0.35)" stroke-width="2"/>`,
    );
  }
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}" width="${w}" height="${h}" aria-hidden="true">${parts.join('')}</svg>`;
}
