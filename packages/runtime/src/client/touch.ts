// client.js responsibility 7: touch emulation on fine pointers. React Native gets drag-to-scroll;
// Flutter gets its mouse pointer events converted to touch ones (Flutter only drag-scrolls on touch).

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

export function installTouch(win: Window, mode: 'drag-scroll' | 'pointer-touch'): void {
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

  if (mode === 'drag-scroll') installDragScroll(win);
  else installPointerTouch(win);
}

const POINTER_TYPES = ['pointerdown', 'pointermove', 'pointerup', 'pointercancel'] as const;

/**
 * Flutter: stop mouse pointer events in the capture phase and re-dispatch them on
 * `composedPath()[0]` (`target` is retargeted at shadow roots) as touch pointer events, same
 * coordinates. Only a primary-button press converts: a finger doesn't hover and has no other
 * buttons, so hover moves and other buttons are dropped.
 */
function installPointerTouch(win: Window): void {
  const Pointer = (win as Window & typeof globalThis).PointerEvent;
  if (!Pointer) return;
  // Where the active press last dispatched; undefined while no press is active.
  let pressed: EventTarget | undefined;

  const send = (type: string, e: PointerEvent, target: EventTarget, up = false) => {
    // The finger touches the screen from down to the last move; up and cancel lift it.
    const lifted = type === 'pointerup' || type === 'pointercancel';
    target.dispatchEvent(
      new Pointer(type, {
        bubbles: true,
        cancelable: type !== 'pointercancel',
        composed: true,
        view: win,
        clientX: e.clientX,
        clientY: e.clientY,
        screenX: e.screenX,
        screenY: e.screenY,
        ctrlKey: e.ctrlKey,
        shiftKey: e.shiftKey,
        altKey: e.altKey,
        metaKey: e.metaKey,
        button: up ? 0 : e.button,
        buttons: lifted ? 0 : 1,
        pressure: lifted ? 0 : 0.5,
        width: 1,
        height: 1,
        pointerId: 1,
        pointerType: 'touch',
        isPrimary: true,
      }),
    );
  };

  const convert = (e: PointerEvent) => {
    if (e.pointerType !== 'mouse') return;
    e.stopImmediatePropagation();
    const target = e.composedPath()[0] ?? e.target ?? win;
    if (e.type === 'pointerdown') {
      if (e.button !== 0) return;
      // A press whose release we never saw (e.g. released outside the frame) ends first.
      if (pressed) send('pointercancel', e, pressed);
      pressed = target;
      send('pointerdown', e, target);
    } else if (!pressed) {
      return;
    } else if (e.type === 'pointermove' && !(e.buttons & 1)) {
      // The primary button was released where we couldn't see it: lift the finger here.
      send('pointerup', e, target, true);
      pressed = undefined;
    } else {
      send(e.type, e, target);
      pressed = e.type === 'pointermove' ? target : undefined;
    }
  };
  for (const type of POINTER_TYPES) win.addEventListener(type, convert as EventListener, true);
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
