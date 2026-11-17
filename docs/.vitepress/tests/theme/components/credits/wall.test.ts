// @vitest-environment happy-dom
import { PAUSES }                                        from '@tidemark/kit/drawing'
import { type DOMWrapper, type VueWrapper, flushPromises } from '@vue/test-utils'
import { describe, expect, vi }                          from 'vitest'

import { POSTERS }                                    from '../../../../theme/components/credits/posters.ts'
import type { Credit }                                from '../../../../lib/shared/site/content-schemas.ts'
import * as wall                                      from '../../../common/credits/wall.ts'
import { credited }                                   from '../../../common/front/front.ts'
import type { Found }                                 from '../../../common/harness/controls.ts'
import { after, clicked, focusing, overfineOn, test } from '../../../common/harness/mounting.ts'

/**
 * Each kind's sources, as the strip sets them out.
 */
const grouped = Map.groupBy(credited.sources, source => source.kind)
/**
 * Each source beside its key, which names its case.
 */
const keyed = credited.sources.map(source => [source.key, source] as const)
/**
 * Each kind beside where its badge stands on the wall, which names its case.
 */
const kinds = credited.kinds.map((kind, at) => [kind, at] as const)
/**
 * The count of each kind's sources, as its badge and the strip write it.
 */
const counted = new Map(credited.kinds.map(kind => {
  const many = grouped.get(kind)!.length
  return [kind, `${many} ${many === 1 ? 'source' : 'sources'}`]
}))
/**
 * The first three sources of the first kind, the kind the strip shows at rest.
 */
const [first, second, third] = grouped.get(credited.kinds[0]!)!
/**
 * What each kind's badge reads, its name and the count of its sources.
 */
const BADGED = credited.kinds.map(kind => `${kind}${counted.get(kind)}`)

/**
 * The words of `html` as a reader reads them.
 */
function asRead(html: string): string {
  const holder     = document.createElement('p')
  holder.innerHTML = html
  return holder.textContent
}

/**
 * The words of a citation as the strip sets them out, its title bare of the
 * quotation marks around it.
 */
const asShown = (html: string): string => asRead(html).replaceAll('"', '')

/**
 * The chip linking to `source`, in its kind's layer of the strip.
 */
const chipOf = (widget: VueWrapper, source: Credit): DOMWrapper<HTMLAnchorElement> =>
  widget.findAll<HTMLAnchorElement>('a').find(chip => chip.attributes('href') === source.link)!

/**
 * The citation the shown layer of the strip sets out.
 */
const citing = (widget: VueWrapper): string => shownOf(widget).get('.tm-stack-now .tm-stack-now p').text()

/**
 * The parts of a citation the strip sets apart from its words, its title as a
 * cited work and the journal or archive it appears in quiet in roman with the
 * period that closes it, each beside how it is set and the markup it holds.
 */
function setOf(html: string): string[][] {
  const holder     = document.createElement('p')
  holder.innerHTML = html
  return [
    ['cite', '', titleOf(html)],
    ...[...holder.querySelectorAll('em')].map(work => {
      const period = work.nextSibling?.textContent?.startsWith('.') ? '.' : ''
      return ['span', 'text-quiet', `${work.innerHTML}${period}`]
    })
  ]
}

/**
 * The name of the kind the strip shows.
 */
const showing = (widget: VueWrapper): string => shownOf(widget).get('p').text().split(' · ')[0]!

/**
 * The layer of the strip shown, which every other layer stands behind.
 */
const shownOf = (widget: VueWrapper): Found => widget.get('[id] > .tm-stack > .tm-stack-now')

/**
 * The title a citation quotes.
 */
const titleOf = (html: string): string => asRead(html).split('"')[1]!

