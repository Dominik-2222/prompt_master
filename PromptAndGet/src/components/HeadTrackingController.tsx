import { Settings, Video, VideoOff } from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { useAccessibility } from '../accessibility-context';
import { HeadCalibrationModal, type LiveHeadSample } from './HeadCalibrationModal';

type CameraStatus = 'idle' | 'starting' | 'active' | 'denied' | 'unavailable';
type GestureType = 'left' | 'right' | 'down' | 'up';

const SAMPLE_W = 96;
const SAMPLE_H = 72;

const CONTROL_SELECTOR =
  'button, a[href], input:not([type="hidden"]), select, textarea, [role="button"], [role="radio"], [role="tab"], label[data-nav-file="true"]';

function getOrderedNavElements(): HTMLElement[] {
  const nodes = Array.from(document.querySelectorAll<HTMLElement>('[data-nav-key]')).filter(
    (el) => !el.closest('[inert]') && el.getClientRects().length > 0,
  );
  return nodes.sort((a, b) => Number(a.dataset.navKey || '0') - Number(b.dataset.navKey || '0'));
}

function getWindowControls(container: HTMLElement): HTMLElement[] {
  const all = Array.from(container.querySelectorAll<HTMLElement>(CONTROL_SELECTOR));
  return all.filter((el) => {
    if (el.classList.contains('sr-only')) return false;
    if (el.closest('[inert]') || el.getClientRects().length === 0) return false;
    if ((el as HTMLButtonElement | HTMLInputElement).disabled) return false;
    if (el.matches(':disabled') || el.getAttribute('aria-disabled') === 'true') return false;
    if (el.closest('[aria-hidden="true"]')) return false;
    return true;
  });
}

function clearGestureHighlight() {
  document.querySelectorAll<HTMLElement>('[data-gesture-selected="true"]').forEach((el) => {
    el.removeAttribute('data-gesture-selected');
  });
}

function cycleSelectElement(selectEl: HTMLSelectElement) {
  if (selectEl.options.length === 0) return;
  const options = Array.from(selectEl.options).filter(option => !option.disabled && !option.closest('optgroup:disabled'));
  if (!options.length) return;
  const nextIndex = (options.findIndex(option => option.value === selectEl.value) + 1) % options.length;
  const nextValue = options[nextIndex].value;
  const setter = Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value')?.set;
  if (setter) {
    setter.call(selectEl, nextValue);
  } else {
    selectEl.value = nextValue;
  }
  selectEl.dispatchEvent(new Event('change', { bubbles: true }));
}

function activateControl(el: HTMLElement) {
  if (el instanceof HTMLSelectElement) {
    el.focus();
    const withPicker = el as HTMLSelectElement & { showPicker?: () => void };
    if (typeof withPicker.showPicker === 'function') {
      try {
        withPicker.showPicker();
        return;
      } catch {
        // Browsers often block showPicker without direct mouse/key activation; fall back to cycling option cleanly
      }
    }
    cycleSelectElement(el);
    return;
  }

  if (
    el instanceof HTMLInputElement &&
    el.type !== 'checkbox' &&
    el.type !== 'radio' &&
    el.type !== 'submit' &&
    el.type !== 'button'
  ) {
    el.focus();
    return;
  }

  if (el instanceof HTMLTextAreaElement) {
    el.focus();
    return;
  }

  el.click();
}

