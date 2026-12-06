import { useEffect, useRef } from 'react'
import { clonePose, paths, poses } from './face'
import type { Mood } from './face'

export type Side = 'left' | 'right'

export function RobotArt({ mood, look, throwing, registering = false, pose: stance, trackPointer = true }: {
  trackPointer?: boolean; mood: Mood; look?: Side; throwing?: Side; registering?: boolean; pose?: 'presenting'
}) {
  const drawing = useRef<SVGSVGElement>(null)
  const head = useRef<SVGGElement>(null)
  const gaze = useRef<SVGGElement>(null)
  const face = useRef<(SVGPathElement | null)[]>([])
  const pose = useRef(clonePose(poses.neutral))

  useEffect(() => {
    const initial = clonePose(pose.current)
    const target = poses[mood]
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    let frame = 0
    let start: number | undefined
    function draw(now: number) {
      start ??= now
      const t = reduced ? 1 : Math.min(1, (now - start) / 280)
      const ease = t * t * (3 - 2 * t)
      pose.current = initial.map((path, i) => path.map((value, j) => value + (target[i][j] - value) * ease))
      paths(pose.current).forEach((path, i) => face.current[i]?.setAttribute('d', path))
      if (t < 1) frame = requestAnimationFrame(draw)
    }
    frame = requestAnimationFrame(draw)
    return () => cancelAnimationFrame(frame)
  }, [mood])

  useEffect(() => {
    if (!trackPointer) return
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)')
    const side = look === 'left' ? -1 : look === 'right' ? 1 : 0
    let targetX = side
    let targetY = side ? .7 : 0
    let x = 0
    let y = 0
    let frame = 0
    function draw() {
      frame = 0
      x += (targetX - x) * .2
      y += (targetY - y) * .2
      head.current?.setAttribute('transform', `translate(${x * 4} ${y * 2}) rotate(${x * 6} 320 178)`)
      gaze.current?.setAttribute('transform', `translate(${x * 10} ${y * 7})`)
      if (Math.abs(targetX - x) + Math.abs(targetY - y) > .005) frame = requestAnimationFrame(draw)
    }
    function track(event: PointerEvent) {
      if (look || event.pointerType === 'touch' || reduced.matches || !drawing.current) return
      const rect = drawing.current.getBoundingClientRect()
      const unit = Math.max(80, rect.width / 2)
      targetX = Math.max(-1, Math.min(1, (event.clientX - rect.x - rect.width / 2) / unit))
      targetY = Math.max(-1, Math.min(1, (event.clientY - rect.y - rect.height * .3) / unit))
      if (!frame) frame = requestAnimationFrame(draw)
    }
    if (!reduced.matches) {
      frame = requestAnimationFrame(draw)
      window.addEventListener('pointermove', track, { passive: true })
    } else {
      head.current?.removeAttribute('transform')
      gaze.current?.removeAttribute('transform')
    }
    return () => {
      cancelAnimationFrame(frame)
      window.removeEventListener('pointermove', track)
    }
  }, [look, trackPointer])

  const neutral = paths(poses.neutral)
  return <svg ref={drawing} className="mobile-robot-art" data-throw={throwing} data-register={registering} data-pose={stance}
    viewBox="130 25 380 354" aria-hidden="true">
    <ellipse cx="320" cy="368" rx="99" ry="10" fill="#090e10" opacity=".55" />
    {registering && <g className="mobile-robot-rail">
      <rect x="176" y="52" width="288" height="13" rx="6.5" fill="#a8f0bd" />
      <rect x="184" y="55" width="272" height="3" rx="1.5" fill="#e1fff0" opacity=".6" />
    </g>}
    <g className="mobile-robot-body">
      <g className="mobile-robot-arm mobile-robot-arm-left">
        <rect x="250" y="202" width="26" height="68" rx="9" transform="rotate(43 263 215)" fill="#55736f" />
        <path d="M224 250 L176 215" stroke="#55736f" strokeWidth="22" strokeLinecap="round" />
        <circle cx="224" cy="250" r="13" fill="#a2c2b9" />
        <rect data-robot-hand="left" x="159" y="197" width="32" height="28" rx="9" fill="#bde0d4" />
        <rect x="153" y="193" width="13" height="20" rx="5" fill="#7c9f96" />
      </g>
      <g className="mobile-robot-arm mobile-robot-arm-right">
        <rect x="364" y="202" width="26" height="68" rx="9" transform="rotate(-43 377 215)" fill="#55736f" />
        <path d="M416 250 L464 215" stroke="#55736f" strokeWidth="22" strokeLinecap="round" />
        <circle cx="416" cy="250" r="13" fill="#a2c2b9" />
        <rect data-robot-hand="right" x="449" y="197" width="32" height="28" rx="9" fill="#bde0d4" />
        <rect x="474" y="193" width="13" height="20" rx="5" fill="#7c9f96" />
      </g>
      {registering && <g className="mobile-robot-grip" fill="none" stroke="#55736f" strokeWidth="24" strokeLinecap="round" strokeLinejoin="round">
        <path d="M263 215 L216 154 L206 64 M377 215 L424 154 L434 64" />
        <g fill="#a2c2b9" stroke="none"><circle cx="216" cy="154" r="13" /><circle cx="424" cy="154" r="13" /></g>
        <g fill="#bde0d4" stroke="none"><rect x="190" y="51" width="32" height="26" rx="8" /><rect x="418" y="51" width="32" height="26" rx="8" /></g>
      </g>}
      <g fill="#55736f"><rect x="278" y="298" width="31" height="48" rx="9" /><rect x="331" y="298" width="31" height="48" rx="9" /></g>
      <g fill="#bde0d4"><rect x="269" y="338" width="46" height="20" rx="7" /><rect x="325" y="338" width="46" height="20" rx="7" /></g>
      <rect x="261" y="193" width="118" height="115" rx="21" fill="#a9c8bf" />
      <rect x="275" y="207" width="90" height="86" rx="13" fill="#d5ebe2" />
      <rect x="294" y="226" width="52" height="38" rx="8" fill="#263c3a" />
      <rect x="304" y="236" width="32" height="5" rx="2.5" fill="#a8f0bd" />
      <rect x="304" y="247" width="19" height="5" rx="2.5" fill="#78a89a" />
      <circle cx="320" cy="279" r="4" fill="#648d7e" />
      <rect x="304" y="171" width="32" height="27" rx="8" fill="#75978e" />
      {stance === 'presenting' && <g fill="none" stroke="#55736f" strokeWidth="24" strokeLinecap="round" strokeLinejoin="round">
        <path d="M263 215 L214 257 L201 327 M377 215 L426 257 L439 327" />
        <g fill="#a2c2b9" stroke="none"><circle cx="214" cy="257" r="13" /><circle cx="426" cy="257" r="13" /></g>
        <g fill="#bde0d4" stroke="none">
          <rect data-present-hand="left" x="185" y="314" width="32" height="26" rx="8" />
          <rect data-present-hand="right" x="423" y="314" width="32" height="26" rx="8" />
        </g>
      </g>}
      <g ref={head}>
        <rect x="313" y="51" width="14" height="30" rx="7" fill="#75978e" /><rect x="309" y="45" width="22" height="15" rx="5" fill="#a8f0bd" />
        <g fill="#75978e"><rect x="238" y="105" width="18" height="45" rx="7" /><rect x="384" y="105" width="18" height="45" rx="7" /></g>
        <rect x="249" y="77" width="142" height="106" rx="24" fill="#cfe7dd" /><rect x="262" y="90" width="116" height="76" rx="18" fill="#223633" />
        <g ref={gaze}>
          <g className="mobile-robot-eyes" fill="#b1ffca">
            {neutral.slice(0, 4).map((path, i) => <path key={i} ref={element => { face.current[i] = element }} d={path}
              fill={i < 2 ? undefined : 'none'} stroke={i < 2 ? undefined : '#b1ffca'} strokeWidth="2.5" strokeLinecap="round" />)}
          </g>
        </g>
        <path ref={element => { face.current[4] = element }} d={neutral[4]} fill="#b1ffca" stroke="#b1ffca" strokeWidth="2" strokeLinejoin="round" />
        {mood === 'excited' && <g fill="#8acfa5"><ellipse cx="276" cy="143" rx="7" ry="3" /><ellipse cx="364" cy="143" rx="7" ry="3" /></g>}
      </g>
    </g>
  </svg>
}
