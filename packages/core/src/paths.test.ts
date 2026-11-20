import { describe, expect, it } from 'vitest';
import { assertSafePath } from './paths.js';

describe('assertSafePath', () => {
  it.each([
    'manifest.json',
    'app/index.html',
    'app/_expo/static/js/web/a-b.c.js',
    'seed/files/photo 1.jpg',
    'app/..x/y',
  ])('accepts %s', (path) => expect(() => assertSafePath(path)).not.toThrow());

  it.each([
    ['', 'empty'],
    ['..', '..'],
    ['../a', 'leading ..'],
    ['app/../../a', 'inner ..'],
    ['app/./a', '.'],
    ['/abs', 'absolute'],
    ['C:/win', 'drive letter'],
    ['c:x', 'drive-relative'],
    ['app\\a.js', 'backslash'],
    ['app//a.js', 'empty segment'],
    ['app/', 'trailing slash'],
    ['app/a\0.js', 'NUL'],
  ])('rejects %j (%s)', (path) => {
    expect(() => assertSafePath(path)).toThrow(expect.objectContaining({ code: 'unsafe-path' }));
  });
});
