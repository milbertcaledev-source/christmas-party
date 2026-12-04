import { useEffect, useState } from 'react'
import Confetti from './Confetti'
import type { ExchangePair } from '../lib/exchangeStore'
import './exchange-reveal.css'

/**
 * The exchange gift on the big screen: the names shuffle for a moment, then
 * every pairing is revealed at once so each person can find their name.
 */

type Phase = 'shuffling' | 'revealed'

function Reveal({ pairs }: { pairs: ExchangePair[] }) {
  const [phase, setPhase] = useState<Phase>('shuffling')

  useEffect(() => {
    const timer = window.setTimeout(() => setPhase('revealed'), 2100)
    return () => window.clearTimeout(timer)
  }, [])

  return (
    <section
      className={`exchange is-${phase}`}
      role="status"
      aria-live="polite"
      aria-label="Exchange gift pairings"
    >
      <div className="exchange-shade" aria-hidden="true" />

      <div className="exchange-stage">
        <p className="exchange-kicker">Exchange Gift</p>

        {phase === 'shuffling' ? (
          <div className="exchange-shuffle" aria-hidden="true">
            <span className="exchange-halo" />
            <span className="exchange-rays" />
            <span className="exchange-gift">🎁</span>
            <span className="exchange-glint e1">✦</span>
            <span className="exchange-glint e2">✦</span>
            <span className="exchange-glint e3">✦</span>
            <p className="exchange-wait">
              Shuffling the names
              <span className="exchange-dots">
                <span>.</span>
                <span>.</span>
                <span>.</span>
              </span>
            </p>
          </div>
        ) : (
          <div className="exchange-reveal">
            <div className="exchange-head">
              <h2 className="exchange-title">Your exchange gift</h2>
              <p className="exchange-sub">Find your name — you give a gift to the person beside it.</p>
            </div>

            <ul className="exchange-pairs">
              {pairs.map((pair, index) => (
                <li
                  key={pair.giver}
                  className="exchange-pair"
                  style={{ animationDelay: `${0.07 * index}s` }}
                >
                  <span className="exchange-name is-giver">{pair.giver}</span>
                  <span className="exchange-arrow" aria-hidden="true">
                    →
                  </span>
                  <span className="exchange-name is-receiver">{pair.receiver}</span>
                </li>
              ))}
            </ul>

            <p className="exchange-cheer">Maligayang Pasko! 🎄</p>
          </div>
        )}
      </div>

      {phase === 'revealed' && <Confetti />}
    </section>
  )
}

export default function ExchangeReveal({
  pairs,
  at,
}: {
  pairs: ExchangePair[] | null
  at: number | null
}) {
  if (!pairs?.length) return null

  // A new shuffle remounts the reveal, restarting the animation and confetti.
  return <Reveal key={at ?? pairs.length} pairs={pairs} />
}
