import { describe, expect, it } from 'vitest'

import { withClone }            from '../../lib/config/clone.ts'
import { HOLDINGS, PUBLISHERS } from '../../lib/shared/data/holdings.ts'
import { RUNS }                 from '../../lib/shared/data/clone.ts'
import { CLONE_KEY }            from '../../lib/shared/site/content-schemas.ts'
import { projectFacts }         from '../../lib/shared/site/manifest.ts'
import { cloned }               from '../common/front/front.ts'

/**
 * How VitePress opens a code block it renders, meaning the language it names,
 * the direction it sets the code in, the copy button its own click handler
 * finds, and the label beside it.
 */
const COPYABLE = /^<div class="language-bash" dir="ltr"><button [^>]*class="copy"><\/button><span class="lang">/u

/**
 * The words of a rendered block, its highlighting's markup left out.
 */
const wordsOf = (rendered: string): string => rendered.replaceAll(/<[^>]+>/gu, '')

describe('the commands the figure of a fresh clone shows', () => {
  it.each([...RUNS])(
    'renders the commands for %s as the site renders a code block, one per line',
    (key, runs) => {
      expect(cloned.blocks[key]).toMatch(COPYABLE)
      expect(wordsOf(cloned.blocks[key]!)).toContain(runs.join('\n'))
    })

  it('renders a block for every kind of data and every service, and none besides', () => {
    expect(Object.keys(cloned.blocks).toSorted()).toStrictEqual([...HOLDINGS, ...PUBLISHERS].map(one => one.key).toSorted())
  })

  it('clones the repository from the address the manifest declares', () => {
    expect(cloned.clone).toBe(`git clone ${projectFacts(import.meta.url).repository}.git`)
  })
})

describe('withClone', () => {
  it('gives the Data overview the commands, keeping what the page itself set', () => {
    expect(withClone({ frontmatter: { title: 'Kept' }, relativePath: 'data/index.md' }, cloned)?.frontmatter)
      .toStrictEqual({ [CLONE_KEY]: cloned, title: 'Kept' })
  })

  it.each(['index.md', 'data/stations.md', 'data/tables.md'])('leaves %s as it was written', page => {
    expect(withClone({ frontmatter: {}, relativePath: page }, cloned)).toBeUndefined()
  })
})
