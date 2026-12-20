import { type Locator, type Page, expect } from '@playwright/test'

import { RECORDING } from '../../../../docs/.vitepress/lib/shared/talk/recorded.ts'
import { heldIn } from '../../../../docs/.vitepress/lib/shared/talk/recording.ts'
import { played, seekKey } from './talk.ts'

/** Each beat stays on the recording's time axis, regardless of the size of its button. */
async function beatMarkers(blocks: Locator): Promise<void> {
  const { length, positions } = await blocks.evaluateAll(buttons => {
    const field = buttons[0]!.parentElement!
    const vertical = field.classList.contains('tm-talk-vfield')
    const axis = vertical ? 'top' : 'left'
    const size = vertical ? 'height' : 'width'
    const bounds = field.getBoundingClientRect()
    const centers = buttons.flatMap(button =>
      [...button.querySelectorAll('.tm-talk-ttick, .tm-talk-vtick')].map(tick => {
        const box = tick.getBoundingClientRect()
        return box[axis] + box[size] / 2 - bounds[axis]
      })
    )
    return { length: bounds[size], positions: centers }
  })
  const beats = RECORDING.slides.flatMap(slide => slide.slice(1))
  expect(positions).toHaveLength(beats.length)
  for (const [index, at] of beats.entries()) {
    expect(Math.abs(positions[index]! - (length * at) / RECORDING.duration), `Beat at ${at}s`).toBeLessThan(1)
  }
}

/** Each slide number stays visible in a separate pointer target on either timeline. */
export async function chapterTargets(blocks: Locator): Promise<void> {
  await expect(blocks).toHaveCount(RECORDING.slides.length)
  await beatMarkers(blocks)
  const targets = await blocks.evaluateAll(buttons =>
    buttons.map(button => {
      const { bottom, height, left, right, top, width } = button.getBoundingClientRect()
      return { bottom, height, left, name: button.getAttribute('aria-label'), right, top, width }
    })
  )
  for (const [index, target] of targets.entries()) {
    expect(target.name).toMatch(new RegExp(`^Slide ${String(index + 1).padStart(2, '0')}:`, 'u'))
    expect(Math.min(target.width, target.height)).toBeGreaterThanOrEqual(24)
    const overlaps = targets
      .slice(index + 1)
      .filter(
        other =>
          target.left < other.right &&
          target.right > other.left &&
          target.top < other.bottom &&
          target.bottom > other.top
      )
    expect(overlaps).toEqual([])
  }
}

async function railGeometry(rail: Locator, at: number): Promise<void> {
  await expect
    .poll(() =>
      rail.evaluate((field, fraction) => {
        const vertical = field.classList.contains('tm-talk-vfield')
        const start = vertical ? 'top' : 'left'
        const size = vertical ? 'height' : 'width'
        const bounds = field.getBoundingClientRect()
        const head = field.querySelector('[role="slider"]')!.getBoundingClientRect()
        const tick = field.querySelector('.tm-talk-ttick-on, .tm-talk-vtick-on')!.getBoundingClientRect()
        const portrait = field.querySelector('img')!.getBoundingClientRect()
        const marks = field.querySelector('[aria-current] > span')!.getBoundingClientRect()
        const ticks = [...field.querySelectorAll('.tm-talk-ttick')]
        const labels = [...field.nextElementSibling!.querySelectorAll('button')].map(button => ({
          label: button.querySelector('span')!.getBoundingClientRect(),
          target: button.getBoundingClientRect()
        }))
        const center = head[start] + head[size] / 2
        return {
          aligned: Math.abs(tick[start] + tick[size] / 2 - center) < 1,
          clear: labels.every(({ label }) =>
            vertical
              ? label.left >= Math.max(head.right, tick.right, portrait.right)
              : label.top >= Math.max(head.bottom, tick.bottom, portrait.bottom)
          ),
          inside: labels.every(
            ({ label, target }) =>
              label.width > 0 &&
              label.left >= target.left &&
              label.right <= target.right &&
              label.top >= target.top &&
              label.bottom <= target.bottom &&
              Math.min(target.width, target.height) >= 24
          ),
          visible: vertical
            ? Math.abs(portrait.left + portrait.width / 2 - marks.left - marks.width / 2) < 1
            : Math.abs(portrait.left + portrait.width / 2 - center) < 1 &&
              ticks.every(mark => mark.getBoundingClientRect().top > portrait.bottom),
          onTime: Math.abs(center - bounds[start] - bounds[size] * fraction) < 1
        }
      }, at / RECORDING.duration)
    )
    .toEqual({ aligned: true, clear: true, inside: true, onTime: true, visible: true })
}

