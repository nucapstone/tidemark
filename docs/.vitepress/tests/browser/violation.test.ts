import { describe, expect, it, vi } from 'vitest'

import { failureLine, violationLine } from '../common/browser/violation.ts'

const RULE = {
  help   : 'Images must have alternative text',
  id     : 'image-alt',
  impact : 'critical',
  nodes  : [{ target: ['main', 'img'] }, { target: ['footer img'] }]
}

const SAID = 'Images must have alternative text in the dark scheme, at main img, footer img'

describe('failureLine', () => {
  it.each([
    ['true', '::error file=docs/pages/index.md,title=timedOut::timedOut in the dark scheme: too long'],
    ['', 'index.html timedOut in the dark scheme: too long']
  ])('keeps the first plain line where GITHUB_ACTIONS is %j', (actions, line) => {
    vi.stubEnv('GITHUB_ACTIONS', actions)
    expect(failureLine('index.html', 'dark', 'timedOut', '\u001B[31mtoo long\u001B[39m\nmore')).toBe(line)
  })
})

describe('violationLine', () => {
  it.each([
    ['index.html', '::error file=docs/pages/index.md,title=image-alt::'],
    ['data/stations.html', '::error file=docs/pages/data/stations.md,title=image-alt::'],
    ['reproduce/sandbox/index.html', '::error file=docs/pages/reproduce/sandbox/index.md,title=image-alt::'],
    ['reproduce/sandbox/ring.html', '::error file=docs/pages/reproduce/sandbox/[visual].md,title=image-alt::'],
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
