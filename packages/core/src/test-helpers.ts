import { mkdtemp } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { ManifestInput } from '@tapframe/schema';
import { strToU8 } from 'fflate';

export function manifest(overrides: Partial<ManifestInput> = {}): ManifestInput {
  return {
    format: 1,
    id: 'com.example.demo',
    name: 'Demo',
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

export function files(entries: Record<string, string | Uint8Array>): Map<string, Uint8Array> {
  return new Map(
    Object.entries(entries).map(([k, v]) => [k, typeof v === 'string' ? strToU8(v) : v]),
  );
}

export function tempDir(): Promise<string> {
  return mkdtemp(join(tmpdir(), 'tapframe-core-'));
}
