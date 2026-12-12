import { useEffect } from 'react'
import { useApp } from '@/state/store'
import { useIsMobile } from './mobile'

/** The text sizes the settings offer, as factors of the default. */
export const TEXT_SCALES = [0.875, 1, 1.125, 1.25, 1.5] as const

/**
 * Root font sizes at the default scale, in CSS pixels. index.css sets the
 * root to these times `--text-scale`. Text and spacing are in rem, so the
 * root scales the whole interface.
 */
const ROOT_PX = { desktop: 16, mobile: 17.5 }

/** Pixels per rem now: for sizes that must be in pixels, such as list rows. */
export function useRemPx(): number {
  const scale = useApp((s) => s.textScale)
  const mobile = useIsMobile()
  return (mobile ? ROOT_PX.mobile : ROOT_PX.desktop) * scale
}

/** Keeps the page's `--text-scale` at the user's setting. */
export function useTextScale(): void {
  const scale = useApp((s) => s.textScale)
  useEffect(() => {
    document.documentElement.style.setProperty('--text-scale', String(scale))
  }, [scale])
}
