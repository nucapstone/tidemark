import { compile, optimize } from '@tailwindcss/node'
import * as svg              from '@tidemark/kit/drawing'
import values                from '@tidemark/kit/manifest.json' with { type: 'json' }

import { FONTS, MATH } from '../identity/faces.ts'
import { PALETTE, type PaletteName, type Scheme, declared, property, swatch } from '../identity/palette.ts'
import * as paint      from './paint.ts'

/**
 * Where a drawing's sheet is read: on a page of the site, where the default
 * theme's dark class sets the scheme and the site declares every value, or as
 * a committed file a browser reads as a document of its own, where the
 * reader's system sets the scheme and the sheet's theme declares each value.
 */
interface Reading {
  color : (name: PaletteName) => string
  dark  : 'dark' | 'system-dark'
  theme : string
}

const HERE     = import.meta.dirname
/**
 * A drawing read on a page of the site, where each slot takes the custom
 * property the site declares for its color.
 */
const ON_PAGE: Reading = { color: swatch, dark: 'dark', theme: '' }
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
 * Every value a drawing's rules can read beyond its slots, under the custom
 * property the site declares it as: each declared value and each font stack.
 */
const DECLARED: Readonly<Record<string, string>> = {
  ...Object.fromEntries(Object.entries(values.properties).map(([name, value]) => [property(name), value])),
  ...Object.fromEntries(Object.entries(STACKS).map(([name, stack]) => [property(`font-${name}`), stack]))
}
/**
 * A drawing read as a committed file, where each slot takes its color's hex
 * and the theme declares every value, of which Tailwind writes out each one
 * the drawing's rules read.
 */
const STANDING: Reading = {
  color : name => PALETTE[name],
  dark  : 'system-dark',
  theme : `@theme { ${Object.entries(DECLARED).map(([name, value]) => `${name}: ${value};`).join(' ')} }`
}

/**
 * Builds the rules Tailwind writes for `classes` from the marks' utilities,
 * with the theme the declared values set, each slot as a color, each length's
 * slot as its tone, and each font stack as a font, beside the theme `reading`
 * declares, and the root `tr` utility setting each slot under each scheme for
 * `reading`. The rules come out flat rather than nested.
 */
async function sheetOf(classes: readonly string[], reading: Reading): Promise<string> {
  const slots    = (scheme: Scheme): string =>
    paint.SLOTS.map(slot => `${paint.slotted(slot)}: ${reading.color(paint.PAINTS[scheme][slot])};`).join(' ')
  const themed   = [
    ...paint.SLOTS.map(slot => `--color-${slot}: ${paint.token(slot)};`),
    ...Object.entries(paint.LENGTHS).map(([length, slot]) => `--tone-${length}: ${paint.token(slot)};`),
    ...Object.keys(STACKS).map(name => `--font-${name}: ${declared(`font-${name}`)};`)
  ]
  const source   = [
    `@import '../../rendered/theme.css';`,
    reading.theme,
    `@theme inline { --color-*: initial; ${themed.join(' ')} }`,
    `@import '../../../theme/tailwind/shapes.css';`,
    `@import '../../../theme/tailwind/paint.css';`,
    `@utility tr { ${slots('light')} @variant ${reading.dark} { ${slots('dark')} } }`,
    '@tailwind utilities;'
  ]
  const compiled = await compile(source.join('\n'), { base: HERE, onDependency: () => {} })
  return optimize(compiled.build([...classes])).code
}

/**
 * A drawing as the file `mise draw` commits. A browser reads this file inside
 * an `<img>` element as a document of its own, which cannot reach the site's
 * stylesheet, so the file carries its own paper, the slots for both color
 * schemes as hexes, each value its rules read, and the rules for each class
 * the drawing carries. Its root names the key in `docs/references.bib` of each
 * data product the drawing is drawn from, which `docs:render` reads to write
 * the caption beneath every page embedding it.
 */
export async function standalone(drawing: paint.Drawing, cites: readonly string[] = []): Promise<string> {
  const sized   = { height: drawing.box[3], width: drawing.box[2], ...cites.length > 0 && { 'data-cites': cites.join(' ') } }
  const classes = [...new Set([...paint.papered(drawing, sized).matchAll(/class="([^"]*)"/gu)]
    .flatMap(([, named]) => named!.split(' ')))]
  const sheet   = await sheetOf(classes, STANDING)
  return paint.papered(drawing, sized, [svg.el('style', {}, [`\n${sheet}`])])
}

/**
 * The rules the site serves, where each slot points at the palette property the
 * site already declares and the theme's dark class points it at another, so one
 * rule set paints both schemes. It also declares the drawings' font stacks as
 * `--tm-font-*`, which the theme's own faces fall back on.
 */
export async function themedCss(): Promise<string> {
  const fonts = Object.entries(FONTS).map(([name, stack]) => `${property(`font-${name}`)}: ${stack};`).join(' ')
  return `:root { ${fonts} }\n${await sheetOf(CLASSES, ON_PAGE)}`
}
