import { fileURLToPath } from 'node:url'

import stylelint                from 'stylelint'
import { describe, expect, it } from 'vitest'

import lint                            from '../../../../config/.stylelintrc.json' with { type: 'json' }

import { SHEETS }                      from '../../../../lib/config/plugins.ts'
import { COMMITTED }                   from '../../../common/drawing/drawn.ts'
import { HIGHLIGHTED, styledIn, stylesIn } from '../../../common/harness/markup.ts'
import { CURVED, EASINGS }             from '../../../common/sheet/curves.ts'
import { declaredIn }                  from '../../../common/sheet/declared.ts'
import { Sheet }                       from '../../../common/sheet/sheet.ts'

/**
 * The rule of each problem Stylelint finds in a sheet of the theme holding one
 * rule that sets `css`, under the site's own configuration.
 */
const refusing = async (css: string): Promise<string[]> => {
  const { results: [linted] } = await stylelint.lint({
    code         : `.a { ${css}; }`,
    codeFilename : fileURLToPath(new URL('../../../../theme/styles/sheet.css', import.meta.url)),
    configFile   : fileURLToPath(new URL('../../../../config/.stylelintrc.json', import.meta.url))
  })
  return linted!.warnings.map(warning => warning.rule)
}

describe('the declared values a sheet reads', () => {
  it('reads each length, stroke width, and time a sheet writes out, but no zero and no declared value', () => {
    expect(Sheet.read('.a { gap: 0; margin-top: 2px; stroke-width: 1.5; transition: color 0s 200ms var(--tm-glide); '
                    + 'padding: var(--tm-space-4); --tm-space-4: 4px; --tm-mine: 3px; --tw-x: 3rem }').literals.toSorted())
      .toStrictEqual(['--tm-mine: 3px', '--tw-x: 3rem', 'margin-top: 2px', 'stroke-width: 1.5px', 'transition: 200ms'])
  })

  it('reads each opacity a sheet writes out, a bare utility’s among them, but no zero and no declared value', () => {
    expect(Sheet.read('.a { opacity: 15%; fill-opacity: 0.4; stroke-opacity: 1 } .b { opacity: var(--tm-opacity-30); '
                    + 'fill-opacity: var(--tm-opacity-100); stroke-opacity: 0 }').literals.toSorted())
      .toStrictEqual(['fill-opacity: 0.4', 'opacity: 0.15', 'stroke-opacity: 1'])
  })

  it('reads a length in every unit the parser reads one in', () => {
    expect(Sheet.read('.a { padding-top: 2dvh; margin-left: 3pt; top: 1cqmin }').literals.toSorted())
      .toStrictEqual(['margin-left: 3pt', 'padding-top: 2dvh', 'top: 1cqmin'])
  })

  it('reads each curve and color a sheet writes out, but no declared one and no color painting nothing', () => {
    expect(Sheet.read('.a { transition: color var(--t) ease-in, fill var(--t) var(--tm-glide); color: red; '
                    + 'animation-timing-function: steps(4); transition-timing-function: cubic-bezier(0, 0, 1, 1); '
                    + 'background: transparent; --tr-ink: #123456; fill: var(--tm-ink); '
                    + 'animation: a var(--t) cubic-bezier(0, 0, 1, 1) }').literals.toSorted())
      .toStrictEqual([
        'animation-timing-function: steps(4)', 'animation: cubic-bezier()', 'color: #ff0000ff',
        'transition-timing-function: cubic-bezier(0, 0, 1, 1)', 'transition: ease-in'
      ])
  })

  it('reads the curve a transition written without one eases along, the initial one the parser fills in', () => {
    expect(Sheet.read('.a { transition: opacity 0s }').literals).toStrictEqual(['transition: ease'])
  })

  it('reads every rule outside one cascade layer', () => {
    const sheet = Sheet.read('@layer a { .x { b: c } } @layer b { .y { b: c } } .z { b: c }')
    expect(sheet.outside('b').classes).toStrictEqual(new Set(['x', 'z']))
  })

  it.each(Object.keys(SHEETS))('writes %s from declared values alone', async id => {
    expect(Sheet.read(await SHEETS[id]!()).literals).toStrictEqual([])
  })

  it.each(Object.entries(COMMITTED))('draws %s from the declared lengths it carries alone', (_, { file }) => {
    expect(stylesIn(file).flatMap(css => Sheet.read(css).literals)).toStrictEqual([])
  })
})

