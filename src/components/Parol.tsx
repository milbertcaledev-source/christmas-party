import { useId, type CSSProperties } from 'react'

type ParolProps = {
  tone?: 'gold' | 'crimson'
  className?: string
  style?: CSSProperties
}

const STAR_PATH =
  'M100 5 L123.5 67.6 L190.4 70.6 L138 112.4 L155.8 176.9 L100 140 L44.2 176.9 L62 112.4 L9.6 70.6 L76.5 67.6 Z'

/** A Filipino parol (capiz star lantern) drawn in SVG. */
export default function Parol({ tone = 'gold', className = '', style }: ParolProps) {
  const uid = useId().replace(/[:]/g, '')
  const panel = `panel-${uid}`
  const core = `core-${uid}`
  const halo = `halo-${uid}`

  const colors =
    tone === 'crimson'
      ? { light: '#ffe0cf', mid: '#e2473f', dark: '#8d1116', edge: 'rgba(255,170,140,.85)', glow: 'rgba(255,110,90,.45)' }
      : { light: '#fff6cf', mid: '#f3b53c', dark: '#b96f13', edge: 'rgba(255,222,150,.9)', glow: 'rgba(255,186,80,.55)' }

  return (
    <svg
      className={`parol ${className}`}
      viewBox="0 0 200 200"
      role="img"
      aria-label="Parol lantern"
      style={{ filter: `drop-shadow(0 0 18px ${colors.glow})`, ...style }}
    >
      <defs>
        <radialGradient id={panel} cx="50%" cy="38%" r="68%">
          <stop offset="0%" stopColor={colors.light} />
          <stop offset="52%" stopColor={colors.mid} />
          <stop offset="100%" stopColor={colors.dark} />
        </radialGradient>
        <radialGradient id={core} cx="50%" cy="45%" r="60%">
          <stop offset="0%" stopColor="#ffffff" />
          <stop offset="55%" stopColor={colors.light} />
          <stop offset="100%" stopColor={colors.mid} />
        </radialGradient>
        <radialGradient id={halo} cx="50%" cy="50%" r="50%">
          <stop offset="0%" stopColor={colors.glow} stopOpacity="0.9" />
          <stop offset="100%" stopColor={colors.glow} stopOpacity="0" />
        </radialGradient>
      </defs>

      <circle cx="100" cy="100" r="98" fill={`url(#${halo})`} opacity="0.5" />

      <g stroke={colors.edge} strokeWidth="1.6" strokeLinejoin="round">
        <path d={STAR_PATH} fill={`url(#${panel})`} opacity="0.94" />
        {[0, 1, 2, 3, 4].map((i) => {
          const angle = ((-90 + i * 72) * Math.PI) / 180
          return (
            <line
              key={i}
              x1="100"
              y1="100"
              x2={100 + Math.cos(angle) * 92}
              y2={100 + Math.sin(angle) * 92}
              strokeOpacity="0.55"
            />
          )
        })}
        <path
          d="M100 62 L113.8 94.5 L149 97.3 L121.8 120.1 L130.3 154 L100 135 L69.7 154 L78.2 120.1 L51 97.3 L86.2 94.5 Z"
          fill="none"
          strokeOpacity="0.7"
        />
        <circle cx="100" cy="100" r="16" fill={`url(#${core})`} stroke={colors.edge} />
      </g>

      {[0, 1, 2, 3, 4].map((i) => {
        const angle = ((-90 + i * 72) * Math.PI) / 180
        return (
          <circle
            key={`bulb-${i}`}
            cx={100 + Math.cos(angle) * 62}
            cy={100 + Math.sin(angle) * 62}
            r="2.6"
            fill="#fffbe8"
            opacity="0.9"
            className="parol-bulb"
          />
        )
      })}
    </svg>
  )
}
