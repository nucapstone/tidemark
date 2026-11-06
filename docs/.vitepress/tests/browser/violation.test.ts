import { describe, expect, it, vi } from 'vitest'

import { violationLine } from '../common/browser/violation.ts'

const RULE = {
  help   : 'Images must have alternative text',
  id     : 'image-alt',
  impact : 'critical',
  nodes  : [{ target: ['main', 'img'] }, { target: ['footer img'] }]
}

const SAID = 'Images must have alternative text in the dark scheme, at main img, footer img'

describe('violationLine', () => {
  it.each([
    ['index.html', '::error file=docs/pages/index.md,title=image-alt::'],
    ['data/stations.html', '::error file=docs/pages/data/stations.md,title=image-alt::'],
    ['404.html', '::error title=image-alt::']
  ])('annotates %s on its Markdown source under GitHub Actions', (page, opening) => {
    vi.stubEnv('GITHUB_ACTIONS', 'true')
    expect(violationLine(page, 'dark', RULE)).toBe(opening + SAID)
  })

  it('names the page and the rule away from GitHub Actions', () => {
    vi.stubEnv('GITHUB_ACTIONS', '')
    expect(violationLine('index.html', 'dark', RULE)).toBe(`index.html image-alt (critical): ${SAID}`)
  })
})
