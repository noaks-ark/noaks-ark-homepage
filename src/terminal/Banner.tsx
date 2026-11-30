import { ROWS, runsOf, widthOf, type Run } from './bannerGlyphs'
import { Reveal } from './Screen'

/**
 * Block-letter banner, in the style of the LazyVim dashboard logo.
 *
 * The letters are drawn with coloured rectangles rather than block
 * characters: the web font has no block glyphs, and rectangles are something
 * the CRT painter reproduces exactly. The bitmaps live in bannerGlyphs.ts.
 */
const cell = (run: Run) => ({
  left: `calc(var(--banner-cell) * ${run.start})`,
  width: `calc(var(--banner-cell) * ${run.length})`,
})

/**
 * Renders `text` (capital letters from GLYPHS) as the page's <h1>. Each pixel
 * row is a row for the sequencer, so the banner prints top to bottom and
 * wipes row by row like any other content.
 */
export function Banner({ text, label = text }: { text: string; label?: string }) {
  return (
    <h1 className="banner" aria-label={label} style={{ width: `calc(var(--banner-cell) * ${widthOf(text)})` }}>
      {Array.from({ length: ROWS }, (_, row) => {
        const runs = runsOf(text, row)
        return (
          <Reveal key={row} className="banner-row" delay={70}>
            {/* Shadow first, so the letters are painted over it. */}
            {runs.map((run) => (
              <span key={`s${run.start}`} className="banner-shadow" style={cell(run)} />
            ))}
            {runs.map((run) => (
              <span key={run.start} className="banner-block" style={cell(run)} />
            ))}
          </Reveal>
        )
      })}
    </h1>
  )
}
