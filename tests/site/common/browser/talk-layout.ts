import { expect } from 'vitest'

import { RECORDING } from '../../../../docs/.vitepress/lib/shared/talk/recording/recorded.ts'
import type { Page } from './page.ts'
import { moment, seekKey, slideNumber, TIMELINE } from './talk.ts'

/** The sides of one box on the page. */
type Box = Pick<DOMRect, 'bottom' | 'left' | 'right' | 'top'>

export const OPEN = 'button[aria-label="Open transcript"]'
export const PAGE = '/background/talk'
export const SPEAKER = 'figure .tk-corner .tk-label text'

/**
 * Measures, in the page, the tracks' bars against the parts they belong to and
 * the playhead at `end`.
 */
function barsAgainstParts(drawing: Element, end: number) {
  const marks = [...drawing.querySelectorAll('.tm-talk-voiced, .tm-talk-ahead')].map(node => ({
    hue: [...node.classList].find(each => each.startsWith('tm-talk-hue-'))!,
    node
  }))
  const bars = marks
    .filter(({ node }) => node.matches('.tm-talk-voiced'))
    .flatMap(({ hue, node }) =>
      [...(node.getAttribute('d') ?? '').matchAll(/M([\d.]+)/gu)].map(found => ({ hue, x: Number(found[1]) }))
    )
  const parts = marks
    .filter(({ node }) => node.matches('.tm-talk-ahead'))
    .map(({ hue, node }) => ({
      from: Number(node.getAttribute('x1')) - 1.5,
      hue,
      to: Number(node.getAttribute('x2')) + 1.5
    }))
  const within = (bar: (typeof bars)[number], part: (typeof parts)[number]): boolean =>
    bar.hue === part.hue && bar.x >= part.from && bar.x <= part.to
  return {
    ahead: bars.filter(bar => bar.x > end + 0.1).length,
    bare: parts.filter(part => part.to <= end + 0.1 && !bars.some(bar => within(bar, part))).length,
    stray: bars.filter(bar => !parts.some(part => within(bar, part))).length
  }
}

/**
 * Jumps to a slide and waits for bars over every part before the playhead and
 * none past it.
 */
export async function barsAfterJump(page: Page, slide: number): Promise<void> {
  const at = RECORDING.slides[slide - 1]![0]!
  await slideNumber(page, slide).click()
  await expect.poll(() => page.locator(`${TIMELINE} [role="slider"]`).attribute('aria-valuenow')).toBe(String(at))
  await expect
    .poll(() => page.locator('.tm-talk-lines').evaluate(barsAgainstParts, (at / RECORDING.duration) * 1000), {
      timeout: 20_000
    })
    .toEqual({ ahead: 0, bare: 0, stray: 0 })
}

/** Opens More where the row folds its buttons behind it, below 60rem. */
export async function unfolded(page: Page, width: number): Promise<void> {
  if (width >= 960) return
  await page.locator('.tm-talk-bar-more').click()
  await expect.poll(page.locator(OPEN).visible).toBe(true)
}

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

/** Each beat still ahead stays on the recording's time axis, whatever the size of its slide's button. */
async function beatMarkers(page: Page): Promise<void> {
  const { length, positions } = await page.locator(TIMELINE).evaluate(field => {
    const bounds = field.getBoundingClientRect()
    const centers = [...field.querySelectorAll('.tm-talk-ttick')].map(tick => {
      const box = tick.getBoundingClientRect()
      return box.left + box.width / 2 - bounds.left
    })
    return { length: bounds.width, positions: centers }
  })
  const beats = RECORDING.slides.flatMap(slide => slide.slice(1))
  expect(positions).toHaveLength(beats.length)
  for (const [index, at] of beats.entries()) {
    expect(Math.abs(positions[index]! - (length * at) / RECORDING.duration), `Beat at ${at}s`).toBeLessThan(1)
  }
}

/** Each slide keeps a separate pointer target on the timeline, named by its number. */
export async function chapterTargets(page: Page): Promise<void> {
  const blocks = page.locator('.tm-talk-tblock')
  await expect.poll(blocks.count).toBe(RECORDING.slides.length)
  await beatMarkers(page)
  const targets = await blocks.evaluateAll(buttons =>
    buttons.map(button => {
      const { bottom, height, left, right, top, width } = button.getBoundingClientRect()
      return { bottom, height, left, name: button.getAttribute('aria-label'), right, top, width }
    })
  )
  for (const [index, target] of targets.entries()) {
    expect(target.name).toMatch(new RegExp(`^Slide ${String(index + 1).padStart(2, '0')}:`, 'u'))
    expect(Math.min(target.width, target.height)).toBeGreaterThanOrEqual(24)
    expect(targets.slice(index + 1).filter(other => meets(target, other))).toEqual([])
  }
}