export function HeadTrackingController() {
  const {
    settings,
    setHeadTrackingEnabled,
    saveHeadCalibration,
    resetHeadCalibration,
    headCalibrationOpen,
    openHeadCalibration,
    closeHeadCalibration,
    headTrackingCalibrateNonce,
    triggerHeadTrackingRecalibrate,
    currentPath,
    navigate,
  } = useAccessibility();

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const requestId = useRef(0);
  const streamRef = useRef<MediaStream | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const prevLumaRef = useRef<Uint8Array | null>(null);

  const [previewStream, setPreviewStream] = useState<MediaStream | null>(null);
  const [status, setStatus] = useState<CameraStatus>('idle');
  const [faceVisible, setFaceVisible] = useState<boolean>(false);
  const [lastGestureText, setLastGestureText] = useState<string | null>(null);
  const [selectedKey, setSelectedKey] = useState<string | null>(null);
  const [insideBoxKey, setInsideBoxKey] = useState<string | null>(null);
  const [childIndex, setChildIndex] = useState<number>(0);
  const [liveSample, setLiveSample] = useState<LiveHeadSample>({
    x: 0.5,
    y: 0.44,
    dx: 0,
    dy: 0,
    faceVisible: false,
  });

  const selectedKeyRef = useRef<string | null>(null);
  const insideBoxKeyRef = useRef<string | null>(null);
  const childIndexRef = useRef<number>(0);
  const gestureNoticeTimerRef = useRef<number | null>(null);

  // Adaptive resting baseline & noise-filtered face centroid refs
  const rawAnchorRef = useRef<{ x: number; y: number } | null>(null);
  const smoothFaceRef = useRef<{ x: number; y: number } | null>(null);
  const baselineRef = useRef<{ x: number; y: number } | null>(null);
  const baselineSamplesRef = useRef<{ x: number; y: number }[]>([]);
  const gestureLockRef = useRef<{ locked: boolean; triggeredAt: number }>({
    locked: false,
    triggeredAt: 0,
  });

  // shortcut: the supplied local skin/motion heuristic depends on lighting and background. Upgrade to offline landmarks if pilot tests need broader reliability.
  // Apply visual highlight for either outer okienko (Level 1) or inner interactive control (Level 2)
  useEffect(() => {
    selectedKeyRef.current = selectedKey;
    insideBoxKeyRef.current = insideBoxKey;
    childIndexRef.current = childIndex;

    clearGestureHighlight();

    if (insideBoxKey) {
      const container = document.querySelector<HTMLElement>(`[data-nav-key="${insideBoxKey}"]`);
      if (container) {
        const controls = getWindowControls(container);
        if (controls.length > 0) {
          const safeIdx = Math.max(0, Math.min(childIndex, controls.length - 1));
          const activeChild = controls[safeIdx];
          activeChild.setAttribute('data-gesture-selected', 'true');
          activeChild.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
          return;
        }
      }
    }

    if (selectedKey) {
      const target = document.querySelector<HTMLElement>(`[data-nav-key="${selectedKey}"]`);
      if (target) {
        target.setAttribute('data-gesture-selected', 'true');
        target.scrollIntoView({ behavior: 'smooth', block: 'center' });
      }
    }
  }, [selectedKey, insideBoxKey, childIndex]);

  useEffect(() => {
    const frame = window.requestAnimationFrame(() => {
      setSelectedKey(null);
      setInsideBoxKey(null);
      setChildIndex(0);
      clearGestureHighlight();
    });
    return () => window.cancelAnimationFrame(frame);
  }, [currentPath]);

  const stopCamera = useCallback(() => {
    requestId.current += 1;
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
    setPreviewStream(null);
    rawAnchorRef.current = null;
    smoothFaceRef.current = null;
    baselineRef.current = null;
    baselineSamplesRef.current = [];
    prevLumaRef.current = null;
    gestureLockRef.current = { locked: false, triggeredAt: 0 };
    clearGestureHighlight();
    setSelectedKey(null);
    setInsideBoxKey(null);
    setChildIndex(0);
    setFaceVisible(false);
    setLastGestureText(null);
  }, []);

  const resetBaseline = useCallback(() => {
    baselineRef.current = null;
    baselineSamplesRef.current = [];
    gestureLockRef.current = { locked: false, triggeredAt: 0 };
  }, []);

  useEffect(() => {
    resetBaseline();
  }, [headTrackingCalibrateNonce, resetBaseline]);

  useEffect(() => () => {
    if (gestureNoticeTimerRef.current !== null) window.clearTimeout(gestureNoticeTimerRef.current);
  }, []);

  const startCamera = useCallback(async () => {
    if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
      setStatus('unavailable');
      return;
    }

    stopCamera();
    const requested = requestId.current;
    setStatus('starting');

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: {
          facingMode: 'user',
          width: { ideal: 320 },
          height: { ideal: 240 },
        },
        audio: false,
      });

      if (requestId.current !== requested) {
        stream.getTracks().forEach(track => track.stop());
        return;
      }
      streamRef.current = stream;
      setPreviewStream(stream);
      stream.getVideoTracks()[0]?.addEventListener('ended', () => {
        if (requestId.current === requested) {
          stopCamera();
          setStatus('unavailable');
        }
      }, { once: true });

      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        await videoRef.current.play().catch(() => {});
      }

      if (requestId.current === requested) setStatus('active');
    } catch (err) {
      if (requestId.current !== requested) return;
      const name = err instanceof DOMException ? err.name : '';
      if (name === 'NotAllowedError' || name === 'PermissionDeniedError' || name === 'SecurityError') {
        setStatus('denied');
      } else {
        setStatus('unavailable');
      }
    }
  }, [stopCamera]);

  useEffect(() => {
    if (!settings.headTrackingEnabled) return;
    const frame = window.requestAnimationFrame(() => void startCamera());
    return () => {
      window.cancelAnimationFrame(frame);
      stopCamera();
    };
  }, [settings.headTrackingEnabled, startCamera, stopCamera]);

  useEffect(() => {
    if (status === 'active' && videoRef.current && streamRef.current) {
      if (videoRef.current.srcObject !== streamRef.current) {
        videoRef.current.srcObject = streamRef.current;
        videoRef.current.play().catch(() => {});
      }
    }
  }, [status]);

  // Keyboard shortcut 'c' to reset neutral head resting posture
  useEffect(() => {
    if (!settings.headTrackingEnabled) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      const active = document.activeElement as HTMLElement | null;
      if (
        active &&
        (active.tagName === 'INPUT' ||
          active.tagName === 'TEXTAREA' ||
          active.tagName === 'SELECT' ||
          active.isContentEditable)
      ) {
        return;
      }
      if (e.key === 'c' || e.key === 'C') {
        e.preventDefault();
        resetBaseline();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [settings.headTrackingEnabled, resetBaseline]);

  const showNotice = useCallback((text: string) => {
    if (gestureNoticeTimerRef.current) {
      window.clearTimeout(gestureNoticeTimerRef.current);
    }
    setLastGestureText(text);
    gestureNoticeTimerRef.current = window.setTimeout(() => {
      setLastGestureText(null);
    }, 1400);
  }, []);

  const executeGesture = useCallback(
    (gesture: GestureType) => {
      if (document.querySelector('dialog[open], [aria-modal=true]')) return;
      const currentInsideKey = insideBoxKeyRef.current;

      // LEVEL 2: Navigating controls inside an open okienko
      if (currentInsideKey) {
        const container = document.querySelector<HTMLElement>(
          `[data-nav-key="${currentInsideKey}"]`,
        );
        const controls = container ? getWindowControls(container) : [];

        if (!container || controls.length === 0) {
          setInsideBoxKey(null);
          setChildIndex(0);
          return;
        }

        const safeIdx = Math.max(0, Math.min(childIndexRef.current, controls.length - 1));

        if (gesture === 'right') {
          const nextIdx = (safeIdx + 1) % controls.length;
          setChildIndex(nextIdx);
          showNotice(`→ Element ${nextIdx + 1}/${controls.length}`);
          return;
        }

        if (gesture === 'left') {
          const prevIdx = (safeIdx - 1 + controls.length) % controls.length;
          setChildIndex(prevIdx);
          showNotice(`← Element ${prevIdx + 1}/${controls.length}`);
          return;
        }

        if (gesture === 'down') {
          const el = controls[safeIdx];
          activateControl(el);
          showNotice('↓ Kliknięto');
          return;
        }

        if (gesture === 'up') {
          const active = document.activeElement as HTMLElement | null;
          if (
            active &&
            (active.tagName === 'INPUT' ||
              active.tagName === 'TEXTAREA' ||
              active.tagName === 'SELECT')
          ) {
            active.blur();
            showNotice('↑ Wyjście z pola');
            return;
          }
          setInsideBoxKey(null);
          setSelectedKey(currentInsideKey);
          setChildIndex(0);
          showNotice(`↑ Wyjście z okienka #${currentInsideKey}`);
          return;
        }
      }

      // LEVEL 1: Navigating main numbered okienka across the page
      const items = getOrderedNavElements();
      const currentKey = selectedKeyRef.current;
      const currentIndex = currentKey
        ? items.findIndex((el) => el.dataset.navKey === currentKey)
        : -1;

      if (gesture === 'right') {
        if (items.length > 0) {
          const nextIdx = currentIndex < 0 ? 0 : (currentIndex + 1) % items.length;
          const nextKey = items[nextIdx].dataset.navKey || null;
          setSelectedKey(nextKey);
          showNotice(`→ Okienko #${nextKey}`);
        } else {
          showNotice('→ Następne');
        }
        return;
      }

      if (gesture === 'left') {
        if (items.length > 0) {
          const prevIdx =
            currentIndex < 0
              ? items.length - 1
              : (currentIndex - 1 + items.length) % items.length;
          const prevKey = items[prevIdx].dataset.navKey || null;
          setSelectedKey(prevKey);
          showNotice(`← Okienko #${prevKey}`);
        } else {
          showNotice('← Poprzednie');
        }
        return;
      }

      if (gesture === 'down') {
        const targetEl = (currentIndex >= 0 ? items[currentIndex] : items[0]) || null;
        if (!targetEl) return;

        const key = targetEl.dataset.navKey || '1';
        setSelectedKey(key);

        if (targetEl.dataset.navContainer === 'true') {
          const controls = getWindowControls(targetEl);
          if (controls.length > 0) {
            setInsideBoxKey(key);
            setChildIndex(0);
            showNotice(`↓ Wejście do okienka #${key}`);
            return;
          }
        }

        if (targetEl.dataset.navAction === 'focus-only') {
          if (!targetEl.hasAttribute('tabindex')) {
            targetEl.setAttribute('tabindex', '-1');
          }
          targetEl.focus({ preventScroll: true });
          showNotice(`↓ Okienko #${key}`);
          return;
        }

        if (targetEl.tagName === 'BUTTON' || targetEl.tagName === 'A') {
          activateControl(targetEl);
          showNotice(`↓ Otwarto #${key}`);
          return;
        }

        const primaryBtn = targetEl.querySelector<HTMLElement>(
          '[data-nav-primary="true"], button, a[href]',
        );
        if (primaryBtn) {
          activateControl(primaryBtn);
          showNotice(`↓ Otwarto #${key}`);
          return;
        }

        const input = targetEl.querySelector<HTMLElement>('input, textarea, select');
        if (input) {
          activateControl(input);
          showNotice(`↓ Pole #${key}`);
        }
        return;
      }

      if (gesture === 'up') {
        const active = document.activeElement as HTMLElement | null;
        if (
          active &&
          (active.tagName === 'INPUT' ||
            active.tagName === 'TEXTAREA' ||
            active.tagName === 'SELECT')
        ) {
          active.blur();
          showNotice('↑ Wyjście z pola');
        } else if (window.scrollY > 140) {
          window.scrollBy({ top: -380, behavior: 'smooth' });
          showNotice('↑ Przewinięto w górę');
        } else if (currentKey && currentKey !== '0') {
          const headerEl = items.find((el) => el.dataset.navKey === '0');
          if (headerEl) {
            setSelectedKey('0');
            showNotice('↑ Pasek nawigacji #0');
          } else {
            setSelectedKey(null);
            showNotice('↑ Odznaczono');
          }
        } else if (currentKey !== null) {
          setSelectedKey(null);
          showNotice('↑ Odznaczono');
        }
      }
    },
    [showNotice],
  );

  // Real-time discrete Head Gesture Detection loop
  useEffect(() => {
    if (!settings.headTrackingEnabled || status !== 'active') return;

    if (!canvasRef.current) {
      const offscreen = document.createElement('canvas');
      offscreen.width = SAMPLE_W;
      offscreen.height = SAMPLE_H;
      canvasRef.current = offscreen;
    }

    let rafId = 0;
    let lastSampleTime = 0;

    const sensMult =
      settings.headTrackingSensitivity === 'low'
        ? 1.28
        : settings.headTrackingSensitivity === 'high'
          ? 0.78
          : 1.0;

    const cal = settings.headGestureCalibration;
    const thresholds = {
      left: cal.thresholdLeft * sensMult,
      right: cal.thresholdRight * sensMult,
      down: cal.thresholdDown * sensMult,
      up: cal.thresholdUp * sensMult,
    };

    const speedConfig =
      cal.speed === 'fast'
        ? { cooldownMs: 350, reanchorMs: 720, smoothAlpha: 0.56 }
        : cal.speed === 'calm'
          ? { cooldownMs: 680, reanchorMs: 1120, smoothAlpha: 0.38 }
          : { cooldownMs: 480, reanchorMs: 900, smoothAlpha: 0.48 };

    const tick = (now: number) => {
      rafId = window.requestAnimationFrame(tick);
      if (document.hidden || now - lastSampleTime < 32) return;
      lastSampleTime = now;

      const video = videoRef.current;
      const canvas = canvasRef.current;
      if (!video || !canvas || video.readyState < 2 || video.videoWidth === 0) return;

      const ctx = canvas.getContext('2d', { willReadFrequently: true });
      if (!ctx) return;

      // Mirror image horizontally so turning left shifts detected face left
      ctx.save();
      ctx.translate(SAMPLE_W, 0);
      ctx.scale(-1, 1);
      ctx.drawImage(video, 0, 0, SAMPLE_W, SAMPLE_H);
      ctx.restore();

      const frame = ctx.getImageData(0, 0, SAMPLE_W, SAMPLE_H);
      const data = frame.data;

      if (!prevLumaRef.current) {
        prevLumaRef.current = new Uint8Array(SAMPLE_W * SAMPLE_H);
      }
      const prevLuma = prevLumaRef.current;

      const priorX = rawAnchorRef.current ? rawAnchorRef.current.x : 0.5;
      const priorY = rawAnchorRef.current ? rawAnchorRef.current.y : 0.44;
      const invSigmaSq = 1 / (2 * 0.27 * 0.27);

      let skinSumW = 0;
      let skinSumX = 0;
      let skinSumY = 0;
      let motionSumW = 0;
      let motionSumX = 0;
      let motionSumY = 0;
      let lumaSum = 0;
      let pixelCount = 0;

      for (let py = 4; py < SAMPLE_H - 4; py += 1) {
        const ny = py / SAMPLE_H;
        const dyPrior = ny - priorY;

        for (let px = 6; px < SAMPLE_W - 6; px += 1) {
          const idx = (py * SAMPLE_W + px) * 4;
          const r = data[idx];
          const g = data[idx + 1];
          const b = data[idx + 2];

          const luma = 0.299 * r + 0.587 * g + 0.114 * b;
          lumaSum += luma;
          pixelCount += 1;

          const cb = 128 - 0.168736 * r - 0.331264 * g + 0.5 * b;
          const cr = 128 + 0.5 * r - 0.418688 * g - 0.081312 * b;

          const nx = px / SAMPLE_W;
          const dxPrior = nx - priorX;
          const spatialWeight = Math.exp(-(dxPrior * dxPrior + dyPrior * dyPrior) * invSigmaSq);

          let skin = 0;
          if (luma > 35) {
            if (cb >= 75 && cb <= 129 && cr >= 131 && cr <= 180) {
              skin = 1.0;
            } else if (cb >= 68 && cb <= 136 && cr >= 124 && cr <= 186) {
              skin = 0.35;
            }
          }

          if (skin > 0) {
            const w = skin * spatialWeight;
            skinSumW += w;
            skinSumX += nx * w;
            skinSumY += ny * w;
          }

          const pIdx = py * SAMPLE_W + px;
          const diff = Math.abs(luma - prevLuma[pIdx]);
          prevLuma[pIdx] = luma;
          if (diff > 9) {
            const mw = Math.min(diff / 36, 1) * spatialWeight;
            motionSumW += mw;
            motionSumX += nx * mw;
            motionSumY += ny * mw;
          }
        }
      }

      const avgLuma = pixelCount > 0 ? lumaSum / pixelCount : 0;
      let detectedX: number | null = null;
      let detectedY: number | null = null;

      if (skinSumW > 10) {
        detectedX = skinSumX / skinSumW;
        detectedY = skinSumY / skinSumW;
      } else if (motionSumW > 6) {
        detectedX = motionSumX / motionSumW;
        detectedY = motionSumY / motionSumW;
      } else if (avgLuma > 18 && rawAnchorRef.current) {
        // Hold steady face lock between subtle movements even in monochrome/dim rooms
        detectedX = rawAnchorRef.current.x;
        detectedY = rawAnchorRef.current.y;
      }

      if (detectedX === null || detectedY === null) {
        setFaceVisible(false);
        if (headCalibrationOpen) {
          setLiveSample((prev) => ({ ...prev, faceVisible: false }));
        }
        return;
      }

      setFaceVisible(true);
      rawAnchorRef.current = { x: detectedX, y: detectedY };

      if (!smoothFaceRef.current) {
        smoothFaceRef.current = { x: detectedX, y: detectedY };
      } else {
        const a = speedConfig.smoothAlpha;
        smoothFaceRef.current = {
          x: smoothFaceRef.current.x + (detectedX - smoothFaceRef.current.x) * a,
          y: smoothFaceRef.current.y + (detectedY - smoothFaceRef.current.y) * a,
        };
      }
      const cur = smoothFaceRef.current;

      if (!baselineRef.current) {
        baselineSamplesRef.current.push(cur);
        if (baselineSamplesRef.current.length >= 5) {
          const avgX =
            baselineSamplesRef.current.reduce((a, p) => a + p.x, 0) /
            baselineSamplesRef.current.length;
          const avgY =
            baselineSamplesRef.current.reduce((a, p) => a + p.y, 0) /
            baselineSamplesRef.current.length;
          baselineRef.current = { x: avgX, y: avgY };
        }
        if (headCalibrationOpen) {
          setLiveSample({ x: cur.x, y: cur.y, dx: 0, dy: 0, faceVisible: true });
        }
        return;
      }

      const base = baselineRef.current;
      const dx = cur.x - base.x;
      const dy = cur.y - base.y;

      // While Calibration Modal is open, forward live posture metrics and pause page navigation
      if (headCalibrationOpen) {
        setLiveSample({ x: cur.x, y: cur.y, dx, dy, faceVisible: true });
        return;
      }

      const activeThX = dx < 0 ? thresholds.left : thresholds.right;
      const activeThY = dy > 0 ? thresholds.down : thresholds.up;

      const lock = gestureLockRef.current;
      if (lock.locked) {
        const elapsed = now - lock.triggeredAt;
        const backNearNeutral =
          Math.abs(dx) < activeThX * 0.55 && Math.abs(dy) < activeThY * 0.55;

        if (elapsed >= speedConfig.cooldownMs && backNearNeutral) {
          lock.locked = false;
        } else if (elapsed >= speedConfig.reanchorMs) {
          baselineRef.current = { x: cur.x, y: cur.y };
          lock.locked = false;
        }
        return;
      }

      const normX = Math.abs(dx) / activeThX;
      const normY = Math.abs(dy) / activeThY;

      if (normX >= 1 || normY >= 1) {
        const detectedGesture: GestureType =
          normX >= normY ? (dx < 0 ? 'left' : 'right') : dy > 0 ? 'down' : 'up';

        gestureLockRef.current = { locked: true, triggeredAt: now };
        executeGesture(detectedGesture);
        return;
      }

      if (normX < 0.42 && normY < 0.42) {
        baselineRef.current = {
          x: base.x + (cur.x - base.x) * 0.04,
          y: base.y + (cur.y - base.y) * 0.04,
        };
      }
    };

    rafId = window.requestAnimationFrame(tick);
    return () => window.cancelAnimationFrame(rafId);
  }, [
    settings.headTrackingEnabled,
    settings.headTrackingSensitivity,
    settings.headGestureCalibration,
    headCalibrationOpen,
    status,
    executeGesture,
  ]);

  if (!settings.headTrackingEnabled) {
    return null;
  }

  return (
    <>
    <aside
      aria-label="Panel gestów głowy"
      className="gesture-panel fixed bottom-3 left-3 right-3 sm:left-auto sm:bottom-4 sm:right-4 z-50 sm:max-w-[calc(100vw-2rem)] bg-light-surface-container-lowest dark:bg-dark-surface-container-lowest border border-light-outline-variant dark:border-dark-outline-variant rounded-md p-2.5 shadow-sm flex flex-wrap sm:flex-nowrap items-center justify-between gap-2 sm:gap-3"
    >
      <div
        className={`relative h-9 rounded overflow-hidden border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-high dark:bg-dark-surface-container-high shrink-0 flex items-center justify-center ${
          status === 'active' ? 'w-12' : 'w-9'
        }`}
      >
        <video
          ref={videoRef}
          playsInline
          muted
          autoPlay
          className={`w-full h-full object-cover scale-x-[-1] ${
            status === 'active' ? 'block' : 'hidden'
          }`}
        />
        {status !== 'active' && (status === 'starting' ? <Video size={18} /> : <VideoOff size={18} />)}
      </div>

      <div className="flex flex-col min-w-0 flex-1">
        <span
          className={`font-label text-label-sm whitespace-nowrap truncate ${
            lastGestureText || insideBoxKey
              ? 'text-light-primary dark:text-dark-primary'
              : 'text-light-on-surface dark:text-dark-on-surface'
          }`}
        >
          {lastGestureText
            ? lastGestureText
            : insideBoxKey
              ? `Okienko #${insideBoxKey} · element ${childIndex + 1}`
              : status === 'active'
                ? faceVisible
                  ? 'Gesty głowy aktywne'
                  : 'Ustaw twarz w kadrze'
                : status === 'starting'
                  ? 'Uruchamianie kamery...'
                  : status === 'denied'
                    ? 'Wymagana zgoda na kamerę'
                    : 'Kamera niedostępna'}
        </span>
        <span className="font-body text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant truncate">
          {insideBoxKey
            ? '←/→ element · ↓ kliknij · ↑ wróć z okienka'
            : status === 'active'
              ? '←/→ okienka · ↓ otwórz · ↑ wyżej'
              : 'Wyłącz tutaj lub w Ustawieniach'}
        </span>
      </div>

      <div className="flex flex-wrap items-center gap-1.5 shrink-0">
        {status === 'active' && (
          <>
            <button
              type="button"
              onClick={openHeadCalibration}
              title="Uruchom kalibrację kierunków i tempa gestów"
              className="px-2.5 py-1.5 rounded bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary hover:bg-light-primary-container dark:hover:opacity-90 font-label text-label-sm cursor-pointer whitespace-nowrap shrink-0"
            >
              Kalibruj
            </button>
            <button
              type="button"
              onClick={triggerHeadTrackingRecalibrate}
              title="Zresetuj pozycję neutralną (klawisz C)"
              className="px-2.5 py-1.5 rounded border border-light-outline-variant dark:border-dark-outline-variant hover:border-light-primary dark:hover:border-dark-primary font-label text-label-sm text-light-on-surface dark:text-dark-on-surface cursor-pointer whitespace-nowrap shrink-0"
            >
              Wyśrodkuj
            </button>
          </>
        )}
        {(status === 'denied' || status === 'unavailable') && (
          <button
            type="button"
            onClick={startCamera}
            className="px-2.5 py-1.5 rounded bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary font-label text-label-sm cursor-pointer whitespace-nowrap shrink-0"
          >
            Włącz kamerę
          </button>
        )}
        <button
          type="button"
          onClick={() => setHeadTrackingEnabled(false)}
          aria-label="Wyłącz gesty głowy"
          className="px-2.5 py-1.5 rounded border border-light-outline-variant dark:border-dark-outline-variant hover:border-light-error dark:hover:border-dark-error text-light-on-surface-variant dark:text-dark-on-surface-variant hover:text-light-error dark:hover:text-dark-error font-label text-label-sm cursor-pointer whitespace-nowrap shrink-0"
        >
          Wyłącz
        </button>
        <button
          type="button"
          onClick={() => navigate('/ustawienia')}
          aria-label="Ustawienia gestów głowy"
          className="w-8 h-8 rounded border border-light-outline-variant dark:border-dark-outline-variant hover:border-light-primary dark:hover:border-dark-primary text-light-on-surface-variant dark:text-dark-on-surface-variant inline-flex items-center justify-center cursor-pointer shrink-0"
        >
          <Settings size={16} aria-hidden="true" />
        </button>
      </div>
    </aside>

    {headCalibrationOpen && <HeadCalibrationModal
      open
      cameraStatus={status}
      stream={previewStream}
      liveSample={liveSample}
      currentCalibration={settings.headGestureCalibration}
      onStartCamera={startCamera}
      onSave={saveHeadCalibration}
      onResetDefaults={resetHeadCalibration}
      onClose={closeHeadCalibration}
    />}
    </>
  );
}
