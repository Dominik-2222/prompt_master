import { ArrowDown, ArrowLeft, ArrowRight, ArrowUp, CircleCheck, Focus, X } from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import { useCallback, useEffect, useRef, useState, type RefObject } from 'react';
import type { FaceMeshOverlay } from '../head-pose';
import type { HeadGestureCalibration, HeadGestureSpeed } from '../accessibility-context';

export type CameraStatus = 'idle' | 'starting' | 'active' | 'denied' | 'unavailable' | 'model-error';

type CalibrationStep = 'neutral' | 'left' | 'right' | 'down' | 'up' | 'test';
type GestureDir = 'left' | 'right' | 'down' | 'up';

export interface LiveHeadSample {
  x: number;
  y: number;
  dx: number;
  dy: number;
  faceVisible: boolean;
  overlay?: FaceMeshOverlay;
  yawDeg?: number;
  pitchDeg?: number;
}

interface HeadCalibrationModalProps {
  open: boolean;
  cameraStatus: CameraStatus;
  stream: MediaStream | null;
  previewVideoRef: RefObject<HTMLVideoElement | null>;
  liveSample: LiveHeadSample;
  currentCalibration: HeadGestureCalibration;
  onStartCamera: () => void;
  onSave: (next: HeadGestureCalibration) => void;
  onResetDefaults: () => void;
  onClose: () => void;
}

const NEUTRAL_TARGET_SAMPLES = 26;
const MIN_PEAK_DEFLECTION = 0.014;

function clampThreshold(val: number): number {
  return Number(Math.min(0.088, Math.max(0.017, val)).toFixed(4));
}

function computeDirectionThreshold(peak: number, jitter: number, fallback: number): number {
  if (peak < MIN_PEAK_DEFLECTION) return fallback;
  const candidate = Math.max(peak * 0.56, jitter * 2.1 + 0.014);
  return clampThreshold(candidate);
}

