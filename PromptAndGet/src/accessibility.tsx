import { useCallback, useEffect, useMemo, useState } from 'react'
import type { ReactNode } from 'react'
import { Context } from './accessibility-context'
import type { Controls, HeadGestureCalibration, Preferences } from './accessibility-context'

const baseline: HeadGestureCalibration = {
  calibrated: false, thresholdLeft: 0.057, thresholdRight: 0.057,
  thresholdDown: 0.052, thresholdUp: 0.052, speed: 'normal',
}
const initial: Preferences = {
  fontSize: 'md', fontFamily: 'outfit', showNavNumbers: true, headTrackingEnabled: false,
  headTrackingSensitivity: 'medium', headGestureCalibration: baseline,
}
const key = 'promptandget-accessibility'

function load(): Preferences {
  try {
    const saved = JSON.parse(localStorage.getItem(key) || '{}')
    return { ...initial, ...saved, headGestureCalibration: { ...baseline, ...saved.headGestureCalibration }, headTrackingEnabled: false }
  } catch { return initial }
}

export function AccessibilityProvider({ currentPath, navigate, children }: Pick<Controls, 'currentPath' | 'navigate'> & { children: ReactNode }) {
  const [settings, setSettings] = useState(load)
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
    settings, setSetting, currentPath, navigate, headCalibrationOpen, headTrackingCalibrateNonce, triggerHeadTrackingRecalibrate,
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
  }), [settings, setSetting, currentPath, navigate, headCalibrationOpen, headTrackingCalibrateNonce, triggerHeadTrackingRecalibrate])
  return <Context.Provider value={value}>{children}</Context.Provider>
}
