import {
  FaceLandmarker,
  type NormalizedLandmark,
} from '@mediapipe/tasks-vision';

import loader from '@mediapipe/tasks-vision/vision_wasm_internal.js?url'
import binary from '@mediapipe/tasks-vision/vision_wasm_internal.wasm?url'

export interface LandmarkPoint2D {
  x: number;
  y: number;
}

export interface FaceMeshOverlay {
  oval: LandmarkPoint2D[];
  leftEye: LandmarkPoint2D[];
  rightEye: LandmarkPoint2D[];
  noseBridge: LandmarkPoint2D[];
  noseTip: LandmarkPoint2D;
  faceCenter: LandmarkPoint2D;
}

export interface ExtractedHeadPose {
  /** Mirrored nose screen coordinate [0..1] */
  screenX: number;
  /** Mirrored nose screen coordinate [0..1] */
  screenY: number;
  /** Distance-invariant yaw pose value (left < 0, right > 0) */
  poseX: number;
  /** Distance-invariant pitch pose value (up < 0, down > 0) */
  poseY: number;
  /** Approximate head yaw in degrees (negative = left, positive = right) */
  yawDeg: number;
  /** Approximate head pitch in degrees (negative = up, positive = down) */
  pitchDeg: number;
  /** Lightweight landmark overlay coordinates in mirrored space [0..1] */
  overlay: FaceMeshOverlay;
}

// Ordered MediaPipe FaceMesh indices for clean closed / polyline overlay drawing
const FACE_OVAL_INDICES = [
  10, 338, 297, 332, 284, 251, 389, 356, 454, 323, 361, 288, 397, 365, 379, 378,
  400, 377, 152, 148, 176, 149, 150, 136, 172, 58, 132, 93, 234, 127, 162, 21,
  54, 103, 67, 109, 10,
];

const LEFT_EYE_INDICES = [33, 246, 161, 160, 159, 158, 157, 173, 133, 155, 154, 153, 145, 144, 163, 7, 33];
const RIGHT_EYE_INDICES = [263, 466, 388, 387, 386, 385, 384, 398, 362, 382, 381, 380, 374, 373, 390, 249, 263];
const NOSE_BRIDGE_INDICES = [168, 6, 197, 195, 5, 4, 1];

const LOCAL_MODEL_PATH = import.meta.env.BASE_URL + 'mediapipe/face_landmarker.task';

function clamp(val: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, val));
}

function mapMirroredPoints(
  landmarks: NormalizedLandmark[],
  indices: number[],
): LandmarkPoint2D[] {
  const pts: LandmarkPoint2D[] = [];
  for (const idx of indices) {
    const lm = landmarks[idx];
    if (lm) {
      pts.push({ x: 1 - lm.x, y: lm.y });
    }
  }
  return pts;
}

export async function createMediaPipeFaceLandmarker(): Promise<{
  landmarker: FaceLandmarker;
  delegate: 'GPU' | 'CPU';
}> {
  const vision = { wasmLoaderPath: loader, wasmBinaryPath: binary };
  const create = (delegate: 'GPU' | 'CPU') => FaceLandmarker.createFromOptions(vision, {
    baseOptions: { modelAssetPath: LOCAL_MODEL_PATH, delegate },
    runningMode: 'VIDEO',
    numFaces: 1,
    minFaceDetectionConfidence: 0.55,
    minFacePresenceConfidence: 0.55,
    minTrackingConfidence: 0.55,
    outputFaceBlendshapes: false,
    outputFacialTransformationMatrixes: false,
  });
  const gpu = document.createElement('canvas').getContext('webgl2');
  if (gpu) {
    gpu.getExtension('WEBGL_lose_context')?.loseContext();
    try { return { landmarker: await create('GPU'), delegate: 'GPU' }; } catch { /* Retry on CPU when GPU initialization fails. */ }
  }
  return { landmarker: await create('CPU'), delegate: 'CPU' };
}

export function extractHeadPoseFromLandmarks(
  landmarks: NormalizedLandmark[],
): ExtractedHeadPose | null {
  const noseTip = landmarks[1];
  const forehead = landmarks[10];
  const chin = landmarks[152];
  const cheekA = landmarks[234];
  const cheekB = landmarks[454];
  const eyeOuterA = landmarks[33];
  const eyeOuterB = landmarks[263];

  if (
    !noseTip ||
    !forehead ||
    !chin ||
    !cheekA ||
    !cheekB ||
    !eyeOuterA ||
    !eyeOuterB
  ) {
    return null;
  }

  // Mirror X horizontally so coordinates match the CSS scale-x-[-1] camera preview
  const noseX = 1 - noseTip.x;
  const noseY = noseTip.y;

  const cheekAX = 1 - cheekA.x;
  const cheekBX = 1 - cheekB.x;
  const cheekCenterX = (cheekAX + cheekBX) * 0.5;
  const cheekCenterY = (cheekA.y + cheekB.y) * 0.5;

  const faceWidth3D = Math.max(
    0.04,
    Math.hypot(cheekBX - cheekAX, cheekB.z - cheekA.z),
  );

  const foreheadY = forehead.y;
  const chinY = chin.y;
  const faceHeight3D = Math.max(
    0.05,
    Math.hypot(chinY - foreheadY, chin.z - forehead.z),
  );
  const eyeMidY = (eyeOuterA.y + eyeOuterB.y) * 0.5;
  const faceMidY = (foreheadY + chinY) * 0.5;

  // Scale-invariant normalized yaw (negative = head turned left on mirrored screen, positive = right)
  const rawYawRatio = (noseX - cheekCenterX) / faceWidth3D;
  // Blend chin-to-forehead vertical nose ratio for steady pitch tracking (negative = up, positive = down)
  const rawPitchRatio =
    ((noseY - faceMidY) * 0.65 + (noseY - eyeMidY - 0.19 * faceHeight3D) * 0.35) /
    faceHeight3D;

  // Map natural ~15-deg turn onto ~0.038 threshold scale for compatibility with calibration & settings UI
  const poseX = rawYawRatio * 0.34;
  const poseY = rawPitchRatio * 0.44;

  const yawDeg = Math.round(
    (Math.asin(clamp(rawYawRatio * 2.5, -0.98, 0.98)) * 180) / Math.PI,
  );
  const pitchDeg = Math.round(
    (Math.asin(clamp(rawPitchRatio * 3.0, -0.98, 0.98)) * 180) / Math.PI,
  );

  return {
    screenX: noseX,
    screenY: noseY,
    poseX,
    poseY,
    yawDeg,
    pitchDeg,
    overlay: {
      oval: mapMirroredPoints(landmarks, FACE_OVAL_INDICES),
      leftEye: mapMirroredPoints(landmarks, LEFT_EYE_INDICES),
      rightEye: mapMirroredPoints(landmarks, RIGHT_EYE_INDICES),
      noseBridge: mapMirroredPoints(landmarks, NOSE_BRIDGE_INDICES),
      noseTip: { x: noseX, y: noseY },
      faceCenter: { x: cheekCenterX, y: cheekCenterY },
    },
  };
}

export function poseDeltaToDegrees(dx: number, dy: number): {
  yawDeg: number;
  pitchDeg: number;
} {
  const yawDeg = Math.round(
    (Math.asin(clamp((dx / 0.34) * 2.5, -0.98, 0.98)) * 180) / Math.PI,
  );
  const pitchDeg = Math.round(
    (Math.asin(clamp((dy / 0.44) * 3.0, -0.98, 0.98)) * 180) / Math.PI,
  );
  return { yawDeg, pitchDeg };
}
