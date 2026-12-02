import { useCallback, useMemo, useRef, useState, type CSSProperties } from 'react'
import { usePhotos, type Photo } from '../lib/photoStore'

/**
 * A fixed number of floating cards, each recycling through the photo library.
 * Only these few <img>s ever exist, so the display stays smooth no matter how
 * many photos get uploaded; the swap happens at the animation boundary while
 * the card is still off-screen.
 */
const SLOTS = [
  { top: 3, width: 32, duration: 48, reverse: false, tilt: -4 },
  { top: 30, width: 28, duration: 56, reverse: true, tilt: 5 },
  { top: 56, width: 34, duration: 44, reverse: false, tilt: -6 },
  { top: 12, width: 24, duration: 62, reverse: true, tilt: 3 },
  { top: 45, width: 26, duration: 52, reverse: false, tilt: -3 },
  { top: 64, width: 30, duration: 58, reverse: true, tilt: 6 },
  { top: 20, width: 36, duration: 70, reverse: false, tilt: -5 },
  { top: 50, width: 22, duration: 46, reverse: true, tilt: 4 },
]

/**
 * Decide what every slot shows, never giving two slots the same photo.
 * A slot keeps the photo it advanced to; otherwise it falls back to the first
 * photo not already on screen, and an unassigned slot stays empty.
 */
function layoutSlots(assigned: Record<number, string>, photos: Photo[]) {
  const used = new Set<string>()

  return SLOTS.map((_, index) => {
    const chosen = assigned[index]
    if (chosen && photos.some((photo) => photo.id === chosen) && !used.has(chosen)) {
      used.add(chosen)
      return chosen
    }

    const free = photos.find((photo) => !used.has(photo.id))
    if (!free) return null

    used.add(free.id)
    return free.id
  })
}

export default function PhotoSlideshow() {
  const photos = usePhotos()
  // Photo each slot has advanced to; anything else falls back to its start.
  const [assigned, setAssigned] = useState<Record<number, string>>({})
  const pointer = useRef(0)

  const cycle = useCallback(
    (slotIndex: number) => {
      if (!photos.length) return

      const onScreen = layoutSlots(assigned, photos)
      // The cycling card is off-screen at this moment, but if it is the only
      // way to fill the slot it may as well keep its current photo.
      const taken = new Set(
        onScreen.filter((id, index) => index !== slotIndex && id !== null) as string[],
      )
      taken.add(onScreen[slotIndex] ?? '')

      let next: Photo | null = null
      for (let offset = 0; offset < photos.length; offset += 1) {
        const photo = photos[(pointer.current + offset) % photos.length]
        if (!taken.has(photo.id)) {
          next = photo
          pointer.current += offset + 1
          break
        }
      }

      if (!next) return

      // Warm the browser cache for the photo after this one.
      const upcoming = photos[pointer.current % photos.length]
      if (upcoming && upcoming.id !== next.id) {
        const preload = new Image()
        preload.src = upcoming.url
      }

      setAssigned((current) => ({ ...current, [slotIndex]: next.id }))
    },
    [assigned, photos],
  )

  const byId = useMemo(() => new Map(photos.map((photo) => [photo.id, photo])), [photos])

  if (!photos.length) return null

  const slotIds = layoutSlots(assigned, photos)

  return (
    <div className="photo-drift">
      {SLOTS.map((slot, index) => {
        const photo = byId.get(slotIds[index] ?? '')
        if (!photo) return null

        return (
          <div
            key={index}
            className={`floating-photo${slot.reverse ? ' is-reverse' : ''}`}
            style={
              {
                top: `${slot.top}%`,
                '--w': `${slot.width}vh`,
                '--dur': `${slot.duration}s`,
                '--delay': `${-((slot.duration * ((index * 37) % 100)) / 100)}s`,
                '--tilt': `${slot.tilt}deg`,
              } as CSSProperties
            }
            onAnimationIteration={() => cycle(index)}
          >
            <figure className="photo-card">
              <img src={photo.url} alt="" decoding="async" draggable={false} />
            </figure>
          </div>
        )
      })}
    </div>
  )
}
