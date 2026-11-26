// The photo the camera shim returns: a seed file (`options.photo`, a path under `seed/files/`) or the
// runtime's sample photo; with `options.webcam: true`, a frame from the visitor's webcam instead.
import { SAMPLE_PHOTO_URL, seedFileUrl, shimOptions } from '@tapframe/bridge-client';

export type Photo = { uri: string; width: number; height: number };

/** Used when the image's size can't be read in time. */
export const DEFAULT_SIZE = { width: 1080, height: 1440 };
const SIZE_TIMEOUT_MS = 1500;
const WEBCAM_TIMEOUT_MS = 3000;

export function samplePhotoUrl(): string {
  const photo = shimOptions('camera').photo;
  return typeof photo === 'string' && photo !== '' ? seedFileUrl(photo) : SAMPLE_PHOTO_URL;
}

export const webcamEnabled = () => shimOptions('camera').webcam === true;

/** The image's natural size, or `DEFAULT_SIZE`. */
export function imageSize(uri: string): Promise<{ width: number; height: number }> {
  return new Promise((resolve) => {
    let done = false;
    const finish = (size: { width: number; height: number }) => {
      if (done) return;
      done = true;
      clearTimeout(timer);
      resolve(size);
    };
    const timer = setTimeout(() => finish(DEFAULT_SIZE), SIZE_TIMEOUT_MS);
    try {
      const img = new Image();
      img.onload = () =>
        finish(
          img.naturalWidth > 0
            ? { width: img.naturalWidth, height: img.naturalHeight }
            : DEFAULT_SIZE,
        );
      img.onerror = () => finish(DEFAULT_SIZE);
      img.src = uri;
    } catch {
      finish(DEFAULT_SIZE);
    }
  });
}

/** A JPEG data URL of the video's current frame, or null when there is no frame yet. */
export function videoFrame(video: HTMLVideoElement): Photo | null {
  const width = video.videoWidth;
  const height = video.videoHeight;
  if (!width || !height) return null;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;
  ctx.drawImage(video, 0, 0, width, height);
  return { uri: canvas.toDataURL('image/jpeg', 0.9), width, height };
}

/** Opens the webcam (the browser asks the visitor first), grabs one frame and closes it again. */
async function webcamPhoto(): Promise<Photo | null> {
  const stream = await navigator.mediaDevices?.getUserMedia({ video: true });
  if (!stream) return null;
  try {
    const video = document.createElement('video');
    video.muted = true;
    video.playsInline = true;
    video.srcObject = stream;
    await Promise.race([video.play(), new Promise((r) => setTimeout(r, WEBCAM_TIMEOUT_MS))]);
    return videoFrame(video);
  } finally {
    for (const track of stream.getTracks()) track.stop();
  }
}

/** A webcam frame when enabled and available (from `video` if given), else the sample photo. */
export async function takePhoto(video?: HTMLVideoElement | null): Promise<Photo> {
  if (webcamEnabled()) {
    try {
      const frame = video ? videoFrame(video) : await webcamPhoto();
      if (frame) return frame;
    } catch {
      // no webcam, or the visitor said no: the sample photo
    }
  }
  const uri = samplePhotoUrl();
  return { uri, ...(await imageSize(uri)) };
}
