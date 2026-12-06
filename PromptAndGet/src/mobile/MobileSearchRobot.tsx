import { ChevronLeft, ChevronRight } from 'lucide-react'
import { useRef } from 'react'
import type { ReactNode, TouchEvent } from 'react'
import { RobotArt } from './RobotArt'
import './mobile-robot.css'

export function MobileResultDeck({ children, index, count, onChoose }: {
  children: ReactNode; index: number; count: number; onChoose: (index: number) => void
}) {
  const touch = useRef<{ x: number; y: number } | null>(null)
  function finishSwipe(event: TouchEvent) {
    const start = touch.current
    touch.current = null
    if (!start || !event.changedTouches.length) return
    const finger = event.changedTouches[0]
    const dx = finger.clientX - start.x
    if (Math.abs(dx) < 48 || Math.abs(dx) < Math.abs(finger.clientY - start.y) * 1.4) return
    const next = index + (dx < 0 ? 1 : -1)
    if (next >= 0 && next < count) onChoose(next)
  }
  return <section className="mobile-presenter" aria-label="Propozycje robota">
    <h2>Dopasowania</h2>
    <div className="mobile-presenter-controls" data-nav-key="4" data-nav-container="true">
      <button type="button" className="btn quiet" onClick={() => onChoose(index - 1)} disabled={index === 0} aria-label="Poprzednia propozycja"><ChevronLeft size={22} /></button>
      <span className="mobile-presenter-count" role="status">Propozycja {index + 1} z {count}</span>
      <button type="button" className="btn quiet" onClick={() => onChoose(index + 1)} disabled={index + 1 >= count} aria-label="Następna propozycja"><ChevronRight size={22} /></button>
    </div>
    <RobotArt pose="presenting" mood="excited" look={count > 1 ? index % 2 ? 'left' : 'right' : undefined} />
    <div className="mobile-presenter-card" key={index} onTouchStart={event => {
      const finger = event.touches[0]
      touch.current = event.touches.length === 1 ? { x: finger.clientX, y: finger.clientY } : null
    }} onTouchEnd={finishSwipe} onTouchCancel={() => { touch.current = null }}>{children}</div>
  </section>
}
