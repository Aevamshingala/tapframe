import { readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { CoreError } from './errors.js';

/** Build pipeline step 6: both tags, in this order, as the first scripts in index.html. */
export const CLIENT_SCRIPTS =
  '<script src="/__tapframe/session.js"></script><script src="/__tapframe/client.js"></script>';

/**
 * Returns `html` with `CLIENT_SCRIPTS` placed right after `<head>` (after `<meta charset>` when
 * that comes first), so they run before any app script. Running it again changes nothing.
 */
export function injectClientHtml(html: string): string {
  return injectScriptsHtml(html, CLIENT_SCRIPTS);
}

/**
 * Returns `html` with `tags` placed where `injectClientHtml` puts the client scripts (first in
 * `<head>`). An existing copy of `tags` is removed first, so it runs once.
 */
export function injectScriptsHtml(html: string, tags: string): string {
  const stripped = html.split(tags).join('');
  const at = insertionIndex(stripped);
  return stripped.slice(0, at) + tags + stripped.slice(at);
}

/** Injects the client scripts into `<webDir>/index.html` in place. */
export async function injectClient(webDir: string): Promise<void> {
  const path = join(webDir, 'index.html');
  let html: string;
  try {
    html = await readFile(path, 'utf8');
  } catch {
    throw new CoreError(
      'missing-file',
      `The build output has no index.html (looked in ${webDir}).`,
      'Check that the framework build finished and produced index.html.',
    );
  }
  const next = injectClientHtml(html);
  if (next !== html) await writeFile(path, next);
}

function insertionIndex(html: string): number {
  const head = /<head(?:\s[^>]*)?>/i.exec(html);
  if (head) {
    const afterHead = head.index + head[0].length;
    const charset = /^\s*<meta\s[^>]*charset[^>]*>/i.exec(html.slice(afterHead));
    return charset ? afterHead + charset[0].length : afterHead;
  }
  // No <head>: the parser creates one, and anything right after <html> or the doctype goes in it.
  const opener = /<html(?:\s[^>]*)?>/i.exec(html) ?? /<!doctype[^>]*>/i.exec(html);
  return opener ? opener.index + opener[0].length : 0;
}
