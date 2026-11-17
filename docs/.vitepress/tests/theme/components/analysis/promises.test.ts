// @vitest-environment happy-dom
import { mount }            from '@vue/test-utils'
import { describe, expect } from 'vitest'
import { nextTick }         from 'vue'

import * as analysis                  from '../../../../lib/shared/analysis/graph.ts'
import { TablePromises, promiseCard } from '../../../../theme/components/analysis/promises.tsx'
import { pressOn }                    from '../../../common/harness/controls.ts'
import { test }                       from '../../../common/harness/mounting.ts'

const ORDER = analysis.laid().bands.flat()
  .map(step => step.name)

/**
 * The widget on an empty page, beside a way to turn either way, to press a
 * tick, to press an arrow key, and to read the card a reader sees.
 */
const promises = () => {
  const drawn = mount(TablePromises, { attachTo: document.body })
  return {
    key   : (key: string) => pressOn(drawn, key),
    shown : () => drawn.findAll('.tm-stack-now [data-step]'),
    tick  : (name: string) => drawn.find(`input[aria-label="${name}"]`).trigger('click'),
    turn  : (by: number) => drawn.find(`button[data-turn="${by}"]`).trigger('click'),
    wrap  : drawn
  }
}

const named = (widget: ReturnType<typeof promises>): string => widget.shown()[0]!.attributes('data-step')!

describe('the card the promises widget shows', () => {
  test('opens on the first step in the plate’s order whose table a schema checks', () => {
    const first = ORDER.find(name => analysis.by(analysis.STEPS, name)!.promises)
    expect(named(promises())).toBe(first)
  })

  test('shows one card at a time, every other one inert once the page’s script runs', async () => {
    const widget = promises()
    await nextTick()
    expect(widget.shown()).toHaveLength(1)
    expect(widget.wrap.findAll('.tm-stack-layer[inert]')).toHaveLength(ORDER.length - 1)
  })

  test('lists each promise the check keeps, its code set as code', async () => {
    const widget = promises()
    await widget.tick('crossings')
    const card = widget.shown()[0]!
    expect(card.findAll('ul li').map(promise => promise.text()))
      .toStrictEqual(analysis.by(analysis.STEPS, 'crossings')!.promises!.sentences
        .map(one => one.replaceAll('`', '')))
    expect(card.find('code').exists()).toBe(true)
  })

  test('names the schema the table is checked against in its band', async () => {
    const widget = promises()
    await widget.tick('crossings')
    expect(widget.shown()[0]!.find('.caps').text()).toBe('CrossingSchema')
  })

  test('closes on the step a broken promise stops the run at, before each step reading it', async () => {
    const widget = promises()
    await widget.tick('distances')
    expect(widget.shown()[0]!.find('ul + p').text())
      .toBe('A table that breaks any of these stops the run at distances, before ground_tracks reads it.')
    await widget.tick('crossings')
    expect(widget.shown()[0]!.find('ul + p').text())
      .toContain('before counts, distances, heights, and looks read it.')
    await widget.tick('anchors')
    expect(widget.shown()[0]!.find('ul + p').text()).toBe(
      'A table that breaks any of these stops the run at anchors.'
    )
  })
})

describe('the card an object shows', () => {
  test('says of an object that the run checks nothing at its step, and that each step reading it is checked', async () => {
    const widget = promises()
    await widget.tick('pairings')
    expect(widget.shown()[0]!.find('[data-step] > p').text())
      .toBe('pairings returns an object rather than a table, so the run checks nothing at this step, and constituents, '
        + 'gaps, outages, pairs, and screens are each checked instead.')
  })

  test('says only that the run checks nothing at an object some unchecked step reads', async () => {
    const widget = promises()
    await widget.tick('catalog')
    expect(widget.shown()[0]!.find('[data-step] > p').text())
      .toBe('catalog returns an object rather than a table, so the run checks nothing at this step.')
  })
})

describe('picking the step', () => {
  test('turns to the next step in the plate’s order and back again', async () => {
    const widget = promises()
    const from   = ORDER.indexOf(named(widget))
    await widget.turn(1)
    expect(named(widget)).toBe(ORDER[from + 1])
    await widget.turn(-1)
    expect(named(widget)).toBe(ORDER[from])
  })

  test('turns past either end to the step at the other', async () => {
    const widget = promises()
    await widget.tick(ORDER[0]!)
    await widget.turn(-1)
    expect(named(widget)).toBe(ORDER.at(-1))
    await widget.turn(1)
    expect(named(widget)).toBe(ORDER[0])
  })

  test('moves to either end of the rule on Home and End, and leaves every other key alone', async () => {
    const widget = promises()
    const from   = named(widget)
    await widget.key('Enter')
    expect(named(widget)).toBe(from)
    await widget.key('End')
    expect(named(widget)).toBe(ORDER.at(-1))
    await widget.key('Home')
    expect(named(widget)).toBe(ORDER[0])
  })

  test('raises the tick of the step shown, and draws hollow the tick no schema checks', async () => {
    const widget = promises()
    await widget.tick('looks')
    expect(widget.wrap.findAll('label[data-state=checked] input').map(tick => tick.attributes('aria-label')))
      .toStrictEqual(['looks'])
    expect(widget.wrap.find('label:has(input[aria-label="catalog"]) i').attributes('style')).toContain('inset')
  })

  test('lays every step’s card in one stack at once, so each stands at the height of the tallest', () => {
    expect(promises().wrap.findAll('.tm-stack-layer > [data-step]'))
      .toHaveLength(ORDER.length)
  })
})

describe('the card of a step returning an object', () => {
  const root: analysis.Step = { kind: 'object', name: 'root', reads: [], says: 'Returns the rows' }
  const leaf: analysis.Step = {
    kind     : 'table',
    name     : 'leaf',
    promises : { model: 'LeafSchema', sentences: ['No column is ever empty'] },
    reads    : ['root'],
    says     : 'Returns the leaf'
  }

  /**
   * The card of the object `root`, laid out over `steps`.
   */
  const carded = (steps: analysis.Step[]) =>
    mount({ setup: () => () => promiseCard(root, analysis.laid(steps)) })

  /**
   * The words an object's card says, laid out over `steps`.
   */
  const said = (steps: analysis.Step[]): string => carded(steps).find('[data-step] > p').text()

  test('says in its band that no schema checks it', () => {
    expect(carded([root, leaf]).find('.caps').text()).toBe('not checked')
  })

  test('names the one checked step reading it in the singular', () => {
    expect(said([root, leaf])).toBe('root returns an object rather than a table, so the run checks nothing at '
      + 'this step, and leaf is checked instead.')
  })

  test('says nothing of the steps reading it where the run checks one of them at no step', () => {
    const fit: analysis.Step = { kind: 'object', name: 'fit', reads: ['root'], says: 'Returns the fit' }
    expect(said([root, leaf, fit])).toBe('root returns an object rather than a table, so the run checks nothing at this step.')
  })
})
