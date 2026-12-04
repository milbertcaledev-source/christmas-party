import './guest-list.css'

/**
 * The exchange gift's plain name list on the big screen, so everyone can
 * check their name is there before the pairings are made.
 */

export default function GuestList({ names }: { names: string[] }) {
  if (!names.length) return null

  // Long lists shrink so every name still fits the screen at a readable size.
  const size =
    names.length > 48
      ? 'is-tightest'
      : names.length > 32
        ? 'is-tighter'
        : names.length > 18
          ? 'is-tight'
          : ''

  return (
    <section
      className={`guestlist ${size}`.trim()}
      role="status"
      aria-label="Exchange gift name list"
    >
      <div className="guestlist-shade" aria-hidden="true" />

      <div className="guestlist-panel">
        <p className="guestlist-kicker">Exchange Gift</p>
        <h2 className="guestlist-title">Is your name on the list?</h2>
        <p className="guestlist-sub">
          {names.length} {names.length === 1 ? 'guest' : 'guests'} · check your name, then watch for
          the pairings
        </p>

        <ul className="guestlist-names">
          {names.map((name, index) => (
            <li key={`${name}-${index}`} className="guestlist-name">
              {name}
            </li>
          ))}
        </ul>

        <p className="guestlist-foot">Not on the list? Tell the host.</p>
      </div>
    </section>
  )
}