export function HeadCalibrationModal({
  open,
  cameraStatus,
  stream,
  previewVideoRef,
  liveSample,
  currentCalibration,
  onStartCamera,
  onSave,
  onResetDefaults,
  onClose,
}: HeadCalibrationModalProps) {
  const dialogRef = useRef<HTMLDialogElement | null>(null);

  const [step, setStep] = useState<CalibrationStep>('neutral');
  const [neutralSamples, setNeutralSamples] = useState<{ x: number; y: number }[]>([]);
  const [calibratedBase, setCalibratedBase] = useState<{
    x: number;
    y: number;
    jitterX: number;
    jitterY: number;
  } | null>(null);

  const [peaks, setPeaks] = useState<Record<GestureDir, number>>({
    left: 0,
    right: 0,
    down: 0,
    up: 0,
  });

  const [draftThresholds, setDraftThresholds] = useState({
    thresholdLeft: currentCalibration.thresholdLeft,
    thresholdRight: currentCalibration.thresholdRight,
    thresholdDown: currentCalibration.thresholdDown,
    thresholdUp: currentCalibration.thresholdUp,
  });
  const [speed, setSpeed] = useState<HeadGestureSpeed>(currentCalibration.speed || 'normal');
  const [testHits, setTestHits] = useState<Record<GestureDir, number>>({
    left: 0,
    right: 0,
    down: 0,
    up: 0,
  });
  const [lastTestDir, setLastTestDir] = useState<GestureDir | null>(null);

  const activePeakRef = useRef<{ peak: number; startedAt: number }>({
    peak: 0,
    startedAt: 0,
  });
  const testLockRef = useRef<{ locked: boolean; triggeredAt: number }>({
    locked: false,
    triggeredAt: 0,
  });
  const lastSample = useRef<LiveHeadSample | null>(null);
  const stepAdvanceTimerRef = useRef<number | null>(null);

  const startFreshCalibration = useCallback(() => {
    if (stepAdvanceTimerRef.current) {
      window.clearTimeout(stepAdvanceTimerRef.current);
      stepAdvanceTimerRef.current = null;
    }
    setStep('neutral');
    setNeutralSamples([]);
    setCalibratedBase(null);
    setPeaks({ left: 0, right: 0, down: 0, up: 0 });
    setTestHits({ left: 0, right: 0, down: 0, up: 0 });
    setLastTestDir(null);
    activePeakRef.current = { peak: 0, startedAt: 0 };
    testLockRef.current = { locked: false, triggeredAt: 0 };
  }, []);

  // Attach live camera stream to modal video preview
  useEffect(() => {
    const video = previewVideoRef.current;
    if (!open || !stream || !video) return;
    video.srcObject = stream;
    void video.play().catch(() => {});
    return () => { video.srcObject = null; };
  }, [open, stream, previewVideoRef]);

  useEffect(() => () => {
    if (stepAdvanceTimerRef.current !== null) window.clearTimeout(stepAdvanceTimerRef.current);
  }, []);

  const finishDirectionsToTest = useCallback(
    (finalPeaks: Record<GestureDir, number>, jitterX: number, jitterY: number) => {
      setDraftThresholds({
        thresholdLeft: computeDirectionThreshold(finalPeaks.left, jitterX, 0.038),
        thresholdRight: computeDirectionThreshold(finalPeaks.right, jitterX, 0.038),
        thresholdDown: computeDirectionThreshold(finalPeaks.down, jitterY, 0.03),
        thresholdUp: computeDirectionThreshold(finalPeaks.up, jitterY, 0.03),
      });
      setStep('test');
    },
    [],
  );

  const advanceDirectionStep = useCallback(
    (dir: GestureDir, capturedPeak: number) => {
      activePeakRef.current = { peak: 0, startedAt: 0 };
      const nextPeaks = { ...peaks, [dir]: Math.max(peaks[dir], capturedPeak) };
      setPeaks(nextPeaks);

      if (dir === 'left') {
        setStep('right');
      } else if (dir === 'right') {
        setStep('down');
      } else if (dir === 'down') {
        setStep('up');
      } else {
        finishDirectionsToTest(
          nextPeaks,
          calibratedBase?.jitterX ?? 0.004,
          calibratedBase?.jitterY ?? 0.004,
        );
      }
    },
    [peaks, calibratedBase, finishDirectionsToTest],
  );

  // Sample processing on each live frame while modal is open
  useEffect(() => {
    if (!open || cameraStatus !== 'active' || !liveSample.faceVisible) return;
    const frame = window.requestAnimationFrame(() => {
      if (lastSample.current === liveSample) return;
      lastSample.current = liveSample;
      if (step === 'neutral') {
        if (neutralSamples.length >= NEUTRAL_TARGET_SAMPLES) return;
        const next = [...neutralSamples, { x: liveSample.x, y: liveSample.y }];
        setNeutralSamples(next);

        if (next.length >= NEUTRAL_TARGET_SAMPLES) {
          const meanX = next.reduce((acc, p) => acc + p.x, 0) / next.length;
          const meanY = next.reduce((acc, p) => acc + p.y, 0) / next.length;
          const jitterX = Math.max(
            ...next.map((p) => Math.abs(p.x - meanX)),
            0.002,
          );
          const jitterY = Math.max(
            ...next.map((p) => Math.abs(p.y - meanY)),
            0.002,
          );
          setCalibratedBase({ x: meanX, y: meanY, jitterX, jitterY });
          activePeakRef.current = { peak: 0, startedAt: 0 };
          stepAdvanceTimerRef.current = window.setTimeout(() => {
            setStep('left');
          }, 280);
        }
        return;
      }

      const baseX = calibratedBase ? calibratedBase.x : liveSample.x - liveSample.dx;
      const baseY = calibratedBase ? calibratedBase.y : liveSample.y - liveSample.dy;
      const relX = liveSample.x - baseX;
      const relY = liveSample.y - baseY;

      if (step === 'left' || step === 'right' || step === 'down' || step === 'up') {
        const deflection =
          step === 'left'
            ? -relX
            : step === 'right'
              ? relX
              : step === 'down'
                ? relY
                : -relY;

        const tracker = activePeakRef.current;
        const now = performance.now();

        if (deflection > MIN_PEAK_DEFLECTION) {
          if (tracker.startedAt === 0) {
            tracker.startedAt = now;
          }
          if (deflection > tracker.peak) {
            tracker.peak = deflection;
          }
        }

        if (tracker.startedAt > 0 && tracker.peak >= MIN_PEAK_DEFLECTION) {
          const elapsed = now - tracker.startedAt;
          const returnedNearCenter = deflection < tracker.peak * 0.52 && elapsed > 220;
          const heldComfortably = elapsed > 950;
          if (returnedNearCenter || heldComfortably) {
            advanceDirectionStep(step, tracker.peak);
          }
        }
        return;
      }

      if (step === 'test') {
        const now = performance.now();
        const cooldownMs = speed === 'fast' ? 350 : speed === 'calm' ? 680 : 480;
        const lock = testLockRef.current;

        const normLeft = relX < 0 ? Math.abs(relX) / draftThresholds.thresholdLeft : 0;
        const normRight = relX > 0 ? Math.abs(relX) / draftThresholds.thresholdRight : 0;
        const normDown = relY > 0 ? Math.abs(relY) / draftThresholds.thresholdDown : 0;
        const normUp = relY < 0 ? Math.abs(relY) / draftThresholds.thresholdUp : 0;

        const maxNorm = Math.max(normLeft, normRight, normDown, normUp);

        if (lock.locked) {
          const elapsed = now - lock.triggeredAt;
          if ((elapsed >= cooldownMs && maxNorm < 0.55) || elapsed >= cooldownMs * 1.9) {
            lock.locked = false;
          }
          return;
        }

        if (maxNorm >= 1) {
          let dir: GestureDir = 'left';
          if (normRight === maxNorm) dir = 'right';
          else if (normDown === maxNorm) dir = 'down';
          else if (normUp === maxNorm) dir = 'up';

          lock.locked = true;
          lock.triggeredAt = now;
          setLastTestDir(dir);
          setTestHits((prev) => ({ ...prev, [dir]: prev[dir] + 1 }));
        }
      }
    });
    return () => window.cancelAnimationFrame(frame);
  }, [
    open,
    cameraStatus,
    liveSample,
    step,
    neutralSamples,
    calibratedBase,
    advanceDirectionStep,
    speed,
    draftThresholds,
  ]);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!open || !dialog) return;
    if (!dialog.open) dialog.showModal();
    return () => { if (dialog.open) dialog.close(); };
  }, [open]);

  if (!open) return null;

  const baseX = calibratedBase ? calibratedBase.x : liveSample.x - liveSample.dx;
  const baseY = calibratedBase ? calibratedBase.y : liveSample.y - liveSample.dy;
  const relX = calibratedBase || step !== 'neutral' ? liveSample.x - baseX : liveSample.dx;
  const relY = calibratedBase || step !== 'neutral' ? liveSample.y - baseY : liveSample.dy;

  const dotX = Math.max(-44, Math.min(44, relX * 520));
  const dotY = Math.max(-44, Math.min(44, relY * 520));

  const stepMeta: Record<
    CalibrationStep,
    { index: number; title: string; instruction: string; arrow: LucideIcon }
  > = {
    neutral: {
      index: 1,
      title: 'Pozycja spoczynkowa',
      instruction: 'Patrz prosto w ekran i utrzymaj głowę nieruchomo przez sekundę.',
      arrow: Focus,
    },
    left: {
      index: 2,
      title: 'Skręt w lewo (Poprzednie)',
      instruction: 'Obróć lub przechyl głowę wygodnie w LEWO, a potem wróć na środek.',
      arrow: ArrowLeft,
    },
    right: {
      index: 3,
      title: 'Skręt w prawo (Następne)',
      instruction: 'Obróć lub przechyl głowę wygodnie w PRAWO, a potem wróć na środek.',
      arrow: ArrowRight,
    },
    down: {
      index: 4,
      title: 'Kiwnięcie w dół (Otwórz / Zatwierdź)',
      instruction: 'Kiwnij głową lekko w DÓŁ jak przy potakiwaniu i wróć.',
      arrow: ArrowDown,
    },
    up: {
      index: 5,
      title: 'Ruch w górę (Wyjdź / Przewiń)',
      instruction: 'Unieś lekko głowę w GÓRĘ i wróć do pozycji neutralnej.',
      arrow: ArrowUp,
    },
    test: {
      index: 6,
      title: 'Test na żywo i tempo w przeglądarce',
      instruction:
        'Sprawdź wszystkie cztery kierunki przed zapisaniem i dopasuj tempo reakcji.',
      arrow: CircleCheck,
    },
  };

  const currentMeta = stepMeta[step];
  const DirectionIcon = currentMeta.arrow;
  const neutralPct = Math.round((neutralSamples.length / NEUTRAL_TARGET_SAMPLES) * 100);
  const currentDirDeflection =
    step === 'left'
      ? Math.max(0, -relX)
      : step === 'right'
        ? Math.max(0, relX)
        : step === 'down'
          ? Math.max(0, relY)
          : step === 'up'
            ? Math.max(0, -relY)
            : 0;
  const dirProgressPct = Math.min(100, Math.round((currentDirDeflection / 0.055) * 100));

  const adjustOverallSensitivity = (multiplier: number) => {
    setDraftThresholds((prev) => ({
      thresholdLeft: clampThreshold(prev.thresholdLeft * multiplier),
      thresholdRight: clampThreshold(prev.thresholdRight * multiplier),
      thresholdDown: clampThreshold(prev.thresholdDown * multiplier),
      thresholdUp: clampThreshold(prev.thresholdUp * multiplier),
    }));
  };

  const handleSave = () => {
    onSave({
      calibrated: true,
      ...draftThresholds,
      speed,
      calibratedAt: new Date().toLocaleTimeString('pl-PL', {
        hour: '2-digit',
        minute: '2-digit',
      }),
    });
    onClose();
  };

  const cameraMessage = <div className="p-5 rounded border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-low dark:bg-dark-surface-container-low flex flex-col items-start gap-3">
    <p role="status" className="font-title text-title-md text-light-on-surface dark:text-dark-on-surface">
      {cameraStatus === 'starting' ? stream ? 'Uruchamiam rozpoznawanie twarzy…' : 'Czekam na dostęp do kamery…'
        : cameraStatus === 'model-error' ? 'Rozpoznawanie twarzy jest chwilowo niedostępne.'
        : cameraStatus === 'denied' ? 'Przeglądarka zablokowała dostęp do kamery.'
        : 'Kamera jest niedostępna.'}
    </p>
    {!stream && <p className="font-body text-body-md text-light-on-surface-variant dark:text-dark-on-surface-variant">
      Zezwól na dostęp w ustawieniach witryny albo ustaw progi ręcznie.
    </p>}
    <div className="flex flex-wrap items-center gap-3">
      {cameraStatus !== 'starting' && <button type="button" onClick={onStartCamera}
        className="px-4 py-2 rounded bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary font-label text-label-lg cursor-pointer">
        {stream ? 'Ponów rozpoznawanie' : 'Włącz kamerę'}
      </button>}
      {step !== 'test' && <button type="button" onClick={() => setStep('test')}
        className="px-4 py-2 rounded border border-light-outline-variant dark:border-dark-outline-variant text-light-on-surface dark:text-dark-on-surface font-label text-label-lg cursor-pointer">
        Ustaw progi ręcznie
      </button>}
    </div>
  </div>;

  return (
    <dialog ref={dialogRef} aria-labelledby="head-calibration-title"
      onCancel={event => { event.preventDefault(); onClose(); }}
      className="calibration-dialog">
      <div className="w-full max-w-2xl rounded-md bg-light-surface-container-lowest dark:bg-dark-surface-container-lowest border border-light-outline-variant dark:border-dark-outline-variant p-6 flex flex-col gap-5 max-h-[92vh] overflow-y-auto">
        <div className="flex items-start justify-between gap-4 border-b border-light-outline-variant dark:border-dark-outline-variant pb-4">
          <div className="flex flex-col gap-1">
            <span className="font-label text-label-sm text-light-primary dark:text-dark-primary tabular-nums">
              Kalibracja gestów głowy · Krok {currentMeta.index} z 6
            </span>
            <h2
              id="head-calibration-title"
              className="font-display text-headline-md text-light-on-surface dark:text-dark-on-surface"
            >
              {currentMeta.title}
            </h2>
            <p className="font-body text-body-md text-light-on-surface-variant dark:text-dark-on-surface-variant">
              {currentMeta.instruction}
            </p>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Zamknij kalibrację"
            className="w-9 h-9 rounded border border-light-outline-variant dark:border-dark-outline-variant hover:border-light-primary dark:hover:border-dark-primary text-light-on-surface dark:text-dark-on-surface inline-flex items-center justify-center shrink-0 cursor-pointer"
          >
            <X size={18} aria-hidden="true" />
          </button>
        </div>

        {/* Step progress strip */}
        <div className="grid grid-cols-6 gap-1.5" aria-hidden="true">
          {(['neutral', 'left', 'right', 'down', 'up', 'test'] as CalibrationStep[]).map(
            (item, idx) => {
              const active = item === step;
              const completed = idx < currentMeta.index - 1;
              return (
                <div
                  key={item}
                  className={`h-1.5 rounded-sm transition-colors ${
                    active
                      ? 'bg-light-primary dark:bg-dark-primary'
                      : completed
                        ? 'bg-light-primary/50 dark:bg-dark-primary/50'
                        : 'bg-light-surface-container-high dark:bg-dark-surface-container-high'
                  }`}
                />
              );
            },
          )}
        </div>

        {!stream && cameraMessage}
        {stream && (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-5 items-center">
            {/* Live camera + directional crosshair */}
            <div className="flex flex-col gap-2">
              <div className="relative aspect-[4/3] w-full rounded overflow-hidden border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-high dark:bg-dark-surface-container-high">
                <video
                  ref={previewVideoRef}
                  aria-label="Podgląd kamery w kalibracji"
                  playsInline
                  muted
                  autoPlay
                  className="w-full h-full object-cover scale-x-[-1]"
                />
                {liveSample.overlay && <svg aria-hidden="true" className="absolute inset-0 w-full h-full pointer-events-none"
                  viewBox="0 0 100 100" preserveAspectRatio="none">
                  {[liveSample.overlay.oval, liveSample.overlay.leftEye, liveSample.overlay.rightEye, liveSample.overlay.noseBridge].map((line, index) =>
                    <polyline key={index} points={line.map(point => `${point.x * 100},${point.y * 100}`).join(' ')}
                      fill="none" stroke="#38e6c6" strokeWidth=".65" />)}
                </svg>}

                {/* Subtle neutral zone overlay */}
                <div className="absolute inset-0 pointer-events-none flex items-center justify-center">
                  <div className="w-24 h-24 rounded-full border border-white/55 bg-black/15 relative flex items-center justify-center">
                    <div className="w-1.5 h-1.5 rounded-full bg-white/70" />
                    <div
                      className="absolute w-3.5 h-3.5 rounded-full bg-light-primary dark:bg-dark-primary border-2 border-white transition-transform duration-75"
                      style={{
                        transform: `translate(${dotX}px, ${dotY}px)`,
                      }}
                    />
                  </div>
                </div>
              </div>
              <span className="font-body text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                {liveSample.faceVisible
                  ? `Twarz widoczna · obrót ${liveSample.yawDeg ?? 0}° · pochylenie ${liveSample.pitchDeg ?? 0}°`
                  : cameraStatus === 'active' ? 'Ustaw twarz przodem do kamery w równym oświetleniu' : 'Podgląd z kamery'}
              </span>
            </div>

            {/* Active step prompt / test pad */}
            {cameraStatus !== 'active' ? cameraMessage : step === 'neutral' ? (
              <div className="p-5 rounded border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-low dark:bg-dark-surface-container-low flex flex-col gap-3">
                <div className="flex items-center justify-between">
                  <span className="font-title text-title-md text-light-on-surface dark:text-dark-on-surface">
                    Skanowanie spoczynku
                  </span>
                  <span className="font-mono text-mono-md text-light-primary dark:text-dark-primary tabular-nums">
                    {neutralPct}%
                  </span>
                </div>
                <div className="w-full h-2 rounded bg-light-surface-container-high dark:bg-dark-surface-container-high overflow-hidden">
                  <div
                    className="h-full bg-light-primary dark:bg-dark-primary transition-all duration-75"
                    style={{ width: `${neutralPct}%` }}
                  />
                </div>
                <p className="font-body text-body-md text-light-on-surface-variant dark:text-dark-on-surface-variant">
                  Aplikacja mierzy naturalne drgania i środek Twojej pozycji, aby wyeliminować przypadkowe kliknięcia.
                </p>
                <button
                  type="button"
                  onClick={() => setStep('test')}
                  className="self-start px-3 py-1.5 rounded border border-light-outline-variant dark:border-dark-outline-variant hover:border-light-primary dark:hover:border-dark-primary font-label text-label-sm text-light-on-surface dark:text-dark-on-surface cursor-pointer"
                >
                  Przejdź od razu do testu →
                </button>
              </div>
            ) : step !== 'test' ? (
              <div className="p-5 rounded border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-low dark:bg-dark-surface-container-low flex flex-col gap-4">
                <div className="flex items-center gap-3">
                  <span className="w-11 h-11 rounded bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary inline-flex items-center justify-center shrink-0">
                    <DirectionIcon size={20} aria-hidden="true" />
                  </span>
                  <div className="flex flex-col">
                    <span className="font-title text-title-md text-light-on-surface dark:text-dark-on-surface">
                      Wykonywanie ruchu
                    </span>
                    <span className="font-mono text-label-sm text-light-primary dark:text-dark-primary tabular-nums">
                      Wychylenie: {dirProgressPct}%
                    </span>
                  </div>
                </div>

                <div className="w-full h-2.5 rounded bg-light-surface-container-high dark:bg-dark-surface-container-high overflow-hidden">
                  <div
                    className="h-full bg-light-primary dark:bg-dark-primary transition-all duration-75"
                    style={{ width: `${dirProgressPct}%` }}
                  />
                </div>

                <p className="font-body text-body-md text-light-on-surface-variant dark:text-dark-on-surface-variant">
                  Nie przesadzaj z zakresem — wykonaj dokładnie taki ruch, jaki będzie dla Ciebie najwygodniejszy przy dłuższym przeglądaniu.
                </p>

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() =>
                      advanceDirectionStep(
                        step,
                        Math.max(activePeakRef.current.peak, currentDirDeflection, 0.036),
                      )
                    }
                    className="px-3.5 py-2 rounded bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary font-label text-label-sm cursor-pointer whitespace-nowrap shrink-0"
                  >
                    Zapisz i dalej
                  </button>
                  <button
                    type="button"
                    onClick={() => advanceDirectionStep(step, 0)}
                    className="px-3.5 py-2 rounded border border-light-outline-variant dark:border-dark-outline-variant text-light-on-surface-variant dark:text-dark-on-surface-variant font-label text-label-sm cursor-pointer whitespace-nowrap shrink-0"
                  >
                    Pomiń kierunek
                  </button>
                </div>
              </div>
            ) : (
              <div className="flex flex-col gap-3">
                <span className="font-label text-label-lg text-light-on-surface dark:text-dark-on-surface">
                  Przetestuj gesty na żywo
                </span>
                <div className="grid grid-cols-2 gap-2">
                  {(
                    [
                      { dir: 'left', label: '← W lewo', sub: 'Poprzednie' },
                      { dir: 'right', label: '→ W prawo', sub: 'Następne' },
                      { dir: 'down', label: '↓ W dół', sub: 'Otwórz / Tak' },
                      { dir: 'up', label: '↑ W górę', sub: 'Wróć / Wyżej' },
                    ] as const
                  ).map((item) => {
                    const hitActive = lastTestDir === item.dir;
                    return (
                      <div
                        key={item.dir}
                        className={`p-3 rounded border transition-colors ${
                          hitActive
                            ? 'border-light-primary dark:border-dark-primary bg-light-surface-variant dark:bg-dark-surface-variant'
                            : 'border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-low dark:bg-dark-surface-container-low'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-title text-label-lg text-light-on-surface dark:text-dark-on-surface">
                            {item.label}
                          </span>
                          <span className="font-mono text-label-sm text-light-primary dark:text-dark-primary tabular-nums">
                            {testHits[item.dir]}
                          </span>
                        </div>
                        <span className="font-body text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                          {item.sub}
                        </span>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}
          </div>
        )}

        {/* Speed & fine tuning row shown during Test step */}
        {step === 'test' && (
          <div className="border-t border-light-outline-variant dark:border-dark-outline-variant pt-4 flex flex-col gap-4">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4 items-start">
              <div className="flex flex-col gap-2 min-w-0">
                <span className="font-label text-label-lg text-light-on-surface dark:text-dark-on-surface">
                  Tempo przechodzenia po przeglądarce
                </span>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                  {(
                    [
                      { id: 'fast', label: 'Szybkie', hint: '350 ms' },
                      { id: 'normal', label: 'Standard', hint: '480 ms' },
                      { id: 'calm', label: 'Spokojne', hint: '680 ms' },
                    ] as const
                  ).map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => setSpeed(opt.id)}
                      className={`p-2.5 rounded border text-left min-w-0 overflow-hidden cursor-pointer transition-colors ${
                        speed === opt.id
                          ? 'border-light-primary dark:border-dark-primary bg-light-surface-variant dark:bg-dark-surface-variant'
                          : 'border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-low dark:bg-dark-surface-container-low'
                      }`}
                    >
                      <span className="font-title text-label-lg text-light-on-surface dark:text-dark-on-surface block break-words">
                        {opt.label}
                      </span>
                      <span className="font-mono text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant tabular-nums block">
                        {opt.hint}
                      </span>
                    </button>
                  ))}
                </div>
              </div>

              <div className="flex flex-col gap-2">
                <span className="font-label text-label-lg text-light-on-surface dark:text-dark-on-surface">
                  Drobna korekta zakresu ruchu
                </span>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => adjustOverallSensitivity(0.85)}
                    className="flex-1 px-3 py-2.5 rounded border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-low dark:bg-dark-surface-container-low hover:border-light-primary dark:hover:border-dark-primary font-label text-label-sm text-light-on-surface dark:text-dark-on-surface cursor-pointer whitespace-nowrap"
                  >
                    Lżejszy ruch (-)
                  </button>
                  <button
                    type="button"
                    onClick={() => adjustOverallSensitivity(1.18)}
                    className="flex-1 px-3 py-2.5 rounded border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-low dark:bg-dark-surface-container-low hover:border-light-primary dark:hover:border-dark-primary font-label text-label-sm text-light-on-surface dark:text-dark-on-surface cursor-pointer whitespace-nowrap"
                  >
                    Większy ruch (+)
                  </button>
                </div>
                <span className="font-mono text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant tabular-nums">
                  Progi: ← {(draftThresholds.thresholdLeft * 100).toFixed(1)} · →{' '}
                  {(draftThresholds.thresholdRight * 100).toFixed(1)} · ↓{' '}
                  {(draftThresholds.thresholdDown * 100).toFixed(1)} · ↑{' '}
                  {(draftThresholds.thresholdUp * 100).toFixed(1)}
                </span>
              </div>
            </div>
          </div>
        )}

        {/* Modal footer actions */}
        <div className="border-t border-light-outline-variant dark:border-dark-outline-variant pt-4 flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={startFreshCalibration}
              className="px-3.5 py-2 rounded border border-light-outline-variant dark:border-dark-outline-variant hover:border-light-primary dark:hover:border-dark-primary font-label text-label-sm text-light-on-surface dark:text-dark-on-surface cursor-pointer whitespace-nowrap"
            >
              Powtórz od początku
            </button>
            <button
              type="button"
              onClick={() => {
                onResetDefaults();
                onClose();
              }}
              className="px-3.5 py-2 rounded border border-light-outline-variant dark:border-dark-outline-variant hover:border-light-primary dark:hover:border-dark-primary font-label text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant cursor-pointer whitespace-nowrap"
            >
              Przywróć domyślne
            </button>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded border border-light-outline-variant dark:border-dark-outline-variant font-label text-label-lg text-light-on-surface dark:text-dark-on-surface cursor-pointer whitespace-nowrap"
            >
              Anuluj
            </button>
            {step === 'test' && (
              <button
                type="button"
                onClick={handleSave}
                className="px-5 py-2 rounded bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary hover:bg-light-primary-container dark:hover:opacity-90 font-label text-label-lg cursor-pointer whitespace-nowrap"
              >
                Zapisz kalibrację
              </button>
            )}
          </div>
        </div>
      </div>
    </dialog>
  );
}
