import path from 'node:path'

import { ENTRIES, PIECES }  from '@tidemark/kit/pieces'
import { describe, expect } from 'vitest'

import { readersOf, withKit } from '../../lib/config/kit.ts'
import { KIT_KEY }            from '../../lib/shared/site/content-schemas.ts'
import { docsDir }            from '../../lib/shared/site/paths.ts'
import { test }               from '../common/harness/checkout.ts'

/**
 * Every piece's key under no reader, which a tree importing nothing from the
 * kit reads as.
 */
const UNREAD = Object.fromEntries(PIECES.map(piece => [piece.key, []]))

/**
 * Each tree of modules `readersOf` walks, beside the readers it reads past
 * `UNREAD` and what the tree shows.
 */
const TREES: readonly { expected: Record<string, readonly string[]>, files: Record<string, string>, named: string }[] = [
  {
    expected : { switch: ['.vitepress/theme/one.ts'] },
    files    : { '.vitepress/theme/one.ts': "import { Switch } from '@tidemark/kit/controls'\n" },
    named    : 'a named import as the piece whose exports hold the name'
  },
  {
    expected : { meter: ['.vitepress/lib/two.ts'] },
    files    : { '.vitepress/lib/two.ts': "import { type Offered, WIDEST } from '@tidemark/kit/controls'\n" },
    named    : 'a type import as no piece and the value beside it as its piece'
  },
  {
    expected : {},
    files    : { '.vitepress/lib/menus.ts': "import type { Menu, Offered } from '@tidemark/kit/controls'\n" },
    named    : 'an import of types alone as no piece, though a piece declares each'
  },
  {
    expected : Object.fromEntries(ENTRIES.motion.pieces.map(piece => [piece.key, ['classroom/presentations/talk/three.tsx']])),
    files    : { 'classroom/presentations/talk/three.tsx': "import * as motion from '@tidemark/kit/motion'\n" },
    named    : 'a namespace import as every piece of its entry'
  },
  {
    expected : { switch: ['.vitepress/theme/a/six.ts', '.vitepress/theme/z.ts'] },
    files    : {
      '.vitepress/theme/a/six.ts' : "import { Switch } from '@tidemark/kit/controls'\n",
      '.vitepress/theme/z.ts'     : "import { Switch } from '@tidemark/kit/controls'\n"
    },
    named: 'the modules reading one piece in sorted order, whatever order the walk reaches them in'
  },
  {
    expected : {},
    files    : {
      '.vitepress/theme/components/identity/kit/kit.ts' : "import { Switch } from '@tidemark/kit/controls'\n",
      '.vitepress/tests/four.test.ts'                    : "import { Switch } from '@tidemark/kit/controls'\n",
      '.vitepress/theme/five.ts'                         : "import { Switch } from '@tidemark/kit/elsewhere'\n"
    },
    named: 'the catalog\'s own widget, a test, and an import from no entry as no reader'
  }
]

describe('readersOf', () => {
  test.for(TREES)('reads $named', async ({ expected, files }, { checkout }) => {
    const { metaUrl } = checkout(Object.fromEntries(Object.entries(files).map(([name, text]) => [path.join('docs', name), text])))
    expect(await readersOf(docsDir(metaUrl))).toStrictEqual({ ...UNREAD, ...expected })
  })

  test('reads the bar\'s motion switch among the readers of the switch and of the motion gate', async () => {
    const readers = await readersOf(docsDir(import.meta.url))
    expect([readers.switch, readers.motion]).toStrictEqual([
      expect.arrayContaining(['.vitepress/theme/components/layout/motion.tsx']),
      expect.arrayContaining(['.vitepress/theme/components/layout/motion.tsx'])
    ])
  })
})

describe('withKit', () => {
  test('gives the catalog page the readers, keeping what the page itself set', () => {
    expect(withKit({ frontmatter: { title: 'Kept' }, relativePath: 'identity/kit.md' }, { switch: [] })?.frontmatter)
      .toStrictEqual({ [KIT_KEY]: { switch: [] }, title: 'Kept' })
  })

  test.each(['identity/index.md', 'index.md'])('leaves %s as it was written', (page) => {
    expect(withKit({ frontmatter: {}, relativePath: page }, {})).toBeUndefined()
  })
})
