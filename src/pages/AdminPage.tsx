import { useRef, useState } from 'react'
import ConfirmDialog from '../components/ConfirmDialog'
import PhotoUpload from '../components/PhotoUpload'
import {
  clearExchange,
  confirmExchange,
  hideNameList,
  resetExchange,
  saveExchangeDraft,
  saveExchangeNames,
  showExchangeResult,
  showNameList,
  startExchange,
  useExchange,
} from '../lib/exchangeStore'
import { usePhotos } from '../lib/photoStore'
import {
  clearScreen,
  confirmNames,
  drawWinner,
  moveToBin,
  restoreName,
  saveDraft,
  saveNames,
  showWinner,
  startNewRound,
  useRaffle,
} from '../lib/raffleStore'
import './admin-page.css'

type Busy =
  | 'save'
  | 'confirm'
  | 'draw'
  | 'bin'
  | 'restore'
  | 'reset'
  | 'show'
  | 'copy-exchange'
  | 'exchange-save'
  | 'exchange-confirm'
  | 'exchange-start'
  | 'exchange-clear'
  | 'exchange-show'
  | 'exchange-reset'
  | 'exchange-names-show'
  | 'exchange-names-hide'
  | 'copy-dip'
  | null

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

/** True when the typed list would save exactly the names already on the server. */
function sameNames(a: string[], b: string[]): boolean {
  return a.length === b.length && a.every((name, index) => name === b[index])
}

type Tab = 'upload' | 'dip' | 'exchange'

/** A question the admin has to answer before a destructive step runs. */
type Confirmation = {
  title: string
  message: string
  confirmLabel: string
  danger?: boolean
  action: () => void
}