describe('the scales and stacking orders a sheet reads', () => {
  it('reads each scale and stacking order a sheet writes out, a bare utility’s among them, but no declared one', () => {
    expect(Sheet.read('.a { --tw-scale-x: 33%; scale: 1.5; z-index: 7 } .b { z-index: calc(7 * -1) } '
                    + '.c { --tw-scale-x: var(--tm-scale-40); scale: var(--tw-scale-x) var(--tw-scale-y); '
                    + 'z-index: var(--tm-stack-1) } .d { z-index: calc(var(--tm-stack-1) * -1) } '
                    + '.e { z-index: auto; scale: none }').literals.toSorted())
      .toStrictEqual(['--tw-scale-x: 33%', 'scale: 1', 'scale: 1.5', 'scale: 1.5', 'z-index: -1', 'z-index: 7', 'z-index: 7'])
  })

  it('reads the step a mark hands its keyframes, but no declared one', () => {
    expect(Sheet.read('.a { --tm-closed: 0.56; --tm-spread: 2.41 } '
                    + '.b { --tm-closed: var(--tm-scale-55); --tm-spread: var(--tm-scale-240) }').literals.toSorted())
      .toStrictEqual(['--tm-closed: 0.56', '--tm-spread: 2.41'])
  })

  it('reads a scale a keyframe writes out, but no declared one and no other length a keyframe carries', () => {
    const framed = '@keyframes a { from { scale: var(--tm-scale-100); stroke-dashoffset: 1px } to { scale: 1.2 } }'
    expect(new Set(Sheet.read(framed).literals)).toStrictEqual(new Set(['scale: 1', 'scale: 1.2']))
  })
})

describe('a value a hand-written sheet writes out', () => {
  it('refuses every curve the proof reads, as a function anywhere or a keyword in motion', () => {
    const [eased] = Object.entries(lint.rules['declaration-property-value-disallowed-list'])
      .filter(([property]) => new RegExp(property.slice(1, -1), 'u').test('transition'))
      .flatMap(([, patterns]) => patterns.map(pattern => new RegExp(pattern.slice(1, -1), 'u')))
    expect(lint.rules['function-disallowed-list']).toEqual(expect.arrayContaining([...CURVED]))
    expect([...EASINGS].filter(keyword => !eased!.test(`opacity var(--t) ${keyword}`))).toStrictEqual([])
  })

  it.each([
    { css: 'transition: opacity var(--tm-time-fade) cubic-bezier(0.1, 0.2, 0.3, 1)', rule: 'function-disallowed-list' },
    { css: 'transition: opacity var(--tm-time-fade), color var(--tm-time-fade) ease', rule: 'declaration-property-value-disallowed-list' },
    { css: 'animation: a var(--tm-time-fade) steps(4)', rule: 'function-disallowed-list' },
    { css: 'font: italic var(--tm-text-12) / 1.4 serif', rule: 'declaration-property-value-disallowed-list' },
    { css: 'background: red', rule: 'color-named' },
    { css: 'box-shadow: 0 0 0 var(--tm-stroke-1) rgb(0 0 0 / 0.5)', rule: 'function-disallowed-list' },
    { css: 'outline: thin solid var(--tm-link)', rule: 'scale-unlimited/declaration-strict-value' },
    { css: 'border: var(--tm-stroke-1) solid var(--tm-rule); width: 4.6cqi', rule: 'unit-disallowed-list' },
    { css: 'padding: 2dvh var(--tm-space-2)', rule: 'unit-disallowed-list' },
    { css: 'opacity: 0.4', rule: 'scale-unlimited/declaration-strict-value' },
    { css: 'fill-opacity: 1', rule: 'scale-unlimited/declaration-strict-value' },
    { css: 'stroke-opacity: 40%', rule: 'scale-unlimited/declaration-strict-value' }
  ])('refuses $css through $rule', async ({ css, rule }) => {
    expect(await refusing(css)).toContain(rule)
  })

  it('passes a shorthand reading a declared value for every part', async () => {
    expect(await refusing('transition: opacity var(--tm-time-fade) var(--tm-glide); '
                        + 'border: var(--tm-stroke-1) solid var(--tm-rule)')).toStrictEqual([])
  })
})

describe('the styles a page sets on its elements', () => {
  it('reads each one, leaving out what KaTeX and Shiki set', () => {
    const page = '<p style="color: red"><span class="katex"><i style="height: 1em"></i></span></p>'
               + '<pre class="shiki" style="--shiki-light: #fff"><b style="--shiki-dark: #000"></b></pre>'
    expect([styledIn(page), styledIn(page, [HIGHLIGHTED])])
      .toStrictEqual([['color: red'], ['color: red', 'height: 1em']])
  })

  it('reads a color written in any space, or named in a token run', () => {
    expect(declaredIn('color: oklch(0.5 0.1 200); --x: red; box-shadow: 0 0 var(--tm-space-2) red; '
                    + 'fill: color(display-p3 0.2 0.4 0.6)').flatMap(one => one.tints))
      .toStrictEqual(['color: #00747aff', '--x: #ff0000ff', 'box-shadow: #ff0000ff', 'fill: #1b689dff'])
  })

  it('leaves a length that places or sizes a box, and an opacity, to the widget working it out', () => {
    const read = declaredIn('width: 14ch; transform: translateY(-28px); opacity: 0.235; stroke-width: 2.4px; --tm-x: 3px')
    expect(read.filter(one => !one.worked).flatMap(one => one.written))
      .toStrictEqual(['stroke-width: 2.4px', '--tm-x: 3px'])
  })
})
