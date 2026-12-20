import axe from 'axe-core'

import { built, opened, test } from '../common/browser/fixtures.ts'
import { violationLine } from '../common/browser/violation.ts'

for (const name of built) {
  test.concurrent(name, async ({ expect, page, scheme, task }) => {
    await opened(page, `/${name}`, 1280, { height: 720 })
    expect(await page.locator('html.dark').count(), 'the page shows the project scheme').toBe(Number(scheme === 'dark'))
    expect(await page.evaluate(() => window.frames.length), 'axe runs without frame testing').toBe(0)
    await page.script(axe.source)
    const violations = await page.script<axe.Result[]>('axe.run(document, { iframes: false }).then(r => r.violations)')
    task.meta.violations = violations.map(rule => violationLine(name, scheme, rule))
    expect(violations.map(rule => rule.id)).toEqual([])
  })
}
