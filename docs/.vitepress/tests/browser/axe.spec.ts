import { globSync } from 'node:fs'
import path         from 'node:path'

import { AxeBuilder } from '@axe-core/playwright'
import { expect }     from '@playwright/test'

import { docsDir }                   from '../../lib/shared/site/paths.ts'
import { test }                      from '../common/browser/fixtures.ts'
import { ANNOTATION, violationLine } from '../common/browser/violation.ts'

const built = globSync('**/*.html', {
  cwd     : path.join(docsDir(import.meta.url), '.vitepress/dist'),
  exclude : ['assets/**']
})

for (const name of built.toSorted()) {
  test(name, async ({ page }, info) => {
    await page.goto(`/${name}`, { waitUntil: 'networkidle' })
    await expect(page.locator('html.dark'), 'the page shows the scheme of its project')
      .toHaveCount(Number(info.project.name === 'dark'))
    expect(page.frames(), 'axe runs here without its frame testing').toHaveLength(1)
    const { violations } = await new AxeBuilder({ page }).setLegacyMode().analyze()
    for (const rule of violations) {
      info.annotations.push({ description: violationLine(name, info.project.name, rule), type: ANNOTATION })
    }
    expect(violations.map(rule => rule.id)).toEqual([])
  })
}
