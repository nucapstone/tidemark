import { expect } from 'vitest'

import { RECORDING } from '../../../../docs/.vitepress/lib/shared/talk/recorded.ts'
import type { Locator, Page } from './page.ts'
import { moment, timelineScope, played, seekKey } from './talk.ts'

/** The sides of one box on the page. */
type Box = Pick<DOMRect, 'bottom' | 'left' | 'right' | 'top'>

export const OPEN = 'button[aria-label="Open transcript"]'
export const PAGE = '/background/talk'

/** Whether two boxes overlap by more than half a pixel each way. */
function meets(a: Box, b: Box): boolean {
  return (
    Math.min(a.right, b.right) - Math.max(a.left, b.left) > 0.5 &&
    Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 0.5
  )
}

async function accessibleNodes(page: Page, selector: string) {
  const { root } = await page.command<{ root: { nodeId: number } }>('DOM.getDocument')
  const { nodeId } = await page.command<{ nodeId: number }>('DOM.querySelector', {
    nodeId: root.nodeId,
    selector
  })
  const { nodes } = await page.command<{
    nodes: { role: { value: string }; name?: { value: string }; ignored: boolean }[]
  }>('Accessibility.queryAXTree', { nodeId })
  return nodes.filter(node => !node.ignored)
}

export async function buttonName(page: Page, selector: string) {
  const nodes = await accessibleNodes(page, selector)
  return nodes.find(node => node.role.value === 'button')?.name?.value
}

export async function narration(page: Page) {
  const exposed = await accessibleNodes(page, '.tm-talk-voice')
  expect(exposed.filter(node => node.role.value === 'image')).toHaveLength(0)
  const lines = await page.locator('.tm-talk-voice .tm-talk-line').count()
  expect(lines).toBeGreaterThan(0)
  expect(
    exposed.filter(node => node.role.value === 'button' && /^Seek to \d+:\d\d$/u.test(node.name?.value ?? ''))
  ).toHaveLength(lines)
}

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
  await expect.poll(blocks.count).toBe(RECORDING.slides.length)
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
export async function railBeat(page: Page, width: number): Promise<void> {
  const at = RECORDING.slides[2]![1]!
  const scope = timelineScope(width)
  const rail = page.locator(scope)
  const slider = page.locator(`${scope} [role="slider"]`)
  const portrait = page.locator(`${scope} [role="slider"] img`)
  await expect.poll(() => portrait.css('width')).toBe('24px')
  await expect.poll(() => portrait.css('height')).toBe('24px')
  await slider.focus()
  await seekKey(page, 'BracketRight', RECORDING.slides[1]![0]!)
  await seekKey(page, 'BracketRight', RECORDING.slides[2]![0]!)
  await seekKey(page, 'Digit2', at)
  await expect.poll(() => slider.attribute('aria-valuenow')).toBe(String(at))
  await expect.poll(() => buttonName(page, `${scope} [aria-current]`)).toMatch(/^Slide 03:/u)
  await expect.poll(page.locator('.tm-talk-counter').text).toContain('PLATE 03 / 13')
  const visibleText = (selector: string) =>
    page
      .locator(selector)
      .evaluateAll(nodes =>
        nodes.filter(node => node.checkVisibility({ visibilityProperty: true })).map(node => node.textContent?.trim())
      )
  const verticalRail = (await slider.attribute('aria-orientation')) === 'vertical'
  const numbers = RECORDING.slides.map((_, index) => String(index + 1).padStart(2, '0'))
  await expect
    .poll(() => visibleText('.tm-talk-index-step'))
    .toEqual(verticalRail ? numbers : numbers.filter((_, index) => index % 3 === 0))
  await expect.poll(() => visibleText('.tm-talk-mark')).toEqual(['0:00', '2:30', '5:00', '7:30', '9:59'])
  await expect.poll(page.locator(`${scope} :is(.tm-talk-ttick-on, .tm-talk-vtick-on)`).visible).toBe(true)
  await railGeometry(rail, at)
}

