import * as svg from '@tidemark/kit/drawing'

import shipped                    from '../../rendered/credits.json' with { type: 'json' }
import * as seals                 from '../data/seal.ts'
import { FACES }                  from '../identity/faces.ts'
import { type Scheme, shadeOf }   from '../identity/palette.ts'
import type { Sealed }            from '../site/content-schemas.ts'
import { fontsDir }               from '../site/paths.ts'
import { Typeface }               from './type.ts'

/**
 * How the README's row of seals is laid out: each seal standing in a cell
 * `cell` across, its short name `gap` beneath it, set `size` tall in capitals
 * spaced `tracking` of their size apart, the row `margin` inside its edges.
 */
export interface Row {
  cell     : number
  gap      : number
  margin   : number
  size     : number
  tracking : number
}

/**
 * The README's row, each cell as wide as the longest short name its capitals
 * set, the names in the small capitals the strip sets them in.
 */
const ROW: Row = { cell: 152, gap: 22, margin: 8, size: 11.2, tracking: 0.1 }

/**
 * Each part of a seal as the README paints it under `scheme`, in hex rather
 * than the site's roles, since an image loads none of the site's sheets.
 */
const painted = (scheme: Scheme): seals.Paint => {
  const [deep, ink, quiet] = [shadeOf('deep', scheme), shadeOf('ink', scheme), shadeOf('quiet', scheme)]
  return {
    core    : { 'fill': deep, 'fill-opacity': '0.07', 'stroke': deep },
    edge    : { fill: 'none', stroke: deep },
    hair    : { fill: 'none', stroke: quiet },
    land    : { 'fill': deep, 'fill-opacity': '0.22', 'stroke': 'none' },
    line    : { fill: 'none', stroke: deep },
    rim     : { fill: ink },
    solid   : { fill: deep, stroke: 'none' },
    surface : { fill: 'none', stroke: deep }
  }
}

/**
 * Writes one line of a rim as the outline of each of its capitals, each turned
 * to stand upright on its circle at the angle the line sets it, so the file
 * draws the rim in the mono face without loading it.
 */
function outlined(face: Typeface, { first, over, radius, step, text }: seals.Arc, rim: seals.Rim): string {
  return [...text].map((letter, at) => {
    const turn  = (first + at * step) / svg.DEGREE
    const width = face.width(letter, rim.letters.size)
    const d     = face.outline(letter, [-width / 2, 0], rim.letters.size)
    const place = over
      ? `rotate(${svg.fmt(turn)}) translate(0 ${-radius})`
      : `rotate(${svg.fmt(-turn)}) translate(0 ${radius})`
    return d ? svg.el('path', { d, transform: place }) : ''
  }).join('')
}

/**
 * Writes the README's row of seals under `scheme`, every source whose license
 * requires its credit drawn as the strip draws it over its short name, with
 * every letter in outline, so the file reads the same wherever it is shown.
 */
export function sealRow(scheme: Scheme, metaUrl: string, row: Row = ROW, rim: seals.Rim = seals.RIM): string {
  const face   = Typeface.read(FACES.numerals, fontsDir(metaUrl))
  const paint  = painted(scheme)
  const sealed = shipped.seals as readonly Sealed[]
  const named  = row.size * row.tracking
  const height = rim.size + row.gap + row.margin
  const box    = [0, 0, sealed.length * row.cell, height + row.margin] as const
  return svg.root(box, { 'data-scheme': scheme }, sealed.map((source, at) => {
    const name  = source.short.toUpperCase()
    const width = face.width(name, row.size, named) - named
    const drawn = seals.seal(source, `${scheme}-${source.key}`, paint, arc => outlined(face, arc, rim), rim)
    const words = face.outline(name, [(row.cell - width) / 2, rim.size + row.gap], row.size, named)
    return svg.el('g', { transform: `translate(${svg.fmt(at * row.cell)} ${row.margin})` }, [
      svg.el('g', { transform: `translate(${svg.fmt((row.cell - rim.size) / 2)} 0)` }, [drawn]),
      svg.el('path', { d: words, fill: paint.rim.fill! })
    ])
  }))
}