describe('the badges', () => {
  test('name each kind beside the count of its sources, in the order the notices give', () => {
    expect(wall.walled().findAll('button').map(badge => badge.text())).toStrictEqual(BADGED)
  })

  test.each(kinds)('draws the poster of %s on its badge', (kind, at) => {
    const drawn = document.createElementNS('http://www.w3.org/2000/svg', 'svg')
    drawn.innerHTML = POSTERS[kind]!()
    expect(wall.posterAt(wall.walled(), at).get('svg').element.innerHTML).toBe(drawn.innerHTML)
  })

  test('stand three to a row, the second row after the strip', () => {
    const widget = wall.walled()
    expect([
      widget.classes('grid-cols-3'),
      ['order-1', 'col-span-3'].map(name => widget.get('[id]').classes(name)),
      widget.findAll('button').map(badge => badge.classes('order-2'))
    ]).toStrictEqual([true, [true, true], [false, false, false, true, true, true]])
  })

  test('name the strip as the panel each one controls', () => {
    const widget = wall.walled()
    expect(widget.findAll('button').map(badge => badge.attributes('aria-controls')))
      .toStrictEqual(credited.kinds.map(() => widget.get('[id]').attributes('id')))
  })

  test('write no coordinate past the places a drawing rounds to', () => {
    expect(overfineOn(wall.walled())).toStrictEqual([])
  })
})

describe('the strip', () => {
  test('sets out the first kind at rest, its first source cited', () => {
    const widget  = wall.walled()
    expect([showing(widget), citing(widget)]).toStrictEqual([credited.kinds[0], asShown(first!.citation)])
  })

  test.each(kinds)('counts %s’s sources and sets them out as chips once pressed', async (kind, at) => {
    const widget = wall.walled()
    await wall.badgeAt(widget, at).trigger('click')
    const chips = shownOf(widget).findAll('a').map(chip => [chip.attributes('href'), chip.text()])
    const named = grouped.get(kind)!.map(({ link, short, year }) => [link, `${short}${year}`])
    expect([wall.badgeAt(widget, at).attributes('aria-pressed'), shownOf(widget).get('p').text(), chips])
      .toStrictEqual(['true', `${kind} · ${counted.get(kind)}`, named])
  })

  test('shows the kind a pointer rests on, and the kind pressed a beat after it leaves', async () => {
    const widget = wall.walled()
    await wall.badgeAt(widget, 4).trigger('pointerenter')
    const pointed = showing(widget)
    await wall.badgeAt(widget, 4).trigger('pointerleave')
    await after(PAUSES.reach)
    expect([pointed, showing(widget)]).toStrictEqual([credited.kinds[4], credited.kinds[0]])
  })

  test('keeps the kind a pointer brought into it until the pointer leaves it', async () => {
    const widget = wall.walled()
    await wall.badgeAt(widget, 4).trigger('pointerenter')
    await wall.badgeAt(widget, 4).trigger('pointerleave')
    await widget.get('[id]').trigger('pointerenter')
    await after(PAUSES.reach)
    const kept = showing(widget)
    await widget.get('[id]').trigger('pointerleave')
    await after(PAUSES.reach)
    expect([kept, showing(widget)]).toStrictEqual([credited.kinds[4], credited.kinds[0]])
  })

  test('keeps the kind the focus brought into it until the focus leaves it', async () => {
    const widget = wall.walled()
    await wall.badgeAt(widget, 2).trigger('pointerenter')
    await wall.badgeAt(widget, 2).trigger('pointerleave')
    await widget.get('[id]').trigger('focusin')
    await after(PAUSES.reach)
    const kept = showing(widget)
    await widget.get('[id]').trigger('focusout')
    await after(PAUSES.reach)
    expect([kept, showing(widget)]).toStrictEqual([credited.kinds[2], credited.kinds[0]])
  })
})

describe('the page read with script turned off', () => {
  test('sets out every kind’s chips and every source’s citation, none inert', async () => {
    const holder = await wall.written()
    expect([
      holder.querySelectorAll('[inert]').length,
      [...holder.querySelectorAll('[id] a')].map(chip => chip.getAttribute('href')),
      [...holder.querySelectorAll('[id] .tm-stack .tm-stack p')].map(line => line.textContent)
    ]).toStrictEqual([
      0,
      credited.kinds.flatMap(kind => grouped.get(kind)!.map(source => source.link)),
      credited.kinds.flatMap(kind => grouped.get(kind)!.map(source => asShown(source.citation)))
    ])
  })
})

