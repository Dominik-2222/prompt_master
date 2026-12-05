import { useEffect, useRef, useState } from 'react'
import { useAccessibility } from '../accessibility-context'
import { activateControl, isEditing, navControls, navSections } from '../navigation-controls'

type Badge = { number: number; left: number; top: number }
type Scope = { label: string; total: number; badges: Badge[] }

export function KeyboardNavigation() {
  const { settings, currentPath } = useAccessibility()
  const [scopeView, setView] = useState<Scope | null>(null)
  const exitRef = useRef<() => void>(() => {})

  useEffect(() => {
    if (!settings.showNavNumbers) return
    const root = document.documentElement
    let scope: HTMLElement | null = null
    let prefix = ''
    let timer: number | undefined
    let highlight: number | undefined
    let highlighted: HTMLElement | undefined
    let frame = 0
    const scrollBehavior = window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth'

    function measure() {
      if (!scope?.isConnected || !navSections().includes(scope)) { exit(); return }
      const controls = navControls(scope)
      if (!controls.length) { exit(); return }
      const badges = controls.flatMap((control, index) => {
        const rect = control.getBoundingClientRect()
        if (rect.bottom < 0 || rect.top > innerHeight || rect.right < 0 || rect.left > innerWidth) return []
        return [{ number: index + 1, left: Math.max(4, Math.min(innerWidth - 27, rect.left - 5)), top: Math.max(4, rect.top - 8) }]
      })
      const label = scope.getAttribute('aria-label') || scope.querySelector('h1,h2,h3')?.textContent || 'Sekcja ' + scope.dataset.navKey
      setView({ badges, label, total: controls.length })
    }
    function scheduleMeasure() {
      window.cancelAnimationFrame(frame)
      frame = window.requestAnimationFrame(measure)
    }
    const observer = new MutationObserver(scheduleMeasure)
    const resize = new ResizeObserver(scheduleMeasure)
    function resetPrefix() {
      window.clearTimeout(timer)
      prefix = ''
    }
    function exit() {
      const previous = scope
      scope = null
      resetPrefix()
      observer.disconnect()
      resize.disconnect()
      window.cancelAnimationFrame(frame)
      delete root.dataset.navScoped
      if (previous) delete previous.dataset.navCellActive
      setView(null)
    }
    exitRef.current = exit

    function enter(target: HTMLElement) {
      scope = target
      root.dataset.navScoped = 'true'
      target.dataset.navCellActive = 'true'
      target.tabIndex = -1
      target.focus({ preventScroll: true })
      observer.observe(target, { subtree: true, childList: true, attributes: true,
        attributeFilter: ['disabled', 'hidden', 'class', 'aria-hidden', 'aria-disabled', 'open'] })
      resize.observe(target)
      scheduleMeasure()
    }

    function activate(target: HTMLElement, scoped: boolean) {
      highlighted?.removeAttribute('data-nav-active')
      highlighted = target
      target.dataset.navActive = 'true'
      window.clearTimeout(highlight)
      highlight = window.setTimeout(() => target.removeAttribute('data-nav-active'), 700)
      target.scrollIntoView({ block: scoped ? 'nearest' : 'center', behavior: scrollBehavior })
      if (scoped || target.matches('a,button')) {
        activateControl(target)
        if (scoped) scheduleMeasure()
      } else if (target.dataset.navAction !== 'focus-only' && navControls(target).length) {
        enter(target)
      } else {
        target.tabIndex = -1
        target.focus({ preventScroll: true })
      }
    }

    function onKey(event: KeyboardEvent) {
      if (event.ctrlKey || event.altKey || event.metaKey || event.shiftKey || event.repeat || event.defaultPrevented) return
      if (document.querySelector('dialog[open], [aria-modal=true]')) return
      const active = document.activeElement
      const editing = isEditing(active)
      if (event.key === 'Escape') {
        if (editing && active instanceof HTMLElement) { event.preventDefault(); active.blur() }
        else if (scope) { event.preventDefault(); exit() }
        return
      }
      if (editing || !/^\d$/.test(event.key)) return
      if (scope && event.key === '0' && !prefix) { event.preventDefault(); exit(); return }
      const scoped = Boolean(scope)
      const targets = scope ? navControls(scope) : navSections()
      const entries = targets.map((target, index) => ({ target, key: scoped ? String(index + 1) : target.dataset.navKey || '' }))
      const code = prefix + event.key
      const match = entries.find(entry => entry.key === code)
      const more = entries.some(entry => entry.key !== code && entry.key.startsWith(code))
      resetPrefix()
      if (!match && !more) return
      event.preventDefault()
      if (more) {
        prefix = code
        timer = window.setTimeout(() => { prefix = ''; if (match) activate(match.target, scoped) }, 330)
      } else if (match) activate(match.target, scoped)
    }

    function onPointer(event: PointerEvent) {
      if (scope && event.target instanceof Element && !scope.contains(event.target) && !event.target.closest('[data-nav-overlay=true]')) exit()
    }
    function viewportChanged() { if (scope) scheduleMeasure() }
    window.addEventListener('keydown', onKey)
    window.addEventListener('pointerdown', onPointer)
    window.addEventListener('scroll', viewportChanged, true)
    window.addEventListener('resize', viewportChanged)
    return () => {
      window.removeEventListener('keydown', onKey)
      window.removeEventListener('pointerdown', onPointer)
      window.removeEventListener('scroll', viewportChanged, true)
      window.removeEventListener('resize', viewportChanged)
      window.clearTimeout(highlight)
      highlighted?.removeAttribute('data-nav-active')
      exit()
    }
  }, [settings.showNavNumbers, currentPath])

  if (!settings.showNavNumbers || !scopeView) return null
  return <div className="nav-overlay" data-nav-overlay="true">
    {scopeView.badges.map(badge => <span className="nav-control-number" key={badge.number} aria-hidden="true"
      style={{ left: badge.left, top: badge.top }}>{badge.number}</span>)}
    <div className="nav-overlay-bar panel">
      <span role="status"><strong>{scopeView.label}</strong> · Wybierz 1–{scopeView.total}</span>
      <button className="btn quiet" onClick={() => exitRef.current()}>0 · Wyjdź do widoku ogólnego</button>
    </div>
  </div>
}
