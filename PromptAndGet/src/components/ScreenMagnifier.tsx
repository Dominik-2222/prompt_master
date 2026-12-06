import { Maximize, Minus, Plus, Search, X } from 'lucide-react'
import { useEffect, useRef } from 'react'
import { useAccessibility } from '../accessibility-context'
import type { MagnifierZoom } from '../accessibility-context'

function mirrorPage(source: HTMLElement) {
  const mirror = source.cloneNode(true) as HTMLElement
  const fields = source.querySelectorAll<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>('input, select, textarea')
  mirror.querySelectorAll<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>('input, select, textarea').forEach((copy, index) => {
    const field = fields[index]
    if (copy instanceof HTMLInputElement && field instanceof HTMLInputElement) {
      // The visual mirror never reads or contains the actual password or any file.
      if (field.type !== 'file') copy.value = field.type === 'password' ? '' : field.value
      copy.checked = field.checked
    } else copy.value = field.value
  })
  mirror.querySelectorAll('[data-nav-overlay], .gesture-panel, dialog, script, iframe, video, audio').forEach(element => element.remove())
  mirror.removeAttribute('id')
  mirror.querySelectorAll('[id]').forEach(element => element.removeAttribute('id'))
  mirror.querySelectorAll('input,button,textarea,select').forEach(element => element.removeAttribute('name'))
  mirror.inert = true
  return mirror
}

const levels: MagnifierZoom[] = [1.5, 2, 2.5, 3]

export function MagnifierToggle() {
  const { magnifierEnabled, setMagnifierEnabled } = useAccessibility()
  return <button type="button" className="btn quiet icon-btn" aria-pressed={magnifierEnabled}
    aria-label={magnifierEnabled ? 'Wyłącz lupę ekranową' : 'Włącz lupę ekranową'}
    onClick={() => setMagnifierEnabled(!magnifierEnabled)}><Search size={18} /></button>
}

