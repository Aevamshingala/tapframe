import { Devices } from '@tapframe/schema';
import { describe, expect, it } from 'vitest';
import raw from '../devices.json';
import { DEFAULT_DEVICE, FRAME_COLORS, devices, renderFrameSvg, type FrameColor } from './index.js';

// Spec › Device presets table (Android presets use gesture navigation by default, C14).
const specTable = {
  'pixel-8': {
    look: 'android',
    width: 412,
    height: 915,
    statusBar: 24,
    bottomBar: 16,
    cornerRadius: 32,
  },
  'galaxy-s24': {
    look: 'android',
    width: 360,
    height: 780,
    statusBar: 24,
    bottomBar: 16,
    cornerRadius: 28,
  },
  'iphone-16': {
    look: 'ios',
    width: 393,
    height: 852,
    statusBar: 54,
    bottomBar: 34,
    cornerRadius: 55,
  },
  'iphone-se': {
    look: 'ios',
    width: 375,
    height: 667,
    statusBar: 20,
    bottomBar: 0,
    cornerRadius: 0,
  },
};

describe('devices.json', () => {
  it('validates against the DevicePreset schema', () => {
    expect(Devices.safeParse(raw).success).toBe(true);
  });

  it('has exactly the four spec presets, and the default exists', () => {
    expect(Object.keys(devices).sort()).toEqual(Object.keys(specTable).sort());
    expect(devices[DEFAULT_DEVICE]).toBeDefined();
  });

  it.each(Object.entries(specTable))('%s matches the spec table', (key, expected) => {
    expect(devices[key]).toMatchObject(expected);
  });

  it.each(Object.keys(specTable))('%s has a screen that fits centred inside its frame', (key) => {
    const p = devices[key]!;
    expect(p.screenOffset.x * 2 + p.width).toBe(p.frameWidth);
    expect(p.screenOffset.y + p.height).toBeLessThanOrEqual(p.frameHeight);
    expect(p.statusBar + p.bottomBar).toBeLessThan(p.height);
  });
});

describe('renderFrameSvg', () => {
  const cases = Object.keys(specTable).flatMap((key) =>
    (Object.keys(FRAME_COLORS) as FrameColor[]).map((color) => [key, color] as const),
  );

  it.each(cases)(
    '%s / %s is a frame-sized SVG with the screen at the preset offset',
    (key, color) => {
      const p = devices[key]!;
      const svg = renderFrameSvg(p, color);
      expect(svg.startsWith('<svg xmlns="http://www.w3.org/2000/svg"')).toBe(true);
      expect(svg).toContain(`viewBox="0 0 ${p.frameWidth} ${p.frameHeight}"`);
      expect(svg).toContain(
        `<rect x="${p.screenOffset.x}" y="${p.screenOffset.y}" width="${p.width}" height="${p.height}" rx="${p.cornerRadius}"`,
      );
      expect(svg).toContain(`var(--tapframe-frame-color, ${FRAME_COLORS[color]})`);
    },
  );

  it.each(cases)('%s / %s contains no text, images, links or brand names', (key, color) => {
    const svg = renderFrameSvg(devices[key]!, color);
    expect(svg).not.toMatch(/<text|<image|<use|href|<script/i);
    expect(svg).not.toMatch(/apple|google|samsung|pixel|galaxy|iphone/i);
  });

  it('defaults to black', () => {
    expect(renderFrameSvg(devices['pixel-8']!)).toContain(FRAME_COLORS.black);
  });

  it('draws a round button only on presets with a tall bezel', () => {
    expect(renderFrameSvg(devices['iphone-se']!)).toContain('<circle');
    expect(renderFrameSvg(devices['iphone-16']!)).not.toContain('<circle');
  });
});
