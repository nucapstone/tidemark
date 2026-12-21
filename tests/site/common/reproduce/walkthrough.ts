import { expect } from 'vitest'

import { STARTING } from '../../../../docs/.vitepress/lib/shared/site/constants.ts'
import type { Page } from '../browser/page.ts'

/** Whether a line of the Reproduce title card words crosses the compass rose. */
const crossesRose = (header: Element): boolean => {
  const rose = header.querySelector(':scope > svg')!.getBoundingClientRect()
  const lines = document.createTreeWalker(header.querySelector(':scope > div')!, NodeFilter.SHOW_TEXT)
  const boxes = [] as DOMRect[]
  for (let text = lines.nextNode(); text; text = lines.nextNode()) {
    const range = document.createRange()
    range.selectNodeContents(text)
    boxes.push(...range.getClientRects())
  }
  return boxes.some(
    box => box.left < rose.right && box.right > rose.left && box.top < rose.bottom && box.bottom > rose.top
  )
}

/** Checks the Reproduce walkthrough's width, card edges, buoy centering, and transparent ground. */
export const checkWalkthrough = async (page: Page, width: number) => {
  const walk = await page.locator('[data-visual="walkthrough"]').boundingBox()
  const crossed = await page.locator('[data-visual="walkthrough"] > div > header').evaluate(crossesRose)
  const heading = page.locator('[data-visual="walkthrough"] h1')
  await expect.poll(heading.visible).toBe(true)
  expect(await heading.text()).toBe(STARTING)
  await expect.poll(page.locator('.VPDoc .aside').count).toBe(0)
  expect(crossed, 'the title words stand clear of the rose').toBe(false)
  expect([walk.x, walk.x + walk.width]).toStrictEqual([0, width])

  const cards = page.locator(
    '[data-visual="walkthrough"] > div > header, [data-visual="walkthrough"] > div > ol > li > div'
  )
  const edges = await cards.evaluateAll(boxes =>
    boxes.map(box => {
      const { left, right } = box.getBoundingClientRect()
      return `${left} ${right}`
    })
  )
  expect(edges.length, 'the title card and the step cards').toBe(7)
  expect(new Set(edges).size, 'every card stands between the same two edges').toBe(1)

  const folds = page.locator('[data-visual="walkthrough"] > :not([hidden]) > ol')
  const { buoys, line } = await folds.evaluate(list => ({
    buoys: [...list.querySelectorAll(':scope > li > span > svg')].map(buoy => {
      const { left, width: wide } = buoy.getBoundingClientRect()
      return left + wide / 2
    }),
    line:
      list.getBoundingClientRect().left + CSSNumericValue.parse(getComputedStyle(list, '::before').left).to('px').value
  }))
  expect(
    buoys.every(center => Math.abs(center - line) < 1),
    `each buoy centers on the line at ${line}`
  ).toBe(true)

  await checkGround(page)
}

const checkGround = async (page: Page) => {
  const parts = page.locator('[data-visual="walkthrough"]')
  const ground = async (dark: boolean) => {
    await page.evaluate(on => document.documentElement.classList.toggle('dark', on), dark)
    return new Set(
      await parts.evaluateAll(all =>
        all.flatMap(root =>
          [
            root,
            ...root.querySelectorAll(
              ':scope > div, :scope > div > *, :scope > div > ol > *, :scope > div > ol > * > div'
            )
          ].map(one => getComputedStyle(one).backgroundColor)
        )
      )
    )
  }
  const light = await ground(false)
  expect([light, await ground(true)], 'the walkthrough and its cards lay no ground of their own').toStrictEqual([
    new Set(['rgba(0, 0, 0, 0)']),
    new Set(['rgba(0, 0, 0, 0)'])
  ])
  await page.evaluate(() => document.documentElement.classList.toggle('dark', false))
  await expect.poll(page.locator('main > .vp-doc > div > [data-visual] ~ *').count).toBe(0)
}
