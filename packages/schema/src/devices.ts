import * as z from 'zod';
import { PlatformLook } from './manifest.js';

const px = z.number().int().nonnegative();

// One entry in packages/devices/devices.json. Sizes are CSS px.
export const DevicePreset = z.object({
  look: PlatformLook,
  width: px, // visible app area, including the status bar
  height: px,
  statusBar: px,
  bottomBar: px,
  cornerRadius: px,
  frameWidth: px, // outer size of the drawn phone
  frameHeight: px,
  screenOffset: z.object({ x: px, y: px }), // top-left of the screen inside the frame
});
export type DevicePreset = z.infer<typeof DevicePreset>;

export const Devices = z.record(z.string(), DevicePreset);
export type Devices = z.infer<typeof Devices>;
