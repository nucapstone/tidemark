import fs   from 'node:fs'
import path from 'node:path'

import { describe, expect } from 'vitest'

import Themed   from '../../../docs/.vitepress/lib/config/coverage.ts'
import { test } from '../common/harness/checkout.ts'

describe('Themed', () => {
  test('titles every page and appends the sheet to the one every page links', ({ checkout }) => {
    const { root } = checkout({
      'base.css'              : 'body { color: #333; }\n',
      'index.html'            : '<title>Code coverage report for All files</title>',
      'lib/shared/index.html' : '<title>Code coverage report for lib/shared</title>',
      'sheet.css'             : 'body { color: var(--tm-dark); }\n'
    })
    const sheet = path.join(root, 'sheet.css')

    new Themed({ sheet, title: 'Site coverage of 0123456' }).execute({ dir: root })

    expect(fs.readFileSync(path.join(root, 'base.css'), 'utf8'))
      .toBe('body { color: #333; }\nbody { color: var(--tm-dark); }\n')
    expect(fs.readFileSync(path.join(root, 'index.html'), 'utf8'))
      .toBe('<title>Site coverage of 0123456 for All files</title>')
    expect(fs.readFileSync(path.join(root, 'lib/shared/index.html'), 'utf8'))
      .toBe('<title>Site coverage of 0123456 for lib/shared</title>')
  })

  test('refuses a page whose title no longer opens as Vitest wrote it', ({ checkout }) => {
    const { root } = checkout({ 'base.css': '', 'index.html': '<title>Coverage for All files</title>' })
    const themed   = new Themed({ sheet: path.join(root, 'base.css'), title: 'Site coverage' })

    expect(() => { themed.execute({ dir: root }) }).toThrow('a coverage page no longer opens its title')
  })
})
