import { describe, expect, it } from 'vitest';
import { DevicePreset, Devices } from './devices.js';

const pixel8 = {
  look: 'android',
  width: 412,
  height: 915,
  statusBar: 24,
  bottomBar: 16,
  cornerRadius: 32,
  frameWidth: 436,
  frameHeight: 939,
  screenOffset: { x: 12, y: 12 },
};

describe('DevicePreset', () => {
  it('accepts a full preset', () => {
    expect(DevicePreset.parse(pixel8)).toEqual(pixel8);
    expect(Devices.parse({ 'pixel-8': pixel8 })['pixel-8']?.width).toBe(412);
  });

  it.each(['look', 'width', 'frameWidth', 'frameHeight', 'screenOffset'])(
    'rejects a preset missing %s',
    (key) => {
      const p: Record<string, unknown> = { ...pixel8 };
      delete p[key];
      expect(DevicePreset.safeParse(p).success).toBe(false);
    },
  );

  it.each([
    ['negative width', { width: -1 }],
    ['fractional height', { height: 915.5 }],
    ['bad look', { look: 'tablet' }],
    ['bad offset', { screenOffset: { x: 1 } }],
  ])('rejects %s', (_label, o) => {
    expect(DevicePreset.safeParse({ ...pixel8, ...o }).success).toBe(false);
  });
});
