import fs   from 'node:fs'
import path from 'node:path'

import { Features, transform } from 'lightningcss'
import { compile }             from 'tailwindcss'

import values from '../../rendered/values.json' with { type: 'json' }

import { FONTS, MATH } from '../identity/faces.ts'
import { PALETTE, type PaletteName, type Scheme, swatch } from '../palette.ts'
import * as svg        from '../svg.ts'
import * as paint      from './paint.ts'

/**
 * Where a drawing's sheet is read: on a page of the site, where the default
 * theme's dark class sets the scheme, or as a committed file a browser reads
 * as a document of its own, where the reader's system sets it.
 */
interface Reading {
  color : (name: PaletteName) => string
  dark  : 'dark' | 'system-dark'
}

const HERE     = import.meta.dirname
/**
 * A drawing read on a page of the site, where each slot takes the custom
 * property the site declares for its color.
 */
const ON_PAGE: Reading = { color: swatch, dark: 'dark' }
/**
 * Every class the drawings' marks, tones, numerals, and lighting are painted
 * through, which the site's sheet carries whole.
 */
const CLASSES  = [
  'tr',
  ...paint.MARKS.map(paint.of),
  ...Object.keys(paint.LENGTHS).map(length => paint.tone(length as paint.Length)),
  'tr-pip',
  'tr-focus',
  ...paint.FOCUSES.map(focus => `tr-focus-${focus}`)
]
/**
 * Each font stack a drawing sets its words in, under the name its theme and
 * its custom property take.
 */
const STACKS: Readonly<Record<string, string>> = { ...FONTS, math: MATH }
/**
 * A drawing read as a committed file, where each slot takes its color's hex.
 */
const STANDING: Reading = { color: name => PALETTE[name], dark: 'system-dark' }
/**
 * Every value a drawing's rules can read beyond its slots, under the custom
 * property the site declares it as: each declared value and each font stack.
 */
const DECLARED: Readonly<Record<string, string>> = {
  ...Object.fromEntries(Object.entries(values.properties)
    .map(([name, value]) => [`--tm-${escaped(name)}`, value])),
  ...Object.fromEntries(Object.entries(STACKS).map(([name, stack]) => [`--tm-font-${name}`, stack]))
}

/**
 * Writes `name` as a custom property's name holds it, each point escaped, since
 * a scale's step is named for the value it holds, as in `1.75`.
 */
function escaped(name: string): string {
  return name.replaceAll('.', String.raw`\.`)
}

/**
 * Builds the rules Tailwind writes for `classes` from the marks' utilities,
 * with the theme the declared values set, each slot as a color, each length's
 * slot as its tone, and each font stack as a font, and the root `tr` utility
 * setting each slot under each scheme for `reading` beside `declared`, the
 * values a drawing declares for itself. The rules come out flat rather than
 * nested.
 */
async function sheetOf(classes: readonly string[], reading: Reading, declared = ''): Promise<string> {
  const slots  = (scheme: Scheme): string =>
    paint.SLOTS.map(slot => `--tr-${slot}: ${reading.color(paint.PAINTS[scheme][slot])};`).join(' ')
  const themed = [
    ...paint.SLOTS.map(slot => `--color-${slot}: ${paint.token(slot)};`),
    ...Object.entries(paint.LENGTHS).map(([length, slot]) => `--tone-${length}: ${paint.token(slot)};`),
    ...Object.keys(STACKS).map(name => `--font-${name}: var(--tm-font-${name});`)
  ]
  const source = [
    `@import '../../rendered/theme.css';`,
    `@theme inline { --color-*: initial; ${themed.join(' ')} }`,
    `@import '../../../theme/tailwind/shapes.css';`,
    `@import './paint.css';`,
    `@utility tr { ${declared} ${slots('light')} @variant ${reading.dark} { ${slots('dark')} } }`,
    '@tailwind utilities;'
  ]
  const compiled = await compile(source.join('\n'), { base: HERE, loadStylesheet: loaded })
  const flat     = transform({
    code     : Buffer.from(compiled.build([...classes])),
    filename : 'drawing.css',
    include  : Features.Nesting
  })
  return flat.code.toString()
}

/**
 * Reads a stylesheet Tailwind's `compile()` imports off the disk, relative to
 * the sheet importing it.
 */
export async function loaded(
  id   : string,
  base : string
): Promise<{ base: string, content: string, path: string }> {
  const file = path.resolve(base, id)
  return { base: path.dirname(file), content: await fs.promises.readFile(file, 'utf8'), path: file }
}

/**
 * A drawing as the file `mise draw` commits. A browser reads this file inside
 * an `<img>` element as a document of its own, which cannot reach the site's
 * stylesheet, so the file carries its own paper, the slots for both color
 * schemes as hexes, each value its rules read, and the rules for each class
 * the drawing carries.
 */
export async function standalone(drawing: paint.Drawing): Promise<string> {
  const sized    = { height: drawing.box[3], width: drawing.box[2] }
  const classes  = [...new Set([...paint.papered(drawing, sized).matchAll(/class="([^"]*)"/gu)]
    .flatMap(([, named]) => named!.split(' ')))]
  const read     = new Set([...(await sheetOf(classes, STANDING)).matchAll(/var\((--tm-[\w\\.-]+)\)/gu)]
    .map(([, name]) => name!))
  const declared = [...read].toSorted().map(name => `${name}: ${DECLARED[name]};`).join(' ')
  const sheet    = await sheetOf(classes, STANDING, declared)
  return paint.papered(drawing, sized, [svg.el('style', {}, [`\n${sheet}`])])
}

/**
 * The rules the site serves, where each slot points at the palette property the
 * site already declares and the theme's dark class points it at another, so one
 * rule set paints both schemes. It also declares the drawings' font stacks as
 * `--tm-font-*`, which the theme's own faces fall back on.
 */
export async function themedCss(): Promise<string> {
  const fonts = Object.entries(FONTS).map(([name, stack]) => `--tm-font-${name}: ${stack};`).join(' ')
  return `:root { ${fonts} }\n${await sheetOf(CLASSES, ON_PAGE)}`
}
