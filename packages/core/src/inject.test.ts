import { readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { CLIENT_SCRIPTS, injectClient, injectClientHtml, injectScriptsHtml } from './inject.js';
import { tempDir } from './test-helpers.js';

// Shape of the index.html that `expo export --platform web` writes (Spike 1).
const EXPO_HTML = `<!DOCTYPE html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <meta httpEquiv="X-UA-Compatible" content="IE=edge" />
    <title>Demo</title>
    <script>window.inline = 1</script>
    <link rel="stylesheet" href="/app/_expo/static/css/web.css" />
  </head>
  <body>
    <div id="root"></div>
    <script src="/app/_expo/static/js/web/entry-abc.js" defer></script>
  </body>
</html>`;

const SCRIPT_TAG = /<script\b[^>]*>/gi;

describe('injectClientHtml', () => {
  it('puts session.js then client.js before every other script', () => {
    const out = injectClientHtml(EXPO_HTML);
    const scripts = out.match(SCRIPT_TAG)!;
    expect(scripts[0]).toBe('<script src="/__tapframe/session.js">');
    expect(scripts[1]).toBe('<script src="/__tapframe/client.js">');
    expect(scripts).toHaveLength(4);
  });

  it('keeps <meta charset> first in <head>', () => {
    const out = injectClientHtml(EXPO_HTML);
    expect(out).toContain(`<meta charset="utf-8" />${CLIENT_SCRIPTS}`);
  });

  it('inserts right after <head> when there is no charset meta first', () => {
    const out = injectClientHtml(
      '<html><head data-x="1"><title>t</title><script src="a.js"></script></head></html>',
    );
    expect(out).toBe(
      `<html><head data-x="1">${CLIENT_SCRIPTS}<title>t</title><script src="a.js"></script></head></html>`,
    );
  });

  it('handles HTML without <head>', () => {
    expect(
      injectClientHtml('<!doctype html><html><body><script src="a.js"></script></body></html>'),
    ).toBe(
      `<!doctype html><html>${CLIENT_SCRIPTS}<body><script src="a.js"></script></body></html>`,
    );
    expect(injectClientHtml('<script src="a.js"></script>')).toBe(
      `${CLIENT_SCRIPTS}<script src="a.js"></script>`,
    );
  });

  it('does not match <header> as <head>', () => {
    const out = injectClientHtml('<html><body><header></header></body></html>');
    expect(out).toBe(`<html>${CLIENT_SCRIPTS}<body><header></header></body></html>`);
  });

  it('is idempotent', () => {
    const once = injectClientHtml(EXPO_HTML);
    expect(injectClientHtml(once)).toBe(once);
    expect(once.split(CLIENT_SCRIPTS)).toHaveLength(2);
  });

  it('moves a misplaced copy to the top instead of adding a second one', () => {
    const misplaced = EXPO_HTML.replace('</body>', `${CLIENT_SCRIPTS}</body>`);
    expect(injectClientHtml(misplaced)).toBe(injectClientHtml(EXPO_HTML));
  });

  it('injectScriptsHtml puts other tags in the same place, once (tapframe record)', () => {
    const tag = '<script src="/__tapframe_record/t/recorder.js"></script>';
    const out = injectScriptsHtml(EXPO_HTML, tag);
    expect(out).toBe(injectClientHtml(EXPO_HTML).replace(CLIENT_SCRIPTS, tag));
    expect(injectScriptsHtml(out, tag)).toBe(out);
  });
});

describe('injectClient', () => {
  it('rewrites <webDir>/index.html in place', async () => {
    const dir = await tempDir();
    await writeFile(join(dir, 'index.html'), EXPO_HTML);
    await injectClient(dir);
    await injectClient(dir);
    expect(await readFile(join(dir, 'index.html'), 'utf8')).toBe(injectClientHtml(EXPO_HTML));
  });

  it('fails with a fix when index.html is missing', async () => {
    const dir = await tempDir();
    await expect(injectClient(dir)).rejects.toMatchObject({ code: 'missing-file' });
  });
});
