import {
  createContext,
  useContext,
  useEffect,
  useId,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent,
  type ReactNode,
} from 'react'
import { createPortal } from 'react-dom'
import { MenuContext } from './menuContext'

/** A picture in /public, with its pixel size so it can be placed before it loads. */
export interface PeekImage {
  src: string
  width: number
  height: number
}

/** No-break space and the Nerd Font image glyph, typed after a peek word. */
export const PEEK_ICON = ' '

interface PeekProps {
  img: PeekImage
  /** Makes the word a link as well. */
  href?: string
  children: ReactNode
}

/**
 * Marks words inside <Typed> that show a picture on hover.
 * It renders nothing by itself: segmentsOf() reads its props.
 */
export function Peek(_props: PeekProps) {
  return null
}

/**
 * A page with a viewer pane provides its "show this picture" function here.
 * Words then use the pane on wide screens, and float the picture otherwise.
 */
export const PeekPaneContext = createContext<((image: PeekImage, href?: string) => void) | null>(null)

/** Touch screens: a tap on a link word shows its picture, so the caption carries the link. */
const TOUCH = '(hover: none) and (pointer: coarse)'

/** Room the floating picture leaves for that caption, in px. */
const CAPTION = 30

/** "https://www.deptagency.com/" becomes "deptagency.com". */
export function linkLabel(href: string) {
  try {
    return new URL(href, window.location.href).hostname.replace(/^www\./, '')
  } catch {
    return href
  }
}

/** Matches the width below which theme.css hides the pane. */
const PANE_FITS = '(min-width: 901px)'

const GAP = 8
const EDGE = 12

interface Box {
  left: number
  top: number
  width: number
  height: number
}

/** Sizes the picture to the viewport and puts it below the word, or above when it does not fit. */
function place(el: HTMLElement, image: PeekImage, caption: boolean): Box {
  const rects = el.getClientRects()
  const first = rects[0] ?? el.getBoundingClientRect()
  const last = rects[rects.length - 1] ?? first
  const vw = window.innerWidth
  const vh = window.innerHeight
  const scale = Math.min(Math.min(360, vw * 0.8) / image.width, (vh * 0.5) / image.height, 1)
  const width = Math.round(image.width * scale)
  const height = Math.round(image.height * scale)
  const full = height + (caption ? CAPTION : 0)
  const below = last.bottom + GAP
  const top = below + full + EDGE <= vh ? below : Math.max(EDGE, first.top - GAP - full)
  const left = Math.max(EDGE, Math.min(last.left, vw - width - EDGE))
  return { left, top, width, height }
}

interface PeekWordProps {
  image: PeekImage
  href?: string
  children: string
}

/**
 * The typed word. Hover, focus or a tap shows its picture, in the page's pane
 * or floating. Inside a <MenuScope> it is also a stop for the arrow keys.
 */
export function PeekWord({ image, href, children }: PeekWordProps) {
  const ref = useRef<HTMLElement | null>(null)
  const figure = useRef<HTMLElement | null>(null)
  /** True while the last press on the word came from a finger. */
  const touch = useRef(false)
  const id = useId()
  const menu = useContext(MenuContext)
  const selected = menu?.selected === id
  const pane = useContext(PeekPaneContext)
  /** Highlighted: pointed at, focused or tapped open. */
  const [active, setActive] = useState(false)
  /** Where the floating picture sits, when there is no pane to show it in. */
  const [box, setBox] = useState<Box | null>(null)
  const isOpen = box !== null

  const open = () => {
    if (!ref.current) return
    setActive(true)
    if (pane && window.matchMedia(PANE_FITS).matches) pane(image, href)
    else setBox(place(ref.current, image, !!href && window.matchMedia(TOUCH).matches))
  }
  // The pane keeps its picture, so moving between words does not flicker.
  const close = () => {
    setActive(false)
    setBox(null)
  }

  useEffect(() => {
    if (!isOpen) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') close()
    }
    const onDown = (e: PointerEvent) => {
      const target = e.target as Node
      if (!ref.current?.contains(target) && !figure.current?.contains(target)) close()
    }
    window.addEventListener('keydown', onKey)
    window.addEventListener('pointerdown', onDown)
    // The page scrolls inside .crt-source, and scroll events do not bubble.
    window.addEventListener('scroll', close, true)
    return () => {
      window.removeEventListener('keydown', onKey)
      window.removeEventListener('pointerdown', onDown)
      window.removeEventListener('scroll', close, true)
    }
  }, [isOpen])

  // Enter on the selected word opens its link, if it has one.
  const register = menu?.register
  useEffect(
    () =>
      register?.(id, () => {
        if (href) window.open(href, '_blank', 'noopener')
      }),
    [register, id, href],
  )

  useEffect(() => {
    if (!register) return
    if (selected) {
      ref.current?.scrollIntoView({ block: 'nearest' })
      open()
    } else {
      close()
    }
    // open and close only read refs and props that do not change.
  }, [register, selected])

  const props = {
    ref: (el: HTMLElement | null) => {
      ref.current = el
    },
    className: 'peek',
    'data-open': active || selected ? '' : undefined,
    onPointerEnter: (e: ReactPointerEvent) => {
      if (e.pointerType === 'touch') return
      menu?.select(id)
      open()
    },
    onPointerLeave: (e: ReactPointerEvent) => {
      if (e.pointerType !== 'touch') close()
    },
    onPointerDown: (e: ReactPointerEvent) => {
      touch.current = e.pointerType === 'touch'
    },
    // A tap focuses the word before it clicks; the click does the toggling.
    onFocus: () => {
      if (!touch.current) open()
    },
    onBlur: (e: { relatedTarget: EventTarget | null }) => {
      // Focus moving to the caption link must not remove that link.
      if (figure.current?.contains(e.relatedTarget as Node | null)) return
      touch.current = false
      close()
    },
    onClick: (e: { preventDefault(): void }) => {
      if (!touch.current) return
      // A tap shows the picture. On a link word it would otherwise leave the page.
      e.preventDefault()
      if (active) close()
      else open()
    },
  }

  // Appended after the page content: the CRT painter draws in DOM order.
  const preview =
    box &&
    createPortal(
      <figure ref={figure} className="peek-preview" style={{ left: box.left, top: box.top }}>
        <img src={image.src} alt="" width={box.width} height={box.height} />
        {href && (
          <figcaption className="touch-only">
            <a href={href} target="_blank" rel="noopener">
              {linkLabel(href)}
            </a>
          </figcaption>
        )}
      </figure>,
      document.querySelector('.crt-source') ?? document.body,
    )

  return (
    <>
      {href ? (
        <a
          {...props}
          href={href}
          {...(href.startsWith('/') ? {} : { target: '_blank', rel: 'noopener' })}
        >
          {children}
        </a>
      ) : (
        <span {...props} tabIndex={0}>
          {children}
        </span>
      )}
      {preview}
    </>
  )
}