/** The playhead meets the second beat of slide 03 on the time axis and its speaker's track. */
export async function trackBeat(page: Page, width: number): Promise<void> {
  const at = RECORDING.slides[2]![1]!
  const slider = page.locator(`${TIMELINE} [role="slider"]`)
  await slider.focus()
  await seekKey(page, 'BracketRight', RECORDING.slides[1]![0]!)
  await seekKey(page, 'BracketRight', RECORDING.slides[2]![0]!)
  await seekKey(page, 'Digit2', at)
  await expect.poll(() => slider.attribute('aria-valuenow')).toBe(String(at))
  await expect.poll(() => buttonName(page, `${TIMELINE} [aria-current]`)).toMatch(/^Slide 03:/u)
  await expect.poll(page.locator('.tm-talk-beatno').text).toMatch(/^BEAT 02 /u)
  const numbers = RECORDING.slides.map((_, index) => String(index + 1).padStart(2, '0'))
  await expect
    .poll(() =>
      page
        .locator('.tm-talk-index-step')
        .evaluateAll(nodes =>
          nodes.filter(node => node.checkVisibility({ visibilityProperty: true })).map(node => node.textContent?.trim())
        )
    )
    .toEqual(width >= 768 ? numbers : numbers.filter((_, index) => index % 3 === 0))
  await expect
    .poll(() =>
      page.locator(TIMELINE).evaluate((field, fraction) => {
        const bounds = field.getBoundingClientRect()
        const head = field.querySelector('[role="slider"]')!.getBoundingClientRect()
        const face = field.querySelector('.tm-talk-medallion')!.getBoundingClientRect()
        const lane = field.querySelector('[aria-current]')!.getBoundingClientRect()
        return {
          onLane: Math.abs(face.top + face.height / 2 - lane.top - lane.height / 2) < 1,
          onTime: Math.abs(head.left + head.width / 2 - bounds.left - bounds.width * fraction) < 1
        }
      }, at / RECORDING.duration)
    )
    .toEqual({ onLane: true, onTime: true })
}

/** From 80rem the words stand beside the slide, and the one row runs under both. */
export async function wideStage(page: Page): Promise<void> {
  const stage = await page.locator('.tm-talk-stage').boundingBox()
  const words = await page.locator('.tm-talk-words').boundingBox()
  const row = await page.locator('.tm-talk-bar').boundingBox()
  expect(stage.x + stage.width).toBeLessThanOrEqual(words.x)
  expect(row.y).toBeGreaterThanOrEqual(stage.y + stage.height)
  expect(row.x + row.width).toBeGreaterThanOrEqual(words.x + words.width - 1)
}

/**
 * Plays on into a caption longer than the room beside the slide, which scrolls
 * in its own box to the words being said and leaves the row where it stands.
 */
export async function longCaption(page: Page, at: number): Promise<void> {
  await page.evaluate(async () => {
    await document.fonts.ready
  })
  const row = await page.locator('.tm-talk-bar').boundingBox()
  await page.locator('audio').evaluate((player, time) => Object.assign(player, { currentTime: time }).currentTime, at)
  await expect
    .poll(() =>
      page.locator('.tm-talk-caption').evaluate(box => {
        const said = [...box.querySelectorAll('.tm-talk-heard')].at(-1)!.getBoundingClientRect()
        const room = box.getBoundingClientRect()
        return { scrolled: box.scrollTop > 0, seen: said.bottom <= room.bottom + 1 && said.bottom > room.top }
      })
    )
    .toEqual({ scrolled: true, seen: true })
  const slide = await page.locator('.tm-talk-slide').boundingBox()
  const words = await page.locator('.tm-talk-words').boundingBox()
  expect(words.height).toBeCloseTo(slide.height, 0)
  expect(await page.locator('.tm-talk-bar').boundingBox()).toEqual(row)
}

/** A caption change during a drag must leave the original time axis in place. */
export async function dragToClosing(page: Page): Promise<void> {
  const field = page.locator(TIMELINE)
  await page.evaluate(async () => {
    await document.fonts.ready
  })
  await field.scroll()
  const box = await field.boundingBox()
  const x = box.x + (box.width * 571) / RECORDING.duration
  const y = box.y + box.height / 2
  const release = await page.drag({ x: box.x + 1, y }, { x, y })
  await expect.poll(() => page.locator('.tm-talk-tblock', 12).attribute('aria-current')).toBe('true')
  expect(await field.boundingBox()).toEqual(box)
  await release()
  await expect.poll(() => moment(page)).toBeCloseTo(571, 0)
  const head = await page.locator(`${TIMELINE} [role="slider"]`).boundingBox()
  expect(Math.abs(head.x + head.width / 2 - x)).toBeLessThan(1)
}

/** Pause at the original pointer position after the datum callouts appear. */
export async function pauseAcrossBeat(page: Page): Promise<void> {
  const play = page.locator('.tm-talk-play')
  await expect.poll(page.locator('.tm-talk-beatno').text).toBe('BEAT 02 / 05')
  const pointer = await play.center()
  await page.command('Input.dispatchMouseEvent', { ...pointer, type: 'mouseMoved' })
  const before = await play.boundingBox()
  await page.clickAt(pointer)
  await expect.poll(page.locator('.tm-talk-beatno').text).toBe('BEAT 03 / 05')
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
    const marks = 'button, input, [role="button"], .tm-talk-time, .tm-talk-mono, .tm-talk-linked-tag, .tm-talk-caption'
    const shown = [...talk.querySelectorAll(marks)].filter(
      node =>
        node.checkVisibility({ visibilityProperty: true }) &&
        !node.closest('.tm-talk-frame') &&
        !node.matches('.tm-talk-sr')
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