export function ScreenMagnifier() {
  const { settings, setSetting, magnifierEnabled, setMagnifierEnabled } = useAccessibility()
  const lens = useRef<HTMLDivElement>(null)
  const frame = useRef<HTMLDivElement>(null)
  const pointer = useRef<{ x: number; y: number } | null>(null)
  const zoom = settings.magnifierZoom

  useEffect(() => {
    function track(event: PointerEvent) { pointer.current = { x: event.clientX, y: event.clientY } }
    function keys(event: KeyboardEvent) {
      if (event.defaultPrevented || document.querySelector('dialog[open]')) return
      if (event.key === 'Escape' && magnifierEnabled) {
        setMagnifierEnabled(false)
      } else if (event.altKey && !event.ctrlKey && !event.metaKey && (
        ['Equal', 'NumpadAdd', 'Minus', 'NumpadSubtract'].includes(event.code) || ['=', '+', '-'].includes(event.key))) {
        event.preventDefault()
        const direction = ['Minus', 'NumpadSubtract'].includes(event.code) || event.key === '-' ? -1 : 1
        if (!magnifierEnabled) setMagnifierEnabled(true)
        else setSetting('magnifierZoom', levels[Math.max(0, Math.min(3, levels.indexOf(zoom) + direction))])
      }
    }
    function wheel(event: WheelEvent) {
      if (!magnifierEnabled || !event.altKey || !event.deltaY || document.querySelector('dialog[open]')) return
      event.preventDefault()
      const direction = event.deltaY < 0 ? 1 : -1
      setSetting('magnifierZoom', levels[Math.max(0, Math.min(3, levels.indexOf(zoom) + direction))])
    }
    window.addEventListener('wheel', wheel, { passive: false })
    window.addEventListener('pointermove', track, { passive: true })
    window.addEventListener('keydown', keys)
    return () => { window.removeEventListener('wheel', wheel); window.removeEventListener('pointermove', track); window.removeEventListener('keydown', keys) }
  }, [magnifierEnabled, setMagnifierEnabled, setSetting, zoom])

  useEffect(() => {
    const source = document.getElementById('magnifier-source')
    const glass = lens.current
    const viewport = frame.current
    if (!magnifierEnabled || !source || !glass || !viewport) return
    const mirrorSource = source, windowGlass = glass, windowViewport = viewport
    let requested = 0
    let dirty = true

    function draw() {
      requested = 0
      if (dirty) { windowViewport.replaceChildren(mirrorPage(mirrorSource)); dirty = false }
      const width = windowGlass.clientWidth, height = windowGlass.clientHeight
      const { x, y } = pointer.current || { x: innerWidth / 2, y: innerHeight / 2 }
      const left = Math.max(4, Math.min(innerWidth - width - 8, x + width + 24 < innerWidth ? x + 24 : x - width - 20))
      const top = Math.max(4, Math.min(innerHeight - height - 8, y + height + 24 < innerHeight ? y + 24 : y - height - 20))
      windowGlass.style.left = left + 'px'
      windowGlass.style.top = top + 'px'
      windowViewport.style.width = innerWidth + 'px'
      windowViewport.style.height = innerHeight + 'px'
      windowViewport.style.transform = `translate(${width / 2 - x * zoom}px, ${height / 2 - y * zoom}px) scale(${zoom})`
      windowViewport.scrollTop = scrollY
      windowViewport.scrollLeft = scrollX
    }

    function request() { if (!requested) requested = requestAnimationFrame(draw) }
    function refresh() { dirty = true; request() }
    function focus(event: FocusEvent) {
      if (!(event.target instanceof HTMLElement) || !mirrorSource.contains(event.target)) return
      const rect = event.target.getBoundingClientRect()
      pointer.current = { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 }
      request()
    }
    const observer = new MutationObserver(refresh)
    observer.observe(mirrorSource, { subtree: true, childList: true, attributes: true, characterData: true })
    mirrorSource.addEventListener('input', refresh)
    mirrorSource.addEventListener('change', refresh)
    window.addEventListener('pointermove', request, { passive: true })
    window.addEventListener('scroll', request, { passive: true })
    window.addEventListener('resize', request)
    window.addEventListener('focusin', focus)
    request()
    return () => {
      observer.disconnect()
      cancelAnimationFrame(requested)
      mirrorSource.removeEventListener('input', refresh)
      mirrorSource.removeEventListener('change', refresh)
      window.removeEventListener('pointermove', request)
      window.removeEventListener('scroll', request)
      window.removeEventListener('resize', request)
      window.removeEventListener('focusin', focus)
    }
  }, [magnifierEnabled, zoom, settings.magnifierLarge])

  if (!magnifierEnabled) return null
  return <div data-nav-overlay="true" className="magnifier">
    <div ref={lens} className={'screen-lens' + (settings.magnifierLarge ? ' large' : '')} aria-hidden="true">
      <div ref={frame} className="screen-lens-viewport" />
      <span className="screen-lens-cross" />
    </div>
    <div className="magnifier-controls panel" role="group" aria-label="Sterowanie lupą">
      <strong>{zoom.toLocaleString('pl-PL')}×</strong>
      <button className="btn quiet icon-btn" aria-label="Zmniejsz powiększenie" disabled={zoom === 1.5}
        onClick={() => setSetting('magnifierZoom', levels[levels.indexOf(zoom) - 1])}><Minus size={16} /></button>
      <button className="btn quiet icon-btn" aria-label="Zwiększ powiększenie" disabled={zoom === 3}
        onClick={() => setSetting('magnifierZoom', levels[levels.indexOf(zoom) + 1])}><Plus size={16} /></button>
      <button className="btn quiet icon-btn" aria-label="Duże okno lupy" aria-pressed={settings.magnifierLarge}
        onClick={() => setSetting('magnifierLarge', !settings.magnifierLarge)}><Maximize size={16} /></button>
      <button className="btn quiet icon-btn" aria-label="Zamknij lupę" onClick={() => setMagnifierEnabled(false)}><X size={16} /></button>
    </div>
  </div>
}
