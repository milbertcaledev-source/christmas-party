import { useCallback, useEffect, useMemo, useState, type CSSProperties } from 'react'
import ExchangeReveal from './components/ExchangeReveal'
import GuestList from './components/GuestList'
import MouseEffects from './components/MouseEffects'
import Parol from './components/Parol'
import PhotoSlideshow from './components/PhotoSlideshow'
import RaffleReveal from './components/RaffleReveal'
import { useExchange } from './lib/exchangeStore'
import { useRaffle } from './lib/raffleStore'
import './App.css'

type Spark = {
  id: number
  left: number
  top: number
  size: number
  delay: number
  duration: number
  bright: boolean
}

type Sparkle = {
  id: number
  left: number
  top: number
  size: number
  delay: number
  duration: number
}

type Ember = {
  id: number
  left: number
  size: number
  delay: number
  duration: number
  drift: number
}

const random = (min: number, max: number) => min + Math.random() * (max - min)

const PAROLS = [
  { left: '1%', drop: 96, size: 88, delay: -1.5, tone: 'gold' as const },
  { left: '9%', drop: 54, size: 64, delay: -0.4, tone: 'crimson' as const },
  { left: '18%', drop: 132, size: 98, delay: -2.6, tone: 'gold' as const },
  { left: '29%', drop: 46, size: 56, delay: -1.1, tone: 'gold' as const },
  { left: '71%', drop: 46, size: 56, delay: -1.9, tone: 'gold' as const },
  { left: '82%', drop: 132, size: 98, delay: -0.7, tone: 'gold' as const },
  { left: '91%', drop: 54, size: 64, delay: -2.2, tone: 'crimson' as const },
  { left: '98%', drop: 96, size: 88, delay: -1.3, tone: 'gold' as const },
]

