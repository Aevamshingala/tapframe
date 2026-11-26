// The little of `react` and `react-native` the component shims use. Both stay external in the build
// and the app's own copies run (spec › Prebuilt shims), so no types package is needed.
declare module 'react' {
  export type Ref<T> = ((value: T | null) => void) | { current: T | null } | null | undefined;
  export function createElement(
    type: unknown,
    props?: Record<string, unknown> | null,
    ...children: unknown[]
  ): unknown;
  export function forwardRef<T, P>(render: (props: P, ref: Ref<T>) => unknown): unknown;
  export function useImperativeHandle<T>(ref: Ref<T>, create: () => T, deps?: unknown[]): void;
  export function useEffect(effect: () => void | (() => void), deps?: unknown[]): void;
  export function useRef<T>(initial: T): { current: T };
}

declare module 'react-native' {
  export const View: unknown;
  export const Image: unknown;
  export const Text: unknown;
  export const Pressable: unknown;
  export const StyleSheet: { absoluteFillObject: Record<string, unknown> };
}
