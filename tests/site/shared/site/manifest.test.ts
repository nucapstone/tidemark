import path from 'node:path'

import { stringify }        from 'smol-toml'
import { describe, expect } from 'vitest'

import { projectFacts } from '../../../../docs/.vitepress/lib/shared/site/manifest.ts'
import { test }         from '../../common/harness/checkout.ts'

const COVERAGE    = { html: { extra_css: 'lib/coverage.css' }, report: { fail_under: 95 } }
const DESCRIPTION = 'Compares satellite altimetry against tide gauges.'
const HOMEPAGE    = 'https://example.org/tidemark/'
const REPOSITORY  = 'https://example.org/nucapstone/tidemark'
const VERSION     = '0.4.0'
const URLS        = { Homepage: HOMEPAGE, Repository: REPOSITORY }
const WHOLE       = { description: DESCRIPTION, urls: URLS, version: VERSION }

const lacking = (field: keyof typeof WHOLE): string =>
  manifest(Object.fromEntries(Object.entries(WHOLE).filter(([key]) => key !== field)))

const manifest = (project: object, coverage: object = COVERAGE): string =>
  stringify({ project, tool: { coverage } })

describe('projectFacts', () => {
  test('reads the description, the homepage, its path and host, the repository, the version, and the coverage out of the manifest',
    ({ checkout }) => {
      const { metaUrl, root } = checkout({ 'pyproject.toml': manifest(WHOLE) })
      expect(projectFacts(metaUrl)).toStrictEqual({
        base        : '/tidemark/',
        description : DESCRIPTION,
        gate        : 95,
        homepage    : HOMEPAGE,
        host        : 'example.org',
        repository  : REPOSITORY,
        sheet       : path.join(root, 'lib/coverage.css'),
        version     : VERSION
      })
    })

  test.for([
    { field: 'project.description',   written: lacking('description') },
    { field: 'project.urls.Homepage', written: lacking('urls')        },
    { field: 'project.urls.Repository', written: manifest({ ...WHOLE, urls: { Homepage: HOMEPAGE } }) },
    { field: 'project.version',       written: lacking('version')     },
    { field: 'tool.coverage.html.extra_css',   written: manifest(WHOLE, { report: COVERAGE.report }) },
    { field: 'tool.coverage.report.fail_under', written: manifest(WHOLE, { html: COVERAGE.html }) }
  ])('names $field when the manifest lacks it', ({ field, written }, { checkout }) => {
    const { metaUrl } = checkout({ 'pyproject.toml': written })
    expect(() => projectFacts(metaUrl)).toThrow(`no ${field} in`)
  })

  test('refuses a homepage with no closing slash, which the base path is read from', ({ checkout }) => {
    const { metaUrl } = checkout({
      'pyproject.toml': manifest({ ...WHOLE, urls: { ...URLS, Homepage: HOMEPAGE.slice(0, -1) } })
    })
    expect(() => projectFacts(metaUrl)).toThrow('must end in a slash')
  })
})