function App() {
  const [idle, setIdle] = useState(false)
  const [isFullscreen, setIsFullscreen] = useState(false)
  const raffle = useRaffle()
  const exchange = useExchange()

  // Only one screen owns the display: the one that went up most recently. The
  // others stay saved and come back when they are shown again.
  const raffleOnScreen = Boolean(raffle.winner) && !raffle.hidden
  const exchangeOnScreen = Boolean(exchange.pairs?.length) && exchange.visible
  const namesOnScreen = exchange.listVisible && exchange.names.length > 0

  type Screen = { kind: 'exchange' | 'raffle' | 'names'; at: number }
  const screens: Screen[] = []
  if (exchangeOnScreen) screens.push({ kind: 'exchange', at: exchange.shownAt })
  if (raffleOnScreen) screens.push({ kind: 'raffle', at: raffle.shownAt })
  if (namesOnScreen) screens.push({ kind: 'names', at: exchange.listAt })

  let top: Screen | null = null
  for (const screen of screens) {
    if (!top || screen.at >= top.at) top = screen
  }

  const showExchange = top?.kind === 'exchange'
  const showRaffle = top?.kind === 'raffle'
  const showNames = top?.kind === 'names'

  const toggleFullscreen = useCallback(() => {
    if (document.fullscreenElement) {
      void document.exitFullscreen?.()
    } else {
      void document.documentElement.requestFullscreen?.()
    }
  }, [])

  // Keep the screen clean while it is on display: hide the cursor and the
  // fullscreen button after a few seconds of no activity.
  useEffect(() => {
    let timer = window.setTimeout(() => setIdle(true), 3000)

    const wake = () => {
      setIdle(false)
      window.clearTimeout(timer)
      timer = window.setTimeout(() => setIdle(true), 3000)
    }

    window.addEventListener('mousemove', wake)
    window.addEventListener('touchstart', wake)
    window.addEventListener('keydown', wake)

    return () => {
      window.clearTimeout(timer)
      window.removeEventListener('mousemove', wake)
      window.removeEventListener('touchstart', wake)
      window.removeEventListener('keydown', wake)
    }
  }, [])

  useEffect(() => {
    const onChange = () => setIsFullscreen(Boolean(document.fullscreenElement))
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'f' || event.key === 'F') toggleFullscreen()
    }

    document.addEventListener('fullscreenchange', onChange)
    window.addEventListener('keydown', onKey)

    return () => {
      document.removeEventListener('fullscreenchange', onChange)
      window.removeEventListener('keydown', onKey)
    }
  }, [toggleFullscreen])

  const stars = useMemo<Spark[]>(
    () =>
      Array.from({ length: 150 }, (_, id) => {
        const size = random(1, 3.2)
        return {
          id,
          left: random(0, 100),
          top: random(0, 88),
          size,
          delay: random(0, 9),
          duration: random(2.6, 9),
          bright: size > 2.4 && random(0, 1) > 0.5,
        }
      }),
    [],
  )

  const sparkles = useMemo<Sparkle[]>(
    () =>
      Array.from({ length: 22 }, (_, id) => ({
        id,
        left: random(1, 99),
        top: random(2, 86),
        size: random(7, 17),
        delay: random(0, 10),
        duration: random(3.4, 8.5),
      })),
    [],
  )

  const embers = useMemo<Ember[]>(
    () =>
      Array.from({ length: 26 }, (_, id) => ({
        id,
        left: random(2, 98),
        size: random(2, 5),
        delay: random(0, 16),
        duration: random(14, 26),
        drift: random(-50, 50),
      })),
    [],
  )

  return (
    <main className={`page${idle ? ' is-idle' : ''}`}>
      <div className="backdrop" aria-hidden="true">
        <PhotoSlideshow />

        <div className="stars">
          {stars.map((star) => (
            <span
              key={star.id}
              className={star.bright ? 'star is-bright' : 'star'}
              style={{
                left: `${star.left}%`,
                top: `${star.top}%`,
                width: `${star.size}px`,
                height: `${star.size}px`,
                animationDelay: `${star.delay}s`,
                animationDuration: `${star.duration}s`,
              }}
            />
          ))}
        </div>

        <div className="sparkles">
          {sparkles.map((sparkle) => (
            <span
              key={sparkle.id}
              className="sparkle"
              style={{
                left: `${sparkle.left}%`,
                top: `${sparkle.top}%`,
                fontSize: `${sparkle.size}px`,
                animationDelay: `${sparkle.delay}s`,
                animationDuration: `${sparkle.duration}s`,
              }}
            >
              ✦
            </span>
          ))}
        </div>

        <div className="bokeh">
          <span className="bokeh-dot b1" />
          <span className="bokeh-dot b2" />
          <span className="bokeh-dot b3" />
          <span className="bokeh-dot b4" />
          <span className="bokeh-dot b5" />
        </div>

        <div className="garland">
          <div className="garland-wire" />
          {PAROLS.map((parol, index) => (
            <div
              key={index}
              className="hanger"
              style={
                {
                  left: parol.left,
                  animationDelay: `${parol.delay}s`,
                  '--drop': parol.drop,
                } as CSSProperties
              }
            >
              <span className="string" />
              <Parol
                tone={parol.tone}
                className="hanging-parol"
                style={{ '--s': parol.size / 88 } as CSSProperties}
              />
            </div>
          ))}
        </div>

        <div className="embers">
          {embers.map((ember) => (
            <span
              key={ember.id}
              className="ember"
              style={{
                left: `${ember.left}%`,
                width: `${ember.size}px`,
                height: `${ember.size}px`,
                animationDelay: `${ember.delay}s`,
                animationDuration: `${ember.duration}s`,
                ['--drift' as string]: `${ember.drift}px`,
              }}
            />
          ))}
        </div>

        <div className="vignette" />
      </div>

      <header className="topbar">
        <div className="ribbon">
          <span className="ribbon-line">Christmas</span>
          <span className="ribbon-line">Go LG</span>
          <span className="ribbon-year">2026</span>
        </div>
      </header>

      <section className="hero">
        <p className="eyebrow">Welcome!</p>

        <div className="title">
          <span className="spark s1">✦</span>
          <span className="spark s2">✦</span>
          <span className="spark s3">✦</span>
          <h1>
            <span className="title-word word-one">Liwanag</span>
            <span className="title-ng">ng</span>
            <span className="title-word word-two">Pasko</span>
          </h1>
        </div>

        <p className="edition">Emmanuel Zealous Edition</p>

        <div className="divider">
          <span className="divider-line" />
          <span className="divider-gem">✦</span>
          <span className="divider-line" />
        </div>

        <div className="details">
          <p className="details-date">December 4 · 7:30 PM onwards</p>
          <p className="details-venue">Function Room, Yishun Sapphire Condo</p>
          <p className="details-venue">40 Canberra Dr, Singapore</p>
        </div>

        <p className="greeting">Maligayang Pasko!</p>
      </section>

      <footer className="verse">
        <p>
          “The people walking in darkness have seen a great light; on those living in the land of
          deep darkness a light has dawned.”
        </p>
        <span className="verse-ref">— Isaiah 9:2 (NIV)</span>
      </footer>

      <MouseEffects />

      {showExchange && exchange.pairs?.length ? (
        <ExchangeReveal pairs={exchange.pairs} at={exchange.at} />
      ) : null}
      {showRaffle ? <RaffleReveal winner={raffle.winner} /> : null}
      {showNames ? <GuestList names={exchange.names} /> : null}

      <div className="screen-controls">
        <a className="screen-link" href="/user">
          Add photos
        </a>
        <button
          type="button"
          className="fullscreen-toggle"
          onClick={toggleFullscreen}
          aria-label={isFullscreen ? 'Exit fullscreen' : 'Enter fullscreen'}
        >
          {isFullscreen ? 'Exit fullscreen' : 'Fullscreen'}
          <kbd>F</kbd>
        </button>
      </div>
    </main>
  )
}

export default App
