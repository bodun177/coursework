import { useEffect, useRef, useState } from 'react'
import { fetchPartImages } from '../api/part-image'
import { useSettings } from '../settings/use-settings'

type Props = {
  brand: string
  partNumber: string
}

const APPROXIMATE_NOTE = 'Орієнтовне фото з інтернету: може показувати схожу деталь, а не саме цю'
const NO_PHOTO_NOTE = 'Фото не знайдено'

type PhotoState =
  | { readonly phase: 'waiting' }
  | { readonly phase: 'ready'; readonly images: readonly string[]; readonly index: number }
  | { readonly phase: 'none' }

/** True once the element is on screen. Without IntersectionObserver it counts as visible. */
function useIsVisible(): [React.RefObject<HTMLSpanElement | null>, boolean] {
  const ref = useRef<HTMLSpanElement | null>(null)
  const [visible, setVisible] = useState(() => typeof IntersectionObserver === 'undefined')

  useEffect(() => {
    if (visible || typeof IntersectionObserver === 'undefined') return
    const element = ref.current
    if (!element) return
    const observer = new IntersectionObserver((entries) => {
      if (entries.some((entry) => entry.isIntersecting)) setVisible(true)
    })
    observer.observe(element)
    return () => observer.disconnect()
  }, [visible])

  return [ref, visible]
}

/**
 * A small picture of the part, found on the web by brand and number. The picture is a guide
 * only, so it is marked as approximate. It is looked up only when it scrolls into view, and
 * any failure just leaves an empty frame: a missing picture must never block the seller.
 */
export function PartPhoto({ brand, partNumber }: Props) {
  const [ref, isVisible] = useIsVisible()
  const [state, setState] = useState<PhotoState>({ phase: 'waiting' })
  const { settings } = useSettings()
  const showPhotos = settings.showPhotos
  const hasBrand = brand.trim() !== ''

  useEffect(() => {
    if (!isVisible || !hasBrand || !showPhotos) return
    let cancelled = false
    fetchPartImages(brand, partNumber)
      .then((images) => {
        if (cancelled) return
        setState(images.length > 0 ? { phase: 'ready', images, index: 0 } : { phase: 'none' })
      })
      .catch(() => {
        if (!cancelled) setState({ phase: 'none' })
      })
    return () => {
      cancelled = true
    }
  }, [isVisible, hasBrand, showPhotos, brand, partNumber])

  const showNext = () =>
    setState((current) => {
      if (current.phase !== 'ready') return current
      const index = current.index + 1
      return index < current.images.length ? { ...current, index } : { phase: 'none' }
    })

  // Photos switched off in the settings: no frame, and no search was made above.
  if (!showPhotos) return null

  if (state.phase !== 'ready') {
    return (
      <span
        ref={ref}
        className="photo photo--empty"
        title={state.phase === 'none' ? NO_PHOTO_NOTE : undefined}
      />
    )
  }

  return (
    <span ref={ref} className="photo" title={APPROXIMATE_NOTE}>
      <img
        src={state.images[state.index]}
        alt={`Орієнтовне фото: ${brand} ${partNumber}`}
        loading="lazy"
        referrerPolicy="no-referrer"
        onError={showNext}
      />
    </span>
  )
}
