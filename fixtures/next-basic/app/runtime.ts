// The runtime origin: `tapframe serve-runtime` (port 4291) unless NEXT_PUBLIC_TAPFRAME_RUNTIME says
// otherwise. It must not be this app's origin (spec › Player › Error codes, same-origin-runtime).
export const RUNTIME_ORIGIN = process.env.NEXT_PUBLIC_TAPFRAME_RUNTIME ?? 'http://localhost:4291';
