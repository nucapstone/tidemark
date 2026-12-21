import { audit, built, opened, test } from '../common/browser/fixtures.ts'
import { violationLine } from '../common/browser/violation.ts'

for (const name of built) {
  test.concurrent(name, async ({ expect, page, scheme, task }) => {
    await opened(page, `/${name}`, 1280, { height: 720 })
    expect(await page.locator('html.dark').count(), 'the page shows the project scheme').toBe(Number(scheme === 'dark'))
    const violations = await audit(page)
    task.meta.violations = violations.map(rule => violationLine(name, scheme, rule))
    expect(violations.map(rule => rule.id)).toEqual([])
  })
}
