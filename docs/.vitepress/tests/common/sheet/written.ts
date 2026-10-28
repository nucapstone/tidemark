import fs from 'node:fs'

import { Sheet } from './sheet.ts'

const STYLES = new URL('../../../theme/styles/', import.meta.url)

/**
 * Every sheet under `theme/styles/`, by its path there, as the text the build
 * reads.
 */
export const WRITTEN: readonly { css: string, name: string }[] = fs.globSync('**/*.css', { cwd: STYLES })
  .map(name => ({ css: fs.readFileSync(new URL(name, STYLES), 'utf8'), name }))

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
 * The sheet under `theme/styles/` at `name`, its path there, as `Sheet` reads
 * it.
 */
export const sheetAt = (name: string): Sheet => Sheet.read(WRITTEN.find(sheet => sheet.name === name)!.css)
