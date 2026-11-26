// `camera` shim → expo-camera and expo-image-picker (one file for both, spec › Shims). Capturing or
// picking tells the player (`camera.capture`, it flashes the shutter) and returns the sample photo:
// `options.photo` from seed/files/, else the runtime's `/__tapframe/samples/photo.jpg`. With
// `options.webcam: true`, capturing uses the visitor's webcam once the browser has asked them;
// picking from the library always returns the sample photo.
import { request } from '@tapframe/bridge-client';
import { createElement, forwardRef, useEffect, useImperativeHandle, useRef, type Ref } from 'react';
import { Image, StyleSheet, View } from 'react-native';
import { asyncFn, isObject, syncFn } from '../lib/fn.js';
import { imageSize, samplePhotoUrl, takePhoto, webcamEnabled, type Photo } from '../lib/photo.js';
import { permissionFn, permissionHook } from '../lib/permissions.js';

const CAMERA = 'expo-camera';
const PICKER = 'expo-image-picker';

export { PermissionStatus } from '../lib/permissions.js';

// expo-image-picker

export const MediaTypeOptions = { All: 'All', Videos: 'Videos', Images: 'Images' } as const;
export const CameraType = { front: 'front', back: 'back' } as const;

const asset = (photo: Photo) => ({
  assetId: null,
  uri: photo.uri,
  width: photo.width,
  height: photo.height,
  type: 'image' as const,
  fileName: 'photo.jpg',
  mimeType: 'image/jpeg',
  fileSize: undefined,
  exif: null,
  base64: null,
  duration: null,
});

type PickerResult =
  { canceled: false; assets: ReturnType<typeof asset>[] } | { canceled: true; assets: null };

const cancelled = (): PickerResult => ({ canceled: true, assets: null });

export const launchCameraAsync = asyncFn(
  PICKER,
  'launchCameraAsync',
  async (): Promise<PickerResult> => {
    await request('camera.capture', { source: 'camera' });
    return { canceled: false, assets: [asset(await takePhoto())] };
  },
  cancelled,
);

export const launchImageLibraryAsync = asyncFn(
  PICKER,
  'launchImageLibraryAsync',
  async (): Promise<PickerResult> => {
    await request('camera.capture', { source: 'library' });
    const uri = samplePhotoUrl();
    return { canceled: false, assets: [asset({ uri, ...(await imageSize(uri)) })] };
  },
  cancelled,
);

export const getPendingResultAsync = asyncFn(
  PICKER,
  'getPendingResultAsync',
  () => [],
  () => [],
);

export const requestMediaLibraryPermissionsAsync = permissionFn(
  PICKER,
  'requestMediaLibraryPermissionsAsync',
);
export const getMediaLibraryPermissionsAsync = permissionFn(
  PICKER,
  'getMediaLibraryPermissionsAsync',
);
export const useMediaLibraryPermissions = permissionHook(
  PICKER,
  'useMediaLibraryPermissions',
  'MediaLibrary',
);

// Both packages: the same camera permission.

const BOTH = `${CAMERA}|${PICKER}`;
export const requestCameraPermissionsAsync = permissionFn(BOTH, 'requestCameraPermissionsAsync');
export const getCameraPermissionsAsync = permissionFn(BOTH, 'getCameraPermissionsAsync');
export const useCameraPermissions = permissionHook(BOTH, 'useCameraPermissions', 'Camera');

// expo-camera

export const useMicrophonePermissions = permissionHook(
  CAMERA,
  'useMicrophonePermissions',
  'Microphone',
);

export const Camera = {
  requestCameraPermissionsAsync,
  getCameraPermissionsAsync,
  requestMicrophonePermissionsAsync: permissionFn(CAMERA, 'requestMicrophonePermissionsAsync'),
  getMicrophonePermissionsAsync: permissionFn(CAMERA, 'getMicrophonePermissionsAsync'),
};

type CameraViewProps = {
  style?: unknown;
  children?: unknown;
  onCameraReady?: () => void;
  [key: string]: unknown;
};

export type CameraViewHandle = {
  takePictureAsync(options?: { base64?: boolean }): Promise<Photo & { format: 'jpg' }>;
  pausePreview(): Promise<void>;
  resumePreview(): Promise<void>;
  getAvailablePictureSizesAsync(): Promise<string[]>;
};

const FILL = { ...StyleSheet.absoluteFillObject };
const VIDEO_STYLE = {
  position: 'absolute',
  inset: 0,
  width: '100%',
  height: '100%',
  objectFit: 'cover',
};

const takePicture = asyncFn(
  CAMERA,
  'takePictureAsync',
  async (video: HTMLVideoElement | null) => {
    await request('camera.capture', { source: 'camera' });
    return { ...(await takePhoto(video)), format: 'jpg' as const };
  },
  () => ({ uri: samplePhotoUrl(), width: 0, height: 0, format: 'jpg' as const }),
);

/**
 * The preview: the sample photo filling the view's box, or the live webcam with `options.webcam`.
 * The ref has `takePictureAsync`.
 */
function CameraViewRender(props: CameraViewProps, ref: Ref<CameraViewHandle>) {
  const p = isObject(props) ? props : {};
  const video = useRef<HTMLVideoElement | null>(null);
  const webcam = webcamEnabled();

  useImperativeHandle(ref, () => ({
    takePictureAsync: () => takePicture(video.current),
    pausePreview: async () => void video.current?.pause(),
    resumePreview: async () => void video.current?.play().catch(() => {}),
    getAvailablePictureSizesAsync: async () => [],
  }));

  useEffect(() => {
    let stop = () => {};
    let cancelledEffect = false;
    const ready = () => {
      try {
        if (typeof p.onCameraReady === 'function') p.onCameraReady();
      } catch {
        // the app's callback failed
      }
    };
    if (!webcam) {
      ready();
    } else {
      navigator.mediaDevices
        ?.getUserMedia({ video: true })
        .then((stream) => {
          stop = () => stream.getTracks().forEach((t) => t.stop());
          if (cancelledEffect) return stop();
          if (video.current) {
            video.current.srcObject = stream;
            void video.current.play().catch(() => {});
          }
          ready();
        })
        .catch(ready);
    }
    return () => {
      cancelledEffect = true;
      stop();
    };
  }, [webcam]);

  const preview = webcam
    ? createElement('video', {
        ref: video,
        autoPlay: true,
        muted: true,
        playsInline: true,
        style: VIDEO_STYLE,
      })
    : createElement(Image, {
        source: { uri: samplePhotoUrl() },
        resizeMode: 'cover',
        style: FILL,
      });
  return createElement(
    View,
    { style: [{ overflow: 'hidden', backgroundColor: '#000' }, p.style] },
    preview,
    p.children,
  );
}

export const CameraView = forwardRef(syncFn(CAMERA, 'CameraView', CameraViewRender, () => null));
