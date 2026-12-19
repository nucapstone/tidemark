import fs from 'node:fs'

import { themedCss }        from '../../../../docs/.vitepress/lib/shared/drawing/sheet.ts'
import { Sheet, flattened } from './sheet.ts'

const KIT    = new URL('../../../../docs/kit/styles/', import.meta.url)
const STYLES = new URL('../../../../docs/.vitepress/theme/styles/', import.meta.url)

/**
 * Every sheet under `theme/styles/` and the kit's own under `docs/kit/styles/`,
 * by its path under either, as the text the build reads, leaving out the kit's
 * entry, `kit.css`, which Tailwind reads as a source of utilities rather than
 * as a sheet, and the values and the theme `docs:render` writes beside it.
 */
export const WRITTEN: readonly { css: string, name: string }[] = [STYLES, KIT]
  .flatMap(root => fs.globSync('**/*.css', { cwd: root, exclude: ['kit.css', 'theme.css', 'values.css'] })
    .map(name => ({ css: fs.readFileSync(new URL(name, root), 'utf8'), name })))

/**
 * Expands static Tailwind `@utility <name>` blocks into plain class rules so
 * lightningcss reads their declarations alongside regular rules.
 */
const utilitiesOf = (css: string): string => css.replaceAll(/@utility\s+([a-z0-9-]+)\s*\{/gu, '.$1 {')

/**
 * Every sheet `WRITTEN` holds, read as one.
 */
export const SHEETS = Sheet.read(WRITTEN.map(sheet => utilitiesOf(sheet.css)).join('\n'))

/**
 * Every sheet the site serves, the drawings' own rules among them, flattened
 * as one text a page's style element holds.
 */
export const SERVED = flattened([await themedCss(), ...WRITTEN.map(sheet => utilitiesOf(sheet.css))].join('\n'))

/**
 * The selector of each rule in a sheet's own text that declares both
 * `translate` and `transform`, read from the text, since lightningcss drops the
 * translate as it reads such a rule.
 */
export function foldedIn(css: string): string[] {
  const open: { names: Set<string>, selector: string }[] = []
  const found: string[] = []
  let selector = ''
  for (const part of css.replaceAll(/\/\*[\s\S]*?\*\//gu, '').split(/([{};])/u)) {
    if (part === '{') open.push({ names: new Set(), selector: selector.trim() })
    else if (part === '}') {
      const rule = open.pop()
      if (rule?.names.has('translate') && rule.names.has('transform')) found.push(rule.selector)
    } else if (part !== ';') {
      selector = part
      const name = /^\s*([a-z-]+)\s*:[^:]/u.exec(part)?.[1]
      if (name) open.at(-1)?.names.add(name)
    }
  }
  return found
}

/**
 * The sheet under `theme/styles/` or `docs/kit/styles/` at `name`, its path
 * there, as `Sheet` reads it.
 */
export const sheetAt = (name: string): Sheet => Sheet.read(utilitiesOf(WRITTEN.find(sheet => sheet.name === name)!.css))
