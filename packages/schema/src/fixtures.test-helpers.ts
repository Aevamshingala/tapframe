import type { ManifestInput } from './manifest.js';

/** Smallest valid manifest; tests override fields from here. */
export function minimalManifest(overrides: Partial<ManifestInput> = {}): ManifestInput {
  return {
    format: 1,
    id: 'com.vaqnova.mommycolor',
    name: 'MommyColor',
    version: '1.0.0',
    buildId: '01JD8Z5K4Q2W3E4R5T6Y7U8I9O',
    createdAt: '2026-11-20T10:00:00.000Z',
    cliVersion: '0.0.0',
    framework: 'expo',
    runtime: 'web',
    entry: 'app/index.html',
    basePath: '/app/',
    device: { preset: 'pixel-8' },
    platformLook: 'android',
    statusBar: { style: 'dark-content', background: '#ffffff' },
    shims: {},
    ...overrides,
  };
}
