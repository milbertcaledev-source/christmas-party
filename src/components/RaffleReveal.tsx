import { useEffect, useMemo, useState, type CSSProperties } from 'react'
import type { RaffleWinner } from '../lib/raffleStore'
import './raffle-reveal.css'

/**
 * The big-screen moment: a wrapped gift wobbles, its lid pops off, confetti
 * bursts everywhere, and the drawn name lands in the middle of the display.
 * It stays up until the admin clears it from /admin.
 */

type Phase = 'shaking' | 'open'

/** One piece of the endless shower falling behind the name. */
type Flake = {
  id: number
  left: number
  delay: number
  duration: number
  flutter: number
  sway: number
  drift: number
  width: number
  height: number
  color: string
  shape: 'rect' | 'round' | 'strip' | 'star'
}

/** One piece thrown out of the box the moment it pops open. */
type Pop = {
  id: number
  x: number
  y: number
  spin: number
  width: number
  height: number
  color: string
  round: boolean
  delay: number
  duration: number
}

const COLORS = [
  '#ffd166',
  '#ff9a5c',
  '#f9eccd',
  '#e8453c',
  '#87d6a8',
  '#ffe9b8',
  '#ffb3a7',
]

const GOLD = '#ffe3a3'

const between = (min: number, max: number) => min + Math.random() * (max - min)
const pick = <T,>(list: T[]): T => list[Math.floor(Math.random() * list.length)]

function makeShower(): Flake[] {
  return Array.from({ length: 110 }, (_, id) => {
    const shape: Flake['shape'] =
      id % 13 === 0
        ? 'star'
        : id % 5 === 0
          ? 'strip'
          : id % 3 === 0
            ? 'round'
            : 'rect'

    return {
      id,
      left: between(-2, 102),
      // Negative starts spread the stream out immediately, so the shower is
      // already falling all over the screen when the box opens.
      delay: between(-9, 0),
      duration: between(4.5, 9.5),
      flutter: between(1.2, 3.2),
      sway: between(0.7, 2.8),
      drift: between(-7, 7),
      width:
        shape === 'star' ? between(11, 17) : shape === 'strip' ? between(4, 6) : between(6, 12),
      height:
        shape === 'star' ? between(11, 17) : shape === 'strip' ? between(15, 28) : between(8, 16),
      color: shape === 'star' ? GOLD : pick(COLORS),
      shape,
    }
  })
}

function makePops(): Pop[] {
  return Array.from({ length: 56 }, (_, id) => {
    const angle = between(0, Math.PI * 2)
    const distance = between(16, 46)

    return {
      id,
      x: Math.cos(angle) * distance,
      // Bias the explosion upwards so it reads like a party popper.
      y: Math.sin(angle) * distance - 12,
      spin: between(-720, 720),
      width: between(5, 12),
      height: between(8, 18),
      color: pick(COLORS),
      round: Math.random() > 0.78,
      delay: between(0, 0.14),
      duration: between(1.2, 2),
    }
  })
}

/** Little emoji and sparkle bits thrown up out of the box when it opens. */
const BURST = [
  { x: -18, y: -22, r: -35, glyph: '🎉' },
  { x: 16, y: -24, r: 30, glyph: '🎊' },
  { x: -30, y: -8, r: -60, glyph: '✦' },
  { x: 30, y: -6, r: 60, glyph: '✦' },
  { x: -12, y: -32, r: -10, glyph: '✨' },
  { x: 12, y: -34, r: 15, glyph: '✨' },
]

function Reveal({ winner }: { winner: RaffleWinner }) {
  const [phase, setPhase] = useState<Phase>('shaking')
  const [pops, setPops] = useState<Pop[]>([])
  const shower = useMemo(() => makeShower(), [])

  useEffect(() => {
    // Let the box wobble and build a little suspense before it bursts open.
    const timer = window.setTimeout(() => {
      setPops(makePops())
      setPhase('open')
    }, 1900)

    return () => window.clearTimeout(timer)
  }, [])

  return (
    <section
      className={`reveal is-${phase}`}
      role="status"
      aria-live="polite"
      aria-label={phase === 'open' ? `${winner.name} was drawn` : 'Opening the gift box'}
    >
      <div className="reveal-shade" aria-hidden="true" />

      <div className="reveal-stage">
        <p className="reveal-kicker">The Blessing Dip</p>

        <div className="reveal-box" aria-hidden="true">
          <span className="reveal-halo" />
          <span className="reveal-rays" />

          <div className="reveal-box-body">
            <span className="reveal-ribbon reveal-ribbon-v" />
            <span className="reveal-ribbon reveal-ribbon-h" />
            <span className="reveal-box-shine" />
          </div>

          <div className="reveal-lid">
            <span className="reveal-lid-ribbon" />
            <span className="reveal-bow">
              <span className="reveal-bow-loop left" />
              <span className="reveal-bow-loop right" />
              <span className="reveal-bow-knot" />
            </span>
          </div>

          <span className="reveal-glint g1">✦</span>
          <span className="reveal-glint g2">✦</span>
          <span className="reveal-glint g3">✦</span>

          {BURST.map((bit, index) => (
            <span
              key={index}
              className="reveal-burst"
              style={
                {
                  '--x': `${bit.x}vh`,
                  '--y': `${bit.y}vh`,
                  '--r': `${bit.r}deg`,
                  animationDelay: `${0.05 * index}s`,
                } as CSSProperties
              }
            >
              {bit.glyph}
            </span>
          ))}
        </div>

        {phase === 'shaking' ? (
          <p className="reveal-wait">
            Opening the box
            <span className="reveal-dots">
              <span>.</span>
              <span>.</span>
              <span>.</span>
            </span>
          </p>
        ) : (
          <div className="reveal-winner">
            <p className="reveal-lead">The blessing goes to</p>
            <p className="reveal-name">{winner.name}</p>
            <p className="reveal-cheer">Maligayang Pasko! 🎄</p>
          </div>
        )}
      </div>

      <div className="reveal-confetti" aria-hidden="true">
        {phase === 'open' &&
          shower.map((flake) => (
            <span
              key={flake.id}
              className={`reveal-rain is-${flake.shape}`}
              style={{
                left: `${flake.left}%`,
                width: `${flake.width}px`,
                height: `${flake.height}px`,
                animationDelay: `${flake.delay}s`,
                animationDuration: `${flake.duration}s`,
                ['--c' as string]: flake.color,
                ['--flutter' as string]: `${flake.flutter}s`,
                ['--sway' as string]: `${flake.sway}vw`,
                ['--drift' as string]: `${flake.drift}vw`,
              }}
            >
              <span className="reveal-flake">{flake.shape === 'star' ? '✦' : null}</span>
            </span>
          ))}

        {pops.map((pop) => (
          <span
            key={pop.id}
            className={`reveal-pop${pop.round ? ' is-round' : ''}`}
            style={
              {
                width: `${pop.width}px`,
                height: `${pop.height}px`,
                background: pop.color,
                animationDelay: `${pop.delay}s`,
                animationDuration: `${pop.duration}s`,
                ['--tx' as string]: `${pop.x}vh`,
                ['--ty' as string]: `${pop.y}vh`,
                ['--r' as string]: `${pop.spin}deg`,
              } as CSSProperties
            }
          />
        ))}
      </div>
    </section>
  )
}

export default function RaffleReveal({ winner }: { winner: RaffleWinner | null }) {
  if (!winner) return null

  // A fresh draw gets a fresh component, restarting the wobble and confetti.
  return <Reveal key={winner.id} winner={winner} />
}
