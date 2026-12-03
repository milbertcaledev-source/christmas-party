import { useEffect, useState } from 'react'
import PhotoUpload from '../components/PhotoUpload'
import { useRaffle } from '../lib/raffleStore'
import './user-page.css'

export default function UserPage() {
  const raffle = useRaffle()
  const [barHidden, setBarHidden] = useState(false)

  // The title bar slides away while scrolling down and comes back on the way up.
  useEffect(() => {
    let last = window.scrollY

    const onScroll = () => {
      const current = window.scrollY
      const delta = current - last
      if (Math.abs(delta) < 4) return

      setBarHidden(delta > 0 && current > 90)
      last = current
    }

    window.addEventListener('scroll', onScroll, { passive: true })
    return () => window.removeEventListener('scroll', onScroll)
  }, [])

  return (
    <main className="user-page">
      <div className="user-glow" aria-hidden="true" />

      <header className={`user-header${barHidden ? ' is-hidden' : ''}`}>
        <p className="user-eyebrow">Christmas Go LG 2026</p>
        <h1 className="user-title">Share your photos</h1>
        <p className="user-sub">
          They float across the welcome screen as you add them.{' '}
          <a href="/">Open the display</a>
        </p>
      </header>

      {raffle.winner && (
        <section className="user-winner" aria-label="Blessing Dip winner">
          <p className="user-winner-label">
            <span aria-hidden="true">✦</span> The blessing goes to
          </p>
          <p className="user-winner-name">{raffle.winner.name}</p>
        </section>
      )}

      <PhotoUpload />

      <p className="user-footnote">
        Photos are saved on the computer running the display and appear there straight away — no
        limit on how many you add. Only the device that added a photo can remove it.
      </p>
    </main>
  )
}
