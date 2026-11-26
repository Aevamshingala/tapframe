// Test stand-in for `react`: elements are plain objects and hooks run once, synchronously.
export type Element = { type: unknown; props: Record<string, unknown> };
export type Ref<T> = ((value: T | null) => void) | { current: T | null } | null | undefined;

export const effects: (() => void | (() => void))[] = [];

export function createElement(
  type: unknown,
  props?: Record<string, unknown> | null,
  ...children: unknown[]
): Element {
  return { type, props: { ...props, children: children.length === 1 ? children[0] : children } };
}

export function forwardRef<T, P>(render: (props: P, ref: Ref<T>) => unknown) {
  return { forwardRef: true, render };
}

export function useImperativeHandle<T>(ref: Ref<T>, create: () => T) {
  if (typeof ref === 'function') ref(create());
  else if (ref) ref.current = create();
}

export function useEffect(effect: () => void | (() => void)) {
  effects.push(effect);
}

export function useRef<T>(initial: T) {
  return { current: initial };
}
