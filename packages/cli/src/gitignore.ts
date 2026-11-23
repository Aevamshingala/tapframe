// `tapframe init` adds the build workspace and built files to .gitignore, once.

export const GITIGNORE_ENTRIES = ['.tapframe/', 'dist/*.tapframe'] as const;

/** Same pattern for our purpose: `/x/`, `x/` and `x` all ignore the folder `x`. */
const normalize = (line: string) => line.trim().replace(/^\//, '').replace(/\/$/, '');

/**
 * Returns the .gitignore text with the missing entries appended (keeping the file's line
 * endings), and which entries were added. Existing lines are never changed or reordered.
 */
export function addGitignoreEntries(
  text: string,
  entries: readonly string[] = GITIGNORE_ENTRIES,
): { text: string; added: string[] } {
  const present = new Set(text.split(/\r?\n/).map(normalize));
  const added = entries.filter((e) => !present.has(normalize(e)));
  if (added.length === 0) return { text, added };
  const eol = text.includes('\r\n') ? '\r\n' : '\n';
  const prefix = text === '' || text.endsWith('\n') ? text : text + eol;
  return { text: prefix + added.map((e) => e + eol).join(''), added };
}
