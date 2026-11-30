/**
 * The block letters of the banner as 7x5 bitmaps. Banner.tsx draws them with
 * flat rectangles; heroScene.ts extrudes them into boxes. To support more
 * letters, add a bitmap to GLYPHS.
 */
export const GLYPHS: Record<string, string[]> = {
  N: ['##...##', '###..##', '##.#.##', '##..###', '##...##'],
  O: ['.#####.', '##...##', '##...##', '##...##', '.#####.'],
  A: ['.#####.', '##...##', '#######', '##...##', '##...##'],
  K: ['##...##', '##..##.', '#####..', '##..##.', '##...##'],
  S: ['.######', '##.....', '.#####.', '.....##', '######.'],
  R: ['######.', '##...##', '######.', '##..##.', '##...##'],
  ' ': ['..', '..', '..', '..', '..'],
}
export const ROWS = 5

export interface Run {
  start: number
  length: number
}

/** The filled stretches of one pixel row, e.g. "##..#" -> [0-2), [4-5). */
export function runsOf(text: string, row: number): Run[] {
  const line = [...text].map((ch) => GLYPHS[ch]?.[row] ?? GLYPHS[' '][row]).join('.')
  const runs: Run[] = []
  for (const match of line.matchAll(/#+/g)) runs.push({ start: match.index, length: match[0].length })
  return runs
}

/** The width of `text` in cells, with one empty cell between letters. */
export const widthOf = (text: string) =>
  [...text].reduce((sum, ch) => sum + (GLYPHS[ch] ?? GLYPHS[' '])[0].length, 0) + text.length - 1
