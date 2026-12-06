import { ArrowRight } from 'lucide-react'
import type { LucideIcon } from 'lucide-react'
import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import type { MouseEvent } from 'react'
import { mobilePath } from '../app-navigation'
import { RobotArt } from './RobotArt'
import type { Side } from './RobotArt'
import type { Mood } from './face'
import './mobile-robot.css'

export type RobotChoice = { label: string; icon?: LucideIcon } & ({ href: string } | { action: () => void })

export function RobotDialogue({ step, title, message, choices, navigate, mood = 'happy', registering, compact, pageHeading, reply, navigationKey = '1' }: {
  step: string; title: string; message: string; choices?: readonly RobotChoice[]; navigate: (href: string) => void
  mood?: Mood; registering?: boolean; compact?: boolean; pageHeading?: boolean; reply?: string; navigationKey?: string
}) {
  const stage = useRef<HTMLDivElement>(null)
  const heading = useRef<HTMLHeadingElement>(null)
  const previousStep = useRef(step)
  const movement = useRef<Animation[]>([])
  const [look, setLook] = useState<Side>()
  const [flight, setFlight] = useState<{ side: Side; step: string }>()
  const throwing = flight?.step === step ? flight.side : undefined
  const [answer, setAnswer] = useState('')
  const hasChoices = Boolean(choices?.length)

  useEffect(() => {
    if (previousStep.current !== step) heading.current?.focus({ preventScroll: true })
    previousStep.current = step
  }, [step])

  useLayoutEffect(() => {
    const scene = stage.current
    if (!scene || !hasChoices) return
    const hands = scene.querySelectorAll<SVGElement>('[data-robot-hand]')
    function alignTiles() {
      if (!scene || movement.current.length) return
      const origin = scene.getBoundingClientRect()
      for (const hand of hands) {
        const rect = hand.getBoundingClientRect()
        const side = hand.dataset.robotHand
        scene.style.setProperty(`--hand-${side}-x`, `${rect.left + rect.width / 2 - origin.left}px`)
        scene.style.setProperty(`--hand-${side}-y`, `${rect.top + rect.height / 2 - origin.top}px`)
      }
    }
    alignTiles()
    const observer = new ResizeObserver(alignTiles)
    observer.observe(scene)
    return () => observer.disconnect()
  }, [hasChoices, step])

  useLayoutEffect(() => () => {
    const animations = movement.current
    movement.current = []
    animations.forEach(animation => animation.cancel())
  }, [step])

  async function choose(choice: RobotChoice, side: Side) {
    if (movement.current.length || !stage.current) return
    const scene = stage.current
    if (!window.matchMedia('(prefers-reduced-motion: reduce)').matches && typeof scene.animate === 'function') {
      const animations = Array.from(scene.querySelectorAll<HTMLElement>('[data-robot-tile]'), tile => {
        const tileSide = tile.dataset.robotTile
        const direction = tileSide === 'left' ? -1 : 1
        const selected = tileSide === side
        return tile.animate([
          { transform: 'none', opacity: 1 },
          { transform: `translateY(4px) rotate(${direction * -4}deg)`, opacity: 1, offset: .22 },
          { transform: `translate(${direction * (selected ? 25 : tile.offsetWidth + 32)}px, ${selected ? -scene.clientHeight : -18}px) rotate(${direction * 30}deg) scale(.72)`, opacity: 0 },
        ], { duration: 620, fill: 'forwards' })
      })
      movement.current = animations
      setFlight({ side, step })
      await Promise.allSettled(animations.map(animation => animation.finished))
      if (movement.current !== animations) return
      movement.current = []
      animations.forEach(animation => animation.cancel())
    }
    setFlight(undefined)
    setLook(undefined)
    setAnswer(choice.label)
    if ('href' in choice) navigate(choice.href)
    else choice.action()
  }

  function follow(event: MouseEvent<HTMLAnchorElement>, choice: RobotChoice, side: Side) {
    if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return
    event.preventDefault()
    void choose(choice, side)
  }

  const Heading = pageHeading ? 'h1' : 'h2'
  const displayedAnswer = reply || answer
  return <section className="mobile-robot-dialogue" aria-label="Rozmowa z robotem">
    <div className="mobile-robot-intro">
      {displayedAnswer && <p className="mobile-robot-answer"><span>Ty</span> {displayedAnswer}</p>}
      <div className="mobile-robot-message">
        <Heading ref={heading} data-mobile-dialogue-heading tabIndex={-1}>{title}</Heading>
        <p aria-live="polite">{message}</p>
      </div>
    </div>
    <div className="mobile-robot-stage" ref={stage} data-compact={compact || undefined}
      role={hasChoices ? 'group' : undefined} aria-label={hasChoices ? 'Odpowiedzi robota' : undefined}
      data-nav-key={hasChoices ? navigationKey : undefined} data-nav-container={hasChoices ? 'true' : undefined}>
      <RobotArt mood={throwing || look ? 'excited' : mood} look={throwing || look} throwing={throwing} registering={registering} />
      {hasChoices && <div key={step} className="mobile-robot-held" aria-busy={Boolean(throwing)}>
        {choices?.map((choice, index) => {
          const side = index === 0 ? 'left' : 'right'
          const Icon = choice.icon || ArrowRight
          const tile = {
            'data-robot-tile': side,
            className: 'mobile-robot-tile' + (index === 0 ? ' mobile-robot-primary' : ''),
            onPointerEnter: () => setLook(side),
            onPointerLeave: () => setLook(undefined),
            onFocus: () => setLook(side),
            onBlur: () => setLook(undefined),
          }
          const label = <><span>{choice.label}</span><Icon size={18} aria-hidden="true" /></>
          return <div key={choice.label} className="mobile-robot-tile-position" data-held-tile={side}>
            {'href' in choice
              ? <a {...tile} href={mobilePath(choice.href)} aria-disabled={Boolean(throwing)} onClick={event => follow(event, choice, side)}>{label}</a>
              : <button {...tile} type="button" disabled={Boolean(throwing)} onClick={() => void choose(choice, side)}>{label}</button>}
          </div>
        })}
      </div>}
    </div>
  </section>
}
