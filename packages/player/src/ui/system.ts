// System UI the player draws over the app (spec › Acting out bridge messages). Every string comes
// from the demo, so it is only ever set as textContent, never as HTML.
import { ICONS } from './icons.js';

export type Insets = { top: number; bottom: number };

const el = <K extends keyof HTMLElementTagNameMap>(
  tag: K,
  cls?: string,
  text?: string,
): HTMLElementTagNameMap[K] => {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text !== undefined) e.textContent = text;
  return e;
};

/** Icons only as small inline images: a data: URL never makes the host page fetch from elsewhere. */
const SAFE_ICON = /^data:image\/(png|jpeg|gif|webp);base64,[A-Za-z0-9+/=]+$/;
export const isSafeIcon = (v: unknown): v is string =>
  typeof v === 'string' && v.length <= 200_000 && SAFE_ICON.test(v);

/** Banner below the status bar; auto-hides after 4 s; tap to dismiss. */
export function showBanner(
  layer: HTMLElement,
  insets: Insets,
  title: string,
  body: string,
  icon?: string,
): void {
  const banner = el('div', 'banner');
  banner.setAttribute('role', 'status');
  banner.style.top = `${insets.top + 8}px`;
  if (isSafeIcon(icon)) {
    const img = el('img');
    img.alt = '';
    img.src = icon;
    banner.append(img);
  }
  const text = el('div');
  text.append(el('b', undefined, title), el('span', undefined, body));
  banner.append(text);
  layer.append(banner);
  requestAnimationFrame(() => requestAnimationFrame(() => banner.classList.add('in')));
  const hide = () => {
    banner.classList.remove('in');
    setTimeout(() => banner.remove(), 300);
  };
  const timer = setTimeout(hide, 4000);
  banner.addEventListener('click', () => {
    clearTimeout(timer);
    hide();
  });
}

/** Toast near the bottom for 2.5 s. */
export function showToast(layer: HTMLElement, insets: Insets, text: string): void {
  const toast = el('div', 'toast', text);
  toast.setAttribute('role', 'status');
  toast.style.bottom = `${insets.bottom + 48}px`;
  layer.append(toast);
  setTimeout(() => toast.remove(), 2500);
}

/** White shutter flash over the viewport for 150 ms. */
export function flash(layer: HTMLElement): Promise<void> {
  const f = el('div', 'flash');
  layer.append(f);
  requestAnimationFrame(() => (f.style.opacity = '0'));
  return new Promise((resolve) =>
    setTimeout(() => {
      f.remove();
      resolve();
    }, 150),
  );
}

/** A modal over the screen. `close(value)` removes it and resolves once. */
function modal<T>(layer: HTMLElement, centered: boolean, cancelValue: T) {
  const scrim = el('div', centered ? 'scrim center' : 'scrim');
  let done: (v: T) => void = () => undefined;
  const result = new Promise<T>((resolve) => (done = resolve));
  let closed = false;
  const close = (v: T) => {
    if (closed) return;
    closed = true;
    scrim.remove();
    done(v);
  };
  scrim.addEventListener('click', (e) => {
    if (e.target === scrim) close(cancelValue);
  });
  layer.append(scrim);
  return { scrim, result, close, cancel: () => close(cancelValue) };
}

export type Modal<T> = { result: Promise<T>; cancel: () => void };

export function shareSheet(
  layer: HTMLElement,
  insets: Insets,
  payload: { title?: string; text?: string; url?: string },
): Modal<'shared' | 'dismissed'> {
  const m = modal<'shared' | 'dismissed'>(layer, false, 'dismissed');
  const sheet = el('div', 'sheet');
  sheet.setAttribute('role', 'dialog');
  sheet.setAttribute('aria-label', 'Share');
  sheet.style.paddingBottom = `${insets.bottom + 18}px`;
  sheet.append(el('div', 'title', payload.title || 'Share'));
  const preview = payload.text || payload.url;
  if (preview) sheet.append(el('div', undefined, preview));
  const copy = el('button', 'primary', 'Copy link');
  const close = el('button', undefined, 'Close');
  copy.addEventListener('click', () => {
    const value = payload.url || payload.text || '';
    void navigator.clipboard?.writeText(value).catch(() => undefined);
    m.close('shared');
  });
  close.addEventListener('click', () => m.close('dismissed'));
  sheet.append(copy, close);
  m.scrim.append(sheet);
  return m;
}

export function purchaseSheet(
  layer: HTMLElement,
  insets: Insets,
  payload: { title: string; price: string },
): Modal<'purchased' | 'cancelled'> {
  const m = modal<'purchased' | 'cancelled'>(layer, false, 'cancelled');
  const sheet = el('div', 'sheet');
  sheet.setAttribute('role', 'dialog');
  sheet.setAttribute('aria-label', 'Purchase');
  sheet.style.paddingBottom = `${insets.bottom + 18}px`;
  const buy = el('button', 'primary', 'Buy');
  const cancel = el('button', undefined, 'Cancel');
  sheet.append(el('div', 'title', payload.title), el('div', 'price', payload.price), buy, cancel);
  buy.addEventListener('click', () => {
    if (buy.disabled) return;
    buy.disabled = true;
    cancel.disabled = true;
    buy.textContent = '';
    buy.append(el('span', 'spinner'));
    buy.setAttribute('aria-label', 'Purchasing');
    setTimeout(() => {
      buy.innerHTML = ICONS.check; // static markup, no demo data
      buy.setAttribute('aria-label', 'Purchased');
      setTimeout(() => m.close('purchased'), 500);
    }, 1000);
  });
  cancel.addEventListener('click', () => m.close('cancelled'));
  m.scrim.append(sheet);
  return m;
}

export function biometricDialog(
  layer: HTMLElement,
  look: 'android' | 'ios',
  reason: string,
): Modal<boolean> {
  const m = modal<boolean>(layer, true, false);
  const dialog = el('div', 'dialog');
  dialog.setAttribute('role', 'dialog');
  dialog.setAttribute('aria-label', look === 'ios' ? 'Face ID' : 'Fingerprint');
  const bio = el('button', 'bio');
  bio.innerHTML = look === 'ios' ? ICONS.face : ICONS.fingerprint; // static markup
  bio.setAttribute('aria-label', look === 'ios' ? 'Look at the screen' : 'Touch the sensor');
  const cancel = el('button', 'cancel', 'Cancel');
  dialog.append(el('div', undefined, reason), bio, cancel);
  bio.addEventListener('click', () => m.close(true));
  cancel.addEventListener('click', () => m.close(false));
  m.scrim.append(dialog);
  return m;
}
