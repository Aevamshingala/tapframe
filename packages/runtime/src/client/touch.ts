// client.js responsibility 7: touch emulation on fine pointers. React Native gets drag-to-scroll;
// Flutter's pointer conversion is M2.5.

export const DRAG_THRESHOLD = 6;
export const MOMENTUM_DECAY = 0.95;
const DOT = 28;
const DOT_PRESSED = 22;

/** The nearest element (from `el` up) that scrolls: overflow auto/scroll and content larger than its box. */
export function scrollableAncestor(el: Element | null, win: Window): Element | null {
  for (let node = el; node && node !== win.document.documentElement; node = node.parentElement) {
    const style = win.getComputedStyle(node);
    const y = /(auto|scroll)/.test(style.overflowY) && node.scrollHeight > node.clientHeight;
    const x = /(auto|scroll)/.test(style.overflowX) && node.scrollWidth > node.clientWidth;
    if (x || y) return node;
  }
  const root = win.document.scrollingElement;
  return root && (root.scrollHeight > root.clientHeight || root.scrollWidth > root.clientWidth)
    ? root
    : null;
}

export function installTouch(win: Window, dragScroll: boolean): void {
  if (!win.matchMedia?.('(pointer: fine)').matches) return;
  const doc = win.document;

  const style = doc.createElement('style');
  style.textContent = 'html,html *{cursor:none!important}';
  doc.head.append(style);

  const dot = doc.createElement('div');
  const size = (px: number) => {
    dot.style.width = dot.style.height = `${px}px`;
  };
  dot.setAttribute('aria-hidden', 'true');
  dot.style.cssText =
    'position:fixed;left:0;top:0;z-index:2147483647;pointer-events:none;display:none;box-sizing:border-box;' +
    'border-radius:50%;background:rgba(0,0,0,0.22);border:2px solid #fff;transform:translate(-50%,-50%)';
  size(DOT);
  const attach = () => doc.documentElement.append(dot);
  if (doc.readyState === 'loading') doc.addEventListener('DOMContentLoaded', attach);
  else attach();

  win.addEventListener(
    'mousemove',
    (e) => {
      dot.style.display = 'block';
      dot.style.left = `${e.clientX}px`;
      dot.style.top = `${e.clientY}px`;
    },
    true,
  );
  win.addEventListener('mousedown', () => size(DOT_PRESSED), true);
  win.addEventListener('mouseup', () => size(DOT), true);
  doc.documentElement.addEventListener('mouseleave', () => (dot.style.display = 'none'));

  if (dragScroll) installDragScroll(win);
}

function installDragScroll(win: Window): void {
  let drag:
    | {
        el: Element;
        x: number;
        y: number;
        top: number;
        left: number;
        moved: boolean;
        vx: number;
        vy: number;
        t: number;
        lx: number;
        ly: number;
      }
    | undefined;
  let frame = 0;

  win.addEventListener(
    'mousedown',
    (e) => {
      win.cancelAnimationFrame(frame);
      if (e.button !== 0) return;
      const el = scrollableAncestor(e.target as Element, win);
      if (!el) return;
      const { clientX: x, clientY: y } = e;
      drag = {
        el,
        x,
        y,
        top: el.scrollTop,
        left: el.scrollLeft,
        moved: false,
        vx: 0,
        vy: 0,
        t: e.timeStamp,
        lx: x,
        ly: y,
      };
    },
    true,
  );

  win.addEventListener(
    'mousemove',
    (e) => {
      if (!drag) return;
      const dx = e.clientX - drag.x;
      const dy = e.clientY - drag.y;
      if (!drag.moved && Math.hypot(dx, dy) <= DRAG_THRESHOLD) return;
      drag.moved = true;
      e.preventDefault();
      drag.el.scrollTop = drag.top - dy;
      drag.el.scrollLeft = drag.left - dx;
      // Velocity in px per 16 ms frame, from the last move.
      const dt = Math.max(1, e.timeStamp - drag.t);
      drag.vx = ((e.clientX - drag.lx) / dt) * 16;
      drag.vy = ((e.clientY - drag.ly) / dt) * 16;
      drag.t = e.timeStamp;
      drag.lx = e.clientX;
      drag.ly = e.clientY;
    },
    true,
  );

  win.addEventListener(
    'mouseup',
    () => {
      const d = drag;
      drag = undefined;
      if (!d?.moved) return;
      // The pointer moved: this was a scroll, not a tap.
      const cancel = (e: Event) => {
        e.stopPropagation();
        e.preventDefault();
      };
      win.addEventListener('click', cancel, { capture: true, once: true });
      win.setTimeout(() => win.removeEventListener('click', cancel, true), 0);
      let { vx, vy } = d;
      const step = () => {
        vx *= MOMENTUM_DECAY;
        vy *= MOMENTUM_DECAY;
        d.el.scrollTop -= vy;
        d.el.scrollLeft -= vx;
        if (Math.abs(vx) > 0.5 || Math.abs(vy) > 0.5) frame = win.requestAnimationFrame(step);
      };
      frame = win.requestAnimationFrame(step);
    },
    true,
  );
}