describe('the citation of each source', () => {
  test('sets its title in italics, bare of its quotation marks', async () => {
    const holder = await wall.written()
    const titles = credited.kinds.flatMap(kind => grouped.get(kind)!.map(source => titleOf(source.citation)))
    expect([...holder.querySelectorAll('[id] .tm-stack .tm-stack p cite')].map(title => title.textContent))
      .toStrictEqual(titles)
  })

  test('sets its title as a cited work and the work it appears in quiet in roman', async () => {
    const holder = await wall.written()
    expect([...holder.querySelectorAll('[id] .tm-stack .tm-stack p')]
      .map(line => [...line.children].map(part => [part.localName, part.className, part.innerHTML])))
      .toStrictEqual(credited.kinds.flatMap(kind => grouped.get(kind)!.map(source => setOf(source.citation))))
  })
})

describe('the keyboard', () => {
  test('stops the Tab key on the badge picked alone', async () => {
    const widget = wall.walled()
    await wall.badgeAt(widget, 3).trigger('focus')
    expect(widget.findAll('button').map(badge => badge.attributes('tabindex')))
      .toStrictEqual(['-1', '-1', '-1', '0', '-1', '-1'])
  })

  test.each([
    { from: 1, key: 'ArrowRight', to: 2 },
    { from: 1, key: 'ArrowDown', to: 4 },
    { from: 5, key: 'ArrowUp', to: 2 },
    { from: 4, key: 'Home', to: 0 },
    { from: 1, key: 'End', to: 5 }
  ])('moves the focus from badge $from to badge $to on $key', async ({ from, key, to }) => {
    const widget = wall.walled()
    await wall.badgeAt(widget, from).trigger('keydown', { key })
    expect(document.activeElement).toBe(wall.badgeAt(widget, to).element)
  })

  test.each([
    { at: 1, key: 'a' },
    { at: 0, key: 'ArrowLeft' },
    { at: 1, key: 'ArrowUp' },
    { at: 4, key: 'ArrowDown' }
  ])('leaves the focus on badge $at for $key, which moves it nowhere', async ({ at, key }) => {
    const widget = wall.walled()
    wall.badgeAt(widget, at).element.focus()
    await wall.badgeAt(widget, at).trigger('keydown', { key })
    expect(document.activeElement).toBe(wall.badgeAt(widget, at).element)
  })
})

describe('the citation', () => {
  test.each(keyed)('sets out the citation of %s once a mouse points at its chip', async (_, source) => {
    const widget = wall.walled()
    await wall.badgeAt(widget, credited.kinds.indexOf(source.kind)).trigger('click')
    await chipOf(widget, source).trigger('pointerenter', { pointerType: 'mouse' })
    expect([citing(widget), chipOf(widget, source).attributes('data-current')])
      .toStrictEqual([asShown(source.citation), ''])
  })

  test('sets out the citation of the chip the keyboard focuses, not one a press focuses', async () => {
    const widget = wall.walled()
    await focusing(`a[href="${second!.link}"]`)
    vi.spyOn(Element.prototype, 'matches').mockReturnValue(false)
    await chipOf(widget, third!).trigger('focus')
    expect(citing(widget)).toBe(asShown(second!.citation))
  })

  test('cites the first source of the kind pressed after a chip of another kind', async () => {
    const [next] = grouped.get(credited.kinds[2]!)!
    const widget = wall.walled()
    await chipOf(widget, second!).trigger('pointerenter', { pointerType: 'mouse' })
    await wall.badgeAt(widget, 2).trigger('click')
    expect(citing(widget)).toBe(asShown(next!.citation))
  })

  test('sets out nothing new for a finger crossing onto a chip', async () => {
    const widget = wall.walled()
    await chipOf(widget, second!).trigger('pointerenter', { pointerType: 'touch' })
    expect(chipOf(widget, second!).attributes('data-current')).toBeUndefined()
  })

  test('sets out a chip’s citation on the first tap and follows its link on the second', async () => {
    const widget = wall.walled()
    const taps   = [0, 1].map(() => clicked({ bubbles: true, cancelable: true }, 'touch'))
    chipOf(widget, second!).element.dispatchEvent(taps[0]!)
    await flushPromises()
    const cited = citing(widget)
    chipOf(widget, second!).element.dispatchEvent(taps[1]!)
    expect([taps.map(tap => tap.defaultPrevented), cited])
      .toStrictEqual([[true, false], asShown(second!.citation)])
  })

  test('follows the link of a chip a mouse presses', () => {
    const press      = clicked({ bubbles: true, cancelable: true }, 'mouse')
    chipOf(wall.walled(), second!).element.dispatchEvent(press)
    expect(press.defaultPrevented).toBe(false)
  })
})