/** The desktop staff leaves the full plate width available beside it. */
export async function wideStage(page: Page): Promise<void> {
  await expect.poll(page.locator('.VPDoc .aside').count).toBe(0)
  await expect.poll(page.locator('.tm-talk-tape').visible).toBe(false)
  const rail = await page.locator('.tm-talk-rail').boundingBox()
  const stage = await page.locator('.tm-talk-stage').boundingBox()
  expect(rail.x + rail.width).toBeLessThanOrEqual(stage.x)
  expect(rail.y).toBeLessThan(stage.y + stage.height)
  const field = await page.locator('.tm-talk-vfield').boundingBox()
  expect(stage.width).toBeGreaterThan(field.width * 5)
  expect(stage.width).toBeGreaterThanOrEqual(
    Math.min(916, (await page.locator('.tm-talk-instrument').boundingBox()).width - rail.width - 26)
  )
  await expect.poll(page.locator('.tm-talk-meridian').count).toBe(3)
  await expect.poll(page.locator('.tm-talk-handoff').count).toBe(10)
}

/** A caption change during a drag must leave the original time axis in place. */
export async function dragToClosing(page: Page): Promise<void> {
  const field = page.locator('.tm-talk-vfield')
  await page.evaluate(async () => {
    await document.fonts.ready
  })
  await field.scroll()
  const box = await field.boundingBox()
  const x = box.x + box.width / 2
  const y = box.y + (box.height * 571) / RECORDING.duration
  const release = await page.drag({ x, y: box.y + 1 }, { x, y })
  await expect.poll(page.locator('.tm-talk-counter').text).toContain('PLATE 13')
  expect(await field.boundingBox()).toEqual(box)
  await release()
  await expect.poll(() => moment(page)).toBeCloseTo(571, 0)
  const head = await page.locator('.tm-talk-vfield [role="slider"]').boundingBox()
  expect(Math.abs(head.y + head.height / 2 - y)).toBeLessThan(1)
}

/** Pause at the original pointer position after the datum callouts appear. */
export async function pauseAcrossBeat(page: Page): Promise<void> {
  const play = page.locator('.tm-talk-play')
  await expect.poll(page.locator('.tm-talk-stage-head .tm-talk-mono').text).toBe('BEAT 02 / 05')
  const pointer = await play.center()
  await page.command('Input.dispatchMouseEvent', { ...pointer, type: 'mouseMoved' })
  const before = await play.boundingBox()
  await played(page)
  await expect.poll(page.locator('.tm-talk-stage-head .tm-talk-mono').text).toBe('BEAT 03 / 05')
  expect(await play.boundingBox()).toEqual(before)
  await page.clickAt(pointer)
  await expect.poll(() => play.attribute('aria-pressed')).toBe('false')
}

/**
 * Names each pair of shown controls and readouts whose boxes intersect, and each
 * one that reaches past a side of the talk.
 */
export async function collisions(page: Page): Promise<string[]> {
  const { controls, sides } = await page.locator('.tm-talk').evaluate(talk => {
    const marks =
      'button, input, [role="button"], .tm-talk-mark, .tm-talk-time, .tm-talk-mono, .tm-talk-counter, ' +
      '.tm-talk-linked-tag, .tm-talk-caption'
    const shown = [...talk.querySelectorAll(marks)].filter(
      node => node.checkVisibility() && !node.closest('.tm-talk-frame') && !node.matches('.tm-talk-sr')
    )
    return {
      controls: shown.map(node => ({
        box: node.getBoundingClientRect().toJSON() as Box,
        holds: shown.flatMap((other, index) => (node.contains(other) ? [index] : [])),
        name: node.getAttribute('aria-label') ?? node.textContent?.trim().slice(0, 24),
        rects: [...node.getClientRects()].map(rect => rect.toJSON() as Box)
      })),
      sides: talk.getBoundingClientRect().toJSON() as Box
    }
  })
  return [
    ...controls.flatMap((a, index) =>
      controls
        .filter(
          (b, other) =>
            other > index &&
            !a.holds.includes(other) &&
            !b.holds.includes(index) &&
            a.rects.some(p => b.rects.some(q => meets(p, q)))
        )
        .map(b => `${a.name} meets ${b.name}`)
    ),
    ...controls
      .filter(({ box }) => box.left < sides.left - 0.5 || box.right > sides.right + 0.5)
      .map(({ name }) => `${name} leaves the talk`)
  ]
}
