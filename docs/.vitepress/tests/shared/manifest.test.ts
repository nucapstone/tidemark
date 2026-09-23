import { stringify }        from 'smol-toml'
import { describe, expect } from 'vitest'

import { projectFacts } from '../../lib/shared/manifest.ts'
import { test }         from '../common/checkout.ts'

const DESCRIPTION = 'Compares satellite altimetry against tide gauges.'
const HOMEPAGE    = 'https://example.org/tidemark/'

const manifest = (project: object): string => stringify({ project })

describe('projectFacts', () => {
  test('reads the description, the homepage, and the base path out of pyproject.toml', ({ checkout }) => {
    const { metaUrl } = checkout({
      'pyproject.toml': manifest({ description: DESCRIPTION, urls: { Homepage: HOMEPAGE } })
    })
    expect(projectFacts(metaUrl)).toStrictEqual({
      base        : '/tidemark/',
      description : DESCRIPTION,
      homepage    : HOMEPAGE
    })
  })

  test.for([
    { field: 'project.description',   written: manifest({ urls: { Homepage: HOMEPAGE } }) },
    { field: 'project.urls.Homepage', written: manifest({ description: DESCRIPTION })     },
    { field: 'project.description',   written: ''                                         }
  ])('names $field when the manifest lacks it', ({ field, written }, { checkout }) => {
    const { metaUrl } = checkout({ 'pyproject.toml': written })
    expect(() => projectFacts(metaUrl)).toThrow(`no ${field} in`)
  })

  test('refuses a homepage with no closing slash, which the base path is read from', ({ checkout }) => {
    const { metaUrl } = checkout({
      'pyproject.toml': manifest({ description: DESCRIPTION, urls: { Homepage: HOMEPAGE.slice(0, -1) } })
    })
    expect(() => projectFacts(metaUrl)).toThrow('must end in a slash')
  })
})
