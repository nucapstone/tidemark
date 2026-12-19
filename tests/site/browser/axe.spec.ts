import { AxeBuilder } from '@axe-core/playwright'
import { expect }     from '@playwright/test'

import { READY }                     from '../../../docs/.vitepress/lib/shared/site/constants.ts'
import { built, test }               from '../common/browser/fixtures.ts'
import { ANNOTATION, violationLine } from '../common/browser/violation.ts'

for (const name of built) {
  test(name, async ({ tab }, info) => {
    await tab.goto(`/${name}`)
    await tab.locator(`html[${READY}]`).waitFor({ state: 'attached' })
    await tab.evaluate(async () => { await document.fonts.ready })
    await expect(tab.locator('html.dark'), 'the page shows the scheme of its project')
      .toHaveCount(Number(info.project.name === 'dark'))
    expect(tab.frames(), 'axe runs here without its frame testing').toHaveLength(1)
    const { violations } = await new AxeBuilder({ page: tab }).setLegacyMode().analyze()
    for (const rule of violations) {
      info.annotations.push({ description: violationLine(name, info.project.name, rule), type: ANNOTATION })
    }
    expect(violations.map(rule => rule.id)).toEqual([])
  })
}
