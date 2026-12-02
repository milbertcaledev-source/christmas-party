import { useEffect, useRef } from 'react'
import './mouse-effects.css'

const GLOW_SIZE = 460
const MAX_NODES = 140

const random = (min: number, max: number) => min + Math.random() * (max - min)

type Particle = {
  className: string
  x: number
  y: number
  vars?: Record<string, string>
  life: number
}

/**
 * Cursor light plus spark bursts, all created imperatively so a busy mouse
 * never triggers a React re-render of the whole display.
 */
export default function MouseEffects() {
  const glowRef = useRef<HTMLDivElement>(null)
  const layerRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    // Motion-sensitive viewers get no extra particles at all.
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return

    const glow = glowRef.current
    const layer = layerRef.current
    if (!glow || !layer) return

    let pointerX = 0
    let pointerY = 0
    let glowX = 0
    let glowY = 0
    let live = false
    let lastTrailX = 0
    let lastTrailY = 0
    let lastBurst = 0
    let frame = 0

    const spawn = ({ className, x, y, vars, life }: Particle) => {
      const node = document.createElement('span')
      node.className = className
      node.style.left = `${x}px`
      node.style.top = `${y}px`
      for (const [key, value] of Object.entries(vars ?? {})) {
        node.style.setProperty(key, value)
      }

      const kill = () => node.remove()
      node.addEventListener('animationend', kill, { once: true })
      window.setTimeout(kill, life)

      // Never let a held-down mouse grow the layer without bound.
      while (layer.childElementCount >= MAX_NODES) {
        layer.firstElementChild?.remove()
      }

      layer.appendChild(node)
    }

    const render = () => {
      glowX += (pointerX - glowX) * 0.16
      glowY += (pointerY - glowY) * 0.16
      glow.style.transform = `translate3d(${glowX - GLOW_SIZE / 2}px, ${glowY - GLOW_SIZE / 2}px, 0)`
      frame = window.requestAnimationFrame(render)
    }

    const onMove = (event: PointerEvent) => {
      pointerX = event.clientX
      pointerY = event.clientY

      if (!live) {
        live = true
        glowX = pointerX
        glowY = pointerY
        lastTrailX = pointerX
        lastTrailY = pointerY
        glow.classList.add('is-live')
      }

      if (event.pointerType !== 'mouse') return

      const distance = Math.hypot(pointerX - lastTrailX, pointerY - lastTrailY)
      if (distance < 30) return

      lastTrailX = pointerX
      lastTrailY = pointerY

      spawn({
        className: 'trail-spark',
        x: pointerX + random(-18, 18),
        y: pointerY + random(-18, 18),
        vars: {
          '--size': `${random(5, 13).toFixed(1)}px`,
          '--tilt': `${random(-30, 30).toFixed(0)}deg`,
        },
        life: 1200,
      })

      if (distance > 90) {
        spawn({
          className: 'trail-spark is-star',
          x: pointerX,
          y: pointerY,
          vars: { '--size': `${random(9, 16).toFixed(1)}px` },
          life: 1200,
        })
      }
    }

    const onDown = (event: PointerEvent) => {
      const now = performance.now()
      if (now - lastBurst < 110) return
      lastBurst = now

      const { clientX: x, clientY: y } = event

      spawn({ className: 'click-flash', x, y, life: 700 })
      spawn({ className: 'click-ring', x, y, life: 900 })

      for (let index = 0; index < 16; index += 1) {
        const angle = (Math.PI * 2 * index) / 16 + random(-0.22, 0.22)
        const reach = random(62, 168)

        spawn({
          className: index % 4 === 0 ? 'click-spark is-star' : 'click-spark',
          x,
          y,
          vars: {
            '--dx': `${(Math.cos(angle) * reach).toFixed(1)}px`,
            '--dy': `${(Math.sin(angle) * reach).toFixed(1)}px`,
            '--size': `${random(5, 12).toFixed(1)}px`,
            '--spin': `${random(-140, 140).toFixed(0)}deg`,
            '--delay': `${random(0, 70).toFixed(0)}ms`,
          },
          life: 1100,
        })
      }
    }

    const onLeave = () => {
      live = false
      glow.classList.remove('is-live')
    }

    frame = window.requestAnimationFrame(render)
    window.addEventListener('pointermove', onMove, { passive: true })
    window.addEventListener('pointerdown', onDown, { passive: true })
    document.addEventListener('pointerleave', onLeave)

    return () => {
      window.cancelAnimationFrame(frame)
      window.removeEventListener('pointermove', onMove)
      window.removeEventListener('pointerdown', onDown)
      document.removeEventListener('pointerleave', onLeave)
      layer.replaceChildren()
    }
  }, [])

  return (
    <div className="mouse-fx" aria-hidden="true">
      <div className="cursor-glow" ref={glowRef} />
      <div className="mouse-bursts" ref={layerRef} />
    </div>
  )
}
