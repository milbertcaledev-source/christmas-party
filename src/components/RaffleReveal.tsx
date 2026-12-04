import { useEffect, useState, type CSSProperties } from 'react'
import Confetti from './Confetti'
import type { RaffleWinner } from '../lib/raffleStore'
import './raffle-reveal.css'

/**
 * The big-screen moment: a wrapped gift wobbles, its lid pops off, confetti
 * bursts everywhere, and the drawn name lands in the middle of the display.
 * It stays up until the admin clears it from /admin.
 */

type Phase = 'shaking' | 'open'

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

  useEffect(() => {
    // Let the box wobble and build a little suspense before it bursts open.
    const timer = window.setTimeout(() => setPhase('open'), 1900)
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

      {phase === 'open' && <Confetti />}
    </section>
  )
}

export default function RaffleReveal({ winner }: { winner: RaffleWinner | null }) {
  if (!winner) return null

  // A fresh draw gets a fresh component, restarting the wobble and confetti.
  return <Reveal key={winner.id} winner={winner} />
}
