import { describe, expect } from 'vitest'

import { opened, test } from '../common/browser/fixtures.ts'
import type { Page } from '../common/browser/page.ts'
import { OPEN, PAGE, unfolded } from '../common/browser/talk-layout.ts'
import { slideNumber } from '../common/browser/talk.ts'

// Scoped to the sheet, since the row's own button takes the same name while the sheet is open.
const CLOSE = 'section[aria-label="Transcript"] button[aria-label="Close transcript"]'
const TOOLS = '.tm-talk-tools button'

/**
 * Measures, in the page, where a fact card's open sentence stands against its
 * fact and the words' column.
 */
function sentencePlace(card: Element) {
  const column = card.closest('.tm-talk-words')!.getBoundingClientRect()
  const fact = card.querySelector('.tm-talk-fact')!.getBoundingClientRect()
  const pop = card.querySelector('.tm-talk-pop')!
  const sheet = pop.querySelector('.tm-talk-popsheet')!.getBoundingClientRect()
  const play = pop.querySelector('.tm-talk-popplay')!.getBoundingClientRect()
  const open = pop.getBoundingClientRect()
  return {
    clear: open.top >= fact.bottom - 0.5 || open.bottom <= fact.top + 0.5,
    inside: [open, sheet].every(
      box =>
        box.top >= column.top - 0.5 &&
        box.bottom <= column.bottom + 0.5 &&
        box.left >= column.left - 0.5 &&
        box.right <= column.right + 0.5
    ),
    shown: getComputedStyle(pop).visibility,
    whole: play.top >= sheet.top && play.bottom <= sheet.bottom
  }
}

async function opensInColumn(page: Page, index: number): Promise<void> {
  await page.locator('.tm-talk-fact', index).focus()
  await expect
    .poll(() => page.locator('.tm-talk-card', index).evaluate(sentencePlace))
    .toEqual({ clear: true, inside: true, shown: 'visible', whole: true })
}

describe('the row’s buttons', () => {
  test.for([390, 768])('fold behind More at %i px', async (width, { page }) => {
    await opened(page, PAGE, width)
    const more = page.locator('.tm-talk-bar-more')
    const trigger = page.locator(OPEN)
    await expect.poll(more.visible).toBe(true)
    await expect.poll(page.locator(`.tm-talk-bar ${TOOLS}`).count).toBe(0)
    await expect.poll(trigger.visible).toBe(false)
    await unfolded(page, width)
    await expect.poll(() => more.attribute('aria-expanded')).toBe('true')
    await expect.poll(page.locator(`.tm-talk-more ${TOOLS}`).count).toBe(3)
    await expect.poll(page.locator('button[aria-label="Mute audio"]').visible).toBe(true)

    await trigger.click()
    await page.locator(CLOSE).click()
    await expect.poll(trigger.focused).toBe(true)
    await expect.poll(page.locator('.tm-talk-sheet').visible).toBe(false)

    // The closing sheet can leave More under the site’s fixed bar, where a press would miss it.
    await more.evaluate(node => {
      node.scrollIntoView({ behavior: 'instant', block: 'center' })
    })
    await more.click()
    await expect.poll(trigger.visible).toBe(false)
    await page.press('KeyT')
    await expect.poll(page.locator(CLOSE).visible).toBe(true)
    await page.press('KeyT')
    await expect.poll(more.focused).toBe(true)
  })

  test('stay in the row from 60rem', async ({ page }) => {
    await opened(page, PAGE, 1440)
    await expect.poll(page.locator(`.tm-talk-bar ${TOOLS}`).count).toBe(3)
    await expect.poll(page.locator(OPEN).visible).toBe(true)
  })
})

describe('a fact card', () => {
  test.for([1280, 1440])('opens its sentence inside the words’ column at %i px', async (width, { page }) => {
    await opened(page, PAGE, width, { height: 860 })
    await slideNumber(page, 4).click()
    await page.press('Digit2')
    const facts = page.locator('.tm-talk-fact')
    await expect.poll(facts.count).toBe(2)
    await opensInColumn(page, 0)
    await opensInColumn(page, 1)
  })

  test('lights its phrase and draws its leader solid under the pointer and on focus', async ({ page }) => {
    await opened(page, PAGE, 1440)
    // Slide 4's third beat, where both facts name a row on the slide.
    await slideNumber(page, 4).click()
    await page.press('Digit3')
    const card = page.locator('.tm-talk-fact')
    const leader = page.locator('.tm-talk-leader path')
    const lit = page.locator('.tm-talk-caption .tm-talk-highlight')
    const dashes = () => leader.css('stroke-dasharray')
    await expect.poll(leader.count).toBe(2)
    await expect.poll(lit.count).toBe(0)
    await expect.poll(dashes).not.toBe('none')

    await card.hover()
    await expect.poll(lit.text).toBe('U.S. East Coast')
    await expect.poll(dashes).toBe('none')
    await page.command('Input.dispatchMouseEvent', { type: 'mouseMoved', x: 0, y: 0 })
    await expect.poll(lit.count).toBe(0)
    await expect.poll(dashes).not.toBe('none')

    await card.focus()
    await expect.poll(lit.text).toBe('U.S. East Coast')
    await expect.poll(dashes).toBe('none')
    await card.evaluate(node => {
      node.blur()
    })
    await expect.poll(lit.count).toBe(0)
    await expect.poll(dashes).not.toBe('none')
  })
})

describe('the talk’s width', () => {
  test.for([1440, 768, 390])('never scrolls the page sideways at %i px', async (width, { page }) => {
    const overflow = () => page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)
    await opened(page, PAGE, width)
    await expect.poll(page.locator('.tm-talk-fact').count).toBeGreaterThan(0)
    expect(await overflow()).toBeLessThanOrEqual(0)
    await unfolded(page, width)
    await page.locator(OPEN).click()
    await expect.poll(page.locator(CLOSE).visible).toBe(true)
    expect(await overflow()).toBeLessThanOrEqual(0)
  })
})
