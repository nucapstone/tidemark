import { stringify }        from 'smol-toml'
import { describe, expect } from 'vitest'

import { projectFacts } from '../../lib/shared/manifest.ts'
import { test }         from '../common/checkout.ts'

const AUTHORS     = [{ name: 'Ada Lovelace' }, { name: 'Grace Hopper' }]
const DESCRIPTION = 'Compares satellite altimetry against tide gauges.'
const HOMEPAGE    = 'https://example.org/tidemark/'
const WHOLE       = { authors: AUTHORS, description: DESCRIPTION, urls: { Homepage: HOMEPAGE } }

const lacking = (field: keyof typeof WHOLE): string =>
  manifest(Object.fromEntries(Object.entries(WHOLE).filter(([key]) => key !== field)))

const manifest = (project: object): string => stringify({ project })

describe('projectFacts', () => {
  test('reads the authors, the description, the homepage, and the base path out of the manifest',
    ({ checkout }) => {
      const { metaUrl } = checkout({ 'pyproject.toml': manifest(WHOLE) })
      expect(projectFacts(metaUrl)).toStrictEqual({
        authors     : ['Ada Lovelace', 'Grace Hopper'],
        base        : '/tidemark/',
        description : DESCRIPTION,
        homepage    : HOMEPAGE
      })
    })

  test.for([
    { field: 'project.authors',       written: lacking('authors')     },
    { field: 'project.description',   written: lacking('description') },
    { field: 'project.urls.Homepage', written: lacking('urls')        },
    { field: 'project.authors',       written: ''                     }
  ])('names $field when the manifest lacks it', ({ field, written }, { checkout }) => {
    const { metaUrl } = checkout({ 'pyproject.toml': written })
    expect(() => projectFacts(metaUrl)).toThrow(`no ${field} in`)
  })

  test('refuses an author the manifest lists without a name', ({ checkout }) => {
    const nameless    = manifest({ ...WHOLE, authors: [{ email: 'a@b.org' }] })
    const { metaUrl } = checkout({ 'pyproject.toml': nameless })
    expect(() => projectFacts(metaUrl)).toThrow('carries no name')
  })

  test('refuses a homepage with no closing slash, which the base path is read from', ({ checkout }) => {
    const { metaUrl } = checkout({
      'pyproject.toml': manifest({ ...WHOLE, urls: { Homepage: HOMEPAGE.slice(0, -1) } })
    })
    expect(() => projectFacts(metaUrl)).toThrow('must end in a slash')
  })
})
