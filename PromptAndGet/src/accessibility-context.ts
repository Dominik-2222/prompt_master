import { createContext, useContext } from 'react'

export type HeadGestureSpeed = 'fast' | 'normal' | 'calm'
export type HeadTrackingSensitivity = 'low' | 'medium' | 'high'
export type HeadGestureCalibration = {
  calibrated: boolean
  thresholdLeft: number
  thresholdRight: number
  thresholdDown: number
  thresholdUp: number
  speed: HeadGestureSpeed
  calibratedAt?: string
}

export type MagnifierZoom = 1.5 | 2 | 2.5 | 3

export type Preferences = {
  magnifierZoom: MagnifierZoom
  magnifierLarge: boolean
  fontSize: 'sm' | 'md' | 'lg'
  fontFamily: 'outfit' | 'atkinson' | 'serif'
  showNavNumbers: boolean
  headTrackingEnabled: boolean
  headTrackingSensitivity: HeadTrackingSensitivity
  headGestureCalibration: HeadGestureCalibration
}
export type Controls = {
  settings: Preferences
  magnifierEnabled: boolean
  setMagnifierEnabled: (enabled: boolean) => void
  setSetting: <K extends keyof Preferences>(key: K, value: Preferences[K]) => void
  setHeadTrackingEnabled: (value: boolean) => void
  saveHeadCalibration: (value: HeadGestureCalibration) => void
  resetHeadCalibration: () => void
  openHeadCalibration: () => void
  closeHeadCalibration: () => void
  headCalibrationOpen: boolean
  headTrackingCalibrateNonce: number
  triggerHeadTrackingRecalibrate: () => void
  currentPath: string
  navigate: (path: string) => void
}
export const Context = createContext<Controls | null>(null)

export function useAccessibility() {
  const value = useContext(Context)
  if (!value) throw new Error('Brak konfiguracji dostępności.')
  return value
}