/** The active tick meets the playhead at the second beat of slide 03, clear of its number. */
export async function railBeat(page: Page): Promise<void> {
  const at = RECORDING.slides[2]![1]!
  const rail = page.locator('.tm-talk-tfield:visible, .tm-talk-vfield:visible')
  const slider = rail.getByRole('slider')
  await expect(slider.locator('img')).toHaveCSS('width', '24px')
  await expect(slider.locator('img')).toHaveCSS('height', '24px')
  await slider.focus()
  await seekKey(page, ']', RECORDING.slides[1]![0]!)
  await seekKey(page, ']', RECORDING.slides[2]![0]!)
  await seekKey(page, '2', at)
  await expect(slider).toHaveAttribute('aria-valuenow', String(at))
  await expect(rail.locator('[aria-current]')).toHaveAccessibleName(/^Slide 03:/u)
  await expect(page.locator('.tm-talk-counter')).toContainText('PLATE 03 / 13')
  const indices = page.locator('.tm-talk-index-step:visible')
  const verticalRail = (await slider.getAttribute('aria-orientation')) === 'vertical'
  const numbers = RECORDING.slides.map((_, index) => String(index + 1).padStart(2, '0'))
  await expect(indices).toHaveText(verticalRail ? numbers : numbers.filter((_, index) => index % 3 === 0))
  await expect(page.locator('.tm-talk-mark:visible')).toHaveText(['0:00', '2:30', '5:00', '7:30', '9:59'])
  await expect(rail.locator('.tm-talk-ttick-on, .tm-talk-vtick-on')).toBeVisible()
  await railGeometry(rail, at)
}

/** The desktop staff leaves the full plate width available beside it. */
export async function wideStage(page: Page): Promise<void> {
  await expect(page.locator('.VPDoc .aside')).toHaveCount(0)
  await expect(page.locator('.tm-talk-tape')).toBeHidden()
  const rail = (await page.locator('.tm-talk-rail').boundingBox())!
  const stage = (await page.locator('.tm-talk-stage').boundingBox())!
  expect(rail.x + rail.width).toBeLessThanOrEqual(stage.x)
  expect(rail.y).toBeLessThan(stage.y + stage.height)
  const field = (await page.locator('.tm-talk-vfield').boundingBox())!
  expect(stage.width).toBeGreaterThan(field.width * 5)
  expect(stage.width).toBeGreaterThanOrEqual(
    Math.min(916, (await page.locator('.tm-talk-instrument').boundingBox())!.width - rail.width - 26)
  )
  await expect(page.locator('.tm-talk-meridian')).toHaveCount(3)
  await expect(page.locator('.tm-talk-handoff')).toHaveCount(10)
}

/** A caption change during a drag must leave the original time axis in place. */
export async function dragToClosing(page: Page): Promise<void> {
  const field = page.locator('.tm-talk-vfield')
  await page.evaluate(async () => {
    await document.fonts.ready
  })
  await field.scrollIntoViewIfNeeded()
  const box = (await field.boundingBox())!
  const x = box.x + box.width / 2
  const y = box.y + (box.height * 571) / RECORDING.duration
  await page.mouse.move(x, box.y + 1)
  await page.mouse.down()
  await page.mouse.move(x, y, { steps: 8 })
  await expect(page.locator('.tm-talk-counter')).toContainText('PLATE 13')
  expect(await field.boundingBox()).toEqual(box)
  await page.mouse.up()
  await expect.poll(() => heldIn(new URL(page.url()).hash)).toBeCloseTo(571, 0)
  const head = (await field.getByRole('slider').boundingBox())!
  expect(Math.abs(head.y + head.height / 2 - y)).toBeLessThan(1)
}

/** Pause at the original pointer position after the datum callouts appear. */
export async function pauseAcrossBeat(page: Page): Promise<void> {
  const play = page.locator('.tm-talk-play')
  await expect(page.locator('.tm-talk-stage-head .tm-talk-mono')).toHaveText('BEAT 02 / 05')
  await play.hover()
  const before = await play.boundingBox()
  await played(page)
  await expect(page.locator('.tm-talk-stage-head .tm-talk-mono')).toHaveText('BEAT 03 / 05')
  expect(await play.boundingBox()).toEqual(before)
  await page.mouse.down()
  await page.mouse.up()
  await expect(play).toHaveAttribute('aria-pressed', 'false')
}
