import { fileURLToPath }        from 'node:url'
import stylelint                from 'stylelint'
import { describe, expect, it } from 'vitest'

import config              from '../../docs/.vitepress/config/stylelint.json' with { type: 'json' }
import { CURVED, EASINGS } from './common/sheet/curves.ts'

const { rules } = config

/**
 * The rule of each problem Stylelint finds in the sheet at `sheet`, one of the
 * theme's unless named, holding one rule that sets `css`, under the site's own
 * configuration.
 */
const refusing = async (css: string, sheet = '../../docs/.vitepress/theme/styles/sheet.css'): Promise<string[]> => {
  const { results: [linted] } = await stylelint.lint({
    code         : `.a { ${css}; }`,
    configFile   : fileURLToPath(new URL('../../docs/.vitepress/config/stylelint.json', import.meta.url)),
    codeFilename : fileURLToPath(new URL(sheet, import.meta.url))
  })
  return linted!.warnings.map(warning => warning.rule)
}

describe('a value a hand-written sheet writes out', () => {
  it('refuses every curve the proof reads, as a function anywhere or a keyword in motion', () => {
    const [eased] = Object.entries(rules['declaration-property-value-disallowed-list'])
      .filter(([property]) => new RegExp(property.slice(1, -1), 'u').test('transition'))
      .flatMap(([, patterns]) => patterns.map(pattern => new RegExp(pattern.slice(1, -1), 'u')))
    expect(rules['function-disallowed-list']).toEqual(expect.arrayContaining([...CURVED]))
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

  it('refuses a literal in a sheet of the kit, whose own manifest declares no rule', async () => {
    expect(await refusing('opacity: 0.4', '../../docs/kit/styles/sheet.css')).toContain('scale-unlimited/declaration-strict-value')
  })

  it('passes a shorthand reading a declared value for every part', async () => {
    expect(await refusing('transition: opacity var(--tm-time-fade) var(--tm-glide); '
                        + 'border: var(--tm-stroke-1) solid var(--tm-rule)')).toStrictEqual([])
  })
})
