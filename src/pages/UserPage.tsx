import { useCallback, useEffect, useState } from 'react'
import {
  addPhotos,
  clearPhotos,
  removePhoto,
  usePhotoStatus,
  usePhotos,
} from '../lib/photoStore'
import './user-page.css'

export default function UserPage() {
  const photos = usePhotos()
  const status = usePhotoStatus()
  const [progress, setProgress] = useState<{ done: number; total: number } | null>(null)
  const [message, setMessage] = useState<string | null>(null)
  const [dragging, setDragging] = useState(false)
  const [barHidden, setBarHidden] = useState(false)

  const busy = progress !== null
  const hasOwnPhotos = photos.some((photo) => photo.mine !== false)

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

  const handleFiles = useCallback(
    async (fileList: FileList | null) => {
      if (!fileList?.length || busy) return

      setProgress({ done: 0, total: fileList.length })
      setMessage(null)

      const { added, failed } = await addPhotos(Array.from(fileList), (done, total) =>
        setProgress({ done, total }),
      )

      setProgress(null)
      setMessage(
        [added ? `${added} photo${added > 1 ? 's' : ''} added` : null, ...failed]
          .filter(Boolean)
          .join(' · ') || null,
      )
    },
    [busy],
  )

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

      <div
        className={`dropzone${dragging ? ' is-dragging' : ''}${busy ? ' is-busy' : ''}`}
        onDragOver={(event) => {
          event.preventDefault()
          setDragging(true)
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={(event) => {
          event.preventDefault()
          setDragging(false)
          void handleFiles(event.dataTransfer.files)
        }}
      >
        <div className="pick-grid">
          <label className="pick-option is-camera is-primary">
            <input
              type="file"
              accept="image/*"
              capture="environment"
              disabled={busy}
              onChange={(event) => {
                void handleFiles(event.target.files)
                event.target.value = ''
              }}
            />
            <span className="pick-icon">◉</span>
            <span className="pick-title">Take photo</span>
            <span className="pick-hint">Use your camera</span>
          </label>

          <label className="pick-option">
            <input
              type="file"
              accept="image/*"
              multiple
              disabled={busy}
              onChange={(event) => {
                void handleFiles(event.target.files)
                event.target.value = ''
              }}
            />
            <span className="pick-icon">✦</span>
            <span className="pick-title">From gallery</span>
            <span className="pick-hint">As many as you like</span>
          </label>
        </div>

        <span className="dropzone-hint">
          {progress
            ? `Uploading ${Math.min(progress.done + 1, progress.total)} of ${progress.total}…`
            : 'Or drag photos here · shrunk to fit 1080 × 720'}
        </span>
      </div>

      {status === 'error' && (
        <p className="user-message is-error" role="status">
          Can’t reach the photo server — start it with <code>npm run dev</code>.
        </p>
      )}

      {message && (
        <p className="user-message" role="status">
          {message}
        </p>
      )}

      <section className="user-shelf">
        <div className="shelf-head">
          <h2>
            {photos.length
              ? `${photos.length} photo${photos.length > 1 ? 's' : ''}`
              : 'No photos yet'}
          </h2>
          {hasOwnPhotos && (
            <button
              type="button"
              className="link-button"
              onClick={() => {
                setMessage(null)
                void clearPhotos().then((error) => setMessage(error))
              }}
            >
              Remove my photos
            </button>
          )}
        </div>

        {photos.length > 0 && (
          <ul className="thumbs">
            {photos.map((photo) => (
              <li key={photo.id} className="thumb">
                <img src={photo.url} alt={photo.name} loading="lazy" decoding="async" />
                {/* Only the device that uploaded a photo can remove it. */}
                {photo.mine !== false && (
                  <button
                    type="button"
                    className="thumb-remove"
                    aria-label={`Remove ${photo.name}`}
                    onClick={() => {
                      setMessage(null)
                      void removePhoto(photo.id).then((error) => setMessage(error))
                    }}
                  >
                    ×
                  </button>
                )}
              </li>
            ))}
          </ul>
        )}
      </section>

      <p className="user-footnote">
        Photos are saved on the computer running the display and appear there straight away — no
        limit on how many you add. Only the device that added a photo can remove it.
      </p>
    </main>
  )
}
