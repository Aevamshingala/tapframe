// Stage, screen and iframe geometry (spec › Player › Lifecycle step 5, Scaling, Controls › rotate).
import type { DevicePreset } from '@tapframe/schema';

export type Rect = { x: number; y: number; w: number; h: number };

export type Layout = {
  /** Fixed-size box the frame is drawn in, before scaling (CSS px). */
  stage: { w: number; h: number };
  /** Screen area inside the stage. */
  screen: Rect;
  /** Iframe inside the screen area. Width = device width, height = device height − status bar − bottom bar. */
  iframe: Rect;
  statusBar: number;
  bottomBar: number;
  framed: boolean;
  rotated: boolean;
};

/**
 * Portrait: status bar on top, bottom bar below the iframe. Rotated: the iframe's width and height
 * swap; the status bar is hidden and the bottom bar becomes a strip on the right, like a phone in
 * landscape. The frame drawing is rotated −90°, so the screen moves to (offset.y, offset.x).
 */
export function layout(preset: DevicePreset, framed: boolean, rotated: boolean): Layout {
  const { width: W, height: H, statusBar: sb, bottomBar: bb } = preset;
  const appH = H - sb - bb;
  const fw = framed ? preset.frameWidth : W;
  const fh = framed ? preset.frameHeight : H;
  const o = framed ? preset.screenOffset : { x: 0, y: 0 };
  if (!rotated) {
    return {
      stage: { w: fw, h: fh },
      screen: { x: o.x, y: o.y, w: W, h: H },
      iframe: { x: 0, y: sb, w: W, h: appH },
      statusBar: sb,
      bottomBar: bb,
      framed,
      rotated,
    };
  }
  return {
    stage: { w: fh, h: fw },
    screen: { x: o.y, y: o.x, w: H, h: W },
    iframe: { x: sb, y: 0, w: appH, h: W },
    statusBar: sb,
    bottomBar: bb,
    framed,
    rotated,
  };
}

/**
 * `scale = hostWidth / stageWidth` for `fit` (in fullscreen also limited by the height), or the
 * number from the attribute. Returns the scale and the host height (`stage height × scale`).
 */
export function computeScale(
  stage: { w: number; h: number },
  host: { w: number; h: number },
  scale: 'fit' | number,
  fullscreen = false,
): { scale: number; height: number } {
  let s: number;
  if (scale !== 'fit') s = scale;
  else if (host.w <= 0) s = 1;
  else {
    s = host.w / stage.w;
    if (fullscreen && host.h > 0) s = Math.min(s, host.h / stage.h);
  }
  return { scale: s, height: Math.round(stage.h * s * 100) / 100 };
}
