import { useEffect, useRef } from 'react'
import { useSearchParams } from 'react-router'
import { ART_NAMES, renderArt, VARIANTS, type Variant } from './art'

declare global {
  interface Window {
    artNames?: string[]
    artVariants?: string[]
    renderArtFile?: (name: string, variant: string, samples: number) => Promise<{ lg: string; sm: string }>
  }
}

/** Development only: preview one piece of course artwork (?name=coins&v=gold), and let a script export the files. */
export default function ArtStudio() {
  const [params] = useSearchParams()
  const holder = useRef<HTMLDivElement>(null)
  const name = params.get('name') ?? 'coins'
  const variant = (params.get('v') ?? 'gold') as Variant

  useEffect(() => {
    window.artNames = ART_NAMES
    window.artVariants = Object.keys(VARIANTS)
    window.renderArtFile = async (n, v, s) => {
      const lg = await renderArt(n, v as Variant, 1280, 720, s)
      const sm = document.createElement('canvas')
      sm.width = 640
      sm.height = 360
      const g = sm.getContext('2d')!
      g.imageSmoothingQuality = 'high'
      g.drawImage(lg, 0, 0, 640, 360)
      return { lg: lg.toDataURL('image/webp', 0.8), sm: sm.toDataURL('image/webp', 0.78) }
    }
    let alive = true
    void document.fonts.ready
      .then(() => renderArt(name, variant, 960, 540, Number(params.get('s') ?? 24)))
      .then((c) => {
        if (!alive || !holder.current) return
        c.style.cssText = 'width:100%;height:100%;object-fit:cover;display:block'
        holder.current.replaceChildren(c)
        holder.current.dataset.ready = '1'
      })
    return () => {
      alive = false
    }
  }, [name, variant, params])

  return <div ref={holder} style={{ position: 'fixed', inset: 0, background: '#000' }} />
}
