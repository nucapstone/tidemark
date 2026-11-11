import { compile, optimize } from '@tailwindcss/node'
import * as svg              from '@tidemark/kit/drawing'
import values                from '@tidemark/kit/manifest.json' with { type: 'json' }
import { type Declaration, Features, type Selector, type TokenOrValue, transform } from 'lightningcss'

import { blended, faded } from '../identity/color.ts'
import * as faces         from '../identity/faces.ts'
import * as palette       from '../identity/palette.ts'
import * as paint         from './paint.ts'

/**
 * Where a drawing's sheet is read: on a page of the site, where the default
 * theme's dark class sets the scheme and the site declares every value, as a
 * committed file a browser reads as a document of its own, where the reader's
 * system sets the scheme and the sheet's theme declares each value, or as a
 * file a rasterizer reads in one scheme alone. `schemes` names the variant
 * each scheme's slots stand under, an empty one for the slots the root sets
 * itself.
 */
interface Reading {
  color   : (name: palette.PaletteName) => string
  mix     : (mixed: paint.Mixed) => string
  schemes : Readonly<Partial<Record<palette.Scheme, string>>>
  theme   : string
}

const HERE     = import.meta.dirname
/**
 * An opacity a mark writes as the step the site declares, which `rastered`
 * writes as the number the step holds, since resvg reads no custom property.
 */
const STEPPED  = new RegExp(String.raw`var\(${palette.property('opacity-')}(\d+)\)`, 'gu')
/**
 * A drawing read on a page of the site, where each slot takes the custom
 * property the site declares for its color, or a mix of those.
 */
const ON_PAGE: Reading = {
  color   : palette.swatch,
  mix     : ({ color, into, share }) =>
    `color-mix(in oklab, ${palette.swatch(color)} ${share}%, ${into ? palette.swatch(into) : 'transparent'})`,
  schemes : { dark: 'dark', light: '' },
  theme   : ''
}
/**
 * Every class the drawings' marks, tones, and numerals are painted through,
 * which the site's sheet carries whole.
 */
const CLASSES  = [
  'tr',
  ...paint.MARKS.map(paint.of),
  ...Object.keys(paint.LENGTHS).map(length => paint.tone(length as paint.Length)),
  'tr-pip'
]
/**
 * Each font stack a drawing sets its words in, under the name its theme and
 * its custom property take.
 */
const STACKS: Readonly<Record<string, string>> = { ...faces.FONTS, math: faces.MATH }
const NUMERALS = `"${faces.FACES.numerals.family}", ${faces.FONTS.mono}`
/**
 * Each font stack as resvg reads it, led by the face the site sets the words
 * or the numerals in, since resvg finds a face it loads by its family's name
 * and by no generic family.
 */
const FACED: Readonly<Record<string, string>> = {
  ...STACKS,
  mono     : NUMERALS,
  numerals : NUMERALS,
  serif    : `"${faces.FACES.text.family}", ${faces.FONTS.serif}`
}
/**
 * A drawing read as a committed file, where each slot takes its color's hex or
 * the hex its mix comes to, and the theme declares every value.
 */
const STANDING: Reading = {
  color   : name => palette.PALETTE[name],
  mix     : ({ color, into, share }) => into
    ? blended(palette.PALETTE[color], palette.PALETTE[into], share)
    : faded(palette.PALETTE[color], share / 100),
  schemes : { dark: 'system-dark', light: '' },
  theme   : themeOf(STACKS)
}

/**
 * Every class `drawn` carries.
 */
