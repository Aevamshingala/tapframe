// client.js responsibilities 8 and 10: phone-feel CSS and look-font aliases.
import type { PlatformLook } from '@tapframe/schema';

export const FONT_DIR = '/__tapframe/fonts/';

/** Family names aliased to the look font. Never `system-ui` or `sans-serif` (Spike 1). */
export const FONT_ALIASES = [
  '-apple-system',
  'BlinkMacSystemFont',
  'Segoe UI',
  'Roboto',
  'Helvetica Neue',
  'Helvetica',
  'Arial',
] as const;

const LOOK_FONT: Record<PlatformLook, string> = { android: 'roboto', ios: 'inter' };

// Same subsets and ranges as the shipped files (@fontsource-variable, latin + latin-ext).
const SUBSETS: [file: string, range: string][] = [
  [
    'latin-ext',
    'U+0100-02BA,U+02BD-02C5,U+02C7-02CC,U+02CE-02D7,U+02DD-02FF,U+0304,U+0308,U+0329,U+1D00-1DBF,U+1E00-1E9F,U+1EF2-1EFF,U+2020,U+20A0-20AB,U+20AD-20C0,U+2113,U+2C60-2C7F,U+A720-A7FF',
  ],
  [
    'latin',
    'U+0000-00FF,U+0131,U+0152-0153,U+02BB-02BC,U+02C6,U+02DA,U+02DC,U+0304,U+0308,U+0329,U+2000-206F,U+20AC,U+2122,U+2191,U+2193,U+2212,U+2215,U+FEFF,U+FFFD',
  ],
];

export function fontFaceCss(look: PlatformLook): string {
  const font = LOOK_FONT[look] ?? LOOK_FONT.android;
  return FONT_ALIASES.flatMap((family) =>
    SUBSETS.map(
      ([subset, range]) =>
        `@font-face{font-family:"${family}";src:url(${FONT_DIR}${font}-${subset}.woff2) format("woff2");font-weight:100 900;font-style:normal;font-display:block;unicode-range:${range}}`,
    ),
  ).join('');
}

// Phones draw no scrollbars (only a brief overlay indicator), so desktop scrollbars are hidden:
// `scrollbar-width` for Firefox and Chromium 121+, `::-webkit-scrollbar` for Safari. Scrolling
// itself (wheel, drag, keyboard) is unchanged.
export const PHONE_CSS =
  'html,body{overscroll-behavior:none}' +
  'html,*{scrollbar-width:none}' +
  '::-webkit-scrollbar{display:none}' +
  '*{-webkit-tap-highlight-color:transparent}' +
  'html{-webkit-user-select:none;user-select:none}' +
  'input,textarea{-webkit-user-select:text;user-select:text}';
