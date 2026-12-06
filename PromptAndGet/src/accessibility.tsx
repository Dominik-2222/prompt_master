import { useCallback, useEffect, useMemo, useState } from 'react'
import type { ReactNode } from 'react'
import { Context } from './accessibility-context'
import { inMobile } from './app-navigation'
import type { Controls, HeadGestureCalibration, Preferences } from './accessibility-context'

const baseline: HeadGestureCalibration = {
  calibrated: false, thresholdLeft: 0.038, thresholdRight: 0.038,
  thresholdDown: 0.032, thresholdUp: 0.032, speed: 'normal',
}
const initial: Preferences = {
  magnifierZoom: 2, magnifierLarge: false, fontSize: 'md', fontFamily: 'outfit', showNavNumbers: true, headTrackingEnabled: false,
  headTrackingSensitivity: 'medium', headGestureCalibration: baseline,
}
const key = 'promptandget-accessibility-v2'

function load(path: string): Preferences {
  const defaults = inMobile(path) ? { ...initial, showNavNumbers: false } : initial
  try {
    const stored = localStorage.getItem(key)
    const saved = JSON.parse(stored || localStorage.getItem('promptandget-accessibility') || '{}')
    if (!stored) delete saved.headGestureCalibration
    return { ...defaults, ...saved, headGestureCalibration: { ...baseline, ...saved.headGestureCalibration }, headTrackingEnabled: false }
  } catch { return defaults }
}

export function AccessibilityProvider({ currentPath, navigate, children }: Pick<Controls, 'currentPath' | 'navigate'> & { children: ReactNode }) {
  const [settings, setSettings] = useState(() => load(currentPath.split(/[?#]/, 1)[0]))
  const [magnifierEnabled, setMagnifierEnabled] = useState(false)
  const [headCalibrationOpen, setOpen] = useState(false)
  const [headTrackingCalibrateNonce, setNonce] = useState(0)

  useEffect(() => {
    const html = document.documentElement
    html.dataset.fontSize = settings.fontSize
    html.dataset.fontFamily = settings.fontFamily
    html.dataset.navNumbers = String(settings.showNavNumbers)
    localStorage.setItem(key, JSON.stringify(settings))
  }, [settings])

  const setSetting = useCallback(<K extends keyof Preferences>(field: K, value: Preferences[K]) => {
    setSettings(previous => ({ ...previous, [field]: value }))
  }, [])
  const triggerHeadTrackingRecalibrate = useCallback(() => setNonce(value => value + 1), [])
  const value = useMemo<Controls>(() => ({
    settings, setSetting, magnifierEnabled, setMagnifierEnabled, currentPath, navigate, headCalibrationOpen, headTrackingCalibrateNonce, triggerHeadTrackingRecalibrate,
    setHeadTrackingEnabled: enabled => { if (!enabled) setOpen(false); setSetting('headTrackingEnabled', enabled) },
    saveHeadCalibration: calibration => {
      setSetting('headGestureCalibration', calibration)
      triggerHeadTrackingRecalibrate()
    },
    resetHeadCalibration: () => {
      setSetting('headGestureCalibration', baseline)
      triggerHeadTrackingRecalibrate()
    },
    openHeadCalibration: () => { setSetting('headTrackingEnabled', true); setOpen(true) },
    closeHeadCalibration: () => setOpen(false),
  }), [settings, setSetting, magnifierEnabled, currentPath, navigate, headCalibrationOpen, headTrackingCalibrateNonce, triggerHeadTrackingRecalibrate])
  return <Context.Provider value={value}>{children}</Context.Provider>
}