const classesIn = (drawn: string): string[] =>
  [...new Set([...drawn.matchAll(/class="([^"]*)"/gu)].flatMap(([, named]) => named!.split(' ')))]

/**
 * Whether a declaration's name is a custom property's.
 */
const custom = (name: string): boolean => name.startsWith('--')

/**
 * The selectors `selector` matches once each `:is()` inside it is written out
 * as one selector per selector it lists.
 */
function expanded(selector: Selector): Selector[] {
  const at = selector.findIndex(part => part.type === 'pseudo-class' && part.kind === 'is')
  if (at < 0) return [selector]
  const listed = selector[at] as Extract<Selector[number], { kind: 'is' }>
  return listed.selectors.flatMap(one => expanded(selector.toSpliced(at, 1, ...one)))
}

/**
 * Writes `css` again with each custom property it reads replaced by the value
 * the sheet declares for it, or by the fallback where it declares none, every
 * custom property's own declaration left out, and each `:is()` written out as
 * the selectors it lists, since resvg reads no custom property and no `:is()`.
 */
function inlined(css: string): string {
  const code     = Buffer.from(css)
  const set      = new Map<string, TokenOrValue[]>()
  const resolved = (tokens: readonly TokenOrValue[]): TokenOrValue[] => tokens.flatMap(token =>
    token.type === 'var' ? resolved(set.get(token.value.name.ident) ?? token.value.fallback ?? []) : [token])
  transform({
    code     : code,
    filename : 'sheet.css',
    visitor  : { Declaration: { custom: ({ name, value }) => { if (custom(name)) set.set(name, value) } } }
  })
  return transform({
    code     : code,
    filename : 'sheet.css',
    visitor  : {
      Declaration : { custom: setting => custom(setting.name) ? [] : undefined },
      Selector    : expanded,
      Variable    : variable => resolved(set.get(variable.name.ident) ?? variable.fallback ?? [])
    }
  }).code.toString()
}

/**
 * Writes `css` again with its nesting lowered and each `font` as the longhands
 * it sets, since resvg reads neither. lightningcss leaves a `font` reading a
 * custom property unparsed, so it parses only once `inlined` has written that
 * property's value in.
 */
const lowered = (css: string): string => transform({
  code     : Buffer.from(css),
  filename : 'sheet.css',
  include  : Features.Nesting,
  visitor  : { Declaration: { font: unfolded } }
}).code.toString()

/**
 * Builds the rules Tailwind writes for `classes` from the marks' utilities and
 * from any further `sheets`, with the theme the declared values set, each slot
 * as a color, each length's slot as its tone, and each font stack as a font,
 * beside the theme `reading` declares, and the root `tr` utility setting each
 * slot under each scheme for `reading`.
 */
async function sheetOf(
  classes : readonly string[],
  reading : Reading,
  sheets  : readonly string[] = []
): Promise<string> {
  const mixes    = Object.keys(paint.MIXES) as paint.Mix[]
  const slots    = (scheme: palette.Scheme): string => [
    ...paint.SLOTS.map(slot => `${paint.slotted(slot)}: ${reading.color(paint.PAINTS[scheme][slot])};`),
    ...mixes.map(name => `${paint.slotted(name)}: ${reading.mix(paint.MIXES[name][scheme])};`)
  ].join(' ')
  const schemed  = palette.SCHEMES.filter(scheme => scheme in reading.schemes).map(scheme => {
    const variant = reading.schemes[scheme]
    return variant ? `@variant ${variant} { ${slots(scheme)} }` : slots(scheme)
  })
  const themed   = [
    ...[...paint.SLOTS, ...mixes].map(slot => `--color-${slot}: ${paint.token(slot)};`),
    ...Object.entries(paint.LENGTHS).map(([length, slot]) => `--tone-${length}: ${paint.token(slot)};`),
    ...Object.keys(STACKS).map(name => `--font-${name}: ${palette.declared(`font-${name}`)};`)
  ]
  const source   = [
    `@import '@tidemark/kit/theme.css';`,
    reading.theme,
    `@theme inline { --color-*: initial; ${themed.join(' ')} }`,
    `@import '../../../theme/tailwind/shapes.css';`,
    `@import '../../../theme/tailwind/paint.css';`,
    ...sheets.map(sheet => `@import '${sheet}';`),
    `@utility tr { ${schemed.join(' ')} }`,
    '@tailwind utilities;'
  ]
  const compiled = await compile(source.join('\n'), { base: HERE, onDependency: () => {} })
  return compiled.build([...classes])
}

/**
 * The theme declaring every value a drawing's rules can read beyond its slots,
 * under the custom property the site declares it as, meaning each declared
 * value and each font stack in `stacks`, of which Tailwind writes out each one
 * the drawing's rules read.
 */
function themeOf(stacks: Readonly<Record<string, string>>): string {
  const fonts = Object.fromEntries(Object.entries(stacks).map(([name, stack]) => [`font-${name}`, stack]))
  return `@theme { ${Object.entries({ ...values.properties, ...fonts }).map(([name, value]) =>
    `${palette.property(name)}: ${value};`).join(' ')} }`
}

/**
 * A `font` shorthand written out as the face, the size, the style, and the
 * weight it sets, or nothing for one lightningcss leaves unparsed.
 */
const unfolded = (setting: Declaration): Declaration[] | undefined => setting.property === 'font'
  ? [
    { property: 'font-family', value: setting.value.family },
    { property: 'font-size', value: setting.value.size },
    { property: 'font-style', value: setting.value.style },
    { property: 'font-weight', value: setting.value.weight }
  ]
  : undefined

/**
 * The rules resvg reads for every class any of `drawings` carries in `scheme`
 * alone, painted by the marks' utilities and by any further `sheets`, with
 * every value each rule reads written out.
 *
 * Args:
 *   drawings : The drawings the rules paint, each laying its own ground.
 *   scheme   : The scheme the slots take their colors from.
 *   sheets   : Further utilities the marks are painted by, each a path from
 *     this module's folder.
 */
export async function rasterSheet(
  drawings : readonly paint.Drawing[],
  scheme   : palette.Scheme,
  sheets   : readonly string[] = []
): Promise<string> {
  const reading = {
    ...STANDING,
    schemes : { [scheme]: '' },
    theme   : `${themeOf(FACED)} @theme inline { --font-numerals: ${palette.declared('font-numerals')}; }`
  }
  const classes = new Set(drawings.flatMap(({ marks }) => marks.flatMap(classesIn)))
  return lowered(inlined(await sheetOf(['tr', ...classes], reading, sheets)))
}

/**
 * The hex of the ground a drawing's slots lay under `scheme`, which resvg
 * fills a raster with before it paints the drawing.
 */
export const groundOf = (scheme: palette.Scheme): string => palette.PALETTE[paint.PAINTS[scheme].ground]

/**
 * A drawing as resvg rasterizes it, under one root its box is written into,
 * carrying `sheet`, the rules `rasterSheet` writes for it, each opacity a mark
 * writes as a declared step written as the number it holds.
 */
export function rastered({ box, label, marks }: paint.Drawing, sheet: string): string {
  const root  = { 'aria-label': label, 'class': 'tr', 'height': box[3], 'role': 'img', 'width': box[2] }
  const drawn = marks.join('\n').replaceAll(STEPPED, (_, step: string) => String(Number(step) / 100))
  return `${svg.root(box, root, [svg.el('style', {}, [sheet]), `\n${drawn}\n`])}\n`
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
  const sized = { height: drawing.box[3], width: drawing.box[2], ...cites.length > 0 && { 'data-cites': cites.join(' ') } }
  const sheet = optimize(await sheetOf(classesIn(paint.papered(drawing, sized)), STANDING)).code
  return paint.papered(drawing, sized, [svg.el('style', {}, [`\n${sheet}`])])
}

/**
 * The rules the site serves, where each slot points at the palette property the
 * site already declares and the theme's dark class points it at another, so one
 * rule set paints both schemes. It also declares the drawings' font stacks as
 * `--tm-font-*`, which the theme's own faces fall back on.
 */
export async function themedCss(): Promise<string> {
  const fonts = Object.entries(faces.FONTS)
    .map(([name, stack]) => `${palette.property(`font-${name}`)}: ${stack};`)
    .join(' ')
  return `:root { ${fonts} }\n${optimize(await sheetOf(CLASSES, ON_PAGE)).code}`
}
