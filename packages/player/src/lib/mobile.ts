// Phones and tablets (spec › Player › Phones and tablets): a coarse pointer on a viewport at most
// 600 px wide gets the poster card and the full-screen overlay instead of the frame.
export const MOBILE_QUERY = '(pointer: coarse) and (max-width: 600px)';

type Saved = { value: string; priority: string };

// overflow stops the user scrolling the page; overflow-anchor stops the browser's scroll anchoring
// moving it when something behind the overlay changes size (the poster card, the page's own content).
const LOCKED = [
  ['overflow', 'hidden'],
  ['overflow-anchor', 'none'],
] as const;

let locks = 0;
let saved: Saved[][] = [];

const targets = (doc: Document) => [doc.documentElement.style, doc.body.style];

/**
 * Locks page scrolling while an overlay is open (M3.1). `showModal()` makes the page inert but
 * doesn't stop it scrolling, so `overflow: hidden` and `overflow-anchor: none` go on <html> and
 * <body> (important). Counted, so only the last unlock restores the page's own inline values,
 * exactly as they were. Page scripts can still scroll; the lock is for the user and the browser.
 */
export function lockScroll(doc: Document): void {
  if (locks++ > 0) return;
  saved = targets(doc).map((s) =>
    LOCKED.map(([prop]) => ({
      value: s.getPropertyValue(prop),
      priority: s.getPropertyPriority(prop),
    })),
  );
  for (const s of targets(doc))
    for (const [prop, value] of LOCKED) s.setProperty(prop, value, 'important');
}

export function unlockScroll(doc: Document): void {
  if (locks === 0 || --locks > 0) return;
  targets(doc).forEach((s, i) => {
    LOCKED.forEach(([prop], j) => {
      const { value, priority } = saved[i]![j]!;
      if (value) s.setProperty(prop, value, priority);
      else s.removeProperty(prop);
    });
  });
  saved = [];
}
