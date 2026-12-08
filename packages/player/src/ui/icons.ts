// Inline SVG icons (24×24 viewBox, generic shapes drawn for Tapframe; no brand artwork).
const svg = (d: string) =>
  `<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="${d}"/></svg>`;

export const ICONS = {
  play: svg('M8 5v14l11-7z'),
  restart: svg('M12 5V1L7 6l5 5V7a5 5 0 1 1-5 5H5a7 7 0 1 0 7-7z'),
  back: svg('M20 11H7.8l5.6-5.6L12 4l-8 8 8 8 1.4-1.4L7.8 13H20z'),
  rotate: svg(
    'M16.5 2.5 15 4l2 2h-4a6 6 0 0 0-6 6h2a4 4 0 0 1 4-4h4l-2 2 1.5 1.5L21 7zM6 14H4v6a2 2 0 0 0 2 2h8v-2H6z',
  ),
  device: svg(
    'M16 1H8a3 3 0 0 0-3 3v16a3 3 0 0 0 3 3h8a3 3 0 0 0 3-3V4a3 3 0 0 0-3-3zm1 17H7V5h10zm-5 4a1 1 0 1 1 0-2 1 1 0 0 1 0 2z',
  ),
  fullscreen: svg('M7 14H5v5h5v-2H7zm-2-4h2V7h3V5H5zm12 7h-3v2h5v-5h-2zM14 5v2h3v3h2V5z'),
  signal: svg('M2 22h20V2z'),
  wifi: svg('M12 21 1 9a16 16 0 0 1 22 0z'),
  battery: svg('M16 4h-2V2h-4v2H8a1 1 0 0 0-1 1v16a1 1 0 0 0 1 1h8a1 1 0 0 0 1-1V5a1 1 0 0 0-1-1z'),
  location: svg(
    'M12 2a7 7 0 0 0-7 7c0 5 7 13 7 13s7-8 7-13a7 7 0 0 0-7-7zm0 9.5a2.5 2.5 0 1 1 0-5 2.5 2.5 0 0 1 0 5z',
  ),
  vibrate: svg(
    'M0 15h2V9H0zm3 2h2V7H3zm19-8v6h2V9zm-3 8h2V7h-2zM16.5 3h-9A1.5 1.5 0 0 0 6 4.5v15A1.5 1.5 0 0 0 7.5 21h9a1.5 1.5 0 0 0 1.5-1.5v-15A1.5 1.5 0 0 0 16.5 3zM16 19H8V5h8z',
  ),
  fingerprint: svg(
    'M12 2a9 9 0 0 0-9 9h2a7 7 0 0 1 14 0c0 3-1 5-2 7l1.7 1c1.3-2.3 2.3-5 2.3-8a9 9 0 0 0-9-9zm0 4a5 5 0 0 0-5 5c0 2.6-.6 4.6-2 6.5l1.6 1.2C8.3 16.4 9 14 9 11a3 3 0 0 1 6 0c0 4-1.2 7.4-3 10l1.7 1.1C15.7 19.2 17 15.3 17 11a5 5 0 0 0-5-5zm-1 5c0 3.6-1 6.4-3.2 9l1.5 1.3C11.8 18.4 13 15 13 11z',
  ),
  face: svg(
    'M4 4h4V2H4a2 2 0 0 0-2 2v4h2zm16-2h-4v2h4v4h2V4a2 2 0 0 0-2-2zM4 16H2v4a2 2 0 0 0 2 2h4v-2H4zm16 4h-4v2h4a2 2 0 0 0 2-2v-4h-2zM9 9h2v3H9zm4 0h2v3h-2zm-4.5 6.5 1-1.5a4 4 0 0 0 5 0l1 1.5a5.8 5.8 0 0 1-7 0z',
  ),
  navBack: svg('M17 5v14L6 12z'),
  navHome: svg('M12 5a7 7 0 1 0 0 14 7 7 0 0 0 0-14z'),
  navRecents: svg('M6 6h12v12H6z'),
  check: svg('M9 16.2 4.8 12l-1.4 1.4L9 19 21 7l-1.4-1.4z'),
  close: svg(
    'M19 6.4 17.6 5 12 10.6 6.4 5 5 6.4l5.6 5.6L5 17.6 6.4 19l5.6-5.6 5.6 5.6 1.4-1.4-5.6-5.6z',
  ),
} as const;
