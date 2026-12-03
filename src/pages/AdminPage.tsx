import { useState } from 'react'
import PhotoUpload from '../components/PhotoUpload'
import { usePhotos } from '../lib/photoStore'
import {
  clearScreen,
  confirmNames,
  drawWinner,
  moveToBin,
  restoreName,
  saveNames,
  startNewRound,
  useRaffle,
  type RaffleState,
} from '../lib/raffleStore'
import './admin-page.css'

type Busy = 'save' | 'confirm' | 'draw' | 'bin' | 'restore' | 'reset' | null

/** Split the textarea into names: one per line, blanks and repeats dropped. */
function parseNames(text: string): string[] {
  const seen = new Set<string>()
  const names: string[] = []

  for (const line of text.split('\n')) {
    const name = line.replace(/\s+/g, ' ').trim()
    const key = name.toLowerCase()
    if (!name || seen.has(key)) continue
    seen.add(key)
    names.push(name)
  }

  return names
}

type Tab = 'upload' | 'dip'

export default function AdminPage() {
  const raffle = useRaffle()
  const photos = usePhotos()
  const [tab, setTab] = useState<Tab>('dip')
  // While typing the admin sees their own text; otherwise the textarea follows
  // the list saved on the server.
  const [typed, setTyped] = useState('')
  const [dirty, setDirty] = useState(false)
  const [busy, setBusy] = useState<Busy>(null)
  const [message, setMessage] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)

  const draft = dirty ? typed : raffle.names.join('\n')
  const nameCount = parseNames(draft).length
  const allDrawn = raffle.confirmed && raffle.names.length === 0

  const run = async (
    kind: Exclude<Busy, null>,
    action: () => Promise<RaffleState>,
    success: string,
    onDone?: () => void,
  ) => {
    setBusy(kind)
    setError(null)
    setMessage(null)

    try {
      await action()
      onDone?.()
      setMessage(success)
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Something went wrong.')
    } finally {
      setBusy(null)
    }
  }

  const handleSave = () => {
    const names = parseNames(draft)
    void run('save', () => saveNames(names), 'Name list saved. Confirm it to start the dip.', () =>
      setDirty(false),
    )
  }

  return (
    <main className="admin-page">
      <div className="admin-glow" aria-hidden="true" />

      <header className="admin-header">
        <p className="admin-eyebrow">Christmas Go LG 2026</p>
        <h1 className="admin-title">Admin</h1>
        <p className="admin-sub">Photos for the welcome screen and the Blessing Dip.</p>
        <p className="admin-links">
          <a href="/">Open the display</a>
        </p>
      </header>

      <div className="admin-tabs" role="tablist" aria-label="Admin sections">
        <button
          type="button"
          role="tab"
          id="tab-upload"
          aria-selected={tab === 'upload'}
          aria-controls="panel-upload"
          className={`admin-tab${tab === 'upload' ? ' is-active' : ''}`}
          onClick={() => setTab('upload')}
        >
          Image upload
        </button>
        <button
          type="button"
          role="tab"
          id="tab-dip"
          aria-selected={tab === 'dip'}
          aria-controls="panel-dip"
          className={`admin-tab${tab === 'dip' ? ' is-active' : ''}`}
          onClick={() => setTab('dip')}
        >
          Blessing dip
        </button>
      </div>

      {tab === 'upload' ? (
        <section
          className="admin-card admin-upload"
          role="tabpanel"
          id="panel-upload"
          aria-labelledby="tab-upload"
        >
          <div className="admin-card-head">
            <h2>Photo upload</h2>
            <span className="admin-count">
              {photos.length} {photos.length === 1 ? 'photo' : 'photos'}
            </span>
          </div>
          <p className="admin-note">
            Photos appear on the welcome screen straight away. Only the device that added a photo
            can remove it.
          </p>
          <PhotoUpload />
        </section>
      ) : (
        <div className="admin-panel" role="tabpanel" id="panel-dip" aria-labelledby="tab-dip">
          <section className="admin-card">
            <div className="admin-card-head">
              <h2>1 · Name list</h2>
              <span className="admin-count">
                {nameCount} {nameCount === 1 ? 'name' : 'names'}
              </span>
            </div>

            <textarea
              className="admin-textarea"
              value={draft}
              spellCheck={false}
              rows={9}
              placeholder={'Maria Santos\nJuan dela Cruz\nAnna Reyes'}
              aria-label="Guest names, one per line"
              onChange={(event) => {
                setTyped(event.target.value)
                setDirty(true)
                setError(null)
              }}
            />

            <div className="admin-row">
              <button
                type="button"
                className="admin-button is-primary"
                onClick={handleSave}
                disabled={busy !== null || !dirty}
              >
                Save list
              </button>
              <span className="admin-hint">One name per line — paste the whole guest list.</span>
            </div>

            {!dirty && raffle.names.length > 0 && (
              <div className="admin-list">
                <div className="admin-bin-head">
                  <p className="admin-drawn-label">In the dip · {raffle.names.length}</p>
                  <span className="admin-hint">Tap → to move a name to the recycle bin</span>
                </div>
                <ul className="admin-chips">
                  {raffle.names.map((name) => (
                    <li key={name}>
                      <button
                        type="button"
                        className="admin-chip"
                        onClick={() =>
                          void run(
                            'bin',
                            () => moveToBin(name),
                            `${name} moved to the recycle bin.`,
                          )
                        }
                        disabled={busy !== null}
                        aria-label={`Move ${name} to the recycle bin`}
                      >
                        {name}
                        <span className="admin-chip-icon" aria-hidden="true">
                          →
                        </span>
                      </button>
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </section>

          <section className="admin-card">
            <div className="admin-card-head">
              <h2>2 · Confirm</h2>
              {raffle.confirmed && (
                <span className="admin-flag">
                  Confirmed <span aria-hidden="true">✓</span>
                </span>
              )}
            </div>

            {raffle.confirmed ? (
              <p className="admin-note">
                List confirmed · {raffle.names.length}{' '}
                {raffle.names.length === 1 ? 'name' : 'names'} still in the dip. Editing the list
                above will ask you to confirm again.
              </p>
            ) : (
              <>
                <p className="admin-note">
                  Check the list before confirming — nobody can be drawn until it is confirmed.
                </p>
                <div className="admin-row">
                  <button
                    type="button"
                    className="admin-button"
                    onClick={() =>
                      void run('confirm', confirmNames, 'List confirmed. Ready for the dip!')
                    }
                    disabled={busy !== null || dirty || raffle.names.length === 0}
                  >
                    Confirm name list
                  </button>
                  {dirty && <span className="admin-hint">Save your changes first.</span>}
                </div>
              </>
            )}
          </section>

          <section className="admin-card">
            <div className="admin-card-head">
              <h2>3 · The dip</h2>
              {raffle.confirmed && (
                <span className="admin-count">
                  {raffle.names.length} left to draw
                </span>
              )}
            </div>

            <button
              type="button"
              className="admin-dip"
              onClick={() =>
                void run(
                  'draw',
                  drawWinner,
                  'The box is opening on the big screen…',
                )
              }
              disabled={busy !== null || !raffle.confirmed || raffle.names.length === 0 || dirty}
            >
              <span className="admin-dip-spark" aria-hidden="true">✦</span>
              Dip for a name
              <span className="admin-dip-spark" aria-hidden="true">✦</span>
            </button>

            {!raffle.confirmed && (
              <p className="admin-hint">Confirm the name list in step 2 first.</p>
            )}
            {raffle.confirmed && dirty && (
              <p className="admin-hint">Save your list changes in step 1 first.</p>
            )}
            {allDrawn && (
              <p className="admin-note">
                Everyone has been drawn. Put a name back from the recycle bin to dip again.
              </p>
            )}

            {raffle.winner && (
              <div className="admin-winner">
                <p className="admin-winner-label">On the big screen</p>
                <p className="admin-winner-name">{raffle.winner.name}</p>
                <button
                  type="button"
                  className="admin-button"
                  onClick={() =>
                    void run('reset', clearScreen, 'The big screen is back to the welcome page.')
                  }
                  disabled={busy !== null}
                >
                  Clear the big screen
                </button>
              </div>
            )}

            {raffle.drawn.length > 0 && (
              <div className="admin-drawn">
                <div className="admin-bin-head">
                  <p className="admin-drawn-label">Recycle bin · {raffle.drawn.length}</p>
                  <span className="admin-hint">Tap ↩ to put a name back in the dip</span>
                </div>
                <ul className="admin-chips">
                  {raffle.drawn.map((name) => (
                    <li key={name}>
                      <button
                        type="button"
                        className="admin-chip"
                        onClick={() =>
                          void run(
                            'restore',
                            () => restoreName(name),
                            `${name} is back in the dip.`,
                          )
                        }
                        disabled={busy !== null}
                        aria-label={`Put ${name} back in the dip`}
                      >
                        {name}
                        <span className="admin-chip-icon" aria-hidden="true">
                          ↩
                        </span>
                      </button>
                    </li>
                  ))}
                </ul>
                <button
                  type="button"
                  className="admin-link-button"
                  onClick={() =>
                    void run(
                      'reset',
                      startNewRound,
                      'New round — everyone in the bin is back in the dip.',
                    )
                  }
                  disabled={busy !== null}
                >
                  Put everyone back for a new round
                </button>
              </div>
            )}
          </section>

          {error && (
            <p className="admin-message is-error" role="status">
              {error}
            </p>
          )}

          {message && (
            <p className="admin-message" role="status">
              {message}
            </p>
          )}

          <p className="admin-footnote">
            Drawn names move to the recycle bin — tap one to put it back in the dip. The winner stays on
            the big screen until you clear it. Everything is saved on the computer running the display.
          </p>
        </div>
      )}
    </main>
  )
}
