import { useMemo, type CSSProperties } from 'react'
import './confetti.css'

/** One piece of the endless shower. */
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

/** One piece thrown out in the opening burst. */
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

const COLORS = ['#ffd166', '#ff9a5c', '#f9eccd', '#e8453c', '#87d6a8', '#ffe9b8', '#ffb3a7']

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
      // already falling all over the screen when it appears.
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

/** A celebration layer: one burst, then continuous falling confetti. */
export default function Confetti() {
  const shower = useMemo(() => makeShower(), [])
  const pops = useMemo(() => makePops(), [])

  return (
    <div className="confetti" aria-hidden="true">
      {shower.map((flake) => (
        <span
          key={flake.id}
          className={`confetti-rain is-${flake.shape}`}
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
          <span className="confetti-flake">{flake.shape === 'star' ? '✦' : null}</span>
        </span>
      ))}

      {pops.map((pop) => (
        <span
          key={pop.id}
          className={`confetti-pop${pop.round ? ' is-round' : ''}`}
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
  )
}
