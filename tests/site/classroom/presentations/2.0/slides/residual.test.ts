// @vitest-environment happy-dom
import { describe, expect, onTestFinished } from 'vitest'

import { RECORDING, SAID } from '../../../../../../docs/classroom/presentations/2.0/slides/residual-said.ts'
import { RESIDUAL } from '../../../../../../docs/classroom/presentations/2.0/slides/residual.ts'
import { Scene } from '../../../../../../docs/classroom/presentations/beats/scene.ts'
import { staging, test } from '../../../../common/presentations/stage.ts'

/**
 * How long `beat` has stood at `seconds` on the recording's clock.
 */
const elapsed = (seconds: number, beat: number): number => Math.max(0, seconds - RECORDING.starts[beat]!)

/**
 * The slide drawn on its recording's clock at `at` seconds.
 */
function seeked(at: number): SVGSVGElement {
  staging()
  const host = document.createElement('div')
  document.body.append(host)
  const scene = new Scene(host, RESIDUAL, { elapsed })
  onTestFinished(() => {
    scene.dispose()
    host.remove()
  })
  const beat = RECORDING.starts.findLastIndex(start => at >= start)
  scene.go(beat, true, at * 1000)
  return scene.svg
}

/**
 * How many of the pass's cross-track lines show at `at` seconds.
 */
function lit(at: number): number {
  const samples = seeked(at).querySelectorAll('[data-map] :is(.tk-rs-s0, .tk-rs-s1, .tk-rs-s2)')
  const lines = new Set([...samples].map(path => path.parentElement!))
  return [...lines].filter(line => line.getAttribute('opacity') === '1').length
}

/**
 * How strongly the gauge's name shows at `at` seconds, its own group's strength
 * by that of the lens's labels.
 */
function named(at: number): number {
  const word = [...seeked(at).querySelectorAll('text')].find(text => text.textContent === 'BAR')!
  const name = word.parentElement!
  return Number(name.getAttribute('opacity')) * Number(name.parentElement!.getAttribute('opacity'))
}

/**
 * How far `part` stands above its own place, from its `translate`.
 */
const lifted = (part: Element): number => -Number(/ (-?[\d.]+)\)/u.exec(part.getAttribute('transform')!)![1])

describe('slide 7 beside the talk’s video', () => {
  test('opens on the lines the camera carries in, then sweeps at a steady pace', () => {
    const [opening, early, late] = [lit(0), lit(2.2), lit(2.6)]
    expect(opening).toBe(30)
    expect(late - early).toBeGreaterThanOrEqual(19)
    expect(late - early).toBeLessThanOrEqual(21)
    expect(lit(3.1)).toBe(85)
  })

  test('names the gauge once the camera has landed', () => {
    expect(named(SAID.thousands + 0.75)).toBe(0)
    expect(named(SAID.thousands + 1.3)).toBe(1)
  })

  test('brings the lens’s labels back before the record opens', () => {
    expect(named(RECORDING.starts[4]! - 0.5)).toBe(0)
    expect(named(RECORDING.starts[4]! - 0.02)).toBeGreaterThan(0.9)
  })

  test('scrolls the discs off faster than the ledger beside them', () => {
    const svg = seeked(SAID.gauges - 0.75)
    const discs = svg.querySelector('.tk-rs-pool')!.parentElement!.parentElement!
    const title = [...svg.querySelectorAll('text')].find(text => text.textContent === 'THE DATUM CHAIN')!
    const rows = title.nextElementSibling!
    expect(lifted(rows)).toBeGreaterThan(0)
    expect(lifted(discs)).toBeGreaterThan(lifted(rows) * 2)
  })
})
