import { describe, expect } from 'vitest'

import { projectFacts } from '../../lib/shared/manifest.ts'
import { test }         from '../common/checkout.ts'

const MANIFEST = [
  '[project]',
  'description = "Compares satellite altimetry against tide gauges."',
  '',
  '[project.urls]',
  'Homepage = "https://example.org/tidemark/"',
  ''
].join('\n')

describe('projectFacts', () => {
  test('reads the description and the homepage out of pyproject.toml', ({ checkout }) => {
    const { metaUrl } = checkout({ 'pyproject.toml': MANIFEST })
    expect(projectFacts(metaUrl)).toStrictEqual({
      description : 'Compares satellite altimetry against tide gauges.',
      homepage    : 'https://example.org/tidemark/'
    })
  })

  test.for([
    { field: 'project.description',   manifest: MANIFEST.replace(/^description.*$/mu, '') },
    { field: 'project.urls.Homepage', manifest: MANIFEST.replace(/^Homepage.*$/mu, '')    },
    { field: 'project.description',   manifest: ''                                        }
  ])('names $field when the manifest lacks it', ({ field, manifest }, { checkout }) => {
    const { metaUrl } = checkout({ 'pyproject.toml': manifest })
    expect(() => projectFacts(metaUrl)).toThrow(`no ${field} in`)
  })

  test('refuses a homepage with no closing slash, which the base path is read from', ({ checkout }) => {
    const { metaUrl } = checkout({ 'pyproject.toml': MANIFEST.replace('/tidemark/"', '/tidemark"') })
    expect(() => projectFacts(metaUrl)).toThrow('must end in a slash')
  })
})