export default function AdminPage() {
  const raffle = useRaffle()
  const exchange = useExchange()
  const photos = usePhotos()
  const [tab, setTab] = useState<Tab>('dip')
  // While typing the admin sees their own text; otherwise the textarea follows
  // the list saved on the server.
  const [typed, setTyped] = useState('')
  const [dirty, setDirty] = useState(false)
  const [exTyped, setExTyped] = useState('')
  const [exDirty, setExDirty] = useState(false)
  const [busy, setBusy] = useState<Busy>(null)
  const [message, setMessage] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [confirmation, setConfirmation] = useState<Confirmation | null>(null)
  const dipDraftTimer = useRef<number | null>(null)
  const exchangeDraftTimer = useRef<number | null>(null)

  // The server keeps the last thing typed, so a refresh reopens the textarea
  // exactly where the admin left it — even before pressing Save list.
  const savedDipText = raffle.names.join('\n')
  const storedDipText = raffle.draft ?? savedDipText
  const draft = dirty ? typed : storedDipText
  const dipDirty = dirty || !sameNames(parseNames(storedDipText), raffle.names)
  const nameCount = parseNames(draft).length
  const allDrawn = raffle.confirmed && raffle.names.length === 0

  const savedExchangeText = exchange.names.join('\n')
  const storedExchangeText = exchange.draft ?? savedExchangeText
  const exDraft = exDirty ? exTyped : storedExchangeText
  const exchangeDirty =
    exDirty || !sameNames(parseNames(storedExchangeText), exchange.names)
  const exNameCount = parseNames(exDraft).length

  const queueDraftSave = (text: string) => {
    if (dipDraftTimer.current !== null) window.clearTimeout(dipDraftTimer.current)
    // The list as it was when this text was typed: if the admin saves or
    // confirms meanwhile, the server drops this older draft instead of
    // restoring it over the new list.
    const rev = raffle.rev
    dipDraftTimer.current = window.setTimeout(() => {
      dipDraftTimer.current = null
      void saveDraft(text, rev).catch(() => {
        // Nothing to do here; the next edit or Save retries.
      })
    }, 600)
  }

  const queueExchangeDraftSave = (text: string) => {
    if (exchangeDraftTimer.current !== null) window.clearTimeout(exchangeDraftTimer.current)
    const rev = exchange.rev
    exchangeDraftTimer.current = window.setTimeout(() => {
      exchangeDraftTimer.current = null
      void saveExchangeDraft(text, rev).catch(() => {
        // Nothing to do here; the next edit or Save retries.
      })
    }, 600)
  }

  const run = async (
    kind: Exclude<Busy, null>,
    action: () => Promise<unknown>,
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
    if (dipDraftTimer.current !== null) window.clearTimeout(dipDraftTimer.current)
    dipDraftTimer.current = null
    const names = parseNames(draft)
    void run('save', () => saveNames(names), 'Name list saved. Confirm it to start the dip.', () => {
      setDirty(false)
      setTyped('')
    })
  }

  const handleExchangeSave = () => {
    if (exchangeDraftTimer.current !== null) window.clearTimeout(exchangeDraftTimer.current)
    exchangeDraftTimer.current = null
    const names = parseNames(exDraft)
    void run(
      'exchange-save',
      () => saveExchangeNames(names),
      'Exchange list saved. Confirm it to start the exchange.',
      () => {
        setExDirty(false)
        setExTyped('')
      },
    )
  }

  const askConfirm = (request: Confirmation) => setConfirmation(request)

  const confirmAction = () => {
    if (!confirmation) return
    const { action } = confirmation
    setConfirmation(null)
    action()
  }

  /** The dip keeps drawn names in the bin; those guests still join the exchange. */
  const copyFromDip = () => {
    const names = [...raffle.names, ...raffle.drawn]
    if (!names.length) {
      setMessage(null)
      setError('The Blessing Dip list is empty.')
      return
    }

    const copy = () =>
      void run(
        'copy-dip',
        () => saveExchangeNames(names),
        `Copied ${names.length} ${names.length === 1 ? 'name' : 'names'} from the Blessing Dip. Confirm the exchange list.`,
        () => {
          setExDirty(false)
          setExTyped('')
        },
      )

    if (!exchange.names.length) {
      copy()
      return
    }

    askConfirm({
      title: 'Replace the exchange list?',
      message: `The ${exchange.names.length} ${exchange.names.length === 1 ? 'name' : 'names'} in the exchange gift list will be replaced by the Blessing Dip names. You can confirm the new list before pairing.`,
      confirmLabel: 'Replace list',
      action: copy,
    })
  }

  const copyFromExchange = () => {
    if (!exchange.names.length) {
      setMessage(null)
      setError('The exchange gift list is empty.')
      return
    }

    const copy = () =>
      void run(
        'copy-exchange',
        () => saveNames(exchange.names),
        `Copied ${exchange.names.length} ${exchange.names.length === 1 ? 'name' : 'names'} from the exchange gift. Confirm the list to dip.`,
        () => {
          setDirty(false)
          setTyped('')
        },
      )

    if (!raffle.names.length && !raffle.drawn.length) {
      copy()
      return
    }

    askConfirm({
      title: 'Replace the Blessing Dip list?',
      message:
        'The names in the Blessing Dip will be replaced by the exchange gift names, and the list has to be confirmed again. You can put names back from the recycle bin afterwards.',
      confirmLabel: 'Replace list',
      action: copy,
    })
  }

  return (
    <main className="admin-page">
      <div className="admin-glow" aria-hidden="true" />

      <header className="admin-header">
        <p className="admin-eyebrow">Christmas Go LG 2026</p>
        <h1 className="admin-title">Admin</h1>
        <p className="admin-sub">Photos, the Blessing Dip, and the exchange gift.</p>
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
        <button
          type="button"
          role="tab"
          id="tab-exchange"
          aria-selected={tab === 'exchange'}
          aria-controls="panel-exchange"
          className={`admin-tab${tab === 'exchange' ? ' is-active' : ''}`}
          onClick={() => setTab('exchange')}
        >
          Exchange gift
        </button>
      </div>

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

      {tab === 'upload' && (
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
      )}

      {tab === 'dip' && (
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
                const text = event.target.value
                setTyped(text)
                setDirty(true)
                setError(null)
                queueDraftSave(text)
              }}
            />

            <div className="admin-row">
              <button
                type="button"
                className="admin-button is-primary"
                onClick={handleSave}
                disabled={busy !== null || !dipDirty}
              >
                Save list
              </button>
              <button
                type="button"
                className="admin-button"
                onClick={copyFromExchange}
                disabled={busy !== null || dipDirty || !exchange.names.length}
              >
                Copy from Exchange gift
              </button>
              <span className="admin-hint">
                One name per line — everything you type is kept on the server.
              </span>
            </div>

            {!dipDirty && raffle.names.length > 0 && (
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
                    disabled={busy !== null || dipDirty || raffle.names.length === 0}
                  >
                    Confirm name list
                  </button>
                  {dipDirty && <span className="admin-hint">Save your changes first.</span>}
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
              disabled={
                busy !== null || !raffle.confirmed || raffle.names.length === 0 || dipDirty
              }
            >
              <span className="admin-dip-spark" aria-hidden="true">✦</span>
              Dip for a name
              <span className="admin-dip-spark" aria-hidden="true">✦</span>
            </button>

            {!raffle.confirmed && (
              <p className="admin-hint">Confirm the name list in step 2 first.</p>
            )}
            {raffle.confirmed && dipDirty && (
              <p className="admin-hint">Save your list changes in step 1 first.</p>
            )}
            {allDrawn && (
              <p className="admin-note">
                Everyone has been drawn. Put a name back from the recycle bin to dip again.
              </p>
            )}

            {raffle.winner && (
              <div className="admin-winner">
                <p className="admin-winner-label">
                  {raffle.hidden ? 'Saved result · not on screen' : 'On the big screen'}
                </p>
                <p className="admin-winner-name">{raffle.winner.name}</p>
                {raffle.hidden ? (
                  <button
                    type="button"
                    className="admin-button"
                    onClick={() =>
                      void run('show', showWinner, 'The winner is back on the big screen.')
                    }
                    disabled={busy !== null}
                  >
                    Show on the big screen
                  </button>
                ) : (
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
                )}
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

          <p className="admin-footnote">
            Drawn names move to the recycle bin — tap one to put it back in the dip. The winner stays on
            the big screen until you clear it, and clearing only hides it: show it again anytime.
            Everything is saved on the computer running the display.
          </p>
        </div>
      )}

      {tab === 'exchange' && (
        <div
          className="admin-panel"
          role="tabpanel"
          id="panel-exchange"
          aria-labelledby="tab-exchange"
        >
          <section className="admin-card">
            <div className="admin-card-head">
              <h2>1 · Exchange list</h2>
              <span className="admin-count">
                {exNameCount} {exNameCount === 1 ? 'name' : 'names'}
              </span>
            </div>

            <textarea
              className="admin-textarea"
              value={exDraft}
              spellCheck={false}
              rows={9}
              placeholder={'Maria Santos\nJuan dela Cruz\nAnna Reyes'}
              aria-label="Exchange gift names, one per line"
              onChange={(event) => {
                const text = event.target.value
                setExTyped(text)
                setExDirty(true)
                setError(null)
                queueExchangeDraftSave(text)
              }}
            />

            <div className="admin-row">
              <button
                type="button"
                className="admin-button is-primary"
                onClick={handleExchangeSave}
                disabled={busy !== null || !exchangeDirty}
              >
                Save list
              </button>
              <button
                type="button"
                className="admin-button"
                onClick={copyFromDip}
                disabled={
                  busy !== null ||
                  exchangeDirty ||
                  (!raffle.names.length && !raffle.drawn.length)
                }
              >
                Copy from Blessing Dip
              </button>
              <span className="admin-hint">
                One name per line, or copy the dip’s list — typing is kept on the server.
              </span>
            </div>
          </section>

          <section className="admin-card">
            <div className="admin-card-head">
              <h2>2 · Confirm</h2>
              {exchange.confirmed && (
                <span className="admin-flag">
                  Confirmed <span aria-hidden="true">✓</span>
                </span>
              )}
            </div>

            {exchange.confirmed ? (
              <p className="admin-note">
                Exchange list confirmed · {exchange.names.length}{' '}
                {exchange.names.length === 1 ? 'name' : 'names'}. Editing the list above will ask
                you to confirm again.
              </p>
            ) : (
              <>
                <p className="admin-note">
                  Add at least two names, then confirm — pairings cannot be made until the list is
                  confirmed.
                </p>
                <div className="admin-row">
                  <button
                    type="button"
                    className="admin-button"
                    onClick={() =>
                      void run(
                        'exchange-confirm',
                        confirmExchange,
                        'Exchange list confirmed. Ready to start!',
                      )
                    }
                    disabled={busy !== null || exchangeDirty || exchange.names.length < 2}
                  >
                    Confirm exchange list
                  </button>
                  {exchangeDirty && (
                    <span className="admin-hint">Save your changes first.</span>
                  )}
                  {!exchangeDirty && exchange.names.length < 2 && (
                    <span className="admin-hint">Two names are needed.</span>
                  )}
                </div>
              </>
            )}
          </section>

          <section className="admin-card">
            <div className="admin-card-head">
              <h2>3 · Start exchange</h2>
              {exchange.confirmed && (
                <span className="admin-count">{exchange.names.length} people</span>
              )}
            </div>

            <button
              type="button"
              className="admin-dip"
              onClick={() =>
                void run(
                  'exchange-start',
                  startExchange,
                  'The exchange gift is on the big screen…',
                )
              }
              disabled={
                busy !== null ||
                !exchange.confirmed ||
                exchange.names.length < 2 ||
                exchangeDirty
              }
            >
              <span className="admin-dip-spark" aria-hidden="true">
                ✦
              </span>
              Start exchange gift
              <span className="admin-dip-spark" aria-hidden="true">
                ✦
              </span>
            </button>

            {!exchange.confirmed && (
              <p className="admin-hint">Confirm the exchange list in step 2 first.</p>
            )}
            {exchange.confirmed && exchangeDirty && (
              <p className="admin-hint">Save your list changes in step 1 first.</p>
            )}

            <div className="admin-names-screen">
              <div className="admin-names-head">
                <h3>Guest list on the big screen</h3>
                {exchange.listVisible && <span className="admin-flag">Shown</span>}
              </div>
              <p className="admin-note">
                Put the names up first so everyone can check they are on the list. It covers any
                result until you hide it or show a result again.
              </p>
              <div className="admin-row">
                {exchange.listVisible ? (
                  <button
                    type="button"
                    className="admin-button"
                    onClick={() =>
                      void run(
                        'exchange-names-hide',
                        hideNameList,
                        'The name list is off the big screen.',
                      )
                    }
                    disabled={busy !== null}
                  >
                    Hide the name list
                  </button>
                ) : (
                  <button
                    type="button"
                    className="admin-button"
                    onClick={() =>
                      void run(
                        'exchange-names-show',
                        showNameList,
                        'The name list is on the big screen.',
                      )
                    }
                    disabled={busy !== null || !exchange.names.length}
                  >
                    Show names on the big screen
                  </button>
                )}
                {!exchange.names.length && (
                  <span className="admin-hint">Add names in step 1 first.</span>
                )}
              </div>
            </div>

            {exchange.pairs && (
              <div className="admin-winner">
                <p className="admin-winner-label">
                  {exchange.visible ? 'On the big screen' : 'Saved result · not on screen'}
                </p>
                <ul className="admin-pairs">
                  {exchange.pairs.map((pair) => (
                    <li key={pair.giver}>
                      <span className="is-giver">{pair.giver}</span>
                      <span className="is-arrow" aria-hidden="true">
                        →
                      </span>
                      <span className="is-receiver">{pair.receiver}</span>
                    </li>
                  ))}
                </ul>
                <div className="admin-row">
                  {exchange.visible ? (
                    <button
                      type="button"
                      className="admin-button"
                      onClick={() =>
                        void run(
                          'exchange-clear',
                          clearExchange,
                          'The exchange is off the big screen. The pairings are kept.',
                        )
                      }
                      disabled={busy !== null}
                    >
                      Clear the big screen
                    </button>
                  ) : (
                    <button
                      type="button"
                      className="admin-button"
                      onClick={() =>
                        void run(
                          'exchange-show',
                          showExchangeResult,
                          'The pairings are back on the big screen.',
                        )
                      }
                      disabled={busy !== null}
                    >
                      Show on the big screen
                    </button>
                  )}
                  <button
                    type="button"
                    className="admin-button is-danger"
                    onClick={() =>
                      askConfirm({
                        title: 'Throw these pairings away?',
                        message:
                          'The confirmed exchange list stays as it is — start the exchange gift again to make new pairings.',
                        confirmLabel: 'Reset pairings',
                        danger: true,
                        action: () =>
                          void run('exchange-reset', resetExchange, 'The pairings were cleared.'),
                      })
                    }
                    disabled={busy !== null}
                  >
                    Reset pairings
                  </button>
                </div>
              </div>
            )}
          </section>

          <p className="admin-footnote">
            Everyone gives one gift and receives one — nobody is paired with themselves. Clearing the
            screen only hides the pairings; resetting throws them away. Starting again reshuffles them.
          </p>
        </div>
      )}

      {confirmation && (
        <ConfirmDialog
          title={confirmation.title}
          message={confirmation.message}
          confirmLabel={confirmation.confirmLabel}
          danger={confirmation.danger}
          onConfirm={confirmAction}
          onCancel={() => setConfirmation(null)}
        />
      )}
    </main>
  )
}
