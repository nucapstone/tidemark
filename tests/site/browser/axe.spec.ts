import { AxeBuilder } from '@axe-core/playwright'
import { expect }     from '@playwright/test'

import { READY }                     from '../../../docs/.vitepress/lib/shared/site/constants.ts'
import { built, test }               from '../common/browser/fixtures.ts'
import { ANNOTATION, violationLine } from '../common/browser/violation.ts'

for (const name of built) {
  test(name, async ({ page }, info) => {
    await page.goto(`/${name}`)
    await page.locator(`html[${READY}]`).waitFor({ state: 'attached' })
    await page.evaluate(async () => { await document.fonts.ready })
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
